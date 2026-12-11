/* ============================================================
   Datos del Clicker (tema: estudiante)
   Aquí solo hay contenido: edificios, mejoras, logros, árboles,
   desafíos y eventos. La lógica está en engine.js.
   ============================================================ */

/* ---------- números grandes ----------
   Usamos números de JavaScript (dobles, como el Cookie Clicker original): llegan hasta 1,8×10³⁰⁸,
   muy por encima de lo que se puede alcanzar aquí. Para mostrarlos usamos la escala larga española. */
const WORDS = [
  [1e60, 'decillones'], [1e54, 'nonillones'], [1e48, 'octillones'], [1e42, 'septillones'], [1e36, 'sextillones'], [1e30, 'quintillones'],
  [1e24, 'cuatrillones'], [1e18, 'trillones'], [1e12, 'billones'], [1e6, 'millones'],
];
let notation = 'words';
export const setNotation = (n) => { notation = n; };
export function fmt(n, dec = 2) {
  if (n == null || Number.isNaN(n)) return '0';
  if (!Number.isFinite(n)) return '∞';
  if (n < 0) return `-${fmt(-n, dec)}`;
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1).replace('.', ',') : Math.floor(n).toLocaleString('es-ES');
  if (n < 1e6) return Math.floor(n).toLocaleString('es-ES');
  if (notation === 'sci' || n >= 1e66) {
    const e = Math.floor(Math.log10(n));
    return `${(n / 10 ** e).toFixed(2).replace('.', ',')}e${e}`;
  }
  for (const [v, w] of WORDS) {
    if (n >= v) {
      const x = n / v;
      // entre 1.000 y 999.999 "millones" → "mil millones"
      if (x >= 1000) return `${(x / 1000).toLocaleString('es-ES', { maximumFractionDigits: dec })} mil ${w}`;
      const word = x < 2 && x >= 1 && Math.floor(x * 100) === 100 ? w.replace(/ones$/, 'ón') : w;
      return `${x.toLocaleString('es-ES', { maximumFractionDigits: x < 100 ? dec : 1 })} ${word}`;
    }
  }
  return String(Math.floor(n));
}
export function fmtTime(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400); const h = Math.floor((s % 86400) / 3600); const m = Math.floor((s % 3600) / 60); const sec = s % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  if (m) return `${m} min ${sec} s`;
  return `${sec} s`;
}

/* ---------- edificios (18) ----------
   etapa: renacimientos necesarios para poder comprarlo */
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
  { id: 'lab', name: 'Laboratorio de investigación', icon: '🧪', cost: 1e12, rate: 1e7, desc: 'Publica tres tesis doctorales por minuto.' },
  { id: 'satelite', name: 'Satélite educativo', icon: '🛰️', cost: 1.4e13, rate: 6.5e7, desc: 'Retransmite clases magistrales a todo el planeta.' },
  { id: 'tiempo', name: 'Máquina del tiempo', icon: '⏳', cost: 1.7e14, rate: 4.3e8, desc: 'Vuelve al día antes del examen. Una y otra vez.' },
  { id: 'portal', name: 'Portal del conocimiento', icon: '🌀', cost: 2.1e15, rate: 2.9e9, desc: 'Trae apuntes de universos donde ya aprobaste.' },
  { id: 'prisma', name: 'Prisma del saber', icon: '🔮', cost: 2.6e16, rate: 2.1e10, desc: 'Convierte la luz en conocimiento puro.' },
  { id: 'motor', name: 'Motor cósmico de ideas', icon: '🌌', cost: 3.1e17, rate: 1.5e11, desc: 'Funciona con galaxias de inspiración.', etapa: 1 },
  { id: 'extra', name: 'Biblioteca extradimensional', icon: '🪐', cost: 7.1e18, rate: 1.1e12, desc: 'Tiene todos los libros que se escribirán jamás.', etapa: 2 },
  { id: 'mente', name: 'Mente superior', icon: '🧠', cost: 1.2e20, rate: 8.3e12, desc: 'Una entidad que lo sabe todo. Incluso Java.', etapa: 3 },
];
export const BUILDING_BY_ID = Object.fromEntries(BUILDINGS.map((b, i) => [b.id, { ...b, idx: i }]));
export const PRICE_GROWTH = 1.15;

