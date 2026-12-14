/* Lee el registro del combate (protocolo de Showdown) y saca:
   - el estado para dibujar la pantalla (quién está en el campo, vida, estados…)
   - el registro en español ("¡Es súper eficaz!", "¡Golpe crítico!"…) */

export const TYPES_ES = {
  Normal: 'Normal', Fire: 'Fuego', Water: 'Agua', Grass: 'Planta', Electric: 'Eléctrico', Ice: 'Hielo',
  Fighting: 'Lucha', Poison: 'Veneno', Ground: 'Tierra', Flying: 'Volador', Psychic: 'Psíquico', Bug: 'Bicho',
  Rock: 'Roca', Ghost: 'Fantasma', Dragon: 'Dragón', Dark: 'Siniestro', Steel: 'Acero', Fairy: 'Hada', Stellar: 'Astral', '???': '???',
};
export const STATUS_ES = { brn: 'QUE', par: 'PAR', slp: 'DOR', frz: 'CON', psn: 'ENV', tox: 'ENV' };
const STATUS_TEXT = {
  brn: 'se ha quemado', par: 'está paralizado', slp: 'se ha dormido', frz: 'se ha congelado',
  psn: 'ha sido envenenado', tox: 'ha sido gravemente envenenado',
};
const STAT_ES = { atk: 'Ataque', def: 'Defensa', spa: 'Ataque Especial', spd: 'Defensa Especial', spe: 'Velocidad', accuracy: 'Precisión', evasion: 'Evasión' };
const WEATHER_ES = {
  RainDance: 'Ha empezado a llover.', SunnyDay: 'El sol pega fuerte.', Sandstorm: 'Se ha levantado una tormenta de arena.',
  Hail: 'Ha empezado a granizar.', Snow: 'Ha empezado a nevar.', Snowscape: 'Ha empezado a nevar.',
  DesolateLand: 'El sol pega muy fuerte.', PrimordialSea: 'Llueve a cántaros.', DeltaStream: 'Soplan fuertes vientos.',
};
const CANT_ES = {
  slp: 'está dormido', par: 'está paralizado y no se puede mover', frz: 'está congelado', flinch: 'se ha amedrentado',
  recharge: 'tiene que recargar', Truant: 'está holgazaneando', nopp: 'no tiene PP', Taunt: 'está provocado',
};

const parseIdent = (id = '') => {
  const m = id.match(/^(p[1-4])([a-z])?: (.*)$/);
  return m ? { side: m[1], slot: m[2] || 'a', nick: m[3] } : { side: null, slot: '', nick: id };
};
const team = (side) => (Number(String(side).slice(1)) % 2 === 1 ? 'A' : 'B');
const parseDetails = (d = '') => {
  const parts = d.split(', ');
  const lvl = parts.find((p) => /^L\d+$/.test(p));
  return { species: parts[0], level: lvl ? Number(lvl.slice(1)) : 100, shiny: parts.includes('shiny') };
};
const parseHP = (s = '') => {
  if (s.includes('fnt') && !s.includes('/')) return { hp: 0, maxhp: 100, status: 'fnt' };
  const [hpPart, status = ''] = s.split(' ');
  const [hp, maxhp] = hpPart.split('/').map(Number);
  return { hp: hp || 0, maxhp: maxhp || 100, status: status === 'fnt' ? 'fnt' : status };
};
const ID = { move: (x) => x, ability: (x) => x, item: (x) => x };
let TR = ID;
const FROM_ES = {
  brn: 'la quemadura', psn: 'el veneno', tox: 'el veneno', Recoil: 'el retroceso', recoil: 'el retroceso',
  Sandstorm: 'la tormenta de arena', Hail: 'el granizo', confusion: 'la confusión', 'Leech Seed': 'Drenadoras',
};
const effectName = (e = '') => {
  const m = e.match(/^(move|ability|item|condition): (.*)$/);
  if (m) return m[1] === 'condition' ? (FROM_ES[m[2]] || m[2]) : TR[m[1]](m[2]);
  return FROM_ES[e] || TR.move(e);
};

