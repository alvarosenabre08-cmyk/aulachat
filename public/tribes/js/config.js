// ============================================================
// TRIBES ARENA — Configuración (catálogo de 30 objetos, cajas, niveles, mapas)
// ============================================================
window.TA = window.TA || {};

TA.BUDGET = 12;          // presupuesto máximo de puntos
TA.BASE_HP = 100;
TA.PX = 10;              // píxeles por stud
TA.PLAYER_R = 1.6;       // radio del jugador en studs

// ---------- MOVIMIENTO (PDF 2, sección 1.2) ----------
TA.MOVE = { walk: 16.0, sprint: 23.5, min: 4.0, max: 32.0 };
TA.SPEED_MODS = { bowDraw: -0.25, reload: -0.30, swordBlock: -0.15, shield: -0.22, bolas: -0.60, horn: 0.20, eat: -0.50 };

TA.SLOTS = ['melee', 'ranged', 'defense', 'utility'];
TA.SLOT_NAMES = { melee: 'Cuerpo a cuerpo', ranged: 'Distancia', defense: 'Defensa', utility: 'Utilidad' };

// Alcance máximo de un proyectil por su gravedad: tiempo que tarda en caer desde la altura de disparo
TA.SHOT_HEIGHT = 4;
TA.ballisticRange = (v, g, h) => g > 0 ? v * Math.sqrt(2 * (h || TA.SHOT_HEIGHT) / g) : 999;

