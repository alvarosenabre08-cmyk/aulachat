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

/* Botón OpenFront del menú 🎮: abre el juego con la partida privada ya creada y tu nombre.
   Cuando OpenFront nos avisa del código, se publica la tarjeta en el canal.
   Devuelve false si el navegador ha bloqueado la pestaña nueva. */
export function startOpenFront({ ctx, post }) {
  const u = new URL(OPENFRONT_HOME);
  u.searchParams.set('aulahost', '1');
  u.searchParams.set('aulaname', ctx.profile.name);
  // sin "noopener": OpenFront tiene que poder avisarnos de la partida creada
  const w = window.open(u.toString(), '_blank');
  if (!w) return false;
  let done = false;
  const onMsg = (e) => {
    if (done || e.origin !== `https://${OPENFRONT_HOST}`) return;
    const id = e.data && e.data.type === 'aulafront-lobby' ? String(e.data.gameId || '') : '';
    if (!/^[A-Za-z0-9]{6,16}$/.test(id)) return;
    done = true;
    window.removeEventListener('message', onMsg);
    post({ game: { type: 'openfront', url: `${OPENFRONT_HOME}game/${id}` } }).catch(() => {});
  };
  window.addEventListener('message', onMsg);
  // si en 3 minutos no llega nada (servidor caído, pestaña cerrada…), dejamos de esperar
  setTimeout(() => window.removeEventListener('message', onMsg), 3 * 60 * 1000);
  return true;
}
/* ¿Ha terminado la partida? Pregunta a nuestro servidor cada 30 s.
   Devuelve true solo cuando el servidor dice que ya no existe. */
export function useOpenFrontEnded(rawUrl) {
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    const url = rawUrl ? cleanOpenFrontUrl(rawUrl) : null;
    if (!url) return;
    const u = new URL(url);
    const id = (u.pathname.match(/\/game\/([A-Za-z0-9]{6,16})/) || [])[1];
    if (u.hostname !== OPENFRONT_HOST || !id) return;
    let stop = false;
    const check = async () => {
      try {
        const r = await fetch(`${OPENFRONT_HOME}api/aula/game/${id}`, { cache: 'no-store' });
        if (!r.ok) return;
        const j = await r.json();
        if (!stop && j && j.exists === false) setEnded(true);
      } catch { /* servidor dormido: probamos luego */ }
    };
    check();
    const iv = setInterval(check, 30 * 1000);
    return () => { stop = true; clearInterval(iv); };
  }, [rawUrl]);
  return ended;
}
/* Tarjeta en el chat: solo Unirse y Espectar */
export function OpenFrontCard({ ctx, game, hostName }) {
  useEffect(() => { wakeOpenFront(); }, []);
  const url = cleanOpenFrontUrl(game?.url);
  if (!url) return <div className="game-card muted">Enlace de OpenFront no válido.</div>;
  const name = ctx.profile.name;
  const open = (spectate) => {
    const u = new URL(joinUrl(url, name));
    if (spectate) u.searchParams.set('spectate', '');
    window.open(u.toString().replace('spectate=', 'spectate'), '_blank', 'noopener,noreferrer');
  };
  return (
    <div className="game-card of-card">
      <div className="of-card-head">
        <span className="of-globe">🌍</span>
        <div>
          <b>OpenFront · partida privada</b>
          <div className="hint">Creada por {hostName || 'alguien'}</div>
        </div>
      </div>
      <div className="of-btns">
        <button className="btn of-join" onClick={() => open(false)}>▶️ Unirse</button>
        <button className="btn ghost of-spec" onClick={() => open(true)}>👁️ Espectar</button>
      </div>
    </div>
  );
}
