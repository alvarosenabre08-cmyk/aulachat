/* Motor de combate: el simulador oficial de Pokémon Showdown (@pkmn/sim, licencia MIT).
   Cada navegador reproduce el combate por su cuenta a partir de la misma semilla y las
   mismas elecciones, así que todos ven exactamente lo mismo sin necesitar servidor.
   Este archivo se carga solo al abrir un combate (pesa bastante). */
import { Battle, Dex, Teams, extractChannelMessages } from '@pkmn/sim';
import { TeamGenerators } from '@pkmn/randoms';

Teams.setGeneratorFactory(TeamGenerators);

export { Dex };

const CHANNEL = { spectator: 0, p1: 1, p2: 2, p3: 3, p4: 4 };

/* Ataques "lógicos": los mejores ataques de su propio tipo, uno de cobertura
   y, si puede aprenderlo, un movimiento de apoyo conocido. Sin azar: todos los
   navegadores calculan exactamente los mismos ataques. */
const GOOD_STATUS = ['swordsdance', 'dragondance', 'calmmind', 'nastyplot', 'bulkup', 'quiverdance', 'shellsmash',
  'amnesia', 'agility', 'recover', 'softboiled', 'roost', 'slackoff', 'synthesis', 'moonlight', 'morningsun',
  'spore', 'sleeppowder', 'hypnosis', 'sing', 'thunderwave', 'willowisp', 'toxic', 'leechseed', 'stealthrock', 'rest'];
const BAD_MOVES = new Set(['selfdestruct', 'explosion', 'mistyexplosion', 'memento', 'finalgambit', 'dreameater',
  'focuspunch', 'lastresort', 'belch', 'synchronoise', 'futuresight', 'doomdesire', 'struggle', 'naturalgift',
  'fling', 'snore', 'skullbash', 'razorwind', 'skyattack', 'bide', 'rage', 'steelbeam', 'mindblown', 'chloroblast']);

function logicalMoves(fmt, set) {
  const gen = Number((fmt.match(/^gen(\d)/) || [])[1] || 9);
  const dex = Dex.mod(`gen${gen}`);
  const sp = dex.species.get(set.species);
  let pool;
  try { pool = [...dex.species.getMovePool(sp.id)]; } catch { return set.moves; }
  if (!pool.length) return set.moves;
  const types = sp.types;
  const attacks = [];
  for (const id of pool) {
    const m = dex.moves.get(id);
    if (!m.exists || m.category === 'Status' || !m.basePower || BAD_MOVES.has(m.id)) continue;
    if (m.ohko || m.damage || m.id.startsWith('hiddenpower') || m.isZ || m.isMax) continue;
    const acc = m.accuracy === true ? 100 : m.accuracy;
    let power = m.basePower * acc / 100;
    if (m.multihit) power *= Array.isArray(m.multihit) ? 3 : m.multihit;
    if (m.flags?.charge) power *= 0.5; // tarda un turno en cargar
    if (m.self?.volatileStatus === 'mustrecharge') power *= 0.75; // tiene que recargar
    if (m.recoil || m.hasCrashDamage) power *= 0.9;
    attacks.push({ id: m.id, type: m.type, power });
  }
  attacks.sort((a, b) => b.power - a.power || (a.id < b.id ? -1 : 1));
  const picked = [];
  const used = new Set();
  const take = (mv) => { if (mv && !picked.includes(mv.id)) { picked.push(mv.id); used.add(mv.type); } };
  // 1) el mejor ataque de cada uno de sus tipos
  for (const t of types) take(attacks.find((a) => a.type === t));
  // 2) uno de cobertura (de otro tipo)
  take(attacks.find((a) => !used.has(a.type)));
  // 3) un movimiento de apoyo que tenga sentido, si lo aprende
  const support = GOOD_STATUS.find((id) => pool.includes(id) && dex.moves.get(id).exists);
  if (support && picked.length < 4) picked.push(support);
  // 4) rellenar con más ataques de su tipo y luego de cobertura
  for (const a of attacks) {
    if (picked.length >= 4) break;
    if (types.includes(a.type) && !picked.includes(a.id)) picked.push(a.id);
  }
  for (const a of attacks) {
    if (picked.length >= 4) break;
    if (!used.has(a.type)) take(a);
  }
  for (const a of attacks) { if (picked.length >= 4) break; take(a); }
  return picked.length ? picked.slice(0, 4) : set.moves;
}

