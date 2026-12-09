import { useState } from 'react';
import {
  createUserWithEmailAndPassword, EmailAuthProvider, linkWithCredential, signInWithEmailAndPassword,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { COLORS, store } from '../lib/util';

// Firebase pide un email, así que el usuario se convierte en un email interno.
export const usernameToEmail = (u) => `${u.toLowerCase()}@aulachat.app`;
export const validUsername = (u) => /^[a-z0-9_.]{3,20}$/.test(u);

const ERRORS = {
  'auth/invalid-credential': 'Usuario o contraseña incorrectos.',
  'auth/wrong-password': 'Usuario o contraseña incorrectos.',
  'auth/user-not-found': 'Usuario o contraseña incorrectos.',
  'auth/email-already-in-use': 'Ese nombre de usuario ya está cogido.',
  'auth/credential-already-in-use': 'Ese nombre de usuario ya está cogido.',
  'auth/weak-password': 'La contraseña debe tener al menos 6 caracteres.',
  'auth/too-many-requests': 'Demasiados intentos. Espera un poco y vuelve a probar.',
  'auth/operation-not-allowed': 'Falta activar "Correo electrónico/contraseña" en Firebase Authentication.',
  'auth/network-request-failed': 'Sin conexión. Revisa tu internet.',
};
export const authError = (e) => ERRORS[e.code] || e.message;

export async function createProfile(uid, username, displayName) {
  const old = store.get('aulachat.profile', null); // perfil de antes de tener cuentas
  const b = writeBatch(db);
  b.set(doc(db, 'usernames', username), { uid });
  b.set(doc(db, 'users', uid), {
    username,
    displayName: (displayName || old?.name || username).slice(0, 32),
    color: old?.color || COLORS[Math.floor(Math.random() * COLORS.length)],
    avatar: old?.avatar || '',
    banner: '',
    bannerColor: old?.color || '#4f7cff',
    bio: '',
    pronouns: '',
    status: 'online',
    customStatus: '',
    createdAt: serverTimestamp(),
  });
  await b.commit();
}

export default function AuthScreen({ anonUser }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const u = username.trim().toLowerCase();

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (!validUsername(u)) { setErr('El usuario debe tener de 3 a 20 caracteres: letras minúsculas, números, "_" o "."'); return; }
    if (mode === 'register') {
      if (password.length < 6) { setErr('La contraseña debe tener al menos 6 caracteres.'); return; }
      if (password !== password2) { setErr('Las contraseñas no coinciden.'); return; }
    }
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, usernameToEmail(u), password);
      } else {
        // si ya entraste antes sin cuenta, la convertimos para conservar tus salas
        let cred;
        if (anonUser) cred = await linkWithCredential(anonUser, EmailAuthProvider.credential(usernameToEmail(u), password));
        else cred = await createUserWithEmailAndPassword(auth, usernameToEmail(u), password);
        await createProfile(cred.user.uid, u, displayName.trim());
        await cred.user.reload();
        location.reload(); // recarga para entrar ya con la cuenta
      }
    } catch (x) { setErr(authError(x)); setBusy(false); }
  }

  return (
    <div className="auth-bg">
      <form className="card auth-card" onSubmit={submit}>
        <h1>{mode === 'login' ? '¡Hola de nuevo!' : 'Crear una cuenta'}</h1>
        <p className="muted">{mode === 'login' ? '¡Nos alegra verte otra vez!' : 'Tu cuenta funciona en cualquier ordenador o móvil.'}</p>
        <label>Nombre de usuario
          <input autoFocus value={username} maxLength={20} autoComplete="username"
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))} placeholder="ej: alvaro_08" />
        </label>
        {mode === 'register' && (
          <label>Nombre visible
            <input value={displayName} maxLength={32} onChange={(e) => setDisplayName(e.target.value)} placeholder="Como te verán los demás (puedes cambiarlo)" />
          </label>
        )}
        <label>Contraseña
          <input type="password" value={password} autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            onChange={(e) => setPassword(e.target.value)} />
        </label>
        {mode === 'register' && (
          <label>Repite la contraseña
            <input type="password" value={password2} autoComplete="new-password" onChange={(e) => setPassword2(e.target.value)} />
          </label>
        )}
        {mode === 'register' && <p className="hint">⚠️ No hay forma de recuperar la contraseña si la olvidas, así que apúntala.</p>}
        {err && <div className="alert">{err}</div>}
        <button className="btn full" disabled={busy}>{busy ? 'Un momento…' : mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</button>
        <p className="hint">
          {mode === 'login' ? '¿No tienes cuenta? ' : '¿Ya tienes cuenta? '}
          <a onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setErr(''); }}>
            {mode === 'login' ? 'Regístrate' : 'Inicia sesión'}
          </a>
        </p>
      </form>
    </div>
  );
}

// Para cuentas que existen en Auth pero aún no tienen perfil (por si algo falló al registrarse).
export async function ensureProfile(user) {
  const snap = await getDoc(doc(db, 'users', user.uid));
  if (snap.exists()) return;
  const name = (user.email || '').split('@')[0];
  if (validUsername(name)) await createProfile(user.uid, name, '');
  else await setDoc(doc(db, 'users', user.uid), { username: '', displayName: 'Usuario', color: '#4f7cff', avatar: '', banner: '', bannerColor: '#4f7cff', bio: '', pronouns: '', status: 'online', customStatus: '', createdAt: serverTimestamp() });
}
