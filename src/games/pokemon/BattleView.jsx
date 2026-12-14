import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { parseBattle, STATUS_ES, TYPES_ES } from './format';
import { formatGen, formatLabel, formatMode, formatSides, halfPositions, teamOf, TYPE_COLORS } from './formats';
import { loadPending, savePending } from './pending';

/* Combate Random Battle de Pokémon Showdown.
   - El simulador se carga aquí (solo al abrir un combate).
   - Cada navegador reproduce el combate con la misma semilla y las mismas elecciones.
   - Las elecciones van en "sobre cerrado": primero se guarda el hash, y cuando
     los dos han elegido se revela. Así nadie ve lo que eligió el otro antes de elegir. */

async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const randHex = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');

// Sprite animado con imágenes de reserva y tamaño proporcional al original
function Sprite({ spr, alt, back, cls }) {
  const [i, setI] = useState(0);
  const [w, setW] = useState(0);
  const urls = [spr.url, ...spr.fallbacks];
  useEffect(() => { setI(0); setW(0); }, [spr.url]);
  if (i >= urls.length) return null;
  return (
    <img className={`pk-sprite ${cls || ''}`} src={urls[i]} alt={alt} draggable={false}
      style={w ? { width: w } : { visibility: 'hidden' }}
      onLoad={(e) => setW(Math.min(back ? 300 : 260, e.currentTarget.naturalWidth * (back ? 2.4 : 2)))}
      onError={() => setI((x) => x + 1)} />
  );
}

// Qué animación toca y cuánto esperar con cada línea del registro (como Showdown)
function animFor(line) {
  const a = line.split('|');
  const side = (a[2] || '').slice(0, 3).replace(/:$/, '');
  const from = line.includes('[from]');
  switch (a[1]) {
    case 'move': return { kind: 'attack', side, ms: 750 };
    case '-damage': return { kind: from ? 'hurt' : 'hit', side, ms: from ? 450 : 650 };
    case '-heal': return { kind: 'heal', side, ms: 450 };
    case 'faint': return { kind: 'faint', side, ms: 900 };
    case 'switch': case 'drag': case 'replace': return { kind: 'switch', side, ms: 700 };
    case '-status': return { kind: 'status', side, ms: 500 };
    case '-boost': return { kind: 'boost', side, ms: 400 };
    case '-unboost': return { kind: 'drop', side, ms: 400 };
    case '-terastallize': return { kind: 'tera', side, ms: 900 };
    case '-supereffective': case '-crit': case '-resisted': case '-immune': case '-miss': case '-fail': case 'cant': return { ms: 450 };
    case 'turn': return { ms: 350 };
    case 'win': return { ms: 300 };
    case '-weather': case '-fieldstart': case '-sidestart': return { ms: 450 };
    default: return { ms: a[1] ? 60 : 0 };
  }
}

function HpBar({ p, exact }) {
  if (!p) return null;
  const pct = p.fainted ? 0 : Math.max(0, Math.min(100, (p.hp / (p.maxhp || 100)) * 100));
  const color = pct > 50 ? '#3fb950' : pct > 20 ? '#e2b203' : '#e5484d';
  return (
    <div className="pk-hp">
      <div className="pk-hp-bar"><span style={{ width: `${pct}%`, background: color }} /></div>
      <div className="pk-hp-text">
        {exact && !p.fainted ? `${p.hp}/${p.maxhp}` : `${Math.round(pct)}%`}
        {p.status && STATUS_ES[p.status] && <span className={`pk-status st-${p.status}`}>{STATUS_ES[p.status]}</span>}
      </div>
    </div>
  );
}

function Boosts({ p }) {
  const list = Object.entries(p?.boosts || {}).filter(([, v]) => v);
  if (!list.length) return null;
  const n = { atk: 'Atq', def: 'Def', spa: 'AtE', spd: 'DfE', spe: 'Vel', accuracy: 'Pre', evasion: 'Eva' };
  return <div className="pk-boosts">{list.map(([k, v]) => <span key={k} className={v > 0 ? 'up' : 'down'}>{n[k] || k} {v > 0 ? `+${v}` : v}</span>)}</div>;
}

