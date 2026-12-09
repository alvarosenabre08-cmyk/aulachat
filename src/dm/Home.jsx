import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, limitToLast, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Avatar, ErrorBoundary, JumpToBottom, lazyRetry, Modal } from '../ui';
import { emptyPerms } from '../lib/perms';
import { MAX_FILE } from '../lib/files';
import { isOnline, StatusDot, useStatuses } from '../lib/status';
import { beep, dayLabel, toDate } from '../lib/util';
import { onValue, ref as rref } from 'firebase/database';
import { rtdb } from '../firebase';
import UserBar from '../user/UserBar';
import ProfileCard from '../user/ProfileCard';
import Message from '../room/Message';
import Composer from '../room/Composer';
import Picker from '../room/Picker';

const BattleView = lazyRetry(() => import('../games/pokemon/BattleView'));
const GameView = lazyRetry(() => import('../games/GameView'));

// Perfiles de varios usuarios en directo.
export function useProfiles(uids) {
  const [map, setMap] = useState({});
  const key = [...new Set(uids)].sort().join(',');
  useEffect(() => {
    const offs = key ? key.split(',').map((u) => onSnapshot(doc(db, 'users', u),
      (s) => setMap((m) => ({ ...m, [u]: s.exists() ? { uid: u, ...s.data() } : { uid: u, displayName: 'Usuario' } })), () => {})) : [];
    return () => offs.forEach((o) => o());
  }, [key]);
  return map;
}

