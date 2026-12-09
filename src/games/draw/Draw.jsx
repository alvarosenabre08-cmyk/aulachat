import { useEffect, useMemo, useRef, useState } from 'react';
import { FieldPath, updateDoc } from 'firebase/firestore';
import {
  limitToLast, onChildAdded, onChildRemoved, push, query as rquery, ref as rref, remove as rremove, set as rset,
} from 'firebase/database';
import { rtdb } from '../../firebase';
import { PlayersBar } from '../GameView';
import { normalize, WORDS } from './words';

/* Dibuja y adivina (tipo Skribbl).
   - El dibujo va en directo por la Realtime Database (trazos pequeños, gasta muy poco).
   - La palabra no se publica: solo su hash. Cada uno comprueba en su navegador si ha acertado.
   - El que dibuja controla su turno; el anfitrión pasa al siguiente turno y hace de árbitro
     si el que dibuja se va. */

const W = 800;
const H = 560;
const COLORS = ['#111111', '#ffffff', '#e5484d', '#f76b15', '#ffd43b', '#46a758', '#12a594', '#0090ff', '#6e56cf', '#d6409f', '#8b5a2b', '#888888'];
const SIZES = [3, 8, 18, 36];

async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const shuffle = (a) => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
// 3 palabras "aleatorias" pero fijas para cada turno
function pickWords(seed) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const out = [];
  while (out.length < 3) { h = (h * 1103515245 + 12345) >>> 0; const w = WORDS[h % WORDS.length]; if (!out.includes(w)) out.push(w); }
  return out;
}
const hintFor = (word, shown = []) => [...word].map((c, i) => (c === ' ' ? ' ' : shown.includes(i) ? c : '_')).join('');

