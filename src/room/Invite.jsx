import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, getDocs, increment, query, serverTimestamp, setDoc, Timestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { Modal } from '../ui';

/* Invitaciones: invites/{codigo} = { roomId, roomName, key, by, byName, expiresAt, maxUses, uses, createdAt }
   El código lleva dentro la "llave" de la sala, así que quien lo tenga entra sin saber la contraseña,
   pero solo mientras no caduque ni se gasten los usos. Nadie puede listar los códigos de otros. */

const ALPHA = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => ALPHA[b % ALPHA.length]).join('');
export const inviteUrl = (code) => `${location.origin}${location.pathname}#/i/${code}`;

const EXPIRES = [
  { label: '30 minutos', ms: 30 * 60e3 },
  { label: '1 hora', ms: 3600e3 },
  { label: '1 día', ms: 86400e3 },
  { label: '7 días', ms: 7 * 86400e3 },
  { label: 'Nunca', ms: 0 },
];
const USES = [0, 1, 5, 10, 25, 50];

function left(inv) {
  const parts = [];
  if (inv.expiresAt) {
    const ms = inv.expiresAt.toMillis() - Date.now();
    if (ms <= 0) return 'caducada';
    const min = Math.max(1, Math.round(ms / 60e3));
    const h = Math.round(min / 60);
    parts.push(min >= 48 * 60 ? `caduca en ${Math.round(min / 1440)} días` : min >= 60 ? `caduca en ${h} h` : `caduca en ${min} min`);
  } else parts.push('no caduca');
  parts.push(inv.maxUses ? `${inv.uses || 0}/${inv.maxUses} usos` : `${inv.uses || 0} usos`);
  return parts.join(' · ');
}
const valid = (inv) => (!inv.expiresAt || inv.expiresAt.toMillis() > Date.now()) && (!inv.maxUses || (inv.uses || 0) < inv.maxUses);

export function InviteModal({ ctx, room, onClose }) {
  const [exp, setExp] = useState(2); // 1 día
  const [uses, setUses] = useState(0);
  const [made, setMade] = useState(null);
  const [mine, setMine] = useState(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = () => getDocs(query(collection(db, 'invites'), where('by', '==', ctx.user.uid)))
    .then((s) => setMine(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.roomId === ctx.roomId)))
    .catch(() => setMine([]));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function create() {
    setBusy(true); setErr(''); setCopied(false);
    try {
      const code = newCode();
      const ms = EXPIRES[exp].ms;
      await setDoc(doc(db, 'invites', code), {
        roomId: ctx.roomId, roomName: room.name.slice(0, 40), key: ctx.keyHash,
        by: ctx.user.uid, byName: ctx.profile.name.slice(0, 24),
        expiresAt: ms ? Timestamp.fromMillis(Date.now() + ms) : null,
        maxUses: uses, uses: 0, createdAt: serverTimestamp(),
      });
      setMade(code);
      copy(code);
      load();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  }

  async function copy(code) {
    try { await navigator.clipboard.writeText(inviteUrl(code)); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* lo ve en el cuadro */ }
  }

  async function revoke(code) {
    if (!confirm('¿Anular esta invitación? El enlace dejará de funcionar.')) return;
    try { await deleteDoc(doc(db, 'invites', code)); if (made === code) setMade(null); load(); } catch (x) { setErr(x.message); }
  }

  return (
    <Modal title={`Invitar a ${room.name}`} onClose={onClose}>
      <p className="muted inv-intro">Quien abra el enlace entrará directamente en la sala{room.locked ? ', sin tener que saber la contraseña' : ''}.</p>
      {made ? (
        <div className="inv-made">
          <input readOnly value={inviteUrl(made)} onFocus={(e) => e.target.select()} />
          <button className="btn" onClick={() => copy(made)}>{copied ? '✓ Copiado' : 'Copiar'}</button>
        </div>
      ) : null}
      <div className="inv-opts">
        <label>Caduca en
          <select value={exp} onChange={(e) => setExp(Number(e.target.value))}>
            {EXPIRES.map((x, i) => <option key={x.label} value={i}>{x.label}</option>)}
          </select>
        </label>
        <label>Número máximo de usos
          <select value={uses} onChange={(e) => setUses(Number(e.target.value))}>
            {USES.map((u) => <option key={u} value={u}>{u ? `${u} ${u === 1 ? 'uso' : 'usos'}` : 'Sin límite'}</option>)}
          </select>
        </label>
      </div>
      <button className="btn inv-create" disabled={busy} onClick={create}>{busy ? 'Creando…' : made ? '🔗 Crear otro enlace' : '🔗 Crear enlace de invitación'}</button>
      {err && <div className="alert">{err}</div>}

      {mine && mine.length > 0 && (
        <>
          <div className="section-label inv-label"><span>TUS INVITACIONES DE ESTA SALA</span></div>
          <div className="inv-list">
            {mine.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)).map((inv) => (
              <div key={inv.id} className={`inv-row ${valid(inv) ? '' : 'dead'}`}>
                <code>{inv.id}</code>
                <span className="muted">{left(inv)}</span>
                <span className="spacer" />
                {valid(inv) && <button className="icon-btn" title="Copiar enlace" onClick={() => copy(inv.id)}>📋</button>}
                <button className="icon-btn" title="Anular" onClick={() => revoke(inv.id)}>🗑️</button>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="row-end"><button className="btn ghost" onClick={onClose}>Cerrar</button></div>
    </Modal>
  );
}

/* Usar una invitación: devuelve { room, key } o lanza un error con un mensaje claro */
export async function redeemInvite(code) {
  let inv;
  try { inv = await getDoc(doc(db, 'invites', code)); } catch { inv = null; }
  if (!inv || !inv.exists()) throw new Error('Esta invitación no existe, ha caducado o ya se ha usado del todo.');
  const v = inv.data();
  const roomSnap = await getDoc(doc(db, 'rooms', v.roomId));
  if (!roomSnap.exists()) throw new Error('La sala de esta invitación ya no existe.');
  const keySnap = await getDoc(doc(db, 'rooms', v.roomId, 'keys', v.key));
  if (!keySnap.exists()) throw new Error('Esta invitación ya no sirve: han cambiado la sala.');
  await updateDoc(inv.ref, { uses: increment(1) }).catch(() => {});
  return { room: { id: roomSnap.id, ...roomSnap.data() }, key: v.key };
}
