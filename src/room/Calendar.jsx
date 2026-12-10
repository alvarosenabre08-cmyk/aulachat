import { useEffect, useMemo, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { db } from '../firebase';
import { Modal } from '../ui';
import { can } from '../lib/perms';

/* Canal de tipo calendario: exámenes, entregas y otros eventos de la clase.
   Cada evento: channels/{canal}/events/{id} = { title, type, subject, day: 'AAAA-MM-DD', time, notes, uid, name, createdAt } */

export const EV_TYPES = {
  examen: { label: 'Examen', icon: '📝', color: '#e5484d' },
  entrega: { label: 'Entrega', icon: '📤', color: '#f5a524' },
  evento: { label: 'Evento', icon: '🎉', color: '#4f7cff' },
};
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const todayKey = () => dayKey(new Date());
export const addDays = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return dayKey(d); };
export const daysUntil = (k) => Math.round((fromKey(k) - fromKey(todayKey())) / 86400000);

export function whenLabel(k) {
  const n = daysUntil(k);
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  if (n > 1) return `En ${n} días`;
  return `Hace ${-n} días`;
}
export function longDay(k) {
  const d = fromKey(k);
  const s = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* Eventos próximos (hoy … +7 días) de un canal calendario: para el aviso y el contador de la barra lateral */
export function useUpcoming(base, channelId) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!channelId) return undefined;
    const t = todayKey();
    return onSnapshot(
      query(collection(db, ...base, 'channels', channelId, 'events'), where('day', '>=', t), where('day', '<=', addDays(t, 7)), orderBy('day'), limit(30)),
      (s) => setList(s.docs.map((d) => ({ id: d.id, channel: channelId, ...d.data() }))),
      () => setList([]),
    );
  }, [base, channelId]);
  return list;
}

export default function CalendarView({ ctx, channel }) {
  const [events, setEvents] = useState(null);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selected, setSelected] = useState(null); // día marcado en el mes
  const [editing, setEditing] = useState(null); // null | {} nuevo | evento
  const [showPast, setShowPast] = useState(false);
  const col = collection(db, ...ctx.base, 'channels', channel.id, 'events');

  useEffect(() => {
    setEvents(null);
    return onSnapshot(query(col, orderBy('day'), limit(400)),
      (s) => setEvents(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.day + (a.time || '99')).localeCompare(b.day + (b.time || '99')))),
      (e) => { ctx.setErr(e.message); setEvents([]); });
  }, [channel.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const byDay = useMemo(() => {
    const m = {};
    for (const e of events || []) (m[e.day] ||= []).push(e);
    return m;
  }, [events]);

  const today = todayKey();
  const upcoming = (events || []).filter((e) => e.day >= today && (!selected || e.day === selected));
  const past = (events || []).filter((e) => e.day < today && (!selected || e.day === selected)).reverse();
  const canEdit = (e) => e.uid === ctx.user.uid || can(ctx, 'manageChannels') || can(ctx, 'manageMessages');

  // cuadrícula del mes (empieza en lunes)
  const cells = [];
  const first = (month.getDay() + 6) % 7;
  const daysIn = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  for (let i = 0; i < first; i++) cells.push(null);
  for (let d = 1; d <= daysIn; d++) cells.push(dayKey(new Date(month.getFullYear(), month.getMonth(), d)));
  while (cells.length % 7) cells.push(null);

  async function save(v) {
    const data = {
      title: v.title.trim().slice(0, 80), type: v.type, subject: v.subject.trim().slice(0, 40),
      day: v.day, time: v.time || '', notes: v.notes.trim().slice(0, 300),
    };
    if (v.id) await updateDoc(doc(col, v.id), data);
    else {
      await addDoc(col, { ...data, uid: ctx.user.uid, name: ctx.profile.name.slice(0, 24), createdAt: serverTimestamp() });
      ctx.bumpActivity(channel.id);
    }
    setEditing(null);
  }
  async function remove(e) {
    if (!confirm(`¿Borrar "${e.title}" del calendario?`)) return;
    try { await deleteDoc(doc(col, e.id)); setEditing(null); } catch (x) { ctx.setErr(x.message); }
  }

  const card = (e) => {
    const t = EV_TYPES[e.type] || EV_TYPES.evento;
    const n = daysUntil(e.day);
    return (
      <button key={e.id} className={`cal-ev ${n < 0 ? 'past' : ''}`} style={{ '--evc': t.color }} onClick={() => setEditing(e)}>
        <span className="cal-ev-icon">{t.icon}</span>
        <span className="cal-ev-main">
          <b>{e.title}</b>
          <small>{t.label}{e.subject ? ` · ${e.subject}` : ''}{e.time ? ` · ${e.time}` : ''}</small>
          {e.notes && <small className="cal-ev-notes">{e.notes}</small>}
        </span>
        <span className={`cal-when ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : ''}`}>{whenLabel(e.day)}</span>
      </button>
    );
  };

  const groups = (list) => {
    const out = [];
    for (const e of list) {
      if (!out.length || out.at(-1).day !== e.day) out.push({ day: e.day, list: [] });
      out.at(-1).list.push(e);
    }
    return out;
  };

  return (
    <div className="cal">
      <div className="cal-month">
        <div className="cal-month-head">
          <button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} title="Mes anterior">‹</button>
          <b>{MONTHS[month.getMonth()]} {month.getFullYear()}</b>
          <button className="icon-btn" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} title="Mes siguiente">›</button>
        </div>
        <div className="cal-grid">
          {WEEK.map((w) => <span key={w} className="cal-wd">{w}</span>)}
          {cells.map((k, i) => (k ? (
            <button key={k} className={`cal-day ${k === today ? 'today' : ''} ${k === selected ? 'sel' : ''} ${k < today ? 'gone' : ''}`}
              onClick={() => setSelected(selected === k ? null : k)} onDoubleClick={() => setEditing({ day: k })}
              title={byDay[k] ? byDay[k].map((e) => e.title).join('\n') : 'Doble click para añadir'}>
              <span>{Number(k.slice(8))}</span>
              {byDay[k] && <span className="cal-dots">{byDay[k].slice(0, 3).map((e) => <i key={e.id} style={{ background: (EV_TYPES[e.type] || EV_TYPES.evento).color }} />)}</span>}
            </button>
          ) : <span key={`x${i}`} />))}
        </div>
        <div className="cal-legend">
          {Object.values(EV_TYPES).map((t) => <span key={t.label}><i style={{ background: t.color }} /> {t.label}</span>)}
        </div>
        <button className="btn cal-add" onClick={() => setEditing({ day: selected && selected >= today ? selected : today })}>＋ Añadir al calendario</button>
      </div>

      <div className="cal-list">
        <div className="cal-list-head">
          <h3>{selected ? longDay(selected) : 'Próximamente'}</h3>
          {selected && <button className="btn small ghost" onClick={() => setSelected(null)}>Ver todo</button>}
        </div>
        {events === null && <p className="muted">Cargando…</p>}
        {events && upcoming.length === 0 && (
          <p className="muted cal-empty">{selected ? 'Nada este día.' : 'No hay nada apuntado. ¡Añade el próximo examen o entrega!'}</p>
        )}
        {groups(upcoming).map((g) => (
          <div key={g.day} className="cal-group">
            {!selected && <div className="cal-group-day">{longDay(g.day)}</div>}
            {g.list.map(card)}
          </div>
        ))}
        {past.length > 0 && (
          <>
            <button className="cal-past-toggle" onClick={() => setShowPast(!showPast)}>{showPast ? '▾' : '▸'} Pasados ({past.length})</button>
            {showPast && groups(past).map((g) => (
              <div key={g.day} className="cal-group">
                <div className="cal-group-day">{longDay(g.day)}</div>
                {g.list.map(card)}
              </div>
            ))}
          </>
        )}
      </div>

      {editing && (
        <EventModal ev={editing} canEdit={!editing.id || canEdit(editing)} onClose={() => setEditing(null)} onSave={save}
          onDelete={editing.id && canEdit(editing) ? () => remove(editing) : null} />
      )}
    </div>
  );
}

