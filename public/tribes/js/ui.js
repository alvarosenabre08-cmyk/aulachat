// ============================================================
// TRIBES ARENA — Interfaz: Inventario (12 pts), Cajas, Niveles, avisos
// ============================================================
TA.UI = (function () {
  const $ = s => document.querySelector(s);
  const I = TA.ITEMS;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let tab = null, selSlot = 'melee', onLoadoutChange = null;

  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms || 2200);
  }

  // ---------- Barra superior ----------
  function renderTopbar() {
    const p = TA.Data.get();
    $('#acc-lvl').textContent = p.level;
    const need = TA.xpRequired(p.level);
    $('#acc-xp').style.width = (p.level >= TA.ACCOUNT_MAX ? 100 : p.xp / need * 100) + '%';
    $('#acc-xptxt').textContent = p.level >= TA.ACCOUNT_MAX ? 'Nivel máximo' : p.xp + ' / ' + need + ' XP';
    $('#acc-coins').textContent = p.coins;
    const n = p.crates.Wooden + p.crates.Iron + p.crates.Golden;
    $('#tab-crates').textContent = n; $('#tab-crates').style.display = n ? '' : 'none';
    $('#tab-pts').textContent = TA.loadoutPoints(TA.Data.loadout()) + '/' + TA.BUDGET;
    if (document.activeElement !== $('#in-name')) $('#in-name').value = p.name;
  }

  // ---------- Modal ----------
  function open(name) {
    tab = name;
    $('#modal').classList.add('open');
    $('.modal-tabs').style.display = '';
    document.querySelectorAll('.modal-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    render();
  }
  function openCustom(html) {
    tab = 'custom'; $('#modal').classList.add('open'); $('.modal-tabs').style.display = 'none';
    $('#modal-body').innerHTML = html;
  }
  function close() { $('#modal').classList.remove('open'); tab = null; }
  const isOpen = () => $('#modal').classList.contains('open');
  function render() {
    if (!tab || tab === 'custom') return;
    const body = $('#modal-body');
    if (tab === 'inventory') body.innerHTML = invHTML();
    if (tab === 'crates') body.innerHTML = cratesHTML();
    if (tab === 'levels') body.innerHTML = levelsHTML();
  }

  function itemCard(id, cls, extra) {
    const it = I[id], e = TA.Data.get().inventory[id];
    const lvl = e.level, fin = TA.finishName(lvl);
    let prog = '';
    if (!e.unlocked) { const need = TA.unlockCost(it.pts); prog = `<div class="prog"><i style="width:${Math.min(100, e.shards / need * 100)}%"></i></div><small class="muted">🔒 ${e.shards}/${need} fragmentos</small>`; }
    return `<div class="item ${cls || ''} ${e.unlocked ? '' : 'locked'}" data-id="${id}">
      <div class="nm"><span><i class="sw" style="background:${it.color}"></i>${esc(it.name)}</span><span class="pts">${it.pts} pts</span></div>
      ${e.unlocked ? `<span class="lv" ${TA.finishColor(lvl) ? `style="color:${TA.finishColor(lvl)}"` : ''}>Niv. ${lvl}${fin ? ' · ' + fin : ''}</span>` : ''}
      <div class="ds">${esc(it.desc)}</div>${statLine(it, lvl)}${prog}${extra || ''}</div>`;
  }
  function statLine(it, lvl) {
    const m = TA.levelMult(lvl), r = v => Math.round(v * m);
    let s = '';
    if (it.slot === 'melee') s = `Daño ${r(it.dmg)}${it.crit ? ' / ' + r(it.crit) + ' crít.' : ''} · ${(it.wu + it.ac + it.rc).toFixed(2)}s · ${it.range} st · empuje ${it.knock}`;
    else if (it.slot === 'ranged') s = `Daño ${it.dmgMin ? r(it.dmgMin) + '–' + r(it.dmg) : it.pellets ? r(it.dmg) + '×' + it.pellets : r(it.dmg)} · ${it.speedMin ? it.speedMin + '–' : ''}${it.speed} st/s${it.grav ? ' · alcance ~' + Math.round(TA.ballisticRange(it.speed, it.grav)) + ' st' : ''}${it.reload ? ' · recarga ' + it.reload + 's' : ''}${it.charges ? ' · ' + it.charges + ' cargas' : ''}`;
    else if (it.slot === 'defense') s = it.hp ? `+${r(it.hp)} HP` : `Durabilidad ${r(it.durability)}`;
    else if (it.heal) s = `Cura ${r(it.heal)}`; else if (it.dmg) s = `Daño ${r(it.dmg)}`; else if (it.hp) s = `${r(it.hp)} HP`;
    return s ? `<div class="ds" style="color:#e7c79a">${s}</div>` : '';
  }

  // ---------- INVENTARIO ----------
  function invHTML() {
    const p = TA.Data.get(), lo = TA.Data.loadout(), pts = TA.loadoutPoints(lo), maxP = TA.Data.maxPresets();
    const presets = [0, 1, 2].map(i => {
      const need = i === 0 ? 1 : i === 1 ? 5 : 10;
      return `<button class="small ${i === Math.min(p.activePreset, maxP - 1) ? 'on' : ''}" data-preset="${i}" ${i < maxP ? '' : 'disabled title="Se desbloquea en el nivel ' + need + '"'}>Preset ${i + 1}${i < maxP ? '' : ' 🔒 Niv.' + need}</button>`;
    }).join('');
    const segs = TA.SLOTS.filter(s => lo[s]).map(s => `<i style="width:${I[lo[s]].pts / TA.BUDGET * 100}%;background:${I[lo[s]].color}" title="${esc(I[lo[s]].name)}"></i>`).join('');
    const slots = TA.SLOTS.map((s, i) => `<div class="slotbox ${s === selSlot ? 'sel' : ''}" data-slot="${s}"><h4>Ranura ${i + 1} — ${TA.SLOT_NAMES[s]}</h4>
      ${lo[s] ? `<b>${esc(I[lo[s]].name)}</b> <span class="pts" style="color:var(--gold)">${I[lo[s]].pts} pts</span>` : '<span class="muted">Vacía</span>'}</div>`).join('');
    const list = Object.keys(I).filter(id => I[id].slot === selSlot)
      .map(id => itemCard(id, 'pick' + (lo[selSlot] === id ? ' equipped' : ''))).join('');
    return `<div class="presets" style="margin-bottom:10px">${presets}</div>
      <div class="budget"><b class="${pts > TA.BUDGET ? 'over' : ''}">${pts}/${TA.BUDGET}</b><div class="bar">${segs}</div><span class="muted" style="margin:0">Puntos de equipamiento</span></div>
      <div class="inv-top">${slots}</div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin:6px 0 8px"><h3 style="margin:0">${TA.SLOT_NAMES[selSlot]}</h3>
      ${lo[selSlot] ? '<button class="small ghost" data-clear="1">Vaciar ranura</button>' : ''}</div>
      <div class="grid">${list}</div>`;
  }

  // ---------- CAJAS ----------
  let lastOpen = null;
  function cratesHTML() {
    const p = TA.Data.get();
    const cs = Object.keys(TA.CRATES).map(k => {
      const c = TA.CRATES[k];
      const how = k === 'Wooden' ? 'Al completar cualquier partida' : k === 'Iron' ? 'Al ganar una partida' : 'Cada 3 victorias seguidas o cada 5 niveles';
      return `<div class="card crate"><h3>${c.name}</h3><small class="muted">${c.rarity} · ${how}</small>
        <div class="box" id="box-${k}" style="background:linear-gradient(${c.color}, #0005), ${c.color}"></div>
        <div class="count">×${p.crates[k]}</div>
        <small class="muted">${c.lots} lotes de ${c.min}–${c.max} fragmentos</small>
        <div class="btns"><button data-open="${k}" ${p.crates[k] ? '' : 'disabled'}>Abrir</button><button class="ghost" data-buy="${k}" ${p.coins >= c.price ? '' : 'disabled'}>Comprar 🪙${c.price}</button></div></div>`;
    }).join('');
    const res = lastOpen ? `<div class="opening">${lastOpen.map((l, i) => `<div class="shardcard ${l.unlockedNow ? 'new' : ''}" style="animation-delay:${i * 0.15}s">
       <div class="amt">+${l.amount}</div><div>fragmentos de</div><b>${esc(I[l.id].name)}</b>
       ${l.unlockedNow ? '<div style="color:var(--ok);font-weight:800;margin-top:4px">¡DESBLOQUEADO!</div>' : progressTxt(l.id)}</div>`).join('')}</div>` : '';
    return `<div class="crates">${cs}</div>${res}
      <p class="muted" style="margin-top:14px">Desbloqueo: objetos de 1–2 pts = 15 fragmentos · 3–4 pts = 30 · 5–6 pts = 50. Los fragmentos sobrantes sirven para subir de nivel.</p>`;
  }
  function progressTxt(id) {
    const e = TA.Data.get().inventory[id];
    if (!e.unlocked) return `<small class="muted">${e.shards}/${TA.unlockCost(I[id].pts)} para desbloquear</small>`;
    const c = TA.UPGRADE_COST[e.level];
    return c ? `<small class="muted">${e.shards}/${c.shards} para Niv. ${e.level + 1}</small>` : '<small class="muted">Nivel máximo</small>';
  }

  // ---------- NIVELES ----------
  function levelsHTML() {
    const p = TA.Data.get(), need = TA.xpRequired(p.level), nextGold = Math.ceil((p.level + 1) / 5) * 5;
    const rows = Object.keys(I).map(id => {
      const it = I[id], e = p.inventory[id], c = TA.UPGRADE_COST[e.level];
      const can = e.unlocked && c && e.shards >= c.shards && p.coins >= c.coins;
      const fin = TA.finishName(e.level);
      return `<tr class="${e.unlocked ? '' : 'locked'}"><td><i class="sw" style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${it.color};margin-right:6px"></i>${esc(it.name)}</td>
        <td>${TA.SLOT_NAMES[it.slot]}</td>
        <td>${e.unlocked ? `<b ${TA.finishColor(e.level) ? `style="color:${TA.finishColor(e.level)}"` : ''}>Niv. ${e.level}</b>${fin ? ' · ' + fin : ''}` : '🔒 ' + e.shards + '/' + TA.unlockCost(it.pts)}</td>
        <td>+${((TA.levelMult(e.level) - 1) * 100).toFixed(1)}%</td>
        <td>${e.unlocked ? (c ? `${e.shards}/${c.shards} 💎 · 🪙${c.coins}` : 'MÁX') : '—'}</td>
        <td>${e.unlocked && c ? `<button class="small" data-up="${id}" ${can ? '' : 'disabled'}>Subir</button>` : ''}</td></tr>`;
    }).join('');
    return `<div class="card" style="margin-bottom:12px;display:flex;gap:20px;align-items:center;flex-wrap:wrap">
        <div class="lvl" style="width:56px;height:56px;font-size:22px">${p.level}</div>
        <div style="flex:1;min-width:220px"><h3>Nivel de cuenta</h3><div class="xpbar" style="width:100%;height:12px"><i style="width:${p.xp / need * 100}%"></i></div>
        <small class="muted">${p.xp} / ${need} XP · Fórmula: 200 + nivel × 75</small></div>
        <div class="muted" style="margin:0">Próxima Caja Dorada: nivel ${nextGold}<br>Preset 2: niv. 5 ${p.level >= 5 ? '✅' : ''} · Preset 3: niv. 10 ${p.level >= 10 ? '✅' : ''}<br>
        Partidas ${p.stats.matches} · Victorias ${p.stats.wins} · Racha ${p.winStreak} · Bajas ${p.stats.kills}</div></div>
      <p class="muted">Cada nivel de objeto da +1,5% a su estadística principal (máx. +13,5% en Niv. 10). Acabados: Bronce (Niv. 4), Plata (Niv. 7), Rúnico Dorado (Niv. 10).</p>
      <table class="lvltable"><tr><th>Objeto</th><th>Ranura</th><th>Nivel</th><th>Bonus</th><th>Siguiente</th><th></th></tr>${rows}</table>`;
  }

  // ---------- Eventos del modal ----------
  function bind() {
    $('#modal-close').onclick = close;
    $('#modal').addEventListener('mousedown', e => { if (e.target.id === 'modal') close(); });
    document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => open(b.dataset.tab)));
    $('#modal-body').addEventListener('click', e => {
      const t = e.target.closest('[data-slot],[data-id],[data-preset],[data-clear],[data-open],[data-buy],[data-up]');
      if (!t || tab === 'custom') return;
      if (t.dataset.slot) { selSlot = t.dataset.slot; render(); return; }
      if (t.dataset.preset) { TA.Data.setPreset(+t.dataset.preset); changed(); return; }
      if (t.dataset.clear) { TA.Data.setLoadoutSlot(selSlot, null); changed(); return; }
      if (t.dataset.id && tab === 'inventory') {
        const r = TA.Data.setLoadoutSlot(selSlot, t.dataset.id);
        if (!r.ok) toast(r.err); else changed();
        return;
      }
      if (t.dataset.open) {
        const k = t.dataset.open, box = $('#box-' + k);
        box.classList.add('shake'); t.disabled = true; TA.Audio && TA.Audio.play('chest');
        setTimeout(() => { lastOpen = TA.Data.openCrate(k); render(); renderTopbar(); }, 600);
        return;
      }
      if (t.dataset.buy) { if (TA.Data.buyCrate(t.dataset.buy)) { toast('Caja comprada'); lastOpen = null; render(); } return; }
      if (t.dataset.up) { const r = TA.Data.upgradeItem(t.dataset.up); toast(r.ok ? I[t.dataset.up].name + ' sube a Niv. ' + r.level : r.err); render(); return; }
    });
  }
  function changed() { render(); renderTopbar(); onLoadoutChange && onLoadoutChange(); }

  function loadoutSummary(lo, lv) {
    return TA.SLOTS.map(s => lo && lo[s] ? `<div class="item"><div class="nm"><span><i class="sw" style="background:${I[lo[s]].color}"></i>${esc(I[lo[s]].name)}</span><span class="pts">${I[lo[s]].pts}</span></div>${lv && lv[lo[s]] > 1 ? '<span class="lv">Niv. ' + lv[lo[s]] + '</span>' : ''}</div>` : `<div class="item"><span class="muted">${TA.SLOT_NAMES[s]}: vacía</span></div>`).join('');
  }

  return { toast, open, openCustom, close, isOpen, render, renderTopbar, bind, loadoutSummary, esc, set onLoadoutChange(f) { onLoadoutChange = f; }, get tab() { return tab; } };
})();
