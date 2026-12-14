import { useEffect, useState } from 'react';
import { doc, onSnapshot, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { formatLabel, formatSides, teamOf } from './pokemon/formats';
import { loadPending } from './pokemon/pending';

/* Tarjeta del reto en el chat (no carga el simulador: es ligera).
   Combates de 2 jugadores (individual o dobles) o de 4 (2 contra 2: p1+p3 contra p2+p4). */
export function BattleCard({ ctx, battleId }) {
  const [b, setB] = useState(null);
  const ref = doc(db, ...ctx.base, 'battles', battleId);
  useEffect(() => onSnapshot(ref, (s) => setB(s.exists() ? s.data() : false), () => setB(false)), [battleId]); // eslint-disable-line react-hooks/exhaustive-deps

  const meUid = ctx.user.uid;
  const sides = b ? formatSides(b.format) : ['p1', 'p2'];
  const side = b && b.status === 'active' ? sides.find((s) => b[s]?.uid === meUid) || null : null;

  // Si elegiste y cerraste el combate, revelar tu elección en cuanto los demás elijan
  useEffect(() => {
    if (!side) return undefined;
    let off = () => {};
    let alive = true;
    loadPending(meUid, battleId).then((p) => {
      if (!p || !alive) return;
      const stepRef = doc(db, ...ctx.base, 'battles', battleId, 'steps', String(p.k));
      const others = (p.need || sides).filter((s) => s !== side);
      off = onSnapshot(stepRef, (s) => {
        const d = s.data() || {};
        if (d[`${side}h`] && !d[`${side}c`] && others.every((o) => d[`${o}h`])) {
          setDoc(stepRef, { [`${side}c`]: p.choice, [`${side}s`]: p.salt }, { merge: true }).catch(() => {});
        }
      }, () => {});
    });
    return () => { alive = false; off(); };
  }, [side, battleId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (b === null) return <div className="battle-card muted">Cargando combate…</div>;
  if (b === false) return <div className="battle-card muted">Combate no disponible.</div>;

  const amPlayer = sides.some((s) => b[s]?.uid === meUid);
  const four = sides.length === 4;
  const names = (t) => sides.filter((s) => teamOf(s) === t && b[s]).map((s) => b[s].name);

  // Ocupar un hueco libre (con transacción: si dos se apuntan a la vez, solo entra uno)
  const join = async (team) => {
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const d = snap.data();
        if (!d || d.status !== 'open') throw new Error('taken');
        if (sides.some((s) => d[s]?.uid === meUid)) throw new Error('already');
        const free = sides.filter((s) => !d[s] && (!team || teamOf(s) === team));
        if (!free.length) throw new Error('taken');
        const slot = free[0];
        const full = sides.every((s) => s === slot || d[s]);
        tx.update(ref, { [slot]: { uid: meUid, name: ctx.profile.name.slice(0, 24) }, status: full ? 'active' : 'open' });
      });
      ctx.openBattle(battleId);
    } catch (e) {
      ctx.setErr(e.message === 'taken' || e.code === 'permission-denied' ? 'Ese hueco ya está ocupado.' : e.message === 'already' ? 'Ya estás en este combate.' : e.message);
    }
  };
  const cancel = () => updateDoc(ref, { status: 'cancelled' }).catch((e) => ctx.setErr(e.message));

  const winTeam = b.winner ? teamOf(sides.find((s) => b[s]?.uid === b.winner) || '') : '';
  const winnerName = b.winner ? names(winTeam).join(' y ') : '';
  const freeIn = (t) => sides.some((s) => !b[s] && teamOf(s) === t);

  return (
    <div className={`battle-card st-${b.status}`}>
      <div className="battle-card-top">
        <span className="battle-card-icon">⚔️</span>
        <div>
          <div className="battle-card-title">{formatLabel(b.format)}</div>
          <div className="battle-card-sub">
            {b.status === 'open' && !four && <><b>{b.p1.name}</b> busca rival</>}
            {b.status === 'open' && four && (
              <>Equipo 1: <b>{names('A').join(' y ')}</b>{freeIn('A') && ' + hueco libre'} · Equipo 2: <b>{names('B').join(' y ') || '—'}</b>{freeIn('B') && ` (${sides.filter((s) => !b[s] && teamOf(s) === 'B').length} libres)`}</>
            )}
            {b.status === 'cancelled' && <>Reto cancelado</>}
            {(b.status === 'active' || b.status === 'done') && <><b>{names('A').join(' y ')}</b> vs <b>{names('B').join(' y ')}</b></>}
          </div>
        </div>
      </div>
      {b.status === 'active' && <div className="battle-card-state">🔴 En curso</div>}
      {b.status === 'done' && <div className="battle-card-state">🏆 {four ? 'Han ganado' : 'Ha ganado'} <b>{winnerName || '—'}</b>{b.forfeit ? ' (el rival se rindió)' : ''}</div>}
      <div className="battle-card-actions">
        {b.status === 'open' && !amPlayer && !four && <button className="btn small" onClick={() => join(null)}>Aceptar reto</button>}
        {b.status === 'open' && !amPlayer && four && freeIn('A') && <button className="btn small" onClick={() => join('A')}>Unirse al equipo 1</button>}
        {b.status === 'open' && !amPlayer && four && freeIn('B') && <button className="btn small" onClick={() => join('B')}>Unirse al equipo 2</button>}
        {b.status === 'open' && b.p1.uid === meUid && <button className="btn small ghost" onClick={cancel}>Cancelar reto</button>}
        {b.status === 'open' && amPlayer && b.p1.uid !== meUid && <span className="hint">Esperando jugadores…</span>}
        {b.status === 'active' && <button className="btn small" onClick={() => ctx.openBattle(battleId)}>{amPlayer ? '🎮 Jugar' : '👀 Mirar'}</button>}
        {b.status === 'done' && <button className="btn small ghost" onClick={() => ctx.openBattle(battleId)}>Ver repetición</button>}
      </div>
    </div>
  );
}
