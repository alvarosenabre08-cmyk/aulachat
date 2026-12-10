// Sonidos opcionales, generados con Web Audio (sin archivos)
let ctx = null;
function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
  return ctx;
}
function tone(freq, dur = 0.06, type = 'sine', vol = 0.05, delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  click: () => tone(520 + Math.random() * 80, 0.04, 'triangle', 0.035),
  buy: () => { tone(660, 0.05, 'square', 0.03); tone(880, 0.06, 'square', 0.03, 0.05); },
  achievement: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.12, 'triangle', 0.05, i * 0.08)),
  golden: () => [880, 1175, 1568].forEach((f, i) => tone(f, 0.1, 'sine', 0.06, i * 0.06)),
  ascend: () => [262, 330, 392, 523, 659, 784].forEach((f, i) => tone(f, 0.3, 'sine', 0.05, i * 0.12)),
};
