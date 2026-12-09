import { useEffect, useRef, useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Avatar } from '../ui';
import { STATUS, StatusDot } from '../lib/status';

// Barra de abajo a la izquierda: tu avatar, estado y ajustes (como en Discord).
export default function UserBar({ uid, profile, state, nameColor, onSettings }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(profile.customStatus || '');
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const setStatus = (status) => updateDoc(doc(db, 'users', uid), { status }).catch(() => {});
  const saveCustom = () => updateDoc(doc(db, 'users', uid), { customStatus: custom.trim().slice(0, 80) }).catch(() => {});

  return (
    <div className="me-bar" ref={box}>
      <button className="me" onClick={() => setOpen(!open)} title="Cambiar estado">
        <span className="av-wrap">
          <Avatar name={profile.displayName} color={profile.color} src={profile.avatar} size={32} />
          <span className="av-dot"><StatusDot state={state} size={12} border="var(--bg)" /></span>
        </span>
        <span className="me-names">
          <span style={{ color: nameColor || profile.color }}>{profile.displayName}</span>
          <small className="muted">{profile.customStatus || STATUS[state]?.label}</small>
        </span>
      </button>
      <button className="icon-btn" onClick={onSettings} title="Ajustes de usuario">⚙</button>

      {open && (
        <div className="status-menu">
          <div className="status-custom">
            <input placeholder="Estado personalizado…" maxLength={80} value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { saveCustom(); setOpen(false); } }} />
            <button className="btn small" onClick={() => { saveCustom(); setOpen(false); }}>OK</button>
          </div>
          {profile.customStatus && (
            <button className="status-opt" onClick={() => { setCustom(''); updateDoc(doc(db, 'users', uid), { customStatus: '' }); setOpen(false); }}>✕ Borrar estado personalizado</button>
          )}
          {['online', 'idle', 'dnd', 'invisible'].map((s) => (
            <button key={s} className={`status-opt ${profile.status === s ? 'active' : ''}`} onClick={() => { setStatus(s); setOpen(false); }}>
              <StatusDot state={s} size={10} />
              <span>
                {STATUS[s].label}
                {s === 'dnd' && <small className="muted">No suenan los avisos</small>}
                {s === 'invisible' && <small className="muted">Apareces desconectado</small>}
              </span>
            </button>
          ))}
          <div className="status-sep" />
          <button className="status-opt" onClick={() => { setOpen(false); onSettings(); }}>⚙ Editar perfil</button>
        </div>
      )}
    </div>
  );
}