/* ---------- mejoras ----------
   kind: 'tier' | 'click' | 'clickpct' | 'global' | 'merit' | 'synergy' | 'special'
   Todas son de compra única. */

// Mejoras por edificio: se desbloquean al tener N edificios (ids `${id}${i}`, compatibles con la versión anterior)
export const TIERS = [
  { need: 1, costMult: 10 }, { need: 5, costMult: 50 }, { need: 25, costMult: 500 }, { need: 50, costMult: 5e4 },
  { need: 100, costMult: 5e6 }, { need: 150, costMult: 5e8 }, { need: 200, costMult: 5e10 }, { need: 250, costMult: 5e13 },
  { need: 300, costMult: 5e16 }, { need: 350, costMult: 5e19 }, { need: 400, costMult: 5e22 }, { need: 450, costMult: 5e25 },
  { need: 500, costMult: 5e28 },
];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII'];
// Apuntes, a partir de la mejora IV: +X por cada edificio que no sea Apuntes (al click y a cada Apunte)
export const APUNTES_FLAT = [0, 0, 0, 0.1, 0.5, 5, 50, 500, 5000, 5e4, 5e5, 5e6, 5e7];
const TIER_WORDS = ['Ordenados', 'Con colores', 'Resumidos', 'Esquematizados', 'Memorizados', 'Perfectos', 'Legendarios', 'Míticos', 'Divinos', 'Cósmicos', 'Eternos', 'Absolutos', 'Infinitos'];

const tierUps = BUILDINGS.flatMap((b) => TIERS.map((t, i) => {
  const apFlat = b.id === 'apuntes' && i >= 3;
  return {
    id: `${b.id}${i}`, kind: 'tier', building: b.id, tier: i, need: t.need, cost: b.cost * t.costMult,
    name: `${b.name} ${ROMAN[i]}`, icon: b.icon,
    desc: apFlat
      ? `Click y cada Apunte ganan +${APUNTES_FLAT[i]} por cada edificio que no sea Apuntes`
      : b.id === 'apuntes' ? 'Apuntes y clicks ×2' : `${b.name}: producción ×2`,
    flavor: `${TIER_WORDS[i]}.`,
  };
}));

const clickUps = [
  { id: 'c1', name: 'Bolígrafo de 4 colores', icon: '🖊️', cost: 100, mult: 2 },
  { id: 'c2', name: 'Subrayador fosforito', icon: '🖍️', cost: 600, mult: 2 },
  { id: 'c3', name: 'Chuleta', icon: '📝', cost: 8000, mult: 2 },
  { id: 'c4', name: 'Café doble', icon: '☕', cost: 120000, mult: 2 },
  { id: 'c5', name: 'Memoria fotográfica', icon: '📸', cost: 1e7, mult: 2 },
  { id: 'c6', name: 'Modo examen', icon: '⏱️', cost: 1e9, mult: 2 },
  { id: 'c7', name: 'Teclado mecánico', icon: '⌨️', cost: 1e12, mult: 2 },
  { id: 'c8', name: 'Ratón gaming', icon: '🖱️', cost: 1e15, mult: 2 },
  { id: 'c9', name: 'Dedos de pianista', icon: '🎹', cost: 1e18, mult: 2 },
  { id: 'c10', name: 'Click cuántico', icon: '⚛️', cost: 1e22, mult: 2 },
].map((u) => ({ ...u, kind: 'click', desc: 'Clicks ×2' }));

const clickPctUps = [
  ['cp1', 'Click inteligente', '🧠', 5e4, 1e3], ['cp2', 'Click genial', '💡', 5e6, 1e5], ['cp3', 'Click de matrícula', '🏅', 5e8, 1e7],
  ['cp4', 'Click de doctorado', '📜', 5e10, 1e9], ['cp5', 'Click de catedrático', '👨‍🎓', 5e13, 1e11], ['cp6', 'Click de Nobel', '🏆', 5e16, 1e13],
  ['cp7', 'Click universal', '🌍', 5e19, 1e15], ['cp8', 'Click omnisciente', '👁️', 5e22, 1e17],
].map(([id, name, icon, cost, clicksEarned]) => ({
  id, name, icon, cost, kind: 'clickpct', pct: 0.01, needClickEarned: clicksEarned,
  desc: 'Cada click gana además un 1% de tus puntos por segundo',
}));