export function parseBattle(lines, me, tr) {
  TR = tr || ID;
  const mkSide = () => ({ name: '', active: null, team: {}, size: 6, conditions: [] });
  const sides = { p1: mkSide(), p2: mkSide(), p3: mkSide(), p4: mkSide() };
  const pos = {}; // Pokémon en cada posición del campo: p1a, p1b, p3b…
  const log = [];
  let weather = '';
  let turn = 0;
  let winner = '';
  const fields = [];

  const myTeam = team(me || 'p1');
  const who = (ident) => {
    const { side, nick } = parseIdent(ident);
    if (!side) return nick;
    if (side === me || (!me && side === 'p1')) return nick;
    return team(side) === myTeam ? `${nick} aliado` : `${nick} rival`;
  };
  const mon = (ident) => {
    const { side, nick } = parseIdent(ident);
    return side ? sides[side].team[nick] : null;
  };
  const say = (text, cls = '') => log.push({ text, cls });

  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const a = line.split('|');
    const cmd = a[1];
    const kw = a.slice(2).filter((x) => x.startsWith('['));
    const from = kw.find((x) => x.startsWith('[from]'))?.slice(7).trim();

    switch (cmd) {
      case 'player': if (a[3]) sides[a[2]].name = a[3]; break;
      case 'teamsize': sides[a[2]].size = Number(a[3]); break;
      case 'turn': turn = Number(a[2]); say(`Turno ${turn}`, 'turn'); break;
      case 'switch': case 'drag': case 'replace': {
        const { side, slot, nick } = parseIdent(a[2]);
        const det = parseDetails(a[3]);
        const hp = parseHP(a[4]);
        const prev = sides[side].team[nick] || {};
        const p = { ...prev, nick, ...det, hp: hp.hp, maxhp: hp.maxhp, status: hp.status === 'fnt' ? '' : hp.status, fainted: hp.status === 'fnt', boosts: {}, tera: prev.tera || '' };
        sides[side].team[nick] = p;
        pos[side + slot] = p;
        if (slot === 'a' || !sides[side].active) sides[side].active = p;
        if (cmd === 'switch') {
          if (side === me || (!me && side === 'p1')) say(`¡Adelante, ${nick}!`, 'switch');
          else say(`${sides[side].name} saca a ${nick}.`, 'switch');
        } else if (cmd === 'drag') say(`¡${nick} ha sido arrastrado al combate!`);
        break;
      }
      case 'detailschange': case '-formechange': {
        const p = mon(a[2]);
        if (p) Object.assign(p, { species: parseDetails(a[3]).species });
        break;
      }
      case 'move': {
        const miss = kw.includes('[miss]');
        say(`¡${who(a[2])} usa ${TR.move(a[3])}!`, 'move');
        if (miss) say(`¡El ataque falló!`);
        break;
      }
      case '-damage': case '-heal': case '-sethp': {
        const p = mon(a[2]);
        const hp = parseHP(a[3]);
        if (p) {
          const before = p.maxhp ? p.hp / p.maxhp : 1;
          p.hp = hp.hp; p.maxhp = hp.maxhp;
          if (hp.status === 'fnt') p.fainted = true; else if (hp.status) p.status = hp.status;
          const diff = Math.round(Math.abs(before - (p.maxhp ? p.hp / p.maxhp : 0)) * 100);
          if (cmd === '-damage') {
            const src = from ? ` por ${effectName(from)}` : '';
            if (diff) say(`${who(a[2])} pierde un ${diff}% de su salud${src}.`, 'dmg');
          } else if (cmd === '-heal') {
            const src = from ? ` gracias a ${effectName(from)}` : '';
            say(`${who(a[2])} recupera salud${src}.`, 'heal');
          }
        }
        break;
      }
      case 'faint': {
        const p = mon(a[2]);
        if (p) { p.fainted = true; p.hp = 0; }
        say(`¡${who(a[2])} se ha debilitado!`, 'faint');
        break;
      }
      case '-status': {
        const p = mon(a[2]);
        if (p) p.status = a[3];
        say(`¡${who(a[2])} ${STATUS_TEXT[a[3]] || 'tiene un problema de estado'}!`, 'status');
        break;
      }
      case '-curestatus': {
        const p = mon(a[2]);
        if (p) p.status = '';
        say(`${who(a[2])} se ha recuperado de su problema de estado.`);
        break;
      }
      case '-cureteam': Object.values(sides[parseIdent(a[2]).side]?.team || {}).forEach((p) => { p.status = ''; }); break;
      case '-boost': case '-unboost': {
        const p = mon(a[2]);
        const n = Number(a[4]) || 0;
        if (p) p.boosts[a[3]] = Math.max(-6, Math.min(6, (p.boosts[a[3]] || 0) + (cmd === '-boost' ? n : -n)));
        const how = n >= 3 ? 'muchísimo' : n === 2 ? 'mucho' : '';
        if (n === 0) say(`¡${STAT_ES[a[3]] || a[3]} de ${who(a[2])} no puede ${cmd === '-boost' ? 'subir' : 'bajar'} más!`);
        else say(`¡${STAT_ES[a[3]] || a[3]} de ${who(a[2])} ${cmd === '-boost' ? 'sube' : 'baja'}${how ? ` ${how}` : ''}!`, cmd === '-boost' ? 'up' : 'down');
        break;
      }
      case '-setboost': { const p = mon(a[2]); if (p) p.boosts[a[3]] = Number(a[4]); break; }
      case '-clearboost': case '-clearallboost': case '-clearnegativeboost': {
        if (cmd === '-clearallboost') Object.values(pos).forEach((p) => { if (p) p.boosts = {}; });
        else { const p = mon(a[2]); if (p) p.boosts = cmd === '-clearboost' ? {} : Object.fromEntries(Object.entries(p.boosts).filter(([, v]) => v > 0)); }
        break;
      }
      case '-supereffective': say('¡Es súper eficaz!', 'eff'); break;
      case '-resisted': say('No es muy eficaz…', 'res'); break;
      case '-immune': say(`No afecta a ${who(a[2])}…`); break;
      case '-crit': say('¡Un golpe crítico!', 'crit'); break;
      case '-miss': say(`¡${a[3] ? who(a[3]) : 'El objetivo'} ha esquivado el ataque!`); break;
      case '-fail': say('¡Pero ha fallado!'); break;
      case '-notarget': say('¡Pero no hay objetivo!'); break;
      case 'cant': say(`¡${who(a[2])} ${CANT_ES[a[3]] || `no puede moverse (${effectName(a[3])})`}!`); break;
      case '-weather': {
        if (a[2] === 'none') { if (weather) say('El tiempo vuelve a la normalidad.'); weather = ''; }
        else if (!kw.includes('[upkeep]')) { weather = a[2]; say(WEATHER_ES[a[2]] || `Tiempo: ${a[2]}`, 'field'); }
        break;
      }
      case '-fieldstart': fields.push(effectName(a[2])); say(`¡${effectName(a[2])} cubre el campo!`, 'field'); break;
      case '-fieldend': { const i = fields.indexOf(effectName(a[2])); if (i >= 0) fields.splice(i, 1); say(`${effectName(a[2])} ha terminado.`); break; }
      case '-sidestart': {
        const side = a[2].slice(0, 2);
        sides[side]?.conditions.push(effectName(a[3]));
        say(`${effectName(a[3])} en el lado de ${sides[side]?.name || side}.`, 'field');
        break;
      }
      case '-sideend': {
        const side = a[2].slice(0, 2);
        const c = sides[side]?.conditions;
        if (c) { const i = c.indexOf(effectName(a[3])); if (i >= 0) c.splice(i, 1); }
        say(`${effectName(a[3])} desaparece del lado de ${sides[side]?.name || side}.`);
        break;
      }
      case '-terastallize': {
        const p = mon(a[2]);
        if (p) p.tera = a[3];
        say(`¡${who(a[2])} se ha teracristalizado en tipo ${TYPES_ES[a[3]] || a[3]}!`, 'tera');
        break;
      }
      case '-ability': say(`[${who(a[2])}: ${TR.ability(a[3])}]`, 'small'); break;
      case '-item': say(`${who(a[2])} tiene ${TR.item(a[3])}.`, 'small'); break;
      case '-enditem': say(`${who(a[2])} ${kw.includes('[eat]') ? 'se come' : 'pierde'} su ${TR.item(a[3])}.`, 'small'); break;
      case '-start': {
        const eff = effectName(a[3]);
        if (eff === 'confusion') say(`¡${who(a[2])} está confuso!`);
        else if (eff === 'Substitute') say(`¡${who(a[2])} ha creado un sustituto!`);
        else if (!kw.includes('[silent]')) say(`${who(a[2])}: ${eff}.`, 'small');
        break;
      }
      case '-end': if (!kw.includes('[silent]')) say(`${who(a[2])}: fin de ${effectName(a[3])}.`, 'small'); break;
      case '-activate': if (a[3]) say(`${a[2] ? `${who(a[2])}: ` : ''}${effectName(a[3])}.`, 'small'); break;
      case 'swap': {
        // Cambio de lugar (Cambio Banda): intercambia las dos posiciones de ese bando
        const { side, slot } = parseIdent(a[2]);
        const other = slot === 'a' ? 'b' : 'a';
        if (side) { const t = pos[side + slot]; pos[side + slot] = pos[side + other]; pos[side + other] = t; }
        break;
      }
      case '-hitcount': say(`¡Ha golpeado ${a[3]} veces!`); break;
      case '-ohko': say('¡Es un golpe fulminante!'); break;
      case '-message': say(a[2]); break;
      case '-hint': break;
      case 'win': winner = a[2]; say(`🏆 ¡${a[2]} ha ganado el combate!`, 'win'); break;
      case 'tie': winner = '-'; say('¡Empate!', 'win'); break;
      default: break;
    }
  }
  return { sides, pos, log, weather, turn, winner, fields };
}
