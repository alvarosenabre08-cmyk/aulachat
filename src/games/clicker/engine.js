/* ============================================================
   Motor del Clicker: toda la lógica, sin interfaz.
   El estado es un objeto plano (se guarda tal cual en JSON).
   compute() calcula todos los multiplicadores de una vez y se
   reutiliza hasta que algo cambia (caché), así el bucle es barato.
   ============================================================ */
import {
  ACHIEVEMENTS, APUNTES_FLAT, BUILDINGS, BUILDING_BY_ID, CHALLENGES, CHALLENGE_BY_ID, GOLDEN, HEAVEN_BY_ID,
  PRICE_GROWTH, REBIRTH_BY_ID, UPGRADES, UPGRADE_BY_ID,
} from './data';

export const SAVE_VERSION = 2;
const G = PRICE_GROWTH;

export function newState(now = Date.now()) {
  return {
    v: SAVE_VERSION,
    score: 0, // puntos que tienes ahora
    runTotal: 0, // ganados desde la última ascensión
    cycleTotal: 0, // ganados desde el último renacimiento (da el nivel de prestigio)
    allTotal: 0, // ganados en toda la historia (clasificación)
    clickTotal: 0, // ganados haciendo click (historia)
    clicks: 0, // clicks totales (historia)
    runClicks: 0,
    b: {}, // edificios: id -> cantidad
    u: [], // mejoras compradas
    prestige: { level: 0, chips: 0, tree: [], ascensions: 0, history: [] },
    rebirth: { count: 0, wisdom: 0, tree: [], history: [] },
    ach: {}, // logro -> fecha
    showcase: [], // hasta 3 logros para presumir
    challenge: null, // { id, start }
    chDone: {}, // desafío -> fecha
    golden: 0, eventsJoined: 0, drops: 0,
    flags: {},
    buffs: [], // { id, until, building? }
    stats: { start: now, runStart: now, played: 0, maxPps: 0, maxScore: 0, bought: 0, upBought: 0 },
    opts: { notation: 'words', sound: false, particles: true },
    savedAt: now,
    epoch: 0, // sube al borrar la partida (para que una copia vieja no pise la nueva)
  };
}

/* ---------- cargar partidas (con migración de la versión 1) ---------- */
export function loadState(raw, now = Date.now()) {
  const s = newState(now);
  if (!raw) return s;
  let st = {};
  try { st = typeof raw.st === 'string' ? JSON.parse(raw.st) : (raw.st || {}); } catch { st = {}; }
  if (st.v === SAVE_VERSION) {
    // fusionar con los valores por defecto (por si en el futuro se añaden campos)
    for (const k of Object.keys(s)) {
      if (st[k] === undefined) continue;
      s[k] = (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && st[k] && typeof st[k] === 'object' && !Array.isArray(st[k]))
        ? { ...s[k], ...st[k] } : st[k];
    }
    s.v = SAVE_VERSION;
  } else {
    // versión 1: { s, t, st: { b, u, clicks } }
    s.score = Number(raw.s) || 0;
    s.runTotal = s.cycleTotal = s.allTotal = Number(raw.t) || 0;
    s.b = st.b && typeof st.b === 'object' ? { ...st.b } : {};
    s.u = Array.isArray(st.u) ? st.u.filter((id) => UPGRADE_BY_ID[id]) : [];
    s.clicks = s.runClicks = Number(st.clicks) || 0;
    s.savedAt = now; // la v1 no producía cerrada
  }
  // limpieza defensiva
  for (const k of Object.keys(s.b)) if (!BUILDING_BY_ID[k] || !(s.b[k] > 0)) delete s.b[k]; else s.b[k] = Math.floor(s.b[k]);
  s.u = [...new Set(s.u.filter((id) => UPGRADE_BY_ID[id]))];
  for (const k of ['score', 'runTotal', 'cycleTotal', 'allTotal', 'clickTotal']) if (!Number.isFinite(s[k]) || s[k] < 0) s[k] = 0;
  s.showcase = (s.showcase || []).filter((id) => s.ach[id]).slice(0, 3);
  s.buffs = (s.buffs || []).filter((b) => b.until > now);
  return s;
}
export const serialize = (s) => JSON.stringify(s);