const GLOBAL_NAMES = [
  ['Siesta estratégica', '😴'], ['Agenda de colores', '📒'], ['Pomodoro', '🍅'], ['Música lo-fi', '🎧'], ['Post-its', '🗒️'],
  ['Escritorio ordenado', '🪑'], ['Bebida energética', '🥤'], ['Flashcards', '🃏'], ['Mapa mental', '🗺️'], ['Técnica Feynman', '🧑‍🔬'],
  ['Repaso espaciado', '📆'], ['Grupo de estudio', '👥'], ['Biblioteca nocturna', '🌙'], ['Concentración total', '🎯'], ['Estado de flujo', '🌊'],
  ['Mente de acero', '🛡️'], ['Sabiduría ancestral', '📿'], ['Iluminación', '💫'], ['Clarividencia', '🔭'], ['Omnisciencia', '♾️'],
];
const globalUps = GLOBAL_NAMES.map(([name, icon], i) => {
  const pct = i < 5 ? 0.05 : i < 10 ? 0.1 : i < 15 ? 0.15 : 0.2;
  return { id: `g${i + 1}`, kind: 'global', name, icon, cost: 1e5 * 100 ** i, pct, desc: `Toda la producción +${Math.round(pct * 100)}%` };
});

// Diplomas: más producción según tu "mérito" (logros conseguidos)
const DIPLOMAS = [
  ['Diploma de primaria', 10, 9e5, 0.1], ['Graduado en ESO', 20, 9e7, 0.125], ['Título de bachillerato', 35, 9e9, 0.15],
  ['Técnico de FP', 50, 9e11, 0.15], ['Técnico superior', 70, 9e13, 0.175], ['Grado universitario', 90, 9e16, 0.175],
  ['Máster', 110, 9e19, 0.2], ['Doctorado', 130, 9e22, 0.2], ['Cum laude', 150, 9e25, 0.2], ['Catedrático', 170, 9e28, 0.2],
  ['Premio Nobel', 190, 9e31, 0.2], ['Sabio universal', 210, 9e34, 0.2],
];
const meritUps = DIPLOMAS.map(([name, needAch, cost, factor], i) => ({
  id: `d${i + 1}`, kind: 'merit', name, icon: '📜', cost, factor, needAch,
  desc: `Producción ×(1 + mérito × ${factor}). Mérito = 4% por logro`,
}));

// Sinergias: dos edificios se potencian (se desbloquean en el árbol de ascensión)
const synergyUps = BUILDINGS.slice(1, 18).map((hi, i) => {
  const lo = BUILDINGS[i];
  const second = i >= 8;
  return {
    id: `syn${i + 1}`, kind: 'synergy', name: `${lo.name} + ${hi.name}`, icon: '🔗', lo: lo.id, hi: hi.id,
    need: second ? 75 : 15, needNode: second ? 'bld2' : 'bld1', cost: hi.cost * 1000,
    desc: `${lo.name} +5% por cada ${hi.name}; ${hi.name} +0,1% por cada ${lo.name}`,
  };
});

const specialUps = [
  { id: 's1', name: 'Trébol de cuatro hojas', icon: '🍀', cost: 7.7e6, golden: 1.1, desc: 'La estrella dorada sale un 10% más a menudo' },
  { id: 's2', name: 'Pata de conejo', icon: '🐰', cost: 7.7e9, golden: 1.1, desc: 'La estrella dorada sale un 10% más a menudo' },
  { id: 's3', name: 'Herradura de la suerte', icon: '🧲', cost: 7.7e12, golden: 1.1, desc: 'La estrella dorada sale un 10% más a menudo' },
  { id: 's4', name: 'Termo de café', icon: '🧉', cost: 7.7e8, goldenDur: 1.2, desc: 'Los efectos de la estrella dorada duran un 20% más' },
  { id: 's5', name: 'Café de larga duración', icon: '♨️', cost: 7.7e11, goldenDur: 1.2, desc: 'Los efectos de la estrella dorada duran un 20% más' },
  { id: 's6', name: 'Ojo avizor', icon: '👀', cost: 5e7, dropMult: 2, desc: 'Los 📝 de la Lluvia de aprobados valen el doble' },
  { id: 's7', name: 'Red de seguridad', icon: '🥅', cost: 5e10, dropMult: 2, desc: 'Los 📝 de la Lluvia de aprobados valen el doble otra vez' },
].map((u) => ({ ...u, kind: 'special' }));

