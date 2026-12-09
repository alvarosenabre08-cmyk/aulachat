import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getDatabase } from 'firebase/database';
import { firebaseConfig, GIPHY_KEY } from './firebaseConfig';

export const configured =
  !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('PEGA') && !!firebaseConfig.projectId;

export const hasRealtime = configured && /^https:\/\//.test(firebaseConfig.databaseURL || '');
export const giphyKey = GIPHY_KEY && !GIPHY_KEY.startsWith('PEGA') ? GIPHY_KEY : '';

let auth = null;
let db = null;
let rtdb = null;
if (configured) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  if (hasRealtime) rtdb = getDatabase(app);
}
export { auth, db, rtdb };

// La contraseña nunca se guarda: se convierte en un "código secreto" (hash SHA-256).
// Los mensajes de la sala se guardan dentro de ese código, así que sin la contraseña
// no se puede ni encontrar dónde están.
export async function hashKey(roomId, password) {
  const data = new TextEncoder().encode(`aulachat:${roomId}:${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