/* ¿La partida guardada en la nube (raw) va por delante de la que tengo en memoria?
   Los puntos totales solo suben, así que sirven de reloj; `e` cambia al borrar la partida. */
export function remoteIsNewer(raw, s) {
  if (!raw) return false;
  const e = Number(raw.e) || 0;
  if (e !== (s.epoch || 0)) return e > (s.epoch || 0);
  return (Number(raw.t) || 0) > s.allTotal + 1e-6;
}

/* ---------- ayudas ---------- */
const treeHas = (s, id) => s.prestige.tree.includes(id);
const rtHas = (s, id) => s.rebirth.tree.includes(id);
export const hasNode = (s, id) => (HEAVEN_BY_ID[id] ? treeHas(s, id) : rtHas(s, id));
const doneRewards = (s, key) => CHALLENGES.filter((ch) => s.chDone[ch.id] && ch[key]).reduce((m, ch) => m * ch[key], 1);
const rule = (s) => (s.challenge ? CHALLENGE_BY_ID[s.challenge.id]?.rule : null);
export const totalBuildings = (s) => Object.values(s.b).reduce((a, n) => a + n, 0);

export function buildingUnlocked(s, b) { return (b.etapa || 0) <= s.rebirth.count; }

/* ---------- cálculo central (caché) ----------
   env: { roomEvent: 'prod2' | 'click8' | null (solo si te has unido), combo: 0..1, now } */
