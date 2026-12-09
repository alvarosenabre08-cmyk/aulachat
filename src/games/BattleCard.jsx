import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Modal } from '../ui';
import { FORMATS, formatLabel, randomSeed } from './pokemon/formats';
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

/* Menú de juegos (botón 🎮 del chat) */
export function GameMenu({ ctx, onClose, post }) {
  const [format, setFormat] = useState(FORMATS[0].id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function create() {
    setBusy(true); setErr('');
    try {
      const ref = doc(collection(db, ...ctx.base, 'battles'));
      await setDoc(ref, {
        format, seed: randomSeed(), t1: randomSeed(), t2: randomSeed(),
        p1: { uid: ctx.user.uid, name: ctx.profile.name.slice(0, 24) }, p2: null,
        status: 'open', winner: '', forfeit: '', createdAt: serverTimestamp(),
      });
      await post({ battle: { id: ref.id, format } });
      onClose();
    } catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <Modal title="🎮 Juegos" onClose={onClose}>
      <div className="game-option">
        <div className="game-option-icon">⚔️</div>
        <div>
          <div className="perm-name">Pokémon Random Battle</div>
          <div className="hint">Combate 1 contra 1 con equipos aleatorios, con el simulador de Pokémon Showdown. El primero que acepte es tu rival y el resto puede mirar.</div>
          <select className="game-select" value={format} onChange={(e) => setFormat(e.target.value)}>
            {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </div>
      </div>
      {err && <div className="alert">{err}</div>}
      <div className="row-end">
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn" disabled={busy} onClick={create}>{busy ? 'Creando…' : '⚔️ Lanzar reto'}</button>
      </div>
    </Modal>
  );
}
