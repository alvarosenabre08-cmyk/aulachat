export function Avatar({ name, color, src, size = 40, onClick }) {
  const style = { width: size, height: size, fontSize: size * 0.45 };
  if (src) {
    return <img className={`avatar ${onClick ? 'clickable' : ''}`} style={style} src={src} alt={name} onClick={onClick} />;
  }
  return (
    <div className={`avatar ${onClick ? 'clickable' : ''}`} style={{ ...style, background: color }} onClick={onClick}>
      {(name || '?').trim().charAt(0).toUpperCase()}
    </div>
  );
}

export function Modal({ title, children, onClose, wide, bare }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${wide ? 'wide' : ''} ${bare ? 'bare' : ''}`}>
        {title && <h2>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Toggle({ checked, onChange, disabled }) {
  return (
    <button type="button" className={`toggle ${checked ? 'on' : ''}`} disabled={disabled}
      onClick={() => onChange(!checked)} aria-pressed={checked}>
      <span />
    </button>
  );
}

/* ---------- icono de sala ---------- */
export function RoomIcon({ room, size = 48, active }) {
  const style = { width: size, height: size, fontSize: size * 0.38 };
  if (room.icon) return <img className={`room-icon ${active ? 'active' : ''}`} style={style} src={room.icon} alt={room.name} />;
  const initials = room.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  return <div className={`room-icon ${active ? 'active' : ''}`} style={style}>{initials}</div>;
}


/* ---------- botón "ir al final" (como Discord) ---------- */
export function JumpToBottom({ show, count, onClick }) {
  if (!show) return null;
  return (
    <div className="jump-bar" onClick={onClick}>
      <span>{count > 0 ? `${count} mensaje${count === 1 ? '' : 's'} nuevo${count === 1 ? '' : 's'}` : 'Estás viendo mensajes antiguos'}</span>
      <span className="jump-go">Ir al final ⬇</span>
    </div>
  );
}
