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

// Enlace para entrar con tu nombre de AulaChat (lo lee nuestra copia de OpenFront)
export function joinUrl(url, name) {
  const u = new URL(url);
  if (u.hostname === OPENFRONT_HOST) u.searchParams.set('aulaname', name);
  return u.toString();
}

/* Paso del menú 🎮: crear la partida en nuestro servidor; la tarjeta se publica sola */
export function OpenFrontSetup({ ctx, onBack, onPost, busy }) {
  const [waiting, setWaiting] = useState(false);
  const [manual, setManual] = useState(false);
  const [url, setUrl] = useState('');
  const clean = cleanOpenFrontUrl(url);
  const name = ctx.profile.name;
  useEffect(() => { wakeOpenFront(); }, []);

  // OpenFront nos avisa (desde la pestaña que abrimos) cuando la partida está creada
  useEffect(() => {
    if (!waiting) return undefined;
    const onMsg = (e) => {
      if (e.origin !== `https://${OPENFRONT_HOST}`) return;
      const id = e.data && e.data.type === 'aulafront-lobby' ? String(e.data.gameId || '') : '';
      if (!/^[A-Za-z0-9]{6,16}$/.test(id)) return;
      setWaiting(false);
      onPost(`${OPENFRONT_HOME}game/${id}`);
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  function create() {
    const u = new URL(OPENFRONT_HOME);
    u.searchParams.set('aulahost', '1');
    u.searchParams.set('aulaname', name);
    // sin "noopener": OpenFront tiene que poder avisarnos de la partida creada
    const w = window.open(u.toString(), '_blank');
    if (w) setWaiting(true); else setManual(true);
  }

  return (
    <div className="of-setup">
      {!waiting ? (
        <>
          <p>Se abrirá OpenFront en otra pestaña con tu nombre (<b>{name}</b>) y una <b>partida privada creada</b>. La tarjeta para que se unan los demás se publica sola en el canal.</p>
          <button className="btn of-join" disabled={busy} onClick={create}>🌍 Crear partida</button>
        </>
      ) : (
        <div className="of-wait">
          <div className="of-spinner" />
          <div>
            <b>Creando la partida…</b>
            <div className="hint">Mira la pestaña nueva de OpenFront. Si el servidor estaba dormido, tarda hasta 1 minuto. En cuanto se cree, la tarjeta se publica sola.</div>
          </div>
        </div>
      )}
      <button type="button" className="of-manual-toggle" onClick={() => setManual(!manual)}>{manual ? '▾' : '▸'} ¿No se publica sola? Pega el enlace a mano</button>
      {manual && (
        <div className="of-manual">
          <div className="hint">En OpenFront, copia el enlace con el botón 📋 junto al código (arriba a la derecha) y pégalo aquí:</div>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={`${OPENFRONT_HOME}game/…`} />
          {url && !clean && <div className="alert">Tiene que ser un enlace de {OPENFRONT_HOST}</div>}
          <div className="row-end"><button className="btn small" disabled={busy || !clean} onClick={() => onPost(clean)}>Publicar partida</button></div>
        </div>
      )}
      <div className="row-end"><button className="btn ghost" onClick={onBack}>Atrás</button></div>
    </div>
  );
}

/* Tarjeta en el chat */
export function OpenFrontCard({ ctx, game, hostName }) {
  useEffect(() => { wakeOpenFront(); }, []);
  const url = cleanOpenFrontUrl(game?.url);
  if (!url) return <div className="game-card muted">Enlace de OpenFront no válido.</div>;
  const name = ctx.profile.name;
  const own = new URL(url).hostname === OPENFRONT_HOST;
  return (
    <div className="game-card of-card">
      <div className="of-card-head">
        <span className="of-globe">🌍</span>
        <div>
          <b>OpenFront · partida privada</b>
          <div className="hint">Creada por {hostName || 'alguien'} · {own ? 'servidor de la clase' : 'openfront.io'}</div>
        </div>
      </div>
      <button className="btn of-join" onClick={() => window.open(joinUrl(url, name), '_blank', 'noopener,noreferrer')}>▶️ Unirse como {name}</button>
      {own && <p className="hint of-tip">Entras directamente con tu nombre de AulaChat. Si el servidor estaba dormido, la primera vez tarda hasta 1 minuto.</p>}
    </div>
  );
}
