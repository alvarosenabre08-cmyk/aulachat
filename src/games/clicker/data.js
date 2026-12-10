// Datos del clicker (tema: estudiante)
export const BUILDINGS = [
  { id: 'apuntes', name: 'Apuntes', icon: '✏️', cost: 15, rate: 0.1, desc: 'Unos apuntes que se repasan solos.' },
  { id: 'empollon', name: 'Compañero empollón', icon: '🤓', cost: 100, rate: 1, desc: 'Te pasa los deberes hechos.' },
  { id: 'cafe', name: 'Máquina de café', icon: '☕', cost: 1100, rate: 8, desc: 'Nadie duerme. Todos estudian.' },
  { id: 'whatsapp', name: 'Grupo de WhatsApp', icon: '💬', cost: 12000, rate: 47, desc: 'Las respuestas del examen circulan solas.' },
  { id: 'biblio', name: 'Biblioteca', icon: '🏛️', cost: 130000, rate: 260, desc: 'Silencio absoluto, productividad absoluta.' },
  { id: 'academia', name: 'Academia', icon: '🏫', cost: 1.4e6, rate: 1400, desc: 'Clases de refuerzo 24/7.' },
  { id: 'profe', name: 'Profesor particular', icon: '👨‍🏫', cost: 2e7, rate: 7800, desc: 'Te explica Java hasta que lo entiendes.' },
  { id: 'ia', name: 'IA de deberes', icon: '🤖', cost: 3.3e8, rate: 44000, desc: 'Hace los ejercicios antes de que los manden.' },
  { id: 'uni', name: 'Universidad', icon: '🎓', cost: 5.1e9, rate: 260000, desc: 'Fábrica de títulos a escala industrial.' },
  { id: 'ministerio', name: 'Ministerio de Educación', icon: '🏢', cost: 7.5e10, rate: 1.6e6, desc: 'Cambias el temario a tu favor.' },
];

export const PRICE_GROWTH = 1.15;
export const buildingCost = (b, owned) => Math.ceil(b.cost * Math.pow(PRICE_GROWTH, owned));

// Mejoras del click
export const CLICK_UPGRADES = [
  { id: 'c1', name: 'Bolígrafo de 4 colores', icon: '🖊️', cost: 100, mult: 2, desc: 'Clicks ×2' },
  { id: 'c2', name: 'Subrayador fosforito', icon: '🖍️', cost: 600, mult: 2, desc: 'Clicks ×2' },
  { id: 'c3', name: 'Chuleta', icon: '📝', cost: 8000, mult: 2, desc: 'Clicks ×2' },
  { id: 'cp1', name: 'Click inteligente', icon: '🧠', cost: 50000, pct: 0.01, desc: 'Cada click gana además un 1% de tus puntos por segundo' },
  { id: 'c4', name: 'Café doble', icon: '☕', cost: 120000, mult: 2, desc: 'Clicks ×2' },
  { id: 'c5', name: 'Memoria fotográfica', icon: '📸', cost: 1e7, mult: 2, desc: 'Clicks ×2' },
  { id: 'cp2', name: 'Click genial', icon: '💡', cost: 5e7, pct: 0.02, desc: 'Cada click gana además un 2% de tus puntos por segundo' },
  { id: 'c6', name: 'Modo examen', icon: '⏱️', cost: 1e9, mult: 2, desc: 'Clicks ×2' },
  { id: 'cp3', name: 'Matrícula de honor', icon: '🏅', cost: 5e10, pct: 0.04, desc: 'Cada click gana además un 4% de tus puntos por segundo' },
];

// Mejoras de cada edificio: se desbloquean al tener 1, 5, 25 y 50; cada una ×2
export const TIERS = [
  { need: 1, costMult: 10, label: 'I' },
  { need: 5, costMult: 50, label: 'II' },
  { need: 25, costMult: 500, label: 'III' },
  { need: 50, costMult: 5000, label: 'IV' },
];
export const BUILDING_UPGRADES = BUILDINGS.flatMap((b) => TIERS.map((t, i) => ({
  id: `${b.id}${i}`, building: b.id, need: t.need, cost: b.cost * t.costMult,
  name: `${b.name} ${t.label}`, icon: b.icon, desc: `${b.name}: producción ×2`,
})));

// Eventos de la sala
export const EVENTS = {
  click8: { name: '⚡ Fiebre del click', desc: 'Clicks ×8', ms: 2 * 60 * 1000, color: '#ffd43b' },
  prod2: { name: '🏭 Hora punta', desc: 'Producción ×2', ms: 3 * 60 * 1000, color: '#46a758' },
  lluvia: { name: '🌧️ Lluvia de aprobados', desc: 'Pilla los 📝 que caen: cada uno da 1 minuto de producción', ms: 60 * 1000, color: '#0090ff' },
};

// Bonus dorado (sale solo cada pocos minutos, como la galleta dorada)
export const GOLDEN = [
  { id: 'frenesi', text: '¡Frenesí de estudio! Producción ×7 durante 30 s', w: 2 },
  { id: 'regalo', text: '¡Aprobado sorpresa! +15 minutos de producción (máx. 15% de tus puntos)', w: 2 },
  { id: 'clickfest', text: '¡Inspiración! Clicks ×20 durante 10 s', w: 1 },
];

// Números grandes en español
const SUF = [[1e18, 'Tn'], [1e15, 'mil B'], [1e12, 'B'], [1e9, 'mil M'], [1e6, 'M'], [1e3, 'mil']];
export function fmt(n) {
  if (!Number.isFinite(n)) return '∞';
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : Math.floor(n).toLocaleString('es-ES');
  for (const [v, s] of SUF) if (n >= v) return `${(n / v).toLocaleString('es-ES', { maximumFractionDigits: n / v < 100 ? 2 : 1 })} ${s}`;
  return String(Math.floor(n));
}
