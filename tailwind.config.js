/** Tailwind solo para el Haxball: sin reset global y limitado a .hx-root,
    para que no cambie el aspecto del resto de AulaChat. */
export default {
  content: ['./src/games/haxball/**/*.{js,jsx}'],
  important: '.hx-root',
  corePlugins: { preflight: false },
  theme: { extend: {} },
  plugins: [],
};
