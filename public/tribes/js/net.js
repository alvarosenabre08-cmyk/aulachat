// ============================================================
// TRIBES ARENA — Red (Firebase Realtime Database)
// Modelo: el ANFITRIÓN de la sala ejecuta la simulación (autoritativo) y publica "snap";
// los demás solo envían sus controles a "inputs/<uid>".
// Rutas: tribes/rooms/<roomId>/{meta, players, inputs, snap}
// ============================================================
TA.Net = (function () {
  let db = null, ok = false, user = null, authKnown = false;
  const authListeners = [];
  const ROOT = 'tribes';

  function init() {
    try {
      const cfg = window.TA_FIREBASE_CONFIG;
      if (!cfg || !cfg.databaseURL || /PEGA|TU_/.test(cfg.apiKey || '') || !window.firebase) return false;
      const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(cfg);
      db = app.database();
      ok = true;
      // Usa la misma sesión de AulaChat (mismo dominio): las reglas exigen estar identificado
      if (firebase.auth) firebase.auth().onAuthStateChanged(u => { user = u; authKnown = true; authListeners.forEach(f => f(!!u)); });
      else { authKnown = true; user = { uid: 'anon' }; }
    } catch (e) { console.warn('Firebase no disponible:', e); ok = false; }
    return ok;
  }
  const online = () => ok && !!user;
  const configured = () => ok;
  const onAuth = f => { authListeners.push(f); if (authKnown) f(!!user); };
  const ref = p => db.ref(ROOT + '/' + p);
  const now = () => firebase.database.ServerValue.TIMESTAMP;

  // ---------- Perfil en la nube (opcional) ----------
  let saveTimer = null;
  function saveProfile(p) {
    if (!ok || !p || !p.uid) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => ref('profiles/' + p.uid).set(JSON.parse(JSON.stringify(p))).catch(() => {}), 1500);
  }

  // ---------- Salas ----------
  function maxPerTeam(mode) { return TA.MODES[mode] || 3; }

  async function createRoom(opts, me) {
    const r = ref('rooms').push();
    const meta = {
      name: (opts.name || (me.name + ' — ' + opts.mode)).slice(0, 30), mode: opts.mode, custom: !!opts.custom,
      pw: opts.pw || '', locked: !!opts.pw, map: opts.map || 'random', rtw: opts.rtw || 3, rtime: opts.rtime || TA.TIMES.combat,
      sd: opts.sd !== false, bots: !!opts.bots, host: me.uid, hostName: me.name, state: 'lobby', created: now(), cd: 0,
    };
    await r.set({ meta, players: { [me.uid]: { name: me.name, team: 'spec', lo: me.lo, lv: me.lv, at: now() } } });
    return r.key;
  }

  async function listRooms() {
    const s = await ref('rooms').orderByChild('meta/created').limitToLast(60).once('value');
    const out = [];
    s.forEach(c => {
      const v = c.val(); if (!v || !v.meta) return;
      const n = v.players ? Object.keys(v.players).length : 0;
      if (n === 0) { if (Date.now() - (v.meta.created || 0) > 120000) c.ref.remove(); return; }
      out.push({ id: c.key, meta: v.meta, count: n, players: v.players });
    });
    return out.reverse();
  }

  async function quickMatch(mode, me) {
    const rooms = await listRooms();
    const cap = maxPerTeam(mode) * 2;
    const r = rooms.find(x => !x.meta.custom && x.meta.mode === mode && x.meta.state === 'lobby' && x.count < cap);
    if (r) return r.id;
    return createRoom({ mode, custom: false, name: 'Partida rápida ' + mode }, me);
  }

  // ---------- Conexión a una sala ----------
  // Devuelve un objeto con helpers y callbacks
  function joinRoom(roomId, me, handlers) {
    const room = ref('rooms/' + roomId);
    const pRef = room.child('players/' + me.uid);
    const iRef = room.child('inputs/' + me.uid);
    pRef.onDisconnect().remove();
    iRef.onDisconnect().remove();
    const existing = {};
    const subs = [];
    const on = (r, ev, f) => { r.on(ev, f); subs.push(() => r.off(ev, f)); };

    const conn = {
      id: roomId, meta: null, players: {}, snap: null,
      async enter(pw) {
        const m = (await room.child('meta').once('value')).val();
        if (!m) throw new Error('La sala ya no existe');
        if (m.pw && m.pw !== pw && m.host !== me.uid) throw new Error('Contraseña incorrecta');
        const cur = (await pRef.once('value')).val();
        if (!cur) await pRef.set({ name: me.name, team: 'spec', lo: me.lo, lv: me.lv, at: now() });
      },
      setTeam(team) {
        const cap = maxPerTeam(conn.meta.mode);
        if (team !== 'spec') {
          const n = Object.values(conn.players).filter(p => p.team === team).length;
          if (n >= cap) return false;
        }
        pRef.update({ team });
        return true;
      },
      setLoadout(lo, lv) { pRef.update({ lo, lv }); },
      sendInput(inp) { iRef.set(inp); },
      // ---- solo anfitrión ----
      isHost() { return conn.meta && conn.meta.host === me.uid; },
      updateMeta(m) { if (conn.isHost()) room.child('meta').update(m); },
      addBot(team) {
        const cap = maxPerTeam(conn.meta.mode);
        if (Object.values(conn.players).filter(p => p.team === team).length >= cap) return;
        const id = 'bot_' + Math.random().toString(36).slice(2, 7);
        const name = 'Bot ' + TA.BOT_NAMES[Math.floor(Math.random() * TA.BOT_NAMES.length)];
        room.child('players/' + id).set({ name, team, bot: true, at: now() });
      },
      kick(id) { if (conn.isHost()) { room.child('players/' + id).remove(); room.child('kicked/' + id).set(true); } },
      movePlayer(id, team) { if (conn.isHost()) room.child('players/' + id + '/team').set(team); },
      publishSnap(s) { room.child('snap').set(s); },
      clearSnap() { room.child('snap').remove(); room.child('inputs').remove(); },
      onInputs(f) { on(room.child('inputs'), 'value', s => f(s.val() || {})); },
      async leave() {
        subs.forEach(u => u()); subs.length = 0;
        await pRef.remove(); await iRef.remove();
        pRef.onDisconnect().cancel(); iRef.onDisconnect().cancel();
        // si era el anfitrión, pasa el mando a otro humano o borra la sala
        const v = (await room.once('value')).val();
        if (!v) return;
        const humans = Object.entries(v.players || {}).filter(([id, p]) => !p.bot);
        if (!humans.length) room.remove();
        else if (v.meta && v.meta.host === me.uid) room.child('meta').update({ host: humans[0][0], hostName: humans[0][1].name, state: 'lobby', cd: 0 });
      },
    };

    on(room.child('meta'), 'value', s => {
      conn.meta = s.val();
      if (!conn.meta) { handlers.onClosed && handlers.onClosed(); return; }
      handlers.onMeta && handlers.onMeta(conn.meta);
    });
    on(room.child('players'), 'value', s => {
      conn.players = s.val() || {};
      // migración de anfitrión si el anfitrión se desconectó
      if (conn.meta && !conn.players[conn.meta.host]) {
        const humans = Object.keys(conn.players).filter(id => !conn.players[id].bot).sort();
        if (humans[0] === me.uid) room.child('meta').update({ host: me.uid, hostName: me.name, state: 'lobby', cd: 0 });
      }
      handlers.onPlayers && handlers.onPlayers(conn.players);
    });
    on(room.child('snap'), 'value', s => { conn.snap = s.val(); handlers.onSnap && handlers.onSnap(conn.snap); });
    on(room.child('kicked/' + me.uid), 'value', s => { if (s.val()) { room.child('kicked/' + me.uid).remove(); handlers.onKicked && handlers.onKicked(); } });
    return conn;
  }

  return { init, online, configured, onAuth, saveProfile, createRoom, listRooms, quickMatch, joinRoom, maxPerTeam };
})();