export default function Home({ uid, profile, state, quiet, sound, onSettings, openDm, dms, active, unread, onOpen, markRead }) {
  const others = dms.map((d) => d.members.find((m) => m !== uid) || uid);
  const profiles = useProfiles([...others, uid]);
  const statuses = useStatuses(others);
  const [newDm, setNewDm] = useState(false);
  const sorted = [...dms].sort((a, b) => (b.lastAt?.toMillis?.() || 0) - (a.lastAt?.toMillis?.() || 0));
  const current = dms.find((d) => d.id === active);
  const [panel, setPanel] = useState(false);

  return (
    <div className="app dm-app">
      <aside className={`sidebar ${panel ? 'open' : ''}`}>
        <div className="side-head static"><span className="side-title">Mensajes directos</span></div>
        <div className="side-actions">
          <button className="btn small full" onClick={() => setNewDm(true)}>✉️ Nuevo mensaje</button>
        </div>
        <div className="section-label"><span>CONVERSACIONES</span></div>
        <nav className="channels">
          {sorted.length === 0 && <p className="muted small-pad">Aún no tienes conversaciones. Pulsa "Nuevo mensaje" o haz clic en alguien de una sala.</p>}
          {sorted.map((d) => {
            const other = d.members.find((m) => m !== uid) || uid;
            const p = profiles[other];
            return (
              <div key={d.id} className={`channel dm-item ${d.id === active ? 'active' : ''} ${unread.includes(d.id) ? 'unread' : ''}`}>
                <button onClick={() => { onOpen(d.id); setPanel(false); }}>
                  <span className="av-wrap">
                    <Avatar name={p?.displayName} color={p?.color} src={p?.avatar} size={32} />
                    {statuses && <span className="av-dot"><StatusDot state={statuses[other]} size={11} /></span>}
                  </span>
                  <span className="dm-names">
                    <span>{p?.displayName || '…'}</span>
                    {p?.customStatus && <small className="muted">{p.customStatus}</small>}
                  </span>
                </button>
              </div>
            );
          })}
        </nav>
        <UserBar uid={uid} profile={profile} state={state} onSettings={onSettings} />
      </aside>

      {current ? (
        <DmView key={current.id} dm={current} uid={uid} profile={profile} other={profiles[current.members.find((m) => m !== uid) || uid]}
          otherState={statuses?.[current.members.find((m) => m !== uid)]} statuses={statuses}
          quiet={quiet} sound={sound} openDm={openDm} markRead={markRead} onMenu={() => setPanel(!panel)} />
      ) : (
        <section className="chat dm-welcome">
          <header className="chat-head">
            <button className="icon-btn mobile-only" onClick={() => setPanel(!panel)}>☰</button>
            <b>👋 Inicio</b>
          </header>
          <div className="center">
            <div className="welcome-box">
              <div className="welcome-icon big">💬</div>
              <h2>Mensajes directos</h2>
              <p className="muted">Habla en privado con cualquiera de AulaChat. Búscale por su nombre de usuario o haz clic en su nombre dentro de una sala.</p>
              <button className="btn" onClick={() => setNewDm(true)}>✉️ Nuevo mensaje</button>
              {others.filter((o) => isOnline(statuses, o)).length > 0 && (
                <>
                  <div className="section-label"><span>EN LÍNEA AHORA</span></div>
                  <div className="online-strip">
                    {others.filter((o) => isOnline(statuses, o)).map((o) => {
                      const d = dms.find((x) => x.members.includes(o));
                      return (
                        <button key={o} className="online-chip" onClick={() => onOpen(d.id)}>
                          <Avatar name={profiles[o]?.displayName} color={profiles[o]?.color} src={profiles[o]?.avatar} size={28} />
                          {profiles[o]?.displayName}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}
      {panel && <div className="scrim" onClick={() => setPanel(false)} />}
      {newDm && <NewDmModal uid={uid} onClose={() => setNewDm(false)} onOpen={(other) => { setNewDm(false); openDm(other); }} />}
    </div>
  );
}

function NewDmModal({ uid, onClose, onOpen }) {
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e) {
    e.preventDefault();
    const u = name.trim().toLowerCase().replace(/^@/, '');
    if (!u) return;
    setBusy(true); setErr('');
    try {
      const s = await getDoc(doc(db, 'usernames', u));
      if (!s.exists()) { setErr(`No existe nadie con el usuario @${u}`); setBusy(false); return; }
      if (s.data().uid === uid) { setErr('Ese eres tú 😄'); setBusy(false); return; }
      onOpen(s.data().uid);
    } catch (x) { setErr(x.message); setBusy(false); }
  }
  return (
    <Modal title="Nuevo mensaje directo" onClose={onClose}>
      <form onSubmit={go}>
        <p className="muted">Escribe el nombre de usuario de la persona (el que va con @).</p>
        <label>Nombre de usuario<input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="@usuario" /></label>
        {err && <div className="alert">{err}</div>}
        <div className="row-end">
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={busy || !name.trim()}>Abrir chat</button>
        </div>
      </form>
    </Modal>
  );
}

function DmView({ dm, uid, profile, other, otherState, statuses, quiet, sound, openDm, markRead, onMenu }) {
  const [messages, setMessages] = useState([]);
  const [replyTo, setReplyTo] = useState(null);
  const [pending, setPending] = useState(null);
  const [reactPicker, setReactPicker] = useState(null);
  const [profileUid, setProfileUid] = useState(null);
  const [err, setErr] = useState('');
  const [flash, setFlash] = useState(null);
  const [battleOpen, setBattleOpen] = useState(null);
  const [gameOpen, setGameOpen] = useState(null);
  const listRef = useRef(null);
  const stick = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const [newCount, setNewCount] = useState(0);
  const goBottom = () => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    stick.current = true; setAtBottom(true); setNewCount(0);
  };
  const insertRef = useRef(() => {});
  const lastId = useRef(null);
  const base = useMemo(() => ['dms', dm.id], [dm.id]);
  const otherUid = dm.members.find((m) => m !== uid) || uid;
  const [typingAt, setTypingAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!rtdb) return undefined;
    const off = onValue(rref(rtdb, `typing/dm/${dm.id}/main/${otherUid}`), (s) => setTypingAt(s.val() || 0), () => {});
    const t = setInterval(() => setNow(Date.now()), 2000);
    return () => { off(); clearInterval(t); };
  }, [dm.id, otherUid]);
  const otherTyping = typingAt && Math.abs(now - typingAt) < 8000 && otherUid !== uid;

  useEffect(() => onSnapshot(
    query(collection(db, ...base, 'channels', 'main', 'messages'), orderBy('createdAt'), limitToLast(150)),
    (s) => setMessages(s.docs.map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      return { id: d.id, ...data, date: toDate(data.createdAt) };
    })),
    (e) => setErr(e.message),
  ), [base]);

  useEffect(() => {
    markRead(dm.id, dm.lastAt?.toMillis?.() || 0);
    const el = listRef.current;
    const last0 = messages.at(-1);
    if (last0 && lastId.current && last0.id !== lastId.current && last0.uid !== uid && !stick.current) setNewCount((n) => n + 1);
    if (el && (stick.current || last0?.uid === uid)) { el.scrollTop = el.scrollHeight; stick.current = true; setAtBottom(true); setNewCount(0); }
    const last = messages.at(-1);
    if (last && lastId.current && last.id !== lastId.current && last.uid !== uid && document.hidden && sound && !quiet) {
      beep();
    }
    if (last) lastId.current = last.id;
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps

  const members = {
    [uid]: { uid, name: profile.displayName, color: profile.color, avatar: profile.avatar },
    [otherUid]: { uid: otherUid, name: other?.displayName || 'Usuario', color: other?.color, avatar: other?.avatar },
  };
  const ctx = {
    base, roomId: 'dm', keyHash: dm.id, user: { uid }, profile, isOwner: false, perms: emptyPerms(), ownerUid: null,
    roles: [], assigns: {}, members, memberList: Object.values(members), stickers: [],
    rolesOf: () => [], colorOf: (u, f) => members[u]?.color || f, setErr, setSound: () => {}, openBattle: setBattleOpen, openGame: setGameOpen,
    bumpActivity: () => updateDoc(doc(db, 'dms', dm.id), { lastAt: serverTimestamp(), lastUid: uid }).catch(() => {}),
    jumpTo: (id) => {
      const el = document.getElementById(`msg-${id}`);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); setFlash(id); setTimeout(() => setFlash(null), 1600); }
    },
    md: { me: profile.displayName, names: Object.values(members).map((m) => m.name).sort((a, b) => b.length - a.length) },
  };

  return (
    <section className="chat"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files[0];
        if (f) { if (f.size > MAX_FILE) setErr('El máximo es 5 MB.'); else setPending(f); }
      }}>
      <header className="chat-head">
        <button className="icon-btn mobile-only" onClick={onMenu}>☰</button>
        <span className="av-wrap" onClick={() => setProfileUid(otherUid)} style={{ cursor: 'pointer' }}>
          <Avatar name={other?.displayName} color={other?.color} src={other?.avatar} size={26} />
          {statuses && <span className="av-dot"><StatusDot state={otherState} size={10} border="var(--bg)" /></span>}
        </span>
        <b onClick={() => setProfileUid(otherUid)} style={{ cursor: 'pointer' }}>{other?.displayName || '…'}</b>
        {other?.username && <span className="muted">@{other.username}</span>}
        {other?.customStatus && <span className="topic">{other.customStatus}</span>}
      </header>
      <div className="messages" ref={listRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          setAtBottom(stick.current);
          if (stick.current) setNewCount(0);
        }}
        onLoadCapture={() => { const el = listRef.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }}>
        <div className="welcome">
          <Avatar name={other?.displayName} color={other?.color} src={other?.avatar} size={80} />
          <h2>{other?.displayName}</h2>
          <p className="muted">Este es el principio de tu historial de mensajes directos con <b>@{other?.username || 'usuario'}</b>.</p>
        </div>
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = m.date && (!prev?.date || prev.date.toDateString() !== m.date.toDateString());
          const grouped = !newDay && !m.reply && prev && prev.uid === m.uid && m.date && prev.date && m.date - prev.date < 5 * 60_000;
          return (
            <div key={m.id}>
              {newDay && <div className="day"><span>{dayLabel(m.date)}</span></div>}
              <Message m={m} grouped={grouped} ctx={ctx} channel="main" highlighted={flash === m.id}
                onReply={setReplyTo} onReactPicker={(fn) => setReactPicker(() => fn)} onOpenProfile={setProfileUid} />
            </div>
          );
        })}
      </div>
      {reactPicker && (
        <div className="react-picker-wrap">
          <Picker tabs={['emoji']} onEmoji={(e) => { reactPicker(e); setReactPicker(null); }} onClose={() => setReactPicker(null)} />
        </div>
      )}
      {err && <div className="alert inline" onClick={() => setErr('')}>{err} (toca para cerrar)</div>}
      <JumpToBottom show={!atBottom} count={newCount} onClick={goBottom} />
      <Composer ctx={ctx} channel="main" channelLabel={other?.displayName || 'chat'}
        replyTo={replyTo} setReplyTo={setReplyTo} pending={pending} setPending={setPending} insertRef={insertRef}
        placeholder={`Enviar mensaje a @${other?.username || other?.displayName || ''}`} />
      <div className="typing">
        {otherTyping ? <><span className="dots"><i /><i /><i /></span><b>{other?.displayName}</b> está escribiendo…</> : null}
      </div>
      {battleOpen && (
        <ErrorBoundary inline onReset={() => setBattleOpen(null)}><Suspense fallback={null}>
          <BattleView base={base} bid={battleOpen} uid={uid} onClose={() => setBattleOpen(null)} />
        </Suspense></ErrorBoundary>
      )}
      {gameOpen && (
        <ErrorBoundary inline onReset={() => setGameOpen(null)}><Suspense fallback={null}>
          <GameView base={base} gid={gameOpen} uid={uid} profile={profile} onClose={() => setGameOpen(null)} />
        </Suspense></ErrorBoundary>
      )}
      {profileUid && (
        <ProfileCard uid={profileUid} me={uid} state={statuses?.[profileUid] || (profileUid === uid ? profile.status : undefined)}
          onClose={() => setProfileUid(null)} onMessage={openDm} />
      )}
    </section>
  );
}