export function compute(s, env = {}) {
  const now = env.now || Date.now();
  const owned = new Set(s.u);
  const r = rule(s);
  const buffs = s.buffs.filter((b) => b.until > now);
  const buff = (id) => buffs.find((b) => b.id === id);

  const tiers = {};
  for (const u of UPGRADES) if (u.kind === 'tier' && owned.has(u.id)) (tiers[u.building] ||= []).push(u.tier);
  const nonApuntes = totalBuildings(s) - (s.b.apuntes || 0);
  const apTiers = tiers.apuntes || [];
  const apDoubles = apTiers.filter((t) => t < 3).length;
  const apFlat = apTiers.reduce((a, t) => a + APUNTES_FLAT[t], 0);

  // producción por edificio
  const perUnit = {};
  const perTotal = {};
  let raw = 0;
  const eb = buff('edificio');
  for (const b of BUILDINGS) {
    const n = s.b[b.id] || 0;
    let per;
    if (b.id === 'apuntes') per = b.rate * 2 ** apDoubles + apFlat * nonApuntes;
    else per = b.rate * 2 ** (tiers[b.id] || []).length;
    for (const u of UPGRADES) {
      if (u.kind !== 'synergy' || !owned.has(u.id)) continue;
      if (u.lo === b.id) per *= 1 + 0.05 * (s.b[u.hi] || 0);
      if (u.hi === b.id) per *= 1 + 0.001 * (s.b[u.lo] || 0);
    }
    if (eb && eb.building === b.id) per *= 1 + 0.1 * n;
    perUnit[b.id] = per;
    perTotal[b.id] = per * n;
    raw += per * n;
  }

  // multiplicadores globales (los que se guardan para mostrarlos en "Multiplicadores")
  const achCount = Object.keys(s.ach).length;
  const merit = achCount * 0.04;
  const mults = [];
  const addM = (label, m) => { if (m !== 1) mults.push({ label, m }); };
  let gm = 1;
  for (const u of UPGRADES) if (u.kind === 'global' && owned.has(u.id)) gm *= 1 + u.pct;
  addM('Mejoras globales', gm);
  let mm = 1;
  for (const u of UPGRADES) if (u.kind === 'merit' && owned.has(u.id)) mm *= 1 + merit * u.factor;
  addM(`Mérito (${achCount} logros)`, mm);
  const potPct = treeHas(s, 'pot3') ? 1 : treeHas(s, 'pot2') ? 0.75 : treeHas(s, 'pot1') ? 0.5 : 0;
  addM(`Prestigio (nivel ${Math.floor(s.prestige.level)})`, 1 + s.prestige.level * 0.01 * potPct);
  addM(`Etapa ${s.rebirth.count + 1} (renacimientos)`, 2 ** s.rebirth.count);
  addM('Alma estudiosa', rtHas(s, 'rt1') ? 1.5 : 1);
  addM('Trascendencia', rtHas(s, 'rt10') ? 10 : 1);
  addM('Logros eternos', rtHas(s, 'rt4') ? 1 + 0.01 * achCount : 1);
  addM('Especialización', treeHas(s, 'bld3') ? 1 + 0.02 * BUILDINGS.filter((b) => (s.b[b.id] || 0) >= 100).length : 1);
  addM('Premios de desafíos', doneRewards(s, 'rProd'));
  if (r === 'slow') addM('Desafío: producción limitada', 0.1);
  if (r === 'dark') addM('Desafío: noche oscura', 0.5);
  const permanent = mults.reduce((a, x) => a * x.m, 1);
  const temp = [];
  if (env.roomEvent === 'prod2' && r !== 'dark') temp.push({ label: 'Hora punta', m: 2 });
  if (buff('frenesi')) temp.push({ label: 'Frenesí de estudio', m: 7 });
  const tempM = temp.reduce((a, x) => a * x.m, 1);
  const pps = raw * permanent * tempM;
  const ppsNoTemp = raw * permanent;

  // click
  let cm = 2 ** apDoubles;
  for (const u of UPGRADES) if (u.kind === 'click' && owned.has(u.id)) cm *= u.mult;
  if (treeHas(s, 'clk1')) cm *= 2;
  if (rtHas(s, 'rt2')) cm *= 3;
  let pct = 0;
  for (const u of UPGRADES) if (u.kind === 'clickpct' && owned.has(u.id)) pct += u.pct;
  if (treeHas(s, 'clk3')) pct += 0.02;
  let clickM = 1;
  if (env.roomEvent === 'click8' && r !== 'dark') clickM *= 8;
  if (buff('clickfest')) clickM *= 20;
  const comboM = treeHas(s, 'clk2') ? 1 + Math.min(1, env.combo || 0) : 1;
  const click = r === 'noclick' ? 0 : (cm + apFlat * nonApuntes + pps * pct) * clickM * comboM;

  // costes
  let bCost = 1;
  if (treeHas(s, 'eco2')) bCost *= 0.95;
  if (treeHas(s, 'bld4')) bCost *= 0.95;
  bCost *= doneRewards(s, 'rBuildCost');
  let uCost = 1;
  if (treeHas(s, 'eco3')) uCost *= 0.9;
  uCost *= doneRewards(s, 'rUpCost');
  if (r === 'inflation') { bCost *= 10; uCost *= 10; }

  // estrella dorada
  let gFreq = 1;
  for (const u of UPGRADES) if (u.kind === 'special' && u.golden && owned.has(u.id)) gFreq *= u.golden;
  if (treeHas(s, 'cel1')) gFreq *= 2;
  if (rtHas(s, 'rt7')) gFreq *= 3;
  gFreq *= doneRewards(s, 'rGolden');
  let gDur = 1;
  for (const u of UPGRADES) if (u.kind === 'special' && u.goldenDur && owned.has(u.id)) gDur *= u.goldenDur;
  if (treeHas(s, 'cel2')) gDur *= 2;
  let dropMult = 1;
  for (const u of UPGRADES) if (u.kind === 'special' && u.dropMult && owned.has(u.id)) dropMult *= u.dropMult;

  // con el juego cerrado: 25% de la producción (37,5% y 50% con el árbol), para que jugar compense más que cerrarlo
  const offlineMult = 0.25 + (treeHas(s, 'eco4') ? 0.125 : 0) + (treeHas(s, 'eco5') ? 0.125 : 0);
  const prestigeGain = (rtHas(s, 'rt3') ? 1.5 : 1) * doneRewards(s, 'rPrestige');

  return {
    now, pps, ppsNoTemp, raw, permanent, mults, temp, click, clickBase: cm, clickPct: pct, comboOn: treeHas(s, 'clk2'),
    perUnit, perTotal, bCost, uCost, gFreq, gDur, gReward: treeHas(s, 'cel4') ? 1.5 : 1, dropMult, offlineMult, prestigeGain,
    achCount, merit, owned, rule: r, buffs,
    buildings: totalBuildings(s),
    oneOfEach: BUILDINGS.filter((b) => buildingUnlocked(s, b)).every((b) => (s.b[b.id] || 0) > 0),
    noGolden: r === 'dark',
  };
}

