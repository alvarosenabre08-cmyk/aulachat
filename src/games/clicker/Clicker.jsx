import { useEffect, useMemo, useRef, useState } from 'react';
import { get, onValue, ref as rref, serverTimestamp, set as rset } from 'firebase/database';
import { rtdb } from '../../firebase';
import { BUILDINGS, BUILDING_UPGRADES, buildingCost, CLICK_UPGRADES, EVENTS, fmt, GOLDEN, PRICE_GROWTH } from './data';

/* Clicker de la sala (tema estudiante).
   - Todo va por la Realtime Database (no cobra por lectura):
       clicker/{sala}/{clave}/lb/{uid}   → clasificación (pequeño, se sube cada 15 s)
       clicker/{sala}/{clave}/save/{uid} → tu partida (solo se lee al entrar)
       clicker/{sala}/{clave}/ev         → evento lanzado por un admin
   - Solo produce con el juego abierto.
   - Tope de 15 clicks por segundo (más no lo hace una persona). */

const MAX_CPS = 15;
const SAVE_MS = 15000;
const SLOT_MS = 15 * 60 * 1000; // cada 15 min puede salir un evento automático
const hash = (str) => { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

// Evento activo: el lanzado por un admin o el automático de la franja actual
function activeEvent(roomId, adminEv, now) {
  if (adminEv && EVENTS[adminEv.type] && now >= adminEv.start && now < adminEv.start + EVENTS[adminEv.type].ms) {
    return { ...adminEv, key: `${adminEv.type}-${adminEv.start}`, end: adminEv.start + EVENTS[adminEv.type].ms };
  }
  for (const slot of [Math.floor(now / SLOT_MS), Math.floor(now / SLOT_MS) - 1]) {
    const h = hash(`${roomId}:${slot}`);
    if (h % 3 === 0) continue; // 2 de cada 3 franjas tienen evento
    const type = ['click8', 'prod2', 'lluvia'][(h >>> 4) % 3];
    if (!EVENTS[type]) continue;
    const start = slot * SLOT_MS + ((h >>> 8) % 10) * 60000;
    const end = start + EVENTS[type].ms;
    if (now >= start && now < end) return { type, start, end, key: `${type}-${start}`, auto: true };
  }
  return null;
}

export default function Clicker({ roomId, keyHash, uid, name, canLaunch, announce, onClose }) {
  const base = `clicker/${roomId}/${keyHash}`;
  const g = useRef({ score: 0, total: 0, clicks: 0, b: {}, u: [], buffs: [] });
  const [loaded, setLoaded] = useState(false);
  const [, setTick] = useState(0);
  const [board, setBoard] = useState([]);
  const [adminEv, setAdminEv] = useState(null);
  const [floats, setFloats] = useState([]);
  const [drops, setDrops] = useState([]); // 📝 de la lluvia
  const [golden, setGolden] = useState(null); // ⭐ bonus dorado
  const [toast, setToast] = useState('');
  const [buyN, setBuyN] = useState(1);
  const [tab, setTab] = useState('edificios');
  const [joined, setJoined] = useState(() => { try { return JSON.parse(localStorage.getItem('aulachat.clicker.joined') || '{}'); } catch { return {}; } });
  const clickTimes = useRef([]);
  const bookRef = useRef(null);
  const dirty = useRef(false);

  /* ---------- cargar mi partida ---------- */
  useEffect(() => {
    if (!rtdb) return;
    get(rref(rtdb, `${base}/save/${uid}`)).then((s) => {
      const v = s.val();
      if (v) {
        try {
          const st = JSON.parse(v.st || '{}');
          Object.assign(g.current, { score: Number(v.s) || 0, total: Number(v.t) || 0, clicks: st.clicks || 0, b: st.b || {}, u: st.u || [] });
        } catch { /* partida nueva */ }
      }
      setLoaded(true);
    }).catch(() => setLoaded(true));
  }, [base, uid]);

  useEffect(() => {
    if (!rtdb) return undefined;
    const off1 = onValue(rref(rtdb, `${base}/lb`), (s) => {
      const v = s.val() || {};
      setBoard(Object.entries(v).map(([id, x]) => ({ id, ...x })));
    }, () => {});
    const off2 = onValue(rref(rtdb, `${base}/ev`), (s) => setAdminEv(s.val()), () => {});
    return () => { off1(); off2(); };
  }, [base]);

  /* ---------- cálculos ---------- */
  const now = Date.now();
  const ev = activeEvent(roomId, adminEv, now) || null;
  const inEv = ev && joined[ev.key];
  const st = g.current;
  const has = (id) => st.u.includes(id);
  const buffOn = (id) => st.buffs.some((b) => b.id === id && b.until > now);

  const calc = () => {
    const t = Date.now();
    const e = activeEvent(roomId, adminEv, t);
    const j = e && joined[e.key];
    let raw = 0;
    for (const b of BUILDINGS) {
      const n = st.b[b.id] || 0;
      if (!n) continue;
      const tiers = BUILDING_UPGRADES.filter((u) => u.building === b.id && st.u.includes(u.id)).length;
      raw += n * b.rate * 2 ** tiers;
    }
    const pps = raw * (j && e.type === 'prod2' ? 2 : 1) * (st.buffs.some((b) => b.id === 'frenesi' && b.until > t) ? 7 : 1);
    let mult = 1; let pct = 0;
    for (const u of CLICK_UPGRADES) if (st.u.includes(u.id)) { if (u.mult) mult *= u.mult; if (u.pct) pct += u.pct; }
    const click = (mult + raw * pct) * (j && e.type === 'click8' ? 8 : 1) * (st.buffs.some((b) => b.id === 'clickfest' && b.until > t) ? 20 : 1);
    return { pps, click, raw };
  };
  const { pps, click } = calc();

  /* ---------- bucle: producción pasiva ---------- */
  useEffect(() => {
    if (!loaded) return undefined;
    let last = performance.now();
    const t = setInterval(() => {
      const n = performance.now();
      const dt = Math.min(1, (n - last) / 1000); // si la pestaña se duerme, no cuenta (solo produce abierto)
      last = n;
      const { pps: p } = calc();
      st.score += p * dt;
      st.total += p * dt;
      st.buffs = st.buffs.filter((b) => b.until > Date.now());
      setTick((x) => x + 1);
    }, 100);
    return () => clearInterval(t);
  }, [loaded, adminEv, joined]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- guardar ---------- */
  const save = () => {
    if (!rtdb || !loaded) return;
    const { pps: p } = calc();
    rset(rref(rtdb, `${base}/save/${uid}`), { s: st.score, t: st.total, st: JSON.stringify({ b: st.b, u: st.u, clicks: st.clicks }) }).catch(() => {});
    rset(rref(rtdb, `${base}/lb/${uid}`), { n: name.slice(0, 24), t: Math.floor(st.total), r: Math.round(p * 10) / 10, at: serverTimestamp() }).catch(() => {});
    dirty.current = false;
  };
  useEffect(() => {
    if (!loaded) return undefined;
    save();
    const t = setInterval(save, SAVE_MS);
    const onHide = () => { if (document.hidden) save(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', save);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onHide); window.removeEventListener('beforeunload', save); save(); };
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- textos flotantes ---------- */
  const float = (x, y, text, cls = '') => {
    const id = Math.random();
    setFloats((f) => [...f.slice(-25), { id, x, y, text, cls }]);
    setTimeout(() => setFloats((f) => f.filter((z) => z.id !== id)), 900);
  };

  /* ---------- click ---------- */
  function onClick(e) {
    if (!loaded || !e.isTrusted) return;
    const t = performance.now();
    const ct = clickTimes.current;
    while (ct.length && t - ct[0] > 1000) ct.shift();
    if (ct.length >= MAX_CPS) return; // tope anti-autoclicker
    ct.push(t);
    const crit = Math.random() < 0.05;
    const v = click * (crit ? 10 : 1);
    st.score += v; st.total += v; st.clicks += 1;
    const r = bookRef.current.getBoundingClientRect();
    const x = (e.clientX || r.left + r.width / 2) - r.left;
    const y = (e.clientY || r.top + r.height / 2) - r.top;
    float(x, y, `${crit ? '¡CRÍTICO! ' : ''}+${fmt(v)}`, crit ? 'crit' : '');
    bookRef.current.classList.remove('bump'); void bookRef.current.offsetWidth; bookRef.current.classList.add('bump');
    setTick((z) => z + 1);
  }

  /* ---------- comprar ---------- */
  const costN = (b, n) => {
    const owned = st.b[b.id] || 0;
    return Math.ceil(b.cost * PRICE_GROWTH ** owned * (PRICE_GROWTH ** n - 1) / (PRICE_GROWTH - 1));
  };
  function buy(b) {
    const c = costN(b, buyN);
    if (st.score < c) return;
    st.score -= c;
    st.b[b.id] = (st.b[b.id] || 0) + buyN;
    setTick((z) => z + 1);
  }
  function buyUpgrade(u) {
    if (st.score < u.cost || has(u.id)) return;
    st.score -= u.cost;
    st.u = [...st.u, u.id];
    setTick((z) => z + 1);
  }

  /* ---------- eventos ---------- */
  function join() {
    if (!ev) return;
    const next = { ...joined, [ev.key]: true };
    // limpiar eventos viejos
    for (const k of Object.keys(next)) { const s = Number(k.split('-')[1]); if (s && Date.now() - s > 3600e3) delete next[k]; }
    setJoined(next);
    try { localStorage.setItem('aulachat.clicker.joined', JSON.stringify(next)); } catch { /* nada */ }
  }
  async function launch(type) {
    await rset(rref(rtdb, `${base}/ev`), { type, start: Date.now(), by: name.slice(0, 24) }).catch(() => {});
    announce?.(`${EVENTS[type].name} en el 📚 Clicker: ${EVENTS[type].desc} durante ${Math.round(EVENTS[type].ms / 60000)} min. ¡Abre el Clicker y únete!`);
  }

  // lluvia de aprobados: caen 📝 mientras dura (solo si te has unido)
  useEffect(() => {
    if (!(inEv && ev.type === 'lluvia')) { setDrops([]); return undefined; }
    const t = setInterval(() => {
      const id = Math.random();
      setDrops((d) => [...d.slice(-12), { id, x: 5 + Math.random() * 85 }]);
      setTimeout(() => setDrops((d) => d.filter((z) => z.id !== id)), 4200);
    }, 1300);
    return () => clearInterval(t);
  }, [inEv, ev?.type]); // eslint-disable-line react-hooks/exhaustive-deps
  function catchDrop(d, e) {
    if (!e.isTrusted) return;
    const { pps: p } = calc();
    const v = Math.max(10, p * 60);
    st.score += v; st.total += v;
    setDrops((x) => x.filter((z) => z.id !== d.id));
    setToast(`📝 ¡Aprobado! +${fmt(v)}`);
    setTimeout(() => setToast(''), 1500);
  }

  // bonus dorado: aparece solo cada 2-5 minutos durante 12 s
  useEffect(() => {
    if (!loaded) return undefined;
    let t1; let t2;
    const schedule = () => {
      t1 = setTimeout(() => {
        setGolden({ x: 8 + Math.random() * 80, y: 10 + Math.random() * 70 });
        t2 = setTimeout(() => { setGolden(null); schedule(); }, 12000);
      }, (120 + Math.random() * 180) * 1000);
    };
    schedule();
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [loaded]);
  function catchGolden(e) {
    if (!e.isTrusted) return;
    setGolden(null);
    const pool = GOLDEN.flatMap((x) => Array(x.w).fill(x));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    const t = Date.now();
    if (pick.id === 'frenesi') st.buffs.push({ id: 'frenesi', until: t + 30000 });
    else if (pick.id === 'clickfest') st.buffs.push({ id: 'clickfest', until: t + 10000 });
    else {
      const { pps: p } = calc();
      const v = Math.max(50, Math.min(p * 900, st.score * 0.15));
      st.score += v; st.total += v;
    }
    setToast(`⭐ ${pick.text}`);
    setTimeout(() => setToast(''), 3500);
  }

  /* ---------- clasificación ---------- */
  const ranking = useMemo(() => {
    const list = board.map((x) => (x.id === uid ? { ...x, t: st.total, r: pps, n: name } : x));
    if (!list.some((x) => x.id === uid) && loaded) list.push({ id: uid, n: name, t: st.total, r: pps, at: Date.now() });
    return list.sort((a, b) => (b.t || 0) - (a.t || 0)).slice(0, 30);
  }, [board, st.total, pps, uid, name, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!rtdb) return <div className="pk-center muted">El clicker necesita la Realtime Database configurada.</div>;

  const visibleClick = CLICK_UPGRADES.filter((u) => !has(u.id)).slice(0, 3);
  const visibleB = BUILDING_UPGRADES.filter((u) => !has(u.id) && (st.b[u.building] || 0) >= u.need).sort((a, b) => a.cost - b.cost);
  const upgrades = [...visibleClick, ...visibleB].sort((a, b) => a.cost - b.cost);
  // se ven los edificios comprados y los 2 siguientes
  const lastOwned = BUILDINGS.reduce((m, b, i) => ((st.b[b.id] || 0) > 0 ? i : m), -1);

  return (
    <div className="ck">
      {/* ---- columna del click ---- */}
      <section className="ck-left">
        {ev && (
          <div className={`ck-event ${inEv ? 'on' : ''}`} style={{ '--ec': EVENTS[ev.type].color }}>
            <div>
              <b>{EVENTS[ev.type].name}</b> · {EVENTS[ev.type].desc}
              <div className="ck-event-time">Quedan {Math.max(0, Math.ceil((ev.end - now) / 1000))} s{ev.by ? ` · lanzado por ${ev.by}` : ''}</div>
            </div>
            {inEv ? <span className="ck-joined">✅ Dentro</span> : <button className="btn small" onClick={join}>¡Me apunto!</button>}
          </div>
        )}
        <div className="ck-score">
          <div className="ck-points">{fmt(st.score)}</div>
          <div className="muted">puntos · <b>{fmt(pps)}</b>/s</div>
        </div>
        <button ref={bookRef} className="ck-book" onPointerDown={onClick} disabled={!loaded} aria-label="Estudiar">
          📚
          {floats.map((f) => <span key={f.id} className={`ck-float ${f.cls}`} style={{ left: f.x, top: f.y }}>{f.text}</span>)}
        </button>
        <div className="muted ck-clickval">Cada click: <b>+{fmt(click)}</b>{buffOn('clickfest') ? ' 🔥×20' : ''}{inEv && ev.type === 'click8' ? ' ⚡×8' : ''}{buffOn('frenesi') ? ' · producción ×7 🔥' : ''}</div>
        {drops.map((d) => (
          <button key={d.id} className="ck-drop" style={{ left: `${d.x}%` }} onPointerDown={(e) => catchDrop(d, e)}>📝</button>
        ))}
        {golden && <button className="ck-golden" style={{ left: `${golden.x}%`, top: `${golden.y}%` }} onPointerDown={catchGolden}>⭐</button>}
        {toast && <div className="ck-toast">{toast}</div>}
        {canLaunch && (
          <div className="ck-admin">
            <span className="muted">Lanzar evento:</span>
            {Object.entries(EVENTS).map(([k, e]) => <button key={k} className="btn small ghost" disabled={!!ev} onClick={() => launch(k)}>{e.name}</button>)}
          </div>
        )}
      </section>

      {/* ---- tienda ---- */}
      <section className="ck-shop">
        <div className="picker-tabs">
          <button className={tab === 'edificios' ? 'active' : ''} onClick={() => setTab('edificios')}>🏗️ Edificios</button>
          <button className={tab === 'mejoras' ? 'active' : ''} onClick={() => setTab('mejoras')}>⬆️ Mejoras {upgrades.some((u) => st.score >= u.cost) && <span className="ck-dot" />}</button>
          {tab === 'edificios' && (
            <span className="ck-buyn">
              {[1, 10].map((n) => <button key={n} className={buyN === n ? 'active' : ''} onClick={() => setBuyN(n)}>×{n}</button>)}
            </span>
          )}
        </div>
        <div className="ck-list">
          {tab === 'edificios' && BUILDINGS.slice(0, Math.max(2, lastOwned + 3)).map((b, i) => {
            const n = st.b[b.id] || 0;
            const c = costN(b, buyN);
            const tiers = BUILDING_UPGRADES.filter((u) => u.building === b.id && has(u.id)).length;
            const known = i <= lastOwned + 1;
            return (
              <button key={b.id} className={`ck-item ${st.score >= c ? 'can' : ''}`} onClick={() => buy(b)} disabled={!loaded}
                title={`${b.desc}\nCada uno: ${fmt(b.rate * 2 ** tiers)}/s · Total: ${fmt(n * b.rate * 2 ** tiers)}/s`}>
                <span className="ck-icon">{known ? b.icon : '❓'}</span>
                <span className="ck-info">
                  <b>{known ? b.name : '???'}</b>
                  <small>{fmt(c)} pts{n ? ` · ${fmt(n * b.rate * 2 ** tiers)}/s` : ''}</small>
                </span>
                <span className="ck-count">{n || ''}</span>
              </button>
            );
          })}
          {tab === 'mejoras' && upgrades.length === 0 && <p className="muted small-pad">No hay mejoras disponibles. Compra más edificios para desbloquearlas.</p>}
          {tab === 'mejoras' && upgrades.map((u) => (
            <button key={u.id} className={`ck-item ${st.score >= u.cost ? 'can' : ''}`} onClick={() => buyUpgrade(u)}>
              <span className="ck-icon">{u.icon}</span>
              <span className="ck-info"><b>{u.name}</b><small>{u.desc} · {fmt(u.cost)} pts</small></span>
            </button>
          ))}
        </div>
        <div className="ck-stats muted">Clicks totales: {fmt(st.clicks)} · Ganado en total: {fmt(st.total)}</div>
      </section>

      {/* ---- clasificación ---- */}
      <section className="ck-board">
        <div className="section-label"><span>🏆 CLASIFICACIÓN DE LA SALA</span></div>
        {ranking.map((r, i) => {
          const live = r.id === uid || (r.at && Date.now() - r.at < 60000);
          return (
            <div key={r.id} className={`ck-rank ${r.id === uid ? 'me' : ''}`}>
              <span className="ck-pos">{['🥇', '🥈', '🥉'][i] || `${i + 1}.`}</span>
              <span className="ck-name">{r.n || 'Alguien'} {live && <i className="ck-live" title="Jugando ahora" />}</span>
              <span className="ck-pts"><b>{fmt(r.t || 0)}</b><small>{fmt(r.r || 0)}/s</small></span>
            </div>
          );
        })}
        <p className="hint">Cuentan los puntos ganados en total (gastar no resta). Solo se gana con el juego abierto.</p>
      </section>
    </div>
  );
}
