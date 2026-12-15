// ============================================================
// TRIBES ARENA — Piezas 3D compartidas (Three.js): alturas, avatares estilo bloques, escenarios
// Ejes: x de la simulación → X de Three, y de la simulación → Z de Three, altura → Y
// ============================================================
TA.W3 = (function () {
  const T = window.THREE;
  const inR = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const VOID = -30;

  // ---------- ALTURAS ----------
  function levelAt(map, x, y) { let lv = 0; for (const z of map.zones) if (inR(z, x, y)) lv = z.lv; return lv; }
  function inFloor(map, x, y) { if (!map.floors) return true; for (const f of map.floors) if (inR(f, x, y)) return true; return false; }
  function prepRamps(map) {
    if (map._ramps) return map._ramps;
    map._ramps = map.ramps.map(r => {
      const horiz = r.w >= r.h;
      let a, b;
      if (horiz) { a = levelAt(map, r.x - 0.6, r.y + r.h / 2); b = levelAt(map, r.x + r.w + 0.6, r.y + r.h / 2); }
      else { a = levelAt(map, r.x + r.w / 2, r.y - 0.6); b = levelAt(map, r.x + r.w / 2, r.y + r.h + 0.6); }
      return { r, horiz, a, b };
    });
    return map._ramps;
  }
  function heightAt(map, x, y) {
    if (!inFloor(map, x, y)) return VOID;
    for (const q of prepRamps(map)) if (inR(q.r, x, y)) {
      const t = q.horiz ? (x - q.r.x) / q.r.w : (y - q.r.y) / q.r.h;
      return q.a + (q.b - q.a) * Math.max(0, Math.min(1, t));
    }
    return levelAt(map, x, y);
  }

  // ---------- MATERIALES ----------
  const matCache = {};
  const mat = (color, o) => {
    const k = color + JSON.stringify(o || {});
    return matCache[k] || (matCache[k] = new T.MeshLambertMaterial(Object.assign({ color }, o || {})));
  };
  const box = (w, h, d, color, o) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(color, o)); m.castShadow = m.receiveShadow = true; return m; };

  // ---------- TEXTURAS PIXELADAS (generadas, en grises: el color lo pone el material) ----------
  const texCache = {};
  function tex(kind) {
    if (texCache[kind]) return texCache[kind];
    const N = 32, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d');
    let seed = kind.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 2147483647 || 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const px = (x, y, v) => { v = Math.max(0, Math.min(255, v | 0)); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); };
    const noise = (lo, hi) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px(x, y, lo + rnd() * (hi - lo)); };
    switch (kind) {
      case 'grass': noise(200, 245); for (let i = 0; i < 60; i++) { const x = rnd() * N | 0, y = rnd() * N | 0; px(x, y, 160); px(x, y - 1, 175); } for (let i = 0; i < 25; i++) px(rnd() * N | 0, rnd() * N | 0, 255); break;
      case 'snow': noise(232, 255); for (let i = 0; i < 30; i++) px(rnd() * N | 0, rnd() * N | 0, 210); break;
      case 'sand': noise(205, 245); for (let i = 0; i < 18; i++) { const x = rnd() * N | 0, y = rnd() * N | 0; for (let k = 0; k < 4; k++) px(x + k, y, 185); } break;
      case 'dirt': noise(170, 225); for (let i = 0; i < 30; i++) px(rnd() * N | 0, rnd() * N | 0, 140); break;
      case 'cloth': noise(215, 245); for (let y = 0; y < N; y += 4) for (let x = 0; x < N; x++) px(x, y, 205); break;
      case 'leaves': noise(150, 250); for (let i = 0; i < 40; i++) px(rnd() * N | 0, rnd() * N | 0, 110); break;
      case 'rock': noise(165, 230); for (let i = 0; i < 14; i++) { const x = rnd() * N | 0, y = rnd() * N | 0, r = 2 + rnd() * 3 | 0; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (a * a + b * b <= r * r) px((x + a + N) % N, (y + b + N) % N, 140 + rnd() * 30); } break;
      case 'stone': case 'brick': { // ladrillos con junta oscura
        const bw = kind === 'stone' ? 16 : 8, bh = kind === 'stone' ? 8 : 4;
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const row = Math.floor(y / bh), off = row % 2 ? bw / 2 : 0;
          const mortar = y % bh === 0 || (x + off) % bw === 0;
          px(x, y, mortar ? 120 : 195 + rnd() * 45 + (Math.floor((x + off) / bw) * 37 + row * 13) % 20 - 10);
        }
        break;
      }
      case 'wood': case 'planks': // tablones con veta
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
          const plank = Math.floor(x / 8), edge = x % 8 === 0, joint = (y + plank * 11) % 32 === 0;
          px(x, y, edge || joint ? 120 : 185 + Math.sin(y * 0.9 + plank * 3) * 14 + rnd() * 22);
        }
        break;
      case 'log': for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) px(x, y, (x % 6 === 0 ? 135 : 190) + rnd() * 30); break;
      default: noise(210, 245);
    }
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.NearestFilter; t.minFilter = T.NearestMipmapLinearFilter;
    texCache[kind] = t; return t;
  }
  const texMats = {};
  function tmat(kind, color, o) {
    const k = kind + color + JSON.stringify(o || {});
    return texMats[k] || (texMats[k] = new T.MeshLambertMaterial(Object.assign({ color, map: tex(kind) }, o || {})));
  }
  // caja con la textura repetida a escala del mundo (un azulejo cada 'tile' studs)
  function tbox(w, h, d, kind, color, tile) {
    tile = tile || 4;
    const geo = new T.BoxGeometry(w, h, d), uv = geo.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x,-x,+y,-y,+z,-z
    for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dims[f][0] / tile, uv.getY(i) * dims[f][1] / tile); }
    const m = new T.Mesh(geo, tmat(kind, color)); m.castShadow = m.receiveShadow = true; return m;
  }

  // ---------- AVATAR ESTILO BLOQUES ----------
  const TEAM = { blue: 0x2d7dff, red: 0xeb4141 };
  function avatar(opts) {
    opts = opts || {};
    const g = new T.Group();
    const torsoCol = opts.dummy ? 0xc9a46e : (opts.color != null ? opts.color : TEAM[opts.team] || 0x888888);
    const skin = opts.dummy ? 0xd9b98a : (opts.skin || 0xf2c79b);
    const pants = opts.dummy ? 0x8b6a42 : (opts.pants || 0x33363d);
    const hip = new T.Group(); hip.position.y = 2; g.add(hip);
    const legL = box(0.9, 2, 0.9, pants); legL.geometry.translate(0, -1, 0); legL.position.set(0.5, 0, 0);
    const legR = box(0.9, 2, 0.9, pants); legR.geometry.translate(0, -1, 0); legR.position.set(-0.5, 0, 0);
    hip.add(legL, legR);
    for (const lg of [legL, legR]) { const shoe = box(0.95, 0.4, 1.05, 0x2a1d12); shoe.position.set(0, -1.85, 0.06); lg.add(shoe); }
    const torso = new T.Mesh(new T.BoxGeometry(2, 2, 1), tmat('cloth', torsoCol)); torso.castShadow = true; torso.position.y = 1; hip.add(torso);

    const plate = box(2.12, 1.4, 1.12, 0x000000); plate.position.y = 1.15; plate.visible = false; hip.add(plate);
    const head = box(1.15, 1.15, 1.15, skin); head.position.y = 2.6; hip.add(head);
    const face = box(0.45, 0.1, 0.05, 0x7a3b2b); face.position.set(0, 2.32, 0.59); hip.add(face);
    for (const ex of [-0.25, 0.25]) { const eye = box(0.16, 0.22, 0.05, 0x1a1a1a); eye.position.set(ex, 2.68, 0.59); hip.add(eye); }
    if (!opts.dummy && opts.hair !== false) {
      const hairCol = opts.hair || [0x3b2414, 0x1c1c1c, 0x8a5a2b, 0xd9b04a, 0x6b2a1a][Math.abs(opts.seed || 0) % 5];
      const hair = box(1.25, 0.35, 1.25, hairCol); hair.position.y = 3.25; hip.add(hair);
      const back = box(1.25, 0.8, 0.3, hairCol); back.position.set(0, 2.85, -0.5); hip.add(back);
    }
    const belt = box(2.06, 0.3, 1.06, 0x3a2a1a); belt.position.y = 0.15; hip.add(belt);
    const buckle = box(0.35, 0.28, 0.08, 0xd9b04a); buckle.position.set(0, 0.15, 0.55); hip.add(buckle);
    const armL = new T.Group(); armL.position.set(1.45, 1.85, 0); hip.add(armL);   // +X es la izquierda del personaje (mira hacia +Z)
    const armR = new T.Group(); armR.position.set(-1.45, 1.85, 0); hip.add(armR);
    const aL = box(0.85, 2, 0.85, torsoCol); aL.position.y = -0.9; armL.add(aL);
    const aR = box(0.85, 2, 0.85, torsoCol); aR.position.y = -0.9; armR.add(aR);
    const hL = box(0.8, 0.5, 0.8, skin); hL.position.y = -2; armL.add(hL);
    const hR = box(0.8, 0.5, 0.8, skin); hR.position.y = -2; armR.add(hR);
    // arma (en la mano derecha, apuntando hacia delante)
    const weapon = new T.Group(); weapon.position.set(0, -2, 0.2); weapon.rotation.x = Math.PI / 2; armR.add(weapon);
    // escudo (brazo izquierdo)
    const shield = box(1.9, 2.2, 0.3, 0x9aa4ae); shield.position.set(0, -1.1, 0.7); shield.visible = false; armL.add(shield);
    // sombra
    const shadow = new T.Mesh(new T.CircleGeometry(1.5, 16), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.06; g.add(shadow);
    if (opts.dummy) { legL.visible = legR.visible = false; const post = box(0.4, 2.2, 0.4, 0x6b4a2b); post.position.y = 1.1; g.add(post); }
    g.userData = { hip, legL, legR, armL, armR, weapon, shield, plate, head, torso, weaponId: null, walk: 0 };
    return g;
  }
  // dibuja el arma en la mano según el objeto
  function setWeapon(av, id) {
    const u = av.userData; if (u.weaponId === id) return; u.weaponId = id;
    while (u.weapon.children.length) u.weapon.remove(u.weapon.children[0]);
    const it = id && TA.ITEMS[id]; if (!it) return;
    const col = new T.Color(it.color).getHex();
    const add = (m, x, y, z) => { m.position.set(x || 0, y || 0, z || 0); u.weapon.add(m); return m; };
    // el arma apunta hacia +Z (delante) con la mano bajada: usamos rotación del brazo
    switch (id) {
      case 'DiamondDagger': add(box(0.25, 0.25, 1.8, col), 0, 0, 1.1); break;
      case 'IronSword': add(box(0.3, 0.3, 3.6, col), 0, 0, 2); add(box(1.2, 0.3, 0.3, 0x6b4a2b), 0, 0, 0.3); break;
      case 'TwinAxes': add(box(0.25, 0.25, 2.2, 0x6b4a2b), 0, 0, 1.1); add(box(0.2, 1, 0.8, col), 0, 0.4, 2); break;
      case 'TribalSpear': add(box(0.22, 0.22, 6.5, 0x8b5a2b), 0, 0, 2.6); add(box(0.4, 0.4, 0.9, 0xd8dde3), 0, 0, 6); break;
      case 'IronGauntlets': add(box(1, 0.8, 1, col), 0, 0, 0.2); break;
      case 'BattleAxe': add(box(0.3, 0.3, 4, 0x6b4a2b), 0, 0, 2); add(box(0.25, 1.8, 1.4, col), 0, 0.6, 3.6); break;
      case 'Katana': add(box(0.15, 0.32, 4, col), 0, 0, 2.3); add(box(0.6, 0.6, 0.15, 0xffcf3f), 0, 0, 0.3); break;
      case 'Scythe': add(box(0.25, 0.25, 5, 0x4a3a2a), 0, 0, 2.4); add(box(0.15, 0.4, 2.6, col), 0, 0.2, 4.8).rotation.x = 0; break;
      case 'Javelins': add(box(0.2, 0.2, 4, col), 0, 0, 1.8); break;
      case 'ShortBow': add(box(0.2, 3.4, 0.3, col), 0, 0, 0.6); break;
      case 'Chakram': { const m = new T.Mesh(new T.TorusGeometry(0.8, 0.18, 6, 14), mat(col)); add(m, 0, 0, 0.8); break; }
      case 'SparkPistol': add(box(0.35, 0.5, 1.4, col), 0, 0, 0.7); break;
      case 'Crossbow': add(box(0.4, 0.4, 2, 0x6b4a2b), 0, 0, 1); add(box(2.2, 0.2, 0.3, col), 0, 0, 1.6); break;
      case 'Blunderbuss': add(box(0.5, 0.5, 2.4, col), 0, 0, 1.2); add(box(0.8, 0.8, 0.3, 0x3d3020), 0, 0, 2.4); break;
      case 'Musket': add(box(0.3, 0.35, 4, col), 0, 0, 1.8); break;
      case 'Harpoon': add(box(0.4, 0.4, 2.6, col), 0, 0, 1.2); add(box(0.6, 0.6, 0.6, 0xd8dde3), 0, 0, 2.6); break;
    }
  }

  // ---------- CIELO, LUCES, DECORADO ----------
  const THEMES = {
    camp: { sky: 0xbfe3ff, skyTop: 0x4f9be8, fog: 0xc9e6ff, ground: [0x6a9a42, 0x62923d], tex: 'grass', wall: 0x7a5432, wallTex: 'log', low: 0x8a5f36, lowTex: 'log', plat: 0x9a7448, platTex: 'planks', sunk: 0x55753a, rampC: 0xa88a5a, groundLight: 0x4a5a3a },
    snow: { sky: 0xdde8f2, skyTop: 0x8fb4d9, fog: 0xe3edf5, ground: [0xf2f6fa, 0xe8eef4], tex: 'snow', wall: 0x8b98a6, wallTex: 'stone', low: 0x9aa8b6, lowTex: 'stone', plat: 0xc8d2dc, platTex: 'stone', sunk: 0xb9c7d4, rampC: 0xaab6c2, groundLight: 0x8090a0, cloud: 0xf4f7fa },
    canyon: { sky: 0xf6cf9a, skyTop: 0xe08a4a, fog: 0xeab47e, ground: [0xc08850, 0xb8804a], tex: 'sand', wall: 0x7a4a2a, wallTex: 'rock', low: 0x9a6a40, lowTex: 'rock', plat: 0x7a5532, platTex: 'planks', sunk: 0x8a6040, rampC: 0x9c7046, groundLight: 0x6a4028, cloud: 0xfff0dc },
    meadow: { sky: 0xbfe3ff, skyTop: 0x4f9be8, fog: 0xd2ecff, ground: [0x6aa242, 0x5f973b], tex: 'grass', groundLight: 0x4a5a3a },
  };

  let quality = localStorage.getItem('tribesQuality') || 'alta';
  const setQuality = q => { quality = q; localStorage.setItem('tribesQuality', q); };
  function setupRenderer(gl) {
    gl.shadowMap.enabled = quality === 'alta';
    gl.shadowMap.type = T.PCFSoftShadowMap;
  }
  function lights(scene, theme) {
    scene.add(new T.HemisphereLight(0xffffff, theme.groundLight || 0x4a5a3a, 0.62));
    const sun = new T.DirectionalLight(0xfff4e0, 0.95); sun.position.set(60, 120, 40);
    if (quality === 'alta') {
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
      const c = sun.shadow.camera; c.left = c.bottom = -75; c.right = c.top = 75; c.near = 1; c.far = 400; sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.3;
    }
    scene.add(sun); scene.add(sun.target);
    scene.userData.sun = sun;
    // cúpula de cielo con degradado
    const sky = new T.Mesh(new T.SphereGeometry(900, 24, 12), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new T.Color(theme.skyTop || 0x4f9be8) }, bot: { value: new T.Color(theme.sky) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position,1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ float h = clamp(normalize(vP - cameraPosition).y * 1.6, 0.0, 1.0); gl_FragColor = vec4(mix(bot, top, h), 1.0); }',
    }));
    sky.renderOrder = -10; sky.userData.sky = true; scene.add(sky); scene.userData.skyMesh = sky;
    scene.background = new T.Color(theme.sky);
    scene.fog = new T.Fog(theme.fog, 140, 520);
    // sol y nubes de bloques
    const sunDisc = box(30, 30, 1, 0xfff6c8, { fog: false }); sunDisc.material = new T.MeshBasicMaterial({ color: 0xfff6c8, fog: false }); sunDisc.castShadow = false;
    sunDisc.position.set(400, 420, 260); sunDisc.lookAt(0, 0, 0); scene.add(sunDisc);
    const clouds = new T.Group(); clouds.userData.clouds = true;
    let sd = 99; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const cm = new T.MeshLambertMaterial({ color: theme.cloud || 0xffffff, emissive: 0x888888, transparent: true, opacity: 0.92 });
    for (let i = 0; i < 26; i++) {
      const cg = new T.Group(), n = 3 + (rnd() * 4 | 0);
      for (let k = 0; k < n; k++) { const b = new T.Mesh(new T.BoxGeometry(14 + rnd() * 18, 5 + rnd() * 5, 10 + rnd() * 14), cm); b.position.set(k * 10 - n * 5 + rnd() * 6, rnd() * 4, rnd() * 10 - 5); cg.add(b); }
      cg.position.set(rnd() * 900 - 450, 110 + rnd() * 50, rnd() * 900 - 450); clouds.add(cg);
    }
    scene.add(clouds); scene.userData.clouds = clouds;
    return sun;
  }
  // el sol (y su sombra) siguen al jugador; las nubes se mueven despacio
  function tickSky(scene, x, z, dt) {
    const t = performance.now() / 1000;
    for (const f of (scene.userData.fires || [])) {
      f.flames.forEach((m, i) => { const k = m.userData.base * (0.8 + Math.sin(t * 9 + m.userData.ph + i) * 0.15 + Math.random() * 0.12); m.scale.set(k, k * 1.3, k); m.rotation.y = t * 2 + i; });
      if (f.light) f.light.intensity = (f.big ? 1.3 : 0.85) * (0.85 + Math.random() * 0.3);
    }
    for (const c of (scene.userData.cloths || [])) { if (c.userData.rope) c.rotation.x = Math.sin(t * 1.3 + c.position.x) * 0.18; else c.rotation.y = Math.sin(t * 2 + c.position.x) * 0.25; }
    const am = scene.userData.ambient;
    if (am) {
      const a = am.pts.geometry.attributes.position, arr = a.array;
      for (let i = 0; i < arr.length; i += 3) {
        if (am.kind === 'snow') { arr[i + 1] -= dt * (4 + (i % 7)); arr[i] += Math.sin(t + i) * dt * 0.8; }
        else { arr[i] += dt * (1.5 + (i % 5) * 0.3); arr[i + 1] += Math.sin(t * 0.7 + i) * dt * 0.5; }
        if (arr[i + 1] < 0) arr[i + 1] += 50; if (arr[i + 1] > 50) arr[i + 1] -= 50;
        if (arr[i] > 60) arr[i] -= 120; if (arr[i] < -60) arr[i] += 120;
      }
      a.needsUpdate = true; am.pts.position.set(x, 0, z);
    }
    const sun = scene.userData.sun;
    if (sun) { sun.position.set(x + 60, 120, z + 40); sun.target.position.set(x, 0, z); }
    if (scene.userData.skyMesh) scene.userData.skyMesh.position.set(x, 0, z);
    const cl = scene.userData.clouds;
    if (cl) for (const c of cl.children) { c.position.x += dt * 3; if (c.position.x > 500) c.position.x = -500; }
  }
  // ---------- ATREZO: hogueras, antorchas, tiendas, barriles, estandartes ----------
  function addFire(scene, x, y, z, big) {
    const g = new T.Group(); g.position.set(x, y, z); scene.add(g);
    const flames = [];
    const cols = [0xff4b1f, 0xff8a1a, 0xffd23f];
    for (let i = 0; i < (big ? 5 : 3); i++) {
      const f = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial({ color: cols[i % 3] }));
      f.userData.base = (big ? 1.4 : 0.6) * (1 - i * 0.15); f.userData.ph = Math.random() * 10; f.position.y = 0.4 + i * (big ? 0.5 : 0.3);
      g.add(f); flames.push(f);
    }
    let light = null;
    const fires = scene.userData.fires || (scene.userData.fires = []);
    if (quality === 'alta' && fires.filter(f => f.light).length < 4) { light = new T.PointLight(0xff8a3a, big ? 1.4 : 0.9, big ? 26 : 16, 1.6); light.position.y = 2; g.add(light); }
    fires.push({ g, flames, light, big });
    return g;
  }
  function campfire(scene, x, z, y) {
    const g = new T.Group(); g.position.set(x, y || 0, z); scene.add(g);
    for (let i = 0; i < 4; i++) { const log = tbox(0.5, 0.5, 2.6, 'log', 0x6b4426, 1); log.rotation.y = i * Math.PI / 4; log.position.y = 0.25; g.add(log); }
    for (let i = 0; i < 8; i++) { const st = box(0.7, 0.5, 0.7, 0x8a8a8a); const a = i / 8 * Math.PI * 2; st.position.set(Math.cos(a) * 1.8, 0.25, Math.sin(a) * 1.8); g.add(st); }
    addFire(scene, x, (y || 0) + 0.3, z, true);
  }
  function torch(scene, x, z, y) {
    const st = tbox(0.35, 2.6, 0.35, 'log', 0x5a3b22, 1); st.position.set(x, y + 1.3, z); scene.add(st);
    const cup = box(0.7, 0.4, 0.7, 0x3a3a3a); cup.position.set(x, y + 2.7, z); scene.add(cup);
    addFire(scene, x, y + 2.8, z, false);
  }
  function tent(scene, x, z, rot, color) {
    const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = rot || 0; scene.add(g);
    for (const sgn of [-1, 1]) { const side = tbox(0.3, 6.4, 7, 'cloth', color, 3); side.position.set(sgn * 2.2, 2.3, 0); side.rotation.z = sgn * 0.75; g.add(side); }
    const back = box(4.4, 4.4, 0.3, color); back.position.set(0, 2.1, -3.4); back.rotation.z = Math.PI / 4; back.scale.set(0.72, 0.72, 1); g.add(back);
    const door = box(1.6, 2.6, 0.1, 0x2a1d12); door.position.set(0, 1.3, 3.45); g.add(door);
    const pole = box(0.25, 5.6, 0.25, 0x5a3b22); pole.position.set(0, 2.8, 3.4); g.add(pole);
    return g;
  }
  function barrel(scene, x, z, y) {
    const b = new T.Mesh(new T.CylinderGeometry(0.9, 0.9, 1.9, 8), tmat('planks', 0x8b5a2b)); b.position.set(x, (y || 0) + 0.95, z); b.castShadow = b.receiveShadow = true; scene.add(b);
    for (const yy of [0.35, 1.55]) { const ring = new T.Mesh(new T.CylinderGeometry(0.93, 0.93, 0.15, 8), mat(0x3a3a3a)); ring.position.set(x, (y || 0) + yy, z); scene.add(ring); }
  }
  function crate(scene, x, z, y, s) { const c = tbox(s || 2, s || 2, s || 2, 'planks', 0xa0703f, 2); c.position.set(x, (y || 0) + (s || 2) / 2, z); c.rotation.y = (x + z) % 1.5; scene.add(c); }
  function banner(scene, x, z, team, h) {
    h = h || 10;
    const pole = tbox(0.4, h, 0.4, 'log', 0x4a3020, 2); pole.position.set(x, h / 2, z); scene.add(pole);
    const cloth = new T.Mesh(new T.BoxGeometry(0.15, 4.5, 2.6), tmat('cloth', TEAM[team])); cloth.position.set(x, h - 2.6, z + 1.45); cloth.castShadow = true; scene.add(cloth);
    const emb = box(0.2, 1.2, 1.2, 0xffcf3f); emb.position.set(x, h - 2.4, z + 1.45); scene.add(emb);
    (scene.userData.cloths || (scene.userData.cloths = [])).push(cloth);
  }
  // partículas de ambiente alrededor de la cámara (nieve, polvo, polen)
  function ambient(scene, kind) {
    if (quality !== 'alta') return;
    const n = kind === 'snow' ? 900 : 350, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 120; pos[i * 3 + 1] = Math.random() * 50; pos[i * 3 + 2] = (Math.random() - 0.5) * 120; }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    const color = kind === 'snow' ? 0xffffff : kind === 'dust' ? 0xffd9a8 : 0xfff6b0;
    const pts = new T.Points(geo, new T.PointsMaterial({ color, size: kind === 'snow' ? 0.45 : 0.3, transparent: true, opacity: kind === 'snow' ? 0.9 : 0.6, depthWrite: false }));
    scene.add(pts); scene.userData.ambient = { pts, kind, cx: 0, cz: 0 };
  }

  // hierba / piedrecitas en bloques (una sola malla instanciada)
  function scatter(scene, count, area, ok, color, size, yAt) {
    if (quality !== 'alta') return;
    const geo = new T.BoxGeometry(size[0], size[1], size[2]); geo.translate(0, size[1] / 2, 0);
    const im = new T.InstancedMesh(geo, new T.MeshLambertMaterial({ color }), count);
    const m4 = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), sc = new T.Vector3(), p = new T.Vector3();
    let sd = 4242, n = 0; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count * 3 && n < count; i++) {
      const x = area[0] + rnd() * area[2], z = area[1] + rnd() * area[3];
      if (!ok(x, z)) continue;
      e.set(0, rnd() * Math.PI, 0); q.setFromEuler(e); const k = 0.6 + rnd() * 0.8; sc.set(k, k, k); p.set(x, yAt(x, z), z);
      m4.compose(p, q, sc); im.setMatrixAt(n++, m4);
    }
    im.count = n; im.receiveShadow = true; scene.add(im); return im;
  }

  // árbol de bloques (pino escalonado)
  function tree(x, z, snow, scale) {
    const g = new T.Group(), s = scale || 1;
    const trunk = tbox(1.4 * s, 5 * s, 1.4 * s, 'log', 0x6b4426, 2); trunk.position.y = 2.5 * s; g.add(trunk);
    const leaf = snow ? 0x2f5d3a : 0x3a8a3a, leaf2 = snow ? 0x356a42 : 0x2f7a32;
    const layers = [[7, 3, 4.5], [5.4, 3, 7], [3.8, 2.6, 9.4], [2.2, 2.2, 11.6]];
    layers.forEach(([w, h, y], i) => {
      const b = tbox(w * s, h * s, w * s, 'leaves', i % 2 ? leaf : leaf2, 3); b.position.y = y * s; g.add(b);
      if (snow) { const c = box(w * s * 0.96, 0.5 * s, w * s * 0.96, 0xf4f8fb); c.position.y = (y + h / 2) * s + 0.1; g.add(c); }
    });
    g.rotation.y = (x * 13 + z * 7) % 6;
    g.position.set(x, 0, z); return g;
  }
  function mountain(x, z, h, r, col, snowCap) {
    const g = new T.Group();
    const m = new T.Mesh(new T.ConeGeometry(r, h, 7), mat(col, { flatShading: true })); m.position.y = h / 2; g.add(m);
    if (snowCap) { const c = new T.Mesh(new T.ConeGeometry(r * 0.32, h * 0.32, 7), mat(0xffffff, { flatShading: true })); c.position.y = h - h * 0.16; g.add(c); }
    g.position.set(x, -2, z); return g;
  }

  // ---------- ARENA ----------
  function buildArena(scene, map) {
    const th = THEMES[map.theme] || THEMES.camp;
    lights(scene, th);
    const W = map.w, H = map.h;
    // terreno: rejilla con la altura de cada punto (plataformas, fosos, rampas y vacío)
    const res = 1, nx = Math.ceil(W / res), nz = Math.ceil(H / res);
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3), col = new Float32Array((nx + 1) * (nz + 1) * 3), uvs = new Float32Array((nx + 1) * (nz + 1) * 2);
    const c = new T.Color();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = Math.min(W, i * res), z = Math.min(H, j * res), k = (j * (nx + 1) + i) * 3;
      // al borde de una zona, usar la altura de dentro si cualquier vecino está dentro (bordes rectos)
      let hgt = heightAt(map, x, z);
      pos[k] = x; pos[k + 1] = hgt; pos[k + 2] = z;
      uvs[(j * (nx + 1) + i) * 2] = x / 4; uvs[(j * (nx + 1) + i) * 2 + 1] = z / 4;
      const lv = levelAt(map, x, z);
      if (hgt <= VOID + 1) c.setHex(0x1a0f0a);
      else if (map.ramps.some(r => inR(r, x, z))) c.setHex(th.rampC);
      else if (lv > 0) c.setHex(th.plat);
      else if (lv < 0) c.setHex(th.sunk);
      else c.setHex(((Math.floor(x / 10) + Math.floor(z / 10)) % 2) ? th.ground[0] : th.ground[1]);
      if (map.floors && hgt > VOID + 1 && map.floors.some(f => /Puente/.test(f.name || '') && inR(f, x, z)) && !map.floors.some(f => !/Puente/.test(f.name || '') && inR(f, x, z))) c.setHex(i % 2 ? 0x7a5532 : 0x6e4b2c);
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
    }
    const idx = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1;
      const hv = q => pos[q * 3 + 1] <= VOID + 1;
      if (map.floors && (hv(a) || hv(b) || hv(d) || hv(e))) continue; // sin terreno sobre el vacío
      idx.push(a, d, b, b, d, e);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.BufferAttribute(col, 3));
    geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const ground = new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, map: tex(th.tex || 'grass') }));
    ground.receiveShadow = true;
    scene.add(ground);
    // suelo exterior
    if (!map.floors) {
      const og = new T.PlaneGeometry(1400, 1400); const ouv = og.attributes.uv; for (let i = 0; i < ouv.count; i++) ouv.setXY(i, ouv.getX(i) * 350, ouv.getY(i) * 350);
      const out = new T.Mesh(og, tmat(th.tex || 'grass', th.ground[1])); out.rotation.x = -Math.PI / 2; out.position.set(W / 2, -0.05, H / 2); out.receiveShadow = true; scene.add(out);
      // valla perimetral baja
      const fc = map.theme === 'snow' ? th.wall : 0x6b4a2b, fh = map.theme === 'snow' ? 12 : 3;
      for (const [x, z, w, d] of [[W / 2, -0.5, W + 2, 1], [W / 2, H + 0.5, W + 2, 1], [-0.5, H / 2, 1, H], [W + 0.5, H / 2, 1, H]]) { const f = tbox(w, fh, d, map.theme === 'snow' ? 'stone' : 'planks', fc); f.position.set(x, fh / 2, z); scene.add(f); }
      if (map.theme !== 'snow') for (let x = 0; x <= W; x += 8) for (const z of [-0.5, H + 0.5]) { const p = tbox(1, 4.2, 1, 'log', 0x5a3b22, 2); p.position.set(x, 2.1, z); scene.add(p); }
    } else {
      const abyss = new T.Mesh(new T.PlaneGeometry(1400, 1400), mat(0x120906)); abyss.rotation.x = -Math.PI / 2; abyss.position.set(W / 2, VOID - 1, H / 2); scene.add(abyss);
      for (const f of map.floors) {
        if (/Puente/.test(f.name || '')) {
          const lv = levelAt(map, f.x + f.w / 2, f.y + f.h / 2);
          const deck = tbox(f.w, 1.5, f.h, 'planks', 0x7a5532, 3); deck.position.set(f.x + f.w / 2, lv - 0.8, f.y + f.h / 2); scene.add(deck);
          for (const yy of [f.y + 0.2, f.y + f.h - 0.2]) { const rail = box(f.w, 0.25, 0.25, 0xd9c79a); rail.position.set(f.x + f.w / 2, lv + 2.5, yy); scene.add(rail); for (let xx = f.x + 2; xx < f.x + f.w; xx += 8) { const post = box(0.3, 2.6, 0.3, 0x5a3b22); post.position.set(xx, lv + 1.2, yy); scene.add(post); } }
        } else { const cliff = tbox(f.w - 0.1, -VOID, f.h - 0.1, 'rock', 0xa0643a, 6); cliff.position.set(f.x + f.w / 2, VOID / 2 - 0.08, f.y + f.h / 2); scene.add(cliff); }
      }
    }
    const colliders = []; // para que la cámara no atraviese muros
    // muros altos
    const wallH = map.theme === 'snow' ? 14 : map.theme === 'canyon' ? 16 : 10;
    for (const r of map.walls) {
      const base = r.anchor ? VOID : heightAt(map, r.x + r.w / 2, r.y + r.h / 2), top = r.anchor ? 16 : base + (r.name === 'Tótem' ? 10 : r.name === 'Altar' ? 3 : wallH);
      colliders.push({ x: r.x, y: r.y, w: r.w, h: r.h, top: top + 1 });
      const m = tbox(r.w, top - base, r.h, r.anchor ? 'rock' : (th.wallTex || 'stone'), r.anchor ? 0x6a4a34 : th.wall); m.position.set(r.x + r.w / 2, (top + base) / 2, r.y + r.h / 2); scene.add(m);
      if (map.theme === 'snow' && !r.anchor) { const trim = tbox(r.w + 0.6, 0.8, r.h + 0.6, 'stone', 0xa7b3bf, 2); trim.position.set(r.x + r.w / 2, top + 0.4, r.y + r.h / 2); scene.add(trim); const snowTop = box(r.w + 0.5, 0.35, r.h + 0.5, 0xf6f9fc); snowTop.position.set(r.x + r.w / 2, top + 0.95, r.y + r.h / 2); scene.add(snowTop); }
      if (r.name === 'Tótem') {
        const cap = box(r.w + 1.2, 1.2, r.h + 1.2, 0xc0392b); cap.position.set(r.x + r.w / 2, top + 0.6, r.y + r.h / 2); scene.add(cap);
        for (let k = 1; k <= 3; k++) { const band = box(r.w + 0.2, 0.5, r.h + 0.2, [0xe6b422, 0x2d7dff, 0xeb4141][k - 1]); band.position.set(r.x + r.w / 2, base + k * 2.6, r.y + r.h / 2); scene.add(band); }
        const face = box(2.4, 1.6, 0.2, 0x1a1a1a); for (const sgn of [1, -1]) { const f2 = face.clone(); f2.position.set(r.x + r.w / 2, base + 7, r.y + r.h / 2 + sgn * (r.h / 2 + 0.1)); scene.add(f2); }
      }
    }
    // coberturas bajas (3.8–4.2 studs)
    for (const r of map.low) {
      const base = levelAt(map, r.x + r.w / 2, r.y + r.h / 2), h = r.name === 'Barandilla' ? 3.8 : 4.2;
      colliders.push({ x: r.x, y: r.y, w: r.w, h: r.h, top: base + h });
      const m = tbox(r.w, h, r.h, th.lowTex || 'log', th.low, 2); m.position.set(r.x + r.w / 2, base + h / 2, r.y + r.h / 2); scene.add(m);
    }
    // laterales de plataformas elevadas (para que no se vean "flotando")
    for (const z of map.zones) if (z.lv > 0) {
      if (map.floors) continue; // los puentes ya tienen tablero
      colliders.push({ x: z.x, y: z.y, w: z.w, h: z.h, top: z.lv });
      const m = tbox(z.w * 0.995, z.lv, z.h * 0.995, th.platTex || 'planks', th.wall, 3); m.position.set(z.x + z.w / 2, z.lv / 2 - 0.05, z.y + z.h / 2); scene.add(m);
      if (/Torre/.test(z.name || '')) { // postes y tejado de la torre de vigía
        for (const [dx, dz] of [[0.5, 0.5], [z.w - 0.5, 0.5], [0.5, z.h - 0.5], [z.w - 0.5, z.h - 0.5]]) { const p = tbox(1, 9, 1, 'log', 0x5a3b22, 2); p.position.set(z.x + dx, z.lv + 4.5, z.y + dz); scene.add(p); }
        const flag = box(0.15, 3, 2.4, z.x < map.w / 2 ? 0x2d7dff : 0xeb4141); flag.position.set(z.x + z.w / 2, z.lv + 16, z.y + z.h / 2 + 1.2); scene.add(flag);
        const pole = box(0.2, 5, 0.2, 0x3a2a1a); pole.position.set(z.x + z.w / 2, z.lv + 15, z.y + z.h / 2); scene.add(pole);
        const roof = new T.Mesh(new T.ConeGeometry(z.w * 0.8, 5, 4), mat(0x8b3a2b, { flatShading: true })); roof.rotation.y = Math.PI / 4; roof.position.set(z.x + z.w / 2, z.lv + 11.5, z.y + z.h / 2); scene.add(roof);
      }
    }
    // techo de galerías
    for (const z of map.zones) if (z.covered && map.theme === 'snow') {
      const roof = box(z.w + 10, 1, z.h, 0x5f6b78); roof.position.set(z.x + z.w / 2, 8.5, z.y + z.h / 2); roof.material = mat(0x5f6b78, { transparent: true, opacity: 0.55 }); scene.add(roof);
    }
    // altar del templo (llama)
    // zonas de aparición
    for (const t of ['blue', 'red']) for (const sp of map.spawns[t]) {
      const pad = new T.Mesh(new T.CylinderGeometry(2.6, 2.6, 0.3, 20), mat(TEAM[t], { emissive: TEAM[t], emissiveIntensity: 0.4 }));
      pad.position.set(sp.x, heightAt(map, sp.x, sp.y) + 0.15, sp.y); scene.add(pad);
    }
    // decorado exterior
    const deco = new T.Group(); scene.add(deco);
    const rng = (() => { let s = 1234; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    if (map.theme !== 'canyon') {
      for (let i = 0; i < 70; i++) {
        const side = i % 4, t = rng();
        let x, z;
        if (side === 0) { x = -12 - rng() * 60; z = t * (H + 80) - 40; } else if (side === 1) { x = W + 12 + rng() * 60; z = t * (H + 80) - 40; }
        else if (side === 2) { z = -12 - rng() * 60; x = t * (W + 80) - 40; } else { z = H + 12 + rng() * 60; x = t * (W + 80) - 40; }
        deco.add(tree(x, z, map.theme === 'snow', 0.8 + rng() * 0.8));
      }
    }
    for (let i = 0; i < 14; i++) {
      const a = i / 14 * Math.PI * 2, R = Math.max(W, H) * 1.3;
      deco.add(mountain(W / 2 + Math.cos(a) * R, H / 2 + Math.sin(a) * R, 70 + rng() * 80, 50 + rng() * 40,
        map.theme === 'canyon' ? 0xa0522d : map.theme === 'snow' ? 0x8796a6 : 0x6f8f6a, map.theme !== 'canyon'));
    }
    if (map.theme === 'canyon') { // paredes rocosas del cañón, escalonadas
      for (const z of [-8, H + 8]) for (let k = 0; k < 3; k++) { const m = tbox(W + 80 - k * 20, 40 + k * 18, 10, 'rock', [0x9a5a32, 0xa8663a, 0xb5733f][k], 8); m.position.set(W / 2, (40 + k * 18) / 2 - 30, z + (z < 0 ? -k * 8 : k * 8)); scene.add(m); }
    }
    // atrezo de cada mapa (decorativo, fuera de las zonas de combate)
    const both = (fn) => { fn(1); fn(-1); };
    const X = (sgn, x) => sgn > 0 ? x : W - x;
    if (map.theme === 'camp') {
      both(sg => {
        const team = sg > 0 ? 'blue' : 'red', tc = sg > 0 ? 0x3a6fc2 : 0xc24a3a;
        tent(scene, X(sg, 7), 40, sg > 0 ? Math.PI / 2 : -Math.PI / 2, tc); tent(scene, X(sg, 7), 140, sg > 0 ? Math.PI / 2 : -Math.PI / 2, 0xd8c8a0);
        campfire(scene, X(sg, 5), 90);
        barrel(scene, X(sg, 4), 52); barrel(scene, X(sg, 5.6), 54); crate(scene, X(sg, 4), 128); crate(scene, X(sg, 6), 126, 0, 1.6);
        banner(scene, X(sg, 2), 62, team, 11); banner(scene, X(sg, 2), 118, team, 11);
        for (const zz of [55, 125]) { const z2 = zz; torch(scene, X(sg, 26), z2, 0); }
      });
      ambient(scene, 'pollen');
    }
    if (map.theme === 'snow') {
      both(sg => {
        const team = sg > 0 ? 'blue' : 'red';
        torch(scene, X(sg, 25.5), 70, 0); torch(scene, X(sg, 25.5), 120, 0);
        banner(scene, X(sg, 3), 80, team, 12); banner(scene, X(sg, 3), 110, team, 12);
        crate(scene, X(sg, 4), 75); barrel(scene, X(sg, 4), 116);
      });
      addFire(scene, W / 2, levelAt(map, W / 2, H / 2) + 3.3, H / 2, true); // llama del altar
      // estatuas rotas en las esquinas del patio
      for (const [x, z] of [[70, 70], [W - 70, 70], [70, H - 70], [W - 70, H - 70]]) {
        const base = tbox(3, 1.5, 3, 'stone', 0x9aa6b2, 2); base.position.set(x, -4 + 0.75, z); scene.add(base);
        const body = tbox(1.8, 3.5, 1.2, 'stone', 0xb8c2cc, 2); body.position.set(x, -4 + 3.2, z); body.rotation.z = 0.2; scene.add(body);
      }
      ambient(scene, 'snow');
    }
    if (map.theme === 'canyon') {
      both(sg => {
        const team = sg > 0 ? 'blue' : 'red';
        torch(scene, X(sg, 52), 70, 0); torch(scene, X(sg, 52), 90, 0);
        banner(scene, X(sg, 4), 40, team, 12); banner(scene, X(sg, 4), 120, team, 12);
        crate(scene, X(sg, 6), 30); crate(scene, X(sg, 8), 32, 0, 1.5); barrel(scene, X(sg, 6), 130);
        campfire(scene, X(sg, 5), 80);
      });
      // cuerdas colgando bajo el puente superior
      for (let xx = 60; xx < W - 60; xx += 12) { const r = box(0.15, 6, 0.15, 0xd9c79a); r.position.set(xx, 9 - 4, 38); r.userData.rope = true; scene.add(r); (scene.userData.cloths || (scene.userData.cloths = [])).push(r); }
      ambient(scene, 'dust');
    }
    // hierba / piedrecitas
    const flat = (x, z) => { const h = heightAt(map, x, z); return h > VOID + 1 && !map.ramps.some(r => inR(r, x, z)) && !map.walls.some(r => inR(r, x, z)) && !map.low.some(r => inR(r, x, z)); };
    if (map.theme === 'camp') scatter(scene, 2500, [0, 0, W, H], flat, 0x5a9438, [0.22, 0.6, 0.22], (x, z) => heightAt(map, x, z));
    if (map.theme === 'snow') scatter(scene, 500, [0, 0, W, H], flat, 0xa9b5c0, [0.7, 0.45, 0.7], (x, z) => heightAt(map, x, z));
    if (map.theme === 'canyon') scatter(scene, 400, [0, 0, W, H], flat, 0x8a5a34, [0.45, 0.3, 0.45], (x, z) => heightAt(map, x, z));
    return { ground, wallH, colliders };
  }

  return { campfire, torch, tent, barrel, crate, banner, ambient, addFire, levelAt, heightAt, inFloor, avatar, setWeapon, buildArena, lights, tickSky, scatter, setupRenderer, setQuality, get quality() { return quality; }, tree, mountain, box, tbox, tex, tmat, mat, THEMES, TEAM, VOID };
})();
