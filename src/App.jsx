import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection, deleteField, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp,
  setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { onDisconnect, onValue, ref as rref, serverTimestamp as rnow, set as rset } from 'firebase/database';
import { auth, db, rtdb, configured, hashKey } from './firebase';
import { redeemInvite } from './room/Invite';
import { beep, setHash, store } from './lib/util';
import { ErrorBoundary, Modal, RoomIcon } from './ui';
import AuthScreen, { ensureProfile } from './auth/AuthScreen';
import UserSettings from './user/UserSettings';
import RoomView from './room/RoomView';
import Home from './dm/Home';

/* ---------- raíz ---------- */
export default function App() {
  if (!configured) {
    return (
      <div className="center">
        <div className="card">
          <h1>💬 AulaChat</h1>
          <p>Falta conectar Firebase.</p>
          <p className="muted">Abre <code>src/firebaseConfig.js</code> y pega la configuración de tu proyecto (mira el README).</p>
        </div>
      </div>
    );
  }
  return <Main />;
}

function Main() {
  const [user, setUser] = useState(undefined);
  const [profile, setProfile] = useState(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u || null)), []);

  useEffect(() => {
    if (!user || user.isAnonymous) return undefined;
    setProfile(null); setMissing(false);
    let timer = null;
    const off = onSnapshot(doc(db, 'users', user.uid), (s) => {
      if (s.exists()) { clearTimeout(timer); setProfile({ uid: user.uid, ...s.data() }); }
      else {
        // recién registrado: el perfil tarda un momento; si no aparece, lo creamos
        timer = setTimeout(() => { setMissing(true); ensureProfile(user).catch(() => {}); }, 4000);
      }
    }, () => setMissing(true));
    return () => { off(); clearTimeout(timer); };
  }, [user]);

  if (user === undefined) return <div className="center muted">Conectando…</div>;
  if (!user || user.isAnonymous) return <AuthScreen anonUser={user?.isAnonymous ? user : null} />;
  if (!profile) return <div className="center muted">{missing ? 'Preparando tu cuenta…' : 'Cargando tu perfil…'}</div>;
  return <Shell user={user} profile={profile} />;
}

