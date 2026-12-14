export const FORMATS = [
  { id: 'gen9randombattle', label: 'Random Battle · Gen 9 (Escarlata/Púrpura)' },
  { id: 'gen8randombattle', label: 'Random Battle · Gen 8 (Espada/Escudo)' },
  { id: 'gen7randombattle', label: 'Random Battle · Gen 7 (Sol/Luna)' },
  { id: 'gen6randombattle', label: 'Random Battle · Gen 6 (X/Y)' },
  { id: 'gen5randombattle', label: 'Random Battle · Gen 5 (Negro/Blanco)' },
  { id: 'gen4randombattle', label: 'Random Battle · Gen 4 (Diamante/Perla)' },
  { id: 'gen3randombattle', label: 'Random Battle · Gen 3 (Rubí/Zafiro)' },
  { id: 'gen2randombattle', label: 'Random Battle · Gen 2 (Oro/Plata)' },
  { id: 'gen1randombattle', label: 'Random Battle · Gen 1 (Rojo/Azul)' },
];
// Combates dobles (1 contra 1, dos Pokémon a la vez) y 2 contra 2 (4 jugadores)
// (los de Gen 4-7 no vienen en Showdown: el motor los monta con los equipos de esa generación)
export const DOUBLES_FORMATS = [
  { id: 'gen9randomdoublesbattle', label: 'Combate doble · Gen 9 (Escarlata/Púrpura)' },
  { id: 'gen7randomdoubles', label: 'Combate doble · Gen 7 (Sol/Luna)' },
  { id: 'gen6randomdoubles', label: 'Combate doble · Gen 6 (X/Y)' },
  { id: 'gen5randomdoubles', label: 'Combate doble · Gen 5 (Negro/Blanco)' },
  { id: 'gen4randomdoubles', label: 'Combate doble · Gen 4 (Diamante/Perla)' },
];
export const MULTI_FORMATS = [
  { id: 'gen9multirandombattle', label: '2 contra 2 · Gen 9 (Escarlata/Púrpura)' },
  { id: 'gen8multirandombattle', label: '2 contra 2 · Gen 8 (Espada/Escudo)' },
  { id: 'gen7randommulti', label: '2 contra 2 · Gen 7 (Sol/Luna)' },
  { id: 'gen6randommulti', label: '2 contra 2 · Gen 6 (X/Y)' },
  { id: 'gen5randommulti', label: '2 contra 2 · Gen 5 (Negro/Blanco)' },
  { id: 'gen4randommulti', label: '2 contra 2 · Gen 4 (Diamante/Perla)' },
];
export const BATTLE_MODES = [
  { id: 'single', label: 'Individual (1 contra 1)', formats: FORMATS },
  { id: 'doubles', label: 'Combate doble (1 contra 1, 2 Pokémon a la vez)', formats: DOUBLES_FORMATS },
  { id: 'multi', label: '2 contra 2 (4 jugadores, 1 Pokémon cada uno)', formats: MULTI_FORMATS },
];
const ALL_FORMATS = [...FORMATS, ...DOUBLES_FORMATS, ...MULTI_FORMATS];

// Modos de ataques: se guardan en el formato como "gen9randombattle@logic"
export const MOVE_MODES = [
  { id: '', label: 'Todo aleatorio (ataques de Showdown)' },
  { id: 'logic', label: 'Pokémon aleatorios, ataques lógicos (de su tipo)' },
];
export const formatLabel = (id) => {
  const [f, mode] = String(id || '').split('@');
  const base = ALL_FORMATS.find((x) => x.id === f)?.label || f;
  return mode === 'logic' ? `${base} · Ataques lógicos` : base;
};
export const formatGen = (id) => Number((String(id).match(/^gen(\d)/) || [])[1] || 9);
export const formatMode = (id) => (/multi/.test(String(id)) ? 'multi' : /doubles/.test(String(id)) ? 'doubles' : 'single');
// Jugadores del combate: p1 y p3 van juntos contra p2 y p4
export const formatSides = (id) => (formatMode(id) === 'multi' ? ['p1', 'p2', 'p3', 'p4'] : ['p1', 'p2']);
export const teamOf = (side) => (Number(String(side).slice(1)) % 2 === 1 ? 'A' : 'B');
// Posiciones en el campo de cada equipo (A abajo / B arriba desde el punto de vista de p1)
export const halfPositions = (id) => {
  const m = formatMode(id);
  if (m === 'multi') return { A: ['p1a', 'p3b'], B: ['p2a', 'p4b'] };
  if (m === 'doubles') return { A: ['p1a', 'p1b'], B: ['p2a', 'p2b'] };
  return { A: ['p1a'], B: ['p2a'] };
};

export const TYPE_COLORS = {
  Normal: '#9fa19f', Fire: '#e62829', Water: '#2980ef', Grass: '#3fa129', Electric: '#fac000', Ice: '#3dcef3',
  Fighting: '#ff8000', Poison: '#9141cb', Ground: '#915121', Flying: '#81b9ef', Psychic: '#ef4179', Bug: '#91a119',
  Rock: '#afa981', Ghost: '#704170', Dragon: '#5060e1', Dark: '#624d4e', Steel: '#60a1b8', Fairy: '#ef70ef', Stellar: '#40b5a5',
};

// Semilla aleatoria de 4 números (formato del simulador)
export const randomSeed = () => [...crypto.getRandomValues(new Uint16Array(4))];