export const UPGRADES = [...clickUps, ...clickPctUps, ...globalUps, ...meritUps, ...tierUps, ...synergyUps, ...specialUps];
export const UPGRADE_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
export const UPGRADE_KINDS = {
  click: 'Click', clickpct: 'Click', tier: 'Edificio', global: 'Global', merit: 'Mérito', synergy: 'Sinergia', special: 'Especial',
};

/* ---------- árbol de ascensión (moneda: 🎓 Matrículas de Honor) ----------
   x, y: posición en el dibujo del árbol; req: nodos necesarios antes */
export const HEAVEN = [
  // raíz y potencial
  { id: 'pot1', branch: 'celestial', name: 'Potencial académico', icon: '🎓', cost: 1, x: 4, y: 0, req: [], desc: 'Tu nivel de prestigio da +1% de producción por nivel (al 50%)' },
  { id: 'pot2', branch: 'celestial', name: 'Potencial académico II', icon: '🎓', cost: 25, x: 4, y: 1, req: ['pot1'], desc: 'El nivel de prestigio cuenta al 75%' },
  { id: 'pot3', branch: 'celestial', name: 'Potencial académico III', icon: '🎓', cost: 250, x: 4, y: 2, req: ['pot2'], desc: 'El nivel de prestigio cuenta al 100%' },
  // economía
  { id: 'eco1', branch: 'economía', name: 'Herencia', icon: '💰', cost: 3, x: 1, y: 1, req: ['pot1'], desc: 'Empiezas cada ascensión con 1.000 puntos y 10 Apuntes' },
  { id: 'eco2', branch: 'economía', name: 'Descuento de matrícula', icon: '🏷️', cost: 15, x: 0, y: 2, req: ['eco1'], desc: 'Los edificios cuestan un 5% menos' },
  { id: 'eco3', branch: 'economía', name: 'Becas', icon: '🎫', cost: 60, x: 1, y: 2, req: ['eco1'], desc: 'Las mejoras cuestan un 10% menos' },
  { id: 'eco4', branch: 'economía', name: 'Soñar con apuntes', icon: '💤', cost: 40, x: 2, y: 2, req: ['eco1'], desc: 'Con el juego cerrado ganas el 37,5% de tu producción (en vez del 25%)' },
  { id: 'eco5', branch: 'economía', name: 'Sonambulismo', icon: '🌜', cost: 600, x: 2, y: 3, req: ['eco4'], desc: 'Con el juego cerrado ganas el 50% de tu producción (el máximo)' },
  { id: 'eco6', branch: 'economía', name: 'Capital inicial', icon: '🏦', cost: 1500, x: 0, y: 3, req: ['eco2', 'eco3'], desc: 'Empiezas cada ascensión con 1 millón de puntos' },
  // edificios
  { id: 'bld1', branch: 'edificios', name: 'Sinergias', icon: '🔗', cost: 30, x: 6, y: 1, req: ['pot1'], desc: 'Desbloquea las primeras 8 mejoras de sinergia entre edificios' },
  { id: 'bld2', branch: 'edificios', name: 'Sinergias avanzadas', icon: '⛓️', cost: 1200, x: 6, y: 2, req: ['bld1'], desc: 'Desbloquea las 9 sinergias restantes' },
  { id: 'bld3', branch: 'edificios', name: 'Especialización', icon: '🏗️', cost: 80, x: 7, y: 2, req: ['bld1'], desc: '+2% de producción por cada tipo de edificio con 100 o más' },
  { id: 'bld4', branch: 'edificios', name: 'Arquitecto celestial', icon: '📐', cost: 3000, x: 7, y: 3, req: ['bld3'], desc: 'Los edificios cuestan otro 5% menos' },
  // clics
  { id: 'clk1', branch: 'clics', name: 'Dedos ágiles', icon: '👆', cost: 5, x: 8, y: 1, req: ['pot1'], desc: 'Clicks ×2 para siempre' },
  { id: 'clk2', branch: 'clics', name: 'Racha', icon: '🔥', cost: 50, x: 8, y: 2, req: ['clk1'], desc: 'Clicar seguido sube una racha de hasta +100% al click' },
  { id: 'clk3', branch: 'clics', name: 'Mano celestial', icon: '✋', cost: 700, x: 8, y: 3, req: ['clk2'], desc: 'Cada click gana además un 2% de tus puntos por segundo' },
  // celestial
  { id: 'cel1', branch: 'celestial', name: 'Estrella fugaz', icon: '🌠', cost: 10, x: 3, y: 2, req: ['pot1'], desc: 'La estrella dorada sale el doble de a menudo' },
  { id: 'cel2', branch: 'celestial', name: 'Estrella duradera', icon: '⭐', cost: 100, x: 3, y: 3, req: ['cel1'], desc: 'Los efectos de la estrella dorada duran el doble' },
  { id: 'cel3', branch: 'celestial', name: 'Memoria fotográfica', icon: '🧠', cost: 2000, x: 4, y: 4, req: ['cel2', 'pot3'], desc: 'Conservas las mejoras de click al ascender' },
  { id: 'cel4', branch: 'celestial', name: 'Suerte divina', icon: '🍀', cost: 400, x: 3, y: 4, req: ['cel2'], desc: 'La estrella dorada da premios mejores (×1,5)' },
  // renacimiento y desafíos
  { id: 'des1', branch: 'renacimiento', name: 'Desafíos', icon: '⚔️', cost: 20, x: 5, y: 2, req: ['pot1'], desc: 'Desbloquea los desafíos 1 a 4' },
  { id: 'des2', branch: 'renacimiento', name: 'Desafíos avanzados', icon: '🗡️', cost: 800, x: 5, y: 3, req: ['des1'], desc: 'Desbloquea los desafíos 5 y 6' },
  { id: 'reb1', branch: 'renacimiento', name: 'Llamada del renacer', icon: '🌅', cost: 5000, x: 5, y: 4, req: ['des2', 'pot3'], desc: 'El renacimiento pide un 25% menos de nivel y da +1 de Sabiduría' },
];
export const HEAVEN_BY_ID = Object.fromEntries(HEAVEN.map((n) => [n.id, n]));