/* ---------- ganar puntos ---------- */
export function earn(s, x, fromClick = false) {
  if (!(x > 0) || !Number.isFinite(x)) return;
  s.score += x; s.runTotal += x; s.cycleTotal += x; s.allTotal += x;
  if (fromClick) s.clickTotal += x;
  if (s.score > s.stats.maxScore) s.stats.maxScore = s.score;
}
export function tick(s, c, dt) {
  if (!(dt > 0)) return;
  earn(s, c.pps * dt);
  s.stats.played += dt * 1000;
  if (c.pps > s.stats.maxPps) s.stats.maxPps = c.pps;
}
export function doClick(s, c, crit = false) {
  if (c.rule === 'noclick') return 0;
  const v = c.click * (crit ? 10 : 1);
  earn(s, v, true);
  s.clicks += 1; s.runClicks += 1;
  return v;
}

/* ---------- edificios ---------- */
export function buildingCost(s, c, b, n = 1) {
  const owned = s.b[b.id] || 0;
  return b.cost * G ** owned * (G ** n - 1) / (G - 1) * c.bCost;
}
// cuántos puedes comprar como máximo (respetando las reglas del desafío)
export function maxBuy(s, c, b) {
  if (!canHaveMore(s, b)) return 0;
  const c0 = buildingCost(s, c, b, 1);
  if (s.score < c0) return 0;
  let n = Math.floor(Math.log(s.score * (G - 1) / c0 + 1) / Math.log(G));
  while (n > 0 && buildingCost(s, c, b, n) > s.score) n -= 1; // por redondeos
  return Math.min(n, buyLimit(s, b));
}
function buyLimit(s, b) { return rule(s) === 'max50' ? Math.max(0, 50 - (s.b[b.id] || 0)) : Infinity; }
export function canHaveMore(s, b) {
  if (!buildingUnlocked(s, b)) return false;
  const r = rule(s);
  if (r === 'three' && !(s.b[b.id] > 0) && Object.keys(s.b).filter((k) => s.b[k] > 0).length >= 3) return false;
  return buyLimit(s, b) > 0;
}
export function buyBuilding(s, c, b, n) {
  if (n === 'max') n = maxBuy(s, c, b);
  n = Math.min(n, buyLimit(s, b));
  if (!(n > 0) || !canHaveMore(s, b)) return 0;
  const cost = buildingCost(s, c, b, n);
  if (cost > s.score) return 0;
  s.score -= cost;
  s.b[b.id] = (s.b[b.id] || 0) + n;
  s.stats.bought += n;
  return n;
}

/* ---------- mejoras ---------- */
export function upgradeCost(c, u) { return u.cost * c.uCost; }
export function upgradeUnlocked(s, c, u) {
  if (c.owned.has(u.id)) return false;
  switch (u.kind) {
    case 'tier': return (s.b[u.building] || 0) >= u.need;
    case 'clickpct': return s.clickTotal >= u.needClickEarned;
    case 'merit': return c.achCount >= u.needAch;
    case 'synergy': return treeHas(s, u.needNode) && (s.b[u.lo] || 0) >= u.need && (s.b[u.hi] || 0) >= u.need;
    default: return s.runTotal >= u.cost * 0.5 || s.allTotal >= u.cost * 2;
  }
}
export function availableUpgrades(s, c) {
  return UPGRADES.filter((u) => upgradeUnlocked(s, c, u)).sort((a, b) => a.cost - b.cost);
}
export function buyUpgrade(s, c, u) {
  if (rule(s) === 'noupgrades') return false;
  if (!upgradeUnlocked(s, c, u)) return false; // ya comprada o bloqueada
  const cost = upgradeCost(c, u);
  if (cost > s.score) return false;
  s.score -= cost;
  s.u.push(u.id);
  s.stats.upBought += 1;
  return true;
}