function EventModal({ ev, canEdit, onClose, onSave, onDelete }) {
  const [v, setV] = useState({ title: '', type: 'examen', subject: '', time: '', notes: '', ...ev, day: ev.day || todayKey() });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const readOnly = !canEdit;
  return (
    <Modal title={ev.id ? (readOnly ? `${(EV_TYPES[v.type] || EV_TYPES.evento).icon} ${v.title}` : 'Editar evento') : 'Añadir al calendario'} onClose={onClose}>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (readOnly || !v.title.trim() || !v.day) return;
        setBusy(true); setErr('');
        try { await onSave(v); } catch (x) { setErr(x.message); setBusy(false); }
      }}>
        <div className="cal-types">
          {Object.entries(EV_TYPES).map(([k, t]) => (
            <button type="button" key={k} disabled={readOnly} className={v.type === k ? 'active' : ''} style={{ '--evc': t.color }} onClick={() => setV({ ...v, type: k })}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>
        <label>Título
          <input autoFocus={!readOnly} readOnly={readOnly} maxLength={80} value={v.title} onChange={set('title')} placeholder="Ej: Examen tema 4" />
        </label>
        <label>Asignatura (opcional)
          <input readOnly={readOnly} maxLength={40} value={v.subject} onChange={set('subject')} placeholder="Ej: Programación" />
        </label>
        <div className="cal-row">
          <label>Día
            <input type="date" readOnly={readOnly} value={v.day} onChange={set('day')} required />
          </label>
          <label>Hora (opcional)
            <input type="time" readOnly={readOnly} value={v.time} onChange={set('time')} />
          </label>
        </div>
        <label>Notas (opcional)
          <textarea className="cal-notes" readOnly={readOnly} maxLength={300} value={v.notes} onChange={set('notes')} placeholder="Ej: entra hasta el tema 4, se puede llevar calculadora" />
        </label>
        {ev.id && <p className="hint">Añadido por {ev.name || 'alguien'} · {whenLabel(v.day)}</p>}
        {err && <div className="alert">{err}</div>}
        <div className="row-end">
          {onDelete && <button type="button" className="btn ghost danger" onClick={onDelete}>Borrar</button>}
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onClose}>{readOnly ? 'Cerrar' : 'Cancelar'}</button>
          {!readOnly && <button className="btn" disabled={busy || !v.title.trim() || !v.day}>{busy ? 'Guardando…' : 'Guardar'}</button>}
        </div>
      </form>
    </Modal>
  );
}