/* ---------- árbol de renacimiento (moneda: 🌟 Sabiduría) ---------- */
export const REBIRTH_TREE = [
  { id: 'rt1', name: 'Alma estudiosa', icon: '📗', cost: 1, x: 2, y: 0, req: [], desc: 'Producción ×1,5 para siempre' },
  { id: 'rt2', name: 'Genio innato', icon: '💡', cost: 1, x: 0, y: 1, req: ['rt1'], desc: 'Clicks ×3 para siempre' },
  { id: 'rt3', name: 'Ascensión acelerada', icon: '🚀', cost: 2, x: 2, y: 1, req: ['rt1'], desc: 'Ganas un 50% más de nivel de prestigio' },
  { id: 'rt4', name: 'Logros eternos', icon: '🏆', cost: 2, x: 4, y: 1, req: ['rt1'], desc: 'Cada logro da además +1% de producción' },
  { id: 'rt5', name: 'Mentor eterno', icon: '🧙', cost: 3, x: 0, y: 2, req: ['rt2'], desc: 'Empiezas cada ascensión con 25 Apuntes y 10 Compañeros empollones' },
  { id: 'rt6', name: 'Expediente heredado', icon: '📚', cost: 5, x: 2, y: 2, req: ['rt3'], desc: 'Conservas el árbol de ascensión al renacer' },
  { id: 'rt7', name: 'Velocidad de la luz', icon: '⚡', cost: 4, x: 4, y: 2, req: ['rt4'], desc: 'La estrella dorada sale 3 veces más a menudo' },
  { id: 'rt8', name: 'Memoria de vidas pasadas', icon: '🔁', cost: 6, x: 1, y: 3, req: ['rt5', 'rt6'], desc: 'Al renacer conservas un 10% de tus Matrículas sin gastar' },
  { id: 'rt9', name: 'Nueva etapa', icon: '🗺️', cost: 8, x: 3, y: 3, req: ['rt6', 'rt7'], desc: 'Desbloquea los desafíos de renacimiento (7 y 8)' },
  { id: 'rt10', name: 'Trascendencia', icon: '🌌', cost: 25, x: 2, y: 4, req: ['rt8', 'rt9'], desc: 'Producción ×10 para siempre' },
];
export const REBIRTH_BY_ID = Object.fromEntries(REBIRTH_TREE.map((n) => [n.id, n]));

/* ---------- desafíos ----------
   Al empezar uno se asciende (con lo que ganes) y la nueva partida tiene la restricción.
   Se completa al ganar `goal` puntos en esa partida. */
