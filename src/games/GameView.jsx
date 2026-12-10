import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { GAMES } from './registry';
import Connect4 from './c4/Connect4';
import ChessGame from './chess/ChessGame';
import Quiz from './quiz/Quiz';
import Draw from './draw/Draw';
import { lazyRetry } from '../ui';
import { Suspense } from 'react';
import { updateDoc } from 'firebase/firestore';

const Haxball = lazyRetry(() => import('./haxball/Haxball'));

/* Ventana de una partida (se carga solo al abrir un juego). */
export default function GameView({ base, gid, uid, profile, onClose }) {
  const [g, setG] = useState(null);
  const [err, setErr] = useState('');
  const gref = doc(db, ...base, 'games', gid);
  useEffect(() => onSnapshot(gref, (s) => setG(s.exists() ? s.data() : false), (e) => setErr(e.message)), [gid]); // eslint-disable-line react-hooks/exhaustive-deps

  const info = g ? GAMES[g.type] : null;
  const props = { g, gref, base, gid, uid, me: { uid, name: (profile.name || profile.displayName || '').slice(0, 24) }, setErr };
  let body;
  if (g === null) body = <div className="pk-center muted">Cargando…</div>;
  else if (g === false) body = <div className="pk-center muted">Esta partida ya no existe.</div>;
  else if (g.status === 'cancelled') body = <div className="pk-center muted">La partida se canceló.</div>;
  else if (info.max === 2 && g.status === 'open') body = <div className="pk-center">{info.icon} Esperando a que alguien acepte el reto de <b>{g.host.name}</b>…</div>;
  else if (g.type === 'c4') body = <Connect4 {...props} />;
  else if (g.type === 'chess') body = <ChessGame {...props} />;
  else if (g.type === 'quiz') body = <Quiz {...props} />;
  else if (g.type === 'draw') body = <Draw {...props} />;
  else if (g.type === 'haxball') {
    body = (
      <div className="hx-root hx-wrap">
        <Suspense fallback={<div className="pk-center muted">Cargando el campo…</div>}>
          <Haxball embed={{
            name: props.me.name || 'Jugador',
            code: g.state.code,
            roomName: g.state.name,
            onLeave: onClose,
            onResult: (r) => {
              if (!g.playerIds.includes(uid)) return;
              const txt = `🔴 ${r.red} - ${r.blue} 🔵${r.winner === 'red' ? ' · ganan los rojos' : r.winner === 'blue' ? ' · ganan los azules' : ''}`;
              updateDoc(gref, { 'state.result': txt }).catch(() => {});
            },
          }} />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="overlay pk-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`pk-window game-window gw-${g?.type || ''}`}>
        <header className="pk-head">
          <b>{info?.icon} {info?.name}{g?.state?.title ? `: ${g.state.title}` : ''}</b>
          {g && info?.max === 2 && g.players.length === 2 && <span className="muted">{g.players[0].name} vs {g.players[1].name}</span>}
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} title="Cerrar">✕</button>
        </header>
        {err && <div className="alert inline" onClick={() => setErr('')}>{err}</div>}
        {body}
      </div>
    </div>
  );
}

/* Cosas comunes */
export function PlayersBar({ g, uid, scores, extra }) {
  const list = [...g.players].sort((a, b) => (scores ? (scores[b.uid] || 0) - (scores[a.uid] || 0) : 0));
  return (
    <div className="players-bar">
      {list.map((p, i) => (
        <div key={p.uid} className={`player-chip ${p.uid === uid ? 'me' : ''}`}>
          {scores && <span className="rank">#{i + 1}</span>}
          <span className="pname">{p.name}{p.uid === g.host.uid ? ' 👑' : ''}</span>
          {scores && <b>{scores[p.uid] || 0}</b>}
          {extra?.(p)}
        </div>
      ))}
    </div>
  );
}
