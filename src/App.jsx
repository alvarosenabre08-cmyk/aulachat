import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import {
  addDoc, collection, deleteDoc, doc, getDoc, limit, limitToLast, onSnapshot,
  orderBy, query, serverTimestamp, setDoc, writeBatch,
} from 'firebase/firestore';
import { auth, db, configured, hashKey } from './firebase';

const COLORS = ['#e5484d', '#f76b15', '#e2b203', '#46a758', '#12a594', '#0090ff', '#6e56cf', '#d6409f'];
const ONLINE_MS = 60_000;

/* ---------- utilidades ---------- */
const store = {
  get(k, fallback) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
  },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } },
};
const toDate = (ts) => (ts && ts.toDate ? ts.toDate() : null);
const hhmm = (d) => (d ? d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '');
const dayLabel = (d) => {
  const today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Hoy';
  if (d.toDateString() === y.toDateString()) return 'Ayer';
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
};
const channelName = (s) => s.toLowerCase().trim().replace(/\s+/g, '-').replace(/[^a-z0-9áéíóúñü_-]/g, '').slice(0, 24);
const setHash = (h) => history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);

function Avatar({ name, color, size = 40 }) {
  return (
    <div className="avatar" style={{ background: color, width: size, height: size, fontSize: size * 0.45 }}>
      {(name || '?').trim().charAt(0).toUpperCase()}
    </div>
  );
}

function Modal({ title, children, onClose }) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal">
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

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
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(() => store.get('aulachat.profile', null));
  const [editingProfile, setEditingProfile] = useState(false);
  const [current, setCurrent] = useState(null); // { room, key }
  const [notice, setNotice] = useState('');

  useEffect(() => onAuthStateChanged(auth, (u) => {
    if (u) setUser(u);
    else signInAnonymously(auth).catch((e) => setError(e.message));
  }), []);

  const enter = (room, key) => {
    store.set('aulachat.keys', { ...store.get('aulachat.keys', {}), [room.id]: key });
    setHash(`/sala/${room.id}`);
    setCurrent({ room, key });
  };
  const leave = (msg = '') => { setHash(''); setCurrent(null); setNotice(msg); };

  if (error) {
    return (
      <div className="center"><div className="card">
        <h1>No se pudo conectar</h1>
        <p className="muted">{error}</p>
        <p className="muted">¿Has activado el inicio de sesión <b>Anónimo</b> en Firebase Authentication?</p>
      </div></div>
    );
  }
  if (!user) return <div className="center muted">Conectando…</div>;

  if (!profile || editingProfile) {
    return (
      <ProfileForm
        initial={profile}
        onCancel={profile ? () => setEditingProfile(false) : null}
        onSave={(p) => { store.set('aulachat.profile', p); setProfile(p); setEditingProfile(false); }}
      />
    );
  }

  if (current) {
    return (
      <RoomView
        key={current.room.id}
        room={current.room}
        keyHash={current.key}
        user={user}
        profile={profile}
        onLeave={leave}
        onEditProfile={() => setEditingProfile(true)}
      />
    );
  }

  return (
    <Lobby
      user={user}
      profile={profile}
      notice={notice}
      onEnter={enter}
      onEditProfile={() => setEditingProfile(true)}
    />
  );
}