export const CHALLENGES = [
  { id: 'ch1', name: 'Sin manos', icon: '🙌', unlock: 'des1', rule: 'noclick', goal: 1e9, desc: 'No puedes hacer click.', reward: 'Producción +10% para siempre', rProd: 1.1 },
  { id: 'ch2', name: 'Sin mejoras', icon: '🚫', unlock: 'des1', rule: 'noupgrades', goal: 1e12, desc: 'No puedes comprar mejoras.', reward: 'Mejoras un 10% más baratas', rUpCost: 0.9 },
  { id: 'ch3', name: 'Producción limitada', icon: '🐢', unlock: 'des1', rule: 'slow', goal: 1e10, desc: 'Toda la producción va ×0,1.', reward: 'Producción +10% para siempre', rProd: 1.1 },
  { id: 'ch4', name: 'Solo tres', icon: '3️⃣', unlock: 'des1', rule: 'three', goal: 1e11, desc: 'Solo puedes tener 3 tipos de edificio.', reward: 'Edificios un 5% más baratos', rBuildCost: 0.95 },
  { id: 'ch5', name: 'Contrarreloj', icon: '⏱️', unlock: 'des2', rule: 'speed', goal: 1e9, limitMs: 15 * 60e3, desc: 'Consigue el objetivo en menos de 15 minutos.', reward: 'Estrella dorada +20% más a menudo', rGolden: 1.2 },
  { id: 'ch6', name: 'Austeridad', icon: '🧾', unlock: 'des2', rule: 'max50', goal: 1e13, desc: 'Máximo 50 de cada edificio.', reward: 'Ganas un 10% más de nivel de prestigio', rPrestige: 1.1 },
  { id: 'ch7', name: 'Inflación', icon: '📈', unlock: 'rt9', rule: 'inflation', goal: 1e15, desc: 'Todo cuesta ×10.', reward: 'Producción ×1,5 para siempre', rProd: 1.5 },
  { id: 'ch8', name: 'Noche oscura', icon: '🌑', unlock: 'rt9', rule: 'dark', goal: 1e18, desc: 'Sin estrella dorada ni eventos, y producción ×0,5.', reward: 'Producción ×2 para siempre', rProd: 2 },
];
export const CHALLENGE_BY_ID = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));

/* ---------- estrella dorada (eventos aleatorios) ---------- */
export const GOLDEN = [
  { id: 'frenesi', name: '¡Frenesí de estudio!', text: 'Producción ×7', ms: 30000, w: 4 },
  { id: 'regalo', name: '¡Aprobado sorpresa!', text: '+15 minutos de producción', w: 4 },
  { id: 'clickfest', name: '¡Inspiración!', text: 'Clicks ×20', ms: 10000, w: 2 },
  { id: 'edificio', name: '¡Edificio inspirado!', text: 'Un edificio produce +10% por cada uno que tengas', ms: 30000, w: 2 },
  { id: 'celestial', name: '¡Destello celestial!', text: '+1% de tu nivel de prestigio en Matrículas', w: 1, needLevel: 10 },
];

/* ---------- eventos de la sala (se lanzan para todos) ---------- */
export const EVENTS = {
  click8: { name: '⚡ Fiebre del click', desc: 'Clicks ×8', ms: 2 * 60 * 1000, color: '#ffd43b' },
  prod2: { name: '🏭 Hora punta', desc: 'Producción ×2', ms: 3 * 60 * 1000, color: '#46a758' },
  lluvia: { name: '🌧️ Lluvia de aprobados', desc: 'Pilla los 📝 que caen: cada uno da 1 minuto de producción', ms: 60 * 1000, color: '#0090ff' },
};

/* ---------- logros ----------
   rare: 1 bronce, 2 plata, 3 oro, 4 diamante (para presumir) */
const A = [];
const add = (id, name, icon, desc, rare, test, secret = false) => A.push({ id, name, icon, desc, rare, test, secret });

