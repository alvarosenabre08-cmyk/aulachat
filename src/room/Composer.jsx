import { useEffect, useRef, useState } from 'react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { onDisconnect, ref as rref, remove as rremove, serverTimestamp as rnow, set as rset } from 'firebase/database';
import { db, rtdb } from '../firebase';
import { fileIcon, MAX_FILE, uploadFile } from '../lib/files';
import { fmtSize } from '../lib/util';
import { Avatar } from '../ui';
import Picker from './Picker';
import { PollModal } from './Poll';
import { GameMenu } from '../games/GameMenu';

const summary = (m) => (m.text || (m.game ? '🎮 Partida' : m.battle ? '⚔️ Reto de Pokémon' : m.poll ? `📊 ${m.poll.question}` : m.file ? `📎 ${m.file.name}` : m.gif ? 'GIF' : m.sticker ? 'Sticker' : '')).slice(0, 100);

/* colPath / typingKey / onSent: para usarla dentro de un hilo (compact quita encuestas y juegos) */
export default function Composer({ ctx, channel, channelLabel, replyTo, setReplyTo, pending, setPending, insertRef, placeholder, colPath, typingKey, onSent, compact }) {
  const [text, setText] = useState('');
  const [progress, setProgress] = useState(null);
  const [picker, setPicker] = useState(null); // 'emoji' | 'gif' | 'sticker'
  const [mentionIdx, setMentionIdx] = useState(0);
  const [pollOpen, setPollOpen] = useState(false);
  const [games, setGames] = useState(false);
  const [rec, setRec] = useState(null); // { recorder, start, chunks }
  const [recSecs, setRecSecs] = useState(0);
  const fileInput = useRef(null);
  const area = useRef(null);
  const lastSend = useRef(0);
  const lastTyping = useRef(0);
  const typingRef = rtdb ? rref(rtdb, `typing/${ctx.roomId}/${ctx.keyHash}/${typingKey || channel}/${ctx.user.uid}`) : null;

  // otros componentes pueden insertar texto (p. ej. "@nombre")
  useEffect(() => {
    insertRef.current = (s) => { setText((t) => (t && !t.endsWith(' ') ? `${t} ` : t) + s); area.current?.focus(); };
  }, [insertRef]);

  useEffect(() => { if (replyTo) area.current?.focus(); }, [replyTo]);

  // dejar de "escribir" al cambiar de canal o salir
  useEffect(() => () => { if (typingRef) rremove(typingRef).catch(() => {}); }, [channel]); // eslint-disable-line react-hooks/exhaustive-deps

  function typing() {
    if (!typingRef || Date.now() - lastTyping.current < 3000) return;
    lastTyping.current = Date.now();
    rset(typingRef, rnow()).catch(() => {});
    onDisconnect(typingRef).remove().catch(() => {});
  }

  function stopTyping() {
    lastTyping.current = 0;
    if (typingRef) rremove(typingRef).catch(() => {});
  }

  function pickFile(f) {
    if (!f) return;
    if (f.size > MAX_FILE) { ctx.setErr(`"${f.name}" ocupa ${fmtSize(f.size)}. El máximo es ${fmtSize(MAX_FILE)}.`); return; }
    if (f.size === 0) { ctx.setErr('Ese archivo está vacío.'); return; }
    ctx.setErr(''); setPending(f);
  }

  async function post(extra) {
    const data = {
      uid: ctx.user.uid, name: ctx.profile.name.slice(0, 24), color: ctx.profile.color, text: '',
      ...extra, createdAt: serverTimestamp(),
    };
    if (replyTo) data.reply = { id: replyTo.id, uid: replyTo.uid, name: replyTo.name, text: summary(replyTo) };
    await addDoc(collection(db, ...ctx.base, ...(colPath || ['channels', channel, 'messages'])), data);
    setReplyTo(null);
    stopTyping();
    if (onSent) await onSent(); else ctx.bumpActivity(channel);
  }

  async function send() {
    const t = text.trim();
    if ((!t && !pending) || progress !== null) return;
    if (Date.now() - lastSend.current < 700) return; // anti-spam básico
    lastSend.current = Date.now();
    const f = pending;
    setText('');
    try {
      let file = null;
      if (f) { setProgress(0); file = await uploadFile(ctx.base, ctx.user.uid, f, setProgress); }
      await post({ text: t.slice(0, 1000), ...(file ? { file } : {}) });
      setPending(null);
    } catch (e) { ctx.setErr(e.message); setText(t); }
    setProgress(null);
  }

  /* ---- mensajes de voz ---- */
  useEffect(() => {
    if (!rec) return undefined;
    const t = setInterval(() => {
      const secs = Math.floor((Date.now() - rec.start) / 1000);
      setRecSecs(secs);
      if (secs >= 120) stopRec(true); // máximo 2 minutos
    }, 250);
    return () => clearInterval(t);
  }, [rec]); // eslint-disable-line react-hooks/exhaustive-deps

  async function startRec() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
      const recorder = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
      const chunks = [];
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.start(250);
      setRecSecs(0);
      setRec({ recorder, stream, chunks, start: Date.now() });
    } catch { ctx.setErr('No se pudo usar el micrófono. Dale permiso en el navegador.'); }
  }

  function stopRec(send) {
    const r = rec;
    if (!r) return;
    setRec(null);
    r.recorder.onstop = async () => {
      r.stream.getTracks().forEach((t) => t.stop());
      if (!send || !r.chunks.length) return;
      const mime = r.recorder.mimeType || 'audio/webm';
      const blob = new Blob(r.chunks, { type: mime.split(';')[0] });
      const ext = mime.includes('mp4') ? 'm4a' : 'webm';
      const file = new File([blob], `mensaje-de-voz-${Date.now()}.${ext}`, { type: blob.type });
      try {
        setProgress(0);
        const up = await uploadFile(ctx.base, ctx.user.uid, file, setProgress);
        await post({ file: up });
      } catch (e) { ctx.setErr(e.message); }
      setProgress(null);
    };
    r.recorder.stop();
  }

  const sendGif = (g) => { setPicker(null); post({ gif: { url: g.url, w: g.w, h: g.h, title: g.title.slice(0, 80) } }).catch((e) => ctx.setErr(e.message)); };
  const sendSticker = (s) => { setPicker(null); post({ sticker: s }).catch((e) => ctx.setErr(e.message)); };
  const addEmoji = (e) => { setText((t) => t + e); area.current?.focus(); };

  // autocompletado de menciones
  const mm = text.match(/(?:^|\s)@([^\s@]{0,24})$/);
  const suggestions = mm
    ? [{ name: 'everyone', everyone: true }, ...ctx.memberList]
      .filter((x) => x.name.toLowerCase().startsWith(mm[1].toLowerCase()))
      .slice(0, 6)
    : [];
  const applyMention = (s) => {
    setText((t) => t.replace(/@([^\s@]{0,24})$/, `@${s.name} `));
    setMentionIdx(0);
    area.current?.focus();
  };

  return (
    <div className="composer-wrap">
      {picker && (
        <Picker
          initial={picker}
          stickers={ctx.stickers}
          roomId={ctx.roomId}
          onEmoji={addEmoji}
          onGif={sendGif}
          onSticker={sendSticker}
          onClose={() => setPicker(null)}
        />
      )}
      {suggestions.length > 0 && (
        <div className="mention-list">
          <div className="picker-label">Miembros</div>
          {suggestions.map((s, i) => (
            <button key={s.everyone ? '@all' : s.uid} className={i === mentionIdx ? 'active' : ''}
              onMouseDown={(e) => { e.preventDefault(); applyMention(s); }}>
              {s.everyone ? <span className="avatar small-ev">@</span> : <Avatar name={s.name} color={s.color} src={s.avatar} size={24} />}
              <span>{s.everyone ? 'everyone' : s.name}</span>
              {s.everyone && <span className="muted">avisa a todos</span>}
            </button>
          ))}
        </div>
      )}
      {replyTo && (
        <div className="replying">
          Respondiendo a <b style={{ color: ctx.colorOf(replyTo.uid, replyTo.color) }}>{replyTo.name}</b>
          <span className="spacer" />
          <button className="icon-btn" onClick={() => setReplyTo(null)} title="Cancelar respuesta">✕</button>
        </div>
      )}
      {pending && (
        <div className="pending">
          <span className="att-icon small">{fileIcon(pending.type, pending.name)}</span>
          <span className="pending-name">{pending.name}</span>
          <span className="muted">{fmtSize(pending.size)}</span>
          {progress !== null ? (
            <span className="bar"><span style={{ width: `${Math.round(progress * 100)}%` }} /></span>
          ) : (
            <button className="icon-btn" onClick={() => setPending(null)} title="Quitar archivo">✕</button>
          )}
        </div>
      )}
      {rec && (
        <div className="recording">
          <span className="rec-dot" /> Grabando… {Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, '0')}
          <span className="muted">(máx. 2:00)</span>
          <span className="spacer" />
          <button className="btn small ghost" onClick={() => stopRec(false)}>Cancelar</button>
          <button className="btn small" onClick={() => stopRec(true)}>Enviar 🎤</button>
        </div>
      )}
      {games && <GameMenu ctx={ctx} onClose={() => setGames(false)} post={post} />}
      {pollOpen && <PollModal onClose={() => setPollOpen(false)} onCreate={(poll) => post({ poll })} />}
      <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input ref={fileInput} type="file" hidden onChange={(e) => { pickFile(e.target.files[0]); e.target.value = ''; }} />
        <button type="button" className="icon-btn attach" title="Adjuntar archivo (máx. 5 MB)"
          disabled={progress !== null} onClick={() => fileInput.current.click()}>📎</button>
        <textarea
          ref={area}
          rows={1}
          maxLength={1000}
          value={text}
          placeholder={pending ? 'Añade un comentario (opcional)' : placeholder || `Escribe en #${channelLabel}`}
          onChange={(e) => { setText(e.target.value); setMentionIdx(0); if (e.target.value) typing(); }}
          onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); pickFile(e.clipboardData.files[0]); } }}
          onKeyDown={(e) => {
            if (suggestions.length) {
              if (e.key === 'ArrowDown') { e.preventDefault(); setMentionIdx((i) => (i + 1) % suggestions.length); return; }
              if (e.key === 'ArrowUp') { e.preventDefault(); setMentionIdx((i) => (i - 1 + suggestions.length) % suggestions.length); return; }
              if (e.key === 'Tab' || e.key === 'Enter') { e.preventDefault(); applyMention(suggestions[mentionIdx] || suggestions[0]); return; }
            }
            if (e.key === 'Escape' && replyTo) setReplyTo(null);
            if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); }
          }}
        />
        <div className="composer-tools">
          <button type="button" className="icon-btn picker-toggle gif-btn" title="GIFs" onClick={() => setPicker(picker === 'gif' ? null : 'gif')}>GIF</button>
          <button type="button" className="icon-btn picker-toggle" title="Stickers" onClick={() => setPicker(picker === 'sticker' ? null : 'sticker')}>🗒️</button>
          <button type="button" className="icon-btn picker-toggle" title="Emojis" onClick={() => setPicker(picker === 'emoji' ? null : 'emoji')}>😀</button>
          {!compact && <button type="button" className="icon-btn" title="Crear encuesta" onClick={() => setPollOpen(true)}>📊</button>}
          {!compact && <button type="button" className="icon-btn" title="Juegos" onClick={() => setGames(true)}>🎮</button>}
          {window.MediaRecorder && (
            <button type="button" className="icon-btn" title="Mensaje de voz" disabled={!!rec || progress !== null} onClick={startRec}>🎤</button>
          )}
        </div>
        <button className="btn send-btn" disabled={(!text.trim() && !pending) || progress !== null}>
          {progress !== null ? `${Math.round(progress * 100)}%` : 'Enviar'}
        </button>
      </form>
    </div>
  );
}
