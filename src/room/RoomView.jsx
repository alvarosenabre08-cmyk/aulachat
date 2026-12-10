import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc, collection, deleteDoc, doc, getDocs, limitToLast, onSnapshot, orderBy, query,
  serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { onValue, ref as rref, serverTimestamp as rnow, set as rset } from 'firebase/database';
import { db, rtdb } from '../firebase';
import { MAX_FILE, removeFile } from '../lib/files';
import { ErrorBoundary, JumpToBottom, lazyRetry } from '../ui';
import { can, emptyPerms } from '../lib/perms';
import { mentionsMe } from '../lib/markdown';
import { beep, channelName, dayLabel, store, toDate } from '../lib/util';
import Message from './Message';
import Composer from './Composer';
import Picker from './Picker';
import RoomSettings from './RoomSettings';
import { ChannelSettings, MemberList, PinnedPanel } from './Panels';
import ProfileCard from '../user/ProfileCard';
import UserBar from '../user/UserBar';
import { useStatuses } from '../lib/status';

const BattleView = lazyRetry(() => import('../games/pokemon/BattleView'));
const GameView = lazyRetry(() => import('../games/GameView'));
const Clicker = lazyRetry(() => import('../games/clicker/Clicker'));

export default function RoomView({ room: initialRoom, keyHash, user, profile, state, quiet, sound, onSettings, openDm, onLeave, onForget }) {
  const roomId = initialRoom.id;
  const base = useMemo(() => ['rooms', roomId, 'keys', keyHash], [roomId, keyHash]);
  const rt = (p) => rref(rtdb, `${p}/${roomId}/${keyHash}`);

  const [room, setRoom] = useState(initialRoom);
  const [channels, setChannels] = useState([]);
  const [active, setActive] = useState('general');
  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState({});
  const [roles, setRoles] = useState([]);
  const [assigns, setAssigns] = useState({});
  const [stickers, setStickers] = useState([]);
  const [typingMap, setTypingMap] = useState({});
  const [activity, setActivity] = useState({});
  const [lastRead, setLastRead] = useState(() => store.get(`aulachat.read.${roomId}`, {}));
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());

  const [panel, setPanel] = useState(null); // 'channels' | 'members' (móvil)
  const [newChannel, setNewChannel] = useState(null);
  const [editingChannel, setEditingChannel] = useState(null);
  const [settings, setSettings] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [profileUid, setProfileUid] = useState(null);
  const [reactPicker, setReactPicker] = useState(null); // función que recibe el emoji
  const [replyTo, setReplyTo] = useState(null);
  const [pending, setPending] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [flash, setFlash] = useState(null);
  const [err, setErr] = useState('');
  const [search, setSearch] = useState('');
  const [battleOpen, setBattleOpen] = useState(null);
  const [gameOpen, setGameOpen] = useState(null);
  const [clickerOpen, setClickerOpen] = useState(false);
  const [pins, setPins] = useState([]);
  const [pinIdx, setPinIdx] = useState(0);
  const [unseen, setUnseen] = useState(0);

  const listRef = useRef(null);
  const stick = useRef(true); // ¿estás abajo del todo? (para seguir los mensajes nuevos)
  const [atBottom, setAtBottom] = useState(true);
  const [newCount, setNewCount] = useState(0);
  const insertRef = useRef(() => {});
  const lastMsgId = useRef(null);

  const isOwner = room.ownerUid === user.uid;
  const myPerms = assigns[user.uid]?.perms || emptyPerms();

  /* ----- suscripciones Firestore ----- */
  useEffect(() => onSnapshot(doc(db, 'rooms', roomId), (s) => {
    if (!s.exists()) onLeave('La sala ha sido borrada por su creador.');
    else setRoom({ id: s.id, ...s.data() });
  }), [roomId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => onSnapshot(query(collection(db, ...base, 'channels'), orderBy('createdAt')),
    (s) => setChannels(s.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (e) => {
      if (e.code === 'permission-denied') onLeave('No tienes acceso a esta sala: puede que te hayan baneado o que la contraseña haya cambiado.', { forget: true });
      else setErr(e.message);
    }), [base]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => onSnapshot(collection(db, ...base, 'roles'),
    (s) => setRoles(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.position || 0) - (a.position || 0)))), [base]);

  useEffect(() => onSnapshot(collection(db, ...base, 'assign'),
    (s) => setAssigns(Object.fromEntries(s.docs.map((d) => [d.id, d.data()])))), [base]);

  useEffect(() => onSnapshot(collection(db, ...base, 'stickers'),
    (s) => setStickers(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => typeof x.data === 'string' && x.data.startsWith('data:image/')))), [base]);

  useEffect(() => onSnapshot(collection(db, ...base, 'members'),
    (s) => setMembers(Object.fromEntries(s.docs.map((d) => [d.id, { uid: d.id, ...d.data() }])))), [base]);

  // mi ficha de miembro (nombre, color, foto)
  useEffect(() => {
    setDoc(doc(db, ...base, 'members', user.uid), {
      name: profile.name.slice(0, 24), color: profile.color, avatar: profile.avatar || '',
      custom: profile.customStatus || '', lastSeen: serverTimestamp(),
    }).catch(() => {});
  }, [base, user.uid, profile.name, profile.color, profile.avatar, profile.customStatus]);

  useEffect(() => {
    if (channels.length && !channels.some((c) => c.id === active)) setActive(channels[0].id);
  }, [channels, active]);

  // mensajes del canal activo
  useEffect(() => {
    setMessages([]);
    lastMsgId.current = null;
    return onSnapshot(
      query(collection(db, ...base, 'channels', active, 'messages'), orderBy('createdAt'), limitToLast(150)),
      (s) => setMessages(s.docs.map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return { id: d.id, ...data, date: toDate(data.createdAt) };
      })),
      (e) => setErr(e.message),
    );
  }, [base, active]);

  // mensajes fijados del canal (el último fijado, el primero)
  useEffect(() => {
    setPins([]); setPinIdx(0);
    return onSnapshot(query(collection(db, ...base, 'channels', active, 'messages'), where('pinned', '==', true)),
      (s) => setPins(s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))
        .sort((a, b) => (b.pinnedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0) - (a.pinnedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0))),
      () => {});
  }, [base, active]);

  /* ----- Realtime Database: conectados, escribiendo, actividad ----- */
  useEffect(() => {
    if (!rtdb) return undefined;
    const offOffset = onValue(rref(rtdb, '.info/serverTimeOffset'), (s) => setOffset(s.val() || 0));
    const offAct = onValue(rt('activity'), (s) => setActivity(s.val() || {}), () => {});
    return () => { offOffset(); offAct(); };
  }, [roomId, keyHash, user.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!rtdb) return undefined;
    setTypingMap({});
    return onValue(rref(rtdb, `typing/${roomId}/${keyHash}/${active}`), (s) => setTypingMap(s.val() || {}), () => {});
  }, [roomId, keyHash, active]);

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 2000); return () => clearInterval(t); }, []);

  const bumpActivity = useCallback((c) => {
    if (rtdb) rset(rref(rtdb, `activity/${roomId}/${keyHash}/${c}`), rnow()).catch(() => {});
  }, [roomId, keyHash]);

  // marcar como leído el canal que estás viendo
  useEffect(() => {
    const t = Math.max(Date.now() + offset, activity[active] || 0);
    setLastRead((lr) => {
      const next = { ...lr, [active]: t };
      store.set(`aulachat.read.${roomId}`, next);
      return next;
    });
  }, [active, activity[active], messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ----- avisos (sonido y título de la pestaña) ----- */
  useEffect(() => {
    const last = messages.at(-1);
    if (!last) return;
    if (lastMsgId.current && last.id !== lastMsgId.current && last.uid !== user.uid) {
      if (!stick.current) setNewCount((n) => n + 1);
      const mention = mentionsMe(last.text, profile.name);
      if (document.hidden) setUnseen((n) => n + 1);
      if (sound && !quiet && (document.hidden || mention)) beep();
    }
    lastMsgId.current = last.id;
  }, [messages]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onVis = () => { if (!document.hidden) setUnseen(0); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  useEffect(() => { document.title = `${unseen ? `(${unseen}) ` : ''}${room.name} · AulaChat`; }, [unseen, room.name]);

  // al cambiar de canal, empezar abajo del todo (en el último mensaje)
  useEffect(() => { stick.current = true; setAtBottom(true); setNewCount(0); }, [active]);

  // bajar al último mensaje si ya estabas abajo o lo has enviado tú
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (stick.current || messages.at(-1)?.uid === user.uid) {
      el.scrollTop = el.scrollHeight;
      stick.current = true;
      setAtBottom(true); setNewCount(0);
    }
  }, [messages, user.uid]);

  const onScroll = (e) => {
    const el = e.currentTarget;
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAtBottom(stick.current);
    if (stick.current) setNewCount(0);
  };
  const goBottom = () => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    stick.current = true; setAtBottom(true); setNewCount(0);
  };
  // las imágenes y GIFs cargan después y empujan hacia abajo: si estabas abajo, seguir abajo
  const onMediaLoad = () => {
    const el = listRef.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  };

  /* ----- contexto compartido con los componentes ----- */
  const rolesOf = useCallback((uid) => {
    const ids = assigns[uid]?.roles || [];
    return roles.filter((r) => ids.includes(r.id)); // ya van ordenados de mayor a menor
  }, [roles, assigns]);
  const colorOf = useCallback((uid, fallback) => rolesOf(uid).find((r) => r.color)?.color || members[uid]?.color || fallback, [rolesOf, members]);
  const memberList = useMemo(() => Object.values(members).map((m) => ({ ...m, name: m.name || 'Usuario' })).sort((a, b) => a.name.localeCompare(b.name)), [members]);
  const statuses = useStatuses(Object.keys(members));
  const online = statuses ? new Set(Object.keys(members).filter((u) => ['online', 'idle', 'dnd'].includes(statuses[u]))) : null;

  const jumpTo = (id) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) { setErr('Ese mensaje es antiguo y no está cargado.'); return; }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setFlash(id); setTimeout(() => setFlash(null), 1600);
  };

  const ctx = {
    base, roomId, keyHash, user, profile, isOwner, perms: myPerms, ownerUid: room.ownerUid,
    roles, assigns, members, memberList, stickers, rolesOf, colorOf, setErr, setSound: () => {}, bumpActivity, jumpTo, openBattle: setBattleOpen, openGame: setGameOpen,
    md: { me: profile.name || '', names: memberList.map((m) => m.name).filter(Boolean).sort((a, b) => b.length - a.length) },
  };

  /* ----- canales ----- */
  const manageChannels = can(ctx, 'manageChannels');

  async function createChannel(e) {
    e.preventDefault();
    const n = channelName(newChannel || '');
    if (!n) return;
    try {
      const r = await addDoc(collection(db, ...base, 'channels'), { name: n, topic: '', createdBy: user.uid, createdAt: serverTimestamp() });
      setActive(r.id); setNewChannel(null); setPanel(null);
    } catch (x) { setErr(x.message); }
  }

  async function saveChannel(c, { name, topic }) {
    const n = channelName(name);
    if (!n) throw new Error('El nombre no puede estar vacío');
    await updateDoc(doc(db, ...base, 'channels', c.id), { name: n, topic: topic.trim().slice(0, 120) });
    setEditingChannel(null);
  }

  // Como en Discord: borrar un canal borra también sus mensajes y archivos.
  async function removeChannel(c) {
    if (!confirm(`¿Borrar el canal #${c.name}? Se borrarán todos sus mensajes. No se puede deshacer.`)) return;
    const msgs = await getDocs(collection(db, ...base, 'channels', c.id, 'messages'));
    await Promise.all(msgs.docs.map(async (d) => {
      const f = d.data().file;
      if (f) await removeFile(base, f).catch(() => {});
      await deleteDoc(d.ref).catch(() => {});
    }));
    await deleteDoc(doc(db, ...base, 'channels', c.id));
    setEditingChannel(null);
    if (active === c.id) setActive('general');
  }

  async function leaveRoom() {
    if (!confirm(`¿Salir de "${room.name}"? Para volver necesitarás la contraseña otra vez.`)) return;
    await deleteDoc(doc(db, ...base, 'members', user.uid)).catch(() => {});
    onForget();
    onLeave();
  }

  async function kick(uid, name) {
    if (!confirm(`¿Expulsar a ${name || 'este usuario'}? Podrá volver a entrar si sabe la contraseña.`)) return;
    try {
      await deleteDoc(doc(db, ...base, 'members', uid));
      await deleteDoc(doc(db, ...base, 'assign', uid)).catch(() => {});
      setProfileUid(null);
    } catch (e) { setErr(e.message); }
  }

  async function ban(uid, name) {
    if (!confirm(`¿Banear a ${name || 'este usuario'}? No podrá volver a entrar en la sala.`)) return;
    try {
      await setDoc(doc(db, ...base, 'bans', uid), { name: (name || 'Usuario').slice(0, 32), by: user.uid, at: serverTimestamp() });
      await deleteDoc(doc(db, ...base, 'members', uid)).catch(() => {});
      await deleteDoc(doc(db, ...base, 'assign', uid)).catch(() => {});
      setProfileUid(null);
    } catch (e) { setErr(e.message); }
  }

  async function removeRoom() {
    if (!confirm(`¿Borrar la sala "${room.name}" para todos? No se puede deshacer.`)) return;
    try { await deleteDoc(doc(db, 'rooms', roomId)); } catch (x) { setErr(x.message); }
  }

  const copyInvite = async () => {
    const url = `${location.origin}${location.pathname}#/sala/${roomId}`;
    try { await navigator.clipboard.writeText(url); alert(`Enlace copiado:\n${url}${room.locked ? '\n\n(Pasa también la contraseña)' : ''}`); }
    catch { prompt('Copia este enlace:', url); }
  };

  const activeChannel = channels.find((c) => c.id === active);
  const q = search.trim().toLowerCase();
  const shown = q ? messages.filter((m) => `${m.text} ${m.name} ${m.file?.name || ''}`.toLowerCase().includes(q)) : messages;
  const label = activeChannel?.name || 'general';
  const typers = Object.entries(typingMap)
    .filter(([uid, t]) => uid !== user.uid && typeof t === 'number' && now + offset - t < 7000)
    .map(([uid]) => members[uid]?.name || 'Alguien');

  return (
    <div className="app">
      {/* Columna de canales */}
      <aside className={`sidebar ${panel === 'channels' ? 'open' : ''}`}>
        <button className="side-head" onClick={() => setSettings(true)} title="Ajustes de la sala">
          <span className="side-title">{room.locked ? '🔒 ' : ''}{room.name}</span>
          <span className="muted">⚙</span>
        </button>
        <div className="side-actions">
          <button className="btn small ghost" onClick={copyInvite}>🔗 Invitar</button>
          {!isOwner && <button className="btn small ghost danger" onClick={leaveRoom}>Salir de la sala</button>}
        </div>
        <div className="section-label">
          <span>CANALES DE TEXTO</span>
          {manageChannels && <button className="icon-btn" onClick={() => setNewChannel('')} title="Crear canal">＋</button>}
        </div>
        <nav className="channels">
          {channels.map((c) => {
            const unread = c.id !== active && (activity[c.id] || 0) > (lastRead[c.id] || 0);
            return (
              <div key={c.id} className={`channel ${c.id === active ? 'active' : ''} ${unread ? 'unread' : ''}`}>
                <button onClick={() => { setActive(c.id); setPanel(null); setReplyTo(null); }}>
                  <span className="hash-sm">#</span> {c.name}
                </button>
                {manageChannels && <button className="x" onClick={() => setEditingChannel(c)} title="Editar canal">⚙</button>}
              </div>
            );
          })}
          {newChannel !== null && (
            <form onSubmit={createChannel} className="new-channel">
              <input autoFocus maxLength={24} value={newChannel} placeholder="nombre-del-canal"
                onChange={(e) => setNewChannel(e.target.value)} onBlur={() => !newChannel && setNewChannel(null)} />
            </form>
          )}
        </nav>
        <UserBar uid={user.uid} profile={profile} state={state} nameColor={colorOf(user.uid, profile.color)} onSettings={onSettings} />
      </aside>

      {/* Chat */}
      <section
        className={`chat ${dragging ? 'dragging' : ''}`}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDragging(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
        onDrop={(e) => {
          e.preventDefault(); setDragging(false);
          const f = e.dataTransfer.files[0];
          if (!f) return;
          if (f.size > MAX_FILE) setErr(`"${f.name}" ocupa demasiado. El máximo es 5 MB.`);
          else setPending(f);
        }}
      >
        {dragging && <div className="drop-hint">Suelta el archivo para enviarlo a #{label}</div>}
        <header className="chat-head">
          <button className="icon-btn mobile-only" onClick={() => setPanel(panel === 'channels' ? null : 'channels')}>☰</button>
          <span className="hash">#</span>
          <b>{label}</b>
          {activeChannel?.topic && <span className="topic" title={activeChannel.topic}>{activeChannel.topic}</span>}
          <span className="spacer" />
          {activeChannel && manageChannels && (
            <button className="icon-btn" onClick={() => setEditingChannel(activeChannel)} title="Editar canal">⚙</button>
          )}
          <button className="icon-btn ck-open" onClick={() => setClickerOpen(true)} title="Clicker de la sala">📚 Clicker</button>
          <button className="icon-btn" onClick={() => setPinned(true)} title="Mensajes fijados">📌{pins.length > 0 && <small> {pins.length}</small>}</button>
          <input className="chat-search" placeholder="Buscar" value={search} onChange={(e) => setSearch(e.target.value)} />
          <button className="icon-btn" onClick={() => setPanel(panel === 'members' ? null : 'members')} title="Miembros">
            👥 {online ? online.size : memberList.length}
          </button>
        </header>

        {pins.length > 0 && (() => {
          const pm = pins[Math.min(pinIdx, pins.length - 1)];
          const preview = pm.text || (pm.game ? '🎮 Partida' : pm.battle ? '⚔️ Reto de Pokémon' : pm.poll ? `📊 ${pm.poll.question}` : pm.file ? `📎 ${pm.file.name}` : pm.gif ? 'GIF' : pm.sticker ? 'Sticker' : '');
          return (
            <div className="pin-bar">
              <span className="pin-icon">📌</span>
              <button className="pin-main" title="Ir al mensaje fijado"
                onClick={() => { if (document.getElementById(`msg-${pm.id}`)) jumpTo(pm.id); else setPinned(true); }}>
                <b style={{ color: colorOf(pm.uid, pm.color) }}>{members[pm.uid]?.name || pm.name}</b>
                <span className="pin-text">{preview}</span>
              </button>
              {pins.length > 1 && (
                <button className="pin-count" title="Ver el siguiente fijado" onClick={() => setPinIdx((i) => (i + 1) % pins.length)}>
                  {Math.min(pinIdx, pins.length - 1) + 1}/{pins.length} ▾
                </button>
              )}
              <button className="icon-btn" onClick={() => setPinned(true)} title="Ver todos los fijados">☰</button>
            </div>
          );
        })()}
        <div className="messages" ref={listRef} onScroll={onScroll} onLoadCapture={onMediaLoad}>
          <div className="welcome">
            <div className="welcome-icon">#</div>
            <h2>Bienvenido a #{label}</h2>
            <p className="muted">Este es el principio del canal en {room.name}.</p>
          </div>
          {search.trim() && (
            <div className="search-note">
              Mostrando {shown.length} de {messages.length} mensajes recientes que contienen "<b>{search.trim()}</b>"
              <button className="btn small ghost" onClick={() => setSearch('')}>Quitar filtro</button>
            </div>
          )}
          {shown.map((m, i) => {
            const prev = shown[i - 1];
            const newDay = m.date && (!prev?.date || prev.date.toDateString() !== m.date.toDateString());
            const grouped = !newDay && !m.reply && prev && prev.uid === m.uid && m.date && prev.date && m.date - prev.date < 5 * 60_000;
            return (
              <div key={m.id}>
                {newDay && <div className="day"><span>{dayLabel(m.date)}</span></div>}
                <Message
                  m={m} grouped={grouped} ctx={ctx} channel={active} highlighted={flash === m.id}
                  onReply={setReplyTo}
                  onReactPicker={(fn) => setReactPicker(() => fn)}
                  onOpenProfile={setProfileUid}
                />
              </div>
            );
          })}
        </div>

        {reactPicker && (
          <div className="react-picker-wrap">
            <Picker tabs={['emoji']} onEmoji={(e) => { reactPicker(e); setReactPicker(null); }} onClose={() => setReactPicker(null)} />
          </div>
        )}

        {err && <div className="alert inline" onClick={() => setErr('')}>{err} (toca para cerrar)</div>}
        <JumpToBottom show={!atBottom} count={newCount} onClick={goBottom} />
        <Composer
          ctx={ctx} channel={active} channelLabel={label}
          replyTo={replyTo} setReplyTo={setReplyTo}
          pending={pending} setPending={setPending}
          insertRef={insertRef}
        />
        <div className="typing">
          {typers.length > 0 && (
            <><span className="dots"><i /><i /><i /></span>
              <b>{typers.slice(0, 3).join(', ')}</b>{typers.length > 3 ? ' y más' : ''} {typers.length === 1 ? 'está' : 'están'} escribiendo…</>
          )}
        </div>
      </section>

      <MemberList ctx={ctx} statuses={statuses} open={panel === 'members'} onOpenProfile={setProfileUid} />
      {panel && <div className="scrim" onClick={() => setPanel(null)} />}

      {editingChannel && (
        <ChannelSettings
          channel={editingChannel}
          onClose={() => setEditingChannel(null)}
          onSave={(v) => saveChannel(editingChannel, v)}
          onDelete={editingChannel.id === 'general' ? null : () => removeChannel(editingChannel)}
        />
      )}
      {settings && <RoomSettings ctx={ctx} room={room} onClose={() => setSettings(false)} onDeleteRoom={removeRoom} />}
      {battleOpen && (
        <ErrorBoundary inline onReset={() => setBattleOpen(null)}><Suspense fallback={<div className="overlay"><div className="pk-center muted">Cargando…</div></div>}>
          <BattleView base={base} bid={battleOpen} uid={user.uid} onClose={() => setBattleOpen(null)} />
        </Suspense></ErrorBoundary>
      )}
      {gameOpen && (
        <ErrorBoundary inline onReset={() => setGameOpen(null)}><Suspense fallback={null}>
          <GameView base={base} gid={gameOpen} uid={user.uid} profile={profile} onClose={() => setGameOpen(null)} />
        </Suspense></ErrorBoundary>
      )}
      {clickerOpen && (
        <ErrorBoundary inline onReset={() => setClickerOpen(false)}>
          <div className="overlay pk-overlay" onMouseDown={(e) => e.target === e.currentTarget && setClickerOpen(false)}>
            <div className="pk-window game-window gw-clicker">
              <header className="pk-head">
                <b>📚 Clicker de {room.name}</b>
                <span className="spacer" />
                <button className="icon-btn" onClick={() => setClickerOpen(false)} title="Cerrar">✕</button>
              </header>
              <Suspense fallback={<div className="pk-center muted">Cargando…</div>}>
                <Clicker roomId={roomId} keyHash={keyHash} uid={user.uid} name={profile.name || 'Alguien'}
                  canLaunch={isOwner || !!myPerms.admin}
                  announce={(text) => addDoc(collection(db, ...base, 'channels', active, 'messages'), {
                    uid: user.uid, name: (profile.name || 'Alguien').slice(0, 24), color: profile.color || '#4f7cff', text: text.slice(0, 1000), createdAt: serverTimestamp(),
                  }).then(() => bumpActivity(active)).catch(() => {})}
                  onClose={() => setClickerOpen(false)} />
              </Suspense>
            </div>
          </div>
        </ErrorBoundary>
      )}
      {pinned && <PinnedPanel ctx={ctx} channel={active} channelLabel={label} onClose={() => setPinned(false)} onJump={jumpTo} />}
      {profileUid && (
        <ProfileCard ctx={ctx} uid={profileUid} me={user.uid} state={statuses?.[profileUid]} onClose={() => setProfileUid(null)}
          onMention={(name) => insertRef.current(`@${name} `)} onMessage={openDm} onKick={kick} onBan={ban} />
      )}
    </div>
  );
}
