export const COLORS = ['#e5484d', '#f76b15', '#e2b203', '#46a758', '#12a594', '#0090ff', '#6e56cf', '#d6409f'];
export const ROLE_COLORS = ['#99aab5', '#e5484d', '#f76b15', '#e2b203', '#46a758', '#12a594', '#0090ff', '#6e56cf', '#d6409f', '#ffffff'];

export const store = {
  get(k, fallback) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
};

export const toDate = (ts) => (ts && ts.toDate ? ts.toDate() : null);
export const hhmm = (d) => (d ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '');
export const dayLabel = (d) => {
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Hoy';
  if (d.toDateString() === y.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
};
export const fullDate = (d) => (d ? d.toLocaleString('es-ES', { dateStyle: 'full', timeStyle: 'short' }) : '');
export const channelName = (s) => s.toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9áéíóúñü_-]/g, '').slice(0, 24);
export const setHash = (h) => history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);

export const fmtSize = (b) => (b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export function toB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64) {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

const readAsDataURL = (file) => new Promise((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(r.result);
  r.onerror = () => ko(new Error('No se pudo leer la imagen'));
  r.readAsDataURL(file);
});

// Reduce una imagen a un cuadrado/máximo de `max` px y la devuelve como dataURL.
export async function resizeImage(file, max, { square = false, type = 'image/webp', quality = 0.85 } = {}) {
  const src = await readAsDataURL(file);
  const img = await new Promise((ok, ko) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ko(new Error('Ese archivo no es una imagen válida'));
    i.src = src;
  });
  let sx = 0; let sy = 0; let sw = img.width; let sh = img.height;
  if (square) { const s = Math.min(sw, sh); sx = (sw - s) / 2; sy = (sh - s) / 2; sw = s; sh = s; }
  const scale = Math.min(1, max / Math.max(sw, sh));
  const c = document.createElement('canvas');
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL(type, quality);
}
export { readAsDataURL };

// Pitido corto para avisos (sin archivos de audio).
let audioCtx = null;
export function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sine'; o.frequency.value = 880;
    g.gain.setValueAtTime(0.08, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + 0.25);
  } catch { /* sin audio */ }
}
