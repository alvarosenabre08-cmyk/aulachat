import { initializeApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';

export const configured =
  !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith('PEGA') && !!firebaseConfig.projectId;

let auth = null;
let db = null;
if (configured) {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
}
export { auth, db };

// La contraseña nunca se guarda: se convierte en un "código secreto" (hash SHA-256).
// Los mensajes de la sala se guardan dentro de ese código, así que sin la contraseña
// no se puede ni encontrar dónde están.
export async function hashKey(roomId, password) {
  const data = new TextEncoder().encode(`aulachat:${roomId}:${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