export default function Draw({ g, gref, gid, uid, me, setErr }) {
  const st = g.state;
  const isHost = uid === g.host.uid;
  const isDrawer = st.drawer === uid;
  const amPlayer = g.playerIds.includes(uid);
  const canvasRef = useRef(null);
  const segs = useRef(new Map()); // key -> segmento
  const mine = useRef(new Set()); // segmentos que he pintado yo en esta sesión
  const cur = useRef(null);
  const [color, setColor] = useState('#111111');
  const [size, setSize] = useState(8);
  const [chat, setChat] = useState([]);
  const [text, setText] = useState('');
  const [now, setNow] = useState(Date.now());
  const chatRef = useRef(null);
  const turnKey = `${st.round || 0}-${st.turnIdx || 0}`;
  const wordKey = `aulachat.draw.${gid}.${turnKey}`;
  const myWord = isDrawer ? localStorage.getItem(wordKey) || '' : '';
  const base = `draw/${gid}`;

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);

  /* ---------- lienzo ---------- */
  function paint(seg) {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !seg?.p || seg.p.length < 2) return;
    ctx.strokeStyle = seg.c; ctx.lineWidth = seg.w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(seg.p[0], seg.p[1]);
    if (seg.p.length === 2) ctx.lineTo(seg.p[0] + 0.1, seg.p[1]);
    for (let i = 2; i < seg.p.length; i += 2) ctx.lineTo(seg.p[i], seg.p[i + 1]);
    ctx.stroke();
  }
  function repaint() {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    segs.current.forEach(paint);
  }
  useEffect(() => { repaint(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rtdb) return undefined;
    segs.current = new Map(); repaint();
    const r = rref(rtdb, `${base}/s`);
    const off1 = onChildAdded(r, (s) => {
      segs.current.set(s.key, s.val());
      if (!mine.current.has(s.key)) paint(s.val());
    });
    const off2 = onChildRemoved(r, (s) => { segs.current.delete(s.key); repaint(); });
    return () => { off1(); off2(); };
  }, [gid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rtdb) return undefined;
    setChat([]);
    return onChildAdded(rquery(rref(rtdb, `${base}/chat`), limitToLast(60)), (s) => setChat((c) => [...c, { k: s.key, ...s.val() }]));
  }, [gid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = chatRef.current; if (el) el.scrollTop = el.scrollHeight; }, [chat]);

  const canDraw = isDrawer && st.phase === 'drawing';
  const pos = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W), Math.round(((e.clientY - r.top) / r.height) * H)];
  };
  function flush(final) {
    const c = cur.current;
    if (!c || c.p.length < 2) return;
    const seg = { c: c.c, w: c.w, p: c.p };
    const key = push(rref(rtdb, `${base}/s`)).key;
    mine.current.add(key);
    segs.current.set(key, seg);
    rset(rref(rtdb, `${base}/s/${key}`), seg).catch(() => {});
    // el siguiente trozo empieza donde acaba este, para que la línea siga unida
    cur.current = final ? null : { ...c, p: c.p.slice(-2) };
  }
  function down(e) {
    if (!canDraw) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = pos(e);
    cur.current = { c: color, w: size, p: [x, y], t: Date.now() };
    paint({ c: color, w: size, p: [x, y] });
  }
  function move(e) {
    const c = cur.current;
    if (!c) return;
    const [x, y] = pos(e);
    const lx = c.p[c.p.length - 2]; const ly = c.p[c.p.length - 1];
    if (Math.abs(x - lx) + Math.abs(y - ly) < 2) return;
    paint({ c: c.c, w: c.w, p: [lx, ly, x, y] });
    c.p.push(x, y);
    if (Date.now() - c.t > 60 || c.p.length > 80) { c.t = Date.now(); flush(false); }
  }
  function up() { if (cur.current) flush(true); cur.current = null; }
  const clearAll = () => rtdb && rremove(rref(rtdb, `${base}/s`)).catch(() => {});

  /* ---------- turnos ---------- */
  const others = g.playerIds.filter((p) => p !== st.drawer);
  const guessed = st.guessed || {};
  const timeMs = (st.time || 80) * 1000;
  const left = st.phase === 'drawing' ? Math.max(0, st.startedAt + timeMs - now) : 0;
  const words = useMemo(() => pickWords(`${gid}-${turnKey}`), [gid, turnKey]);

  async function start() {
    const order = shuffle(g.playerIds);
    try {
      await updateDoc(gref, { status: 'active', state: { ...st, phase: 'choosing', round: 1, turnIdx: 0, order, drawer: order[0], guessed: {}, hash: '', hint: '', word: '', startedAt: 0, choosingAt: Date.now() } });
      clearAll();
    } catch (e) { setErr(e.message); }
  }

  async function choose(word) {
    localStorage.setItem(wordKey, word);
    clearAll();
    try {
      await updateDoc(gref, {
        'state.phase': 'drawing', 'state.hash': await sha(`${normalize(word)}|${gid}`), 'state.hint': hintFor(word),
        'state.wordLen': word.length, 'state.startedAt': Date.now(), 'state.guessed': {},
      });
    } catch (e) { setErr(e.message); }
  }

  async function reveal(word) {
    const scores = { ...st.scores };
    const g2 = st.guessed || {};
    Object.entries(g2).forEach(([u, pts]) => { scores[u] = (scores[u] || 0) + pts; });
    if (st.drawer) scores[st.drawer] = (scores[st.drawer] || 0) + Object.keys(g2).length * 50;
    try { await updateDoc(gref, { 'state.phase': 'reveal', 'state.word': word, 'state.scores': scores, 'state.revealAt': Date.now() }); }
    catch (e) { setErr(e.message); }
  }

  async function next() {
    let { round, turnIdx } = st;
    turnIdx += 1;
    if (turnIdx >= st.order.length) { turnIdx = 0; round += 1; }
    // saltar a quien ya no está
    while (round <= st.rounds && !g.playerIds.includes(st.order[turnIdx])) {
      turnIdx += 1;
      if (turnIdx >= st.order.length) { turnIdx = 0; round += 1; }
    }
    try {
      if (round > st.rounds) {
        const top = Object.entries(st.scores).sort((a, b) => b[1] - a[1])[0];
        await updateDoc(gref, { status: 'done', winner: top ? top[0] : '', 'state.phase': 'end' });
        if (rtdb) rremove(rref(rtdb, base)).catch(() => {});
      } else {
        await updateDoc(gref, {
          'state.phase': 'choosing', 'state.round': round, 'state.turnIdx': turnIdx, 'state.drawer': st.order[turnIdx],
          'state.guessed': {}, 'state.hash': '', 'state.hint': '', 'state.word': '', 'state.startedAt': 0, 'state.choosingAt': Date.now(),
        });
        clearAll();
      }
    } catch (e) { setErr(e.message); }
  }

  // El que dibuja: pistas con letras y fin del turno
  useEffect(() => {
    if (!isDrawer || st.phase !== 'drawing' || !myWord) return;
    const allGuessed = others.length > 0 && others.every((u) => guessed[u] !== undefined);
    if (left <= 0 || allGuessed) { reveal(myWord); return; }
    const frac = 1 - left / timeMs;
    const letters = [...myWord].map((c, i) => (c === ' ' ? -1 : i)).filter((i) => i >= 0);
    const want = frac > 0.75 ? 2 : frac > 0.5 ? 1 : 0;
    const shown = [...st.hint].map((c, i) => (c !== '_' && c !== ' ' ? i : -1)).filter((i) => i >= 0);
    if (shown.length < want && letters.length > 3) {
      const hidden = letters.filter((i) => !shown.includes(i));
      const pick = hidden[Math.floor(Math.random() * hidden.length)];
      updateDoc(gref, { 'state.hint': hintFor(myWord, [...shown, pick]) }).catch(() => {});
    }
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  // El anfitrión: pasa de turno tras enseñar la palabra, y hace de árbitro si el que dibuja se va
  useEffect(() => {
    if (!isHost || g.status !== 'active') return;
    if (st.phase === 'reveal' && now - (st.revealAt || 0) > 5000) next();
    if (st.phase === 'choosing' && st.choosingAt && now - st.choosingAt > 25000) reveal('');
    if (st.phase === 'drawing' && now - (st.startedAt + timeMs) > 8000) reveal('');
  }, [now]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- chat / adivinar ---------- */
  async function send(e) {
    e.preventDefault();
    const t = text.trim().slice(0, 80);
    if (!t || !rtdb) return;
    setText('');
    if (isDrawer && st.phase === 'drawing') return; // el que dibuja no puede escribir
    if (st.phase === 'drawing' && amPlayer && guessed[uid] === undefined && (await sha(`${normalize(t)}|${gid}`)) === st.hash) {
      const pts = 100 + Math.round(300 * (left / timeMs));
      try { await updateDoc(gref, new FieldPath('state', 'guessed', uid), pts); } catch (x) { setErr(x.message); }
      push(rref(rtdb, `${base}/chat`), { uid, name: me.name, ok: true }).catch(() => {});
      return;
    }
    push(rref(rtdb, `${base}/chat`), { uid, name: me.name, text: t, g: guessed[uid] !== undefined }).catch(() => {});
  }

  if (!rtdb) return <div className="pk-center muted">Este juego necesita la Realtime Database configurada.</div>;

  const drawerName = g.players.find((p) => p.uid === st.drawer)?.name || '—';
  const players = g.players;

  if (st.phase === 'lobby') {
    return (
      <div className="game-center">
        <h2>🎨 Dibuja y adivina</h2>
        <p className="muted">{st.rounds} ronda{st.rounds === 1 ? '' : 's'} · {st.time} s por dibujo</p>
        <div className="lobby-players">{players.map((p) => <span key={p.uid} className="lobby-chip">{p.name}{p.uid === g.host.uid ? ' 👑' : ''}</span>)}</div>
        {isHost
          ? <button className="btn big" disabled={players.length < 2} onClick={start}>▶ Empezar ({players.length} jugadores)</button>
          : <p className="muted">Esperando a que {g.host.name} empiece…</p>}
        {isHost && players.length < 2 && <p className="hint">Hacen falta al menos 2 jugadores. Que pulsen "Unirse" en el chat.</p>}
      </div>
    );
  }

  let banner;
  if (st.phase === 'end') banner = <span>🏆 ¡Fin de la partida!</span>;
  else if (st.phase === 'choosing') banner = isDrawer ? <span>Elige una palabra para dibujar:</span> : <span><b>{drawerName}</b> está eligiendo palabra…</span>;
  else if (st.phase === 'drawing') banner = isDrawer ? <span>Dibuja: <b className="draw-word">{myWord}</b></span> : <span className="draw-hint">{st.hint.split('').join(' ')} <small>({st.wordLen} letras)</small></span>;
  else if (st.phase === 'reveal') banner = <span>La palabra era: <b className="draw-word">{st.word || '(nadie la eligió)'}</b></span>;

  return (
    <div className="draw">
      <div className="draw-top">
        <span className="muted">Ronda {st.round || 1}/{st.rounds}</span>
        <div className="draw-banner">{banner}</div>
        {st.phase === 'drawing' && <span className="quiz-timer small">{Math.ceil(left / 1000)}</span>}
      </div>
      <div className="draw-main">
        <div className="draw-players">
          <PlayersBar g={g} uid={uid} scores={st.scores}
            extra={(p) => (p.uid === st.drawer && st.phase !== 'end' ? <span title="Dibuja">✏️</span> : guessed[p.uid] !== undefined ? <span title="Ha acertado">✅</span> : null)} />
        </div>
        <div className="draw-canvas-wrap">
          <canvas ref={canvasRef} width={W} height={H} className={`draw-canvas ${canDraw ? 'can' : ''}`}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
          {st.phase === 'choosing' && isDrawer && (
            <div className="draw-choose">
              {words.map((w) => <button key={w} className="btn" onClick={() => choose(w)}>{w}</button>)}
            </div>
          )}
          {canDraw && (
            <div className="draw-tools">
              {COLORS.map((c) => <button key={c} className={`swatch ${color === c ? 'sel' : ''}`} style={{ background: c }} onClick={() => setColor(c)} title={c === '#ffffff' ? 'Goma' : ''} />)}
              <span className="draw-sep" />
              {SIZES.map((s) => (
                <button key={s} className={`draw-size ${size === s ? 'sel' : ''}`} onClick={() => setSize(s)}><i style={{ width: Math.min(24, s), height: Math.min(24, s) }} /></button>
              ))}
              <span className="draw-sep" />
              <button className="btn small ghost" onClick={clearAll}>🗑️ Borrar todo</button>
            </div>
          )}
        </div>
        <div className="draw-chat">
          <div className="draw-chat-list" ref={chatRef}>
            {chat.map((m) => {
              if (m.ok) return <div key={m.k} className="draw-ok">✅ ¡{m.name} ha acertado!</div>;
              // lo que escriben los que ya han acertado solo lo ven los que también lo saben
              if (m.g && guessed[uid] === undefined && !isDrawer && st.phase === 'drawing') return null;
              return <div key={m.k} className={m.g ? 'draw-g' : ''}><b>{m.name}:</b> {m.text}</div>;
            })}
          </div>
          <form onSubmit={send}>
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={80}
              disabled={isDrawer && st.phase === 'drawing'}
              placeholder={isDrawer && st.phase === 'drawing' ? 'Estás dibujando…' : guessed[uid] !== undefined ? '¡Acertaste! Puedes seguir hablando' : 'Escribe tu respuesta…'} />
          </form>
        </div>
      </div>
    </div>
  );
}
