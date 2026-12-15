// ============================================================
// TRIBES ARENA — Lobby 3D caminable (prado con montañas, tablones, maniquí, cofre, armero, plataformas)
// ============================================================
TA.Lobby3D = (function () {
  const T = window.THREE, W3 = TA.W3;

  class Lobby {
    constructor(canvas, overlay, onInteract) {
      this.c = canvas; this.ov = overlay; this.g = overlay.getContext('2d'); this.onInteract = onInteract;
      this.gl = new T.WebGLRenderer({ canvas, antialias: true });
      this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      W3.setupRenderer(this.gl);
      this.camera = new T.PerspectiveCamera(60, 16 / 9, 0.3, 1500);
      this.keys = {}; this.yaw = -Math.PI / 2; this.pitch = 0.32; this.running = false;
      this.p = { x: 0, z: 22, vy: 0, y: 0, walk: 0 };
      this.build();
      this.bindInput();
    }

    board(lines, w, h) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 320;
      const g = cv.getContext('2d');
      g.fillStyle = '#5a3b22'; g.fillRect(0, 0, 512, 320);
      g.fillStyle = '#e8d5b0'; g.fillRect(14, 14, 484, 292);
      g.fillStyle = '#2b1d10'; g.textAlign = 'center';
      lines.forEach((l, i) => { g.font = (i === 0 ? 'bold 38px' : '24px') + ' sans-serif'; g.fillText(l, 256, 58 + i * (i === 0 ? 0 : 36) + (i ? 28 : 0)); });
      const tex = new T.CanvasTexture(cv);
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex }));
      return m;
    }

    build() {
      const s = this.scene = new T.Scene(), th = W3.THEMES.meadow;
      W3.lights(s, th);
      s.fog = new T.Fog(th.fog, 90, 380);
      const gg = new T.PlaneGeometry(900, 900); const guv = gg.attributes.uv; for (let i = 0; i < guv.count; i++) guv.setXY(i, guv.getX(i) * 225, guv.getY(i) * 225);
      const ground = new T.Mesh(gg, W3.tmat('grass', 0x6aa242)); ground.receiveShadow = true;
      ground.rotation.x = -Math.PI / 2; s.add(ground);
      // camino y plaza de piedra (en bloques)
      const plaza = W3.tbox(32, 0.3, 32, 'stone', 0xc2b9a2, 4); plaza.position.y = 0.15; s.add(plaza);
      const path = W3.tbox(7, 0.2, 90, 'dirt', 0xb09a74, 3); path.position.set(0, 0.1, 45); s.add(path);
      W3.scatter(s, 4000, [-140, -140, 280, 280], (x, z) => Math.hypot(x, z) > 17 && Math.abs(x) > 4 && Math.hypot(x + 26, z + 6) > 8 && Math.hypot(x - 26, z + 6) > 8, 0x5a9438, [0.22, 0.6, 0.22], () => 0);
      for (let i = 0; i < 40; i++) { const a = i * 2.39, r = 25 + (i * 37) % 90; const fl = W3.box(0.5, 0.5, 0.5, [0xffd23f, 0xff6b6b, 0xffffff, 0xb57bff][i % 4]); fl.position.set(Math.cos(a) * r, 0.9, Math.sin(a) * r); s.add(fl); const st = W3.box(0.15, 0.8, 0.15, 0x3f7a2a); st.position.set(Math.cos(a) * r, 0.4, Math.sin(a) * r); s.add(st); }
      // montañas y árboles
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; s.add(W3.mountain(Math.cos(a) * 260, Math.sin(a) * 260, 80 + (i % 4) * 25, 60 + (i % 3) * 15, 0x7f9c7a, true)); }
      let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 90; i++) { const a = rnd() * Math.PI * 2, r = 70 + rnd() * 110; s.add(W3.tree(Math.cos(a) * r, Math.sin(a) * r, false, 0.8 + rnd() * 0.9)); }
      this.obst = [];
      this.inter = [];
      // plataformas de equipo
      for (const [t, x] of [['blue', -26], ['red', 26]]) {
        const col = W3.TEAM[t];
        const disc = new T.Mesh(new T.CylinderGeometry(7, 7.5, 0.6, 32), W3.mat(col, { emissive: col, emissiveIntensity: 0.45 })); disc.position.set(x, 0.3, -6); s.add(disc);
        const ring = new T.Mesh(new T.TorusGeometry(7.2, 0.25, 6, 40), new T.MeshBasicMaterial({ color: 0xffffff })); ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.65, -6); s.add(ring);
        const sign = this.board([t === 'blue' ? 'EQUIPO AZUL' : 'EQUIPO ROJO', 'Súbete y pulsa E', 'para jugar'], 10, 6); sign.position.set(x, 9, -14); s.add(sign);
        const post = W3.box(0.6, 6, 0.6, 0x5a3b22); post.position.set(x, 3, -14.2); s.add(post);
        this.inter.push({ kind: 'play', x, z: -6, r: 7.5, label: 'Jugar (abrir menú PLAY)' });
      }
      // maniquí de pruebas
      const dummy = W3.avatar({ dummy: true }); dummy.position.set(-18, 0, 14); dummy.rotation.y = 0.6; s.add(dummy); this.dummy = dummy;
      this.obst.push({ x: -18, z: 14, r: 1.6 });
      this.inter.push({ kind: 'training', x: -18, z: 14, r: 5, label: 'Maniquí de pruebas' });
      // cofre (cajas)
      const chest = new T.Group();
      const cb = W3.tbox(4, 2.4, 2.6, 'planks', 0x9b6534, 2); cb.position.y = 1.2; chest.add(cb);
      const lid = W3.tbox(4.1, 0.9, 2.7, 'planks', 0xb07a44, 2); lid.position.y = 2.8; chest.add(lid);
      const lock = W3.box(0.6, 0.8, 0.2, 0xffcf3f); lock.position.set(0, 2.2, 1.35); chest.add(lock);
      for (const x of [-1.9, 1.9]) { const b = W3.box(0.25, 3.3, 2.75, 0xffcf3f); b.position.set(x, 1.65, 0); chest.add(b); }
      chest.position.set(18, 0, 14); chest.rotation.y = -0.6; s.add(chest); this.chest = chest;
      this.obst.push({ x: 18, z: 14, r: 2.6 });
      this.inter.push({ kind: 'crates', x: 18, z: 14, r: 5.5, label: 'Abrir cajas (COLLECTION)' });
      // armero (loadout)
      const rack = new T.Group();
      const frame = W3.box(7, 0.5, 1, 0x5a3b22); frame.position.y = 4.5; rack.add(frame);
      for (const x of [-3.3, 3.3]) { const leg = W3.box(0.5, 5, 0.8, 0x5a3b22); leg.position.set(x, 2.5, 0); rack.add(leg); }
      ['IronSword', 'TribalSpear', 'BattleAxe', 'ShortBow', 'Katana'].forEach((id, i) => {
        const holder = new T.Group(); holder.position.set(-2.6 + i * 1.3, 4.2, 0.3); holder.rotation.x = -Math.PI / 2;
        const fake = { userData: { weapon: holder, weaponId: null } }; W3.setWeapon(fake, id); rack.add(holder);
      });
      rack.position.set(-10, 0, 30); rack.rotation.y = 0.4; s.add(rack);
      this.obst.push({ x: -10, z: 30, r: 3.5 });
      this.inter.push({ kind: 'inventory', x: -10, z: 30, r: 6, label: 'Armero (LOADOUT)' });
      // tablón de niveles
      this.levelBoard = new T.Group(); this.levelBoard.position.set(10, 0, 30); this.levelBoard.rotation.y = -0.4; s.add(this.levelBoard);
      for (const x of [-4.6, 4.6]) { const p = W3.box(0.6, 8, 0.6, 0x5a3b22); p.position.set(x, 4, -0.2); this.levelBoard.add(p); }
      this.obst.push({ x: 10, z: 30, r: 4 });
      this.inter.push({ kind: 'levels', x: 10, z: 30, r: 6, label: 'Tablón de niveles' });
      this.refreshBoard();
      // tablón de controles
      const ctrl = this.board(['CÓMO SE JUEGA', 'WASD moverse · Ratón apuntar', 'Clic izq. atacar · Clic der. especial', 'Q esquivar · E utilidad · F escudo', '1/2 cambiar arma · Shift correr'], 11, 7);
      ctrl.position.set(0, 7, -24); s.add(ctrl);
      for (const x of [-5.2, 5.2]) { const p = W3.box(0.6, 10, 0.6, 0x5a3b22); p.position.set(x, 5, -24.2); s.add(p); }
      // estatua dorada
      const ped = W3.tbox(6, 3, 6, 'stone', 0xb0b0b0, 2); ped.position.set(0, 1.5, 0); s.add(ped);
      const ped2 = W3.tbox(7.5, 0.8, 7.5, 'stone', 0x9a9a9a, 2); ped2.position.set(0, 0.4, 0); s.add(ped2);
      const statue = W3.avatar({ color: 0xe6b422, skin: 0xe6b422, pants: 0xc9971a, hair: 0xe6b422 }); statue.scale.setScalar(1.6); statue.position.set(0, 3, 0); s.add(statue);
      W3.setWeapon(statue, 'Scythe'); statue.userData.armR.rotation.x = -2.6; statue.userData.armL.rotation.x = -0.4;
      this.obst.push({ x: 0, z: 0, r: 4.5 });
      // ambiente: hoguera, antorchas, estandartes, tiendas
      W3.campfire(s, 15, 46); this.obst.push({ x: 15, z: 46, r: 2.4 });
      for (const [t, x] of [['blue', -26], ['red', 26]]) { W3.torch(s, x - 8, -6, 0); W3.torch(s, x + 8, -6, 0); W3.banner(s, x, -18, t, 12); }
      W3.tent(s, -40, 40, 0.8, 0x3a6fc2); W3.tent(s, 40, 40, -0.8, 0xc24a3a); this.obst.push({ x: -40, z: 40, r: 4 }, { x: 40, z: 40, r: 4 });
      W3.barrel(s, -34, 44); W3.barrel(s, 34, 44); W3.crate(s, -35, 36); W3.crate(s, 35, 36);
      W3.ambient(s, 'pollen');
      // jugador y aldeanos
      this.me = W3.avatar({ color: 0x2fa36b, seed: 3 }); s.add(this.me);
      this.npcs = [];
      const names = ['Grok', 'Urza', 'Mina', 'Brann', 'Kesh', 'Ayla', 'Toko'];
      const cols = [0x2d7dff, 0xeb4141, 0x9b6bd6, 0xf2c14e, 0x4fa3a5, 0xe05d78, 0x6b5b4b];
      const weps = ['Katana', 'IronSword', 'ShortBow', 'TwinAxes', 'Musket', 'Scythe', 'TribalSpear'];
      names.forEach((n, i) => {
        const av = W3.avatar({ color: cols[i], seed: i }); W3.setWeapon(av, weps[i]);
        const a = i / names.length * Math.PI * 2;
        av.position.set(Math.cos(a) * 30, 0, Math.sin(a) * 30 + 5); s.add(av);
        this.npcs.push({ av, name: n, tx: av.position.x, tz: av.position.z, wait: Math.random() * 3, walk: 0 });
      });
      this.refreshBoard();
    }

    refreshBoard() {
      const p = TA.Data.get();
      if (this.lbMesh) this.levelBoard.remove(this.lbMesh);
      this.lbMesh = this.board(['TABLÓN', (p.name || 'Jugador') + ' — Nivel ' + p.level, 'Partidas ' + p.stats.matches + ' · Victorias ' + p.stats.wins, 'Bajas ' + p.stats.kills + ' · Racha ' + p.winStreak, 'Cajas: ' + (p.crates.Wooden + p.crates.Iron + p.crates.Golden)], 9, 5.6);
      this.lbMesh.position.set(0, 5.4, 0.15); this.levelBoard.add(this.lbMesh);
      // ficha del jugador
      const need = TA.xpRequired(p.level);
      const $ = s => document.querySelector(s);
      $('#pc-lvl').textContent = p.level; $('#pc-name').textContent = p.name || 'Jugador';
      $('#pc-xp').style.width = Math.min(100, p.xp / need * 100) + '%'; $('#pc-xptxt').textContent = 'Nivel ' + p.level + ' · ' + p.xp + ' / ' + need + ' XP';
      $('#l3-pts').textContent = 'Equipamiento ' + TA.loadoutPoints(TA.Data.loadout()) + '/' + TA.BUDGET;
      if (this.me) W3.setWeapon(this.me, TA.Data.loadout().melee);
    }

    bindInput() {
      const typing = e => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT');
      addEventListener('keydown', e => {
        if (!this.running || typing(e) || TA.UI.isOpen()) return;
        this.keys[e.code] = true;
        if (e.code === 'KeyE' && this.near) this.onInteract(this.near.kind);
        if (e.code === 'Space' && this.p.y <= 0.01) { this.p.vy = 14; e.preventDefault(); TA.Audio.play('dash', 0.4); }
      });
      addEventListener('keyup', e => { this.keys[e.code] = false; });
      addEventListener('blur', () => { this.keys = {}; });
      let drag = null;
      this.c.addEventListener('mousedown', e => { drag = { x: e.clientX, y: e.clientY }; this.c.style.cursor = 'grabbing'; });
      addEventListener('mouseup', () => { drag = null; this.c.style.cursor = 'grab'; });
      addEventListener('mousemove', e => {
        if (!drag || !this.running) return;
        this.yaw += (e.clientX - drag.x) * 0.006; this.pitch = Math.max(0.05, Math.min(1.1, this.pitch + (e.clientY - drag.y) * 0.004));
        drag = { x: e.clientX, y: e.clientY };
      });
      // táctil: un dedo arrastra la cámara, la mitad izquierda mueve
      let tId = null, tStart = null; this.touchMove = { x: 0, y: 0 };
      this.c.addEventListener('touchstart', e => { const t = e.changedTouches[0]; tId = t.identifier; tStart = { x: t.clientX, y: t.clientY, left: t.clientX < innerWidth / 2 }; e.preventDefault(); }, { passive: false });
      this.c.addEventListener('touchmove', e => {
        for (const t of e.changedTouches) if (t.identifier === tId) {
          if (tStart.left) { this.touchMove = { x: Math.max(-1, Math.min(1, (t.clientX - tStart.x) / 60)), y: Math.max(-1, Math.min(1, (t.clientY - tStart.y) / 60)) }; }
          else { this.yaw += (t.clientX - tStart.x) * 0.008; tStart.x = t.clientX; }
        }
        e.preventDefault();
      }, { passive: false });
      this.c.addEventListener('touchend', e => { for (const t of e.changedTouches) if (t.identifier === tId) { tId = null; this.touchMove = { x: 0, y: 0 }; if (this.near) this.onInteract(this.near.kind); } });
    }

    start() { if (this.running) return; this.running = true; this.last = performance.now(); this.refreshBoard(); requestAnimationFrame(t => this.loop(t)); }
    stop() { this.running = false; this.keys = {}; }

    loop(now) {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
      this.update(dt); this.render();
      requestAnimationFrame(t => this.loop(t));
    }

    update(dt) {
      const k = this.keys, p = this.p;
      let f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
      if (this.touchMove.x || this.touchMove.y) { f = -this.touchMove.y; r = this.touchMove.x; }
      if (TA.UI.isOpen()) f = r = 0;
      const fx = Math.cos(this.yaw), fz = Math.sin(this.yaw), rx = -fz, rz = fx;
      let mx = fx * f + rx * r, mz = fz * f + rz * r; const l = Math.hypot(mx, mz);
      const spd = (k.ShiftLeft || k.ShiftRight) ? TA.MOVE.sprint : TA.MOVE.walk;
      if (l > 0) { mx /= l; mz /= l; p.x += mx * spd * dt; p.z += mz * spd * dt; p.face = Math.atan2(mz, mx); p.stepAcc = (p.stepAcc || 0) + spd * dt; if (p.stepAcc > 3.4 && p.y === 0) { p.stepAcc = 0; TA.Audio.play('step', 0.6); } }
      // límites y obstáculos
      const d0 = Math.hypot(p.x, p.z); if (d0 > 150) { p.x *= 150 / d0; p.z *= 150 / d0; }
      for (const o of this.obst) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), need = o.r + 1.6; if (d < need && d > 0) { p.x = o.x + dx / d * need; p.z = o.z + dz / d * need; } }
      // salto
      p.vy -= 40 * dt; p.y = Math.max(0, p.y + p.vy * dt); if (p.y === 0) p.vy = Math.max(0, p.vy);
      this.animate(this.me, p.x, p.y, p.z, p.face != null ? p.face : this.yaw, l > 0 ? spd : 0, dt, p);
      // aldeanos
      for (const n of this.npcs) {
        const a = n.av.position;
        if (n.wait > 0) { n.wait -= dt; this.animate(n.av, a.x, 0, a.z, n.face || 0, 0, dt, n); continue; }
        const dx = n.tx - a.x, dz = n.tz - a.z, d = Math.hypot(dx, dz);
        if (d < 1) { n.wait = 1 + Math.random() * 4; const ang = Math.random() * Math.PI * 2, rr = 12 + Math.random() * 40; n.tx = Math.cos(ang) * rr; n.tz = Math.sin(ang) * rr; continue; }
        n.face = Math.atan2(dz, dx);
        let nx = a.x + dx / d * 9 * dt, nz = a.z + dz / d * 9 * dt;
        for (const o of this.obst) { const ox = nx - o.x, oz = nz - o.z, od = Math.hypot(ox, oz); if (od < o.r + 1.6 && od > 0) { nx = o.x + ox / od * (o.r + 1.6); nz = o.z + oz / od * (o.r + 1.6); } }
        this.animate(n.av, nx, 0, nz, n.face, 9, dt, n);
      }
      // cofre y maniquí: pequeñas animaciones
      this.dummy.rotation.z = Math.sin(performance.now() / 600) * 0.04;
      // ¿cerca de algo?
      this.near = null;
      for (const it of this.inter) if (Math.hypot(p.x - it.x, p.z - it.z) < it.r) { this.near = it; break; }
      const pr = document.querySelector('#l3-prompt');
      if (this.near && !TA.UI.isOpen()) { pr.style.display = 'block'; pr.innerHTML = '<b>' + ('ontouchstart' in window ? 'Toca' : 'E') + '</b>' + this.near.label; } else pr.style.display = 'none';
    }

    animate(av, x, y, z, face, spd, dt, st) {
      const u = av.userData;
      av.position.set(x, y, z); av.rotation.y = Math.PI / 2 - face;
      st.walk = (st.walk || 0) + dt * spd * 0.45;
      const amp = Math.min(1, spd / 16) * 0.8;
      u.legL.rotation.x = Math.sin(st.walk) * amp; u.legR.rotation.x = -Math.sin(st.walk) * amp;
      u.armL.rotation.x = -Math.sin(st.walk) * amp * 0.7; u.armR.rotation.x = Math.sin(st.walk) * amp * 0.5 - 0.35;
    }

    render() {
      const W = this.c.clientWidth || innerWidth, H = this.c.clientHeight || innerHeight;
      if (this.ov.width !== W || this.ov.height !== H) { this.gl.setSize(W, H, false); this.ov.width = W; this.ov.height = H; this.camera.aspect = W / H; this.camera.updateProjectionMatrix(); }
      const p = this.p, fx = Math.cos(this.yaw), fz = Math.sin(this.yaw), dist = 15;
      const tx = p.x, ty = p.y + 4.5, tz = p.z;
      this.camera.position.set(tx - fx * dist * Math.cos(this.pitch), ty + dist * Math.sin(this.pitch), tz - fz * dist * Math.cos(this.pitch));
      this.camera.lookAt(tx + fx * 8, ty, tz + fz * 8);
      W3.tickSky(this.scene, tx, tz, 1 / 60);
      this.gl.render(this.scene, this.camera);
      // nombres
      const g = this.g; g.clearRect(0, 0, W, H);
      const tag = (av, name, col) => {
        const v = new T.Vector3(av.position.x, av.position.y + 6.6, av.position.z).project(this.camera);
        if (v.z > 1) return;
        const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
        g.font = 'bold 14px sans-serif'; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.fillStyle = col || '#fff';
        g.strokeText(name, sx, sy); g.fillText(name, sx, sy);
      };
      tag(this.me, TA.Data.get().name || 'Tú', '#ffe08a');
      for (const n of this.npcs) tag(n.av, n.name);
    }
  }
  return Lobby;
})();
