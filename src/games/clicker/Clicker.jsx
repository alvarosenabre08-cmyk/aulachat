import { useEffect, useRef, useState } from 'react';
import { get, onValue, ref as rref, runTransaction, serverTimestamp, set as rset } from 'firebase/database';
import { rtdb } from '../../firebase';
import { ACHIEVEMENTS, BUILDINGS, CHALLENGE_BY_ID, EVENTS, RARITY, fmt, fmtTime, setNotation } from './data';
import * as E from './engine';
import { sfx } from './sound';
import {
  AchievementsView, AscensionView, Badge, ChallengesView, OptionsView, RankingView, RebirthView, StatsView, UpgradesView,
} from './Views';

/* Clicker de la sala (tema estudiante).
   Realtime Database:
     clicker/{sala}/{clave}/save/{uid} → tu partida (solo tú la lees)
     clicker/{sala}/{clave}/lb/{uid}   → clasificación (lo ve toda la sala)
 */

const MAX_CPS = 15; // tope anti-autoclicker
const SAVE_MS = 15000;
const SLOT_MS = 15 * 60 * 1000;
const hash = (str) => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// Evento sorpresa activo: sale solo, al azar (igual para toda la sala, sin escribir nada en la base de datos)
function activeEvent(roomId, now) {
  for (const slot of [Math.floor(now / SLOT_MS), Math.floor(now / SLOT_MS) - 1]) {
    const h = hash(`${roomId}:${slot}`);
    if (h % 3 === 0) continue;
    const type = ['click8', 'prod2', 'lluvia'][(h >>> 4) % 3];
    const start = slot * SLOT_MS + ((h >>> 8) % 10) * 60000;
    const end = start + EVENTS[type].ms;
    if (now >= start && now < end) return { type, start, end, key: `${type}-${start}`, auto: true };
  }
  return null;
}

// Siguiente evento automático (para enseñar cuánto falta)
function nextEvent(roomId, now) {
  const first = Math.floor(now / SLOT_MS);
  for (let slot = first; slot < first + 12; slot++) {
    const h = hash(`${roomId}:${slot}`);
    if (h % 3 === 0) continue;
    const start = slot * SLOT_MS + ((h >>> 8) % 10) * 60000;
    if (start > now) return { type: ['click8', 'prod2', 'lluvia'][(h >>> 4) % 3], start };
  }
  return null;
}

const TABS = [
  ['juego', '🏗️', 'Tienda'], ['mejoras', '⬆️', 'Mejoras'], ['logros', '🏆', 'Logros'], ['stats', '📊', 'Estadísticas'],
  ['ascension', '🎓', 'Ascensión'], ['renacer', '🌅', 'Renacimiento'], ['desafios', '⚔️', 'Desafíos'], ['ranking', '🥇', 'Ranking'], ['opciones', '⚙️', 'Opciones'],
];

