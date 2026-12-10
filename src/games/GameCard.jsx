import { useEffect, useState } from 'react';
import { arrayUnion, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { GAMES } from './registry';

/* Tarjeta de una partida en el chat: unirse, empezar, jugar o mirar. */
export function GameCard({ ctx, gameId }) {
  const [g, setG] = useState(null);
  const ref = doc(db, ...ctx.base, 'games', gameId);
  useEffect(() => onSnapshot(ref, (s) => setG(s.exists() ? s.data() : false), () => setG(false)), [gameId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (g === null) return <div className="battle-card muted">Cargando partida…</div>;
  if (g === false) return <div className="battle-card muted">Partida no disponible.</div>;

  const me = ctx.user.uid;
  const info = GAMES[g.type] || { name: g.type, icon: '🎮', max: 2 };
  const inGame = g.playerIds.includes(me);
  const isHost = g.host.uid === me;
  const full = g.playerIds.length >= g.max;
  const players = g.players.map((p) => p.name).join(', ');
  const winnerName = g.winner === 'draw' ? 'Empate' : g.players.find((p) => p.uid === g.winner)?.name;

  async function join() {
    try {
      const two = g.max === 2; // en los de 2 jugadores, al unirse empieza la partida
      await updateDoc(ref, {
        players: arrayUnion({ uid: me, name: ctx.profile.name.slice(0, 24) }),
        playerIds: arrayUnion(me),
        ...(two ? { status: 'active' } : {}),
      });
      if (two || g.type === 'haxball') ctx.openGame(gameId);
    } catch (e) { ctx.setErr(e.code === 'permission-denied' ? 'La partida ya ha empezado o está llena.' : e.message); }
  }
  const cancel = () => updateDoc(ref, { status: 'cancelled' }).catch((e) => ctx.setErr(e.message));

  return (
    <div className={`battle-card game-card st-${g.status}`}>
      <div className="battle-card-top">
        <span className="battle-card-icon">{info.icon}</span>
        <div>
          <div className="battle-card-title">{info.name}{g.state?.title ? `: ${g.state.title}` : ''}</div>
          <div className="battle-card-sub">
            {g.status === 'open' && (info.max === 2 ? <><b>{g.host.name}</b> busca rival</> : <>Sala de espera · {g.playerIds.length} jugador{g.playerIds.length === 1 ? '' : 'es'}: {players}</>)}
            {g.status === 'cancelled' && 'Partida cancelada'}
            {(g.status === 'active' || g.status === 'done') && (info.max === 2 ? <><b>{g.players[0]?.name}</b> vs <b>{g.players[1]?.name}</b></> : players)}
          </div>
        </div>
      </div>
      {g.status === 'active' && <div className="battle-card-state">🔴 En curso</div>}
      {g.type === 'haxball' && g.status === 'open' && (
        <div className="battle-card-state">{g.state?.result ? <>Último partido: <b>{g.state.result}</b></> : '⚽ Campo abierto: entra cuando quieras'}</div>
      )}
      {g.status === 'done' && <div className="battle-card-state">🏆 {winnerName === 'Empate' ? 'Empate' : <>Ha ganado <b>{winnerName || '—'}</b></>}</div>}
      <div className="battle-card-actions">
        {g.status === 'open' && !inGame && !full && <button className="btn small" onClick={join}>{info.max === 2 ? 'Aceptar reto' : 'Unirse'}</button>}
        {g.status === 'open' && inGame && info.max > 2 && <button className="btn small" onClick={() => ctx.openGame(gameId)}>{g.type === 'haxball' ? '⚽ Jugar' : isHost ? 'Abrir sala' : 'Entrar a la sala'}</button>}
        {g.status === 'open' && isHost && <button className="btn small ghost" onClick={cancel}>{g.type === 'haxball' ? 'Cerrar campo' : 'Cancelar'}</button>}
        {g.status === 'active' && <button className="btn small" onClick={() => ctx.openGame(gameId)}>{inGame ? '🎮 Jugar' : '👀 Mirar'}</button>}
        {g.status === 'done' && <button className="btn small ghost" onClick={() => ctx.openGame(gameId)}>Ver resultado</button>}
      </div>
    </div>
  );
}
