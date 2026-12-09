import { Component, lazy } from 'react';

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

/* ---------- si algo falla, avisar en vez de dejar la pantalla en negro ---------- */

const isChunkError = (e) => /dynamically imported module|Importing a module script failed|Failed to fetch|ChunkLoadError|Loading chunk/i.test(String(e?.message || e));

export class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) {
    // si es porque hay una versión nueva publicada, recargar una vez
    if (isChunkError(error) && !sessionStorage.getItem('aulachat.reloaded')) {
      sessionStorage.setItem('aulachat.reloaded', '1');
      location.reload();
    }
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const reset = () => { this.setState({ error: null }); this.props.onReset?.(); };
    return (
      <div className={this.props.inline ? 'overlay' : 'center'}>
        <div className="card crash">
          <h2>😵 Algo ha fallado</h2>
          <p className="muted">{isChunkError(error) ? 'Hay una versión nueva de AulaChat. Recarga la página para usarla.' : 'Si se repite, haz una captura de esto y pásasela a quien lleva el chat.'}</p>
          <pre className="crash-msg">{String(error?.message || error).slice(0, 400)}{'\n'}{String(error?.stack || '').split('\n').slice(1, 4).join('\n')}</pre>
          <div className="row-end">
            {this.props.onReset && <button className="btn ghost" onClick={reset}>Cerrar</button>}
            <button className="btn" onClick={() => location.reload()}>🔄 Recargar</button>
          </div>
        </div>
      </div>
    );
  }
}

// lazy() que, si la pieza ya no existe (versión nueva), recarga la página una vez
export const lazyRetry = (fn) => lazy(() => fn().catch((e) => {
  if (isChunkError(e) && !sessionStorage.getItem('aulachat.reloaded')) {
    sessionStorage.setItem('aulachat.reloaded', '1');
    location.reload();
    return new Promise(() => {});
  }
  throw e;
}));
