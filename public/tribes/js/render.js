// ============================================================
// TRIBES ARENA — Dibujado en canvas (lee solo snapshots)
// ============================================================
TA.Renderer = (function () {
  const TEAM = { blue: '#2d7dff', red: '#eb4141' };
  const TEAM_L = { blue: '#8fbaff', red: '#ff9a9a' };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerpAng = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * t; };

  class R {
    constructor(canvas) {
      this.c = canvas; this.g = canvas.getContext('2d');
      this.buf = []; this.fx = []; this.seen = new Set(); this.cam = { x: 0, y: 0 }; this.shake = 0;
      this.interp = 0.11; // segundos de retardo de interpolación (clientes)
    }
    reset() { this.buf = []; this.fx = []; this.seen = new Set(); }
    push(snap, local) {
      if (!snap) return;
      this.buf.push({ s: snap, at: performance.now() / 1000 });
      if (this.buf.length > 6) this.buf.shift();
      this.local = local;
      for (const e of (snap.ev || [])) {
        if (this.seen.has(e.id)) continue;
        this.seen.add(e.id);
        this.onEvent && this.onEvent(e);
        const life = 0.9;
        if (e.k === 'dmg') this.fx.push({ k: 'num', x: e.x + (Math.random() - 0.5) * 2, y: e.y - 2, txt: String(e.v), col: e.s ? '#d9b38c' : e.c ? '#ffd23f' : '#ffffff', big: e.c, t: life, to: e.to });
        else if (e.k === 'heal') this.fx.push({ k: 'num', x: e.x, y: e.y - 2, txt: '+' + e.v, col: '#5fe07a', t: life });
        else if (e.k === 'block') this.fx.push({ k: 'num', x: e.x, y: e.y - 2, txt: 'Bloqueado', col: '#b9c3cc', t: life });
        else if (e.k === 'txt') this.fx.push({ k: 'num', x: e.x, y: e.y - 3, txt: e.s, col: e.c || '#ffe08a', t: 1.2 });
        else if (e.k === 'slash') this.fx.push({ k: 'line', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, col: '#ff9ab0', w: 0.6, t: 0.35, m: 0.35 });
        else if (e.k === 'trail') this.fx.push({ k: 'line', x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, col: '#d8d8d8', w: 0.35, t: e.d || 1.5, m: e.d || 1.5 });
        else if (e.k === 'boom') { this.fx.push({ k: 'ring', x: e.x, y: e.y, r: e.r, col: '#ff6a2a', t: 0.5, m: 0.5 }); this.shake = 0.25; }
        else if (e.k === 'horn') this.fx.push({ k: 'ring', x: e.x, y: e.y, r: e.r, col: '#ffd76a', t: 0.7, m: 0.7 });
        else if (e.k === 'dash') this.fx.push({ k: 'ring', x: e.x, y: e.y, r: 3, col: '#ffffff', t: 0.25, m: 0.25 });
        else if (e.k === 'kill') this.fx.push({ k: 'ring', x: e.x, y: e.y, r: 6, col: '#ffffff', t: 0.6, m: 0.6 });
      }
      if (this.seen.size > 500) this.seen = new Set([...this.seen].slice(-200));
    }

    // snapshot interpolado
    view() {
      const b = this.buf; if (!b.length) return null;
      if (this.local || b.length < 2) return b[b.length - 1].s;
      const t = performance.now() / 1000 - this.interp;
      let i = b.length - 1;
      while (i > 0 && b[i - 1].at > t) i--;
      if (i === 0) return b[0].s;
      const A = b[i - 1], B = b[i];
      if (t >= B.at) return B.s;
      const f = (t - A.at) / Math.max(0.001, B.at - A.at);
      const s = Object.assign({}, B.s);
      const pa = {}; for (const p of (A.s.p || [])) pa[p.id] = p;
      s.p = (B.s.p || []).map(p => { const o = pa[p.id]; return o ? Object.assign({}, p, { x: lerp(o.x, p.x, f), y: lerp(o.y, p.y, f), a: lerpAng(o.a, p.a, f) }) : p; });
      const qa = {}; for (const p of (A.s.pr || [])) qa[p.i] = p;
      s.pr = (B.s.pr || []).map(p => { const o = qa[p.i]; return o ? Object.assign({}, p, { x: lerp(o.x, p.x, f), y: lerp(o.y, p.y, f) }) : p; });
      return s;
    }

    draw(myId, localAim, dt) {
      const s = this.view(); if (!s) return null;
      const c = this.c, g = this.g, W = c.width, H = c.height;
      const map = TA.MAPS[s.map];
      const ps = s.p || [];
      const me = ps.find(p => p.id === myId);
      // cámara
      let focus = me && me.al ? me : ps.find(p => p.al && me && p.tm === me.tm) || ps.find(p => p.al) || { x: map.w / 2, y: map.h / 2 };
      if (s.s === 'ROUND_END' && s.lk && s.slow) focus = { x: s.lk.x, y: s.lk.y };
      const zoom = (s.slow ? 1.25 : 1) * Math.max(H / 62, W / 105);
      this.zoom = lerp(this.zoom || zoom, zoom, 0.1);
      const Z = this.zoom;
      this.cam.x = lerp(this.cam.x || focus.x, focus.x, 0.15); this.cam.y = lerp(this.cam.y || focus.y, focus.y, 0.15);
      // no enseñar demasiado fuera del mapa
      const hw = W / 2 / Z, hh = H / 2 / Z;
      if (map.w > hw * 2) this.cam.x = Math.max(hw - 4, Math.min(map.w - hw + 4, this.cam.x)); else this.cam.x = map.w / 2;
      if (map.h > hh * 2) this.cam.y = Math.max(hh - 4, Math.min(map.h - hh + 4, this.cam.y)); else this.cam.y = map.h / 2;
      let ox = W / 2 - this.cam.x * Z, oy = H / 2 - this.cam.y * Z;
      if (this.shake > 0) { this.shake -= dt; ox += (Math.random() - 0.5) * 8; oy += (Math.random() - 0.5) * 8; }
      this.ox = ox; this.oy = oy;
      const X = x => ox + x * Z, Y = y => oy + y * Z;

      g.fillStyle = '#16131f'; g.fillRect(0, 0, W, H);
      // suelo (en el Cañón solo hay islas y puentes: lo demás es vacío)
      const tile = (x0, y0, w, h) => {
        for (let tx = Math.floor(x0 / 10) * 10; tx < x0 + w; tx += 10) for (let ty = Math.floor(y0 / 10) * 10; ty < y0 + h; ty += 10) {
          const ax = Math.max(tx, x0), ay = Math.max(ty, y0), bx = Math.min(tx + 10, x0 + w), by = Math.min(ty + 10, y0 + h);
          if (bx <= ax || by <= ay) continue;
          g.fillStyle = ((tx + ty) / 10) % 2 ? map.ground : map.ground2;
          g.fillRect(X(ax), Y(ay), (bx - ax) * Z + 1, (by - ay) * Z + 1);
        }
      };
      if (map.floors) {
        const gr = g.createRadialGradient(W / 2, H / 2, 10, W / 2, H / 2, Math.max(W, H));
        gr.addColorStop(0, '#2a1a12'); gr.addColorStop(1, '#07040a');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
        for (const f of map.floors) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(X(f.x) + Z, Y(f.y) + Z * 1.5, f.w * Z, f.h * Z); }
        for (const f of map.floors) {
          if (/Puente/.test(f.name || '')) {
            g.fillStyle = '#7a5532'; g.fillRect(X(f.x), Y(f.y), f.w * Z, f.h * Z);
            g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1;
            for (let xx = f.x; xx < f.x + f.w; xx += 2) { g.beginPath(); g.moveTo(X(xx), Y(f.y)); g.lineTo(X(xx), Y(f.y + f.h)); g.stroke(); }
          } else tile(f.x, f.y, f.w, f.h);
        }
      } else tile(0, 0, map.w, map.h);
      // mitades de color sutiles
      g.fillStyle = 'rgba(45,125,255,0.05)'; g.fillRect(X(0), Y(0), map.w / 2 * Z, map.h * Z);
      g.fillStyle = 'rgba(235,65,65,0.05)'; g.fillRect(X(map.w / 2), Y(0), map.w / 2 * Z, map.h * Z);
      // alturas: plataformas (más claras) y zonas hundidas (más oscuras)
      for (const z of map.zones) {
        const up = z.lv > 0;
        if (z.lv !== 0) {
          if (up) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(X(z.x) + Z * Math.min(2.5, z.lv * 0.18), Y(z.y) + Z * Math.min(3, z.lv * 0.22), z.w * Z, z.h * Z); }
          g.fillStyle = up ? (map.theme === 'snow' ? '#eef3f7' : map.theme === 'canyon' ? '#8c6440' : '#8a6a42') : 'rgba(0,0,0,' + (0.12 + Math.abs(z.lv) * 0.03) + ')';
          g.fillRect(X(z.x), Y(z.y), z.w * Z, z.h * Z);
          g.strokeStyle = up ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.45)'; g.lineWidth = 2; g.strokeRect(X(z.x), Y(z.y), z.w * Z, z.h * Z);
        }
        if (z.covered) { // techado / cubierto: rayas
          g.save(); g.beginPath(); g.rect(X(z.x), Y(z.y), z.w * Z, z.h * Z); g.clip();
          g.strokeStyle = 'rgba(0,0,0,0.13)'; g.lineWidth = Z * 0.5;
          for (let k = -z.h; k < z.w + z.h; k += 4) { g.beginPath(); g.moveTo(X(z.x + k), Y(z.y)); g.lineTo(X(z.x + k - z.h), Y(z.y + z.h)); g.stroke(); }
          g.restore();
        }
        if (z.name && Z > 6) {
          g.fillStyle = 'rgba(255,255,255,0.35)'; g.font = Math.round(Z * 0.9) + 'px sans-serif'; g.textAlign = 'center';
          g.fillText(z.name + (z.lv ? ' (' + (z.lv > 0 ? '+' : '') + z.lv + ')' : ''), X(z.x + z.w / 2), Y(z.y) + Z * 1.3);
        }
      }
      // rampas y escaleras
      for (const r of map.ramps) {
        g.fillStyle = 'rgba(255,240,200,0.18)'; g.fillRect(X(r.x), Y(r.y), r.w * Z, r.h * Z);
        g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.5;
        const horiz = r.w >= r.h;
        for (let k = 0; k < (horiz ? r.w : r.h); k += 1.5) {
          g.beginPath();
          if (horiz) { g.moveTo(X(r.x + k), Y(r.y)); g.lineTo(X(r.x + k), Y(r.y + r.h)); } else { g.moveTo(X(r.x), Y(r.y + k)); g.lineTo(X(r.x + r.w), Y(r.y + k)); }
          g.stroke();
        }
      }
      // zona de aparición
      for (const t of ['blue', 'red']) {
        const bx = map.barrier[t];
        g.fillStyle = t === 'blue' ? 'rgba(45,125,255,0.08)' : 'rgba(235,65,65,0.08)';
        if (t === 'blue') g.fillRect(X(0), Y(0), bx * Z, map.h * Z); else g.fillRect(X(bx), Y(0), (map.w - bx) * Z, map.h * Z);
        for (const sp of map.spawns[t]) { g.fillStyle = t === 'blue' ? 'rgba(45,125,255,0.35)' : 'rgba(235,65,65,0.35)'; g.fillRect(X(sp.x - 3), Y(sp.y - 3), 6 * Z, 6 * Z); }
      }
      // barrera energética
      if (s.s === 'PREP_PHASE' || s.s === 'LOADING_ARENA') {
        const pulse = 0.55 + Math.sin(performance.now() / 180) * 0.25;
        for (const t of ['blue', 'red']) {
          g.strokeStyle = TEAM[t]; g.globalAlpha = pulse; g.lineWidth = Z * 0.7;
          g.beginPath(); g.moveTo(X(map.barrier[t]), Y(0)); g.lineTo(X(map.barrier[t]), Y(map.h)); g.stroke();
          g.globalAlpha = 1;
        }
      }
      // coberturas bajas
      for (const r of map.low) {
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(X(r.x) + Z * 0.3, Y(r.y) + Z * 0.4, r.w * Z, r.h * Z);
        g.fillStyle = map.lowColor || '#8a5f36'; g.fillRect(X(r.x), Y(r.y), r.w * Z, r.h * Z);
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.strokeRect(X(r.x), Y(r.y), r.w * Z, r.h * Z);
      }
      // muros altos
      for (const r of map.walls) {
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(X(r.x) + Z * 0.9, Y(r.y) + Z * 1.2, r.w * Z, r.h * Z);
        g.fillStyle = r.anchor ? '#4c3324' : map.wallColor; g.fillRect(X(r.x), Y(r.y), r.w * Z, r.h * Z);
        g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(X(r.x), Y(r.y), r.w * Z, Math.min(r.h, 1) * Z);
        if (r.anchor) { g.strokeStyle = '#4fa3a5'; g.lineWidth = 2; g.strokeRect(X(r.x) - 2, Y(r.y) - 2, r.w * Z + 4, r.h * Z + 4); }
      }
      if (!map.floors) { g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 3; g.strokeRect(X(0), Y(0), map.w * Z, map.h * Z); }

      // zonas
      for (const z of (s.zn || [])) {
        g.fillStyle = z.k === 'heal' ? 'rgba(95,224,122,0.22)' : 'rgba(245,197,24,0.22)';
        g.strokeStyle = z.k === 'heal' ? '#5fe07a' : '#f5c518'; g.lineWidth = 2;
        g.beginPath(); g.arc(X(z.x), Y(z.y), z.r * Z, 0, 7); g.fill(); g.stroke();
        if (z.k === 'bees') {
          g.fillStyle = '#2b2100';
          const tt = performance.now() / 300;
          for (let i = 0; i < 14; i++) { const a = i * 2.4 + tt * (1 + i % 3), rr = (0.3 + ((i * 37) % 10) / 14) * z.r; g.fillRect(X(z.x + Math.cos(a) * rr), Y(z.y + Math.sin(a) * rr), 3, 3); }
        } else { g.fillStyle = '#c8ffd2'; g.font = 'bold ' + Math.round(Z * 2) + 'px sans-serif'; g.textAlign = 'center'; g.fillText('+', X(z.x), Y(z.y) + Z * 0.7); }
      }
      // trampas
      for (const t of (s.trp || [])) {
        const mine = me && t.tm === me.tm;
        g.globalAlpha = mine ? 0.9 : 0.13;
        g.strokeStyle = '#9a9a9a'; g.lineWidth = Z * 0.35;
        g.beginPath(); g.arc(X(t.x), Y(t.y), Z * 1.2, 0, 7); g.stroke();
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(X(t.x + Math.cos(a) * 1.2), Y(t.y + Math.sin(a) * 1.2)); g.lineTo(X(t.x + Math.cos(a) * 1.7), Y(t.y + Math.sin(a) * 1.7)); g.stroke(); }
        g.globalAlpha = 1;
      }
      // empalizadas
      for (const st of (s.stc || [])) {
        g.strokeStyle = '#6b4320'; g.lineCap = 'round'; g.lineWidth = Z * 1.3;
        g.beginPath(); g.moveTo(X(st.x1), Y(st.y1)); g.lineTo(X(st.x2), Y(st.y2)); g.stroke();
        g.strokeStyle = '#a8743f'; g.lineWidth = Z * 0.7; g.stroke(); g.lineCap = 'butt';
        const mx = (st.x1 + st.x2) / 2, my = (st.y1 + st.y2) / 2;
        bar(g, X(mx) - Z * 3, Y(my) - Z * 2, Z * 6, Z * 0.45, st.hp / st.mx, '#d9b38c');
      }

      // jugadores
      for (const p of ps) this.drawPlayer(g, p, X, Y, Z, s, p.id === myId ? localAim : null, me);
      // proyectiles
      for (const pr of (s.pr || [])) {
        if (pr.o) { const ow = ps.find(q => q.id === pr.o); if (ow) { g.strokeStyle = 'rgba(200,230,230,0.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(ow.x), Y(ow.y)); g.lineTo(X(pr.x), Y(pr.y)); g.stroke(); } }
        this.drawProj(g, pr, X, Y, Z);
      }

      // tormenta
      if (s.sto) {
        g.save();
        g.beginPath(); g.rect(0, 0, W, H); g.arc(X(s.sto.x), Y(s.sto.y), s.sto.r * Z, 0, Math.PI * 2, true);
        g.fillStyle = 'rgba(120,40,190,0.33)'; g.fill('evenodd');
        g.strokeStyle = '#c070ff'; g.lineWidth = 4; g.beginPath(); g.arc(X(s.sto.x), Y(s.sto.y), s.sto.r * Z, 0, 7); g.stroke();
        g.restore();
      }
      // efectos
      this.fx = this.fx.filter(f => (f.t -= dt) > 0);
      for (const f of this.fx) {
        if (f.k === 'num') {
          g.globalAlpha = Math.min(1, f.t * 2); g.font = (f.big ? 'bold ' + Math.round(Z * 1.9) : 'bold ' + Math.round(Z * 1.4)) + 'px sans-serif';
          g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.7)';
          const yy = Y(f.y) - (1 - f.t) * Z * 3;
          g.strokeText(f.txt, X(f.x), yy); g.fillStyle = f.col; g.fillText(f.txt, X(f.x), yy); g.globalAlpha = 1;
        } else if (f.k === 'line') {
          g.globalAlpha = 0.6 * f.t / f.m; g.strokeStyle = f.col; g.lineWidth = Math.max(1.5, Z * f.w); g.lineCap = 'round';
          g.beginPath(); g.moveTo(X(f.x1), Y(f.y1)); g.lineTo(X(f.x2), Y(f.y2)); g.stroke(); g.globalAlpha = 1; g.lineCap = 'butt';
        } else if (f.k === 'ring') {
          const k = 1 - f.t / f.m; g.globalAlpha = f.t / f.m; g.strokeStyle = f.col; g.lineWidth = 4;
          g.beginPath(); g.arc(X(f.x), Y(f.y), f.r * Z * (0.3 + k * 0.7), 0, 7); g.stroke(); g.globalAlpha = 1;
        }
      }
      this.drawMinimap(g, s, map, ps, me);
      return s;
    }

    drawMinimap(g, s, map, ps, me) {
      const MW = Math.min(200, this.c.width * 0.18), k = MW / map.w, MH = map.h * k, ox = 12, oy = 12;
      g.save(); g.globalAlpha = 0.85;
      g.fillStyle = map.floors ? '#120b08' : map.ground2; g.fillRect(ox, oy, MW, MH);
      if (map.floors) { g.fillStyle = map.ground; for (const f of map.floors) g.fillRect(ox + f.x * k, oy + f.y * k, f.w * k, f.h * k); }
      for (const z of map.zones) if (z.lv) { g.fillStyle = z.lv > 0 ? 'rgba(255,255,255,0.3)' : 'rgba(0,0,0,0.3)'; g.fillRect(ox + z.x * k, oy + z.y * k, z.w * k, z.h * k); }
      g.fillStyle = map.lowColor || '#8a5f36'; for (const r of map.low) g.fillRect(ox + r.x * k, oy + r.y * k, Math.max(1, r.w * k), Math.max(1, r.h * k));
      g.fillStyle = map.wallColor; for (const r of map.walls) g.fillRect(ox + r.x * k, oy + r.y * k, Math.max(1, r.w * k), Math.max(1, r.h * k));
      if (s.sto) { g.strokeStyle = '#c070ff'; g.lineWidth = 1.5; g.beginPath(); g.arc(ox + s.sto.x * k, oy + s.sto.y * k, s.sto.r * k, 0, 7); g.stroke(); }
      for (const p of ps) {
        if (!p.al || p.dm) continue;
        g.fillStyle = TEAM[p.tm]; g.beginPath(); g.arc(ox + p.x * k, oy + p.y * k, me && p.id === me.id ? 3.5 : 2.5, 0, 7); g.fill();
        if (me && p.id === me.id) { g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
      }
      g.globalAlpha = 1; g.strokeStyle = 'rgba(255,255,255,0.3)'; g.lineWidth = 1; g.strokeRect(ox, oy, MW, MH);
      g.restore();
    }

    drawPlayer(g, p, X, Y, Z, s, aimOverride, me) {
      const hl = Math.max(-6, Math.min(14, p.lv || 0)), R = TA.PLAYER_R * Z * (1 + hl * 0.012), x = X(p.x), y = Y(p.y), a = aimOverride != null ? aimOverride : p.a;
      if (!p.al) {
        g.globalAlpha = 0.35; g.fillStyle = TEAM[p.tm] || '#888'; g.beginPath(); g.arc(x, y, R * 0.8, 0, 7); g.fill();
        g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - R * 0.5, y - R * 0.5); g.lineTo(x + R * 0.5, y + R * 0.5); g.moveTo(x + R * 0.5, y - R * 0.5); g.lineTo(x - R * 0.5, y + R * 0.5); g.stroke();
        g.globalAlpha = 1; return;
      }
      const lo = p.lo || {}, I = TA.ITEMS;
      // sombra
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(x + R * 0.2, y + R * 0.4, R, R * 0.8, 0, 0, 7); g.fill();
      if (p.spr) { g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; for (let k = 1; k <= 2; k++) { g.beginPath(); g.arc(x - Math.cos(a) * R * k * 0.9, y - Math.sin(a) * R * k * 0.9, R * 0.6, a + 2.2, a + 4.1); g.stroke(); } }
      // aura de buff
      if (p.st & 8) { g.strokeStyle = 'rgba(255,215,106,0.8)'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, R * 1.45, 0, 7); g.stroke(); }
      // arma
      const w = p.dm ? null : p.ac === 'r' ? I[lo.ranged] : I[lo.melee];
      if (w) {
        const lvl = (p.lv2 && p.lv2[w.id]) || 1, fin = TA.finishColor(lvl);
        let len = p.ac === 'r' ? 2.8 : Math.min(5, 1.5 + w.range * 0.35);
        let wa = a;
        if (p.sw >= 0 && p.sa) { // windup: echa el arma atrás · activo: barrido
          const half = p.sa * Math.PI / 360, side = p.hd ? -1 : 1;
          if (p.sw < p.wu) wa = a - side * half * (p.sw / Math.max(0.01, p.wu)) * 1.1;
          else if (p.sw < p.wu + p.wa) wa = a - side * half + side * 2 * half * ((p.sw - p.wu) / Math.max(0.01, p.wa));
          else wa = a + side * half;
        }
        g.strokeStyle = fin || w.color; g.lineWidth = Math.max(3, Z * (p.ac === 'r' ? 0.7 : 0.45)); g.lineCap = 'round';
        g.beginPath(); g.moveTo(x + Math.cos(wa) * R * 0.6, y + Math.sin(wa) * R * 0.6); g.lineTo(x + Math.cos(wa) * (R + len * Z), y + Math.sin(wa) * (R + len * Z)); g.stroke();
        if (w.bow && p.dr > 0) { // tensión del arco
          g.strokeStyle = p.dr >= 1 ? '#ffd23f' : 'rgba(255,255,255,0.7)'; g.lineWidth = 2;
          g.beginPath(); g.arc(x, y, R + 2.6 * Z, a - 0.5, a + 0.5); g.stroke();
          g.beginPath(); g.moveTo(x + Math.cos(a) * R, y + Math.sin(a) * R); g.lineTo(x + Math.cos(a) * (R + (1 + p.dr * 2) * Z), y + Math.sin(a) * (R + (1 + p.dr * 2) * Z)); g.stroke();
        }
        g.lineCap = 'butt';
      }
      // barrido
      if (p.sw >= 0 && p.sr && p.sw >= p.wu && p.sw < p.wu + p.wa + 0.08) {
        const arc = (p.sa || 90) * Math.PI / 180 / 2;
        g.fillStyle = 'rgba(255,255,255,0.22)';
        g.beginPath(); g.moveTo(x, y); g.arc(x, y, (p.sr + TA.PLAYER_R) * Z, a - arc, a + arc); g.closePath(); g.fill();
      }
      // cuerpo
      g.fillStyle = TEAM[p.tm] || '#888'; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill();
      const def = I[lo.defense];
      g.strokeStyle = def ? def.color : '#222'; g.lineWidth = def && def.hp ? Math.max(2, Z * 0.35) : 2; g.stroke();
      g.fillStyle = TEAM_L[p.tm] || '#ccc'; g.beginPath(); g.arc(x + Math.cos(a) * R * 0.45, y + Math.sin(a) * R * 0.45, R * 0.35, 0, 7); g.fill();
      if (p.dm) { g.fillStyle = '#c9a46e'; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); g.strokeStyle = '#6b4a2b'; g.lineWidth = 3; g.stroke(); g.beginPath(); g.moveTo(x, y - R); g.lineTo(x, y + R); g.moveTo(x - R, y); g.lineTo(x + R, y); g.stroke(); }
      // escudo
      if (p.sh) { g.strokeStyle = '#c6d0da'; g.lineWidth = Z * 0.7; g.beginPath(); g.arc(x, y, R * 1.45, a - 1.1, a + 1.1); g.stroke(); }
      if (p.bk) { g.strokeStyle = p.bk === 2 ? '#7ee8fa' : '#ffffff'; g.lineWidth = Z * 0.35; g.beginPath(); g.arc(x, y, R * 1.35, a - 0.8, a + 0.8); g.stroke(); }
      if (p.ea > 0) { g.strokeStyle = '#5fe07a'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, R * 1.25, -Math.PI / 2, -Math.PI / 2 + p.ea * Math.PI * 2); g.stroke(); }
      if (p.st & 128) { g.strokeStyle = '#ffd23f'; g.lineWidth = 2; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 8 * Z, y + Math.sin(a) * 8 * Z); g.stroke(); g.setLineDash([]); }
      // estados
      let icons = '';
      if (p.fat) icons += '😮‍💨'; if (p.st & 1) icons += '💫'; if (p.st & 2) icons += '⛓'; if (p.st & 4) icons += '🐌'; if (p.st & 16) icons += '🩸'; if (p.st & 32) icons += '🔥';
      // nombre y vida
      const isMe = me && p.id === me.id;
      const bw = Z * 4.4, by = y - R - Z * 1.6;
      if (!p.dm) {
        bar(g, x - bw / 2, by, bw, Z * 0.5, p.hp / p.mh, p.tm === 'blue' ? '#4f95ff' : '#ff5a5a');
        if (p.os > 0) bar(g, x - bw / 2, by - Z * 0.55, bw * Math.min(1, p.os / 50), Z * 0.35, 1, '#ffd84a', true);
      }
      g.font = (isMe ? 'bold ' : '') + Math.round(Z * 1.05) + 'px sans-serif'; g.textAlign = 'center';
      g.fillStyle = isMe ? '#ffffff' : '#f1eadf'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3;
      const label = p.n + (p.b ? ' 🤖' : '');
      g.strokeText(label, x, by - Z * 0.7); g.fillText(label, x, by - Z * 0.7);
      if (icons) { g.font = Math.round(Z * 1.2) + 'px sans-serif'; g.fillText(icons, x, y + R + Z * 1.5); }
    }

    drawProj(g, pr, X, Y, Z) {
      const x = X(pr.x), y = Y(pr.y - (pr.h || 0)), a = pr.a;
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = pr.c || '#fff'; g.strokeStyle = pr.c || '#fff';
      switch (pr.ty) {
        case 'arrow': case 'bolt': g.lineWidth = Math.max(2, Z * 0.25); g.beginPath(); g.moveTo(-Z * 1.6, 0); g.lineTo(Z * 0.6, 0); g.stroke(); g.beginPath(); g.moveTo(Z * 0.9, 0); g.lineTo(Z * 0.3, -Z * 0.35); g.lineTo(Z * 0.3, Z * 0.35); g.fill(); break;
        case 'javelin': case 'harpoon': g.lineWidth = Math.max(2, Z * 0.35); g.beginPath(); g.moveTo(-Z * 2.4, 0); g.lineTo(Z * 1, 0); g.stroke(); g.beginPath(); g.moveTo(Z * 1.5, 0); g.lineTo(Z * 0.8, -Z * 0.45); g.lineTo(Z * 0.8, Z * 0.45); g.fill(); break;
        case 'chakram': g.rotate(performance.now() / 50); g.lineWidth = Z * 0.35; g.beginPath(); g.arc(0, 0, Z * 0.9, 0, 7); g.stroke(); g.fillRect(-Z * 0.2, -Z * 0.9, Z * 0.4, Z * 1.8); break;
        case 'bullet': case 'pellet': g.beginPath(); g.arc(0, 0, Z * (pr.ty === 'pellet' ? 0.25 : 0.32), 0, 7); g.fill(); g.globalAlpha = 0.4; g.fillRect(-Z * 2, -Z * 0.12, Z * 2, Z * 0.24); break;
        case 'bolas': g.rotate(performance.now() / 70); g.strokeStyle = '#8a6a44'; g.lineWidth = 2; g.beginPath(); g.moveTo(-Z, 0); g.lineTo(Z, 0); g.stroke(); g.beginPath(); g.arc(-Z, 0, Z * 0.4, 0, 7); g.arc(Z, 0, Z * 0.4, 0, 7); g.fill(); break;
        case 'fireball': { const gr = g.createRadialGradient(0, 0, 1, 0, 0, Z * 1.3); gr.addColorStop(0, '#fff1a8'); gr.addColorStop(0.5, '#ff7a1a'); gr.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, Z * 1.3, 0, 7); g.fill(); break; }
        case 'lob': g.beginPath(); g.arc(0, 0, Z * 0.7, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 1.5; g.stroke(); break;
        default: g.beginPath(); g.arc(0, 0, Z * 0.4, 0, 7); g.fill();
      }
      g.restore();
    }

    toWorld(sx, sy) { const Z = this.zoom || 1; return { x: (sx - (this.ox || 0)) / Z, y: (sy - (this.oy || 0)) / Z }; }
  }

  function bar(g, x, y, w, h, f, col, noBg) {
    if (!noBg) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(x - 1, y - 1, w + 2, h + 2); }
    g.fillStyle = col; g.fillRect(x, y, w * Math.max(0, Math.min(1, f)), h);
  }

  R.TEAM = TEAM;
  return R;
})();
