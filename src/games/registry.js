// Juegos disponibles (Pokémon va aparte, en "battles")
export const GAMES = {
  c4: { name: '4 en raya', icon: '🔴', min: 2, max: 2, desc: 'Mete 4 fichas seguidas en línea antes que tu rival.' },
  chess: { name: 'Ajedrez', icon: '♟️', min: 2, max: 2, desc: 'Ajedrez clásico con todas las reglas (enroque, al paso, coronar…).' },
  quiz: { name: 'Quiz', icon: '❓', min: 2, max: 40, desc: 'Tipo Kahoot: tú presentas las preguntas y los demás responden contra el reloj.' },
  haxball: { name: 'Haxball Turbo', icon: '⚽', min: 2, max: 12, desc: 'Tu Haxball: fútbol en tiempo real por equipos (rojos contra azules).' },
  draw: { name: 'Dibuja y adivina', icon: '🎨', min: 2, max: 16, desc: 'Uno dibuja una palabra y los demás tienen que adivinarla escribiendo.' },
};
export const gameName = (t) => GAMES[t]?.name || t;
