// ============================================================
// TRIBES ARENA — Flujo principal: lobby, salas, partida (local / anfitrión / cliente)
// ============================================================
(function () {
  const $ = s => document.querySelector(s);
  const UI = TA.UI, esc = UI.esc, I = TA.ITEMS;
  TA.Data.load();
  TA.Net.init();
  const me = () => { const p = TA.Data.get(); return { uid: p.uid, name: p.name || 'Jugador', lo: TA.Data.loadout(), lv: TA.Data.levels() }; };

  let conn = null;      // conexión a la sala de Firebase
  let game = null;      // partida en curso
  let lastMeta = null;

  // ---------------- VISTA 3D / 2D ----------------
  const webgl = (() => { try { const c = document.createElement('canvas'); return !!(window.THREE && (c.getContext('webgl2') || c.getContext('webgl'))); } catch (e) { return false; } })();
  let view3d = webgl && localStorage.getItem('tribesView') !== '2d';
  let mouseSens = +(localStorage.getItem('tribesSens') || 1);
  let lobby = null;
  function applyView() {
    document.body.classList.toggle('view2d', !view3d);
    const b = document.querySelector('#btn-view'); if (b) b.textContent = 'Vista: ' + (view3d ? '3D' : '2D');
    if (view3d && !lobby) lobby = new TA.Lobby3D($('#lobby3d'), $('#lobby-ov'), onLobbyInteract);
    if (lobby) { if (view3d && document.querySelector('#scr-lobby').classList.contains('active')) lobby.start(); else lobby.stop(); }
  }
  function onLobbyInteract(kind) {
    if (kind === 'play') $('#playpanel').classList.add('open');
    else if (kind === 'training') startTraining();
    else UI.open(kind);
  }

  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    if (lobby) { if (id === 'scr-lobby' && view3d) lobby.start(); else lobby.stop(); }
    TA.Audio.music(id !== 'scr-game');
    if (id !== 'scr-game' && document.pointerLockElement) document.exitPointerLock();
  }

  // ---------------- LOBBY ----------------
  UI.bind();
  $('#btn-play').onclick = () => $('#playpanel').classList.toggle('open');
  $('#pp-close').onclick = () => $('#playpanel').classList.remove('open');
  $('#btn-view').onclick = () => { if (!webgl) { UI.toast('Tu navegador no tiene WebGL: solo vista 2D'); return; } view3d = !view3d; localStorage.setItem('tribesView', view3d ? '3d' : '2d'); applyView(); };
  $('#btn-gear').onclick = () => {
    UI.openCustom(`<h3>Ajustes</h3><div class="settings" style="max-width:420px;margin:14px 0">
      <span>Vista</span><select id="set-view"><option value="3d" ${view3d ? 'selected' : ''}>3D (cámara en 3ª persona)</option><option value="2d" ${!view3d ? 'selected' : ''}>2D (vista desde arriba, para PCs lentos)</option></select>
      <span>Calidad gráfica</span><select id="set-q"><option value="alta" ${TA.W3 && TA.W3.quality === 'alta' ? 'selected' : ''}>Alta (sombras, hierba, partículas)</option><option value="baja" ${TA.W3 && TA.W3.quality !== 'alta' ? 'selected' : ''}>Baja (para PCs lentos)</option></select>
      <span>Volumen efectos</span><input id="set-vol" type="range" min="0" max="1" step="0.05" value="${TA.Audio.volume}">
      <span>Volumen música</span><input id="set-mus" type="range" min="0" max="1" step="0.05" value="${TA.Audio.musicVolume}">
      <span>Sensibilidad del ratón</span><input id="set-sens" type="range" min="0.3" max="2.5" step="0.1" value="${mouseSens}">
      </div><button class="big" id="set-ok">Guardar</button>`);
    $('#set-ok').onclick = () => {
      view3d = webgl && $('#set-view').value === '3d'; localStorage.setItem('tribesView', view3d ? '3d' : '2d');
      mouseSens = +$('#set-sens').value; localStorage.setItem('tribesSens', mouseSens);
      TA.Audio.setVolume(+$('#set-vol').value); TA.Audio.setMusic(+$('#set-mus').value);
      const q = $('#set-q').value, qChanged = TA.W3 && q !== TA.W3.quality;
      if (TA.W3) TA.W3.setQuality(q);
      UI.close();
      if (qChanged) { location.reload(); return; } // la calidad se aplica al recargar
      applyView();
    };
  };
  UI.renderTopbar();
  TA.Data.onChange(() => { UI.renderTopbar(); if (lobby) lobby.refreshBoard(); });
  UI.onLoadoutChange = () => {
    if (conn) conn.setLoadout(TA.Data.loadout(), TA.Data.levels());
    if (conn) renderRoom();
    if (game) renderPrep(game.lastView);
  };
  $('#in-name').addEventListener('change', e => TA.Data.setName(e.target.value));
  const netMsg = () => $('#netstatus').textContent = TA.Net.online() ? '🟢 Conectado: salas online disponibles.'
    : TA.Net.configured() ? '🟡 Inicia sesión en AulaChat y abre Tribes Arena desde allí para jugar online. Mientras, puedes practicar contra bots.'
      : '🔴 Sin Firebase configurado: solo práctica contra bots y maniquí (rellena firebase-config.js).';
  netMsg(); TA.Net.onAuth(netMsg);

  function needName() {
    if (!TA.Data.get().name) { UI.toast('Primero escribe tu nombre arriba'); $('#in-name').focus(); return true; }
    return false;
  }
  function needOnline() {
    if (TA.Net.online()) return false;
    UI.toast(TA.Net.configured() ? 'Para jugar online, inicia sesión en AulaChat y abre el juego desde allí' : 'Falta configurar Firebase (firebase-config.js)');
    return true;
  }

  document.querySelectorAll('[data-quick]').forEach(b => b.onclick = async () => {
    if (needOnline() || needName()) return;
    b.disabled = true;
    try { const id = await TA.Net.quickMatch(b.dataset.quick, me()); await enterRoom(id); }
    catch (e) { UI.toast('Error: ' + e.message); }
    b.disabled = false;
  });
  document.querySelectorAll('[data-practice]').forEach(b => b.onclick = () => startPractice(b.dataset.practice));
  $('#btn-dummy').onclick = () => startTraining();
  $('#btn-create').onclick = () => { if (needOnline() || needName()) return; createForm(); };
  $('#btn-browse').onclick = () => { if (needOnline() || needName()) return; browse(); };

  function settingsFields(m, editable) {
    const sel = (name, opts, val) => editable
      ? `<select name="${name}">${opts.map(([v, t]) => `<option value="${v}" ${String(v) === String(val) ? 'selected' : ''}>${t}</option>`).join('')}</select>`
      : `<b>${esc((opts.find(o => String(o[0]) === String(val)) || [0, val])[1])}</b>`;
    const maps = [['random', 'Aleatorio (rotación)']].concat(TA.MAP_IDS.map(id => [id, TA.MAPS[id].name]));
    return `<span>Modo</span>${sel('mode', [['1v1', '1v1'], ['2v2', '2v2'], ['3v3', '3v3']], m.mode)}
      <span>Mapa</span>${sel('map', maps, m.map)}
      <span>Rondas</span>${sel('rtw', [[1, 'Primero a 1'], [2, 'Primero a 2 (al mejor de 3)'], [3, 'Primero a 3 (al mejor de 5)'], [4, 'Primero a 4 (al mejor de 7)'], [5, 'Primero a 5']], m.rtw)}
      <span>Tiempo de ronda</span>${sel('rtime', [[60, '60 s'], [90, '90 s'], [120, '120 s'], [180, '180 s'], [240, '240 s']], m.rtime)}
      <span>Muerte súbita</span>${sel('sd', [['1', 'Sí (anillo de tormenta)'], ['0', 'No (gana quien tenga más vida)']], m.sd ? '1' : '0')}
      <span>Rellenar con bots</span>${sel('bots', [['1', 'Sí'], ['0', 'No']], m.bots ? '1' : '0')}`;
  }

  function createForm() {
    UI.openCustom(`<h3>Crear sala personalizada</h3>
      <div class="settings" id="cf" style="max-width:520px;margin:14px 0">
        <span>Nombre</span><input name="name" maxlength="30" value="${esc(TA.Data.get().name)} — sala">
        ${settingsFields({ mode: '3v3', map: 'random', rtw: 3, rtime: 120, sd: true, bots: false }, true)}
        <span>Contraseña</span><input name="pw" maxlength="20" placeholder="(opcional, vacía = pública)">
      </div><button class="big" id="cf-go">Crear y entrar</button>`);
    $('#cf-go').onclick = async () => {
      const v = n => $('#cf [name=' + n + ']').value;
      $('#cf-go').disabled = true;
      try {
        const id = await TA.Net.createRoom({ custom: true, name: v('name'), mode: v('mode'), map: v('map'), rtw: +v('rtw'), rtime: +v('rtime'), sd: v('sd') === '1', bots: v('bots') === '1', pw: v('pw').trim() }, me());
        UI.close(); await enterRoom(id, v('pw').trim());
      } catch (e) { UI.toast('Error: ' + e.message); $('#cf-go').disabled = false; }
    };
  }

  async function browse() {
    UI.openCustom(`<div style="display:flex;justify-content:space-between;align-items:center"><h3>Salas abiertas</h3><button class="small ghost" id="br-ref">Actualizar</button></div><div class="roomlist" id="br-list"><p class="muted">Cargando…</p></div>`);
    const load = async () => {
      const rooms = await TA.Net.listRooms();
      $('#br-list').innerHTML = rooms.length ? rooms.map(r => {
        const cap = TA.Net.maxPerTeam(r.meta.mode) * 2;
        return `<div class="rm"><div><b>${esc(r.meta.name)}</b> ${r.meta.locked ? '🔒' : ''}<br><small class="muted">${r.meta.mode} · ${r.meta.custom ? 'Personalizada' : 'Partida rápida'} · ${r.meta.map === 'random' ? 'Mapa aleatorio' : esc(TA.MAPS[r.meta.map] ? TA.MAPS[r.meta.map].name : r.meta.map)} · ${r.meta.state === 'playing' ? 'En partida' : 'En sala'} · Anfitrión: ${esc(r.meta.hostName)}</small></div>
          <div style="display:flex;gap:6px;align-items:center">${r.meta.locked ? `<input placeholder="Contraseña" data-pw="${r.id}" style="width:120px">` : ''}<span>${r.count}/${cap}</span><button class="small" data-join="${r.id}">Entrar</button></div></div>`;
      }).join('') : '<p class="muted">No hay salas. ¡Crea una!</p>';
    };
    $('#br-ref').onclick = load;
    $('#br-list').onclick = async e => {
      const b = e.target.closest('[data-join]'); if (!b) return;
      const pwIn = document.querySelector(`[data-pw="${b.dataset.join}"]`);
      try { await enterRoom(b.dataset.join, pwIn ? pwIn.value : ''); UI.close(); } catch (err) { UI.toast(err.message); }
    };
    load();
  }

  // Firebase a veces devuelve las listas como objetos {0:..,1:..} o las omite si están vacías
  const arr = v => Array.isArray(v) ? v.filter(x => x != null) : v ? Object.values(v) : [];
  function normSnap(s) {
    for (const k of ['p', 'pr', 'trp', 'stc', 'zn', 'ev']) s[k] = arr(s[k]);
    for (const p of s.p) { p.lo = p.lo || {}; p.lv2 = p.lv2 || {}; p.lv = p.lv || 0; p.cd = p.cd || { d: 0, x: 0 }; }
    s.sc = s.sc || { blue: 0, red: 0 };
    return s;
  }

  // ---------------- SALA ----------------
  async function enterRoom(id, pw) {
    if (conn) await leaveRoom();
    const c = TA.Net.joinRoom(id, me(), {
      onMeta: m => { onMeta(m); },
      onPlayers: () => { renderRoom(); hostWatch(); if (game && game.mode === 'host') syncLeavers(); },
      onSnap: s => { if (game && game.mode === 'client' && s) game.renderer.push(normSnap(s), false); },
      onClosed: () => { UI.toast('La sala se ha cerrado'); exitGame(); conn = null; show('scr-lobby'); },
      onKicked: () => { UI.toast('Te han expulsado de la sala'); leaveRoom(); },
    });
    try { await c.enter(pw || ''); }
    catch (e) { c.leave(); throw e; }
    conn = c;
    show('scr-room');
    renderRoom();
  }
  async function leaveRoom() {
    exitGame();
    if (conn) { const c = conn; conn = null; await c.leave(); }
    document.body.classList.remove('is-host');
    show('scr-lobby');
  }
  $('#btn-leave-room').onclick = leaveRoom;
  $('#join-blue').onclick = () => { if (conn && !conn.setTeam('blue')) UI.toast('El equipo azul está lleno'); };
  $('#join-red').onclick = () => { if (conn && !conn.setTeam('red')) UI.toast('El equipo rojo está lleno'); };
  $('#join-spec').onclick = () => conn && conn.setTeam('spec');
  $('#bot-blue').onclick = () => conn && conn.addBot('blue');
  $('#bot-red').onclick = () => conn && conn.addBot('red');
  $('#btn-start').onclick = () => hostStart();

  function onMeta(m) {
    const prev = lastMeta; lastMeta = m;
    document.body.classList.toggle('is-host', conn && conn.isHost());
    renderRoom();
    hostWatch();
    if (m.state === 'playing' && !game) startOnline(conn.isHost() ? 'host' : 'client');
    if (m.state === 'lobby' && game && game.mode === 'client') { exitGame(); show('scr-room'); }
    if (m.state === 'lobby' && game && game.mode === 'host' && prev && prev.host !== m.host) { exitGame(); show('scr-room'); }
  }

  function renderRoom() {
    if (!conn || !conn.meta) return;
    const m = conn.meta, P = conn.players, cap = TA.Net.maxPerTeam(m.mode), host = conn.isHost(), uid = TA.Data.get().uid;
    $('#room-name').textContent = m.name;
    $('#room-tags').textContent = `${m.mode} · ${m.custom ? 'Personalizada' : 'Partida rápida'}${m.locked ? ' · 🔒' : ''}`;
    $('#room-host').textContent = 'Anfitrión: ' + (m.hostName || '');
    const li = (id, p) => `<li class="${id === uid ? 'me' : ''}"><span>${p.bot ? '🤖 ' : ''}${esc(p.name)}${id === m.host ? ' 👑' : ''}</span>
      ${host && m.custom && id !== uid ? `<span class="tools">${p.team !== 'blue' ? `<button data-mv="${id}" data-t="blue">Azul</button>` : ''}${p.team !== 'red' ? `<button data-mv="${id}" data-t="red">Rojo</button>` : ''}<button data-kick="${id}">✕</button></span>` : ''}</li>`;
    for (const t of ['blue', 'red']) {
      const list = Object.entries(P).filter(([, p]) => p.team === t);
      let html = list.map(([id, p]) => li(id, p)).join('');
      for (let i = list.length; i < cap; i++) html += '<li class="empty">Hueco libre</li>';
      $('#list-' + t).innerHTML = html;
      $('#cnt-' + t).textContent = (t === 'blue' ? 'AZUL ' : 'ROJO ') + list.length + '/' + cap;
    }
    $('#list-spec').innerHTML = Object.entries(P).filter(([, p]) => p.team === 'spec' || !p.team).map(([id, p]) => li(id, p)).join('') || '<li class="empty">Nadie</li>';
    const editable = host && m.custom && m.state === 'lobby';
    $('#room-settings').innerHTML = settingsFields(m, editable) + (editable ? `<span>Contraseña</span><input name="pw" maxlength="20" value="${esc(m.pw || '')}" placeholder="(vacía = pública)">` : '');
    $('#room-loadout').innerHTML = UI.loadoutSummary(TA.Data.loadout(), TA.Data.levels());
    const b = Object.values(P).filter(p => p.team === 'blue').length, r = Object.values(P).filter(p => p.team === 'red').length;
    $('#btn-start').style.display = host && m.custom ? '' : 'none';
    $('#bot-blue').style.display = $('#bot-red').style.display = host && m.custom ? '' : 'none';
    $('#room-hint').textContent = m.state === 'playing' ? 'Partida en curso… entrarás como espectador.' :
      m.custom ? (host ? (m.bots ? 'Los huecos vacíos se rellenarán con bots.' : 'Necesitas al menos 1 jugador en cada equipo.') : 'Esperando a que el anfitrión empiece.')
        : 'La partida empieza sola cuando los dos equipos estén llenos (' + cap + ' vs ' + cap + ').';
    $('#btn-start').disabled = !(m.bots ? b + r > 0 : b > 0 && r > 0);
  }
  $('#room-settings').addEventListener('change', e => {
    if (!conn || !conn.isHost()) return;
    const n = e.target.name, v = e.target.value, upd = {};
    if (n === 'mode') {
      upd.mode = v; // si se reduce el modo, los que sobren pasan a espectadores
      const cap = TA.MODES[v];
      for (const t of ['blue', 'red']) Object.entries(conn.players).filter(([, p]) => p.team === t).slice(cap).forEach(([id]) => conn.movePlayer(id, 'spec'));
    } else if (n === 'rtw' || n === 'rtime') upd[n] = +v;
    else if (n === 'sd' || n === 'bots') upd[n] = v === '1';
    else if (n === 'pw') { upd.pw = v.trim(); upd.locked = !!v.trim(); }
    else upd[n] = v;
    conn.updateMeta(upd);
  });
  ['#list-blue', '#list-red', '#list-spec'].forEach(s => $(s).addEventListener('click', e => {
    const k = e.target.closest('[data-kick]'), mv = e.target.closest('[data-mv]');
    if (k) conn.kick(k.dataset.kick);
    if (mv) conn.movePlayer(mv.dataset.mv, mv.dataset.t);
  }));

  // Cuenta atrás automática en salas de partida rápida
  let cdTimer = null;
  function hostWatch() {
    if (!conn || !conn.meta) return;
    const m = conn.meta;
    clearInterval(cdTimer);
    const tick = () => {
      if (!conn || !conn.meta) return;
      const left = conn.meta.cd ? Math.ceil((conn.meta.cd - Date.now()) / 1000) : 0;
      $('#room-cd').textContent = conn.meta.state === 'lobby' && left > 0 ? 'Empieza en ' + left : '';
      if (conn.isHost() && !conn.meta.custom && conn.meta.state === 'lobby') {
        const cap = TA.Net.maxPerTeam(conn.meta.mode), P = Object.values(conn.players);
        const full = P.filter(p => p.team === 'blue').length === cap && P.filter(p => p.team === 'red').length === cap;
        if (full && !conn.meta.cd) conn.updateMeta({ cd: Date.now() + TA.TIMES.lobbyCountdown * 1000 });
        if (!full && conn.meta.cd) conn.updateMeta({ cd: 0 });
        if (full && conn.meta.cd && Date.now() >= conn.meta.cd) hostStart();
      }
    };
    tick();
    if (m.state === 'lobby') cdTimer = setInterval(tick, 250);
  }

  function hostStart() {
    if (!conn || !conn.isHost() || conn.meta.state !== 'lobby' || game) return;
    const m = conn.meta;
    conn.updateMeta({ state: 'playing', cd: 0, mid: Date.now() });
  }

  function buildPlayers(m) {
    const cap = TA.Net.maxPerTeam(m.mode), list = [];
    for (const [id, p] of Object.entries(conn.players)) {
      if (p.team !== 'blue' && p.team !== 'red') continue;
      list.push({ id, name: p.name, team: p.team, loadout: p.lo, levels: p.lv || {}, bot: !!p.bot });
    }
    if (m.bots) for (const t of ['blue', 'red']) {
      let n = list.filter(p => p.team === t).length;
      while (n++ < cap) list.push({ id: 'fill_' + t + n, name: 'Bot ' + TA.BOT_NAMES[Math.floor(Math.random() * TA.BOT_NAMES.length)], team: t, bot: true });
    }
    return list;
  }

  function syncLeavers() {
    if (!game || !game.sim) return;
    for (const id in game.sim.players) {
      const p = game.sim.players[id];
      if (!p.bot && !conn.players[id] && !p.left) game.sim.removePlayer(id);
    }
  }

  // ---------------- PARTIDA ----------------
  const cv = $('#cv'), cv3 = $('#cv3'), renderer2d = new TA.Renderer(cv);
  let renderer3d = null, renderer = renderer2d;
  const keys = {}; const mouse = { x: 0, y: 0, l: false, r: false };
  let cnt = { q: 0, e: 0 }, sw = 'm';

  function startPractice(mode) {
    const n = TA.MODES[mode], pl = [{ id: TA.Data.get().uid, name: TA.Data.get().name || 'Tú', team: 'blue', loadout: TA.Data.loadout(), levels: TA.Data.levels() }];
    for (let i = 1; i < n; i++) pl.push({ id: 'ally' + i, name: 'Bot ' + TA.BOT_NAMES[i], team: 'blue', bot: true });
    for (let i = 0; i < n; i++) pl.push({ id: 'foe' + i, name: 'Bot ' + TA.BOT_NAMES[i + 5], team: 'red', bot: true });
    const forced = new URLSearchParams(location.search).get('mapa'); // ?mapa=camp|temple|canyon para probar un mapa
    startGame('local', new TA.Match({ mode, map: forced, players: pl }), { practice: true });
  }
  function startTraining() {
    const pl = [{ id: TA.Data.get().uid, name: TA.Data.get().name || 'Tú', team: 'blue', loadout: TA.Data.loadout(), levels: TA.Data.levels() },
      { id: 'dummy', name: 'Maniquí', team: 'red', dummy: true }];
    startGame('local', new TA.Match({ mode: '1v1', map: 'camp', players: pl, training: true }), { training: true });
  }
  function startOnline(mode) {
    const m = conn.meta;
    if (mode === 'host') {
      const sim = new TA.Match({ mode: m.mode, map: m.map, roundsToWin: m.rtw, roundTime: m.rtime, suddenDeath: m.sd, players: buildPlayers(m) });
      startGame('host', sim, { mid: m.mid });
      conn.onInputs(all => { if (!game || !game.sim) return; for (const id in all) if (id !== TA.Data.get().uid) game.sim.setInput(id, all[id]); });
    } else startGame('client', null, { mid: m.mid });
  }

  function startGame(mode, sim, opts) {
    UI.close();
    $('#playpanel').classList.remove('open');
    if (view3d) { if (!renderer3d) renderer3d = new TA.Renderer3D(cv3, cv); renderer = renderer3d; } else renderer = renderer2d;
    document.body.classList.toggle('mode3d', renderer.is3d === true);
    renderer.reset();
    game = { mode, sim, opts: opts || {}, last: performance.now(), acc: 0, pubT: 0, inT: 0, hudT: 0, renderer, rewarded: false, lastState: null, lastRound: 0 };
    renderer.onEvent = onGameEvent;
    $('#killfeed').innerHTML = ''; $('#results').classList.remove('open'); $('#esc-menu').classList.remove('open'); $('#prep').classList.remove('open');
    sw = 'm'; cnt = { q: 0, e: 0 };
    show('scr-game');
    resize();
    requestAnimationFrame(loop);
  }

  function exitGame() {
    if (!game) return;
    game.dead = true; game = null;
    $('#results').classList.remove('open'); $('#prep').classList.remove('open'); $('#scoreboard').classList.remove('open'); $('#esc-menu').classList.remove('open');
  }

  function backFromGame() {
    const g = game;
    if (!g) return;
    if (g.mode === 'local') { exitGame(); show('scr-lobby'); return; }
    if (g.mode === 'host' && conn) {
      conn.clearSnap(); conn.updateMeta({ state: 'lobby', cd: 0 });
      // en partida rápida todos vuelven a espectadores para que no empiece otra sola
      if (!conn.meta.custom) for (const id in conn.players) conn.movePlayer(id, 'spec');
    }
    exitGame();
    show(conn ? 'scr-room' : 'scr-lobby');
  }

  function readInput(view) {
    const w = renderer.toWorld(mouse.x, mouse.y);
    let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
    let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
    if (renderer.is3d) { // en 3D, W va hacia donde mira la cámara
      const f = -my, r = mx, y = renderer.yaw;
      mx = Math.cos(y) * f - Math.sin(y) * r; my = Math.sin(y) * f + Math.cos(y) * r;
    }
    const blocked = UI.isOpen() || $('#esc-menu').classList.contains('open');
    const inp = blocked ? { mx: 0, my: 0, ax: w.x, ay: w.y, q: cnt.q, e: cnt.e, sw } :
      { mx, my, ax: Math.round(w.x * 10) / 10, ay: Math.round(w.y * 10) / 10, lmb: mouse.l, rmb: mouse.r, sh: !!(keys.ShiftLeft || keys.ShiftRight), f: !!keys.KeyF, q: cnt.q, e: cnt.e, sw };
    if (view && (view.s === 'PREP_PHASE' || view.s === 'LOADING_ARENA' || view.tr)) { inp.lo = TA.Data.loadout(); inp.lv = TA.Data.levels(); }
    return blocked ? inp : touchInput(inp, view);
  }

  function loop(now) {
    const g = game; if (!g || g.dead) return;
    const dt = Math.min(0.1, (now - g.last) / 1000); g.last = now;
    const myId = TA.Data.get().uid;
    const view0 = g.lastView;
    const inp = readInput(view0);
    if (g.sim) {
      g.sim.setInput(myId, inp);
      g.acc += dt;
      while (g.acc >= 1 / 60) { g.sim.step(1 / 60); g.acc -= 1 / 60; }
      const snap = g.sim.snapshot();
      renderer.push(snap, true);
      if (g.mode === 'host') {
        g.pubT -= dt;
        if (g.pubT <= 0) { g.pubT = 1 / 12; snap.mid = g.opts.mid; conn.publishSnap(JSON.parse(JSON.stringify(snap))); }
      }
      if (g.sim.finished) { setTimeout(backFromGame, 0); }
    } else {
      g.inT -= dt;
      if (g.inT <= 0 && conn) { g.inT = 1 / 15; conn.sendInput(JSON.parse(JSON.stringify(inp))); }
    }
    // dibujar
    const meView = view0 && (view0.p || []).find(p => p.id === myId);
    let localAim = null;
    if (renderer.is3d) localAim = renderer.yaw;
    else if (meView && meView.al && renderer.zoom) { const w = renderer.toWorld(mouse.x, mouse.y); localAim = Math.atan2(w.y - meView.y, w.x - meView.x); }
    const view = renderer.draw(myId, localAim, dt);
    if (view) {
      g.lastView = view;
      const mv = (view.p || []).find(p => p.id === myId) || (view.p || []).find(p => p.al);
      if (mv) {
        TA.Audio.listener(mv.x, mv.y, renderer.is3d ? renderer.yaw : mv.a);
        if (mv.id === myId && mv.al) { // pasos
          if (g.stepPos) { g.stepAcc = (g.stepAcc || 0) + Math.hypot(mv.x - g.stepPos.x, mv.y - g.stepPos.y); if (g.stepAcc > (mv.spr ? 4 : 3.2)) { g.stepAcc = 0; TA.Audio.play(view.map === 'temple' ? 'snowstep' : 'step', 0.8); } }
          g.stepPos = { x: mv.x, y: mv.y };
        }
      }
      g.hudT -= dt;
      if (g.hudT <= 0) { g.hudT = 0.1; hud(view, myId); }
      stateChanges(view, myId);
    } else {
      const g2 = cv.getContext('2d'); g2.fillStyle = '#16131f'; g2.fillRect(0, 0, cv.width, cv.height);
      g2.fillStyle = '#e7c79a'; g2.font = '20px sans-serif'; g2.textAlign = 'center'; g2.fillText('Conectando con el anfitrión…', cv.width / 2, cv.height / 2);
    }
    requestAnimationFrame(loop);
  }

  // ---------------- HUD ----------------
  const STATE_TXT = { LOADING_ARENA: 'CARGANDO ARENA', PREP_PHASE: 'PREPARACIÓN', COMBAT_PHASE: 'COMBATE', SUDDEN_DEATH: 'MUERTE SÚBITA', ROUND_END: 'FIN DE RONDA', MATCH_END: 'FIN DE PARTIDA' };
  const fmt = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  function hud(s, myId) {
    $('#sc-blue').textContent = s.sc ? s.sc.blue : 0; $('#sc-red').textContent = s.sc ? s.sc.red : 0;
    $('#hud-timer').textContent = s.tr ? '∞' : fmt(s.t);
    $('#hud-state').textContent = s.tr ? 'MANIQUÍ DE PRUEBAS — Esc para salir' : (STATE_TXT[s.s] || s.s) + ' · RONDA ' + s.rd + ' · ' + TA.MAPS[s.map].name;
    for (const t of ['blue', 'red']) {
      $('#hud-' + t).innerHTML = (s.p || []).filter(p => p.tm === t && !p.dm).map(p => `<div class="portrait ${p.al ? '' : 'dead'}"><b>${esc(p.n)}</b><div class="hb"><i style="width:${Math.max(0, p.hp / p.mh * 100)}%"></i></div></div>`).join('');
    }
    const p = (s.p || []).find(x => x.id === myId);
    $('#hud-bottom').style.display = p ? '' : 'none';
    if (p) {
      $('#hud-hp').style.width = Math.max(0, p.hp / p.mh * 100) + '%';
      $('#hud-os').style.width = Math.min(100, p.os / p.mh * 100) + '%';
      $('#hud-hptxt').textContent = p.al ? p.hp + ' / ' + p.mh + (p.os ? ' (+' + p.os + ')' : '') : 'ELIMINADO — espectando';
      $('#hud-st').style.width = p.sta + '%'; $('#hud-st').style.background = p.fat ? '#ff5a5a' : p.spr ? '#ffffff' : '#ffd23f';
      const lo = p.lo || {};
      const slot = (key, id, on, sub, cdFrac) => {
        const it = id && I[id];
        return `<div class="slot ${on ? 'on' : ''}"><span class="k">${key}</span><div class="nm" style="color:${it ? it.color : '#888'}">${it ? esc(it.name) : '—'}</div><div class="sub">${sub || ''}</div>${cdFrac > 0 ? `<div class="cdv" style="height:${Math.min(1, cdFrac) * 100}%"></div>` : ''}</div>`;
      };
      const mw = I[lo.melee], rw = I[lo.ranged], de = I[lo.defense], ut = I[lo.utility];
      let rsub = '', rcd = 0;
      if (rw) {
        if (rw.charges) { rsub = '🗡 ' + p.ch + '/' + rw.charges; }
        else if (rw.id === 'Chakram') rsub = p.co ? 'En vuelo' : 'Listo';
        else if (rw.bow) rsub = p.dr > 0 ? (p.dr % 1 > 0.005 && p.dr < 1 ? '' : '') + 'Tensión ' + Math.min(100, Math.round(p.dr * 100)) + '%' : 'Listo';
        else { rsub = p.ld ? 'Cargado' : 'Recargando ' + p.rt + 's'; rcd = p.ld ? 0 : p.rt / (rw.reload || 1); }
      }
      let msub = mw && (mw.dash || mw.lunge) ? (p.cd.x > 0 ? 'Clic der. ' + p.cd.x + 's' : 'Clic der. listo') : mw && mw.block ? 'Clic der. parada' : '';
      $('#hud-slots').innerHTML =
        slot('1', lo.melee, p.ac === 'm', p.bk === 2 ? '¡Parada!' : p.bk ? 'Bloqueando' : msub, p.sw >= 0 && mw ? 1 - p.sw / (mw.wu + mw.ac + mw.rc) : 0) +
        slot('2', lo.ranged, p.ac === 'r', rsub, rcd) +
        slot('F', lo.defense, p.sh, de && de.shield ? 'Escudo ' + p.sd : de ? '+' + (p.mh - 100) + ' HP' : '', 0) +
        slot('E', lo.utility, false, ut ? (ut.passive ? 'Pasiva' : 'Cargas ' + p.ut) : '', 0) +
        `<div class="slot"><span class="k">Q</span><div class="nm">Esquivar</div><div class="sub">${p.cd.d > 0 ? p.cd.d + 's' : 'Listo'}</div>${p.cd.d > 0 ? `<div class="cdv" style="height:${p.cd.d / TA.STAMINA.dashCd * 100}%"></div>` : ''}</div>`;
    }
    if ($('#scoreboard').classList.contains('open')) renderScoreboard(s);
    if ($('#prep').classList.contains('open')) { $('#prep-t').textContent = Math.ceil(s.t); }
  }

  function banner(txt, sub, ms) {
    const b = $('#banner'); b.innerHTML = esc(txt) + (sub ? '<small>' + esc(sub) + '</small>' : '');
    clearTimeout(b._h); b._h = setTimeout(() => b.innerHTML = '', ms || 2200);
  }

  function stateChanges(s, myId) {
    const g = game; if (!g) return;
    if (g.lastState === s.s && g.lastRound === s.rd) return;
    const prev = g.lastState; g.lastState = s.s; g.lastRound = s.rd;
    const p = (s.p || []).find(x => x.id === myId), my = p ? p.tm : null;
    const tn = t => t === 'blue' ? 'AZUL' : 'ROJO';
    if (s.tr) { banner('MANIQUÍ DE PRUEBAS', 'Prueba tus armas. Esc para salir'); return; }
    switch (s.s) {
      case 'LOADING_ARENA': banner(TA.MAPS[s.map].name.toUpperCase(), s.mode + ' · primero a ' + s.rtw + ' rondas', 3000); break;
      case 'PREP_PHASE': banner('RONDA ' + s.rd, 'Preparación: ajusta tus 12 puntos'); if (p) { renderPrep(s); $('#prep').classList.add('open'); } break;
      case 'COMBAT_PHASE': $('#prep').classList.remove('open'); if (UI.tab === 'inventory') UI.close(); banner('¡A LUCHAR!', '', 1200); break;
      case 'SUDDEN_DEATH': banner('MUERTE SÚBITA', 'La tormenta se cierra: 15 de daño/s fuera del anillo'); break;
      case 'ROUND_END': banner(s.rw ? 'RONDA PARA ' + tn(s.rw) : 'EMPATE', (s.sc.blue) + ' - ' + (s.sc.red), 3500); break;
      case 'MATCH_END': matchEnd(s, myId); break;
    }
  }

  function renderPrep(s) {
    if (!s) return;
    const myId = TA.Data.get().uid, p = (s.p || []).find(x => x.id === myId);
    $('#prep-mine').innerHTML = UI.loadoutSummary(TA.Data.loadout(), TA.Data.levels());
    $('#prep-rivals').innerHTML = (s.p || []).filter(x => p && x.tm !== p.tm && !x.dm).map(x =>
      `<div class="rival"><b>${esc(x.n)}</b>: ${TA.SLOTS.map(k => x.lo && x.lo[k] ? esc(I[x.lo[k]].name) : '—').join(' · ')} <span style="color:var(--gold)">(${TA.loadoutPoints(x.lo)} pts)</span></div>`).join('') || '<p class="muted">—</p>';
  }
  $('#prep-edit').onclick = () => { if (document.pointerLockElement) document.exitPointerLock(); setTimeout(() => { $('#esc-menu').classList.remove('open'); UI.open('inventory'); }, 50); };
  $('#prep-hide').onclick = () => $('#prep').classList.remove('open');

  function renderScoreboard(s) {
    const rows = (s.p || []).filter(p => !p.dm).sort((a, b) => a.tm.localeCompare(b.tm) || b.k - a.k)
      .map(p => `<tr class="${p.tm}"><td>${esc(p.n)}${p.b ? ' 🤖' : ''}</td><td>${p.k}</td><td>${p.as}</td><td>${p.de}</td><td>${TA.SLOTS.map(k => p.lo && p.lo[k] ? esc(I[p.lo[k]].name) : '—').join(', ')}</td></tr>`).join('');
    $('#scoreboard').innerHTML = `<div class="sbtable"><h3>Marcador — Azul ${s.sc.blue} : ${s.sc.red} Rojo</h3><table><tr><th>Jugador</th><th>Bajas</th><th>Asist.</th><th>Muertes</th><th>Equipo</th></tr>${rows}</table></div>`;
  }

  // ---------------- SONIDOS DE LA PARTIDA ----------------
  const SHOT_SFX = { ShortBow: 'bow', Javelins: 'throw', Chakram: 'chakram', SparkPistol: 'pistol', Musket: 'musket', Blunderbuss: 'shotgun', Crossbow: 'crossbow', Harpoon: 'harpoon' };
  function gameSound(e) {
    const A = TA.Audio, my = TA.Data.get().uid, view = game && game.lastView;
    const meP = view && (view.p || []).find(p => p.id === my);
    switch (e.k) {
      case 'swing': A.at(e.w === 'BattleAxe' || e.w === 'Scythe' ? 'heavy' : 'swing', e.x, e.y, 0.8); break;
      case 'shot': A.at(SHOT_SFX[e.w] || 'throw', e.x, e.y); break;
      case 'util': if (['Bolas', 'Beehive', 'HealFlask', 'Fireball'].includes(e.w)) A.at('throw', e.x, e.y); else if (e.w !== 'WarHorn') A.at('ui', e.x, e.y); break;
      case 'dmg': if (e.to === my || e.from === my) A.play(e.c ? 'crit' : 'hit', e.to === my ? 1 : 0.8); else A.at(e.s ? 'break' : e.c ? 'crit' : 'hit', e.x, e.y, e.s ? 0.4 : 0.9); break;
      case 'block': A.at('block', e.x, e.y); break;
      case 'parry': A.at('parry', e.x, e.y, 1.2); break;
      case 'boom': A.at('boom', e.x, e.y, 1.2); break;
      case 'heal': A.at('heal', e.x, e.y); break;
      case 'dash': A.at('dash', e.x, e.y, 0.7); break;
      case 'horn': A.at('horn', e.x, e.y, 1.2); break;
      case 'trap': A.at('trap', e.x, e.y); break;
      case 'kill': if (e.killer === my) A.play('kill', 1); else A.at('kill', e.x, e.y, 0.7); break;
      case 'txt': if (/Empalizada destruida|Escudo roto|Trampa rota/.test(e.s || '')) A.at('break', e.x, e.y); break;
      case 'state': if (e.s === 'COMBAT_PHASE' || e.s === 'PREP_PHASE') A.play('bell', e.s === 'COMBAT_PHASE' ? 1 : 0.5); if (e.s === 'SUDDEN_DEATH') A.play('sudden', 1); break;
      case 'match': A.play(meP && meP.tm === e.w ? 'win' : 'lose', 1); break;
    }
  }

  function onGameEvent(e) {
    gameSound(e);
    if (e.k === 'kill') {
      const d = document.createElement('div');
      const c = t => t === 'blue' ? 'b' : 'r';
      d.innerHTML = e.kn ? `<span class="${c(e.kt)}">${esc(e.kn)}</span> ⚔ <span class="${c(e.vt)}">${esc(e.vn)}</span> <small style="color:#aaa">${esc(e.w)}</small>`
        : `<span class="${c(e.vt)}">${esc(e.vn)}</span> <small style="color:#aaa">${esc(e.w || 'murió')}</small>`;
      $('#killfeed').prepend(d);
      setTimeout(() => d.remove(), 6000);
    }
  }

  function matchEnd(s, myId) {
    const g = game;
    const p = (s.p || []).find(x => x.id === myId);
    const won = p && s.mw === p.tm;
    let rew = null;
    const key = 'mid_' + (g.opts.mid || 'local');
    if (p && !g.rewarded && !g.opts.training && sessionStorage.getItem('tribes_rew') !== key) {
      g.rewarded = true;
      if (g.opts.mid) sessionStorage.setItem('tribes_rew', key);
      rew = TA.Data.grantMatchRewards({ won, roundsWon: s.sc[p.tm] || 0, kills: p.k, assists: p.as }, !!g.opts.practice);
    }
    $('#prep').classList.remove('open'); $('#banner').innerHTML = '';
    if (document.pointerLockElement) document.exitPointerLock();
    const cr = rew ? Object.entries(rew.crates).filter(([, n]) => n).map(([k, n]) => n + '× ' + TA.CRATES[k].name).join(', ') : '';
    $('#results').innerHTML = `<div class="card"><h2 style="color:${p ? (won ? '#5fe07a' : '#ff7070') : '#e7c79a'}">${p ? (won ? '¡VICTORIA!' : 'DERROTA') : (s.mw === 'blue' ? 'GANA AZUL' : 'GANA ROJO')}</h2>
      <div style="font-size:22px;font-weight:900"><span style="color:#6fa8ff">${s.sc.blue}</span> - <span style="color:#ff7070">${s.sc.red}</span></div>
      ${rew ? `<div class="rew"><div>+${rew.xp} XP</div><div>+${rew.coins} 🪙</div></div><p>📦 ${cr}</p>${rew.levelUps.length ? `<p style="color:var(--gold);font-weight:800">¡Subes a nivel ${rew.levelUps[rew.levelUps.length - 1]}!</p>` : ''}${g.opts.practice ? '<p class="muted">Práctica: media recompensa.</p>' : ''}` : ''}
      ${p ? `<p class="muted">Bajas ${p.k} · Asistencias ${p.as} · Muertes ${p.de}</p>` : ''}
      <p class="muted">Volviendo al lobby…</p></div>`;
    $('#results').classList.add('open');
  }

  // ---------------- CONTROLES TÁCTILES ----------------
  const touch = { on: false, mx: 0, my: 0, aimX: 0, aimY: 0, aiming: false, fire: false, rmb: false, f: false, sh: false };
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) { document.body.classList.add('is-touch'); }
  function joy(el, cb) {
    const knob = el.querySelector('i'); let id = null;
    const upd = t => {
      const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      let dx = (t.clientX - cx) / (r.width / 2), dy = (t.clientY - cy) / (r.height / 2); const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      knob.style.transform = `translate(${dx * 45}px,${dy * 45}px)`; cb(dx, dy, true);
    };
    el.addEventListener('touchstart', e => { e.preventDefault(); touch.on = true; const t = e.changedTouches[0]; id = t.identifier; upd(t); }, { passive: false });
    el.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === id) upd(t); }, { passive: false });
    const end = e => { for (const t of e.changedTouches) if (t.identifier === id) { id = null; knob.style.transform = ''; cb(0, 0, false); } };
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  }
  joy($('#joy-move'), (x, y) => { touch.mx = x; touch.my = y; });
  joy($('#joy-aim'), (x, y, down) => { if (down && Math.hypot(x, y) > 0.2) { touch.aimX = x; touch.aimY = y; touch.aiming = true; } touch.fire = down && Math.hypot(x, y) > 0.55; });
  document.querySelectorAll('.tbtns button').forEach(b => {
    const k = b.dataset.t;
    b.addEventListener('touchstart', e => {
      e.preventDefault(); touch.on = true;
      if (k === 'q') cnt.q++; else if (k === 'e') cnt.e++; else if (k === 'sw') sw = sw === 'm' ? 'r' : 'm';
      else if (b.dataset.toggle) { touch[k] = !touch[k]; b.classList.toggle('on', touch[k]); }
      else touch[k] = true;
    }, { passive: false });
    b.addEventListener('touchend', e => { e.preventDefault(); if (b.dataset.hold) touch[k] = false; }, { passive: false });
  });
  function touchInput(inp, view) {
    if (!touch.on) return inp;
    const me = view && (view.p || []).find(p => p.id === TA.Data.get().uid);
    if (renderer.is3d) { // 3D: joystick izq. mueve según la cámara; el derecho gira y dispara
      const y = renderer.yaw, f = -touch.my, r = touch.mx;
      inp.mx = Math.cos(y) * f - Math.sin(y) * r; inp.my = Math.sin(y) * f + Math.cos(y) * r;
      const now = performance.now(), dt = Math.min(0.05, (now - (touch.lastT || now)) / 1000); touch.lastT = now;
      if (touch.aiming && Math.abs(touch.aimX) > 0.15) renderer.yaw += touch.aimX * 2.6 * dt;
      const w = renderer.toWorld(); inp.ax = w.x; inp.ay = w.y;
      inp.lmb = touch.fire; inp.rmb = touch.rmb; inp.f = touch.f; inp.sh = touch.sh;
      return inp;
    }
    inp.mx = touch.mx; inp.my = touch.my;
    if (me) { const ax = touch.aiming ? touch.aimX : touch.mx, ay = touch.aiming ? touch.aimY : touch.my; if (Math.hypot(ax, ay) > 0.1) { inp.ax = me.x + ax * 25; inp.ay = me.y + ay * 25; } else if (inp.ax == null) { inp.ax = me.x + 1; inp.ay = me.y; } }
    inp.lmb = touch.fire; inp.rmb = touch.rmb; inp.f = touch.f; inp.sh = touch.sh;
    return inp;
  }

  // ---------------- CONTROLES ----------------
  function resize() { cv.width = innerWidth; cv.height = innerHeight; }
  // ratón capturado en 3D (pointer lock)
  let lastUnlock = 0;
  cv.addEventListener('click', () => { if (game && renderer.is3d && !document.pointerLockElement && !UI.isOpen() && !$('#esc-menu').classList.contains('open') && !$('#results').classList.contains('open')) cv.requestPointerLock && cv.requestPointerLock(); });
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === cv;
    if (renderer3d) renderer3d.locked = locked;
    if (!locked && game && renderer.is3d) { lastUnlock = performance.now(); mouse.l = mouse.r = false; if (!UI.isOpen() && !$('#results').classList.contains('open')) $('#esc-menu').classList.add('open'); }
  });
  document.addEventListener('mousemove', e => {
    if (!game || !renderer.is3d || document.pointerLockElement !== cv) return;
    renderer.yaw += e.movementX * 0.0025 * mouseSens;
    renderer.pitch = Math.max(-0.15, Math.min(1.1, renderer.pitch + e.movementY * 0.002 * mouseSens));
  });
  addEventListener('resize', resize);
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (!game) {
      if (e.code === 'Digit1') UI.open('inventory'); if (e.code === 'Digit2') UI.open('crates'); if (e.code === 'Digit3') UI.open('levels');
      if (e.code === 'Escape') UI.close();
      return;
    }
    if (e.code === 'Escape') {
      e.preventDefault();
      if (performance.now() - lastUnlock < 400) return; // el navegador ya soltó el ratón y abrió el menú
      if (UI.isOpen()) UI.close();
      else $('#esc-menu').classList.toggle('open');
      return;
    }
    if (e.code === 'Tab') { e.preventDefault(); $('#scoreboard').classList.add('open'); renderScoreboard(game.lastView || {}); return; }
    keys[e.code] = true;
    if (e.repeat) return;
    if (e.code === 'Digit1') sw = 'm';
    if (e.code === 'Digit2') sw = 'r';
    if (e.code === 'KeyQ') cnt.q++;
    if (e.code === 'KeyE') cnt.e++;
    if (e.code === 'KeyI' && game.lastView && (game.lastView.s === 'PREP_PHASE' || game.lastView.tr)) { if (document.pointerLockElement) document.exitPointerLock(); setTimeout(() => { $('#esc-menu').classList.remove('open'); UI.open('inventory'); }, 50); }
  });
  addEventListener('keyup', e => { keys[e.code] = false; if (e.code === 'Tab') $('#scoreboard').classList.remove('open'); });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.l = mouse.r = false; });
  cv.addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
  cv.addEventListener('mousedown', e => { if (e.button === 0) mouse.l = true; if (e.button === 2) mouse.r = true; });
  addEventListener('mouseup', e => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; });
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => { sw = sw === 'm' ? 'r' : 'm'; }, { passive: true });
  $('#esc-resume').onclick = () => { $('#esc-menu').classList.remove('open'); if (renderer.is3d && cv.requestPointerLock) cv.requestPointerLock(); };
  $('#esc-leave').onclick = async () => {
    const g = game; if (!g) return;
    if (g.mode === 'local') { exitGame(); show('scr-lobby'); return; }
    await leaveRoom();
  };

  applyView();
  TA.Audio.music(true);
  TA.debugGame = () => game;
  TA.debugLobby = () => lobby; // para depurar desde la consola
  addEventListener('beforeunload', () => { if (conn) conn.leave(); });
})();
