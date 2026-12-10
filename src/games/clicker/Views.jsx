import { useMemo, useState } from 'react';
import {
  ACHIEVEMENTS, ACH_BY_ID, BUILDINGS, CHALLENGES, HEAVEN, RARITY, REBIRTH_TREE, UPGRADES, UPGRADE_KINDS, fmt, fmtTime,
} from './data';
import * as E from './engine';

/* ---------- insignia de logro (también se usa en el ranking) ---------- */
export function Badge({ a, size = 40, locked = false, onClick, title }) {
  const r = RARITY[a?.rare || 1];
  return (
    <button type="button" className={`ck-badge ${locked ? 'locked' : ''}`} style={{ '--rc': r.color, width: size, height: size, fontSize: size * 0.5 }}
      onClick={onClick} title={title || (a ? `${a.name} · ${r.name}\n${a.desc}` : '')}>
      {locked && a?.secret ? '❓' : a?.icon || '🏆'}
    </button>
  );
}

/* ---------- mejoras ---------- */
export function UpgradesView({ s, c, act }) {
  const [filter, setFilter] = useState('todas');
  const [showOwned, setShowOwned] = useState(false);
  const avail = E.availableUpgrades(s, c);
  const kinds = ['todas', 'click', 'tier', 'global', 'merit', 'synergy', 'special'];
  const match = (u) => filter === 'todas' || u.kind === filter || (filter === 'click' && u.kind === 'clickpct');
  const list = (showOwned ? UPGRADES.filter((u) => c.owned.has(u.id)) : avail).filter(match);
  const blocked = c.rule === 'noupgrades';
  return (
    <div className="ck-page">
      <div className="ck-page-head">
        <h2>⬆️ Mejoras</h2>
        <span className="muted">{s.u.length} de {UPGRADES.length} compradas</span>
      </div>
      {blocked && <div className="ck-warn">⚔️ Estás en el desafío «Sin mejoras»: no puedes comprar mejoras.</div>}
      <div className="ck-chips">
        {kinds.map((k) => <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{k === 'todas' ? 'Todas' : UPGRADE_KINDS[k]}</button>)}
        <span className="spacer" />
        <button className={showOwned ? 'active' : ''} onClick={() => setShowOwned(!showOwned)}>{showOwned ? '✓ Compradas' : 'Ver compradas'}</button>
      </div>
      {list.length === 0 && <p className="muted ck-empty">{showOwned ? 'Aún no has comprado mejoras de este tipo.' : 'No hay mejoras disponibles de este tipo. Sigue produciendo y comprando edificios.'}</p>}
      <div className="ck-uplist">
        {list.map((u) => {
          const cost = E.upgradeCost(c, u);
          const own = c.owned.has(u.id);
          const can = !own && !blocked && s.score >= cost;
          return (
            <button key={u.id} className={`ck-upcard ${can ? 'can' : ''} ${own ? 'own' : ''}`} disabled={own || blocked}
              onClick={() => act((st, cc) => E.buyUpgrade(st, cc, u), { sound: 'buy' })}>
              <span className="ck-icon">{u.icon}</span>
              <span className="ck-info">
                <b>{u.name}</b>
                <small>{u.desc}</small>
                <small className="ck-tag">{UPGRADE_KINDS[u.kind]}{u.flavor ? ` · ${u.flavor}` : ''}</small>
              </span>
              <span className="ck-price">{own ? '✓' : `${fmt(cost)}`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- logros ---------- */
export function AchievementsView({ s, act }) {
  const [filter, setFilter] = useState('todos');
  const [sel, setSel] = useState(null);
  const got = Object.keys(s.ach).length;
  const list = ACHIEVEMENTS.filter((a) => {
    const has = !!s.ach[a.id];
    if (filter === 'conseguidos') return has;
    if (filter === 'pendientes') return !has;
    if (filter.startsWith('r')) return a.rare === Number(filter.slice(1));
    return true;
  });
  const byRare = [1, 2, 3, 4].map((r) => [r, ACHIEVEMENTS.filter((a) => a.rare === r && s.ach[a.id]).length, ACHIEVEMENTS.filter((a) => a.rare === r).length]);
  const a = sel && ACH_BY_ID[sel];
  return (
    <div className="ck-page">
      <div className="ck-page-head">
        <h2>🏆 Logros</h2>
        <span className="muted">{got} de {ACHIEVEMENTS.length} · Mérito {Math.round(got * 4)}%</span>
      </div>
      <div className="ck-rarity-sum">
        {byRare.map(([r, n, t]) => <span key={r} style={{ '--rc': RARITY[r].color }}><i /> {RARITY[r].name} {n}/{t}</span>)}
      </div>
      <div className="ck-showcase">
        <b>Tu vitrina</b>
        <span className="muted">Los 3 logros que se ven junto a tu nombre en el ranking. Toca un logro conseguido para ponerlo.</span>
        <div className="ck-showcase-row">
          {[0, 1, 2].map((i) => {
            const x = ACH_BY_ID[s.showcase[i]];
            return x ? <Badge key={i} a={x} size={52} onClick={() => setSel(x.id)} /> : <span key={i} className="ck-slot">＋</span>;
          })}
        </div>
      </div>
      <div className="ck-chips">
        {[['todos', 'Todos'], ['conseguidos', 'Conseguidos'], ['pendientes', 'Pendientes'], ['r1', 'Bronce'], ['r2', 'Plata'], ['r3', 'Oro'], ['r4', 'Diamante']]
          .map(([k, l]) => <button key={k} className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      <div className="ck-ach-grid">
        {list.map((x) => <Badge key={x.id} a={x} size={46} locked={!s.ach[x.id]} onClick={() => setSel(x.id)}
          title={!s.ach[x.id] && x.secret ? 'Logro secreto' : undefined} />)}
      </div>
      {a && (
        <div className="ck-ach-detail" style={{ '--rc': RARITY[a.rare].color }}>
          <Badge a={a} size={64} locked={!s.ach[a.id]} />
          <div>
            <b>{!s.ach[a.id] && a.secret ? 'Logro secreto' : a.name}</b>
            <div className="ck-rare" style={{ color: RARITY[a.rare].color }}>{RARITY[a.rare].name}{a.secret ? ' · secreto' : ''}</div>
            <div className="muted">{!s.ach[a.id] && a.secret ? '¿Cómo se conseguirá?' : a.desc}</div>
            {s.ach[a.id] && <div className="muted small">Conseguido el {new Date(s.ach[a.id]).toLocaleString('es-ES')}</div>}
          </div>
          <span className="spacer" />
          {s.ach[a.id] && (
            <button className="btn small" onClick={() => act((st) => E.toggleShowcase(st, a.id), { save: 'now' })}>
              {s.showcase.includes(a.id) ? 'Quitar de la vitrina' : '📌 A la vitrina'}
            </button>
          )}
          <button className="icon-btn" onClick={() => setSel(null)}>✕</button>
        </div>
      )}
    </div>
  );
}

/* ---------- estadísticas ---------- */
export function StatsView({ s, c }) {
  const now = Date.now();
  const rows = [
    ['Puntos actuales', fmt(s.score)],
    ['Ganados en esta ascensión', fmt(s.runTotal)],
    ['Ganados desde el último renacimiento', fmt(s.cycleTotal)],
    ['Ganados en total (historia)', fmt(s.allTotal)],
    ['Puntos por segundo', fmt(c.pps)],
    ['Puntos por click', fmt(c.click)],
    ['Clicks totales', fmt(s.clicks)],
    ['Clicks en esta ascensión', fmt(s.runClicks)],
    ['Ganado haciendo click', fmt(s.clickTotal)],
    ['Edificios que tienes', fmt(c.buildings)],
    ['Edificios comprados (historia)', fmt(s.stats.bought)],
    ['Mejoras compradas', `${s.u.length} de ${UPGRADES.length} (${fmt(s.stats.upBought)} en total)`],
    ['Logros', `${Object.keys(s.ach).length} de ${ACHIEVEMENTS.length}`],
    ['Tiempo desde que empezaste', fmtTime(now - s.stats.start)],
    ['Tiempo con el juego abierto', fmtTime(s.stats.played)],
    ['Tiempo desde la última ascensión', fmtTime(now - s.stats.runStart)],
    ['Mayor producción alcanzada', `${fmt(s.stats.maxPps)}/s`],
    ['Mayor cantidad acumulada', fmt(s.stats.maxScore)],
    ['Ascensiones', fmt(s.prestige.ascensions)],
    ['Nivel de prestigio', fmt(s.prestige.level)],
    ['Renacimientos', fmt(s.rebirth.count)],
    ['Desafíos completados', `${Object.keys(s.chDone).length} de ${CHALLENGES.length}`],
    ['Estrellas doradas', fmt(s.golden)],
    ['Eventos de sala', fmt(s.eventsJoined)],
    ['📝 pillados', fmt(s.drops)],
  ];
  return (
    <div className="ck-page">
      <div className="ck-page-head"><h2>📊 Estadísticas</h2></div>
      <div className="ck-stats-grid">
        {rows.map(([k, v]) => <div key={k} className="ck-stat"><span className="muted">{k}</span><b>{v}</b></div>)}
      </div>
      <h3>Multiplicadores actuales</h3>
      <div className="ck-mults">
        {c.mults.length === 0 && c.temp.length === 0 && <p className="muted">Todavía ninguno.</p>}
        {[...c.mults, ...c.temp.map((t) => ({ ...t, temp: true }))].map((m) => (
          <div key={m.label} className={`ck-mult ${m.temp ? 'temp' : ''} ${m.m < 1 ? 'bad' : ''}`}><span>{m.label}</span><b>×{fmt(m.m, 2)}</b></div>
        ))}
        <div className="ck-mult total"><span>Total</span><b>×{fmt(c.permanent * c.temp.reduce((a, t) => a * t.m, 1), 2)}</b></div>
      </div>
      <h3>Producción por edificio</h3>
      <div className="ck-mults">
        {BUILDINGS.filter((b) => s.b[b.id]).map((b) => (
          <div key={b.id} className="ck-mult"><span>{b.icon} {b.name} ×{s.b[b.id]}</span><b>{fmt(c.perTotal[b.id] * c.permanent)}/s</b></div>
        ))}
      </div>
    </div>
  );
}

/* ---------- árbol de habilidades (sirve para los dos árboles) ---------- */
export function SkillTree({ s, nodes, rebirthTree, money, onBuy }) {
  const [sel, setSel] = useState(null);
  const W = 104; const H = 104;
  const maxX = Math.max(...nodes.map((n) => n.x)); const maxY = Math.max(...nodes.map((n) => n.y));
  const pos = (n) => ({ x: n.x * W + W / 2, y: n.y * H + H / 2 });
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const node = sel && byId[sel];
  return (
    <div className="ck-tree-wrap">
      <div className="ck-tree" style={{ width: (maxX + 1) * W, height: (maxY + 1) * H }}>
        <svg width={(maxX + 1) * W} height={(maxY + 1) * H}>
          {nodes.flatMap((n) => n.req.map((r) => {
            const a = pos(byId[r]); const b = pos(n);
            const on = E.nodeState(s, n, rebirthTree) === 'owned';
            const reachable = E.nodeState(s, byId[r], rebirthTree) === 'owned';
            return <line key={`${r}-${n.id}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className={on ? 'on' : reachable ? 'half' : ''} />;
          }))}
        </svg>
        {nodes.map((n) => {
          const st = E.nodeState(s, n, rebirthTree);
          const p = pos(n);
          return (
            <button key={n.id} className={`ck-node ${st} ${sel === n.id ? 'sel' : ''}`} style={{ left: p.x, top: p.y }} onClick={() => setSel(n.id)}
              title={`${n.name}\n${n.desc}`}>
              <span className="ck-node-icon">{st === 'locked' ? '🔒' : n.icon}</span>
              <span className="ck-node-cost">{st === 'owned' ? '✓' : `${fmt(n.cost)} ${money}`}</span>
            </button>
          );
        })}
      </div>
      {node && (() => {
        const st = E.nodeState(s, node, rebirthTree);
        return (
          <div className="ck-node-detail">
            <span className="ck-node-big">{node.icon}</span>
            <div>
              <b>{node.name}</b>{node.branch && <span className="ck-tag"> · rama {node.branch}</span>}
              <div>{node.desc}</div>
              <div className="muted small">
                Cuesta {fmt(node.cost)} {money}
                {node.req.length > 0 && <> · Necesita: {node.req.map((r) => byId[r].name).join(', ')}</>}
              </div>
            </div>
            <span className="spacer" />
            {st === 'owned' ? <span className="ck-owned">✓ Comprada</span>
              : <button className="btn" disabled={st !== 'buyable'} onClick={() => onBuy(node.id)}>{st === 'locked' ? 'Bloqueada' : st === 'expensive' ? 'No te llega' : 'Comprar'}</button>}
          </div>
        );
      })()}
    </div>
  );
}

/* ---------- ascensión ---------- */
export function AscensionView({ s, c, act, confirm }) {
  const gain = E.prestigeGain(s, c);
  const lvlNow = E.levelFor(s, c);
  const nextAt = E.nextLevelAt(s, c);
  const prevAt = (Math.max(lvlNow, s.prestige.level) / c.prestigeGain) ** 3 * 1e9;
  const prog = Math.max(0, Math.min(1, (s.cycleTotal - prevAt) / Math.max(1, nextAt - prevAt)));
  const potPct = s.prestige.tree.includes('pot3') ? 100 : s.prestige.tree.includes('pot2') ? 75 : s.prestige.tree.includes('pot1') ? 50 : 0;
  return (
    <div className="ck-page ck-heaven">
      <div className="ck-stars" />
      <div className="ck-heaven-head">
        <div className="ck-big-stat"><span>Nivel de prestigio</span><b>⭐ {fmt(s.prestige.level)}</b><small>+{fmt(s.prestige.level * potPct / 100)}% de producción</small></div>
        <div className="ck-big-stat"><span>Matrículas de Honor</span><b>🎓 {fmt(s.prestige.chips)}</b><small>para gastar en el árbol</small></div>
        <div className="ck-big-stat glow"><span>Si asciendes ahora</span><b>+{fmt(gain)} ⭐</b><small>{s.prestige.ascensions} ascensiones hechas</small></div>
      </div>
      <div className="ck-progress-label muted">Siguiente nivel: {fmt(Math.max(0, nextAt - s.cycleTotal))} puntos más</div>
      <div className="ck-bar"><i style={{ width: `${prog * 100}%` }} /></div>
      <button className="btn ck-ascend-btn" disabled={gain < 1} onClick={() => confirm('ascend')}>
        {gain < 1 ? `Necesitas ${fmt(nextAt)} puntos desde el último renacimiento` : `🎓 Ascender y ganar ${fmt(gain)} ${gain === 1 ? 'nivel' : 'niveles'}`}
      </button>
      {potPct === 0 && <p className="ck-hint-heaven">💡 Compra «Potencial académico» para que tu nivel de prestigio aumente la producción.</p>}
      <h3>Árbol de ascensión</h3>
      <SkillTree s={s} nodes={HEAVEN} money="🎓" onBuy={(id) => act((st) => E.buyNode(st, id), { save: 'now', sound: 'buy' })} />
      {s.prestige.history.length > 0 && (
        <>
          <h3>Historial</h3>
          <div className="ck-history">
            {s.prestige.history.map((h, i) => (
              <div key={i}><span>{new Date(h.at).toLocaleString('es-ES')}</span><b>+{fmt(h.gained)} ⭐</b><span className="muted">→ nivel {fmt(h.level)}</span></div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- renacimiento ---------- */
export function RebirthView({ s, act, confirm }) {
  const need = E.rebirthNeed(s);
  const gain = E.wisdomGain(s);
  const prog = Math.min(1, s.prestige.level / need);
  const benefits = [
    [`Etapa ${s.rebirth.count + 1}`, `Producción ×${fmt(2 ** s.rebirth.count)} (×2 por cada renacimiento)`],
    ...BUILDINGS.filter((b) => b.etapa).map((b) => [`${b.icon} ${b.name}`, s.rebirth.count >= b.etapa ? 'Desbloqueado' : `Se desbloquea en la etapa ${b.etapa + 1}`]),
    ...REBIRTH_TREE.filter((n) => s.rebirth.tree.includes(n.id)).map((n) => [`${n.icon} ${n.name}`, n.desc]),
  ];
  return (
    <div className="ck-page ck-rebirth">
      <div className="ck-sun" />
      <div className="ck-heaven-head">
        <div className="ck-big-stat"><span>Etapa</span><b>🌅 {s.rebirth.count + 1}</b><small>{s.rebirth.count} renacimientos</small></div>
        <div className="ck-big-stat"><span>Sabiduría</span><b>🌟 {fmt(s.rebirth.wisdom)}</b><small>para el árbol de renacimiento</small></div>
        <div className="ck-big-stat glow"><span>Si renaces ahora</span><b>+{fmt(gain)} 🌟</b><small>y pasas a la etapa {s.rebirth.count + 2}</small></div>
      </div>
      <div className="ck-progress-label muted">Requisito: nivel de prestigio {fmt(need)} (tienes {fmt(s.prestige.level)})</div>
      <div className="ck-bar sun"><i style={{ width: `${prog * 100}%` }} /></div>
      <button className="btn ck-rebirth-btn" disabled={!E.canRebirth(s)} onClick={() => confirm('rebirth')}>
        {E.canRebirth(s) ? `🌅 Renacer (+${fmt(gain)} Sabiduría)` : `Llega a nivel ${fmt(need)} de prestigio para renacer`}
      </button>
      <div className="ck-rebirth-cols">
        <div>
          <h3>Beneficios permanentes</h3>
          <div className="ck-history">{benefits.map(([k, v]) => <div key={k}><b>{k}</b><span className="muted">{v}</span></div>)}</div>
        </div>
        <div>
          <h3>Qué pasa al renacer</h3>
          <ul className="ck-list-plain">
            <li>❌ Pierdes: puntos, edificios, mejoras, nivel de prestigio y Matrículas{s.rebirth.tree.includes('rt8') ? ' (conservas el 10%)' : ''}{s.rebirth.tree.includes('rt6') ? '' : ', y el árbol de ascensión'}.</li>
            <li>✅ Conservas: logros, desafíos completados, estadísticas históricas, el árbol de renacimiento{s.rebirth.tree.includes('rt6') ? ' y el de ascensión' : ''}.</li>
            <li>⬆️ Ganas: una etapa nueva (×2 producción), Sabiduría y edificios nuevos.</li>
          </ul>
        </div>
      </div>
      <h3>Árbol de renacimiento</h3>
      <SkillTree s={s} nodes={REBIRTH_TREE} rebirthTree money="🌟" onBuy={(id) => act((st) => E.buyNode(st, id), { save: 'now', sound: 'buy' })} />
      {s.rebirth.history.length > 0 && (
        <>
          <h3>Historial de renacimientos</h3>
          <div className="ck-history">
            {s.rebirth.history.map((h, i) => (
              <div key={i}><span>{new Date(h.at).toLocaleString('es-ES')}</span><b>+{fmt(h.gained)} 🌟</b><span className="muted">con nivel {fmt(h.level)} y {h.ascensions} ascensiones</span></div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- desafíos ---------- */
export function ChallengesView({ s, act, confirm }) {
  const active = s.challenge && CHALLENGES.find((ch) => ch.id === s.challenge.id);
  return (
    <div className="ck-page">
      <div className="ck-page-head"><h2>⚔️ Desafíos</h2><span className="muted">{Object.keys(s.chDone).length} de {CHALLENGES.length} completados</span></div>
      <p className="muted">Al empezar un desafío asciendes (te llevas el nivel que hayas ganado) y la nueva partida tiene una regla especial. Lo completas al ganar el objetivo en esa partida.</p>
      <div className="ck-ch-grid">
        {CHALLENGES.map((ch) => {
          const unlocked = E.challengeUnlocked(s, ch);
          const done = s.chDone[ch.id];
          const isOn = active?.id === ch.id;
          const prog = isOn ? Math.min(1, s.runTotal / ch.goal) : done ? 1 : 0;
          return (
            <div key={ch.id} className={`ck-ch ${done ? 'done' : ''} ${isOn ? 'on' : ''} ${unlocked ? '' : 'locked'}`}>
              <div className="ck-ch-head"><span className="ck-ch-icon">{unlocked ? ch.icon : '🔒'}</span><b>{ch.name}</b>{done && <span className="ck-owned">✓</span>}</div>
              <div><b>Regla:</b> {ch.desc}</div>
              <div><b>Objetivo:</b> gana {fmt(ch.goal)} puntos{ch.limitMs ? ` en ${ch.limitMs / 60000} min` : ''}</div>
              <div><b>Premio:</b> {ch.reward}</div>
              {(isOn || done) && <div className="ck-bar small"><i style={{ width: `${prog * 100}%` }} /></div>}
              {isOn && ch.limitMs && <div className="muted small">Quedan {fmtTime(ch.limitMs - (Date.now() - s.challenge.start))}</div>}
              {!unlocked && <div className="muted small">Se desbloquea en el árbol ({ch.unlock.startsWith('rt') ? 'renacimiento' : 'ascensión'}).</div>}
              <div className="row-end">
                {isOn ? <button className="btn small ghost danger" onClick={() => act((st) => E.abandonChallenge(st), { save: 'now' })}>Abandonar</button>
                  : <button className="btn small" disabled={!unlocked || !!active} onClick={() => confirm('challenge', ch.id)}>{done ? 'Repetir' : 'Empezar'}</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- ranking ---------- */
export function RankingView({ ranking, uid }) {
  const [open, setOpen] = useState(null);
  return (
    <div className="ck-page">
      <div className="ck-page-head"><h2>🥇 Clasificación de la sala</h2><span className="muted">por puntos ganados en total</span></div>
      <div className="ck-rank-list">
        {ranking.map((r, i) => {
          const live = r.id === uid || (r.at && Date.now() - r.at < 60000);
          return (
            <div key={r.id} className={`ck-rank-row ${r.id === uid ? 'me' : ''}`} onClick={() => setOpen(open === r.id ? null : r.id)}>
              <span className="ck-pos">{['🥇', '🥈', '🥉'][i] || `${i + 1}.`}</span>
              <span className="ck-name">{r.n || 'Alguien'} {live && <i className="ck-live" title="Jugando ahora" />}</span>
              <span className="ck-flex">{(r.sh || []).map((id) => ACH_BY_ID[id] && <Badge key={id} a={ACH_BY_ID[id]} size={28} />)}</span>
              <span className="ck-rank-meta">
                <span title="Logros">🏆 {r.a || 0}</span>
                {r.p > 0 && <span title="Nivel de prestigio">⭐ {fmt(r.p)}</span>}
                {r.rb > 0 && <span title="Renacimientos">🌅 {r.rb}</span>}
              </span>
              <span className="ck-pts"><b>{fmt(r.t || 0)}</b><small>{fmt(r.r || 0)}/s</small></span>
              {open === r.id && (
                <div className="ck-rank-card" onClick={(e) => e.stopPropagation()}>
                  <div><b>{r.n}</b> · {fmt(r.t || 0)} puntos en total · {fmt(r.r || 0)}/s</div>
                  <div className="ck-rank-card-stats">
                    <span>🏆 {r.a || 0} logros</span><span>⭐ Nivel {fmt(r.p || 0)}</span><span>🎓 {r.asc || 0} ascensiones</span>
                    <span>🌅 {r.rb || 0} renacimientos</span><span>⚔️ {r.ch || 0} desafíos</span>
                  </div>
                  <div className="ck-flex big">
                    {(r.sh || []).length === 0 && <span className="muted">No tiene logros en la vitrina.</span>}
                    {(r.sh || []).map((id) => ACH_BY_ID[id] && (
                      <span key={id} className="ck-flex-item"><Badge a={ACH_BY_ID[id]} size={44} /><small>{ACH_BY_ID[id].name}</small></span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="hint">Toca a alguien para ver su vitrina de logros. Se actualiza cada 15 segundos.</p>
    </div>
  );
}

/* ---------- opciones y guardado ---------- */
export function OptionsView({ s, act, saveNow, lastSave, onReset }) {
  const [exported, setExported] = useState('');
  const [copied, setCopied] = useState(false);
  const opt = (k, v) => act((st) => { st.opts = { ...st.opts, [k]: v }; }, { save: 'now' });
  const doExport = () => setExported(E.exportText(s));
  const download = () => {
    const blob = new Blob([E.exportText(s)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `clicker-aulachat-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const savedAgo = useMemo(() => (lastSave ? fmtTime(Date.now() - lastSave) : 'nunca'), [lastSave]);
  return (
    <div className="ck-page">
      <div className="ck-page-head"><h2>⚙️ Opciones</h2></div>
      <div className="ck-opts">
        <label className="ck-opt">Números
          <select value={s.opts.notation} onChange={(e) => opt('notation', e.target.value)}>
            <option value="words">Con nombres (1,5 billones)</option>
            <option value="sci">Científica (1,50e12)</option>
          </select>
        </label>
        <label className="ck-opt-row"><input type="checkbox" checked={!!s.opts.sound} onChange={(e) => opt('sound', e.target.checked)} /> Sonidos</label>
        <label className="ck-opt-row"><input type="checkbox" checked={s.opts.particles !== false} onChange={(e) => opt('particles', e.target.checked)} /> Partículas al hacer click</label>
      </div>
      <h3>💾 Guardado</h3>
      <p className="muted">La partida se guarda sola en la nube cada 15 segundos, al comprar, al ascender o renacer, y al cerrar. Último guardado: hace {savedAgo}.</p>
      <div className="ck-opts-btns">
        <button className="btn" onClick={saveNow}>Guardar ahora</button>
        <button className="btn ghost" onClick={doExport}>Exportar partida (texto)</button>
        <button className="btn ghost" onClick={download}>Descargar copia (.txt)</button>
      </div>
      {exported && (
        <div className="ck-export">
          <textarea readOnly value={exported} onFocus={(e) => e.target.select()} />
          <button className="btn small" onClick={async () => { try { await navigator.clipboard.writeText(exported); setCopied(true); } catch { /* seleccionado */ } }}>{copied ? '✓ Copiado' : 'Copiar'}</button>
          <p className="hint">Es una copia de seguridad de tu partida. No se puede importar para que nadie haga trampas en el ranking.</p>
        </div>
      )}
      <h3 className="danger-title">Zona peligrosa</h3>
      <button className="btn ghost danger" onClick={onReset}>🗑️ Borrar la partida y empezar de cero</button>
    </div>
  );
}
