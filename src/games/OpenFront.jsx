import { useEffect, useState } from 'react';

/* OpenFront: se juega en nuestro propio servidor (copia de OpenFront en Render).
   AulaChat publica una tarjeta con el enlace de la partida privada
   y le copia a cada uno su nombre para pegarlo en OpenFront. */

export const OPENFRONT_HOST = 'aulafront.onrender.com';
export const OPENFRONT_HOME = `https://${OPENFRONT_HOST}/`;

// El servidor gratis se duerme a los 15 min sin uso y tarda ~1 min en despertar:
// lo despertamos en cuanto alguien abre OpenFront en AulaChat.
export function wakeOpenFront() {
  fetch(`${OPENFRONT_HOME}api/health`, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
}

// Solo aceptamos enlaces de nuestro servidor (y de openfront.io, por si alguien usa el oficial)
export function cleanOpenFrontUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:') return null;
    const h = u.hostname;
    if (h !== OPENFRONT_HOST && h !== 'openfront.io' && !h.endsWith('.openfront.io')) return null;
    return u.toString().slice(0, 300);
  } catch { return null; }
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/* Paso del menú 🎮: crear la partida en OpenFront y pegar aquí el enlace */
export function OpenFrontSetup({ ctx, onBack, onPost, busy }) {
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const clean = cleanOpenFrontUrl(url);
  const name = ctx.profile.name;
  useEffect(() => { wakeOpenFront(); }, []);
  return (
    <div className="of-setup">
      <ol className="of-steps">
        <li>
          <b>Copia tu nombre</b> para usarlo en OpenFront (la primera vez; luego OpenFront lo recuerda).
          <div className="of-name">
            <code>{name}</code>
            <button type="button" className="btn small" onClick={async () => setCopied(await copy(name))}>{copied ? '✓ Copiado' : '📋 Copiar'}</button>
          </div>
        </li>
        <li>
          <b>Abre OpenFront</b>, pega tu nombre arriba y pulsa <b>Create Lobby</b> (partida privada).
          <div><a className="btn small ghost" href={OPENFRONT_HOME} target="_blank" rel="noopener noreferrer">🌍 Abrir OpenFront</a></div>
          <div className="hint">Si tarda en cargar, espera un minuto: el servidor se estaba despertando.</div>
        </li>
        <li>
          <b>Copia el enlace de la partida</b> (el botón 📋 junto al código, arriba a la derecha) y pégalo aquí:
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={`${OPENFRONT_HOME}game/…`} autoFocus />
          {url && !clean && <div className="alert">Tiene que ser un enlace de {OPENFRONT_HOST}</div>}
        </li>
      </ol>
      <div className="row-end">
        <button className="btn ghost" onClick={onBack}>Atrás</button>
        <button className="btn" disabled={busy || !clean} onClick={() => onPost(clean)}>🌍 Publicar partida</button>
      </div>
    </div>
  );
}

/* Tarjeta en el chat */
export function OpenFrontCard({ ctx, game, hostName }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { wakeOpenFront(); }, []);
  const url = cleanOpenFrontUrl(game?.url);
  if (!url) return <div className="game-card muted">Enlace de OpenFront no válido.</div>;
  const name = ctx.profile.name;
  const join = async () => {
    setCopied(await copy(name)); // así ya lo tienes para pegarlo si OpenFront te lo pide
    window.open(url, '_blank', 'noopener,noreferrer');
  };
  return (
    <div className="game-card of-card">
      <div className="of-card-head">
        <span className="of-globe">🌍</span>
        <div>
          <b>OpenFront · partida privada</b>
          <div className="hint">Creada por {hostName || 'alguien'} · servidor de la clase</div>
        </div>
      </div>
      <div className="of-name">
        <span className="hint">Tu nombre:</span>
        <code>{name}</code>
        <button type="button" className="btn small ghost" onClick={async () => setCopied(await copy(name))}>{copied ? '✓ Copiado' : '📋 Copiar'}</button>
      </div>
      <button className="btn of-join" onClick={join}>▶️ Unirse a la partida</button>
      <p className="hint of-tip">Al unirte se copia tu nombre: si OpenFront no lo tiene todavía, pégalo en la casilla del nombre. Solo hace falta la primera vez.</p>
    </div>
  );
}