// ---------- RANURA 1: CUERPO A CUERPO (tabla 2.2) ----------
// wu/ac/rc = windup / activo / recovery (s); knock en studs/s; crit = daño crítico; critType: back | head | tip | third | struct
TA.ITEMS = {
  DiamondDagger: { slot: 'melee', name: 'Daga de Diamante', pts: 2, dmg: 22, crit: 38.5, critType: 'back', wu: 0.08, ac: 0.14, rc: 0.13, range: 5.5, arc: 70, knock: 14, speedMod: 0.15, color: '#7ee8fa',
    desc: '+15% velocidad empuñada. Puñalada por la espalda: ×1.75 (38.5).' },
  IronSword: { slot: 'melee', name: 'Espada de Hierro', pts: 3, dmg: 32, crit: 40, critType: 'head', wu: 0.15, ac: 0.20, rc: 0.20, range: 7.5, arc: 100, knock: 22, block: 0.5, parry: 0.25, parryStun: 0.45, color: '#c9ced6',
    desc: 'Clic derecho: los primeros 0.25s son parada perfecta (anula y aturde 0.45s); mantener bloquea el 50%.' },
  TwinAxes: { slot: 'melee', name: 'Hachas Gemelas', pts: 4, dmg: 26, wu: 0.12, ac: 0.16, rc: 0.17, range: 6.5, arc: 100, knock: 18, bleed: { dps: 3, dur: 3, window: 1.1 }, color: '#d9a066',
    desc: 'Alterna manos. Si dos golpes conectan en menos de 1.1s: sangrado (3 HP/s durante 3s).' },
  TribalSpear: { slot: 'melee', name: 'Lanza Tribal', pts: 4, dmg: 36, crit: 48, critType: 'tip', wu: 0.18, ac: 0.22, rc: 0.25, range: 10.5, arc: 30, knock: 28, lunge: { charge: 0.4, dist: 7.5, reach: 12, cd: 4.5 }, color: '#b5793a',
    desc: 'Golpe con la punta: 48. Clic derecho: carga 0.4s y te lanza 7.5 studs con alcance 12 (CD 4.5s).' },
  IronGauntlets: { slot: 'melee', name: 'Guanteletes de Hierro', pts: 4, dmg: 28, crit: 34, critType: 'third', wu: 0.07, ac: 0.12, rc: 0.11, range: 5.0, arc: 80, knock: 15, knock3: 42, comboReset: 2.0, stun: 0.4, color: '#8d939c',
    desc: 'El 3er golpe seguido (antes de 2s) hace 34, aturde 0.4s y empuja fuerte.' },
  BattleAxe: { slot: 'melee', name: 'Hacha de Batalla', pts: 5, dmg: 52, crit: 104, critType: 'struct', wu: 0.32, ac: 0.28, rc: 0.35, range: 8.0, arc: 120, knock: 38, vsStructures: 2.0, breakStun: 0.6, speedMod: -0.08, color: '#a05a2c',
    desc: '×2 a escudos y empalizadas; si rompe un escudo aturde 0.6s. -8% velocidad empuñada.' },
  Katana: { slot: 'melee', name: 'Katana', pts: 6, dmg: 40, crit: 50, critType: 'head', wu: 0.13, ac: 0.18, rc: 0.17, range: 8.5, arc: 100, knock: 24, dash: { dist: 14, dmg: 30, cd: 5.5 }, color: '#e05d78',
    desc: 'Clic derecho: corte relámpago de 14 studs que atraviesa enemigos (30 HP, CD 5.5s).' },
  Scythe: { slot: 'melee', name: 'Guadaña', pts: 6, dmg: 48, crit: 58, critType: 'head', wu: 0.26, ac: 0.24, rc: 0.30, range: 9.5, arc: 180, knock: 30, maxTargets: 3, lifesteal: 0.15, color: '#9b6bd6',
    desc: 'Barrido de 180° (hasta 3 enemigos). Cura el 15% del daño por objetivo.' },

  // ---------- RANURA 2: DISTANCIA (tabla 2.3) ----------
  // speed en studs/s, grav en studs/s², head = multiplicador a la cabeza
  Javelins: { slot: 'ranged', name: 'Jabalinas (×3)', pts: 2, dmg: 34, head: 1.5, speed: 135, grav: 65, charges: 3, regen: 6, poke: { dmg: 18, range: 6.5 }, color: '#c8a46e',
    desc: '3 cargas (1 cada 6s). Sin cargas: estocada de 18 HP (alcance 6.5).' },
  ShortBow: { slot: 'ranged', name: 'Arco Corto', pts: 3, dmgMin: 18, dmg: 44, head: 1.8, speedMin: 75, speed: 220, grav: 45, drawMin: 0.2, draw: 1.2, shakeAfter: 3.5, shake: 1.5, bow: true, color: '#9c7a4b',
    desc: 'Tensa de 0.2 a 1.2s (75→220 st/s). Cabeza ×1.8 (79). Tras 3.5s tensando, tiembla el pulso.' },
  Chakram: { slot: 'ranged', name: 'Chakram', pts: 3, dmg: 30, head: 1.3, speed: 150, grav: 0, bounces: 2, returnT: 1.5, color: '#f2c14e',
    desc: 'Sin caída. Rebota 2 veces en paredes y vuelve a los 1.5s golpeando ida y vuelta.' },
  SparkPistol: { slot: 'ranged', name: 'Pistola de Chispa', pts: 3, dmg: 45, head: 1.5, speed: 340, grav: 12, reload: 2.4, spread: 2.8, falloffDist: 55, falloff: 0.4, color: '#ffb347',
    desc: 'Dispersión 2.8°. Pierde un 40% de daño a más de 55 studs.' },
  Crossbow: { slot: 'ranged', name: 'Ballesta', pts: 4, dmg: 55, head: 1.65, speed: 280, grav: 22, reload: 2.0, pauseReload: true, slowReload: true, color: '#7d6040',
    desc: 'Empieza la ronda cargada. Si cambias de arma recargando, la recarga se pausa.' },
  Blunderbuss: { slot: 'ranged', name: 'Trabuco', pts: 4, dmg: 12, pellets: 6, head: 1.25, speed: 190, grav: 35, reload: 2.6, spread: 11, knock: 6.5, selfKnock: 24, color: '#6b5b4b',
    desc: '6 perdigones en cono de 11°. Cada impacto empuja 6.5 (hasta 39) y te echa atrás 24.' },
  Musket: { slot: 'ranged', name: 'Mosquete', pts: 5, dmg: 68, head: 1.55, headDmg: 105, speed: 460, grav: 6, reload: 3.2, spreadStill: 0.1, spreadAir: 3.5, slowReload: true, smoke: 1.5, color: '#5b4636',
    desc: 'Precisión total (0.1°); 3.5° si disparas esquivando. Cabeza: 105.' },
  Harpoon: { slot: 'ranged', name: 'Arpón', pts: 5, dmg: 35, head: 1.0, speed: 210, grav: 28, reload: 7, pullTo: 5, hook: true, color: '#4fa3a5',
    desc: 'Con cuerda. Arrastra al enemigo hasta 5 studs de ti; en pared o pilar te impulsa hacia allí.' },

  // ---------- RANURA 3: DEFENSA ----------
  LeatherArmor: { slot: 'defense', name: 'Armadura de Cuero', pts: 2, hp: 20, regenBonus: 0.2, color: '#a0703f',
    desc: '+20 HP. Sin penalización. +20% regeneración fuera de combate.' },
  IronShield: { slot: 'defense', name: 'Escudo de Hierro', pts: 3, durability: 120, shield: true, color: '#9aa4ae',
    desc: 'Mantén F: bloquea el 100% frontal (120 de durabilidad). -22% velocidad alzado.' },
  IronArmor: { slot: 'defense', name: 'Armadura de Hierro', pts: 4, hp: 45, speedMod: -0.06, projReduce: 0.15, color: '#7f8a94',
    desc: '+45 HP. -6% velocidad. -15% daño de proyectiles.' },
  DiamondArmor: { slot: 'defense', name: 'Armadura de Diamante', pts: 6, hp: 75, speedMod: -0.12, meleeReduce: 0.25, knockImmune: true, color: '#5fd3e8',
    desc: '+75 HP. -12% velocidad. Inmune a empujes leves y -25% daño cuerpo a cuerpo.' },

  // ---------- RANURA 4: UTILIDAD ----------
  Apple: { slot: 'utility', name: 'Manzana', pts: 1, charges: 2, use: 1.2, heal: 25, color: '#e8423f',
    desc: '2 cargas. Comer 1.2s: +25 HP.' },
  FireArrows: { slot: 'utility', name: 'Flechas de Fuego', pts: 1, passive: true, burn: { dps: 4, dur: 3 }, color: '#ff7a1a',
    desc: 'Pasiva. Arco o Ballesta queman (4/s durante 3s).' },
  BearTrap: { slot: 'utility', name: 'Trampa para Osos', pts: 2, charges: 2, root: 1.8, dmg: 20, hp: 40, color: '#7b7b7b',
    desc: '2 cargas. Casi invisible. Inmoviliza 1.8s y 20 daño. Tiene 40 HP: se puede romper.' },
  Bolas: { slot: 'utility', name: 'Boleadoras', pts: 2, charges: 2, slow: 0.6, dur: 2.5, speed: 75, maxRange: 50, color: '#c49a6c',
    desc: '2 cargas. Ralentiza 60% y anula esprint y esquive 2.5s.' },
  WarHorn: { slot: 'utility', name: 'Cuerno de Guerra', pts: 2, charges: 1, radius: 20, speedBuff: 0.2, dmgBuff: 0.1, dur: 6, color: '#e6c36a',
    desc: '1 carga. Aliados a 20 studs: +20% velocidad y +10% daño 6s.' },
  Beehive: { slot: 'utility', name: 'Colmena', pts: 2, charges: 1, radius: 12, dps: 8, dur: 5, maxRange: 40, color: '#f5c518',
    desc: '1 carga. Granada de enjambre: 8 daño/s durante 5s (radio 12).' },
  Palisade: { slot: 'utility', name: 'Empalizada', pts: 3, charges: 2, hp: 150, len: 10, thick: 1.5, dist: 4.5, minGap: 4, color: '#8b5a2b',
    desc: '2 cargas. Barrera de 10 studs y 150 HP, a 4.5 delante. No a menos de 4 de otra.' },
  HealFlask: { slot: 'utility', name: 'Frasco Curativo', pts: 3, charges: 1, radius: 8, hps: 12, dur: 4, maxRange: 35, color: '#5fe07a',
    desc: '1 carga. Zona que cura 12 HP/s durante 4s a aliados.' },
  Fireball: { slot: 'utility', name: 'Bola de Fuego', pts: 3, charges: 2, dmg: 38, radius: 8, speed: 60, maxRange: 60, knock: 22, burn: { dps: 4, dur: 3 }, color: '#ff4b1f',
    desc: '2 cargas. Explosión de 38, empuje, quemadura y destruye empalizadas.' },
  GoldenApple: { slot: 'utility', name: 'Manzana Dorada', pts: 4, charges: 1, use: 1.5, heal: 50, overshield: 25, osDur: 8, color: '#ffd84a',
    desc: '1 carga. Comer 1.5s: +50 HP y +25 escudo temporal (8s).' },
};
for (const id in TA.ITEMS) TA.ITEMS[id].id = id;

