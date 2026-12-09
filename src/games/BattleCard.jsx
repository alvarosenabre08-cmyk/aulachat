import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { formatLabel } from './pokemon/formats';
import { loadPending } from './pokemon/pending';

/* Tarjeta del reto en el chat (no carga el simulador: es ligera). */
export function BattleCard({ ctx, battleId }) {
  const [b, setB] = useState(null);
  const ref = doc(db, ...ctx.base, 'battles', battleId);
  useEffect(() => onSnapshot(ref, (s) => setB(s.exists() ? s.data() : false), () => setB(false)), [battleId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Si elegiste y cerraste el combate, revelar tu elección en cuanto el rival elija
  const meUid = ctx.user.uid;
  const side = b && b.status === 'active' ? (b.p1?.uid === meUid ? 'p1' : b.p2?.uid === meUid ? 'p2' : null) : null;
  useEffect(() => {
    if (!side) return undefined;
    let off = () => {};
    let alive = true;
    loadPending(meUid, battleId).then((p) => {
      if (!p || !alive) return;
      const stepRef = doc(db, ...ctx.base, 'battles', battleId, 'steps', String(p.k));
      const other = side === 'p1' ? 'p2' : 'p1';
      off = onSnapshot(stepRef, (s) => {
        const d = s.data() || {};
        if (d[`${side}h`] && !d[`${side}c`] && d[`${other}h`]) {
          setDoc(stepRef, { [`${side}c`]: p.choice, [`${side}s`]: p.salt }, { merge: true }).catch(() => {});
        }
      }, () => {});
    });
    return () => { alive = false; off(); };
  }, [side, battleId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (b === null) return <div className="battle-card muted">Cargando combate…</div>;
  if (b === false) return <div className="battle-card muted">Combate no disponible.</div>;

  const me = ctx.user.uid;
  const amPlayer = b.p1?.uid === me || b.p2?.uid === me;
  const accept = async () => {
    try { await updateDoc(ref, { p2: { uid: me, name: ctx.profile.name.slice(0, 24) }, status: 'active' }); ctx.openBattle(battleId); }
    catch (e) { ctx.setErr(e.code === 'permission-denied' ? 'Alguien ha aceptado el reto antes que tú.' : e.message); }
  };
  const cancel = () => updateDoc(ref, { status: 'cancelled' }).catch((e) => ctx.setErr(e.message));
  const winnerName = b.winner === b.p1?.uid ? b.p1?.name : b.winner === b.p2?.uid ? b.p2?.name : '';

  return (
    <div className={`battle-card st-${b.status}`}>
      <div className="battle-card-top">
        <span className="battle-card-icon">⚔️</span>
        <div>
          <div className="battle-card-title">{formatLabel(b.format)}</div>
          <div className="battle-card-sub">
            {b.status === 'open' && <><b>{b.p1.name}</b> busca rival</>}
            {b.status === 'cancelled' && <>Reto cancelado</>}
            {(b.status === 'active' || b.status === 'done') && <><b>{b.p1.name}</b> vs <b>{b.p2?.name}</b></>}
          </div>
        </div>
      </div>
      {b.status === 'active' && <div className="battle-card-state">🔴 En curso</div>}
      {b.status === 'done' && <div className="battle-card-state">🏆 Ha ganado <b>{winnerName || '—'}</b>{b.forfeit ? ' (el rival se rindió)' : ''}</div>}
      <div className="battle-card-actions">
        {b.status === 'open' && b.p1.uid !== me && <button className="btn small" onClick={accept}>Aceptar reto</button>}
        {b.status === 'open' && b.p1.uid === me && <button className="btn small ghost" onClick={cancel}>Cancelar reto</button>}
        {b.status === 'active' && <button className="btn small" onClick={() => ctx.openBattle(battleId)}>{amPlayer ? '🎮 Jugar' : '👀 Mirar'}</button>}
        {b.status === 'done' && <button className="btn small ghost" onClick={() => ctx.openBattle(battleId)}>Ver repetición</button>}
      </div>
    </div>
  );
}
