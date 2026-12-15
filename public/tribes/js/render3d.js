// ============================================================
// TRIBES ARENA — Dibujado de la partida en 3D (cámara en 3ª persona)
// Lee los mismos snapshots que la vista 2D: la simulación no cambia.
// ============================================================
TA.Renderer3D = (function () {
  const T = window.THREE, W3 = TA.W3, I = TA.ITEMS;
  const lerp = (a, b, t) => a + (b - a) * t;
  const TEAMC = { blue: '#4f95ff', red: '#ff5a5a' };

  class R3 extends TA.Renderer {
    // glCanvas: lienzo WebGL · overlay: lienzo 2D encima (nombres, números, punto de mira, minimapa)
    constructor(glCanvas, overlay) {
      super(overlay);
      this.glc = glCanvas;
      this.gl = new T.WebGLRenderer({ canvas: glCanvas, antialias: true, powerPreference: 'high-performance' });
      this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      W3.setupRenderer(this.gl);
      this.camera = new T.PerspectiveCamera(65, 16 / 9, 0.3, 1500);
      this.yaw = 0; this.pitch = 0.32; this.mapId = null;
      this.is3d = true; this.locked = false;
    }
    reset() {
      super.reset();
      this.mapId = null; this.scene = null; this.avs = {}; this.projs = {}; this.dyn = {}; this.yawSet = false; this.parts = [];
      W3.setupRenderer(this.gl);
    }
    setupScene(map) {
      this.scene = new T.Scene();
      this.arena = W3.buildArena(this.scene, map);
      this.map = map; this.mapId = map.id;
      this.avs = {}; this.projs = {}; this.dyn = { trp: {}, stc: {}, zn: {} };
      // tormenta
      const sm = new T.MeshBasicMaterial({ color: 0x9a40ff, transparent: true, opacity: 0.22, side: T.DoubleSide, depthWrite: false });
      this.storm = new T.Mesh(new T.CylinderGeometry(1, 1, 120, 64, 1, true), sm); this.storm.visible = false; this.scene.add(this.storm);
      // barreras de preparación
      this.barriers = ['blue', 'red'].map(t => {
        const m = new T.Mesh(new T.PlaneGeometry(map.h, 30), new T.MeshBasicMaterial({ color: t === 'blue' ? 0x2d7dff : 0xeb4141, transparent: true, opacity: 0.25, side: T.DoubleSide, depthWrite: false }));
        m.rotation.y = Math.PI / 2; m.position.set(map.barrier[t], 15, map.h / 2); this.scene.add(m); return m;
      });
      this.fx3 = new T.Group(); this.scene.add(this.fx3);
      this.rope = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]), new T.LineBasicMaterial({ color: 0xc8e6e6 }));
      this.scene.add(this.rope);
    }

    push(snap, local) {
      // partículas para eventos nuevos (antes de que la clase base los marque como vistos)
      if (snap && this.scene) for (const e of (snap.ev || [])) {
        if (this.seen.has(e.id)) continue;
        const gy = this.groundY(e.x || 0, e.y || 0);
        if (e.k === 'dmg' && !e.s) {
          this.burst(e.x, gy + 3.5, e.y, e.c ? 0xffd23f : 0xd23a3a, e.c ? 10 : 6);
          const av = this.avs && this.avs[e.to]; if (av) av.userData.flash = 0.13;
          if (e.to === this.myId) { this.hurt = 0.45; this.shake = Math.max(this.shake || 0, e.c ? 0.22 : 0.1); }
          if (e.from === this.myId) { this.hitMark = { t: 0.22, c: !!e.c }; if (e.c) this.shake = Math.max(this.shake || 0, 0.12); }
        }
        else if (e.k === 'block') this.burst(e.x, gy + 3.5, e.y, 0xdfe6ee, 6);
        else if (e.k === 'boom') { this.burst(e.x, gy + 1.5, e.y, 0xff7a1a, 24); const m = this.mePos; if (m && Math.hypot(m.x - e.x, m.y - e.y) < 30) this.shake = 0.3; }
        else if (e.k === 'heal') this.burst(e.x, gy + 3, e.y, 0x5fe07a, 8);
        else if (e.k === 'dash') this.burst(e.x, gy + 0.4, e.y, 0xcfc6b0, 6);
        else if (e.k === 'kill') this.burst(e.x, gy + 2.5, e.y, 0xffffff, 16);
      }
      super.push(snap, local);
    }

    groundY(x, y, lv) {
      const h = W3.heightAt(this.map, x, y);
      return h <= W3.VOID + 1 ? (lv || 0) : h;
    }

    // dirección hacia la que apunta el jugador local (para los controles)
    toWorld() { const m = this.mePos || { x: 0, y: 0 }; return { x: m.x + Math.cos(this.yaw) * 40, y: m.y + Math.sin(this.yaw) * 40 }; }

    draw(myId, localAim, dt) {
      const s = this.view(); if (!s) return null;
      const map = TA.MAPS[s.map];
      if (this.mapId !== s.map) this.setupScene(map);
      const ps = s.p || [];
      const me = ps.find(p => p.id === myId);
      this.myId = myId;
      if (this.hurt > 0) this.hurt -= dt; if (this.hitMark) { this.hitMark.t -= dt; if (this.hitMark.t <= 0) this.hitMark = null; }
      if (me && !this.yawSet) { this.yaw = me.a; this.yawSet = true; }
      // tamaño
      const W = this.glc.clientWidth || innerWidth, H = this.glc.clientHeight || innerHeight;
      if (this.glc.width !== Math.floor(W * this.gl.getPixelRatio()) || this.c.width !== W) {
        this.gl.setSize(W, H, false); this.c.width = W; this.c.height = H;
        this.camera.aspect = W / H; this.camera.updateProjectionMatrix();
      }

      // ---- jugadores ----
      const seen = {};
      for (const p of ps) {
        seen[p.id] = 1;
        let av = this.avs[p.id];
        if (!av) { av = W3.avatar({ team: p.tm, dummy: !!p.dm, seed: [...String(p.id)].reduce((a, c) => a + c.charCodeAt(0), 0) }); av.userData.x = p.x; av.userData.y = p.y; this.scene.add(av); this.avs[p.id] = av; }
        this.poseAvatar(av, p, p.id === myId && p.al ? this.yaw : p.a, dt, s);
      }
      for (const id in this.avs) if (!seen[id]) { this.scene.remove(this.avs[id]); delete this.avs[id]; }

      // ---- proyectiles ----
      const seenP = {};
      let rope = null;
      for (const pr of (s.pr || [])) {
        seenP[pr.i] = 1;
        let m = this.projs[pr.i];
        if (!m) { m = this.projMesh(pr); this.scene.add(m); this.projs[pr.i] = m; }
        const y = (pr.l != null ? Math.max(pr.l, this.groundY(pr.x, pr.y, pr.l)) : this.groundY(pr.x, pr.y)) + 3.6 + (pr.h || 0) * 1.6;
        m.position.set(pr.x, y, pr.y); m.rotation.y = Math.PI / 2 - pr.a;
        if (pr.ty === 'chakram' || pr.ty === 'bolas') m.rotation.y += performance.now() / 60;
        if (pr.o) rope = { pr, y };
      }
      for (const id in this.projs) if (!seenP[id]) { this.scene.remove(this.projs[id]); delete this.projs[id]; }
      this.rope.visible = false;
      if (rope) { const ow = this.avs[rope.pr.o]; if (ow) { const a = this.rope.geometry.attributes.position; a.setXYZ(0, ow.position.x, ow.position.y + 3, ow.position.z); a.setXYZ(1, rope.pr.x, rope.y, rope.pr.y); a.needsUpdate = true; this.rope.visible = true; } }

      // ---- trampas, empalizadas, zonas ----
      this.syncList('trp', s.trp || [], t => {
        const m = new T.Mesh(new T.TorusGeometry(1.1, 0.22, 6, 12), new T.MeshLambertMaterial({ color: 0x7b7b7b, transparent: true }));
        m.rotation.x = Math.PI / 2; return m;
      }, (m, t) => { m.position.set(t.x, this.groundY(t.x, t.y) + 0.25, t.y); m.material.opacity = me && t.tm === me.tm ? 1 : 0.12; });
      this.syncList('stc', s.stc || [], st => {
        const len = Math.hypot(st.x2 - st.x1, st.y2 - st.y1);
        const g = new T.Group();
        for (let k = 0; k < Math.round(len / 1.1); k++) { const log = W3.box(1, 5 + (k % 2) * 0.8, 1.4, k % 2 ? 0x8b5a2b : 0x7a4e24); log.position.set(-len / 2 + 0.55 + k * 1.1, 2.6, 0); g.add(log); }
        g.position.set((st.x1 + st.x2) / 2, this.groundY((st.x1 + st.x2) / 2, (st.y1 + st.y2) / 2), (st.y1 + st.y2) / 2);
        g.rotation.y = -Math.atan2(st.y2 - st.y1, st.x2 - st.x1);
        return g;
      }, () => {});
      this.syncList('zn', s.zn || [], z => {
        const m = new T.Mesh(new T.CylinderGeometry(z.r, z.r, 0.6, 32, 1, true), new T.MeshBasicMaterial({ color: z.k === 'heal' ? 0x5fe07a : 0xf5c518, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false }));
        const d = new T.Mesh(new T.CircleGeometry(z.r, 32), new T.MeshBasicMaterial({ color: z.k === 'heal' ? 0x5fe07a : 0xf5c518, transparent: true, opacity: 0.18, depthWrite: false }));
        d.rotation.x = -Math.PI / 2; const g = new T.Group(); g.add(m, d); return g;
      }, (m, z) => { m.position.set(z.x, this.groundY(z.x, z.y) + 0.3, z.y); });

      // ---- tormenta y barreras ----
      if (s.sto) { this.storm.visible = true; this.storm.scale.set(s.sto.r, 1, s.sto.r); this.storm.position.set(s.sto.x, 30, s.sto.y); } else this.storm.visible = false;
      const prep = s.s === 'PREP_PHASE' || s.s === 'LOADING_ARENA';
      for (const b of this.barriers) { b.visible = prep; b.material.opacity = 0.18 + Math.sin(performance.now() / 200) * 0.08; }

      // ---- efectos 3D ----
      this.fx = this.fx.filter(f => { f.t -= dt; if (f.t <= 0 && f.mesh) { this.fx3.remove(f.mesh); } return f.t > 0; });
      for (const f of this.fx) {
        if (f.k === 'ring') {
          if (!f.mesh) { f.mesh = new T.Mesh(new T.RingGeometry(0.85, 1, 40), new T.MeshBasicMaterial({ color: new T.Color(f.col), transparent: true, side: T.DoubleSide, depthWrite: false })); f.mesh.rotation.x = -Math.PI / 2; f.mesh.position.set(f.x, this.groundY(f.x, f.y) + 0.4, f.y); this.fx3.add(f.mesh); }
          const k = 1 - f.t / f.m, r = f.r * (0.3 + k * 0.7); f.mesh.scale.set(r, r, r); f.mesh.material.opacity = f.t / f.m;
        } else if (f.k === 'line') {
          if (!f.mesh) { const y1 = this.groundY(f.x1, f.y1) + 3.5, y2 = this.groundY(f.x2, f.y2) + 3.5; f.mesh = new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(f.x1, y1, f.y1), new T.Vector3(f.x2, y2, f.y2)]), new T.LineBasicMaterial({ color: new T.Color(f.col), transparent: true })); this.fx3.add(f.mesh); }
          f.mesh.material.opacity = 0.8 * f.t / f.m;
        }
      }
      if (this.shake > 0) this.shake -= dt;
      this.updateParts(dt);

      // ---- cámara en 3ª persona ----
      let focus = me && me.al ? me : ps.find(p => p.al && me && p.tm === me.tm && !p.dm) || ps.find(p => p.al && !p.dm) || { x: map.w / 2, y: map.h / 2, lv: 0 };
      this.mePos = me ? { x: me.x, y: me.y } : focus;
      const fav = this.avs[focus.id];
      const fx = fav ? fav.position.x : focus.x, fz = fav ? fav.position.z : focus.y, fy = fav ? fav.position.y : this.groundY(focus.x, focus.y, focus.lv);
      let yaw = this.yaw, dist = 13, pitch = this.pitch;
      if (s.s === 'ROUND_END' && s.slow && s.lk) { yaw = performance.now() / 1500; dist = 16; pitch = 0.45; }
      const fwdX = Math.cos(yaw), fwdZ = Math.sin(yaw), rx = -fwdZ, rz = fwdX;
      const tgt = s.s === 'ROUND_END' && s.slow && s.lk ? new T.Vector3(s.lk.x, this.groundY(s.lk.x, s.lk.y) + 3, s.lk.y) : new T.Vector3(fx, fy + 5.2, fz);
      const sh = this.shake > 0 ? (Math.random() - 0.5) * 0.6 : 0;
      let cam = new T.Vector3(tgt.x - fwdX * dist * Math.cos(pitch) + rx * 2 + sh, tgt.y + dist * Math.sin(pitch) + sh, tgt.z - fwdZ * dist * Math.cos(pitch) + rz * 2);
      // si hay un muro entre el jugador y la cámara, acercarla
      const cols = this.arena.colliders, steps = 30;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps, px = tgt.x + (cam.x - tgt.x) * t, py = tgt.y + (cam.y - tgt.y) * t, pz = tgt.z + (cam.z - tgt.z) * t;
        if (cols.some(c => px > c.x - 0.4 && px < c.x + c.w + 0.4 && pz > c.y - 0.4 && pz < c.y + c.h + 0.4 && py < c.top + 0.5)) {
          const k = Math.max(0.12, (i - 1.5) / steps);
          cam = new T.Vector3(tgt.x + (cam.x - tgt.x) * k, tgt.y + (cam.y - tgt.y) * k, tgt.z + (cam.z - tgt.z) * k);
          this.camPos = cam.clone();
          break;
        }
      }
      this.camPos = this.camPos ? this.camPos.lerp(cam, Math.min(1, dt * 14)) : cam;
      this.camera.position.copy(this.camPos);
      W3.tickSky(this.scene, tgt.x, tgt.z, dt);
      this.camera.lookAt(tgt.x + fwdX * 18 + rx * 2, tgt.y + 1 - Math.sin(pitch) * 6, tgt.z + fwdZ * 18 + rz * 2);
      this.gl.render(this.scene, this.camera);

      this.drawOverlay(s, ps, me, map, myId);
      return s;
    }

    // chispas de bloques al golpear
    burst(x, y, z, color, n) {
      if (W3.quality !== 'alta' || !this.scene) return;
      for (let i = 0; i < n; i++) {
        if (this.parts.length > 220) { const o = this.parts.shift(); this.scene.remove(o.m); }
        const m = new T.Mesh(this.partGeo || (this.partGeo = new T.BoxGeometry(0.35, 0.35, 0.35)), W3.mat(color));
        m.position.set(x, y, z); this.scene.add(m);
        this.parts.push({ m, vx: (Math.random() - 0.5) * 14, vy: 6 + Math.random() * 10, vz: (Math.random() - 0.5) * 14, t: 0.6 + Math.random() * 0.4 });
      }
    }
    updateParts(dt) {
      this.parts = this.parts.filter(p => {
        p.t -= dt; p.vy -= 35 * dt;
        p.m.position.x += p.vx * dt; p.m.position.y += p.vy * dt; p.m.position.z += p.vz * dt;
        p.m.rotation.x += dt * 8; p.m.scale.setScalar(Math.max(0.05, p.t));
        if (p.t <= 0) { this.scene.remove(p.m); return false; }
        return true;
      });
    }

    syncList(key, list, make, update) {
      const store = this.dyn[key], seen = {};
      for (const it of list) {
        seen[it.i] = 1;
        let m = store[it.i];
        if (!m) { m = make(it); this.scene.add(m); store[it.i] = m; }
        update(m, it);
      }
      for (const id in store) if (!seen[id]) { this.scene.remove(store[id]); delete store[id]; }
    }

    projMesh(pr) {
      const c = new T.Color(pr.c || '#ffffff').getHex();
      let m;
      switch (pr.ty) {
        case 'arrow': case 'bolt': m = W3.box(0.18, 0.18, 2.2, c); break;
        case 'javelin': case 'harpoon': m = W3.box(0.25, 0.25, 3.6, c); break;
        case 'chakram': m = new T.Mesh(new T.TorusGeometry(0.8, 0.18, 6, 16), W3.mat(c)); m.geometry.rotateX(Math.PI / 2); break;
        case 'bullet': case 'pellet': m = new T.Mesh(new T.SphereGeometry(pr.ty === 'pellet' ? 0.22 : 0.3, 8, 6), new T.MeshBasicMaterial({ color: c })); break;
        case 'bolas': m = W3.box(1.8, 0.3, 0.3, 0x8a6a44); break;
        case 'fireball': m = new T.Mesh(new T.SphereGeometry(1.1, 12, 10), new T.MeshBasicMaterial({ color: 0xff6a1a })); break;
        case 'lob': m = new T.Mesh(new T.SphereGeometry(0.7, 10, 8), W3.mat(c)); break;
        default: m = new T.Mesh(new T.SphereGeometry(0.4, 8, 6), new T.MeshBasicMaterial({ color: c }));
      }
      return m;
    }

    poseAvatar(av, p, aim, dt, s) {
      const u = av.userData, lo = p.lo || {};
      const y = this.groundY(p.x, p.y, p.lv);
      const moved = Math.hypot(p.x - u.x, p.y - u.y) / Math.max(dt, 0.001);
      u.x = p.x; u.y = p.y;
      av.position.set(p.x, u.py == null ? y : lerp(u.py, y, Math.min(1, dt * 12)), p.y); u.py = av.position.y;
      av.rotation.set(0, Math.PI / 2 - aim, 0);
      av.visible = true;
      this.flash(av, dt);
      if (!p.al) { // caída animada
        u.deadT = (u.deadT || 0) + dt; const k = Math.min(1, u.deadT / 0.4), ease = k * k;
        u.hip.rotation.x = -Math.PI / 2 * ease; u.hip.position.y = 2 - 1.4 * ease; u.legL.rotation.x = u.legR.rotation.x = 0;
        u.armL.rotation.x = u.armR.rotation.x = -0.3 - ease; if (u.trail) u.trail.visible = false; return;
      }
      u.deadT = 0;
      u.hip.rotation.x = 0; u.hip.position.y = 2;
      // armadura
      const def = I[lo.defense];
      u.plate.visible = !!(def && def.hp); if (u.plate.visible) u.plate.material = W3.mat(new T.Color(def.color).getHex());
      u.shield.visible = !!(def && def.shield);
      // arma visible
      const wid = p.ac === 'r' ? lo.ranged : lo.melee;
      W3.setWeapon(av, p.dm ? null : wid);
      const fin = TA.finishColor((p.lv2 && p.lv2[wid]) || 1);
      // andar
      const spd = Math.min(moved, 40);
      u.walk += dt * spd * 0.45;
      const amp = Math.min(1, spd / 16) * 0.8;
      u.legL.rotation.x = Math.sin(u.walk) * amp; u.legR.rotation.x = -Math.sin(u.walk) * amp;
      let aLx = -Math.sin(u.walk) * amp * 0.7, aLy = 0, aRx = Math.sin(u.walk) * amp * 0.5 - 0.35, aRy = 0;
      u.armR.rotation.order = 'YXZ'; u.armL.rotation.order = 'YXZ';
      if (p.ac === 'r') { aRx = -Math.PI / 2; aRy = 0.1; if (I[lo.ranged] && I[lo.ranged].bow) { aLx = -Math.PI / 2; aLy = -0.2; } }
      if (p.sw >= 0 && p.sa) { // golpe: windup → barrido → recovery
        const half = Math.min(1.4, p.sa * Math.PI / 360) + 0.3, side = p.hd ? -1 : 1;
        aRx = -Math.PI / 2 + 0.2;
        if (p.sw < p.wu) aRy = side * half * (p.sw / Math.max(0.01, p.wu));
        else if (p.sw < p.wu + p.wa) aRy = side * half - side * 2 * half * ((p.sw - p.wu) / Math.max(0.01, p.wa));
        else aRy = -side * half;
        if (p.hd && lo.melee === 'TwinAxes') { aLx = aRx; aLy = -aRy; }
      }
      // estela del arma durante el golpe
      if (p.sw >= 0 && p.sa && p.sw >= p.wu && p.sw < p.wu + p.wa + 0.12) {
        const key = p.sa + '_' + p.sr;
        if (!u.trail || u.trailKey !== key) {
          if (u.trail) av.remove(u.trail);
          const half = Math.min(Math.PI, p.sa * Math.PI / 360);
          const geo = new T.RingGeometry(1.6, p.sr + 1.4, 18, 1, -Math.PI / 2 - half, half * 2); geo.rotateX(-Math.PI / 2);
          u.trail = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: T.DoubleSide, depthWrite: false }));
          u.trail.position.y = 3.2; u.trailKey = key; av.add(u.trail);
        }
        const k = (p.sw - p.wu) / Math.max(0.01, p.wa);
        u.trail.visible = true; u.trail.material.opacity = 0.4 * Math.max(0, 1 - Math.max(0, k - 0.6) * 2);
        u.trail.material.color.set(fin || (I[wid] && I[wid].color) || '#ffffff');
      } else if (u.trail) u.trail.visible = false;
      if (p.bk) { aRx = -Math.PI / 2; aRy = 0.7; }
      if (p.sh) { aLx = -Math.PI / 2; aLy = 0.35; u.shield.rotation.x = Math.PI / 2; u.shield.position.set(0, -1.6, 0.2); }
      else { u.shield.rotation.x = 0; u.shield.position.set(0, -1.1, 0.7); }
      if (p.ea > 0) { aLx = -2.4; aLy = 0.6; }
      if (p.st & 128) { aRx = -Math.PI / 2 - 0.5; }
      u.armL.rotation.x = aLx; u.armL.rotation.y = aLy; u.armR.rotation.x = aRx; u.armR.rotation.y = aRy;
      // tensión del arco: echa el brazo
      if (p.dr > 0) u.armL.rotation.x = -Math.PI / 2;
      // brillo del acabado del arma
      if (fin && u.weapon.children[0]) u.weapon.children[0].material = W3.mat(new T.Color(fin).getHex());
      // aturdido: tambalear
      if (p.st & 1) av.rotation.z = Math.sin(performance.now() / 80) * 0.15;
    }

    // destello blanco al recibir un golpe
    flash(av, dt) {
      const u = av.userData;
      const on = u.flash > 0; if (on) u.flash -= dt;
      if (on === !!u.flashing) return;
      u.flashing = on;
      const white = this.whiteMat || (this.whiteMat = new T.MeshBasicMaterial({ color: 0xffffff }));
      av.traverse(o => {
        if (!o.isMesh || o === u.trail || o.geometry.type === 'CircleGeometry') return;
        if (on) { o.userData.orig = o.material; o.material = white; } else if (o.userData.orig) { o.material = o.userData.orig; o.userData.orig = null; }
      });
    }

    project(x, y, z) {
      const v = new T.Vector3(x, y, z).project(this.camera);
      if (v.z > 1) return null;
      return { x: (v.x + 1) / 2 * this.c.width, y: (1 - v.y) / 2 * this.c.height };
    }

    drawOverlay(s, ps, me, map, myId) {
      const g = this.g, W = this.c.width, H = this.c.height;
      g.clearRect(0, 0, W, H);
      // nombres y vida
      for (const p of ps) {
        if (!p.al) continue;
        const av = this.avs[p.id]; if (!av) continue;
        const d = this.camera.position.distanceTo(av.position);
        if (d > 140 || (p.id === myId)) continue;
        const sp = this.project(av.position.x, av.position.y + 6.6, av.position.z); if (!sp) continue;
        const k = Math.max(0.55, Math.min(1.1, 28 / d)), bw = 64 * k;
        g.font = 'bold ' + Math.round(13 * k) + 'px sans-serif'; g.textAlign = 'center';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.fillStyle = '#fff';
        const label = p.n + (p.b ? ' 🤖' : '');
        g.strokeText(label, sp.x, sp.y - 10 * k); g.fillText(label, sp.x, sp.y - 10 * k);
        if (!p.dm) {
          g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(sp.x - bw / 2 - 1, sp.y - 5 * k, bw + 2, 7 * k);
          g.fillStyle = TEAMC[p.tm]; g.fillRect(sp.x - bw / 2, sp.y - 4 * k, bw * Math.max(0, p.hp / p.mh), 5 * k);
          if (p.os > 0) { g.fillStyle = '#ffd84a'; g.fillRect(sp.x - bw / 2, sp.y - 7 * k, bw * Math.min(1, p.os / 50), 2 * k); }
        }
        let icons = ''; if (p.fat) icons += '😮‍💨'; if (p.st & 1) icons += '💫'; if (p.st & 2) icons += '⛓'; if (p.st & 4) icons += '🐌'; if (p.st & 16) icons += '🩸'; if (p.st & 32) icons += '🔥'; if (p.st & 8) icons += '📯';
        if (icons) { g.font = Math.round(14 * k) + 'px sans-serif'; g.fillText(icons, sp.x, sp.y - 26 * k); }
      }
      // números flotantes
      for (const f of this.fx) {
        if (f.k !== 'num') continue;
        const yy = this.groundY(f.x, f.y) + 6 + (1 - f.t) * 3;
        const sp = this.project(f.x, yy, f.y + 2); if (!sp) continue;
        g.globalAlpha = Math.min(1, f.t * 2); g.font = 'bold ' + (f.big ? 24 : 18) + 'px sans-serif'; g.textAlign = 'center';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(f.txt, sp.x, sp.y); g.fillStyle = f.col; g.fillText(f.txt, sp.x, sp.y);
        g.globalAlpha = 1;
      }
      // viñeta roja al recibir daño
      if (this.hurt > 0) {
        const gr = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7);
        gr.addColorStop(0, 'rgba(200,0,0,0)'); gr.addColorStop(1, 'rgba(200,0,0,' + (this.hurt * 0.9) + ')');
        g.fillStyle = gr; g.fillRect(0, 0, W, H);
      }
      if (me && !me.al) { g.fillStyle = 'rgba(40,0,0,0.25)'; g.fillRect(0, 0, W, H); }
      // punto de mira
      if (me && me.al) {
        const cx = W / 2, cy = H / 2 - H * 0.04;
        g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 2;
        const gap = me.ac === 'r' ? 6 + (1 - (me.dr || 0)) * 8 : 5;
        g.beginPath(); g.moveTo(cx - gap - 7, cy); g.lineTo(cx - gap, cy); g.moveTo(cx + gap, cy); g.lineTo(cx + gap + 7, cy);
        g.moveTo(cx, cy - gap - 7); g.lineTo(cx, cy - gap); g.moveTo(cx, cy + gap); g.lineTo(cx, cy + gap + 7); g.stroke();
        if (this.hitMark) { // marcador de impacto
          const k = 8 + (0.22 - this.hitMark.t) * 30; g.strokeStyle = this.hitMark.c ? '#ffd23f' : '#ffffff'; g.lineWidth = 3;
          g.beginPath(); for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.moveTo(cx + sx * k, cy + sy * k); g.lineTo(cx + sx * (k + 7), cy + sy * (k + 7)); } g.stroke();
        }
        if (me.dr > 0) { g.strokeStyle = me.dr >= 1 ? '#ffd23f' : 'rgba(255,255,255,0.6)'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 20, -Math.PI / 2, -Math.PI / 2 + Math.min(1, me.dr) * Math.PI * 2); g.stroke(); }
      }
      if (!this.locked && !('ontouchstart' in window)) {
        g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(0,0,0,0.55)';
        g.fillRect(W / 2 - 190, H * 0.62 - 20, 380, 30); g.fillStyle = '#ffe08a'; g.fillText('Haz clic para controlar la cámara con el ratón', W / 2, H * 0.62);
      }
      this.drawMinimap(g, s, map, ps, me);
    }
  }
  return R3;
})();