TA.STARTER = { melee: 'IronSword', ranged: 'ShortBow', defense: 'LeatherArmor', utility: 'Apple' };

// ---------- NIVELES DE OBJETO ----------
TA.ITEM_MAX_LEVEL = 10;
TA.LEVEL_BONUS = 0.015; // +1.5% por nivel (máx +13.5% en Niv. 10)
TA.UPGRADE_COST = [ // índice = nivel actual (1..9) → pasar al siguiente
  null, { shards: 10, coins: 50 }, { shards: 20, coins: 100 }, { shards: 35, coins: 200 }, { shards: 50, coins: 350 },
  { shards: 75, coins: 500 }, { shards: 100, coins: 750 }, { shards: 140, coins: 1000 }, { shards: 190, coins: 1500 }, { shards: 250, coins: 2500 },
];
TA.levelMult = lvl => 1 + TA.LEVEL_BONUS * (Math.max(1, Math.min(10, lvl || 1)) - 1);
TA.finishName = lvl => lvl >= 10 ? 'Rúnico Dorado' : lvl >= 7 ? 'Plata' : lvl >= 4 ? 'Bronce' : '';
TA.finishColor = lvl => lvl >= 10 ? '#ffcf3f' : lvl >= 7 ? '#d8dde3' : lvl >= 4 ? '#cd7f32' : null;
TA.unlockCost = pts => pts <= 2 ? 15 : pts <= 4 ? 30 : 50;