export class Engine {
  // teams: semillas de equipo por jugador; names: nombres por jugador (p1, p2[, p3, p4])
  constructor({ format, seed, teams, names, t1, t2, p1name, p2name }) {
    this.format = format;
    this.lines = { 0: [], 1: [], 2: [], 3: [], 4: [] };
    this.req = {};
    this.applied = 0; // pasos aplicados
    // "gen1randombattle@logic" = Pokémon aleatorios pero con ataques lógicos
    const [fmt, mode] = String(format).split('@');
    // Gen 4-7 en dobles o 2 contra 2 ("gen7randomdoubles", "gen7randommulti"): Showdown no
    // los trae, así que usamos los equipos del Random Battle de esa generación y cambiamos
    // el tipo de combate (en 2 contra 2, 3 Pokémon por jugador).
    const custom = fmt.match(/^gen(\d)random(doubles|multi)$/);
    const teamFmt = custom ? `gen${custom[1]}randombattle` : fmt;
    let battleFormat;
    if (custom) {
      const base = Dex.formats.get(teamFmt);
      battleFormat = Object.assign(Object.create(Object.getPrototypeOf(base)), base, {
        gameType: custom[2], playerCount: custom[2] === 'multi' ? 4 : 2,
      });
    }
    const makeTeam = (t) => {
      let team = TeamGenerators.getTeamGenerator(teamFmt, t).getTeam();
      if (custom && custom[2] === 'multi') team = team.slice(0, 3);
      if (mode === 'logic') team.forEach((set) => { set.moves = logicalMoves(fmt, set); });
      return Teams.pack(team);
    };
    const seeds = teams || [t1, t2];
    const players = names || [p1name, p2name];
    this.b = new Battle({
      ...(battleFormat ? { format: battleFormat } : { formatid: fmt }),
      seed,
      send: (type, data) => {
        if (type === 'update') {
          const text = Array.isArray(data) ? data.join('\n') : data;
          const ch = extractChannelMessages(text, [0, 1, 2, 3, 4]);
          for (const c of [0, 1, 2, 3, 4]) this.lines[c].push(...ch[c].filter((l) => !l.startsWith('|t:|')));
        } else if (type === 'sideupdate') {
          const [side, ...rest] = data.split('\n');
          const line = rest.join('\n');
          if (line.startsWith('|request|')) this.req[side] = JSON.parse(line.slice(9));
        }
      },
    });
    this.sideIds = seeds.map((_, i) => `p${i + 1}`);
    this.sideIds.forEach((id, i) => this.b.setPlayer(id, { name: players[i], team: makeTeam(seeds[i]) }));
    this.b.sendUpdates();
  }

  get ended() { return this.b.ended; }
  get winner() { return this.b.winner; } // nombre del ganador
  get turn() { return this.b.turn; }

  // Bandos que tienen que elegir ahora
  needs() {
    if (this.b.ended) return [];
    return this.sideIds.filter((s) => {
      const r = this.req[s];
      return r && !r.wait && !this.b.getSide(s).isChoiceDone();
    });
  }

  // Bando ganador (p1, p2…) a partir del nombre que da el simulador
  winnerSide() {
    if (!this.b.ended || !this.b.winner) return '';
    return this.sideIds.find((s) => this.b.getSide(s).name === this.b.winner) || '';
  }

  choose(side, choice) {
    if (!this.b.choose(side, choice)) this.b.choose(side, 'default'); // elección no válida: la de por defecto
    this.b.sendUpdates();
    this.applied++;
  }

  forfeit(side) {
    if (this.b.ended) return;
    this.b.add('-message', `${this.b.getSide(side).name} se ha rendido.`);
    this.b.lose(side);
    this.b.sendUpdates();
  }

  linesFor(view) { return this.lines[CHANNEL[view]]; }
}

import { ABILITIES_ES, FORM_IDS, ITEMS_ES, MOVES_ES } from './es';

const toID = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const SPR = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon';

// Número de PokeAPI de una especie (las formas tienen su propio número)
function pokeId(species) {
  const sp = Dex.species.get(species);
  return FORM_IDS[toID(sp.name)] || FORM_IDS[toID(`${sp.baseSpecies}-${sp.forme}`)] || sp.num || 0;
}

// Sprites animados (los de Showdown, alojados en PokeAPI) con imagen fija de reserva
export function sprite(species, side) {
  const n = pokeId(species);
  const base = Dex.species.get(species).num;
  const back = side === 'back';
  return {
    url: `${SPR}/other/showdown/${back ? 'back/' : ''}${n}.gif`,
    fallbacks: [
      `${SPR}/other/showdown/${back ? 'back/' : ''}${base}.gif`,
      `${SPR}/${back ? 'back/' : ''}${n}.png`,
      `${SPR}/${back ? 'back/' : ''}${base}.png`,
    ],
  };
}

export function icon(species) {
  return `${SPR}/${pokeId(species)}.png`;
}

export const moveName = (m) => MOVES_ES[toID(m)] || Dex.moves.get(m).name || m;
export const abilityName = (a) => ABILITIES_ES[toID(a)] || Dex.abilities.get(a).name || a;
export const itemName = (i) => ITEMS_ES[toID(i)] || Dex.items.get(i).name || i;
export const translate = { move: moveName, ability: abilityName, item: itemName };

export function moveInfo(id) {
  const m = Dex.moves.get(id);
  return { name: moveName(id), type: m.type, category: m.category, power: m.basePower, accuracy: m.accuracy === true ? '—' : m.accuracy, desc: m.shortDesc };
}

export function speciesTypes(name) {
  return Dex.species.get(name).types || [];
}
