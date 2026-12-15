// ============================================================
// TRIBES ARENA — Sonido sintetizado con WebAudio (sin archivos de audio)
// Volumen según la distancia al jugador y panorama izquierda/derecha según hacia dónde miras.
// ============================================================
TA.Audio = (function () {
  let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
  let vol = +(localStorage.getItem('tribesVol') || 0.7), musicVol = +(localStorage.getItem('tribesMusic') || 0.35);
  const L = { x: 0, y: 0, yaw: 0 };
  const last = {}; // limita sonidos repetidos en el mismo instante

  function init() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(master);
    sfxBus = ctx.createGain(); sfxBus.gain.value = vol; sfxBus.connect(comp);
    musicBus = ctx.createGain(); musicBus.gain.value = musicVol; musicBus.connect(comp);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  function unlock() { if (!init()) return; if (ctx.state === 'suspended') ctx.resume(); }
  ['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, unlock, { passive: true }));

  // ---------- piezas básicas ----------
  function out(g, pan) {
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(sfxBus); }
    else g.connect(sfxBus);
  }
  function env(t0, a, peak, dur) { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t0 + a); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur); return g; }
  function tone(type, f0, f1, dur, peak, pan, delay) {
    const t0 = ctx.currentTime + (delay || 0), o = ctx.createOscillator(), g = env(t0, 0.005, peak, dur);
    o.type = type; o.frequency.setValueAtTime(f0, t0); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    o.connect(g); out(g, pan); o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function noise(dur, peak, filt, f0, f1, pan, delay, q) {
    const t0 = ctx.currentTime + (delay || 0), s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = filt || 'lowpass'; f.Q.value = q || 1;
    f.frequency.setValueAtTime(f0, t0); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = env(t0, 0.004, peak, dur);
    s.connect(f); f.connect(g); out(g, pan); s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.05);
  }

  // ---------- catálogo ----------
  const SFX = {
    swing: (v, p) => noise(0.16, 0.35 * v, 'bandpass', 600, 2600, p, 0, 2),
    heavy: (v, p) => { noise(0.28, 0.45 * v, 'bandpass', 300, 1400, p, 0, 1.5); },
    hit: (v, p) => { noise(0.09, 0.6 * v, 'lowpass', 2200, 400, p); tone('sine', 160, 60, 0.14, 0.7 * v, p); },
    crit: (v, p) => { SFX.hit(v, p); tone('square', 1200, 900, 0.12, 0.18 * v, p, 0.01); tone('sine', 1800, 1500, 0.2, 0.12 * v, p, 0.03); },
    block: (v, p) => { tone('triangle', 820, 780, 0.3, 0.35 * v, p); tone('sine', 1360, 1300, 0.25, 0.2 * v, p); noise(0.05, 0.3 * v, 'highpass', 3000, 0, p); },
    parry: (v, p) => { tone('triangle', 1250, 1200, 0.45, 0.4 * v, p); tone('sine', 2100, 2000, 0.4, 0.25 * v, p); tone('sine', 620, 600, 0.3, 0.2 * v, p); },
    bow: (v, p) => { tone('triangle', 240, 150, 0.18, 0.45 * v, p); noise(0.2, 0.2 * v, 'bandpass', 1800, 600, p, 0.02, 3); },
    throw: (v, p) => noise(0.22, 0.32 * v, 'bandpass', 500, 1800, p, 0, 2),
    pistol: (v, p) => { noise(0.18, 0.8 * v, 'lowpass', 5000, 300, p); tone('sine', 140, 50, 0.15, 0.6 * v, p); },
    musket: (v, p) => { noise(0.45, 0.95 * v, 'lowpass', 4500, 150, p); tone('sine', 110, 35, 0.35, 0.8 * v, p); },
    shotgun: (v, p) => { noise(0.4, 1 * v, 'lowpass', 3500, 120, p); tone('sine', 90, 30, 0.3, 0.9 * v, p); },
    crossbow: (v, p) => { tone('square', 300, 120, 0.06, 0.25 * v, p); noise(0.12, 0.4 * v, 'bandpass', 1200, 400, p, 0.01, 2); },
    harpoon: (v, p) => { tone('sawtooth', 200, 90, 0.25, 0.25 * v, p); noise(0.3, 0.3 * v, 'bandpass', 900, 300, p, 0, 2); },
    chakram: (v, p) => { tone('triangle', 900, 1400, 0.25, 0.18 * v, p); noise(0.25, 0.2 * v, 'bandpass', 2000, 3000, p, 0, 4); },
    boom: (v, p) => { noise(1.0, 1 * v, 'lowpass', 1800, 60, p); tone('sine', 80, 25, 0.8, 1 * v, p); },
    heal: (v, p) => { [523, 659, 784].forEach((f, i) => tone('sine', f, f, 0.25, 0.22 * v, p, i * 0.07)); },
    dash: (v, p) => noise(0.18, 0.4 * v, 'bandpass', 1500, 400, p, 0, 1.5),
    kill: (v, p) => { tone('square', 660, 330, 0.25, 0.18 * v, p); tone('sine', 990, 990, 0.5, 0.15 * v, p, 0.05); },
    bell: (v) => { [523, 1046, 1568, 2093].forEach((f, i) => tone('sine', f, f * 0.995, 1.6 - i * 0.3, (0.3 - i * 0.06) * v)); },
    horn: (v, p) => { const t0 = ctx.currentTime, o = ctx.createOscillator(), lf = ctx.createOscillator(), lg = ctx.createGain(), f = ctx.createBiquadFilter(), g = env(t0, 0.15, 0.4 * v, 1.4);
      o.type = 'sawtooth'; o.frequency.value = 147; lf.frequency.value = 5; lg.gain.value = 3; lf.connect(lg); lg.connect(o.frequency);
      f.type = 'lowpass'; f.frequency.value = 900; o.connect(f); f.connect(g); out(g, p); o.start(t0); lf.start(t0); o.stop(t0 + 1.5); lf.stop(t0 + 1.5); },
    step: (v, p) => noise(0.06, 0.12 * v, 'lowpass', 700 + Math.random() * 300, 200, p),
    snowstep: (v, p) => noise(0.08, 0.14 * v, 'bandpass', 2500, 1200, p, 0, 1),
    trap: (v, p) => { tone('square', 400, 200, 0.08, 0.3 * v, p); tone('triangle', 1600, 1500, 0.15, 0.2 * v, p, 0.02); },
    break: (v, p) => { noise(0.3, 0.6 * v, 'bandpass', 900, 200, p, 0, 1); tone('triangle', 300, 120, 0.2, 0.3 * v, p); },
    ui: (v) => tone('triangle', 880, 990, 0.06, 0.15 * v),
    chest: (v) => { [784, 988, 1175, 1568].forEach((f, i) => tone('triangle', f, f, 0.3, 0.18 * v, 0, i * 0.08)); noise(0.4, 0.15 * v, 'highpass', 4000, 0, 0, 0.3); },
    win: (v) => { [523, 659, 784, 1046].forEach((f, i) => tone('square', f, f, 0.3, 0.12 * v, 0, i * 0.13)); },
    lose: (v) => { [392, 349, 311, 262].forEach((f, i) => tone('triangle', f, f, 0.35, 0.18 * v, 0, i * 0.16)); },
    sudden: (v) => { tone('sawtooth', 110, 90, 1.2, 0.25 * v); tone('sawtooth', 116, 95, 1.2, 0.2 * v); },
  };

  function play(name, v, pan) {
    if (!ctx || ctx.state !== 'running' || vol <= 0 || !SFX[name]) return;
    const now = ctx.currentTime; if (last[name] && now - last[name] < 0.03) return; last[name] = now;
    try { SFX[name](v == null ? 1 : v, pan || 0); } catch (e) { }
  }
  // sonido en una posición del mapa
  function at(name, x, y, v) {
    const dx = x - L.x, dy = y - L.y, d = Math.hypot(dx, dy);
    const att = Math.max(0, 1 - d / 110); if (att <= 0.02) return;
    const ang = Math.atan2(dy, dx) - L.yaw;
    play(name, (v == null ? 1 : v) * att * att, d < 2 ? 0 : Math.sin(ang) * 0.8);
  }
  function listener(x, y, yaw) { L.x = x; L.y = y; L.yaw = yaw || 0; }

  // ---------- música de la lobby (bucle sencillo, pentatónica) ----------
  let musicOn = false, mTimer = null, step = 0;
  const MEL = [0, 2, 4, 7, 9, 7, 4, 2, 0, 4, 7, 12, 9, 7, 4, -3], BASS = [0, 0, -5, -5, -3, -3, -7, -5];
  function note(n) { return 220 * Math.pow(2, n / 12); }
  function music(on) {
    if (on === musicOn) return; musicOn = on; clearInterval(mTimer);
    if (!on) return;
    mTimer = setInterval(() => {
      if (!ctx || ctx.state !== 'running' || musicVol <= 0) return;
      const t0 = ctx.currentTime;
      const blip = (type, f, dur, peak, bus) => { const o = ctx.createOscillator(), g = env(t0, 0.02, peak, dur); o.type = type; o.frequency.value = f; o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + dur + 0.05); };
      if (step % 2 === 0) blip('triangle', note(MEL[(step / 2) % MEL.length]) * 2, 0.45, 0.12, musicBus);
      if (step % 4 === 0) blip('sine', note(BASS[(step / 4) % BASS.length]) / 2, 0.9, 0.18, musicBus);
      if (step % 8 === 4) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000; const g = env(t0, 0.002, 0.05, 0.08); s.connect(f); f.connect(g); g.connect(musicBus); s.start(t0); s.stop(t0 + 0.1); }
      step++;
    }, 190);
  }

  function setVolume(v) { vol = v; localStorage.setItem('tribesVol', v); if (sfxBus) sfxBus.gain.value = v; }
  function setMusic(v) { musicVol = v; localStorage.setItem('tribesMusic', v); if (musicBus) musicBus.gain.value = v; }

  return { play, at, listener, music, setVolume, setMusic, unlock, get volume() { return vol; }, get musicVolume() { return musicVol; } };
})();