export default function BattleView({ base, bid, uid, onClose }) {
  const [battle, setBattle] = useState(null);
  const [steps, setSteps] = useState({});
  const [mod, setMod] = useState(null); // módulo del motor
  const [version, setVersion] = useState(0);
  const [tera, setTera] = useState(false);
  const [picks, setPicks] = useState([]); // elección de cada Pokémon en el campo (dobles)
  const [aiming, setAiming] = useState(null); // ataque esperando objetivo
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState('');
  const [shown, setShown] = useState(-1); // líneas del registro ya "reproducidas" (para animar)
  const [anim, setAnim] = useState(null);
  const eng = useRef(null);
  const applied = useRef(0);
  const busy = useRef(false);
  const dirty = useRef(false);
  const logRef = useRef(null);
  const stepsRef = useRef({});
  const battleRef = useRef(null);
  stepsRef.current = steps;
  battleRef.current = battle;
  const bRef = doc(db, ...base, 'battles', bid);

  useEffect(() => onSnapshot(bRef, (s) => setBattle(s.exists() ? s.data() : false), (e) => setErr(e.message)), [bid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => onSnapshot(collection(db, ...base, 'battles', bid, 'steps'),
    (s) => setSteps(Object.fromEntries(s.docs.map((d) => [d.id, d.data()]))), () => {}), [bid]); // eslint-disable-line react-hooks/exhaustive-deps

  const SIDES = battle ? formatSides(battle.format) : ['p1', 'p2'];
  const mode = battle ? formatMode(battle.format) : 'single';
  const started = battle && SIDES.every((sd) => battle[sd]) && ['active', 'done'].includes(battle.status);
  const mySide = battle ? SIDES.find((sd) => battle[sd]?.uid === uid) || null : null;

  // cargar el simulador
  useEffect(() => {
    if (!started || mod) return;
    import('./engine.js').then(setMod).catch((e) => setErr(`No se pudo cargar el simulador: ${e.message}`));
  }, [started, mod]);

  // crear el combate y avanzar con los pasos que ya estén completos
  useEffect(() => {
    if (!mod || !started) return;
    if (!eng.current) {
      // nombres distintos para el simulador (si dos se llaman igual)
      const names = [];
      SIDES.forEach((sd) => { let n = battle[sd].name; let i = 2; while (names.includes(n)) n = `${battle[sd].name} (${i++})`; names.push(n); });
      eng.current = new mod.Engine({ format: battle.format, seed: battle.seed, teams: SIDES.map((sd, i) => battle[`t${i + 1}`]), names });
      applied.current = 0;
    }
    advance();
  }, [mod, started, steps, battle]); // eslint-disable-line react-hooks/exhaustive-deps

  async function advance() {
    if (busy.current) { dirty.current = true; return; }
    busy.current = true;
    try {
      do {
        dirty.current = false;
        const e = eng.current;
        for (;;) {
          const need = e.needs();
          const st = stepsRef.current[String(applied.current)];
          if (!need.length || !st || !need.every((s) => typeof st[`${s}c`] === 'string')) break;
          for (const s of need) {
            const ok = (await sha(`${st[`${s}c`]}|${st[`${s}s`]}`)) === st[`${s}h`];
            e.choose(s, ok ? st[`${s}c`] : 'default');
          }
          applied.current++;
        }
        const fb = battleRef.current?.forfeit;
        if (fb && !e.ended) e.forfeit(fb);
      } while (dirty.current);
      setVersion((v) => v + 1);
    } finally { busy.current = false; }
  }

  const e = eng.current;
  const k = applied.current;
  const step = steps[String(k)] || {};
  const need = e ? e.needs() : [];
  const myTurn = !!(mySide && need.includes(mySide) && !step[`${mySide}h`]);
  const waitingReveal = !!(mySide && need.includes(mySide) && step[`${mySide}h`] && !step[`${mySide}c`]);

  // turno nuevo: borrar lo que estuviera a medio elegir
  useEffect(() => { setPicks([]); setAiming(null); }, [k]);

  // revelar mi elección cuando el rival ya ha elegido
  useEffect(() => {
    if (!mySide || !e || !need.includes(mySide)) return;
    if (!step[`${mySide}h`] || step[`${mySide}c`]) return;
    if (!need.every((s) => step[`${s}h`])) return;
    loadPending(uid, bid).then((pend) => {
      if (!pend || pend.k !== k) return;
      setDoc(doc(db, ...base, 'battles', bid, 'steps', String(k)), { [`${mySide}c`]: pend.choice, [`${mySide}s`]: pend.salt }, { merge: true })
        .catch((x) => setErr(x.message));
    });
  }, [steps, version]); // eslint-disable-line react-hooks/exhaustive-deps

  // al terminar, apuntar el ganador
  useEffect(() => {
    if (!e?.ended || !mySide || battle?.status !== 'active') return;
    const ws = e.winnerSide();
    updateDoc(bRef, { status: 'done', winner: ws ? battle[ws].uid : '' }).catch(() => {});
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- reproducción animada del registro ---- */
  const lines = e ? e.linesFor(mySide || 'spectator') : [];
  // al abrir, se ve el estado actual sin repetir todo; lo nuevo se anima
  useEffect(() => { if (e && shown < 0 && version > 0) setShown(lines.length); }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const playing = e && shown >= 0 && shown < lines.length;
  useEffect(() => {
    if (!playing) { setAnim(null); return undefined; }
    const line = lines[shown];
    const a = animFor(line);
    if (a.kind) {
      const before = parseBattle(lines.slice(0, shown), mySide);
      const after = parseBattle(lines.slice(0, shown + 1), mySide);
      const pb = before.pos[a.side]; const pa = after.pos[a.side];
      let text = '';
      if (pb && pa && (a.kind === 'hit' || a.kind === 'hurt' || a.kind === 'heal')) {
        const d = Math.round(((pa.hp / (pa.maxhp || 1)) - (pb.hp / (pb.maxhp || 1))) * 100);
        if (d) text = `${d > 0 ? '+' : ''}${d}%`;
      }
      setAnim({ ...a, text, id: shown });
    }
    const t = setTimeout(() => setShown((n) => n + 1), a.ms);
    return () => clearTimeout(t);
  }, [shown, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = playing ? shown + 1 : lines.length;

  const view = useMemo(() => (e && mod ? parseBattle(lines.slice(0, visible), mySide, mod.translate) : null), [version, e, mySide, visible, mod]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = logRef.current; if (el) el.scrollTop = el.scrollHeight; }, [visible]);

  async function choose(choice) {
    if (!myTurn || sending) return;
    setSending(true); setErr('');
    try {
      const salt = randHex();
      const h = await sha(`${choice}|${salt}`);
      await savePending(uid, bid, { k, choice, salt, need });
      const alone = need.length === 1; // si solo elijo yo (p. ej. un cambio forzado), lo mando todo ya
      await setDoc(doc(db, ...base, 'battles', bid, 'steps', String(k)),
        alone ? { [`${mySide}h`]: h, [`${mySide}c`]: choice, [`${mySide}s`]: salt } : { [`${mySide}h`]: h }, { merge: true });
      setTera(false); setPicks([]); setAiming(null);
    } catch (x) { setErr(x.message); }
    setSending(false);
  }

  async function forfeit() {
    if (!confirm('¿Rendirte? Perderás el combate.')) return;
    try { await updateDoc(bRef, { forfeit: mySide }); } catch (x) { setErr(x.message); }
  }

  /* ---------- pantalla ---------- */
  const bottom = mySide || 'p1';
  const myTeam = teamOf(bottom);
  const halves = battle ? halfPositions(battle.format) : { A: ['p1a'], B: ['p2a'] };
  const ownPos = halves[myTeam];
  const foePos = halves[myTeam === 'A' ? 'B' : 'A'];
  const gen = battle ? formatGen(battle.format) : 9;
  const req = mySide && e ? e.req[mySide] : null;
  const many = mode !== 'single'; // hay que elegir a quién atacar
  const allNames = battle ? SIDES.filter((sd) => battle[sd]).map((sd) => battle[sd].name) : [];
  const teamNames = (t) => (battle ? SIDES.filter((sd) => teamOf(sd) === t && battle[sd]).map((sd) => battle[sd].name).join(' y ') : '');
  const waitingFor = need.filter((sd) => sd !== mySide && !step[`${sd}h`]).map((sd) => battle?.[sd]?.name).filter(Boolean);

  let body;
  if (battle === null) body = <div className="pk-center muted">Cargando…</div>;
  else if (battle === false) body = <div className="pk-center muted">Este combate ya no existe.</div>;
  else if (battle.status === 'open') {
    body = (
      <div className="pk-center">
        ⚔️ Esperando jugadores… ({allNames.length}/{SIDES.length})
        <div className="hint">{allNames.join(', ')}</div>
      </div>
    );
  } else if (battle.status === 'cancelled') body = <div className="pk-center muted">El reto se canceló.</div>;
  else if (!e || !view) body = <div className="pk-center muted">Cargando el simulador de Pokémon Showdown…</div>;
  else {
    const teamIcons = (side) => {
      const known = Object.values(view.sides[side].team);
      const mine = side === mySide && req?.side?.pokemon;
      const list = mine
        ? req.side.pokemon.map((p) => ({ species: p.details.split(', ')[0], fainted: p.condition.endsWith('fnt') }))
        : [...known, ...Array(Math.max(0, view.sides[side].size - known.length)).fill(null)];
      return (
        <div className="pk-team">
          {list.map((p, i) => (p
            ? <img key={i} src={e && mod.icon(p.species)} alt={p.species} title={p.species} className={p.fainted ? 'fnt' : ''} />
            : <span key={i} className="pk-unknown">?</span>))}
        </div>
      );
    };
    const monBox = (position, back, idx) => {
      const side = position.slice(0, 2);
      const p = view.pos[position];
      const s = p ? mod.sprite(p.species, back ? 'back' : 'front', gen) : null;
      const an = anim && anim.side === position ? anim : null;
      const showSprite = s && (!p.fainted || an?.kind === 'faint');
      // en dobles los dos Pokémon son del mismo jugador: el equipo se enseña una vez
      const showTeam = mode !== 'doubles' || position.endsWith('a');
      return (
        <div key={position} className={`pk-mon ${back ? 'bottom' : 'top'} s${idx}`}>
          <div className="pk-info">
            <div className="pk-name">
              <b>{p?.nick || '—'}</b> {p && <small>Nv. {p.level}</small>}
              {p?.tera && <span className="pk-type" style={{ background: TYPE_COLORS[p.tera] }}>Tera {TYPES_ES[p.tera]}</span>}
            </div>
            <HpBar p={p} exact={side === mySide} />
            <Boosts p={p} />
            {showTeam && <div className="pk-player">{view.sides[side].name}</div>}
            {showTeam && teamIcons(side)}
          </div>
          <div className={`pk-sprite-box ${back ? 'back' : 'front'}`}>
            <div className="pk-shadow" />
            {showSprite && (
              <div key={an ? `${an.kind}${an.id}` : 'idle'} className={`pk-anim ${an ? `an-${an.kind}` : ''}`}>
                <Sprite spr={s} alt={p.species} back={back} />
              </div>
            )}
            {an?.text && <div key={`t${an.id}`} className={`pk-float ${an.text.startsWith('+') ? 'heal' : ''}`}>{an.text}</div>}
          </div>
        </div>
      );
    };

    /* ---- elecciones: una por cada Pokémon mío en el campo ---- */
    const nSlots = req ? (req.forceSwitch ? req.forceSwitch.length : req.active?.length || 1) : 0;
    const fainted = (i) => !!req?.side?.pokemon?.[i]?.condition?.endsWith('fnt');
    const chosenSwitches = picks.filter((x) => x.startsWith('switch')).map((x) => Number(x.split(' ')[1]) - 1);
    const benchFor = () => (req?.side?.pokemon || []).map((p, i) => ({ p, i }))
      .filter(({ p, i }) => i >= nSlots && !p.active && !p.condition.endsWith('fnt') && !chosenSwitches.includes(i));
    // qué tiene que hacer cada hueco: 'act' (elegir), 'switch' (cambio obligado) o 'pass'
    const slotKind = (i) => {
      if (!req) return 'pass';
      if (req.forceSwitch) return req.forceSwitch[i] ? 'switch' : 'pass';
      if (fainted(i) || !req.active?.[i] || req.active[i].commanding) return 'pass';
      return 'act';
    };
    // rellenar automáticamente los "pass" y los cambios imposibles
    let cur = picks.length;
    const autoPicks = [...picks];
    while (cur < nSlots) {
      const kind = slotKind(cur);
      if (kind === 'pass' || (kind === 'switch' && benchFor().length === 0)) { autoPicks.push('pass'); cur++; continue; }
      break;
    }
    const slot = cur < nSlots ? cur : -1;
    const active = slot >= 0 ? req?.active?.[slot] : null;
    const forced = slot >= 0 && slotKind(slot) === 'switch';
    const teraUsed = autoPicks.some((x) => x.includes('terastallize'));
    const myPos = mode === 'doubles' ? `${bottom}${'ab'[Math.max(0, slot)]}` : ownPos.find((x) => x.startsWith(bottom)) || `${bottom}a`;
    const myMonNick = view.pos[myPos]?.nick || '';

    const pickDone = (choice) => {
      const next = [...autoPicks, choice];
      setAiming(null);
      // ¿quedan huecos por elegir?
      let n = next.length;
      while (n < nSlots && (slotKind(n) === 'pass')) { next.push('pass'); n++; }
      if (n >= nSlots) choose(next.join(', '));
      else setPicks(next);
    };
    const undo = () => { setAiming(null); setPicks((ps) => ps.slice(0, -1)); };

    // ¿necesita objetivo este ataque?
    const NEEDS_TARGET = ['normal', 'any', 'adjacentFoe', 'adjacentAlly', 'adjacentAllyOrSelf'];
    const myIdx = mode === 'doubles' ? slot : ownPos.findIndex((x) => x.startsWith(bottom));
    const targetsFor = (target) => {
      const foes = foePos.map((ps, i) => ({ loc: i + 1, ps, p: view.pos[ps], foe: true }));
      const allies = ownPos.map((ps, i) => ({ loc: -(i + 1), ps, p: view.pos[ps], self: i === myIdx }));
      let list = [];
      if (target === 'adjacentAlly') list = allies.filter((x) => !x.self);
      else if (target === 'adjacentAllyOrSelf') list = allies;
      else if (target === 'adjacentFoe') list = foes;
      else list = [...foes, ...allies.filter((x) => !x.self)];
      const alive = list.filter((x) => x.p && !x.p.fainted);
      return alive.length ? alive : list;
    };
    const moveChoice = (i) => `move ${i + 1}`;
    const clickMove = (i, m) => {
      const t = many ? m.target : '';
      const extra = tera && active.canTerastallize && !teraUsed ? ' terastallize' : '';
      if (many && NEEDS_TARGET.includes(t)) {
        const ts = targetsFor(t);
        if (ts.length === 1) pickDone(`${moveChoice(i)} ${ts[0].loc}${extra}`);
        else setAiming({ i, m, extra, targets: ts });
      } else pickDone(`${moveChoice(i)}${extra}`);
    };

    const canSwitch = req && !active?.trapped && !req.wait;
    const switches = benchFor();

    body = (
      <div className="pk-layout">
        <div className="pk-left">
          <div className={`pk-field weather-${view.weather || 'none'} ${many ? 'dbl' : ''}`}>
            {foePos.map((ps, i) => monBox(ps, false, i))}
            {ownPos.map((ps, i) => monBox(ps, true, i))}
            {(view.weather || view.fields.length > 0) && (
              <div className="pk-weather">{[view.weather, ...view.fields].filter(Boolean).join(' · ')}</div>
            )}
          </div>

          <div className="pk-controls">
            {playing ? (
              <div className="pk-msg muted">
                ▶ …
                <button className="btn small ghost pk-skip" onClick={() => setShown(lines.length)}>⏩ Saltar animación</button>
              </div>
            ) : e.ended ? (
              <div className="pk-msg">{view.winner ? `🏆 ¡${view.winner} ha ganado!` : 'Combate terminado.'}</div>
            ) : !mySide ? (
              <div className="pk-msg muted">👀 Estás mirando el combate. Turno {view.turn}.</div>
            ) : waitingReveal || (mySide && !need.includes(mySide)) ? (
              <div className="pk-msg muted">⏳ Esperando a {waitingFor.length ? waitingFor.join(', ') : 'los demás'}…</div>
            ) : myTurn && req && slot >= 0 ? (
              <>
                {nSlots > 1 && (
                  <div className="pk-label pk-slot">
                    Pokémon {slot + 1} de {nSlots}
                    {picks.length > 0 && <button className="btn small ghost" onClick={undo}>↩ Atrás</button>}
                  </div>
                )}
                {aiming ? (
                  <>
                    <div className="pk-label">¿A quién ataca con {mod.moveName(aiming.m.id)}?</div>
                    <div className="pk-switches">
                      {aiming.targets.map((tg) => (
                        <button key={tg.loc} className={`pk-switch ${tg.foe ? 'foe' : 'ally'}`} disabled={sending}
                          onClick={() => pickDone(`${moveChoice(aiming.i)} ${tg.loc}${aiming.extra}`)}>
                          {tg.p && <img src={mod.icon(tg.p.species)} alt={tg.p.species} />}
                          <span>{tg.p?.nick || 'Hueco vacío'}</span>
                          <small>{tg.foe ? 'Rival' : 'Aliado'}</small>
                        </button>
                      ))}
                    </div>
                    <button className="btn small ghost" onClick={() => setAiming(null)}>Cancelar</button>
                  </>
                ) : (
                  <>
                    {!forced && active && (
                      <>
                        <div className="pk-label">¿Qué debería hacer {myMonNick || 'tu Pokémon'}?</div>
                        <div className="pk-moves">
                          {active.moves.map((m, i) => {
                            const info = mod.moveInfo(m.id);
                            return (
                              <button key={m.id + i} className="pk-move" disabled={m.disabled || sending}
                                style={{ '--tc': TYPE_COLORS[info.type] || '#888' }}
                                title={`${TYPES_ES[info.type] || info.type} · ${info.category === 'Status' ? 'Estado' : info.category === 'Physical' ? 'Físico' : 'Especial'}${info.power ? ` · Potencia ${info.power}` : ''} · Precisión ${info.accuracy}\n${info.desc || ''}`}
                                onClick={() => clickMove(i, m)}>
                                <b>{info.name}</b>
                                <small>{TYPES_ES[info.type] || info.type} · {m.pp ?? '—'}/{m.maxpp ?? '—'} PP</small>
                              </button>
                            );
                          })}
                        </div>
                        {active.canTerastallize && !teraUsed && (
                          <label className="check pk-tera">
                            <input type="checkbox" checked={tera} onChange={(ev) => setTera(ev.target.checked)} />
                            Teracristalizar (tipo {TYPES_ES[active.canTerastallize] || active.canTerastallize})
                          </label>
                        )}
                      </>
                    )}
                    {(forced || canSwitch) && switches.length > 0 && (
                      <>
                        <div className="pk-label">{forced ? '¡Elige al siguiente Pokémon!' : 'Cambiar'}</div>
                        <div className="pk-switches">
                          {switches.map(({ p, i }) => {
                            const sp = p.details.split(', ')[0];
                            const [hp, max] = p.condition.split(' ')[0].split('/').map(Number);
                            return (
                              <button key={i} className="pk-switch" disabled={sending} onClick={() => pickDone(`switch ${i + 1}`)}
                                title={`${sp}${p.item ? ` · ${mod.itemName(p.item)}` : ''}${p.ability || p.baseAbility ? ` · ${mod.abilityName(p.ability || p.baseAbility)}` : ''}\n${(p.moves || []).map((x) => mod.moveName(x)).join(', ')}`}>
                                <img src={mod.icon(sp)} alt={sp} />
                                <span>{sp}</span>
                                <small>{max ? Math.round((hp / max) * 100) : 0}%</small>
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                    {active?.trapped && !forced && <div className="hint">¡No puedes cambiar de Pokémon!</div>}
                  </>
                )}
              </>
            ) : myTurn && req && slot < 0 ? (
              <div className="pk-msg muted">
                Enviando…
                <button className="btn small ghost" onClick={() => choose(autoPicks.join(', '))}>Enviar</button>
              </div>
            ) : (
              <div className="pk-msg muted">…</div>
            )}
            {mySide && !e.ended && battle.status === 'active' && (
              <button className="btn small ghost danger pk-forfeit" onClick={forfeit}>🏳️ Rendirse</button>
            )}
          </div>
        </div>

        <div className="pk-log" ref={logRef}>
          {view.log.map((l, i) => <div key={i} className={`pk-line ${l.cls}`}>{l.text}</div>)}
        </div>
      </div>
    );
  }

  return (
    <div className="overlay pk-overlay" onMouseDown={(ev) => ev.target === ev.currentTarget && onClose()}>
      <div className="pk-window">
        <header className="pk-head">
          <b>⚔️ {battle ? formatLabel(battle.format) : 'Combate'}</b>
          {started && <span className="muted">{teamNames('A')} vs {teamNames('B')}</span>}
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} title="Cerrar">✕</button>
        </header>
        {err && <div className="alert inline" onClick={() => setErr('')}>{err}</div>}
        {body}
        <div className="pk-credit">Simulador de Pokémon Showdown (smogon) · Pokémon es © Nintendo / Game Freak / The Pokémon Company</div>
      </div>
    </div>
  );
}
