// ============================================================
// TRIBES ARENA — Perfil del jugador (XP, monedas, cajas, inventario)
// Se guarda en localStorage y, si hay Firebase, también en la nube (profiles/<uid>)
// ============================================================
TA.Data = (function () {
  // ?perfil=2 en la URL usa otro perfil (útil para probar con dos pestañas en el mismo PC)
  const KEY = 'tribesArenaProfile_v1' + (new URLSearchParams(location.search).get('perfil') || '');
  let profile = null;
  const listeners = [];

  function fresh() {
    const inv = {};
    for (const id in TA.ITEMS) inv[id] = { unlocked: false, level: 1, shards: 0 };
    for (const s of TA.SLOTS) inv[TA.STARTER[s]].unlocked = true;
    return {
      uid: 'p' + Math.random().toString(36).slice(2, 10),
      name: '', level: 1, xp: 0, coins: 250, winStreak: 0,
      crates: { Wooden: 1, Iron: 0, Golden: 0 },
      inventory: inv,
      presets: [{ ...TA.STARTER }, { ...TA.STARTER }, { ...TA.STARTER }],
      activePreset: 0,
      stats: { matches: 0, wins: 0, kills: 0 },
    };
  }

  function load() {
    try { profile = JSON.parse(localStorage.getItem(KEY)); } catch (e) { profile = null; }
    if (!profile || !profile.inventory) profile = fresh();
    // por si se añaden objetos nuevos en futuras versiones
    for (const id in TA.ITEMS) if (!profile.inventory[id]) profile.inventory[id] = { unlocked: false, level: 1, shards: 0 };
    const url = new URLSearchParams(location.search);
    if (url.get('name')) profile.name = url.get('name').slice(0, 16);
    save(true);
    return profile;
  }

  function save(silent) {
    try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch (e) {}
    if (TA.Net && TA.Net.saveProfile) TA.Net.saveProfile(profile);
    if (!silent) listeners.forEach(f => f(profile));
  }

  const get = () => profile;
  const onChange = f => listeners.push(f);
  const maxPresets = () => profile.level >= 10 ? 3 : profile.level >= 5 ? 2 : 1;
  const loadout = () => profile.presets[Math.min(profile.activePreset, maxPresets() - 1)];
  const levels = () => { const o = {}; for (const id in profile.inventory) o[id] = profile.inventory[id].level; return o; };

  function setLoadoutSlot(slot, id) {
    const l = { ...loadout() };
    l[slot] = id;
    const v = TA.validateLoadout(l, profile.inventory);
    if (!v.ok) return v;
    profile.presets[Math.min(profile.activePreset, maxPresets() - 1)] = l;
    save();
    return v;
  }

  // ---------- Cuenta ----------
  function addXP(amount) {
    const ups = [];
    profile.xp += amount;
    while (profile.level < TA.ACCOUNT_MAX && profile.xp >= TA.xpRequired(profile.level)) {
      profile.xp -= TA.xpRequired(profile.level);
      profile.level++;
      ups.push(profile.level);
      if (profile.level % 5 === 0) profile.crates.Golden++;
    }
    return ups;
  }

  // ---------- Recompensas de final de partida ----------
  // res: { won, roundsWon, kills, assists }
  // practice = partida contra bots sin conexión: media recompensa, solo Caja de Madera y no cuenta racha
  function grantMatchRewards(res, practice) {
    const f = practice ? 0.5 : 1;
    const xp = Math.round(f * (TA.XP.match + (res.won ? TA.XP.win : 0) + res.roundsWon * TA.XP.round + res.kills * TA.XP.kill + res.assists * TA.XP.assist));
    const coins = Math.round(f * (TA.COINS.match + (res.won ? TA.COINS.win : 0) + res.roundsWon * TA.COINS.round + res.kills * TA.COINS.kill));
    const crates = { Wooden: 1, Iron: res.won && !practice ? 1 : 0, Golden: 0 };
    profile.stats.matches++;
    profile.stats.kills += res.kills;
    if (practice) { /* no afecta a la racha */ }
    else if (res.won) {
      profile.stats.wins++;
      profile.winStreak++;
      if (profile.winStreak % 3 === 0) crates.Golden++;
    } else profile.winStreak = 0;
    for (const k in crates) profile.crates[k] += crates[k];
    profile.coins += coins;
    const levelUps = addXP(xp);
    save();
    return { xp, coins, crates, levelUps };
  }

  // ---------- Cajas (RNG) ----------
  const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  function weightedPick(list) {
    const tot = list.reduce((s, x) => s + x.w, 0);
    let r = Math.random() * tot;
    for (const x of list) { if ((r -= x.w) <= 0) return x.id; }
    return list[list.length - 1].id;
  }
  function nearLevel(id) {
    const e = profile.inventory[id];
    if (!e.unlocked) return e.shards >= TA.unlockCost(TA.ITEMS[id].pts) * 0.5;
    const c = TA.UPGRADE_COST[e.level];
    return c && e.shards >= c.shards * 0.6;
  }
  function pickItem(type, lotIndex, forcedHigh) {
    const ids = Object.keys(TA.ITEMS);
    let pool = ids.map(id => ({ id, w: 1 }));
    if (type === 'Wooden' && Math.random() < 0.5) pool = pool.filter(x => TA.ITEMS[x.id].pts >= 3 && TA.ITEMS[x.id].pts <= 4);
    if (type === 'Iron' && forcedHigh) pool = pool.filter(x => TA.ITEMS[x.id].pts >= 4 && (TA.ITEMS[x.id].slot === 'melee' || TA.ITEMS[x.id].slot === 'ranged'));
    if (type === 'Golden') pool.forEach(x => { const e = profile.inventory[x.id]; if (!e.unlocked || nearLevel(x.id)) x.w = 3; });
    // los objetos a nivel máximo no reciben fragmentos
    pool = pool.filter(x => profile.inventory[x.id].level < TA.ITEM_MAX_LEVEL || !profile.inventory[x.id].unlocked);
    if (!pool.length) pool = ids.map(id => ({ id, w: 1 }));
    return weightedPick(pool);
  }

  function openCrate(type) {
    const c = TA.CRATES[type];
    if (!c || profile.crates[type] <= 0) return null;
    profile.crates[type]--;
    const lots = [];
    const highIndex = type === 'Iron' ? rnd(0, c.lots - 1) : -1;
    for (let i = 0; i < c.lots; i++) {
      const id = pickItem(type, i, i === highIndex);
      const amount = rnd(c.min, c.max);
      const e = profile.inventory[id];
      e.shards += amount;
      let unlockedNow = false;
      if (!e.unlocked && e.shards >= TA.unlockCost(TA.ITEMS[id].pts)) {
        e.shards -= TA.unlockCost(TA.ITEMS[id].pts);
        e.unlocked = true;
        unlockedNow = true;
      }
      lots.push({ id, amount, unlockedNow });
    }
    save();
    return lots;
  }

  function buyCrate(type) {
    const c = TA.CRATES[type];
    if (profile.coins < c.price) return false;
    profile.coins -= c.price;
    profile.crates[type]++;
    save();
    return true;
  }

  function upgradeItem(id) {
    const e = profile.inventory[id];
    if (!e || !e.unlocked) return { ok: false, err: 'Objeto bloqueado' };
    if (e.level >= TA.ITEM_MAX_LEVEL) return { ok: false, err: 'Nivel máximo' };
    const c = TA.UPGRADE_COST[e.level];
    if (e.shards < c.shards) return { ok: false, err: 'Faltan fragmentos' };
    if (profile.coins < c.coins) return { ok: false, err: 'Faltan monedas' };
    e.shards -= c.shards;
    profile.coins -= c.coins;
    e.level++;
    save();
    return { ok: true, level: e.level };
  }

  function setName(n) { profile.name = (n || '').trim().slice(0, 16); save(); }
  function setPreset(i) { if (i < maxPresets()) { profile.activePreset = i; save(); } }
  function reset() { profile = fresh(); save(); }

  return { load, save, get, onChange, loadout, levels, setLoadoutSlot, maxPresets, setPreset, grantMatchRewards, openCrate, buyCrate, upgradeItem, setName, reset };
})();
