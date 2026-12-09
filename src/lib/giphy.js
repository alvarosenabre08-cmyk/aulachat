import { giphyKey } from '../firebase';

// GIPHY: clave gratuita con límite de 100 búsquedas por hora, así que
// guardamos los resultados en memoria para no repetir búsquedas.
const cache = new Map();

export async function giphySearch(kind, q) {
  if (!giphyKey) throw new Error('Falta la clave de GIPHY en src/firebaseConfig.js');
  const key = `${kind}:${q.trim().toLowerCase()}`;
  if (cache.has(key)) return cache.get(key);
  const params = new URLSearchParams({ api_key: giphyKey, limit: '24', rating: 'pg' });
  let url = `https://api.giphy.com/v1/${kind}/trending?${params}`;
  if (q.trim()) {
    params.set('q', q.trim()); params.set('lang', 'es');
    url = `https://api.giphy.com/v1/${kind}/search?${params}`;
  }
  const r = await fetch(url);
  if (r.status === 429) throw new Error('Se ha llegado al límite de búsquedas de GIPHY. Prueba en un rato.');
  if (!r.ok) throw new Error(`GIPHY ha dado error ${r.status}. ¿La clave es correcta?`);
  const j = await r.json();
  const items = j.data.map((g) => {
    const img = g.images.fixed_height;
    const small = g.images.fixed_height_small || img;
    return { id: g.id, title: g.title || 'GIF', url: img.url, w: +img.width, h: +img.height, preview: small.url };
  });
  cache.set(key, items);
  return items;
}