const TOTALS = [
  [1, 'Primer punto', 1], [1e3, 'Estudiante novato', 1], [1e5, 'Aplicado', 1], [1e6, 'Millonario de apuntes', 1], [1e8, 'Empollón profesional', 1],
  [1e9, 'Mil millones de ideas', 2], [1e11, 'Cerebrito', 2], [1e12, 'Un billón de puntos', 2], [1e14, 'Biblioteca andante', 2], [1e15, 'Enciclopedia humana', 2],
  [1e17, 'Mente brillante', 3], [1e18, 'Un trillón de puntos', 3], [1e20, 'Genio', 3], [1e21, 'Superdotado', 3], [1e23, 'Prodigio', 3],
  [1e24, 'Un cuatrillón', 3], [1e27, 'Sabio', 4], [1e30, 'Un quintillón', 4], [1e33, 'Oráculo', 4], [1e36, 'Un sextillón', 4],
  [1e40, 'Conocimiento absoluto', 4], [1e45, 'Más allá del saber', 4], [1e50, 'El final del temario', 4],
];
TOTALS.forEach(([n, name, r], i) => add(`tot${i}`, name, '📚', n === 1 ? 'Gana tu primer punto' : `Gana ${fmt(n)} puntos en total`, r, (s) => s.allTotal >= n));

const PPS = [1, 10, 100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e12, 1e14, 1e16, 1e18, 1e21, 1e24, 1e27, 1e30];
const PPS_NAMES = ['Arranque', 'En marcha', 'Productivo', 'Fábrica de apuntes', 'Imparable', 'Cadena de montaje', 'Industria del saber', 'Multinacional',
  'Superpotencia', 'Imperio académico', 'Hegemonía', 'Galáctico', 'Universal', 'Multiversal', 'Infinito y más allá', 'Sin techo', 'Sin suelo', 'Sin nombre', 'Dios del estudio'];
PPS.forEach((n, i) => add(`pps${i}`, PPS_NAMES[i], '⚙️', `Produce ${fmt(n)} puntos por segundo`, i < 6 ? 1 : i < 11 ? 2 : i < 15 ? 3 : 4, (s, c) => c.pps >= n));

[[1, 'Primer click', 1], [100, 'Calentando dedos', 1], [1000, 'Click maníaco', 1], [10000, 'Tendinitis', 2], [50000, 'Dedo de acero', 3], [100000, 'Leyenda del click', 4]]
  .forEach(([n, name, r], i) => add(`clk${i}`, name, '👆', n === 1 ? 'Haz tu primer click' : `Haz ${fmt(n)} clicks`, r, (s) => s.clicks >= n));
[[1e3, 'Click productivo', 1], [1e6, 'Click millonario', 1], [1e9, 'Click de oro', 2], [1e12, 'Click de platino', 2], [1e15, 'Click de diamante', 3], [1e18, 'Click divino', 3], [1e21, 'Click absoluto', 4], [1e25, 'Click definitivo', 4]]
  .forEach(([n, name, r], i) => add(`clke${i}`, name, '🖱️', `Gana ${fmt(n)} puntos haciendo click`, r, (s) => s.clickTotal >= n));

const BCOUNTS = [[1, 1], [50, 1], [100, 2], [200, 2], [300, 3], [400, 4]];
BUILDINGS.forEach((b) => BCOUNTS.forEach(([n, r], i) => add(`b_${b.id}${i}`, `${b.name} ×${n}`, b.icon, `Ten ${n} ${b.name}`, r, (s) => (s.b[b.id] || 0) >= n)));

[[100, 1], [500, 2], [1000, 2], [2000, 3], [4000, 4]].forEach(([n, r], i) => add(`ball${i}`, `Constructor ${ROMAN[i]}`, '🏗️', `Ten ${fmt(n)} edificios en total`, r, (s, c) => c.buildings >= n));
add('oneeach', 'Coleccionista', '🧩', 'Ten al menos 1 de cada edificio disponible', 2, (s, c) => c.oneOfEach);
[[20, 1], [50, 2], [100, 2], [200, 3], [300, 4]].forEach(([n, r], i) => add(`ups${i}`, `Mejorado ${ROMAN[i]}`, '⬆️', `Ten ${n} mejoras compradas`, r, (s) => s.u.length >= n));
add('allclick', 'Maestro del click', '🎖️', 'Compra todas las mejoras de click', 3, (s) => UPGRADES.filter((u) => u.kind === 'click' || u.kind === 'clickpct').every((u) => s.u.includes(u.id)));
add('allglobal', 'Todo optimizado', '🌐', 'Compra todas las mejoras globales', 4, (s) => UPGRADES.filter((u) => u.kind === 'global').every((u) => s.u.includes(u.id)));