// ---------- NIVEL DE CUENTA ----------
TA.ACCOUNT_MAX = 100;
TA.xpRequired = n => 200 + n * 75;
TA.XP = { match: 100, win: 150, round: 30, kill: 20, assist: 10 };
TA.COINS = { match: 40, win: 60, round: 10, kill: 8 };

// ---------- CAJAS ----------
TA.CRATES = {
  Wooden: { name: 'Caja de Madera', rarity: 'Común', price: 100, lots: 2, min: 5, max: 12, color: '#a0703f' },
  Iron: { name: 'Caja de Hierro', rarity: 'Rara', price: 250, lots: 3, min: 12, max: 25, color: '#9aa4ae' },
  Golden: { name: 'Caja Dorada', rarity: 'Épica', price: 600, lots: 4, min: 30, max: 50, color: '#ffcf3f' },
};

// ---------- MODOS ----------
TA.MODES = { '1v1': 1, '2v2': 2, '3v3': 3 };
TA.TIMES = { loading: 5, prep: 15, combat: 120, roundEnd: 5, matchEnd: 8, slowmo: 1.5, lobbyCountdown: 5 };
// ---------- ESTAMINA (PDF 2, sección 1.3) ----------
TA.STAMINA = { max: 100, sprintMin: 10, sprint: 12, fatigue: 1.8, dash: 30, dashCd: 2.5, dashT: 0.22, dashSpeed: 52, dashEvade: 0.15, dashEvadeMult: 0.5,
  block: 15, regen: 22, regenStill: 28, regenDelay: 1.25 };
TA.FRONT_ANGLE = 75;     // grados: escudo / parada / bloqueo frontal
TA.MELEE_MARGIN = 2.8;   // margen de validación de alcance
TA.STORM = { dps: 15, r0: 180, r1: 12, time: 35 };

