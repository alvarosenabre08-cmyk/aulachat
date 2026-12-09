import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';

/* Tu elección secreta de cada turno (elección + "sal") para poder revelarla después.
   Se guarda en este navegador y en tu zona privada de la cuenta (solo tú la lees),
   así se puede revelar aunque cambies de ordenador. */
const key = (uid, bid) => `aulachat.pkmn.${uid}.${bid}`;

export async function savePending(uid, bid, data) {
  try { localStorage.setItem(key(uid, bid), JSON.stringify(data)); } catch { /* nada */ }
  await setDoc(doc(db, 'users', uid, 'private', 'pkmn'), { [bid]: data }, { merge: true }).catch(() => {});
}

export async function loadPending(uid, bid) {
  try {
    const p = JSON.parse(localStorage.getItem(key(uid, bid)) || 'null');
    if (p) return p;
  } catch { /* nada */ }
  try {
    const s = await getDoc(doc(db, 'users', uid, 'private', 'pkmn'));
    return s.exists() ? s.data()[bid] || null : null;
  } catch { return null; }
}
