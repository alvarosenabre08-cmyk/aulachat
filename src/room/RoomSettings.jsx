import { useEffect, useRef, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, onSnapshot, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase';
import { Modal, RoomIcon, Toggle } from '../ui';
import { aggregate, can, emptyPerms, PERMS } from '../lib/perms';
import { readAsDataURL, resizeImage, ROLE_COLORS } from '../lib/util';

const STICKER_MAX_GIF = 280 * 1024;

export default function RoomSettings({ ctx, room, onClose, onDeleteRoom }) {
  const admin = ctx.isOwner || ctx.perms.admin;
  const tabs = [
    ctx.isOwner && ['general', 'General'],
    admin && ['roles', 'Roles'],
    can(ctx, 'manageStickers') && ['stickers', 'Stickers'],
    can(ctx, 'kickBan') && ['bans', 'Baneos'],
  ].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]?.[0]);
  if (!tabs.length) {
    return (
      <Modal title={room.name} onClose={onClose}>
        <p className="muted">{room.description || 'Sin descripción.'}</p>
        <p className="hint">No tienes permisos para cambiar los ajustes de esta sala.</p>
        <div className="row-end"><button className="btn" onClick={onClose}>Cerrar</button></div>
      </Modal>
    );
  }

  return (
    <Modal wide onClose={onClose}>
      <div className="settings">
        <nav className="settings-nav">
          <div className="section-label"><span>{room.name.toUpperCase()}</span></div>
          {tabs.map(([k, label]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
          ))}
          {ctx.isOwner && <button className="danger-link" onClick={onDeleteRoom}>Borrar sala</button>}
          <button onClick={onClose}>✕ Cerrar</button>
        </nav>
        <div className="settings-body">
          {tab === 'general' && <GeneralTab ctx={ctx} room={room} />}
          {tab === 'roles' && <RolesTab ctx={ctx} />}
          {tab === 'stickers' && <StickersTab ctx={ctx} />}
          {tab === 'bans' && <BansTab ctx={ctx} />}
        </div>
      </div>
    </Modal>
  );
}

function GeneralTab({ ctx, room }) {
  const [name, setName] = useState(room.name);
  const [description, setDescription] = useState(room.description || '');
  const [icon, setIcon] = useState(room.icon || '');
  const [msg, setMsg] = useState('');
  const iconIn = useRef(null);
  async function save(e) {
    e.preventDefault();
    try {
      await updateDoc(doc(db, 'rooms', ctx.roomId), { name: name.trim(), description: description.trim(), icon });
      setMsg('✅ Guardado');
    } catch (x) { setMsg(x.message); }
  }
  return (
    <form onSubmit={save}>
      <h2>General</h2>
      <div className="row-start">
        <RoomIcon room={{ name: name || '?', icon }} size={72} />
        <button type="button" className="btn small" onClick={() => iconIn.current.click()}>Cambiar icono</button>
        {icon && <button type="button" className="btn small ghost" onClick={() => setIcon('')}>Quitar</button>}
        <input ref={iconIn} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files[0]; e.target.value = '';
          if (f) { try { setIcon(await resizeImage(f, 128, { square: true })); } catch (x) { setMsg(x.message); } }
        }} />
      </div>
      <label>Nombre de la sala<input maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>Descripción<input maxLength={120} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      <p className="hint">La contraseña no se puede cambiar: si hace falta otra, crea una sala nueva.</p>
      {msg && <p className="hint">{msg}</p>}
      <div className="row-end"><button className="btn" disabled={!name.trim()}>Guardar</button></div>
    </form>
  );
}