// ============================================================
// MAPAS (PDF 2, parte III) — coordenadas del PDF en studs.
// En el PDF: Z = eje entre equipos (Azul Z<0, Rojo Z>0), X = ancho lateral.
// En pantalla (vista cenital): x = Z + profundidad/2, y = X + ancho/2.
// Tipos: walls (muros altos), low (coberturas bajas: paran el paso y los proyectiles,
// salvo si disparas desde más alto), zones (alturas: lv en studs; covered = techado/oculto
// de los tiradores altos), ramps (rampas/escaleras: única forma de SUBIR de altura),
// floors (si existen, todo lo demás es abismo), anchors (pilares para el arpón).
// ============================================================
(function () {
  const P = (cx, cz, wx, dz, o) => Object.assign({ cx, cz, wx, dz }, o || {});
  const mZ = list => list.flatMap(r => r.cz === 0 ? [r] : [r, Object.assign({}, r, { cz: -r.cz })]);   // simetría entre equipos
  const mX = list => list.flatMap(r => r.cx === 0 ? [r] : [r, Object.assign({}, r, { cx: -r.cx })]);   // flancos oeste/este
  const both = list => mZ(mX(list));

  function build(def) {
    const W = def.Z, H = def.X;
    const rect = r => Object.assign({ x: r.cz - r.dz / 2 + W / 2, y: r.cx - r.wx / 2 + H / 2, w: r.dz, h: r.wx }, r.o || {}, { lv: r.lv, covered: r.covered, anchor: r.anchor, name: r.name });
    const m = {
      id: def.id, name: def.name, w: W, h: H, theme: def.theme, ground: def.ground, ground2: def.ground2, wallColor: def.wallColor, lowColor: def.lowColor,
      walls: (def.walls || []).map(rect), low: (def.low || []).map(rect), zones: (def.zones || []).map(rect), ramps: (def.ramps || []).map(rect),
      floors: def.floors ? def.floors.map(rect) : null, pits: [], cols: [],
      dims: def.dims,
    };
    m.spawns = {
      blue: def.spawnX.map(x => ({ x: def.spawnZ + W / 2, y: x + H / 2 })),
      red: def.spawnX.map(x => ({ x: -def.spawnZ + W / 2, y: x + H / 2 })),
    };
    m.barrier = { blue: def.barrierZ + W / 2, red: -def.barrierZ + W / 2 };
    return m;
  }

  TA.MAPS = {
    // ---------- 3.2 Campamento Tribal: 180 (X) × 240 (Z) ----------
    camp: build({
      id: 'camp', name: 'Campamento Tribal', X: 180, Z: 240, theme: 'camp', ground: '#5d7a3a', ground2: '#567234', wallColor: '#6b4a2b', lowColor: '#8a5f36',
      dims: '240 × 180 studs',
      spawnZ: -105, spawnX: [-12, 0, 12], barrierZ: -92,
      walls: both([P(22, 38, 5, 5, { name: 'Tótem' })]),
      zones: [
        ...mZ(mX([P(62, -55, 20, 20, { lv: 14, name: 'Torre de Vigía' })])),
        P(0, 0, 34, 56, { lv: 4, name: 'Puente Central' }),
        ...mX([P(55, 0, 26, 90, { lv: -6, covered: true, name: 'Foso' })]),
      ],
      ramps: [
        ...mZ(mX([P(62, -79, 8, 28)])),          // rampa trasera de 28 studs de cada torre
        ...mZ([P(0, -35, 20, 14)]),               // rampas norte/sur del puente (14 studs)
        ...mZ(mX([P(55, -41, 26, 8)])),           // bajadas de los fosos
      ],
      low: [
        ...mZ(mX([P(62, -45.75, 20, 1.5, { name: 'Barandilla' })])), // barandilla frontal 3.8 studs
        ...mZ([P(-8, -18, 6, 2), P(8, -6, 6, 2)]),                    // 4 parapetos de troncos
      ],
    }),
    // ---------- 3.3 Ruinas del Templo Nevado: 190 × 190 ----------
    temple: build({
      id: 'temple', name: 'Ruinas del Templo Nevado', X: 190, Z: 190, theme: 'snow', ground: '#dfe8ef', ground2: '#d3dee7', wallColor: '#6f7d8c', lowColor: '#9aa8b6',
      dims: '190 × 190 studs',
      spawnZ: -80, spawnX: [-12, 0, 12], barrierZ: -71.5,
      walls: [
        ...mZ([P(0, -69, 18, 4, { name: 'Divisor' })]),
        ...mZ(mX([P(23, -80, 2, 18)])),                         // laterales del santuario
        P(0, 0, 10, 10, { name: 'Altar' }),
        ...both([P(36, 26, 6, 6), P(36, 52, 6, 6)]),            // columnata (8)
        ...mX([P(64.5, 0, 5, 110), P(88, 0, 14, 110)]),         // muros de las galerías
        ...mZ(mX([P(68, -54, 2, 2), P(80, -54, 2, 2)])),         // arcos de entrada (10 studs)
      ],
      zones: [
        P(0, 0, 54, 54, { lv: -4, name: 'Patio Hundido' }),
        ...mZ(mX([P(52, -64, 18, 16, { lv: 9, name: 'Balcón' })])),
        ...mX([P(74, 0, 14, 110, { lv: 0, covered: true, name: 'Galería' })]),
      ],
      ramps: [
        ...mZ([P(0, -29, 12, 4)]), ...mX([P(29, 0, 4, 12)]),    // 4 escaleras del patio
        ...mZ(mX([P(52, -76, 8, 8)])),                           // subida a los balcones
      ],
      low: [],
    }),
    // ---------- 3.4 Cañón de los Puentes: 160 × 220 ----------
    canyon: build({
      id: 'canyon', name: 'Cañón de los Puentes', X: 160, Z: 220, theme: 'canyon', ground: '#b07a4a', ground2: '#a77246', wallColor: '#6e4428', lowColor: '#8f5f3a',
      dims: '220 × 160 studs',
      spawnZ: -95, spawnX: [-12, 0, 12], barrierZ: -80,
      floors: [
        ...mZ([P(0, -82, 110, 52, { name: 'Isla' })]),
        P(0, 0, 18, 112, { name: 'Puente Central' }),
        P(-42, 0, 12, 116, { name: 'Puente Superior' }),
        P(42, 0, 14, 116, { name: 'Puente Colgante' }),
      ],
      zones: [
        P(-42, 0, 12, 116, { lv: 9, name: 'Puente Superior' }),
        P(42, 0, 14, 116, { lv: -4, covered: true, name: 'Puente Colgante' }),
      ],
      ramps: [...mZ([P(-42, -64, 12, 12), P(42, -64, 14, 12)])],
      low: [...mZ(mX([P(5.5, -32, 4, 4)])), ...mX([P(5.5, 0, 4, 4)])],   // 3 pares de rocas bajas
      walls: mX([P(22, 0, 4, 4, { anchor: true, name: 'Pilar de anclaje' })]),
    }),
  };
  TA.MAP_IDS = Object.keys(TA.MAPS);
})();

// ============================================================
// VALIDADOR DE LOADOUT (compartido cliente / anfitrión)
// ============================================================
TA.validateLoadout = function (loadout, inventory) {
  if (!loadout) return { ok: false, err: 'Loadout vacío' };
  let total = 0;
  for (const slot of TA.SLOTS) {
    const id = loadout[slot];
    if (!id) continue; // ranura vacía permitida
    const it = TA.ITEMS[id];
    if (!it) return { ok: false, err: 'Objeto desconocido: ' + id };
    if (it.slot !== slot) return { ok: false, err: it.name + ' no va en la ranura ' + TA.SLOT_NAMES[slot] };
    if (inventory && !(inventory[id] && inventory[id].unlocked)) return { ok: false, err: it.name + ' está bloqueado' };
    total += it.pts;
  }
  if (total > TA.BUDGET) return { ok: false, err: 'Te pasas del presupuesto (' + total + '/' + TA.BUDGET + ')', total };
  return { ok: true, total };
};
TA.loadoutPoints = l => TA.SLOTS.reduce((s, k) => s + (l && l[k] && TA.ITEMS[l[k]] ? TA.ITEMS[l[k]].pts : 0), 0);
