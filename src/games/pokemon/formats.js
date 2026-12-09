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
export const formatLabel = (id) => FORMATS.find((f) => f.id === id)?.label || id;
export const formatGen = (id) => Number((id.match(/^gen(\d)/) || [])[1] || 9);

export const TYPE_COLORS = {
  Normal: '#9fa19f', Fire: '#e62829', Water: '#2980ef', Grass: '#3fa129', Electric: '#fac000', Ice: '#3dcef3',
  Fighting: '#ff8000', Poison: '#9141cb', Ground: '#915121', Flying: '#81b9ef', Psychic: '#ef4179', Bug: '#91a119',
  Rock: '#afa981', Ghost: '#704170', Dragon: '#5060e1', Dark: '#624d4e', Steel: '#60a1b8', Fairy: '#ef70ef', Stellar: '#40b5a5',
};

// Semilla aleatoria de 4 números (formato del simulador)
export const randomSeed = () => [...crypto.getRandomValues(new Uint16Array(4))];