function RolesTab({ ctx }) {
  const [sel, setSel] = useState(ctx.roles[0]?.id || null);
  const role = ctx.roles.find((r) => r.id === sel);

  async function createRole() {
    try {
      const top = ctx.roles.length ? Math.max(...ctx.roles.map((r) => r.position || 0)) : 0;
      const ref = await addDoc(collection(db, ...ctx.base, 'roles'), {
        name: 'nuevo rol', color: ROLE_COLORS[6], perms: emptyPerms(), position: top + 1, createdAt: serverTimestamp(),
      });
      setSel(ref.id);
    } catch (e) { ctx.setErr(e.message); }
  }

  // Al cambiar los permisos de un rol hay que recalcular los de quien lo tiene.
  async function recompute(roles) {
    const b = writeBatch(db);
    let n = 0;
    for (const [uid, a] of Object.entries(ctx.assigns)) {
      const ids = (a.roles || []).filter((id) => roles.some((r) => r.id === id));
      b.set(doc(db, ...ctx.base, 'assign', uid), { roles: ids, perms: aggregate(ids, roles) });
      n++;
    }
    if (n) await b.commit();
  }

  async function saveRole(r, patch) {
    try {
      await updateDoc(doc(db, ...ctx.base, 'roles', r.id), patch);
      if (patch.perms) await recompute(ctx.roles.map((x) => (x.id === r.id ? { ...x, ...patch } : x)));
    } catch (e) { ctx.setErr(e.message); }
  }

  async function deleteRole(r) {
    if (!confirm(`¿Borrar el rol "${r.name}"? Se quitará a todos los que lo tengan.`)) return;
    try {
      await recompute(ctx.roles.filter((x) => x.id !== r.id));
      await deleteDoc(doc(db, ...ctx.base, 'roles', r.id));
      setSel(null);
    } catch (e) { ctx.setErr(e.message); }
  }

  async function move(r, dir) {
    const i = ctx.roles.findIndex((x) => x.id === r.id);
    const other = ctx.roles[i + dir];
    if (!other) return;
    try {
      const b = writeBatch(db);
      b.update(doc(db, ...ctx.base, 'roles', r.id), { position: other.position });
      b.update(doc(db, ...ctx.base, 'roles', other.id), { position: r.position });
      await b.commit();
    } catch (e) { ctx.setErr(e.message); }
  }

  const count = (id) => Object.values(ctx.assigns).filter((a) => a.roles?.includes(id)).length;

  return (
    <div>
      <h2>Roles</h2>
      <p className="hint">Los roles dan color al nombre, agrupan la lista de miembros y dan permisos.
        Para dar un rol a alguien, haz clic en su nombre o su foto. El de arriba manda.</p>
      <div className="roles-layout">
        <div className="roles-list">
          <button className="btn small" onClick={createRole}>+ Crear rol</button>
          {ctx.roles.map((r, i) => (
            <div key={r.id} className={`role-item ${r.id === sel ? 'active' : ''}`}>
              <button className="role-pick" onClick={() => setSel(r.id)}>
                <span className="role-dot" style={{ background: r.color || '#99aab5' }} />
                <span className="role-item-name">{r.name}</span>
                <span className="muted">{count(r.id)}</span>
              </button>
              <button className="icon-btn" disabled={i === 0} onClick={() => move(r, -1)} title="Subir">▲</button>
              <button className="icon-btn" disabled={i === ctx.roles.length - 1} onClick={() => move(r, 1)} title="Bajar">▼</button>
            </div>
          ))}
          {ctx.roles.length === 0 && <p className="muted">Aún no hay roles.</p>}
        </div>
        {role && <RoleEditor key={role.id} role={role} onSave={(p) => saveRole(role, p)} onDelete={() => deleteRole(role)} />}
      </div>
    </div>
  );
}