/* ---------- estructura: barra de salas + contenido ---------- */
function Shell({ user, profile }) {
  const uid = user.uid;
  const [rooms, setRooms] = useState(null);
  const [joined, setJoined] = useState({}); // roomId -> hash de la contraseña
  const [dms, setDms] = useState([]);
  const [view, setView] = useState({ type: 'home' });
  const [notice, setNotice] = useState('');
  const [settings, setSettings] = useState(false);
  const [sound, setSound] = useState(() => store.get('aulachat.sound', true));
  const [idle, setIdle] = useState(false);
  const [dmRead, setDmRead] = useState(() => store.get('aulachat.dmread', {}));
  const dmLast = useRef({});

  const p = useMemo(() => ({ ...profile, name: profile.displayName }), [profile]);
  const state = profile.status === 'invisible' ? 'offline' : profile.status === 'online' && idle ? 'idle' : profile.status;
  const quiet = profile.status === 'dnd';

  // todas las salas (para el lobby y la barra)
  useEffect(() => onSnapshot(
    query(collection(db, 'rooms'), orderBy('createdAt', 'desc'), limit(200)),
    (s) => setRooms(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (e) => setNotice(`No se pudieron cargar las salas: ${e.message}`),
  ), []);

  // salas a las que te has unido (guardadas en tu cuenta, privadas)
  useEffect(() => onSnapshot(doc(db, 'users', uid, 'private', 'rooms'), (s) => {
    const keys = s.exists() ? s.data().keys || {} : {};
    // traer las salas guardadas en este navegador de antes de tener cuenta
    const local = store.get('aulachat.keys', {});
    const extra = Object.fromEntries(Object.entries(local).filter(([id]) => !keys[id]));
    if (Object.keys(extra).length) {
      setDoc(doc(db, 'users', uid, 'private', 'rooms'), { keys: extra }, { merge: true }).catch(() => {});
      store.set('aulachat.keys', {});
    }
    setJoined({ ...extra, ...keys });
  }), [uid]);

  // mensajes directos
  useEffect(() => onSnapshot(query(collection(db, 'dms'), where('members', 'array-contains', uid)),
    (s) => setDms(s.docs.map((d) => ({ id: d.id, ...d.data() })))), [uid]);

  // aviso cuando llega un mensaje directo
  useEffect(() => {
    for (const d of dms) {
      const t = d.lastAt?.toMillis?.() || 0;
      const prev = dmLast.current[d.id];
      const viewing = view.type === 'home' && view.dm === d.id && !document.hidden;
      if (prev !== undefined && t > prev && d.lastUid !== uid && !viewing && sound && !quiet) beep();
      dmLast.current[d.id] = t;
    }
  }, [dms]); // eslint-disable-line react-hooks/exhaustive-deps

  const unreadDms = dms.filter((d) => d.lastUid && d.lastUid !== uid && (d.lastAt?.toMillis?.() || 0) > (dmRead[d.id] || 0));
  const markDmRead = (id, t = 0) => setDmRead((r) => {
    const next = { ...r, [id]: Math.max(t, Date.now()) };
    store.set('aulachat.dmread', next);
    return next;
  });

  // tu estado en directo (Realtime Database)
  useEffect(() => {
    if (!rtdb) return undefined;
    const me = rref(rtdb, `status/${uid}`);
    return onValue(rref(rtdb, '.info/connected'), (s) => {
      if (s.val() !== true) return;
      onDisconnect(me).set({ state: 'offline', at: rnow() })
        .then(() => rset(me, { state, at: rnow() })).catch(() => {});
    });
  }, [uid, state]);

  // "Ausente" automático tras 10 minutos sin tocar nada
  useEffect(() => {
    let t;
    const reset = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), 10 * 60_000); };
    reset();
    const evs = ['mousemove', 'keydown', 'touchstart', 'focus'];
    evs.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => { clearTimeout(t); evs.forEach((e) => window.removeEventListener(e, reset)); };
  }, []);

  async function rememberRoom(roomId, key) {
    setJoined((j) => ({ ...j, [roomId]: key }));
    await setDoc(doc(db, 'users', uid, 'private', 'rooms'), { keys: { [roomId]: key } }, { merge: true }).catch(() => {});
  }
  async function forgetRoom(roomId) {
    setJoined((j) => { const n = { ...j }; delete n[roomId]; return n; });
    await updateDoc(doc(db, 'users', uid, 'private', 'rooms'), { [`keys.${roomId}`]: deleteField() }).catch(() => {});
  }

  const enter = (room, key) => {
    rememberRoom(room.id, key);
    setHash(`/sala/${room.id}`);
    setNotice('');
    setView({ type: 'room', room, key });
  };
  const leave = (msg = '', { forget = false } = {}) => {
    if (forget && view.type === 'room') forgetRoom(view.room.id);
    setHash(''); setNotice(msg); setView({ type: msg ? 'explore' : 'home' }); document.title = 'AulaChat';
  };

  async function openDm(otherUid) {
    const members = [uid, otherUid].sort();
    const id = members.join('_');
    try {
      await setDoc(doc(db, 'dms', id), { members }, { merge: true });
      setHash(''); setView({ type: 'home', dm: id });
    } catch (e) { alert(`No se pudo abrir el chat: ${e.message}`); }
  }

  // si entras con un enlace de invitación, ve a explorar (allí se procesa)
  useEffect(() => { if (/^#\/(sala|i)\//.test(location.hash)) setView({ type: 'explore' }); }, []);

  const joinedRooms = (rooms || []).filter((r) => joined[r.id]);
  const common = { uid, profile: p, state, quiet, sound, onSettings: () => setSettings(true), openDm };

  return (
    <div className="shell">
      <nav className="rail">
        <button className={`rail-btn home ${view.type === 'home' ? 'active' : ''}`} onClick={() => { setHash(''); setView({ type: 'home', dm: view.dm }); }} title="Mensajes directos">
          💬
          {unreadDms.length > 0 && <span className="badge">{unreadDms.length}</span>}
        </button>
        <div className="rail-sep" />
        {joinedRooms.map((r) => (
          <button key={r.id} className={`rail-btn ${view.type === 'room' && view.room.id === r.id ? 'active' : ''}`}
            title={r.name} onClick={() => enter(r, joined[r.id])}>
            <RoomIcon room={r} size={48} active={view.type === 'room' && view.room.id === r.id} />
          </button>
        ))}
        <button className={`rail-btn add ${view.type === 'explore' ? 'active' : ''}`} onClick={() => { setHash(''); setView({ type: 'explore' }); }} title="Explorar y crear salas">＋</button>
      </nav>

      <div className="shell-main">
        {view.type === 'room' && (
          <ErrorBoundary key={view.room.id} onReset={() => setView({ type: 'home' })}>
          <RoomView
            key={view.room.id}
            room={view.room}
            keyHash={view.key}
            user={user}
            {...common}
            onLeave={leave}
            onForget={() => forgetRoom(view.room.id)}
          />
          </ErrorBoundary>
        )}
        {view.type === 'home' && (
          <Home {...common} dms={dms} active={view.dm} unread={unreadDms.map((d) => d.id)}
            onOpen={(id) => setView({ type: 'home', dm: id })} markRead={markDmRead} />
        )}
        {view.type === 'explore' && (
          <Lobby user={user} profile={profile} rooms={rooms} joinedKeys={joined} notice={notice} onEnter={enter} />
        )}
      </div>

      {settings && <UserSettings uid={uid} profile={profile} onClose={() => setSettings(false)} setSound={setSound} />}
    </div>
  );
}

/* ---------- lobby ---------- */
export function Lobby({ user, profile, rooms, joinedKeys, notice, onEnter }) {
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [asking, setAsking] = useState(null);
  const [msg, setMsg] = useState(notice);

  const keyWorks = async (roomId, key) => (await getDoc(doc(db, 'rooms', roomId, 'keys', key))).exists();

  async function join(room) {
    setMsg('');
    try {
      const saved = joinedKeys[room.id];
      if (saved && await keyWorks(room.id, saved)) return onEnter(room, saved);
      if (!room.locked) {
        const k = await hashKey(room.id, '');
        if (await keyWorks(room.id, k)) return onEnter(room, k);
      }
      setAsking(room);
    } catch (e) { setMsg(e.message); }
    return undefined;
  }

  // Enlace de invitación con código: .../#/i/CODIGO (entra sin contraseña)
  useEffect(() => {
    const m = location.hash.match(/^#\/i\/([\w-]{6,32})/);
    if (!m) return;
    setMsg('Abriendo la invitación…');
    redeemInvite(m[1])
      .then(({ room, key }) => { setMsg(''); onEnter(room, key); })
      .catch((e) => { setMsg(e.message); window.history.replaceState(null, '', location.pathname); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Enlace antiguo: .../#/sala/ID (pide la contraseña si la sala la tiene)
  useEffect(() => {
    const m = location.hash.match(/^#\/sala\/([\w-]+)/);
    if (!m) return;
    getDoc(doc(db, 'rooms', m[1]))
      .then((s) => (s.exists() ? join({ id: s.id, ...s.data() }) : setMsg('Esa sala ya no existe.')))
      .catch((e) => setMsg(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function createRoom({ name, description, password }) {
    const ref = doc(collection(db, 'rooms'));
    const key = await hashKey(ref.id, password);
    const data = {
      name, description, locked: password.length > 0,
      ownerUid: user.uid, ownerName: profile.displayName.slice(0, 24), createdAt: serverTimestamp(),
    };
    const b = writeBatch(db);
    b.set(ref, data);
    b.set(doc(db, 'rooms', ref.id, 'keys', key), { createdAt: serverTimestamp() });
    b.set(doc(db, 'rooms', ref.id, 'keys', key, 'channels', 'general'), {
      name: 'general', topic: '', createdBy: user.uid, createdAt: serverTimestamp(),
    });
    await b.commit();
    setCreating(false);
    onEnter({ id: ref.id, ...data }, key);
  }

  const q = search.trim().toLowerCase();
  const list = (rooms || []).filter((r) => !q || r.name.toLowerCase().includes(q) || (r.description || '').toLowerCase().includes(q));

  return (
    <div className="lobby">
      <header className="topbar">
        <div className="brand">🧭 Explorar salas</div>
      </header>

      <main className="lobby-main">
        <div className="lobby-head">
          <div>
            <h1>Salas</h1>
            <p className="muted">Entra en una sala o crea la de tu clase con contraseña.</p>
          </div>
          <button className="btn" onClick={() => setCreating(true)}>+ Crear sala</button>
        </div>

        <input className="search" placeholder="Buscar sala…" value={search} onChange={(e) => setSearch(e.target.value)} />
        {msg && <div className="alert">{msg}</div>}

        {rooms === null ? <p className="muted">Cargando salas…</p> : list.length === 0 ? (
          <p className="muted">{rooms.length ? 'Ninguna sala coincide.' : 'Aún no hay salas. ¡Crea la primera!'}</p>
        ) : (
          <div className="grid">
            {list.map((r) => (
              <button key={r.id} className="room-card" onClick={() => join(r)}>
                <RoomIcon room={r} size={48} />
                <div className="room-info">
                  <div className="room-name">{r.locked ? '🔒 ' : '# '}{r.name}</div>
                  {r.description && <div className="room-desc">{r.description}</div>}
                  <div className="room-meta">
                    {r.locked ? 'Privada' : 'Abierta'} · creada por {r.ownerName || 'alguien'}
                    {r.ownerUid === user.uid && ' (tú)'}
                    {joinedKeys[r.id] && ' · ✔ Unido'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {creating && <CreateRoomModal onClose={() => setCreating(false)} onCreate={createRoom} />}
      {asking && (
        <PasswordModal
          room={asking}
          onClose={() => setAsking(null)}
          onTry={async (pw) => {
            const k = await hashKey(asking.id, pw);
            if (!(await keyWorks(asking.id, k))) return false;
            const r = asking; setAsking(null); onEnter(r, k); return true;
          }}
        />
      )}
    </div>
  );
}

function CreateRoomModal({ onClose, onCreate }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Modal title="Crear sala" onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim()) return;
        setBusy(true); setErr('');
        try { await onCreate({ name: name.trim(), description: description.trim(), password }); }
        catch (x) { setErr(x.message); setBusy(false); }
      }}>
        <label>Nombre de la sala
          <input autoFocus maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: 1º DAM" />
        </label>
        <label>Descripción (opcional)
          <input maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ej: Chat de la clase" />
        </label>
        <label>Contraseña (opcional)
          <input type="password" maxLength={64} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Déjala vacía para una sala abierta" />
        </label>
        <p className="hint">{password ? '🔒 Solo podrá entrar quien sepa la contraseña. Apúntala: no se puede recuperar.' : '# Cualquiera podrá entrar.'}</p>
        {err && <div className="alert">{err}</div>}
        <div className="row-end">
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={busy || !name.trim()}>{busy ? 'Creando…' : 'Crear'}</button>
        </div>
      </form>
    </Modal>
  );
}

function PasswordModal({ room, onClose, onTry }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={`🔒 ${room.name}`} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr('');
        try { if (!(await onTry(pw))) { setErr('Contraseña incorrecta'); setBusy(false); } }
        catch (x) { setErr(x.message); setBusy(false); }
      }}>
        <p className="muted">Esta sala es privada. Pide la contraseña a quien la creó.</p>
        <label>Contraseña
          <input type="password" autoFocus value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        {err && <div className="alert">{err}</div>}
        <div className="row-end">
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={busy || !pw}>{busy ? 'Comprobando…' : 'Entrar'}</button>
        </div>
      </form>
    </Modal>
  );
}