/* ---------- ascensión ---------- */
export const levelFor = (s, c, total = s.cycleTotal) => Math.floor(Math.cbrt(total / 1e9) * c.prestigeGain);
export const prestigeGain = (s, c) => Math.max(0, levelFor(s, c) - s.prestige.level);
// puntos que faltan para el siguiente nivel
export function nextLevelAt(s, c) {
  const next = Math.max(levelFor(s, c), s.prestige.level) + 1;
  return (next / c.prestigeGain) ** 3 * 1e9;
}
export const canAscend = (s, c) => prestigeGain(s, c) >= 1;

function resetRun(s, now) {
  const keep = treeHas(s, 'cel3') ? s.u.filter((id) => ['click', 'clickpct'].includes(UPGRADE_BY_ID[id]?.kind)) : [];
  s.score = 0; s.runTotal = 0; s.runClicks = 0; s.b = {}; s.u = keep; s.buffs = [];
  s.stats.runStart = now;
  if (treeHas(s, 'eco1')) { s.score += 1000; s.b.apuntes = 10; }
  if (treeHas(s, 'eco6')) s.score += 1e6;
  if (rtHas(s, 'rt5')) { s.b.apuntes = Math.max(s.b.apuntes || 0, 25); s.b.empollon = Math.max(s.b.empollon || 0, 10); }
}

export function ascend(s, c, { challenge = null, force = false, now = Date.now() } = {}) {
  const gained = prestigeGain(s, c);
  if (!force && gained < 1) return null;
  s.prestige.level += gained;
  s.prestige.chips += gained;
  s.prestige.ascensions += 1;
  s.prestige.history = [{ at: now, gained, level: s.prestige.level, total: s.runTotal }, ...s.prestige.history].slice(0, 30);
  if (gained === 1) s.flags.asc1 = true;
  resetRun(s, now);
  s.challenge = challenge ? { id: challenge, start: now } : null;
  return gained;
}

/* ---------- árboles ---------- */
export function nodeState(s, node, rebirthTree = false) {
  const owned = rebirthTree ? rtHas(s, node.id) : treeHas(s, node.id);
  if (owned) return 'owned';
  const reqOk = node.req.every((id) => (rebirthTree ? rtHas(s, id) : treeHas(s, id)));
  if (!reqOk) return 'locked';
  const money = rebirthTree ? s.rebirth.wisdom : s.prestige.chips;
  return money >= node.cost ? 'buyable' : 'expensive';
}
export function buyNode(s, id) {
  const heaven = HEAVEN_BY_ID[id];
  const node = heaven || REBIRTH_BY_ID[id];
  if (!node || nodeState(s, node, !heaven) !== 'buyable') return false;
  if (heaven) { s.prestige.chips -= node.cost; s.prestige.tree.push(id); } else { s.rebirth.wisdom -= node.cost; s.rebirth.tree.push(id); }
  return true;
}

/* ---------- renacimiento ---------- */
export function rebirthNeed(s) {
  return Math.ceil(100 * 4 ** s.rebirth.count * (treeHas(s, 'reb1') ? 0.75 : 1));
}
export const canRebirth = (s) => s.prestige.level >= rebirthNeed(s);
export function wisdomGain(s) {
  if (!canRebirth(s)) return 0;
  return Math.floor(2 * Math.sqrt(s.prestige.level / rebirthNeed(s))) + (treeHas(s, 'reb1') ? 1 : 0);
}
export function rebirth(s, now = Date.now()) {
  if (!canRebirth(s)) return null;
  const gained = wisdomGain(s);
  s.rebirth.wisdom += gained;
  s.rebirth.count += 1;
  s.rebirth.history = [{ at: now, gained, level: s.prestige.level, ascensions: s.prestige.ascensions }, ...s.rebirth.history].slice(0, 30);
  const keepChips = rtHas(s, 'rt8') ? Math.floor(s.prestige.chips * 0.1) : 0;
  const keepTree = rtHas(s, 'rt6');
  s.prestige.level = 0;
  s.prestige.chips = keepChips;
  if (!keepTree) s.prestige.tree = [];
  s.cycleTotal = 0;
  resetRun(s, now);
  s.challenge = null;
  return gained;
}