export default function Clicker({ roomId, keyHash, uid, name }) {
  const base = `clicker/${roomId}/${keyHash}`;
  const S = useRef(E.newState());
  const C = useRef(null);
  const [loaded, setLoaded] = useState(false);
  const [, setFrame] = useState(0);
  const [tab, setTab] = useState('juego');
  const [board, setBoard] = useState([]);
  const [joined, setJoined] = useState(() => { try { return JSON.parse(localStorage.getItem('aulachat.clicker.joined') || '{}'); } catch { return {}; } });
  const [floats, setFloats] = useState([]);
  const [parts, setParts] = useState([]);
  const [drops, setDrops] = useState([]);
  const [golden, setGolden] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [welcome, setWelcome] = useState(null);
  const [confirming, setConfirming] = useState(null); // { kind, arg }
  const [buyN, setBuyN] = useState(1);
  const [lastSave, setLastSave] = useState(0);
  const [mobilePane, setMobilePane] = useState('click');
  const clickTimes = useRef([]);
  const combo = useRef({ v: 0, last: 0 });
  const lastClickAt = useRef(Date.now());
  const titleClicks = useRef(0);
  const bookRef = useRef(null);
  const saveTimer = useRef(null);
  const ok = useRef(false); // ya cargado (para no pisar la partida con una vacía)

  const s = S.current;
  const now = Date.now();
  const ev = activeEvent(roomId, now);
  const inEv = !!(ev && joined[ev.key]) && s.challenge?.id !== 'ch8';
  const envRef = useRef({});
  envRef.current = { roomEvent: inEv ? ev.type : null, combo: combo.current.v, now };
  setNotation(s.opts.notation);

  const recalc = () => { C.current = E.compute(S.current, { ...envRef.current, now: Date.now() }); return C.current; };
  if (!C.current) recalc();
  const c = C.current;
  const rerender = () => setFrame((x) => (x + 1) % 1e9);

  /* ---------- avisos ---------- */
  const toast = (t) => {
    const id = Math.random();
    setToasts((l) => [...l.slice(-4), { id, ...t }]);
    setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), t.ms || 4500);
  };
  const play = (k) => { if (S.current.opts.sound) sfx[k]?.(); };

  /* ---------- guardar ----------
     Con una transacción: si en la nube hay una partida más avanzada (por ejemplo, de otra pestaña
     o del móvil), no se pisa: se carga esa. Así una copia vieja nunca borra el progreso. */
  const adopt = (raw) => {
    const st = E.loadState(raw);
    st.epoch = Number(raw.e) || 0;
    E.applyOffline(st);
    S.current = st;
    recalc();
    rerender();
    toast({ icon: '🔄', title: 'Partida actualizada', text: 'Había una partida más avanzada guardada (¿tienes el Clicker abierto en otro sitio?). Se ha cargado esa.', ms: 6000 });
  };
  const save = () => {
    if (!rtdb || !ok.current) return;
    const st = S.current;
    st.savedAt = Date.now();
    const payload = { v: E.SAVE_VERSION, t: st.allTotal, e: st.epoch || 0, st: E.serialize(st) };
    runTransaction(rref(rtdb, `${base}/save/${uid}`), (cur) => (E.remoteIsNewer(cur, st) ? undefined : payload), { applyLocally: false })
      .then((res) => {
        if (!res.committed) { const raw = res.snapshot.val(); if (raw && E.remoteIsNewer(raw, S.current)) adopt(raw); return; }
        writeLb();
      })
      .catch(() => {});
  };
  const writeLb = () => {
    const st = S.current;
    const cc = C.current || recalc();
    rset(rref(rtdb, `${base}/lb/${uid}`), {
      n: name.slice(0, 24), t: Math.floor(st.allTotal), e: st.epoch || 0, r: Math.round(cc.ppsNoTemp * 10) / 10, at: serverTimestamp(),
      a: Object.keys(st.ach).length, sh: st.showcase.slice(0, 3), p: st.prestige.level, asc: st.prestige.ascensions,
      rb: st.rebirth.count, ch: Object.keys(st.chDone).length,
    }).catch(() => {});
    setLastSave(Date.now());
  };
  const saveSoon = () => { clearTimeout(saveTimer.current); saveTimer.current = setTimeout(save, 2000); };

  // Ejecuta una acción del juego, recalcula y guarda
  const act = (fn, { save: when = 'soon', sound } = {}) => {
    const r = fn(S.current, C.current);
    recalc();
    if (r !== false && r !== 0 && r !== null && sound) play(sound);
    if (when === 'now') save(); else saveSoon();
    rerender();
    return r;
  };

  /* ---------- cargar ---------- */
  useEffect(() => {
    if (!rtdb) return;
    get(rref(rtdb, `${base}/save/${uid}`)).then((snap) => {
      const st = E.loadState(snap.val());
      st.epoch = Number(snap.val()?.e) || 0;
      S.current = st;
      const off = snap.val() ? E.applyOffline(st) : null;
      ok.current = true;
      recalc();
      E.checkAchievements(st, C.current);
      recalc();
      if (off && off.gained > 0 && off.ms >= 60e3) setWelcome(off);
      setLoaded(true);
      save();
    }).catch(() => { ok.current = true; setLoaded(true); });
  }, [base, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rtdb) return undefined;
    const off1 = onValue(rref(rtdb, `${base}/lb`), (snap) => setBoard(Object.entries(snap.val() || {}).map(([id, x]) => ({ id, ...x }))), () => {});
    return () => { off1(); };
  }, [base]);

  /* ---------- bucle principal ---------- */
  useEffect(() => {
    if (!loaded) return undefined;
    let last = Date.now();
    let slow = 0;
    const t = setInterval(() => {
      const n = Date.now();
      const dt = (n - last) / 1000; // con la pestaña en segundo plano también cuenta (el juego produce cerrado)
      last = n;
      const st = S.current;
      // la racha de clicks se enfría
      if (n - combo.current.last > 1000) combo.current.v = Math.max(0, combo.current.v - dt * 0.5);
      E.tick(st, C.current, Math.min(dt, 3600));
      slow += dt;
      if (slow >= 1) {
        slow = 0;
        st.buffs = st.buffs.filter((b) => b.until > n);
        recalc();
        // desafíos
        const res = E.checkChallenge(st, n);
        if (res?.done) { toast({ icon: res.done.icon, title: '¡Desafío completado!', text: `${res.done.name}: ${res.done.reward}`, ms: 7000 }); play('achievement'); save(); }
        if (res?.failed) toast({ icon: '⌛', title: 'Desafío fallido', text: `Se acabó el tiempo de «${res.failed.name}»` });
        // logros secretos que dependen del momento
        if (n - lastClickAt.current > 10 * 60e3) st.flags.idle10 = true;
        if (new Date().getHours() === 3) st.flags.night = true;
        const fresh = E.checkAchievements(st, C.current, n);
        if (fresh.length) {
          fresh.slice(0, 3).forEach((a) => toast({ icon: a.icon, title: `Logro: ${a.name}`, text: a.desc, rare: a.rare }));
          if (fresh.length > 3) toast({ icon: '🏆', title: `+${fresh.length - 3} logros más`, text: 'Míralos en la pestaña Logros' });
          play('achievement'); recalc(); saveSoon();
        }
      }
      rerender();
    }, 100);
    return () => clearInterval(t);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // recalcular cuando cambian los eventos de la sala
  useEffect(() => { recalc(); }, [joined, ev?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!loaded) return undefined;
    const t = setInterval(save, SAVE_MS);
    const onHide = () => { if (document.hidden) save(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', save);
    return () => { clearInterval(t); clearTimeout(saveTimer.current); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('beforeunload', save); save(); };
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- click ---------- */
  function onBook(e) {
    if (!loaded || !e.isTrusted) return;
    const t = performance.now();
    const ct = clickTimes.current;
    while (ct.length && t - ct[0] > 1000) ct.shift();
    if (ct.length >= MAX_CPS) return;
    ct.push(t);
    lastClickAt.current = Date.now();
    const cb = combo.current;
    if (c.comboOn) { cb.v = Date.now() - cb.last < 1000 ? Math.min(1, cb.v + 0.02) : cb.v; cb.last = Date.now(); if (cb.v >= 1) S.current.flags.combo = true; }
    envRef.current.combo = cb.v;
    const cc = recalc();
    const crit = Math.random() < 0.05;
    const v = E.doClick(S.current, cc, crit);
    const r = bookRef.current.getBoundingClientRect();
    const x = (e.clientX || r.left + r.width / 2) - r.left;
    const y = (e.clientY || r.top + r.height / 2) - r.top;
    const id = Math.random();
    setFloats((f) => [...f.slice(-20), { id, x, y, text: v ? `${crit ? '¡CRÍTICO! ' : ''}+${fmt(v)}` : 'Sin manos 🙌', crit }]);
    setTimeout(() => setFloats((f) => f.filter((z) => z.id !== id)), 900);
    if (S.current.opts.particles !== false) {
      const ps = Array.from({ length: crit ? 10 : 5 }, () => ({ id: Math.random(), x, y, dx: (Math.random() - 0.5) * 160, dy: -40 - Math.random() * 100, e: ['📄', '✨', '✏️', '⭐'][Math.floor(Math.random() * 4)] }));
      setParts((p) => [...p.slice(-40), ...ps]);
      setTimeout(() => setParts((p) => p.filter((z) => !ps.includes(z))), 800);
    }
    bookRef.current.classList.remove('bump'); void bookRef.current.offsetWidth; bookRef.current.classList.add('bump');
    play('click');
    rerender();
  }

  /* ---------- eventos de la sala ---------- */
  function join() {
    if (!ev) return;
    const next = { ...joined, [ev.key]: true };
    for (const k of Object.keys(next)) { const st = Number(k.split('-')[1]); if (st && Date.now() - st > 3600e3) delete next[k]; }
    setJoined(next);
    try { localStorage.setItem('aulachat.clicker.joined', JSON.stringify(next)); } catch { /* nada */ }
    act((st) => { st.eventsJoined += 1; });
  }

  useEffect(() => {
    if (!(inEv && ev.type === 'lluvia')) { setDrops([]); return undefined; }
    const t = setInterval(() => {
      const id = Math.random();
      setDrops((d) => [...d.slice(-12), { id, x: 5 + Math.random() * 85 }]);
      setTimeout(() => setDrops((d) => d.filter((z) => z.id !== id)), 4200);
    }, 1300);
    return () => clearInterval(t);
  }, [inEv, ev?.type]);
  function catchDrop(d, e) {
    if (!e.isTrusted) return;
    const v = E.dropValue(C.current);
    act((st) => { E.earn(st, v); st.drops += 1; });
    setDrops((x) => x.filter((z) => z.id !== d.id));
    toast({ icon: '📝', title: '¡Aprobado!', text: `+${fmt(v)}`, ms: 1500 });
  }

  /* ---------- estrella dorada ---------- */
  useEffect(() => {
    if (!loaded) return undefined;
    let t1; let t2;
    const schedule = () => {
      const freq = C.current?.gFreq || 1;
      t1 = setTimeout(() => {
        if (C.current?.noGolden) { schedule(); return; }
        setGolden({ x: 8 + Math.random() * 80, y: 10 + Math.random() * 70 });
        t2 = setTimeout(() => { setGolden(null); schedule(); }, 13000);
      }, ((120 + Math.random() * 180) * 1000) / freq);
    };
    schedule();
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [loaded]);
  function catchGolden(e) {
    if (!e.isTrusted) return;
    setGolden(null);
    const g = E.pickGolden(S.current);
    const text = act((st, cc) => E.applyGolden(st, cc, g), { save: 'now', sound: 'golden' });
    toast({ icon: '⭐', title: 'Estrella dorada', text, ms: 5000 });
  }

  /* ---------- acciones grandes con confirmación ---------- */
  function doConfirm() {
    const { kind, arg } = confirming;
    setConfirming(null);
    if (kind === 'ascend') {
      const g = act((st, cc) => E.ascend(st, cc), { save: 'now', sound: 'ascend' });
      if (g) { toast({ icon: '🎓', title: '¡Has ascendido!', text: `+${fmt(g)} niveles de prestigio y Matrículas`, ms: 6000 }); setTab('ascension'); }
    } else if (kind === 'rebirth') {
      const w = act((st) => E.rebirth(st), { save: 'now', sound: 'ascend' });
      if (w) { toast({ icon: '🌅', title: '¡Has renacido!', text: `Etapa ${S.current.rebirth.count + 1} · +${w} Sabiduría`, ms: 7000 }); setTab('renacer'); }
    } else if (kind === 'challenge') {
      act((st, cc) => E.startChallenge(st, cc, arg), { save: 'now' });
      setTab('juego');
    } else if (kind === 'reset') {
      const epoch = (S.current.epoch || 0) + 1;
      S.current = E.newState();
      S.current.epoch = epoch;
      recalc(); save(); rerender(); setTab('juego');
    }
  }

  /* ---------- ranking ---------- */
  const ranking = (() => {
    const list = board.map((x) => (x.id === uid ? {
      ...x, t: s.allTotal, r: c.ppsNoTemp, n: name, a: Object.keys(s.ach).length, sh: s.showcase, p: s.prestige.level, rb: s.rebirth.count,
    } : x));
    if (!list.some((x) => x.id === uid) && loaded) list.push({ id: uid, n: name, t: s.allTotal, r: c.ppsNoTemp, a: Object.keys(s.ach).length, sh: s.showcase, at: Date.now() });
    return list.sort((x, y) => (y.t || 0) - (x.t || 0)).slice(0, 50);
  })();

  if (!rtdb) return <div className="pk-center muted">El clicker necesita la Realtime Database configurada.</div>;
  if (!loaded) return <div className="pk-center muted">Cargando tu partida…</div>;

  const ch = s.challenge && CHALLENGE_BY_ID[s.challenge.id];
  const avail = E.availableUpgrades(s, c);
  const lastOwned = BUILDINGS.reduce((m, b, i) => ((s.b[b.id] || 0) > 0 ? i : m), -1);
  const shown = BUILDINGS.slice(0, Math.max(2, lastOwned + 3));
  const gain = E.prestigeGain(s, c);
  const myPos = ranking.findIndex((r) => r.id === uid);

  return (
    <div className="ck2">
      {/* menú superior */}
      <nav className="ck-menu">
        <span className="ck-title" onClick={() => { titleClicks.current += 1; if (titleClicks.current >= 10) act((st) => { st.flags.title = true; }); }}>📚</span>
        {TABS.map(([k, icon, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>
            <span>{icon}</span><span className="ck-menu-label">{label}</span>
            {k === 'mejoras' && avail.some((u) => s.score >= E.upgradeCost(c, u)) && <i className="ck-dot" />}
            {k === 'ascension' && gain >= Math.max(1, s.prestige.level) && <i className="ck-dot gold" />}
            {k === 'renacer' && E.canRebirth(s) && <i className="ck-dot gold" />}
          </button>
        ))}
        <span className="spacer" />
        <span className="ck-saved muted" title="Se guarda solo en la nube">💾 {lastSave ? `hace ${fmtTime(Date.now() - lastSave)}` : '…'}</span>
      </nav>

      {ch && (
        <div className="ck-challenge-bar">
          <span>{ch.icon} Desafío «{ch.name}»: {ch.desc} Objetivo {fmt(ch.goal)}</span>
          <div className="ck-bar small"><i style={{ width: `${Math.min(100, (s.runTotal / ch.goal) * 100)}%` }} /></div>
          {ch.limitMs && <span className="muted">{fmtTime(ch.limitMs - (Date.now() - s.challenge.start))}</span>}
          <button className="btn small ghost danger" onClick={() => act((st) => E.abandonChallenge(st), { save: 'now' })}>Abandonar</button>
        </div>
      )}

      {tab === 'juego' ? (
        <div className={`ck-main pane-${mobilePane}`}>
          {/* panel izquierdo */}
          <aside className="ck-side">
            <div className="ck-side-block">
              <div className="ck-side-title">Producción</div>
              <div className="ck-kv"><span>Por segundo</span><b>{fmt(c.pps)}</b></div>
              <div className="ck-kv"><span>Por click</span><b>{fmt(c.click)}</b></div>
              <div className="ck-kv"><span>Multiplicador</span><b>×{fmt(c.permanent * c.temp.reduce((a, x) => a * x.m, 1), 2)}</b></div>
              <div className="ck-kv"><span>Edificios</span><b>{fmt(c.buildings)}</b></div>
              <div className="ck-kv"><span>Logros</span><b>{Object.keys(s.ach).length}/{ACHIEVEMENTS.length}</b></div>
            </div>
            {(c.temp.length > 0 || c.buffs.length > 0) && (
              <div className="ck-side-block">
                <div className="ck-side-title">Bonus activos</div>
                {c.temp.map((t) => <div key={t.label} className="ck-buff">🔥 {t.label} ×{t.m}</div>)}
                {c.buffs.filter((b) => b.id !== 'frenesi').map((b) => (
                  <div key={b.id} className="ck-buff">⭐ {b.id === 'clickfest' ? 'Inspiración: clicks ×20' : `Edificio inspirado: ${BUILDINGS.find((x) => x.id === b.building)?.icon}`} · {Math.ceil((b.until - Date.now()) / 1000)} s</div>
                ))}
              </div>
            )}
            <div className="ck-side-block">
              <div className="ck-side-title">Mejoras disponibles <button className="ck-link" onClick={() => setTab('mejoras')}>ver todas ›</button></div>
              {avail.length === 0 ? <p className="muted small">Compra edificios para desbloquear mejoras.</p> : (
                <div className="ck-upgrid">
                  {avail.slice(0, 24).map((u) => {
                    const cost = E.upgradeCost(c, u);
                    const can = s.score >= cost && c.rule !== 'noupgrades';
                    return (
                      <button key={u.id} className={`ck-up ${can ? 'can' : ''}`} title={`${u.name}\n${u.desc}\nPrecio: ${fmt(cost)}`}
                        onClick={() => act((st, cc) => E.buyUpgrade(st, cc, u), { sound: 'buy' })}>{u.icon}</button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="ck-side-block">
              <div className="ck-side-title">Accesos</div>
              <button className="ck-access" onClick={() => setTab('ascension')}>🎓 Ascensión <b>{gain > 0 ? `+${fmt(gain)} ⭐` : ''}</b></button>
              <button className="ck-access" onClick={() => setTab('renacer')}>🌅 Renacimiento <b>{E.canRebirth(s) ? '¡listo!' : `${fmt(s.prestige.level)}/${fmt(E.rebirthNeed(s))}`}</b></button>
              <button className="ck-access" onClick={() => setTab('desafios')}>⚔️ Desafíos <b>{Object.keys(s.chDone).length}/8</b></button>
              <button className="ck-access" onClick={() => setTab('ranking')}>🥇 Ranking <b>{myPos >= 0 ? `${myPos + 1}º` : ''}</b></button>
            </div>
          </aside>

          {/* centro */}
          <section className="ck-center">
            {ev && (
              <div className={`ck-event ${inEv ? 'on' : ''}`} style={{ '--ec': EVENTS[ev.type].color }}>
                <div>
                  <b>{EVENTS[ev.type].name}</b> · {EVENTS[ev.type].desc}
                  <div className="ck-event-time">Quedan {Math.max(0, Math.ceil((ev.end - now) / 1000))} s</div>
                </div>
                {s.challenge?.id === 'ch8' ? <span className="muted">🌑 Desafío</span> : inEv ? <span className="ck-joined">✅ Dentro</span> : <button className="btn small" onClick={join}>¡Me apunto!</button>}
              </div>
            )}
            <div className="ck-score">
              <div className="ck-points">{fmt(s.score)}</div>
              <div className="muted">puntos · <b>{fmt(c.pps)}</b>/s</div>
            </div>
            <button ref={bookRef} className="ck-book" onPointerDown={onBook} aria-label="Estudiar">
              📚
              {parts.map((p) => <span key={p.id} className="ck-part" style={{ left: p.x, top: p.y, '--dx': `${p.dx}px`, '--dy': `${p.dy}px` }}>{p.e}</span>)}
              {floats.map((f) => <span key={f.id} className={`ck-float ${f.crit ? 'crit' : ''}`} style={{ left: f.x, top: f.y }}>{f.text}</span>)}
            </button>
            <div className="muted ck-clickval">
              Cada click: <b>+{fmt(c.click)}</b>
              {c.comboOn && combo.current.v > 0.02 && <span className="ck-combo"> 🔥 racha +{Math.round(combo.current.v * 100)}%</span>}
            </div>
            {drops.map((d) => <button key={d.id} className="ck-drop" style={{ left: `${d.x}%` }} onPointerDown={(e) => catchDrop(d, e)}>📝</button>)}
            {golden && <button className="ck-golden" style={{ left: `${golden.x}%`, top: `${golden.y}%` }} onPointerDown={catchGolden}>⭐</button>}
            {!ev && (() => {
              const nx = nextEvent(roomId, now);
              return nx ? <div className="ck-admin muted">🎲 Próximo evento sorpresa en {fmtTime(nx.start - now)}</div> : null;
            })()}
          </section>

          {/* tienda de edificios */}
          <section className="ck-shop">
            <div className="ck-shop-head">
              <b>🏗️ Edificios</b>
              <span className="ck-buyn">
                {[1, 10, 100, 'max'].map((n) => <button key={n} className={buyN === n ? 'active' : ''} onClick={() => setBuyN(n)}>{n === 'max' ? 'Máx' : `×${n}`}</button>)}
              </span>
            </div>
            <div className="ck-list">
              {shown.map((b, i) => {
                const n = s.b[b.id] || 0;
                const unlocked = E.buildingUnlocked(s, b);
                const q = buyN === 'max' ? Math.max(1, E.maxBuy(s, c, b)) : buyN;
                const cost = E.buildingCost(s, c, b, q);
                const canMore = E.canHaveMore(s, b);
                const can = canMore && s.score >= cost;
                const known = i <= lastOwned + 1;
                const per = c.perUnit[b.id] * c.permanent;
                return (
                  <button key={b.id} className={`ck-item ${can ? 'can' : ''} ${unlocked ? '' : 'etapa'}`} disabled={!unlocked}
                    onClick={() => act((st, cc) => E.buyBuilding(st, cc, b, buyN), { sound: 'buy' })}>
                    <span className="ck-icon">{known ? b.icon : '❓'}</span>
                    <span className="ck-info">
                      <b>{known ? b.name : '???'}</b>
                      <small>{unlocked ? `${fmt(cost)} pts${buyN === 'max' ? ` (×${E.maxBuy(s, c, b)})` : q > 1 ? ` (×${q})` : ''}` : `🌅 Se desbloquea en la etapa ${b.etapa + 1}`}</small>
                      {known && unlocked && <small className="ck-prod">Cada uno {fmt(per)}/s{n ? ` · Total ${fmt(per * n)}/s` : ''}</small>}
                      {known && <small className="ck-desc">{b.desc}</small>}
                      {!canMore && unlocked && <small className="ck-bad">Bloqueado por el desafío</small>}
                    </span>
                    <span className="ck-count">{n || ''}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="ck-mobile-tabs">
            {[['click', '📚 Estudiar'], ['shop', '🏗️ Edificios'], ['side', '⬆️ Mejoras']].map(([k, l]) => (
              <button key={k} className={mobilePane === k ? 'active' : ''} onClick={() => setMobilePane(k)}>{l}</button>
            ))}
          </div>
        </div>
      ) : (
        <div className="ck-body">
          {tab === 'mejoras' && <UpgradesView s={s} c={c} act={act} />}
          {tab === 'logros' && <AchievementsView s={s} act={act} />}
          {tab === 'stats' && <StatsView s={s} c={c} />}
          {tab === 'ascension' && <AscensionView s={s} c={c} act={act} confirm={(kind) => setConfirming({ kind })} />}
          {tab === 'renacer' && <RebirthView s={s} act={act} confirm={(kind) => setConfirming({ kind })} />}
          {tab === 'desafios' && <ChallengesView s={s} act={act} confirm={(kind, arg) => setConfirming({ kind, arg })} />}
          {tab === 'ranking' && <RankingView ranking={ranking} uid={uid} />}
          {tab === 'opciones' && <OptionsView s={s} act={act} saveNow={save} lastSave={lastSave} onReset={() => setConfirming({ kind: 'reset' })} />}
        </div>
      )}

      {/* avisos */}
      <div className="ck-toasts">
        {toasts.map((t) => (
          <div key={t.id} className="ck-toast2" style={t.rare ? { '--rc': RARITY[t.rare].color } : undefined}>
            <span className="ck-toast-icon">{t.icon}</span>
            <div><b>{t.title}</b><div className="small">{t.text}</div></div>
          </div>
        ))}
      </div>

      {welcome && (
        <div className="ck-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && setWelcome(null)}>
          <div className="ck-modal">
            <h2>👋 ¡Bienvenido de vuelta!</h2>
            <p>Has estado fuera <b>{fmtTime(welcome.ms)}</b>. Mientras tanto tus edificios han seguido trabajando, a medio gas:</p>
            <div className="ck-welcome-big">+{fmt(welcome.gained)} puntos</div>
            <div className="ck-kv"><span>Producción con el juego cerrado</span><b>{fmt(welcome.avg)}/s</b></div>
            <div className="ck-kv"><span>Porcentaje de tu producción</span><b>{Math.round(welcome.mult * 1000) / 10}%</b></div>
            <p className="hint">Con el juego abierto produces el 100%, y además puedes hacer click, pillar estrellas doradas y unirte a eventos. Puedes subir el porcentaje con «Soñar con apuntes» y «Sonambulismo» en el árbol de ascensión.</p>
            <div className="row-end"><button className="btn" onClick={() => setWelcome(null)}>¡A estudiar!</button></div>
          </div>
        </div>
      )}

      {confirming && (
        <ConfirmModal kind={confirming.kind} arg={confirming.arg} s={s} c={c} onCancel={() => setConfirming(null)} onOk={doConfirm} />
      )}
    </div>
  );
}

function ConfirmModal({ kind, arg, s, c, onCancel, onOk }) {
  const [typed, setTyped] = useState('');
  let title; let body; let okText; let cls = '';
  if (kind === 'ascend') {
    const g = E.prestigeGain(s, c);
    cls = 'heaven';
    title = '🎓 ¿Ascender?';
    okText = `Ascender (+${fmt(g)})`;
    body = (
      <>
        <div className="ck-confirm-nums">
          <div><span>Nivel actual</span><b>⭐ {fmt(s.prestige.level)}</b></div>
          <div><span>Ganas</span><b className="good">+{fmt(g)}</b></div>
          <div><span>Nivel después</span><b>⭐ {fmt(s.prestige.level + g)}</b></div>
          <div><span>Matrículas después</span><b>🎓 {fmt(s.prestige.chips + g)}</b></div>
        </div>
        <div className="ck-lose-keep">
          <div><b>❌ Pierdes</b><ul><li>{fmt(s.score)} puntos</li><li>{fmt(c.buildings)} edificios</li><li>{s.u.length} mejoras{s.prestige.tree.includes('cel3') ? ' (menos las de click)' : ''}</li><li>Bonus activos</li></ul></div>
          <div><b>✅ Conservas</b><ul><li>Logros y vitrina</li><li>Árbol de ascensión</li><li>Renacimiento y su árbol</li><li>Desafíos completados</li><li>Estadísticas históricas y ranking</li></ul></div>
        </div>
      </>
    );
  } else if (kind === 'rebirth') {
    cls = 'sun';
    title = '🌅 ¿Renacer?';
    okText = `Renacer (+${fmt(E.wisdomGain(s))} 🌟)`;
    body = (
      <>
        <div className="ck-confirm-nums">
          <div><span>Etapa</span><b>{s.rebirth.count + 1} → {s.rebirth.count + 2}</b></div>
          <div><span>Sabiduría</span><b className="good">+{fmt(E.wisdomGain(s))}</b></div>
          <div><span>Producción por etapa</span><b>×{fmt(2 ** (s.rebirth.count + 1))}</b></div>
        </div>
        <div className="ck-lose-keep">
          <div><b>❌ Pierdes</b><ul><li>Todo lo de una ascensión</li><li>Nivel de prestigio ({fmt(s.prestige.level)})</li><li>Matrículas{s.rebirth.tree.includes('rt8') ? ' (te quedas el 10%)' : ''}</li>{!s.rebirth.tree.includes('rt6') && <li>Árbol de ascensión</li>}</ul></div>
          <div><b>✅ Conservas</b><ul><li>Logros, desafíos y estadísticas</li><li>Árbol de renacimiento</li>{s.rebirth.tree.includes('rt6') && <li>Árbol de ascensión</li>}<li>Tu puesto en el ranking</li></ul></div>
        </div>
      </>
    );
  } else if (kind === 'challenge') {
    const ch = CHALLENGE_BY_ID[arg];
    title = `${ch.icon} Empezar «${ch.name}»`;
    okText = 'Empezar desafío';
    body = (
      <>
        <p>{ch.desc} Objetivo: <b>{fmt(ch.goal)}</b> puntos{ch.limitMs ? ` en ${ch.limitMs / 60000} minutos` : ''}. Premio: <b>{ch.reward}</b>.</p>
        <p className="muted">Para empezar asciendes ahora{E.prestigeGain(s, c) > 0 ? ` (ganas ${fmt(E.prestigeGain(s, c))} niveles)` : ' (sin ganar niveles)'}: pierdes puntos, edificios y mejoras de esta partida. Puedes abandonarlo cuando quieras.</p>
      </>
    );
  } else {
    title = '🗑️ ¿Borrar toda la partida?';
    okText = 'Borrar para siempre';
    body = (
      <>
        <p>Se borra <b>todo</b>: puntos, edificios, mejoras, logros, ascensiones, renacimientos y desafíos. No se puede deshacer.</p>
        <label>Escribe BORRAR para confirmar<input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="BORRAR" /></label>
      </>
    );
  }
  return (
    <div className="ck-modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className={`ck-modal ${cls}`}>
        <h2>{title}</h2>
        {body}
        <div className="row-end">
          <button className="btn ghost" onClick={onCancel}>Cancelar</button>
          <button className={`btn ${kind === 'reset' ? 'danger-solid' : ''}`} disabled={kind === 'reset' && typed.trim().toUpperCase() !== 'BORRAR'} onClick={onOk}>{okText}</button>
        </div>
      </div>
    </div>
  );
}

export { Badge };
