// ============================================================
// TRIBES ARENA — Simulación autoritativa (la ejecuta SOLO el anfitrión de la sala)
// Máquina de estados: LOADING_ARENA → PREP_PHASE → COMBAT_PHASE → SUDDEN_DEATH → ROUND_END → MATCH_END
// Reglas de movimiento, armas y mapas según "Especificación Técnica: Movimiento, Armas In-Game y 3 Mapas"
// ============================================================
(function () {
  const I = TA.ITEMS;
  const D2R = Math.PI / 180;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist = (a, b, c, d) => Math.hypot(c - a, d - b);
  const angDiff = (a, b) => { let d = (a - b) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const inR = (r, x, y) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;

  // Loadouts para bots (todos válidos ≤ 12 pts)
  const BOT_LOADOUTS = [
    { melee: 'IronSword', ranged: 'ShortBow', defense: 'IronArmor', utility: 'Apple' },
    { melee: 'Katana', ranged: 'Javelins', defense: 'LeatherArmor', utility: 'BearTrap' },
    { melee: 'Scythe', ranged: 'Chakram', defense: 'LeatherArmor', utility: 'Apple' },
    { melee: 'TwinAxes', ranged: 'Crossbow', defense: 'IronShield', utility: 'Apple' },
    { melee: 'TribalSpear', ranged: 'SparkPistol', defense: 'IronArmor', utility: 'Apple' },
    { melee: 'DiamondDagger', ranged: 'Musket', defense: 'IronShield', utility: 'Bolas' },
    { melee: 'IronGauntlets', ranged: 'Blunderbuss', defense: 'IronArmor', utility: 'Fireball' },
  ];
  const BOT_NAMES = ['Grok', 'Urza', 'Tarko', 'Mina', 'Brann', 'Kesh', 'Ulla', 'Rorik', 'Sven', 'Ayla', 'Toko', 'Zuri'];

  class Match {
    // opts: { mode, map, roundsToWin, roundTime, suddenDeath, players:[{id,name,team,loadout,levels,bot}] }
    constructor(opts) {
      this.mode = opts.mode || '3v3';
      this.mapId = TA.MAPS[opts.map] ? opts.map : TA.MAP_IDS[Math.floor(Math.random() * TA.MAP_IDS.length)];
      this.map = TA.MAPS[this.mapId];
      this.roundsToWin = opts.roundsToWin || 3;
      this.roundTime = opts.roundTime || TA.TIMES.combat;
      this.suddenDeath = opts.suddenDeath !== false;
      this.training = !!opts.training;
      this.time = 0; this.state = 'LOADING_ARENA'; this.timer = TA.TIMES.loading;
      this.round = 0; this.score = { blue: 0, red: 0 };
      this.players = {}; this.projectiles = []; this.traps = []; this.structs = []; this.zones = [];
      this.events = []; this.evId = 0; this.storm = null; this.slowmo = 0; this.roundWinner = null; this.matchWinner = null;
      this.idc = 0;
      for (const p of opts.players) this.addPlayer(p);
      this.placeTeams();
      if (this.training) { this.state = 'COMBAT_PHASE'; this.timer = 9999; this.round = 1; }
    }

    addPlayer(o) {
      const p = {
        id: o.id, name: o.name || 'Jugador', team: o.team, bot: !!o.bot, dummy: !!o.dummy,
        loadout: { ...(o.loadout || TA.STARTER) }, levels: o.levels || {},
        x: 0, y: 0, aim: 0, lv: 0, input: {}, lastQ: 0, lastE: 0, prevRmb: false, kills: 0, assists: 0, deaths: 0, dmgDone: 0,
      };
      if (o.bot && !o.loadout) p.loadout = { ...BOT_LOADOUTS[Math.floor(Math.random() * BOT_LOADOUTS.length)] };
      if (!TA.validateLoadout(p.loadout).ok) p.loadout = { ...TA.STARTER };
      this.players[p.id] = p;
      this.resetKit(p);
      return p;
    }
    removePlayer(id) { const p = this.players[id]; if (p) { p.alive = false; p.left = true; } }
    lvl(p, id) { return TA.levelMult(p.levels[id] || 1); }

    resetKit(p) {
      const L = p.loadout, def = L.defense && I[L.defense], ut = L.utility && I[L.utility], rg = L.ranged && I[L.ranged];
      p.maxHp = TA.BASE_HP + (def && def.hp ? Math.round(def.hp * this.lvl(p, def.id)) : 0);
      if (p.dummy) p.maxHp = 1000;
      p.hp = p.maxHp; p.os = 0; p.osT = 0; p.alive = true;
      p.stam = TA.STAMINA.max; p.stamT = 0; p.fatigue = 0; p.sprinting = false;
      p.active = p.active || 'melee';
      p.cd = { dash: 0, ranged: 0, util: 0, rmb: 0 };
      p.loaded = true; p.reloadT = 0; p.drawT = 0; p.charges = rg && rg.charges ? rg.charges : 0; p.chargeT = 0; p.chakramOut = false;
      p.util = ut && ut.charges ? ut.charges : 0;
      p.shieldDur = def && def.shield ? Math.round(def.durability * this.lvl(p, def.id)) : 0; p.shieldUp = false; p.blocking = false; p.parryUntil = 0;
      p.st = { stun: 0, root: 0, slow: 0, buff: 0, bleed: null, burn: null };
      p.eat = null; p.dash = null; p.lunge = null; p.pull = null; p.swing = null; p.hand = 0;
      p.combo = 0; p.comboT = -9; p.axeHits = {}; p.evadeUntil = 0;
      p.kvx = 0; p.kvy = 0; p.lastCombat = -99; p.damagers = {}; p.swingStart = -9; p.lv = this.levelAt(p.x, p.y) || 0;
      p.lastPos = null; p.stuckT = 0;
    }

    placeTeams() {
      const sp = this.map.spawns, cnt = { blue: 0, red: 0 };
      for (const id in this.players) {
        const p = this.players[id]; if (p.left) continue;
        const s = sp[p.team][cnt[p.team]++ % sp[p.team].length];
        p.x = s.x; p.y = s.y; p.aim = p.team === 'blue' ? 0 : Math.PI; p.lv = 0;
        if (p.dummy) { p.x = sp.blue[0].x + 22; p.y = sp.blue[0].y; p.aim = Math.PI; }
      }
    }

    ev(e) { e.id = ++this.evId; e.t = this.time; this.events.push(e); if (this.events.length > 90) this.events.shift(); }

    setInput(id, inp) {
      const p = this.players[id]; if (!p || !inp) return;
      p.input = inp;
      if (inp.lo && (this.state === 'PREP_PHASE' || this.state === 'LOADING_ARENA' || this.training)) {
        const key = JSON.stringify(inp.lo);
        if (key !== p.loKey) {
          p.loKey = key;
          if (TA.validateLoadout(inp.lo).ok) { p.loadout = { ...inp.lo }; if (inp.lv) p.levels = inp.lv; const a = p.active; this.resetKit(p); p.active = a; }
        }
      }
    }

    // ---------------- GEOMETRÍA Y ALTURAS ----------------
    wallAt(x, y, pad) {
      pad = pad || 0; const m = this.map;
      if (x < pad || y < pad || x > m.w - pad || y > m.h - pad) return true;
      for (const r of m.walls) if (x > r.x - pad && x < r.x + r.w + pad && y > r.y - pad && y < r.y + r.h + pad) return r;
      return false;
    }
    lowAt(x, y) { for (const r of this.map.low) if (inR(r, x, y)) return r; return null; }
    structAt(x, y, pad) {
      for (const s of this.structs) if (segDist(x, y, s.x1, s.y1, s.x2, s.y2) < I.Palisade.thick / 2 + (pad || 0)) return s;
      return null;
    }
    rampAt(x, y) { for (const r of this.map.ramps) if (inR(r, x, y)) return r; return null; }
    zoneAt(x, y) { let z = null; for (const r of this.map.zones) if (inR(r, x, y)) z = r; return z; }
    levelAt(x, y) { const z = this.zoneAt(x, y); return z ? z.lv : 0; }
    inPit(x, y) {
      const f = this.map.floors;
      if (f) { for (const r of f) if (inR(r, x, y)) return false; return true; }
      return false;
    }
    blockedForMove(x, y) { return this.wallAt(x, y) || this.lowAt(x, y) || this.structAt(x, y); }
    // ¿Se puede pasar de (ax,ay) a (bx,by)? Subir más de 2 studs solo por rampa; bajar siempre se puede
    climbBlocked(ax, ay, bx, by) {
      if (this.rampAt(ax, ay) || this.rampAt(bx, by)) return false;
      return this.levelAt(bx, by) > this.levelAt(ax, ay) + 2;
    }
    // línea de visión para golpes y bots: solo muros altos y empalizadas
    los(x1, y1, x2, y2) {
      const d = dist(x1, y1, x2, y2), n = Math.ceil(d / 0.8);
      for (let i = 1; i < n; i++) { const t = i / n, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; if (this.wallAt(x, y) || this.structAt(x, y)) return false; }
      return true;
    }
    pushOut(p) {
      const R = TA.PLAYER_R, m = this.map;
      p.x = clamp(p.x, R, m.w - R); p.y = clamp(p.y, R, m.h - R);
      for (const r of m.walls.concat(m.low)) {
        const cx = clamp(p.x, r.x, r.x + r.w), cy = clamp(p.y, r.y, r.y + r.h), d = dist(p.x, p.y, cx, cy);
        if (d < R) {
          if (d < 1e-4) {
            const l = p.x - r.x, ri = r.x + r.w - p.x, t = p.y - r.y, b = r.y + r.h - p.y, mn = Math.min(l, ri, t, b);
            if (mn === l) p.x = r.x - R; else if (mn === ri) p.x = r.x + r.w + R; else if (mn === t) p.y = r.y - R; else p.y = r.y + r.h + R;
          } else { p.x = cx + (p.x - cx) / d * R; p.y = cy + (p.y - cy) / d * R; }
        }
      }
      for (const s of this.structs) {
        const q = segClosest(p.x, p.y, s.x1, s.y1, s.x2, s.y2), d = dist(p.x, p.y, q.x, q.y), need = R + I.Palisade.thick / 2;
        if (d < need && d > 0) { p.x = q.x + (p.x - q.x) / d * need; p.y = q.y + (p.y - q.y) / d * need; }
      }
    }
    // mueve por ejes respetando desniveles
    moveBy(p, dx, dy) {
      const ox = p.x, oy = p.y;
      if (dx && !this.climbBlocked(p.x, p.y, p.x + dx, p.y)) p.x += dx;
      if (dy && !this.climbBlocked(p.x, p.y, p.x, p.y + dy)) p.y += dy;
      this.pushOut(p);
      // si el empuje de colisión nos ha subido a una plataforma, deshacer
      if (this.climbBlocked(ox, oy, p.x, p.y)) { p.x = ox; p.y = oy; }
      if (!this.rampAt(p.x, p.y)) p.lv = this.levelAt(p.x, p.y);
    }
    nearestFloor(x, y, maxR) {
      for (let r = 2; r <= maxR; r += 2) for (let a = 0; a < 16; a++) {
        const px = x + Math.cos(a / 16 * Math.PI * 2) * r, py = y + Math.sin(a / 16 * Math.PI * 2) * r;
        if (!this.inPit(px, py) && !this.blockedForMove(px, py)) return { x: px, y: py };
      }
      return null;
    }

    // ---------------- DAÑO (orden de absorción, 2.4) ----------------
    frontal(t, fx, fy) { return angDiff(Math.atan2(fy - t.y, fx - t.x), t.aim) < TA.FRONT_ANGLE * D2R; }

    damage(t, amount, src, kind, o) {
      o = o || {};
      if (!t.alive || amount <= 0) return 0;
      if (this.state !== 'COMBAT_PHASE' && this.state !== 'SUDDEN_DEATH') return 0;
      const def = t.loadout.defense && I[t.loadout.defense];
      const directional = src && (kind === 'melee' || kind === 'proj') && o.fromX != null;
      // (1) Escudo / Parada / Bloqueo frontal
      if (directional && this.frontal(t, o.fromX, o.fromY)) {
        if (t.shieldUp) {
          const sd = amount * (o.structMult || 1);
          t.shieldDur -= sd; this.ev({ k: 'block', x: t.x, y: t.y, v: Math.round(sd) });
          if (t.shieldDur <= 0) {
            t.shieldDur = 0; t.shieldUp = false; this.ev({ k: 'txt', x: t.x, y: t.y, s: '¡Escudo roto!' });
            if (o.breakStun) t.st.stun = Math.max(t.st.stun, o.breakStun);
          }
          return 0;
        }
        if (kind === 'melee' && t.parryUntil > this.time) {
          const w = I[t.loadout.melee];
          src.st.stun = Math.max(src.st.stun, w.parryStun); src.swing = null;
          this.ev({ k: 'parry', x: t.x, y: t.y });
          this.ev({ k: 'txt', x: t.x, y: t.y, s: '¡PARADA!', c: '#7ee8fa' });
          return 0;
        }
        if (kind === 'melee' && t.blocking && t.stam >= TA.STAMINA.block) {
          amount *= 1 - I[t.loadout.melee].block; t.stam -= TA.STAMINA.block; t.stamT = TA.STAMINA.regenDelay;
          this.ev({ k: 'block', x: t.x, y: t.y, v: Math.round(amount) });
        }
      }
      if (t.dummy) { this.ev({ k: 'dmg', x: t.x, y: t.y, v: Math.round(amount), c: !!o.crit, to: t.id, from: src && src.id }); return amount; }
      // (2) Sobre-escudo temporal
      let absorbed = 0;
      if (t.os > 0) { absorbed = Math.min(t.os, amount); t.os -= absorbed; amount -= absorbed; }
      // (3) Armadura y ventana de evasión del dash
      if (def && kind === 'proj' && def.projReduce) amount *= 1 - def.projReduce;
      if (def && kind === 'melee' && def.meleeReduce) amount *= 1 - def.meleeReduce;
      if (kind === 'proj' && t.evadeUntil > this.time) amount *= TA.STAMINA.dashEvadeMult;
      // (4) Vida
      t.hp -= amount; t.lastCombat = this.time;
      if (src && src !== t) { t.damagers[src.id] = this.time; src.lastCombat = this.time; src.dmgDone += amount; }
      this.ev({ k: 'dmg', x: t.x, y: t.y, v: Math.round(amount + absorbed), c: !!o.crit, to: t.id, from: src && src.id });
      if (t.hp <= 0) this.kill(t, src, o.weapon);
      return amount + absorbed;
    }
    heal(t, v) { if (!t.alive) return; t.hp = Math.min(t.maxHp, t.hp + v); }

    kill(t, src, weapon, how) {
      t.hp = 0; t.alive = false; t.deaths++; t.shieldUp = false; t.eat = null; t.swing = null;
      let killer = src && src !== t ? src : null;
      if (!killer) { // caída / tormenta: crédito al último enemigo que le dañó o empujó (5s)
        let best = null, bt = -1;
        for (const id in t.damagers) if (this.time - t.damagers[id] < 5 && t.damagers[id] > bt) { bt = t.damagers[id]; best = this.players[id]; }
        killer = best;
      }
      if (killer) killer.kills++;
      for (const id in t.damagers) { const a = this.players[id]; if (a && a !== killer && this.time - t.damagers[id] < 10) a.assists++; }
      this.ev({ k: 'kill', killer: killer ? killer.id : null, kn: killer ? killer.name : null, kt: killer ? killer.team : null, victim: t.id, vn: t.name, vt: t.team, w: weapon || how || '', x: t.x, y: t.y });
      this.lastKill = { x: t.x, y: t.y };
    }

    applyKnock(t, ax, ay, mag, src) {
      const def = t.loadout.defense && I[t.loadout.defense];
      if (def && def.knockImmune && mag < 20) return; // inmune a microretrocesos
      const d = Math.hypot(ax, ay) || 1; t.kvx += ax / d * mag; t.kvy += ay / d * mag;
      if (src && src !== t && src.team !== t.team) t.damagers[src.id] = this.time;
    }

    // ---------------- CUERPO A CUERPO: windup → activo → recovery ----------------
    startSwing(p, w) {
      p.swing = { w, t: 0, id: ++this.idc, hit: {}, hand: (p.hand = 1 - p.hand) };
      p.swingStart = this.time;
      this.ev({ k: 'swing', x: p.x, y: p.y, w: w.id });
    }
    updateSwing(p, dt) {
      const s = p.swing; if (!s) return;
      const w = s.w; s.t += dt;
      if (s.t >= w.wu && s.t <= w.wu + w.ac + 1e-6) this.meleeHits(p, w, s);
      if (s.t >= w.wu + w.ac + w.rc) p.swing = null;
    }
    critFor(p, t, w, d, a) {
      if (w.critType === 'back') return (Math.cos(p.aim) * Math.cos(t.aim) + Math.sin(p.aim) * Math.sin(t.aim)) > 0.65;
      if (w.critType === 'head') return angDiff(a, p.aim) < 8 * D2R && d > 2.5; // golpe centrado
      if (w.critType === 'tip') return d > w.range * 0.75;
      return false;
    }
    meleeHits(p, w, s, o) {
      o = o || {};
      const range = (o.range || w.range) + TA.PLAYER_R, arc = (o.arc || w.arc) * D2R / 2;
      const buff = p.st.buff > 0 ? 1 + I.WarHorn.dmgBuff : 1, mult = this.lvl(p, w.id) * buff;
      const cands = [];
      for (const id in this.players) {
        const t = this.players[id];
        if (!t.alive || t.team === p.team || t === p || s.hit[id]) continue;
        if (Math.abs((t.lv || 0) - (p.lv || 0)) > 4) continue; // no se alcanza a otra altura
        const d = dist(p.x, p.y, t.x, t.y);
        if (d > range) continue;
        const a = Math.atan2(t.y - p.y, t.x - p.x);
        if (d > TA.PLAYER_R * 1.5 && angDiff(a, p.aim) > arc) continue;
        if (!this.los(p.x, p.y, t.x, t.y)) continue;
        cands.push({ t, d, a });
      }
      cands.sort((a, b) => a.d - b.d);
      const maxT = w.maxTargets || 99;
      let landed = 0;
      for (const c of cands.slice(0, maxT)) {
        const t = c.t; s.hit[t.id] = 1;
        let dmg = w.dmg, crit = false, knock = w.knock;
        if (w.critType === 'third') {
          p.combo = this.time - p.comboT < w.comboReset ? p.combo + 1 : 1;
          if (p.combo >= 3) { dmg = w.crit; crit = true; knock = w.knock3; }
        } else if (w.crit && this.critFor(p, t, w, c.d, c.a)) { dmg = w.crit; crit = true; }
        if (o.mult) dmg *= o.mult;
        const done = this.damage(t, dmg * mult, p, 'melee', { fromX: p.x, fromY: p.y, crit, weapon: w.name, structMult: w.vsStructures, breakStun: w.breakStun });
        this.applyKnock(t, t.x - p.x, t.y - p.y, knock, p);
        landed++;
        if (done > 0) {
          if (w.lifesteal) this.heal(p, done * w.lifesteal);
          if (w.critType === 'third' && p.combo >= 3) { t.st.stun = Math.max(t.st.stun, w.stun); this.ev({ k: 'txt', x: t.x, y: t.y, s: 'Aturdido' }); p.combo = 0; }
          if (w.bleed) {
            const prev = p.axeHits[t.id];
            if (prev && this.time - prev < w.bleed.window) { t.st.bleed = { t: w.bleed.dur, dps: w.bleed.dps, src: p.id, next: 1 }; this.ev({ k: 'txt', x: t.x, y: t.y, s: 'Sangrado' }); }
            p.axeHits[t.id] = this.time;
          }
        }
      }
      if (landed && w.critType === 'third') p.comboT = this.time;
      // estructuras y trampas enemigas
      if (!s.hitStructs) s.hitStructs = {};
      for (const st of this.structs) {
        if (s.hitStructs[st.id]) continue;
        const q = segClosest(p.x, p.y, st.x1, st.y1, st.x2, st.y2), d = dist(p.x, p.y, q.x, q.y);
        if (d < range && angDiff(Math.atan2(q.y - p.y, q.x - p.x), p.aim) < arc + 0.3) { s.hitStructs[st.id] = 1; this.hitStruct(st, w.dmg * mult * (w.vsStructures || 1)); }
      }
      for (const tr of this.traps) {
        if (tr.team === p.team || s.hitStructs['t' + tr.id]) continue;
        const d = dist(p.x, p.y, tr.x, tr.y);
        if (d < range && angDiff(Math.atan2(tr.y - p.y, tr.x - p.x), p.aim) < arc + 0.3) { s.hitStructs['t' + tr.id] = 1; this.hitTrap(tr, w.dmg * mult); }
      }
    }
    hitStruct(s, v) { s.hp -= v; this.ev({ k: 'dmg', x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2, v: Math.round(v), s: 1 }); if (s.hp <= 0) { s.dead = true; this.ev({ k: 'txt', x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2, s: 'Empalizada destruida' }); } }
    hitTrap(tr, v) { tr.hp -= v; if (tr.hp <= 0) { tr.dead = true; this.ev({ k: 'txt', x: tr.x, y: tr.y, s: 'Trampa rota' }); } }

    // Habilidades secundarias (clic derecho)
    katanaDash(p, w) {
      const k = w.dash, a = p.aim, sx = p.x, sy = p.y;
      const buff = p.st.buff > 0 ? 1 + I.WarHorn.dmgBuff : 1, dmg = k.dmg * this.lvl(p, w.id) * buff;
      let ex = p.x, ey = p.y;
      for (let d = 0.5; d <= k.dist; d += 0.5) {
        const nx = sx + Math.cos(a) * d, ny = sy + Math.sin(a) * d;
        if (this.blockedForMove(nx, ny) || this.climbBlocked(ex, ey, nx, ny)) break;
        ex = nx; ey = ny;
      }
      for (const id in this.players) {
        const t = this.players[id];
        if (!t.alive || t.team === p.team || Math.abs((t.lv || 0) - (p.lv || 0)) > 4) continue;
        if (segDist(t.x, t.y, sx, sy, ex, ey) < TA.PLAYER_R + 1) this.damage(t, dmg, p, 'melee', { fromX: sx, fromY: sy, weapon: 'Corte Relámpago' });
      }
      p.x = ex; p.y = ey; this.pushOut(p);
      if (!this.rampAt(p.x, p.y)) p.lv = this.levelAt(p.x, p.y);
      this.ev({ k: 'slash', x1: sx, y1: sy, x2: ex, y2: ey });
      p.swingStart = this.time; p.swing = null;
    }

    // ---------------- PROYECTILES (integración balística 2.3) ----------------
    spawnProj(p, o) {
      const pr = Object.assign({ id: ++this.idc, owner: p.id, team: p.team, lv: p.lv || 0, x: p.x + Math.cos(o.ang) * 2, y: p.y + Math.sin(o.ang) * 2, sx: p.x, sy: p.y, travelled: 0, hit: {}, life: 0 }, o);
      pr.vx = Math.cos(o.ang) * o.speed; pr.vy = Math.sin(o.ang) * o.speed;
      if (pr.maxRange == null) pr.maxRange = TA.ballisticRange(o.speed, o.grav || 0, TA.SHOT_HEIGHT + Math.max(0, pr.lv));
      this.projectiles.push(pr);
      return pr;
    }

    fireRanged(p, w) {
      const buff = p.st.buff > 0 ? 1 + I.WarHorn.dmgBuff : 1, mult = this.lvl(p, w.id) * buff;
      const fire = p.loadout.utility === 'FireArrows' && (w.bow || w.id === 'Crossbow');
      const burn = fire ? I.FireArrows.burn : null;
      const ang = p.aim;
      const base = { w: w.name, head: w.head || 1, grav: w.grav || 0 };
      if (w.bow) {
        const f = clamp((p.drawT - w.drawMin) / (w.draw - w.drawMin), 0, 1);
        const shake = p.drawT > w.shakeAfter ? rnd(-w.shake, w.shake) * D2R : 0;
        this.spawnProj(p, Object.assign(base, { type: 'arrow', ang: ang + shake, speed: w.speedMin + (w.speed - w.speedMin) * f, dmg: (w.dmgMin + (w.dmg - w.dmgMin) * f) * mult, burn, color: fire ? '#ff7a1a' : '#e8d5b0' }));
        p.drawT = 0; p.cd.ranged = 0.2;
      } else if (w.id === 'Javelins') {
        this.spawnProj(p, Object.assign(base, { type: 'javelin', ang, speed: w.speed, dmg: w.dmg * mult, color: '#c8a46e' }));
        p.charges--; p.cd.ranged = 0.45;
      } else if (w.id === 'Chakram') {
        this.spawnProj(p, Object.assign(base, { type: 'chakram', ang, speed: w.speed, dmg: w.dmg * mult, maxRange: 9999, bounces: w.bounces, returnT: w.returnT, color: '#f2c14e' }));
        p.chakramOut = true; p.cd.ranged = 0.3;
      } else if (w.id === 'Blunderbuss') {
        for (let i = 0; i < w.pellets; i++) this.spawnProj(p, Object.assign({}, base, { type: 'pellet', ang: ang + rnd(-w.spread / 2, w.spread / 2) * D2R, speed: w.speed * rnd(0.92, 1.05), dmg: w.dmg * mult, knock: w.knock, color: '#ffd08a' }));
        this.applyKnock(p, -Math.cos(ang), -Math.sin(ang), w.selfKnock);
        p.loaded = false; p.reloadT = w.reload;
      } else if (w.id === 'Harpoon') {
        this.spawnProj(p, Object.assign(base, { type: 'harpoon', ang, speed: w.speed, dmg: w.dmg * mult, rope: 1, color: '#4fa3a5' }));
        p.loaded = false; p.reloadT = w.reload;
      } else { // Pistola, Ballesta, Mosquete
        let sp = 0;
        if (w.spread) sp = rnd(-w.spread / 2, w.spread / 2);
        if (w.spreadStill != null) { const air = p.dash || Math.hypot(p.kvx, p.kvy) > 6; sp = rnd(-1, 1) * (air ? w.spreadAir : w.spreadStill) / 2; }
        this.spawnProj(p, Object.assign(base, { type: w.id === 'Crossbow' ? 'bolt' : 'bullet', ang: ang + sp * D2R, speed: w.speed, dmg: w.dmg * mult, headDmg: w.headDmg ? w.headDmg * mult : 0, burn, falloffDist: w.falloffDist, falloff: w.falloff, smoke: w.smoke, color: fire ? '#ff7a1a' : '#fff3c4' }));
        p.loaded = false; p.reloadT = w.reload;
      }
      p.lastCombat = this.time;
      this.ev({ k: 'shot', x: p.x, y: p.y, w: w.id });
    }

    projHit(pr, t, closest) {
      const src = this.players[pr.owner];
      let dmg = pr.dmg, crit = false;
      if (pr.falloffDist && pr.travelled > pr.falloffDist) dmg *= 1 - pr.falloff;
      if (closest < TA.PLAYER_R * 0.45) { // impacto en la "cabeza" (centro exacto)
        if (pr.headDmg) dmg = pr.headDmg; else dmg *= pr.head || 1;
        crit = (pr.head || 1) > 1 || !!pr.headDmg;
      }
      const done = this.damage(t, dmg, src, 'proj', { fromX: pr.x - pr.vx * 0.05, fromY: pr.y - pr.vy * 0.05, crit, weapon: pr.w });
      if (pr.knock) this.applyKnock(t, pr.vx, pr.vy, pr.knock, src);
      if (done > 0) {
        if (pr.burn) t.st.burn = { t: pr.burn.dur, dps: pr.burn.dps, src: pr.owner, next: 1 };
        if (pr.type === 'bolas') { t.st.slow = Math.max(t.st.slow, I.Bolas.dur); this.ev({ k: 'txt', x: t.x, y: t.y, s: 'Ralentizado' }); }
      }
      if (pr.type === 'harpoon' && src && done >= 0) {
        const a = Math.atan2(t.y - src.y, t.x - src.x);
        t.pull = { x: src.x + Math.cos(a) * I.Harpoon.pullTo, y: src.y + Math.sin(a) * I.Harpoon.pullTo, t: 0.8, sp: 70 };
        if (src) t.damagers[src.id] = this.time;
      }
    }

    explode(pr) {
      const src = this.players[pr.owner], w = I.Fireball;
      this.ev({ k: 'boom', x: pr.x, y: pr.y, r: w.radius });
      for (const id in this.players) {
        const t = this.players[id];
        if (!t.alive || t.team === pr.team) continue;
        const d = dist(pr.x, pr.y, t.x, t.y);
        if (d > w.radius + TA.PLAYER_R) continue;
        const f = 1 - clamp(d / (w.radius + TA.PLAYER_R), 0, 1) * 0.5;
        const done = this.damage(t, pr.dmg * f, src, 'explosion', { weapon: w.name });
        if (done > 0) t.st.burn = { t: w.burn.dur, dps: w.burn.dps, src: pr.owner, next: 1 };
        this.applyKnock(t, t.x - pr.x, t.y - pr.y, w.knock, src);
      }
      for (const s of this.structs) if (segDist(pr.x, pr.y, s.x1, s.y1, s.x2, s.y2) < w.radius) { s.dead = true; this.ev({ k: 'txt', x: (s.x1 + s.x2) / 2, y: (s.y1 + s.y2) / 2, s: 'Empalizada destruida' }); }
      for (const tr of this.traps) if (tr.team !== pr.team && dist(pr.x, pr.y, tr.x, tr.y) < w.radius) this.hitTrap(tr, pr.dmg);
    }

    projEnd(pr) {
      pr.dead = true;
      if (pr.smoke) this.ev({ k: 'trail', x1: pr.sx, y1: pr.sy, x2: pr.x, y2: pr.y, d: pr.smoke });
    }

    // ¿Puede este proyectil alcanzar a t según alturas y techos?
    canHitByHeight(pr, t) {
      const tl = t.lv || 0;
      const z = this.zoneAt(t.x, t.y);
      if (z && z.covered && pr.lv >= tl + 6) return false;      // fosos / galerías / puente colgante: a salvo de tiradores altos
      if (tl > pr.lv + 16) return false;
      return true;
    }

    updateProjectiles(dt) {
      const R = TA.PLAYER_R;
      for (const pr of this.projectiles) {
        if (pr.dead) continue;
        pr.life += dt;
        if (pr.type === 'lob') {
          const f = clamp(pr.life / pr.flight, 0, 1);
          pr.x = pr.sx + (pr.tx - pr.sx) * f; pr.y = pr.sy + (pr.ty - pr.sy) * f; pr.h = Math.sin(f * Math.PI) * 4;
          if (f >= 1) { pr.dead = true; this.zones.push({ id: ++this.idc, kind: pr.zone, team: pr.team, owner: pr.owner, x: pr.x, y: pr.y, r: pr.r, t: pr.dur, v: pr.v }); this.ev({ k: 'zone', x: pr.x, y: pr.y, z: pr.zone }); }
          continue;
        }
        const owner = this.players[pr.owner];
        if (pr.type === 'chakram') {
          if (!pr.ret && pr.life > pr.returnT) { pr.ret = true; pr.hit = {}; }
          if (pr.ret) {
            if (!owner || !owner.alive) { pr.dead = true; if (owner) owner.chakramOut = false; continue; }
            const a = Math.atan2(owner.y - pr.y, owner.x - pr.x); pr.vx = Math.cos(a) * pr.speed; pr.vy = Math.sin(a) * pr.speed;
            if (dist(pr.x, pr.y, owner.x, owner.y) < 2) { pr.dead = true; owner.chakramOut = false; continue; }
          }
        }
        if (pr.type === 'harpoon' && (!owner || !owner.alive)) { pr.dead = true; continue; }
        const sp = Math.hypot(pr.vx, pr.vy), stepLen = sp * dt, n = Math.max(1, Math.ceil(stepLen / 0.6));
        for (let i = 0; i < n && !pr.dead; i++) {
          const ox = pr.x, oy = pr.y;
          pr.x += pr.vx * dt / n; pr.y += pr.vy * dt / n; pr.travelled += stepLen / n;
          // muros altos (el chakram rebota: V' = V - 2(V·N)N)
          const wall = this.wallAt(pr.x, pr.y);
          const low = !wall && pr.travelled > 4 && this.lowAt(pr.x, pr.y);
          const lowBlocks = low && pr.lv < this.levelAt(pr.x, pr.y) + 3;
          if (wall || lowBlocks) {
            if (pr.type === 'chakram' && pr.ret) { continue; }
            if (pr.type === 'chakram' && pr.bounces > 0) {
              pr.bounces--;
              const hx = !!(this.wallAt(pr.x, oy) || this.lowAt(pr.x, oy)), hy = !!(this.wallAt(ox, pr.y) || this.lowAt(ox, pr.y));
              pr.x = ox; pr.y = oy;
              if (hx || !hy) pr.vx = -pr.vx; if (hy || !hx) pr.vy = -pr.vy;
              pr.hit = {}; continue;
            }
            if (pr.type === 'chakram') { pr.ret = true; pr.x = ox; pr.y = oy; pr.hit = {}; continue; }
            if (pr.type === 'harpoon' && owner && owner.alive) {
              if (wall && wall.anchor) { // pilar de anclaje: te balancea hasta el suelo más cercano al otro lado
                const dx = Math.sign(pr.vx) || 1;
                const land = this.nearestFloor(wall.x + wall.w / 2 + dx * 8, wall.y + wall.h / 2, 30) || { x: ox, y: oy };
                owner.pull = { x: land.x, y: land.y, t: 1.6, sp: 75, air: true };
                this.ev({ k: 'txt', x: owner.x, y: owner.y, s: '¡Enganchado!' });
              } else owner.pull = { x: ox, y: oy, t: 0.9, sp: 70, air: true };
            }
            if (pr.type === 'fireball') { pr.x = ox; pr.y = oy; this.explode(pr); }
            this.projEnd(pr); break;
          }
          // empalizadas
          const s = this.structAt(pr.x, pr.y);
          if (s && !(pr.type === 'chakram' && pr.ret)) {
            if (pr.type === 'fireball') { this.explode(pr); this.projEnd(pr); break; }
            this.hitStruct(s, pr.dmg || 10);
            if (pr.type === 'chakram') { pr.ret = true; pr.hit = {}; } else { this.projEnd(pr); break; }
          }
          // trampas enemigas
          for (const tr of this.traps) if (tr.team !== pr.team && !pr.hit['t' + tr.id] && dist(pr.x, pr.y, tr.x, tr.y) < 1.2) { pr.hit['t' + tr.id] = 1; this.hitTrap(tr, pr.dmg || 5); }
          // jugadores
          for (const id in this.players) {
            const t = this.players[id];
            if (!t.alive || t.team === pr.team || pr.hit[id]) continue;
            const c = segDist(t.x, t.y, ox, oy, pr.x, pr.y);
            if (c < R + 0.3 && this.canHitByHeight(pr, t)) {
              pr.hit[id] = 1;
              if (pr.type === 'fireball') { this.explode(pr); this.projEnd(pr); break; }
              this.projHit(pr, t, c);
              if (pr.type !== 'chakram') { this.projEnd(pr); break; }
            }
          }
          if (!pr.dead && pr.travelled > pr.maxRange) {
            if (pr.type === 'fireball') this.explode(pr);
            this.projEnd(pr);
          }
        }
      }
      this.projectiles = this.projectiles.filter(p => !p.dead);
    }

    // ---------------- UTILIDADES ----------------
    useUtility(p, inp) {
      const u = p.loadout.utility && I[p.loadout.utility];
      if (!u || u.passive || p.util <= 0 || p.cd.util > 0 || p.eat) return;
      const m = this.lvl(p, u.id), a = p.aim;
      const ax = inp.ax != null ? inp.ax : p.x + Math.cos(a) * 20, ay = inp.ay != null ? inp.ay : p.y + Math.sin(a) * 20;
      const throwTo = maxR => { const d = Math.min(dist(p.x, p.y, ax, ay), maxR); return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d }; };
      const say = s => this.ev({ k: 'txt', x: p.x, y: p.y, s, to: p.id });
      switch (u.id) {
        case 'Apple': case 'GoldenApple':
          if (p.hp >= p.maxHp && u.id === 'Apple' && !p.st.bleed) return;
          p.eat = { t: u.use, id: u.id, total: u.use }; break;
        case 'BearTrap': {
          const x = p.x + Math.cos(a) * 3.5, y = p.y + Math.sin(a) * 3.5;
          if (this.blockedForMove(x, y) || this.inPit(x, y)) return say('No cabe ahí');
          this.traps.push({ id: ++this.idc, team: p.team, owner: p.id, x, y, arm: 0.5, dmg: u.dmg * m, hp: u.hp }); break;
        }
        case 'Bolas':
          this.spawnProj(p, { type: 'bolas', ang: a, speed: u.speed, dmg: 5, maxRange: u.maxRange, w: u.name, color: '#c49a6c' }); break;
        case 'WarHorn':
          for (const id in this.players) { const t = this.players[id]; if (t.alive && t.team === p.team && dist(p.x, p.y, t.x, t.y) <= u.radius) t.st.buff = u.dur; }
          this.ev({ k: 'horn', x: p.x, y: p.y, r: u.radius, team: p.team }); break;
        case 'Beehive': case 'HealFlask': {
          const to = throwTo(u.maxRange);
          const pr = this.spawnProj(p, { type: 'lob', ang: a, speed: 0, maxRange: 999, zone: u.id === 'Beehive' ? 'bees' : 'heal', r: u.radius, dur: u.dur, v: (u.dps || u.hps) * m, color: u.color });
          pr.sx = p.x; pr.sy = p.y; pr.tx = to.x; pr.ty = to.y; pr.flight = 0.25 + dist(p.x, p.y, to.x, to.y) / 50; break;
        }
        case 'Palisade': {
          const cx = p.x + Math.cos(a) * u.dist, cy = p.y + Math.sin(a) * u.dist, px = -Math.sin(a), py = Math.cos(a), h = u.len / 2;
          if (this.wallAt(cx, cy) || this.inPit(cx, cy)) return say('No cabe ahí');
          const x1 = cx - px * h, y1 = cy - py * h, x2 = cx + px * h, y2 = cy + py * h;
          for (const s of this.structs) {
            const dmin = Math.min(segDist(x1, y1, s.x1, s.y1, s.x2, s.y2), segDist(x2, y2, s.x1, s.y1, s.x2, s.y2), segDist(cx, cy, s.x1, s.y1, s.x2, s.y2), segDist(s.x1, s.y1, x1, y1, x2, y2), segDist(s.x2, s.y2, x1, y1, x2, y2));
            if (dmin < u.minGap) return say('Demasiado cerca de otra empalizada');
          }
          this.structs.push({ id: ++this.idc, team: p.team, x1, y1, x2, y2, hp: u.hp * m, max: u.hp * m });
          for (const id in this.players) { const q = this.players[id]; if (q.alive) this.pushOut(q); }
          break;
        }
        case 'Fireball':
          this.spawnProj(p, { type: 'fireball', ang: a, speed: u.speed, dmg: u.dmg * m, maxRange: u.maxRange, w: u.name, color: '#ff4b1f' }); break;
        default: return;
      }
      p.util--; p.cd.util = 0.6; p.lastCombat = this.time;
      this.ev({ k: 'util', x: p.x, y: p.y, w: u.id });
    }

    // ---------------- VELOCIDAD (fórmula maestra 1.2) ----------------
    speedOf(p, wantSprint, mw, rw, def) {
      const M = TA.SPEED_MODS, st = p.st;
      if (st.root > 0 || st.stun > 0 || (p.lunge && !p.lunge.go) || this.state === 'LOADING_ARENA') return 0;
      let sum = 0;
      if (p.active === 'melee' && mw && mw.speedMod) sum += mw.speedMod;           // daga +15% / hacha de batalla -8% (empuñadas)
      if (def && def.speedMod) sum += def.speedMod;                                // armaduras
      if (st.buff > 0) sum += M.horn;
      if (p.drawT > 0) sum += M.bowDraw;
      const reloading = p.active === 'ranged' && rw && rw.slowReload && !p.loaded;
      if (reloading) sum += M.reload;
      if (p.blocking) sum += M.swordBlock;
      if (p.shieldUp) sum += M.shield;
      if (st.slow > 0) sum += M.bolas;
      if (p.eat) sum += M.eat;
      const base = wantSprint ? TA.MOVE.sprint : TA.MOVE.walk;
      return clamp(base * (1 + sum), TA.MOVE.min, TA.MOVE.max);
    }

    // ---------------- ACTUALIZACIÓN DE JUGADOR ----------------
    updatePlayer(p, dt) {
      if (!p.alive) return;
      const inp = p.bot ? this.botThink(p, dt) : (p.dummy ? {} : p.input || {});
      const S = TA.STAMINA, st = p.st;
      const fighting = this.state === 'COMBAT_PHASE' || this.state === 'SUDDEN_DEATH';
      for (const k in p.cd) p.cd[k] = Math.max(0, p.cd[k] - dt);
      st.stun = Math.max(0, st.stun - dt); st.root = Math.max(0, st.root - dt); st.slow = Math.max(0, st.slow - dt); st.buff = Math.max(0, st.buff - dt);
      p.fatigue = Math.max(0, p.fatigue - dt);
      if (p.osT > 0) { p.osT -= dt; if (p.osT <= 0) p.os = 0; }
      // Estados por ticks de 1 segundo (sangrado 3 HP, quemadura 4 HP)
      for (const k of ['bleed', 'burn']) {
        const d = st[k]; if (!d) continue;
        d.t -= dt; d.next -= dt;
        if (d.next <= 0) { d.next += 1; this.damage(p, d.dps, this.players[d.src], 'dot', { weapon: k === 'bleed' ? 'Sangrado' : 'Quemadura' }); }
        if (d.t <= 0) st[k] = null;
        if (!p.alive) return;
      }
      if (p.dummy) { p.hp = p.maxHp; return; }

      // Apuntado y cambio de arma
      if (inp.ax != null && !p.dash) p.aim = Math.atan2(inp.ay - p.y, inp.ax - p.x);
      const want = inp.sw === 'r' ? 'ranged' : 'melee';
      if (want !== p.active && p.loadout[want] && !p.swing && !p.lunge) { p.active = want; p.drawT = 0; } // la recarga se pausa sola
      const stunned = st.stun > 0;
      const def = p.loadout.defense && I[p.loadout.defense];
      const mw = p.loadout.melee && I[p.loadout.melee], rw = p.loadout.ranged && I[p.loadout.ranged];

      // Escudo (F) y bloqueo / parada (clic derecho con espada)
      p.shieldUp = !!(def && def.shield && inp.f && p.shieldDur > 0 && !stunned && !p.eat && fighting && !p.swing);
      const rmbEdge = inp.rmb && !p.prevRmb; p.prevRmb = !!inp.rmb;
      const swordUp = p.active === 'melee' && mw && mw.block && !stunned && !p.shieldUp && !p.swing && fighting;
      if (swordUp && rmbEdge) p.parryUntil = this.time + mw.parry;
      p.blocking = !!(swordUp && inp.rmb && p.stam >= S.block);
      if (!p.blocking) p.parryUntil = 0;

      // Comer (detiene el sangrado)
      if (p.eat) {
        if (stunned) p.eat = null;
        else if ((p.eat.t -= dt) <= 0) {
          const u = I[p.eat.id], m = this.lvl(p, u.id);
          this.heal(p, u.heal * m); st.bleed = null;
          if (u.overshield) { p.os = u.overshield * m; p.osT = u.osDur; }
          this.ev({ k: 'heal', x: p.x, y: p.y, v: Math.round(u.heal * m) });
          p.eat = null;
        }
      }

      // Movimiento deseado
      let mx = inp.mx || 0, my = inp.my || 0; const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
      const moving = ml > 0.1;
      // Esprint (necesita 10 para empezar, gasta 12/s, fatiga 1.8s al vaciarse)
      const canSprint = inp.sh && moving && p.fatigue <= 0 && st.slow <= 0 && p.drawT <= 0 && !p.blocking && !p.shieldUp && !p.eat
        && !(p.active === 'ranged' && rw && rw.slowReload && !p.loaded);
      if (canSprint && (p.sprinting || p.stam >= S.sprintMin)) p.sprinting = true; else p.sprinting = false;
      const spd = this.speedOf(p, p.sprinting, mw, rw, def);
      if (p.sprinting && spd > 2) {
        p.stam -= S.sprint * dt; p.stamT = S.regenDelay;
        if (p.stam <= 0) { p.stam = 0; p.fatigue = S.fatigue; p.sprinting = false; this.ev({ k: 'txt', x: p.x, y: p.y, s: 'Fatiga', to: p.id }); }
      }
      // Regeneración de estamina (22/s; 28/s quieto)
      if (p.stamT > 0) p.stamT -= dt;
      else p.stam = Math.min(S.max, p.stam + (moving ? S.regen : S.regenStill) * dt);

      // Esquive (Q)
      const q = inp.q || 0;
      if (q !== p.lastQ) {
        p.lastQ = q;
        if (fighting && !stunned && st.root <= 0 && st.slow <= 0 && p.fatigue <= 0 && p.cd.dash <= 0 && p.stam >= S.dash && !p.dash && !p.lunge) {
          const a = moving ? Math.atan2(my, mx) : p.aim + Math.PI; // quieto: hacia atrás
          p.dash = { t: S.dashT, dx: Math.cos(a), dy: Math.sin(a), sp: S.dashSpeed };
          p.stam -= S.dash; p.stamT = S.regenDelay; p.cd.dash = S.dashCd; p.eat = null; p.evadeUntil = this.time + S.dashEvade;
          this.ev({ k: 'dash', x: p.x, y: p.y });
        }
      }

      // Velocidad final
      let vx = mx * spd, vy = my * spd, air = false;
      if (p.dash) {
        vx = p.dash.dx * p.dash.sp; vy = p.dash.dy * p.dash.sp; p.dash.t -= dt;
        if (p.dash.t <= 0) { const end = p.dash.onEnd; p.dash = null; if (end) end(); }
      }
      if (p.pull) {
        const a = Math.atan2(p.pull.y - p.y, p.pull.x - p.x), d = dist(p.x, p.y, p.pull.x, p.pull.y);
        const v = Math.min(p.pull.sp, d / dt);
        vx = Math.cos(a) * v; vy = Math.sin(a) * v; air = !!p.pull.air;
        p.pull.t -= dt; if (p.pull.t <= 0 || d < 0.8) p.pull = null;
      }
      vx += p.kvx; vy += p.kvy;
      const k = Math.exp(-7 * dt); p.kvx *= k; p.kvy *= k;
      if (air) { p.x += vx * dt; p.y += vy * dt; this.pushOut(p); if (!this.rampAt(p.x, p.y)) p.lv = this.levelAt(p.x, p.y); }
      else this.moveBy(p, vx * dt, vy * dt);

      // Barreras de preparación
      if (this.state === 'PREP_PHASE' || this.state === 'LOADING_ARENA') {
        const b = this.map.barrier;
        if (p.team === 'blue') p.x = Math.min(p.x, b.blue - TA.PLAYER_R); else p.x = Math.max(p.x, b.red + TA.PLAYER_R);
      }
      // KillPlane: caer al vacío
      if (this.inPit(p.x, p.y) && !p.pull) { this.ev({ k: 'txt', x: p.x, y: p.y, s: '¡Al vacío!' }); this.kill(p, null, null, 'Caída al vacío'); return; }

      // Trampas
      for (const tr of this.traps) {
        if (tr.dead || tr.arm > 0 || tr.team === p.team) continue;
        if (dist(p.x, p.y, tr.x, tr.y) < 2) {
          tr.dead = true; st.root = Math.max(st.root, I.BearTrap.root); p.dash = null; p.sprinting = false;
          this.damage(p, tr.dmg, this.players[tr.owner], 'trap', { weapon: 'Trampa para Osos' });
          this.ev({ k: 'txt', x: p.x, y: p.y, s: 'Atrapado' }); this.ev({ k: 'trap', x: p.x, y: p.y });
        }
      }
      if (!p.alive) return;

      // Regeneración de vida fuera de combate
      if (this.time - p.lastCombat > 5 && p.hp < p.maxHp) this.heal(p, 2 * (1 + (def && def.regenBonus || 0)) * dt);

      if (!fighting || stunned) { p.drawT = 0; if (stunned) p.swing = null; return; }

      // Utilidad (E)
      const e = inp.e || 0;
      if (e !== p.lastE) { p.lastE = e; this.useUtility(p, inp); }

      // Lanza: carga y estocada
      if (p.lunge) { this.updateLunge(p, dt, mw); return; }
      this.updateSwing(p, dt);
      if (p.shieldUp || p.eat) return;

      // Armas
      if (p.active === 'melee' && mw) {
        if (inp.lmb && !p.swing && !p.blocking) this.startSwing(p, mw);
        if (rmbEdge && p.cd.rmb <= 0 && !p.swing) {
          if (mw.dash) { this.katanaDash(p, mw); p.cd.rmb = mw.dash.cd; }
          else if (mw.lunge) { p.lunge = { t: mw.lunge.charge }; p.cd.rmb = mw.lunge.cd; }
        }
      } else if (p.active === 'ranged' && rw) {
        if (rw.charges) { if (p.charges < rw.charges) { p.chargeT += dt; if (p.chargeT >= rw.regen) { p.chargeT = 0; p.charges++; } } }
        if (!p.loaded && rw.reload) { p.reloadT -= dt; if (p.reloadT <= 0) p.loaded = true; }
        if (rw.bow) {
          if (inp.lmb && p.cd.ranged <= 0) p.drawT += dt;
          else if (!inp.lmb && p.drawT >= rw.drawMin) this.fireRanged(p, rw);
          else if (!inp.lmb) p.drawT = 0;
        } else if (inp.lmb && p.cd.ranged <= 0 && !p.swing) {
          if (rw.id === 'Javelins') {
            if (p.charges > 0) this.fireRanged(p, rw);
            else { this.startSwing(p, { id: rw.id, name: 'Estocada de jabalina', dmg: rw.poke.dmg, range: rw.poke.range, arc: 60, knock: 10, wu: 0.08, ac: 0.12, rc: 0.25 }); }
          } else if (rw.id === 'Chakram') { if (!p.chakramOut) this.fireRanged(p, rw); }
          else if (p.loaded) this.fireRanged(p, rw);
        }
      }
      // las jabalinas se regeneran también con el arma guardada
      if (p.active !== 'ranged' && rw && rw.charges && p.charges < rw.charges) { p.chargeT += dt; if (p.chargeT >= rw.regen) { p.chargeT = 0; p.charges++; } }
    }

    updateLunge(p, dt, mw) {
      const L = mw.lunge;
      if (!p.lunge.go) {
        p.lunge.t -= dt;
        if (p.lunge.t <= 0) {
          p.lunge.go = true;
          const sp = 60;
          p.dash = { t: L.dist / sp, dx: Math.cos(p.aim), dy: Math.sin(p.aim), sp, onEnd: () => {
            const s = { w: mw, t: 0, id: ++this.idc, hit: {} };
            this.meleeHits(p, mw, s, { range: L.reach, arc: 30 });
            p.swingStart = this.time; p.lunge = null;
          } };
        }
      } else if (!p.dash) p.lunge = null;
    }

    // ---------------- BOTS ----------------
    botThink(p, dt) {
      const inp = p.botInp || (p.botInp = { q: 0, e: 0, sw: 'm' });
      p.botT = (p.botT || 0) - dt;
      let target = null, td = 1e9;
      for (const id in this.players) {
        const t = this.players[id];
        if (!t.alive || t.team === p.team || t.dummy) continue;
        const d = dist(p.x, p.y, t.x, t.y); if (d < td) { td = d; target = t; }
      }
      inp.mx = 0; inp.my = 0; inp.lmb = false; inp.rmb = false; inp.f = false; inp.sh = false;
      if (!target) return inp;
      const mw = I[p.loadout.melee], rw = I[p.loadout.ranged];
      const visible = this.los(p.x, p.y, target.x, target.y);
      p.botErr = p.botErr == null ? 0 : clamp(p.botErr + rnd(-0.3, 0.3) * dt * 4, -0.1, 0.1);
      const tx = target.x + (target.input && target.input.mx || 0) * td / 25, ty = target.y + (target.input && target.input.my || 0) * td / 25;
      const ang = Math.atan2(ty - p.y, tx - p.x) + p.botErr;
      inp.ax = p.x + Math.cos(ang) * td; inp.ay = p.y + Math.sin(ang) * td;
      const sameLevel = Math.abs((target.lv || 0) - (p.lv || 0)) <= 4;
      const close = td < (mw ? mw.range + 3 : 8) && sameLevel;
      const ready = rw && (rw.bow || (rw.charges ? p.charges > 0 : rw.id === 'Chakram' ? !p.chakramOut : p.loaded || p.reloadT < 0.6));
      const useRanged = rw && !close && visible && ready;
      inp.sw = useRanged || (!close && rw && rw.slowReload && !p.loaded) ? 'r' : 'm';
      if (this.state === 'PREP_PHASE') return inp;
      // movimiento con esquiva de obstáculos, desniveles y vacío
      let a = Math.atan2(target.y - p.y, target.x - p.x);
      if (!p.strafe || p.botT <= 0) { p.strafe = Math.random() < 0.5 ? 1 : -1; p.botT = rnd(0.8, 2); }
      const desired = useRanged ? 24 : 0;
      let mvA = td > desired + 4 ? a + p.strafe * 0.3 : td < desired - 6 ? a + Math.PI + p.strafe * 0.5 : a + p.strafe * Math.PI / 2;
      if (p.unstuckT > 0) { p.unstuckT -= dt; mvA = p.unstuckA; }
      const ok = (ang2) => {
        for (const d of [2.5, 5]) {
          const nx = p.x + Math.cos(ang2) * d, ny = p.y + Math.sin(ang2) * d;
          if (this.inPit(nx, ny) || this.blockedForMove(nx, ny) || this.climbBlocked(p.x, p.y, nx, ny)) return false;
        }
        return true;
      };
      for (let i = 0; i < 10 && !ok(mvA); i++) mvA += (i % 2 ? -1 : 1) * (i + 1) * 0.45;
      inp.mx = Math.cos(mvA); inp.my = Math.sin(mvA);
      // cerca del borde del vacío: alejarse del abismo
      if (this.map.floors) {
        let rx = 0, ry = 0;
        for (let k = 0; k < 8; k++) { const aa = k * Math.PI / 4; for (const d of [2.5, 4.5]) if (this.inPit(p.x + Math.cos(aa) * d, p.y + Math.sin(aa) * d)) { rx -= Math.cos(aa) * (d < 3 ? 2 : 1); ry -= Math.sin(aa) * (d < 3 ? 2 : 1); } }
        if (rx || ry) { const l = Math.hypot(rx, ry); inp.mx = inp.mx * 0.4 + rx / l * 0.9; inp.my = inp.my * 0.4 + ry / l * 0.9; inp.sh = false; }
      }
      // mapas con vacío: cruzar por un puente
      const B = this.bridges || (this.bridges = (this.map.floors || []).filter(f => /Puente/.test(f.name || '')).map(f => ({ y: f.y + f.h / 2, half: f.h / 2, x1: f.x, x2: f.x + f.w })));
      if (B.length && !p.unstuckT) {
        const onBr = B.find(b => p.x > b.x1 - 0.5 && p.x < b.x2 + 0.5 && Math.abs(p.y - b.y) < b.half);
        const crossing = (p.x < B[0].x1 + 2 && target.x > B[0].x1 + 2) || (p.x > B[0].x2 - 2 && target.x < B[0].x2 - 2);
        if (onBr && (crossing || !visible || td > desired)) {
          const dirx = target.x > p.x ? 1 : -1;
          inp.mx = dirx; inp.my = clamp((onBr.y - p.y) * 0.6, -0.9, 0.9); inp.sh = false;
        } else if (!onBr && crossing) {
          let best = B[0]; for (const b of B) if (Math.abs(b.y - p.y) + Math.abs(b.y - target.y) < Math.abs(best.y - p.y) + Math.abs(best.y - target.y)) best = b;
          const ex = p.x < best.x1 ? best.x1 - 9 : best.x2 + 9;
          const near = Math.abs(p.x - ex) < 3 && Math.abs(p.y - best.y) < best.half - 0.5;
          const aa = near ? (p.x < best.x1 ? 0 : Math.PI) : Math.atan2(best.y - p.y, ex - p.x);
          inp.mx = Math.cos(aa); inp.my = Math.sin(aa);
        }
      }
      // atascado: probar otra dirección
      if (p.lastPos) {
        const moved = dist(p.x, p.y, p.lastPos.x, p.lastPos.y);
        p.stuckT = moved < 0.15 ? (p.stuckT || 0) + dt : 0;
        if (p.stuckT > 0.8) { p.unstuckT = 1.2; p.unstuckA = rnd(0, Math.PI * 2); p.stuckT = 0; }
      }
      p.lastPos = { x: p.x, y: p.y };
      inp.sh = td > 30 && p.stam > 40;
      // ataque
      if (useRanged) inp.lmb = rw.bow ? p.drawT < rw.draw * (0.85 + Math.random() * 0.3) : true;
      else if (close && visible) inp.lmb = true;
      if (mw && (mw.dash || mw.lunge) && td < 12 && visible && sameLevel && Math.random() < 0.03) inp.rmb = true;
      if (mw && mw.block && target.swing && target.swing.t < 0.1 && td < 9) { inp.rmb = true; inp.lmb = false; }
      const def = I[p.loadout.defense];
      if (def && def.shield && td > 15 && target.active === 'ranged' && Math.random() < 0.6) { inp.f = true; inp.lmb = false; }
      if (td < 10 && Math.random() < 0.01 && ok(Math.atan2(inp.my, inp.mx))) inp.q++;
      const u = I[p.loadout.utility];
      if (u && p.util > 0) {
        if (u.heal && (p.hp < p.maxHp * 0.45 || p.st.bleed) && td > 12) inp.e++;
        else if (!u.heal && !u.passive && td < 25 && visible && Math.random() < 0.01) inp.e++;
      }
      return inp;
    }

    // ---------------- ZONAS / TORMENTA ----------------
    updateZones(dt) {
      for (const z of this.zones) {
        z.t -= dt;
        for (const id in this.players) {
          const t = this.players[id];
          if (!t.alive || dist(t.x, t.y, z.x, z.y) > z.r + TA.PLAYER_R) continue;
          if (z.kind === 'heal' && t.team === z.team) { this.heal(t, z.v * dt); t.st.burn = null; } // apaga la quemadura
          if (z.kind === 'bees' && t.team !== z.team) {
            t.accBees = (t.accBees || 0) + z.v * dt;
            if (t.accBees >= 1) { const v = Math.floor(t.accBees); t.accBees -= v; this.damage(t, v, this.players[z.owner], 'dot', { weapon: 'Colmena' }); }
          }
        }
      }
      this.zones = this.zones.filter(z => z.t > 0);
      for (const tr of this.traps) tr.arm = Math.max(0, tr.arm - dt);
      this.traps = this.traps.filter(t => !t.dead);
      this.structs = this.structs.filter(s => !s.dead);
      if (this.storm) {
        const S = TA.STORM;
        this.storm.r = Math.max(S.r1, this.storm.r - (S.r0 - S.r1) / S.time * dt);
        for (const id in this.players) {
          const t = this.players[id];
          if (!t.alive || t.dummy) continue;
          if (dist(t.x, t.y, this.storm.x, this.storm.y) > this.storm.r) {
            t.accStorm = (t.accStorm || 0) + S.dps * dt;
            if (t.accStorm >= 1) { const v = Math.floor(t.accStorm); t.accStorm -= v; this.damage(t, v, null, 'storm', { weapon: 'Tormenta' }); }
          }
        }
      }
    }

    // ---------------- MÁQUINA DE ESTADOS ----------------
    alive(team) { let n = 0; for (const id in this.players) { const p = this.players[id]; if (p.team === team && p.alive && !p.left && !p.dummy) n++; } return n; }

    startRound() {
      this.round++;
      this.projectiles = []; this.traps = []; this.structs = []; this.zones = []; this.storm = null; this.roundWinner = null;
      for (const id in this.players) { const p = this.players[id]; if (p.left) continue; const a = p.active; this.resetKit(p); p.active = a; }
      this.placeTeams();
      this.state = 'PREP_PHASE'; this.timer = TA.TIMES.prep;
      this.ev({ k: 'state', s: 'PREP_PHASE', round: this.round });
    }
    endRound(winner) {
      this.roundWinner = winner;
      if (winner) this.score[winner]++;
      this.state = 'ROUND_END'; this.timer = TA.TIMES.roundEnd; this.slowmo = TA.TIMES.slowmo;
      this.ev({ k: 'round', w: winner, score: { ...this.score } });
    }
    hpSum(team) { let s = 0; for (const id in this.players) { const p = this.players[id]; if (p.team === team && p.alive) s += p.hp; } return s; }

    step(dt) {
      dt = Math.min(dt, 0.05);
      if (this.slowmo > 0) { this.slowmo -= dt; dt *= 0.3; }
      this.time += dt; this.timer -= dt;
      switch (this.state) {
        case 'LOADING_ARENA': if (this.timer <= 0) this.startRound(); break;
        case 'PREP_PHASE': if (this.timer <= 0) { this.state = 'COMBAT_PHASE'; this.timer = this.roundTime; this.ev({ k: 'state', s: 'COMBAT_PHASE' }); } break;
        case 'COMBAT_PHASE':
          if (this.timer <= 0 && !this.training) {
            if (this.suddenDeath) {
              this.state = 'SUDDEN_DEATH'; this.timer = TA.STORM.time + 25;
              this.storm = { x: this.map.w / 2, y: this.map.h / 2, r: TA.STORM.r0 };
              this.ev({ k: 'state', s: 'SUDDEN_DEATH' });
            } else { const hb = this.hpSum('blue'), hr = this.hpSum('red'); this.endRound(hb === hr ? null : hb > hr ? 'blue' : 'red'); }
          }
          break;
        case 'SUDDEN_DEATH':
          if (this.timer <= 0) { const hb = this.hpSum('blue'), hr = this.hpSum('red'); this.endRound(hb === hr ? null : hb > hr ? 'blue' : 'red'); }
          break;
        case 'ROUND_END':
          if (this.timer <= 0) {
            if (this.score.blue >= this.roundsToWin || this.score.red >= this.roundsToWin) {
              this.matchWinner = this.score.blue > this.score.red ? 'blue' : 'red';
              this.state = 'MATCH_END'; this.timer = TA.TIMES.matchEnd;
              this.ev({ k: 'match', w: this.matchWinner, score: { ...this.score } });
            } else this.startRound();
          }
          break;
        case 'MATCH_END': if (this.timer <= 0) this.finished = true; break;
      }
      for (const id in this.players) this.updatePlayer(this.players[id], dt);
      this.updateProjectiles(dt);
      this.updateZones(dt);
      if ((this.state === 'COMBAT_PHASE' || this.state === 'SUDDEN_DEATH') && !this.training) {
        const b = this.alive('blue'), r = this.alive('red');
        if (b === 0 || r === 0) this.endRound(b === 0 && r === 0 ? null : b === 0 ? 'red' : 'blue');
      }
    }

    resultFor(id) {
      const p = this.players[id]; if (!p) return null;
      return { won: this.matchWinner === p.team, roundsWon: this.score[p.team] || 0, kills: p.kills, assists: p.assists };
    }

    // ---------------- SNAPSHOT (lo que se envía a los clientes) ----------------
    snapshot() {
      const r1 = v => Math.round(v * 10) / 10;
      const ps = [];
      for (const id in this.players) {
        const p = this.players[id]; if (p.left) continue;
        const rw = p.loadout.ranged && I[p.loadout.ranged];
        const sw = p.swing;
        ps.push({
          id: p.id, n: p.name, tm: p.team, b: p.bot ? 1 : 0, dm: p.dummy ? 1 : 0, x: r1(p.x), y: r1(p.y), a: Math.round(p.aim * 100) / 100, lv: p.lv || 0,
          hp: Math.ceil(p.hp), mh: p.maxHp, os: Math.ceil(p.os), sta: Math.round(p.stam), fat: p.fatigue > 0 ? 1 : 0, spr: p.sprinting ? 1 : 0, al: p.alive ? 1 : 0, ac: p.active === 'ranged' ? 'r' : 'm',
          lo: p.loadout, lv2: TA.SLOTS.reduce((o, k) => { const iid = p.loadout[k]; if (iid && p.levels[iid] > 1) o[iid] = p.levels[iid]; return o; }, {}),
          sh: p.shieldUp ? 1 : 0, sd: Math.round(p.shieldDur), bk: p.blocking ? (p.parryUntil > this.time ? 2 : 1) : 0,
          ea: p.eat ? r1(1 - p.eat.t / p.eat.total) : 0, dr: rw && rw.bow && p.drawT > 0 ? r1(clamp((p.drawT - rw.drawMin) / (rw.draw - rw.drawMin), 0, 1)) + (p.drawT > rw.shakeAfter ? 0.01 : 0) : 0,
          st: (p.st.stun > 0 ? 1 : 0) | (p.st.root > 0 ? 2 : 0) | (p.st.slow > 0 ? 4 : 0) | (p.st.buff > 0 ? 8 : 0) | (p.st.bleed ? 16 : 0) | (p.st.burn ? 32 : 0) | (p.dash ? 64 : 0) | (p.lunge && !p.lunge.go ? 128 : 0),
          sw: sw ? r1(sw.t) : -1, wu: sw ? sw.w.wu : 0, wa: sw ? sw.w.ac : 0, sa: sw ? sw.w.arc : 0, sr: sw ? sw.w.range : 0, hd: sw ? sw.hand : 0,
          cd: { d: r1(p.cd.dash), x: r1(p.cd.rmb) },
          ld: p.loaded ? 1 : 0, rt: r1(Math.max(0, p.reloadT)), ch: p.charges, co: p.chakramOut ? 1 : 0, ut: p.util,
          k: p.kills, as: p.assists, de: p.deaths,
        });
      }
      return {
        tm: r1(this.time), s: this.state, t: r1(Math.max(0, this.timer)), rd: this.round, sc: this.score, rw: this.roundWinner, mw: this.matchWinner,
        map: this.mapId, rtw: this.roundsToWin, mode: this.mode, tr: this.training ? 1 : 0, slow: this.slowmo > 0 ? 1 : 0,
        p: ps,
        pr: this.projectiles.map(p => ({ i: p.id, ty: p.type, x: r1(p.x), y: r1(p.y), a: Math.round(Math.atan2(p.vy, p.vx) * 100) / 100, tm: p.team, c: p.color, h: p.h ? r1(p.h) : 0, l: p.lv || 0, o: p.rope ? p.owner : 0 })),
        trp: this.traps.map(t => ({ i: t.id, x: r1(t.x), y: r1(t.y), tm: t.team, ar: t.arm > 0 ? 1 : 0 })),
        stc: this.structs.map(s => ({ i: s.id, x1: r1(s.x1), y1: r1(s.y1), x2: r1(s.x2), y2: r1(s.y2), hp: Math.round(s.hp), mx: Math.round(s.max), tm: s.team })),
        zn: this.zones.map(z => ({ i: z.id, k: z.kind, x: r1(z.x), y: r1(z.y), r: z.r, t: r1(z.t), tm: z.team })),
        sto: this.storm ? { x: this.storm.x, y: this.storm.y, r: r1(this.storm.r) } : null,
        ev: this.events.filter(e => this.time - e.t < 1.5),
        lk: this.lastKill || null,
      };
    }
  }

  function segClosest(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy;
    let t = l ? ((px - x1) * dx + (py - y1) * dy) / l : 0; t = clamp(t, 0, 1);
    return { x: x1 + dx * t, y: y1 + dy * t };
  }
  function segDist(px, py, x1, y1, x2, y2) { const q = segClosest(px, py, x1, y1, x2, y2); return dist(px, py, q.x, q.y); }

  TA.Match = Match;
  TA.BOT_NAMES = BOT_NAMES;
  TA.geo = { segClosest, segDist, dist, clamp, angDiff };
})();
