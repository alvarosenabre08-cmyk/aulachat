import { useSyncExternalStore } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';

/* Favoritos (GIFs y stickers) guardados en tu cuenta: users/{uid}/private/favorites
   { gifs: [...], stickers: [...] }  — solo tú puedes leerlos y cambiarlos. */

const MAX = 100;
let state = { gifs: [], stickers: [] };
let uid = null;
let unsub = null;
const listeners = new Set();
const notify = () => listeners.forEach((l) => l());

function ensure() {
  const u = auth?.currentUser?.uid;
  if (!u || u === uid) return;
  uid = u;
  unsub?.();
  unsub = onSnapshot(doc(db, 'users', u, 'private', 'favorites'), (s) => {
    const d = s.exists() ? s.data() : {};
    state = { gifs: d.gifs || [], stickers: d.stickers || [] };
    notify();
  }, () => {});
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

export function useFavorites() {
  ensure();
  return useSyncExternalStore(subscribe, () => state, () => state);
}

// Identificador de un favorito
export const favKey = (item) => (item.kind === 'room' ? `room:${item.roomId}:${item.id}` : item.url);

export const isFav = (favs, type, item) => favs[type].some((x) => favKey(x) === favKey(item));

export async function toggleFav(type, item) {
  ensure();
  if (!uid) return;
  const k = favKey(item);
  const list = state[type];
  const next = list.some((x) => favKey(x) === k)
    ? list.filter((x) => favKey(x) !== k)
    : [JSON.parse(JSON.stringify(item)), ...list].slice(0, MAX); // sin campos vacíos
  state = { ...state, [type]: next };
  notify();
  await setDoc(doc(db, 'users', uid, 'private', 'favorites'), { [type]: next }, { merge: true });
}
