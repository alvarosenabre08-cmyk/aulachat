/* Motor de combate: el simulador oficial de Pokémon Showdown (@pkmn/sim, licencia MIT).
   Cada navegador reproduce el combate por su cuenta a partir de la misma semilla y las
   mismas elecciones, así que todos ven exactamente lo mismo sin necesitar servidor.
   Este archivo se carga solo al abrir un combate (pesa bastante). */
import { Battle, Dex, Teams, extractChannelMessages } from '@pkmn/sim';
import { TeamGenerators } from '@pkmn/randoms';

Teams.setGeneratorFactory(TeamGenerators);

export { Dex };

const CHANNEL = { spectator: 0, p1: 1, p2: 2 };

export class Engine {
  constructor({ format, seed, t1, t2, p1name, p2name }) {
    this.format = format;
    this.lines = { 0: [], 1: [], 2: [] };
    this.req = {};
    this.applied = 0; // pasos aplicados
    const team1 = Teams.pack(TeamGenerators.getTeamGenerator(format, t1).getTeam());
    const team2 = Teams.pack(TeamGenerators.getTeamGenerator(format, t2).getTeam());
    this.b = new Battle({
      formatid: format,
      seed,
      send: (type, data) => {
        if (type === 'update') {
          const text = Array.isArray(data) ? data.join('\n') : data;
          const ch = extractChannelMessages(text, [0, 1, 2]);
          for (const c of [0, 1, 2]) this.lines[c].push(...ch[c].filter((l) => !l.startsWith('|t:|')));
        } else if (type === 'sideupdate') {
          const [side, ...rest] = data.split('\n');
          const line = rest.join('\n');
          if (line.startsWith('|request|')) this.req[side] = JSON.parse(line.slice(9));
        }
      },
    });
    this.b.setPlayer('p1', { name: p1name, team: team1 });
    this.b.setPlayer('p2', { name: p2name, team: team2 });
    this.b.sendUpdates();
  }

  get ended() { return this.b.ended; }
  get winner() { return this.b.winner; } // nombre del ganador
  get turn() { return this.b.turn; }

  // Bandos que tienen que elegir ahora
  needs() {
    if (this.b.ended) return [];
    return ['p1', 'p2'].filter((s) => {
      const r = this.req[s];
      return r && !r.wait && !this.b.sides[s === 'p1' ? 0 : 1].isChoiceDone();
    });
  }

  choose(side, choice) {
    if (!this.b.choose(side, choice)) this.b.choose(side, 'default'); // elección no válida: la de por defecto
    this.b.sendUpdates();
    this.applied++;
  }

  forfeit(side) {
    if (this.b.ended) return;
    this.b.add('-message', `${this.b[side].name} se ha rendido.`);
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
