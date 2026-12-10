import { useEffect, useRef, useState } from 'react';
import { collection, doc, increment, limitToLast, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { onValue, ref as rref } from 'firebase/database';
import { db, rtdb } from '../firebase';
import { toDate } from '../lib/util';
import Message from './Message';
import Composer from './Composer';

/* Hilo de un mensaje: channels/{canal}/messages/{id}/thread/{respuesta}.
   El mensaje original guarda threadCount (nº de respuestas) y threadLast (última). */
export default function ThreadPanel({ ctx, channel, channelLabel, parentId, onClose, onOpenProfile, onReactPicker }) {
  const [parent, setParent] = useState(undefined);
  const [msgs, setMsgs] = useState(null);
  const [replyTo, setReplyTo] = useState(null);
  const [pending, setPending] = useState(null);
  const [typingMap, setTypingMap] = useState({});
  const [, setTick] = useState(0);
  const insertRef = useRef(() => {});
  const listRef = useRef(null);
  const parentPath = ['channels', channel, 'messages', parentId];
  const parentRef = doc(db, ...ctx.base, ...parentPath);
  const typingKey = `${channel}--${parentId}`;

  useEffect(() => onSnapshot(parentRef, (s) => {
    if (!s.exists()) { setParent(null); return; }
    const data = s.data({ serverTimestamps: 'estimate' });
    setParent({ id: s.id, ...data, date: toDate(data.createdAt) });
  }, () => setParent(null)), [parentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setMsgs(null);
    return onSnapshot(query(collection(parentRef, 'thread'), orderBy('createdAt'), limitToLast(200)),
      (s) => setMsgs(s.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return { id: d.id, ...data, date: toDate(data.createdAt) };
      })),
      (e) => { ctx.setErr(e.message); setMsgs([]); });
  }, [parentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rtdb) return undefined;
    return onValue(rref(rtdb, `typing/${ctx.roomId}/${ctx.keyHash}/${typingKey}`), (s) => setTypingMap(s.val() || {}), () => {});
  }, [typingKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 2000); return () => clearInterval(t); }, []);

  // bajar al final cuando llegan respuestas
  useEffect(() => { const el = listRef.current; if (el) el.scrollTop = el.scrollHeight; }, [msgs?.length]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('.overlay')) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const bump = (n) => updateDoc(parentRef, { threadCount: increment(n), threadLast: serverTimestamp() }).catch(() => {});
  const typers = Object.entries(typingMap)
    .filter(([uid, t]) => uid !== ctx.user.uid && typeof t === 'number' && Date.now() - t < 9000)
    .map(([uid]) => ctx.members[uid]?.name || 'Alguien');
  const title = parent ? (parent.text || (parent.file ? `📎 ${parent.file.name}` : parent.gif ? 'GIF' : parent.poll ? `📊 ${parent.poll.question}` : 'Mensaje')).replace(/\s+/g, ' ').slice(0, 60) : 'Hilo';

  return (
    <aside className="thread-panel">
      <header className="thread-head">
        <span className="thread-head-icon">🧵</span>
        <div className="thread-head-text">
          <b title={title}>{title}</b>
          <small className="muted">Hilo en #{channelLabel}</small>
        </div>
        <span className="spacer" />
        <button className="icon-btn" onClick={onClose} title="Cerrar hilo (Esc)">✕</button>
      </header>

      <div className="thread-msgs messages" ref={listRef}>
        {parent === undefined && <p className="muted pad">Cargando…</p>}
        {parent === null && <div className="thread-gone muted">El mensaje original se ha borrado.</div>}
        {parent && (
          <div className="thread-parent">
            <Message m={parent} ctx={ctx} channel={channel} inThread onReply={() => {}} onReactPicker={onReactPicker} onOpenProfile={onOpenProfile} />
          </div>
        )}
        <div className="thread-sep"><span>{msgs ? `${msgs.length} ${msgs.length === 1 ? 'respuesta' : 'respuestas'}` : '…'}</span></div>
        {msgs && msgs.length === 0 && parent && <p className="muted pad">Aún no hay respuestas. ¡Escribe la primera!</p>}
        {(msgs || []).map((m, i) => {
          const prev = msgs[i - 1];
          const grouped = !m.reply && prev && prev.uid === m.uid && m.date && prev.date && m.date - prev.date < 5 * 60_000;
          return (
            <Message key={m.id} m={m} grouped={grouped} ctx={ctx} channel={channel} colPath={[...parentPath, 'thread']} inThread
              onReply={setReplyTo} onReactPicker={onReactPicker} onOpenProfile={onOpenProfile} onRemoved={() => bump(-1)} />
          );
        })}
      </div>

      {parent && (
        <>
          <Composer ctx={ctx} channel={channel} channelLabel={channelLabel} compact
            colPath={[...parentPath, 'thread']} typingKey={typingKey} onSent={() => bump(1)}
            placeholder="Responder en el hilo"
            replyTo={replyTo} setReplyTo={setReplyTo} pending={pending} setPending={setPending} insertRef={insertRef} />
          <div className="typing">
            {typers.length > 0 && <><span className="dots"><i /><i /><i /></span><b>{typers.slice(0, 2).join(', ')}</b> {typers.length === 1 ? 'está' : 'están'} escribiendo…</>}
          </div>
        </>
      )}
    </aside>
  );
}