/* ---------- perfil ---------- */
function ProfileForm({ initial, onSave, onCancel }) {
  const [name, setName] = useState(initial?.name || '');
  const [color, setColor] = useState(initial?.color || COLORS[Math.floor(Math.random() * COLORS.length)]);
  const ok = name.trim().length >= 2;
  return (
    <div className="center">
      <form className="card" onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ name: name.trim(), color }); }}>
        <h1>💬 AulaChat</h1>
        <p className="muted">Elige cómo te verán los demás.</p>
        <div className="profile-preview">
          <Avatar name={name || '?'} color={color} size={56} />
          <span style={{ color }}>{name || 'Tu nombre'}</span>
        </div>
        <label>Nombre
          <input autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej: Álvaro" />
        </label>
        <div className="colors">
          {COLORS.map((c) => (
            <button type="button" key={c} className={`swatch ${c === color ? 'sel' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={`Color ${c}`} />
          ))}
        </div>
        <div className="row-end">
          {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancelar</button>}
          <button className="btn" disabled={!ok}>Guardar</button>
        </div>
      </form>
    </div>
  );
}

/* ---------- lobby ---------- */
function Lobby({ user, profile, notice, onEnter, onEditProfile }) {
  const [rooms, setRooms] = useState(null);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [asking, setAsking] = useState(null);
  const [msg, setMsg] = useState(notice);

  useEffect(() => onSnapshot(
    query(collection(db, 'rooms'), orderBy('createdAt', 'desc'), limit(200)),
    (s) => setRooms(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (e) => setMsg(`No se pudieron cargar las salas: ${e.message}`),
  ), []);

  const keyWorks = async (roomId, key) => (await getDoc(doc(db, 'rooms', roomId, 'keys', key))).exists();

  async function join(room) {
    setMsg('');
    try {
      const saved = store.get('aulachat.keys', {})[room.id];
      if (saved && await keyWorks(room.id, saved)) return onEnter(room, saved);
      if (!room.locked) {
        const k = await hashKey(room.id, '');
        if (await keyWorks(room.id, k)) return onEnter(room, k);
      }
      setAsking(room);
    } catch (e) { setMsg(e.message); }
  }

  // Enlace de invitación: .../#/sala/ID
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
      ownerUid: user.uid, ownerName: profile.name, createdAt: serverTimestamp(),
    };
    const b = writeBatch(db);
    b.set(ref, data);
    b.set(doc(db, 'rooms', ref.id, 'keys', key), { createdAt: serverTimestamp() });
    b.set(doc(db, 'rooms', ref.id, 'keys', key, 'channels', 'general'), {
      name: 'general', createdBy: user.uid, createdAt: serverTimestamp(),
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
        <div className="brand">💬 AulaChat</div>
        <button className="me" onClick={onEditProfile} title="Editar perfil">
          <Avatar name={profile.name} color={profile.color} size={30} />
          <span>{profile.name}</span>
        </button>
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
                <div className="room-icon">{r.name.charAt(0).toUpperCase()}</div>
                <div className="room-info">
                  <div className="room-name">{r.locked ? '🔒 ' : '# '}{r.name}</div>
                  {r.description && <div className="room-desc">{r.description}</div>}
                  <div className="room-meta">
                    {r.locked ? 'Privada' : 'Abierta'} · creada por {r.ownerName || 'alguien'}
                    {r.ownerUid === user.uid && ' (tú)'}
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

/* ---------- sala ---------- */
function RoomView({ room: initialRoom, keyHash, user, profile, onLeave, onEditProfile }) {
  const roomId = initialRoom.id;
  const base = ['rooms', roomId, 'keys', keyHash];
  const [room, setRoom] = useState(initialRoom);
  const [channels, setChannels] = useState([]);
  const [active, setActive] = useState('general');
  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [panel, setPanel] = useState(null); // 'channels' | 'members' (móvil)
  const [newChannel, setNewChannel] = useState(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const listRef = useRef(null);
  const lastSend = useRef(0);
  const isOwner = room.ownerUid === user.uid;

  // Sala (si el creador la borra, salimos)
  useEffect(() => onSnapshot(doc(db, 'rooms', roomId), (s) => {
    if (!s.exists()) onLeave('La sala ha sido borrada por su creador.');
    else setRoom({ id: s.id, ...s.data() });
  }), [roomId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Canales
  useEffect(() => onSnapshot(
    query(collection(db, ...base, 'channels'), orderBy('createdAt')),
    (s) => setChannels(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (e) => setErr(e.message),
  ), [roomId, keyHash]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (channels.length && !channels.some((c) => c.id === active)) setActive(channels[0].id);
  }, [channels, active]);

  // Mensajes del canal activo
  useEffect(() => {
    setMessages([]);
    return onSnapshot(
      query(collection(db, ...base, 'channels', active, 'messages'), orderBy('createdAt'), limitToLast(150)),
      (s) => setMessages(s.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return { id: d.id, ...data, date: toDate(data.createdAt) };
      })),
      (e) => setErr(e.message),
    );
  }, [roomId, keyHash, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // Miembros + "estoy conectado" cada 25 s
  useEffect(() => {
    const unsub = onSnapshot(collection(db, ...base, 'members'), (s) => setMembers(s.docs.map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      return { id: d.id, ...data, seen: toDate(data.lastSeen) };
    })));
    const beat = () => setDoc(doc(db, ...base, 'members', user.uid), {
      name: profile.name, color: profile.color, lastSeen: serverTimestamp(),
    }).catch(() => {});
    beat();
    const t1 = setInterval(beat, 25_000);
    const t2 = setInterval(() => setNow(Date.now()), 15_000);
    return () => { unsub(); clearInterval(t1); clearInterval(t2); };
  }, [roomId, keyHash, profile.name, profile.color]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bajar al último mensaje si ya estabas abajo
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 200 || messages.at(-1)?.uid === user.uid) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, user.uid]);

  async function send() {
    const t = text.trim();
    if (!t) return;
    if (Date.now() - lastSend.current < 700) return; // anti-spam básico
    lastSend.current = Date.now();
    setText('');
    try {
      await addDoc(collection(db, ...base, 'channels', active, 'messages'), {
        uid: user.uid, name: profile.name, color: profile.color, text: t.slice(0, 1000), createdAt: serverTimestamp(),
      });
    } catch (e) { setErr(e.message); setText(t); }
  }

  async function createChannel(e) {
    e.preventDefault();
    const n = channelName(newChannel || '');
    if (!n) return;
    try {
      const ref = await addDoc(collection(db, ...base, 'channels'), { name: n, createdBy: user.uid, createdAt: serverTimestamp() });
      setActive(ref.id); setNewChannel(null); setPanel(null);
    } catch (x) { setErr(x.message); }
  }

  async function removeChannel(c) {
    if (!confirm(`¿Borrar el canal #${c.name}?`)) return;
    try { await deleteDoc(doc(db, ...base, 'channels', c.id)); } catch (x) { setErr(x.message); }
  }

  async function removeRoom() {
    if (!confirm(`¿Borrar la sala "${room.name}" para todos? No se puede deshacer.`)) return;
    try { await deleteDoc(doc(db, 'rooms', roomId)); } catch (x) { setErr(x.message); }
  }

  const copyInvite = async () => {
    const url = `${location.origin}${location.pathname}#/sala/${roomId}`;
    try { await navigator.clipboard.writeText(url); setErr(''); alert(`Enlace copiado:\n${url}${room.locked ? '\n\n(Pasa también la contraseña)' : ''}`); }
    catch { prompt('Copia este enlace:', url); }
  };

  const online = members.filter((m) => m.seen && now - m.seen.getTime() < ONLINE_MS).sort((a, b) => a.name.localeCompare(b.name));
  const offline = members.filter((m) => !online.includes(m)).sort((a, b) => a.name.localeCompare(b.name));
  const activeChannel = channels.find((c) => c.id === active);

  return (
    <div className="app">
      {/* Columna de canales */}
      <aside className={`sidebar ${panel === 'channels' ? 'open' : ''}`}>
        <div className="side-head">
          <div className="side-title" title={room.name}>{room.locked ? '🔒 ' : ''}{room.name}</div>
          <button className="icon-btn" onClick={() => onLeave()} title="Volver al lobby">⟵</button>
        </div>
        <div className="side-actions">
          <button className="btn small ghost" onClick={copyInvite}>🔗 Invitar</button>
          {isOwner && <button className="btn small danger" onClick={removeRoom}>Borrar sala</button>}
        </div>
        <div className="section-label">
          <span>CANALES</span>
          <button className="icon-btn" onClick={() => setNewChannel('')} title="Crear canal">＋</button>
        </div>
        <nav className="channels">
          {channels.map((c) => (
            <div key={c.id} className={`channel ${c.id === active ? 'active' : ''}`}>
              <button onClick={() => { setActive(c.id); setPanel(null); }}># {c.name}</button>
              {isOwner && c.id !== 'general' && <button className="x" onClick={() => removeChannel(c)} title="Borrar canal">✕</button>}
            </div>
          ))}
          {newChannel !== null && (
            <form onSubmit={createChannel} className="new-channel">
              <input autoFocus maxLength={24} value={newChannel} placeholder="nombre-del-canal"
                onChange={(e) => setNewChannel(e.target.value)} onBlur={() => !newChannel && setNewChannel(null)} />
            </form>
          )}
        </nav>
        <button className="me bottom" onClick={onEditProfile} title="Editar perfil">
          <Avatar name={profile.name} color={profile.color} size={32} />
          <span>{profile.name}</span>
        </button>
      </aside>

      {/* Chat */}
      <section className="chat">
        <header className="chat-head">
          <button className="icon-btn mobile-only" onClick={() => setPanel(panel === 'channels' ? null : 'channels')}>☰</button>
          <span className="hash">#</span>
          <b>{activeChannel?.name || 'general'}</b>
          <span className="spacer" />
          <button className="icon-btn" onClick={() => setPanel(panel === 'members' ? null : 'members')} title="Miembros">👥 {online.length}</button>
        </header>

        <div className="messages" ref={listRef}>
          <div className="welcome">
            <div className="welcome-icon">#</div>
            <h2>Bienvenido a #{activeChannel?.name || 'general'}</h2>
            <p className="muted">Este es el principio del canal en {room.name}.</p>
          </div>
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = m.date && (!prev?.date || prev.date.toDateString() !== m.date.toDateString());
            const grouped = !newDay && prev && prev.uid === m.uid && m.date && prev.date && m.date - prev.date < 5 * 60_000;
            const canDelete = m.uid === user.uid || isOwner;
            return (
              <div key={m.id}>
                {newDay && <div className="day"><span>{dayLabel(m.date)}</span></div>}
                <div className={`msg ${grouped ? 'grouped' : ''}`}>
                  {grouped ? <span className="msg-time-side">{hhmm(m.date)}</span> : <Avatar name={m.name} color={m.color} />}
                  <div className="msg-body">
                    {!grouped && (
                      <div className="msg-head">
                        <span className="msg-name" style={{ color: m.color }}>{m.name}</span>
                        <span className="msg-time">{hhmm(m.date)}</span>
                      </div>
                    )}
                    <div className="msg-text">{m.text}</div>
                  </div>
                  {canDelete && (
                    <button className="msg-del" title="Borrar mensaje"
                      onClick={() => confirm('¿Borrar este mensaje?') && deleteDoc(doc(db, ...base, 'channels', active, 'messages', m.id)).catch((e) => setErr(e.message))}>🗑</button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {err && <div className="alert inline" onClick={() => setErr('')}>{err} (toca para cerrar)</div>}
        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea
            rows={1}
            maxLength={1000}
            value={text}
            placeholder={`Escribe en #${activeChannel?.name || 'general'}`}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          />
          <button className="btn" disabled={!text.trim()}>Enviar</button>
        </form>
      </section>

      {/* Miembros */}
      <aside className={`members ${panel === 'members' ? 'open' : ''}`}>
        <div className="section-label"><span>CONECTADOS — {online.length}</span></div>
        {online.map((m) => <Member key={m.id} m={m} on owner={m.id === room.ownerUid} />)}
        {offline.length > 0 && <div className="section-label"><span>DESCONECTADOS — {offline.length}</span></div>}
        {offline.map((m) => <Member key={m.id} m={m} owner={m.id === room.ownerUid} />)}
      </aside>

      {panel && <div className="scrim" onClick={() => setPanel(null)} />}
    </div>
  );
}

function Member({ m, on, owner }) {
  return (
    <div className={`member ${on ? '' : 'off'}`}>
      <div className="member-av">
        <Avatar name={m.name} color={m.color} size={32} />
        <span className={`dot ${on ? 'on' : ''}`} />
      </div>
      <span style={{ color: on ? m.color : undefined }}>{m.name}</span>
      {owner && <span className="crown" title="Creador de la sala">👑</span>}
    </div>
  );
}
