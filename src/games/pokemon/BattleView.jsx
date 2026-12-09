import { useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { parseBattle, STATUS_ES, TYPES_ES } from './format';
import { formatGen, formatLabel, TYPE_COLORS } from './formats';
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
  const side = (a[2] || '').slice(0, 2);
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

  const started = battle && battle.p2 && ['active', 'done'].includes(battle.status);
  const mySide = battle ? (battle.p1?.uid === uid ? 'p1' : battle.p2?.uid === uid ? 'p2' : null) : null;

  // cargar el simulador
  useEffect(() => {
    if (!started || mod) return;
    import('./engine.js').then(setMod).catch((e) => setErr(`No se pudo cargar el simulador: ${e.message}`));
  }, [started, mod]);

  // crear el combate y avanzar con los pasos que ya estén completos
  useEffect(() => {
    if (!mod || !started) return;
    if (!eng.current) {
      const n1 = battle.p1.name;
      const n2 = battle.p2.name === n1 ? `${battle.p2.name} (2)` : battle.p2.name;
      eng.current = new mod.Engine({ format: battle.format, seed: battle.seed, t1: battle.t1, t2: battle.t2, p1name: n1, p2name: n2 });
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
    const w = e.winner === battle.p1.name ? battle.p1.uid : battle.p2.uid;
    updateDoc(bRef, { status: 'done', winner: w }).catch(() => {});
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
      const pb = before.sides[a.side]?.active; const pa = after.sides[a.side]?.active;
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
      await savePending(uid, bid, { k, choice, salt });
      const alone = need.length === 1; // si solo elijo yo (p. ej. un cambio forzado), lo mando todo ya
      await setDoc(doc(db, ...base, 'battles', bid, 'steps', String(k)),
        alone ? { [`${mySide}h`]: h, [`${mySide}c`]: choice, [`${mySide}s`]: salt } : { [`${mySide}h`]: h }, { merge: true });
      setTera(false);
    } catch (x) { setErr(x.message); }
    setSending(false);
  }

  async function forfeit() {
    if (!confirm('¿Rendirte? Perderás el combate.')) return;
    try { await updateDoc(bRef, { forfeit: mySide }); } catch (x) { setErr(x.message); }
  }

  /* ---------- pantalla ---------- */
  const bottom = mySide || 'p1';
  const top = bottom === 'p1' ? 'p2' : 'p1';
  const gen = battle ? formatGen(battle.format) : 9;
  const req = mySide && e ? e.req[mySide] : null;

  let body;
  if (battle === null) body = <div className="pk-center muted">Cargando…</div>;
  else if (battle === false) body = <div className="pk-center muted">Este combate ya no existe.</div>;
  else if (battle.status === 'open') body = <div className="pk-center">⚔️ Esperando a que alguien acepte el reto de <b>{battle.p1.name}</b>…</div>;
  else if (battle.status === 'cancelled') body = <div className="pk-center muted">El reto se canceló.</div>;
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
    const monBox = (side, back) => {
      const p = view.sides[side].active;
      const s = p ? mod.sprite(p.species, back ? 'back' : 'front', gen) : null;
      const an = anim && anim.side === side ? anim : null;
      const showSprite = s && (!p.fainted || an?.kind === 'faint');
      return (
        <div className={`pk-mon ${back ? 'bottom' : 'top'}`}>
          <div className="pk-info">
            <div className="pk-name">
              <b>{p?.nick || '—'}</b> {p && <small>Nv. {p.level}</small>}
              {p?.tera && <span className="pk-type" style={{ background: TYPE_COLORS[p.tera] }}>Tera {TYPES_ES[p.tera]}</span>}
            </div>
            <HpBar p={p} exact={side === mySide} />
            <Boosts p={p} />
            <div className="pk-player">{view.sides[side].name}</div>
            {teamIcons(side)}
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

    const active = req?.active?.[0];
    const canSwitch = req && !active?.trapped && !req.wait;
    const switches = req?.side?.pokemon.map((p, i) => ({ p, i })).filter(({ p, i }) => i > 0 && !p.active && !p.condition.endsWith('fnt')) || [];
    const forced = req?.forceSwitch?.[0];

    body = (
      <div className="pk-layout">
        <div className="pk-left">
          <div className={`pk-field weather-${view.weather || 'none'}`}>
            {monBox(top, false)}
            {monBox(bottom, true)}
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
              <div className="pk-msg muted">⏳ Esperando a {view.sides[top].name}…</div>
            ) : myTurn && req ? (
              <>
                {!forced && active && (
                  <>
                    <div className="pk-label">¿Qué debería hacer {view.sides[bottom].active?.nick}?</div>
                    <div className="pk-moves">
                      {active.moves.map((m, i) => {
                        const info = mod.moveInfo(m.id);
                        return (
                          <button key={m.id + i} className="pk-move" disabled={m.disabled || sending}
                            style={{ '--tc': TYPE_COLORS[info.type] || '#888' }}
                            title={`${TYPES_ES[info.type] || info.type} · ${info.category === 'Status' ? 'Estado' : info.category === 'Physical' ? 'Físico' : 'Especial'}${info.power ? ` · Potencia ${info.power}` : ''} · Precisión ${info.accuracy}\n${info.desc || ''}`}
                            onClick={() => choose(`move ${i + 1}${tera && active.canTerastallize ? ' terastallize' : ''}`)}>
                            <b>{info.name}</b>
                            <small>{TYPES_ES[info.type] || info.type} · {m.pp ?? '—'}/{m.maxpp ?? '—'} PP</small>
                          </button>
                        );
                      })}
                    </div>
                    {active.canTerastallize && (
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
                          <button key={i} className="pk-switch" disabled={sending} onClick={() => choose(`switch ${i + 1}`)}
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
          {battle?.p2 && <span className="muted">{battle.p1.name} vs {battle.p2.name}</span>}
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
