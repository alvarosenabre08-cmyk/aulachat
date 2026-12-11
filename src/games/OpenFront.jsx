import { useState } from 'react';

/* OpenFront: se juega en la web oficial (openfront.io).
   AulaChat solo publica una tarjeta con el enlace de la partida privada
   y le copia a cada uno su nombre para pegarlo en OpenFront. */

export const OPENFRONT_HOME = 'https://openfront.io/';

// Solo aceptamos enlaces de openfront.io (o sus subdominios, como beta.openfront.io)
export function cleanOpenFrontUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:') return null;
    if (u.hostname !== 'openfront.io' && !u.hostname.endsWith('.openfront.io')) return null;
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
          <b>Abre OpenFront</b>, pega tu nombre arriba y crea una <b>partida privada</b>.
          <div><a className="btn small ghost" href={OPENFRONT_HOME} target="_blank" rel="noopener noreferrer">🌍 Abrir openfront.io</a></div>
        </li>
        <li>
          <b>Copia el enlace de la partida</b> que te da OpenFront y pégalo aquí:
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://openfront.io/…" autoFocus />
          {url && !clean && <div className="alert">Tiene que ser un enlace de openfront.io</div>}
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
          <div className="hint">Creada por {hostName || 'alguien'} · se juega en openfront.io</div>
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