/* ---------- desafíos ---------- */
export function challengeUnlocked(s, ch) { return hasNode(s, ch.unlock); }
export function startChallenge(s, c, id, now = Date.now()) {
  const ch = CHALLENGE_BY_ID[id];
  if (!ch || s.challenge || !challengeUnlocked(s, ch)) return false;
  ascend(s, c, { challenge: id, force: true, now });
  return true;
}
export function abandonChallenge(s) { s.challenge = null; }
// devuelve { done: ch } o { failed: ch } cuando cambia algo
export function checkChallenge(s, now = Date.now()) {
  if (!s.challenge) return null;
  const ch = CHALLENGE_BY_ID[s.challenge.id];
  if (!ch) { s.challenge = null; return null; }
  if (ch.limitMs && now - s.challenge.start > ch.limitMs) { s.challenge = null; return { failed: ch }; }
  if (s.runTotal >= ch.goal) {
    if (!s.chDone[ch.id]) s.chDone[ch.id] = now;
    s.challenge = null;
    return { done: ch };
  }
  return null;
}

/* ---------- estrella dorada ---------- */
export function pickGolden(s, rnd = Math.random) {
  const pool = GOLDEN.filter((g) => !g.needLevel || s.prestige.level >= g.needLevel);
  const total = pool.reduce((a, g) => a + g.w, 0);
  let x = rnd() * total;
  for (const g of pool) { x -= g.w; if (x <= 0) return g; }
  return pool[0];
}
export function applyGolden(s, c, g, now = Date.now(), rnd = Math.random) {
  s.golden += 1;
  if (g.ms) {
    const until = now + g.ms * c.gDur;
    if (g.id === 'edificio') {
      const own = BUILDINGS.filter((b) => s.b[b.id] > 0);
      if (!own.length) { earn(s, Math.max(13, c.ppsNoTemp * 60)); return `${g.name} (sin edificios: +1 minuto de producción)`; }
      const b = own[Math.floor(rnd() * own.length)];
      s.buffs = [...s.buffs.filter((x) => x.id !== 'edificio'), { id: 'edificio', building: b.id, until }];
      return `${g.name} ${b.icon} ${b.name}: +${Math.round(10 * s.b[b.id])}% durante ${Math.round(g.ms * c.gDur / 1000)} s`;
    }
    s.buffs = [...s.buffs.filter((x) => x.id !== g.id), { id: g.id, until }];
    return `${g.name} ${g.text} durante ${Math.round(g.ms * c.gDur / 1000)} s`;
  }
  if (g.id === 'celestial') {
    const add = Math.max(1, Math.floor(s.prestige.level * 0.01 * c.gReward));
    s.prestige.chips += add;
    return `${g.name} +${add} 🎓`;
  }
  const v = Math.max(13, Math.min(c.ppsNoTemp * 900, s.score * 0.15) * c.gReward);
  earn(s, v);
  return `${g.name} +${Math.round(v).toLocaleString('es-ES')} puntos`;
}
export const dropValue = (c) => Math.max(10, c.ppsNoTemp * 60) * c.dropMult;

/* ---------- progreso con el juego cerrado ---------- */
export function applyOffline(s, now = Date.now()) {
  const ms = now - (s.savedAt || now);
  if (ms < 2000) return null;
  const c = compute(s, { now: s.savedAt }); // sin eventos ni bonus temporales
  const gained = c.ppsNoTemp * (ms / 1000) * c.offlineMult;
  earn(s, gained);
  s.buffs = [];
  checkChallenge(s, now);
  return { ms, gained, avg: c.ppsNoTemp * c.offlineMult, mult: c.offlineMult };
}

/* ---------- logros ---------- */
export function checkAchievements(s, c, now = Date.now()) {
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (s.ach[a.id]) continue;
    let ok = false;
    try { ok = !!a.test(s, c); } catch { ok = false; }
    if (ok) { s.ach[a.id] = now; fresh.push(a); }
  }
  return fresh;
}
export function toggleShowcase(s, id) {
  if (!s.ach[id]) return;
  if (s.showcase.includes(id)) s.showcase = s.showcase.filter((x) => x !== id);
  else s.showcase = [...s.showcase, id].slice(-3);
}

/* ---------- exportar ---------- */
export function exportText(s) {
  const json = serialize(s);
  return `AULACLICK${SAVE_VERSION}|${btoa(unescape(encodeURIComponent(json)))}`;
}