function RoleEditor({ role, onSave, onDelete }) {
  const [name, setName] = useState(role.name);
  return (
    <div className="role-editor">
      <label>Nombre del rol
        <input maxLength={24} value={name} onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name.trim() !== role.name && onSave({ name: name.trim() })} />
      </label>
      <label>Color</label>
      <div className="colors">
        <button type="button" className={`swatch none ${!role.color ? 'sel' : ''}`} onClick={() => onSave({ color: '' })} title="Sin color">∅</button>
        {ROLE_COLORS.slice(1).map((c) => (
          <button type="button" key={c} className={`swatch ${c === role.color ? 'sel' : ''}`} style={{ background: c }} onClick={() => onSave({ color: c })} />
        ))}
      </div>
      <label>Permisos</label>
      {PERMS.map((p) => (
        <div key={p.key} className="perm-row">
          <div>
            <div className="perm-name">{p.label}</div>
            <div className="hint">{p.desc}</div>
          </div>
          <Toggle checked={!!role.perms?.[p.key]} onChange={(v) => onSave({ perms: { ...emptyPerms(), ...role.perms, [p.key]: v } })} />
        </div>
      ))}
      <div className="row-end"><button className="btn danger" onClick={onDelete}>Borrar rol</button></div>
    </div>
  );
}

function StickersTab({ ctx }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const input = useRef(null);

  async function upload(f) {
    if (!f) return;
    setErr('');
    if (!name.trim()) { setErr('Ponle un nombre al sticker primero.'); return; }
    setBusy(true);
    try {
      let data;
      if (f.type === 'image/gif') {
        if (f.size > STICKER_MAX_GIF) throw new Error('Los stickers animados (GIF) pueden ocupar como máximo 280 KB.');
        data = await readAsDataURL(f);
      } else {
        data = await resizeImage(f, 180, { type: 'image/webp', quality: 0.9 });
      }
      await addDoc(collection(db, ...ctx.base, 'stickers'), { name: name.trim(), data, uid: ctx.user.uid, createdAt: serverTimestamp() });
      setName('');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  async function remove(s) {
    if (!confirm(`¿Borrar el sticker "${s.name}"?`)) return;
    try { await deleteDoc(doc(db, ...ctx.base, 'stickers', s.id)); } catch (e) { setErr(e.message); }
  }

  return (
    <div>
      <h2>Stickers de la sala</h2>
      <p className="hint">Sube imágenes (PNG, JPG, WEBP) o GIFs animados de hasta 280 KB. Se ajustan solos de tamaño. Máximo 50 stickers.</p>
      <div className="row-start">
        <input placeholder="Nombre del sticker" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" disabled={busy || ctx.stickers.length >= 50} onClick={() => input.current.click()}>{busy ? 'Subiendo…' : 'Subir imagen'}</button>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files[0]); e.target.value = ''; }} />
      </div>
      {err && <div className="alert">{err}</div>}
      <div className="sticker-admin">
        {ctx.stickers.map((s) => (
          <div key={s.id} className="sticker-tile">
            <img src={s.data} alt={s.name} />
            <span>{s.name}</span>
            <button className="icon-btn" onClick={() => remove(s)} title="Borrar">🗑️</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function BansTab({ ctx }) {
  const [bans, setBans] = useState(null);
  useEffect(() => onSnapshot(collection(db, ...ctx.base, 'bans'),
    (s) => setBans(s.docs.map((d) => ({ uid: d.id, ...d.data() }))), (e) => ctx.setErr(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  async function unban(b) {
    if (!confirm(`¿Quitar el baneo a ${b.name}?`)) return;
    try { await deleteDoc(doc(db, ...ctx.base, 'bans', b.uid)); } catch (e) { ctx.setErr(e.message); }
  }
  return (
    <div>
      <h2>Baneos</h2>
      <p className="hint">Para banear a alguien, haz clic en su nombre y pulsa "Banear". Aquí puedes quitar baneos.</p>
      {bans === null && <p className="muted">Cargando…</p>}
      {bans?.length === 0 && <p className="muted">No hay nadie baneado. 😇</p>}
      {bans?.map((b) => (
        <div key={b.uid} className="perm-row">
          <div><div className="perm-name">{b.name}</div><div className="hint">{b.at?.toDate?.().toLocaleString('es-ES') || ''}</div></div>
          <button className="btn small ghost" onClick={() => unban(b)}>Quitar baneo</button>
        </div>
      ))}
    </div>
  );
}
