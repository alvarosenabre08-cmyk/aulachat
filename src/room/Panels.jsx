import { useEffect, useState } from 'react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { Avatar, Modal } from '../ui';
import { can } from '../lib/perms';
import { isOnline, StatusDot } from '../lib/status';
import { channelName, hhmm, toDate } from '../lib/util';

/* ---------- lista de miembros (agrupada por rol, como Discord) ---------- */
export function MemberList({ ctx, statuses, open, onOpenProfile }) {
  const all = Object.values(ctx.members).map((m) => ({ ...m, name: m.name || 'Usuario' })).sort((a, b) => a.name.localeCompare(b.name));
  const isOn = (m) => (statuses ? isOnline(statuses, m.uid) : true);
  const on = all.filter(isOn);
  const off = all.filter((m) => !isOn(m));
  const groups = ctx.roles.map((r) => ({ role: r, list: on.filter((m) => ctx.rolesOf(m.uid)[0]?.id === r.id) }))
    .filter((g) => g.list.length);
  const rest = on.filter((m) => !ctx.rolesOf(m.uid).length);

  const row = (m, active) => (
    <button key={m.uid} className={`member ${active ? '' : 'off'}`} onClick={() => onOpenProfile(m.uid)}>
      <span className="av-wrap">
        <Avatar name={m.name} color={m.color} src={m.avatar} size={32} />
        {statuses && active && <span className="av-dot"><StatusDot state={statuses[m.uid]} size={12} /></span>}
      </span>
      <span className="member-names">
        <span className="member-name" style={{ color: active ? ctx.colorOf(m.uid, m.color) : undefined }}>
          {m.name} {m.uid === ctx.ownerUid && <span className="crown" title="Creador de la sala">👑</span>}
        </span>
        {m.custom && active && <small className="muted member-custom">{m.custom}</small>}
      </span>
    </button>
  );

  return (
    <aside className={`members ${open ? 'open' : ''}`}>
      {groups.map((g) => (
        <div key={g.role.id}>
          <div className="section-label"><span>{g.role.name.toUpperCase()} — {g.list.length}</span></div>
          {g.list.map((m) => row(m, true))}
        </div>
      ))}
      {rest.length > 0 && <div className="section-label"><span>{statuses ? 'EN LÍNEA' : 'MIEMBROS'} — {rest.length}</span></div>}
      {rest.map((m) => row(m, true))}
      {off.length > 0 && <div className="section-label"><span>DESCONECTADOS — {off.length}</span></div>}
      {off.map((m) => row(m, false))}
    </aside>
  );
}

/* ---------- ajustes de canal ---------- */
export function ChannelSettings({ channel, onClose, onSave, onDelete }) {
  const [name, setName] = useState(channel.name);
  const [topic, setTopic] = useState(channel.topic || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn) => {
    setBusy(true); setErr('');
    try { await fn(); } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal title={`Ajustes de #${channel.name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => onSave({ name, topic })); }}>
        <label>Nombre del canal
          <input autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="hint">Se guardará como <b>#{channelName(name) || '…'}</b></p>
        <label>Tema del canal (opcional)
          <input maxLength={120} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Ej: Dudas de los deberes de Java" />
        </label>
        {err && <div className="alert">{err}</div>}
        <div className="row-end">
          {onDelete && (
            <button type="button" className="btn danger" style={{ marginRight: 'auto' }} disabled={busy}
              onClick={() => run(onDelete)}>Borrar canal</button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={busy || !channelName(name)}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
        {!onDelete && <p className="hint">#general no se puede borrar, pero sí renombrar.</p>}
      </form>
    </Modal>
  );
}

/* ---------- mensajes fijados ---------- */
export function PinnedPanel({ ctx, channel, channelLabel, onClose, onJump }) {
  const [list, setList] = useState(null);
  useEffect(() => {
    getDocs(query(collection(db, ...ctx.base, 'channels', channel, 'messages'), where('pinned', '==', true)))
      .then((s) => setList(s.docs.map((d) => ({ id: d.id, ...d.data(), date: toDate(d.data().createdAt) }))
        .sort((a, b) => (b.pinnedAt?.toMillis?.() || b.date?.getTime() || 0) - (a.pinnedAt?.toMillis?.() || a.date?.getTime() || 0))))
      .catch((e) => { ctx.setErr(e.message); onClose(); });
  }, [channel]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal title={`📌 Fijados en #${channelLabel}`} onClose={onClose}>
      {list === null && <p className="muted">Cargando…</p>}
      {list?.length === 0 && <p className="muted">No hay mensajes fijados. {can(ctx, 'manageMessages') ? 'Pasa el ratón por un mensaje y pulsa 📌.' : ''}</p>}
      <div className="pinned-list">
        {list?.map((m) => (
          <button key={m.id} className="pinned" onClick={() => { onJump(m.id); onClose(); }}>
            <b style={{ color: ctx.colorOf(m.uid, m.color) }}>{m.name}</b>
            <span className="muted"> · {m.date ? `${m.date.toLocaleDateString('es-ES')} ${hhmm(m.date)}` : ''}</span>
            <div className="pinned-text">{m.text || (m.poll ? `📊 ${m.poll.question}` : m.file ? `📎 ${m.file.name}` : m.gif ? 'GIF' : m.sticker ? 'Sticker' : '')}</div>
          </button>
        ))}
      </div>
      <div className="row-end"><button className="btn" onClick={onClose}>Cerrar</button></div>
    </Modal>
  );
}