[[1, 'Graduado', 2], [5, 'Repetidor de lujo', 2], [10, 'Eterno estudiante', 3], [25, 'Ciclo infinito', 3], [50, 'Ascendido', 4], [100, 'Más allá del cielo', 4]]
  .forEach(([n, name, r], i) => add(`asc${i}`, name, '🎓', `Asciende ${n} ${n === 1 ? 'vez' : 'veces'}`, r, (s) => s.prestige.ascensions >= n));
[[1, 2], [10, 2], [100, 3], [1000, 3], [10000, 4], [100000, 4]]
  .forEach(([n, r], i) => add(`lvl${i}`, `Nivel ${n}`, '⭐', `Llega a nivel de prestigio ${fmt(n)}`, r, (s) => s.prestige.level >= n));
[[1, 'Renacido', 3], [2, 'Segunda vida', 3], [3, 'Tercera vida', 4], [5, 'Alma vieja', 4], [10, 'Inmortal', 4]]
  .forEach(([n, name, r], i) => add(`reb${i}`, name, '🌅', `Renace ${n} ${n === 1 ? 'vez' : 'veces'}`, r, (s) => s.rebirth.count >= n));
CHALLENGES.forEach((ch, i) => add(`chd${i}`, `Desafío: ${ch.name}`, ch.icon, `Completa el desafío "${ch.name}"`, i < 4 ? 3 : 4, (s) => !!s.chDone[ch.id]));
add('chall', 'Invicto', '🏅', 'Completa todos los desafíos', 4, (s) => CHALLENGES.every((ch) => s.chDone[ch.id]));
[[1, 1], [10, 2], [50, 2], [100, 3], [500, 4]].forEach(([n, r], i) => add(`gold${i}`, `Cazaestrellas ${ROMAN[i]}`, '⭐', `Pilla ${n} estrellas doradas`, r, (s) => s.golden >= n));
[[1, 1], [10, 2], [50, 3]].forEach(([n, r], i) => add(`evj${i}`, `Fiestero ${ROMAN[i]}`, '🎉', `Únete a ${n} eventos de la sala`, r, (s) => s.eventsJoined >= n));
[[10, 1], [100, 2], [500, 3]].forEach(([n, r], i) => add(`drop${i}`, `Atrapa-aprobados ${ROMAN[i]}`, '📝', `Pilla ${n} 📝 en la Lluvia de aprobados`, r, (s) => s.drops >= n));
[[3600e3, 'Una hora de estudio', 1], [86400e3, 'Un día entero', 2], [7 * 86400e3, 'Semana de exámenes', 3], [30 * 86400e3, 'Un mes empollando', 4]]
  .forEach(([ms, name, r], i) => add(`time${i}`, name, '⏰', 'Lleva ese tiempo desde que empezaste la partida', r, (s) => Date.now() - s.stats.start >= ms));

// secretos
add('sec1', 'Procrastinador', '🛋️', 'Pasa 10 minutos con el juego abierto sin hacer click', 2, (s) => s.flags?.idle10, true);
add('sec2', 'Búho nocturno', '🦉', 'Juega entre las 3 y las 4 de la madrugada', 2, (s) => s.flags?.night, true);
add('sec3', 'Por los pelos', '😅', 'Asciende ganando exactamente 1 nivel', 3, (s) => s.flags?.asc1, true);
add('sec4', 'Curioso', '🔍', 'Haz click en el título del juego 10 veces', 1, (s) => s.flags?.title, true);
add('sec5', 'Ahorrador', '🐷', 'Ten 1.000 millones de puntos sin ningún edificio', 3, (s, c) => c.buildings === 0 && s.score >= 1e9, true);
add('sec6', 'Racha perfecta', '🔥', 'Llega a la racha máxima de clicks', 2, (s) => s.flags?.combo, true);
add('sec7', 'Coleccionista de logros', '🗃️', 'Consigue 100 logros', 4, (s) => Object.keys(s.ach).length >= 100, true);

export const ACHIEVEMENTS = A;
export const ACH_BY_ID = Object.fromEntries(A.map((a) => [a.id, a]));
export const RARITY = {
  1: { name: 'Bronce', color: '#cd7f32' },
  2: { name: 'Plata', color: '#c0c7d0' },
  3: { name: 'Oro', color: '#ffd43b' },
  4: { name: 'Diamante', color: '#7ee0ff' },
};

