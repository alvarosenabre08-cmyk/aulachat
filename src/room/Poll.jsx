import { useEffect, useState } from 'react';
import { deleteField, FieldPath, Timestamp, updateDoc } from 'firebase/firestore';
import { Modal } from '../ui';

const DURATIONS = [
  { label: '1 hora', ms: 3600e3 },
  { label: '4 horas', ms: 4 * 3600e3 },
  { label: '1 día', ms: 24 * 3600e3 },
  { label: '3 días', ms: 3 * 24 * 3600e3 },
  { label: '1 semana', ms: 7 * 24 * 3600e3 },
  { label: 'Sin límite', ms: 0 },
];

function timeLeft(ms) {
  if (ms <= 0) return 'Finalizada';
  const m = Math.ceil(ms / 60e3);
  if (m < 60) return `Quedan ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `Quedan ${h} h`;
  return `Quedan ${Math.round(h / 24)} días`;
}

/* ---------- crear encuesta ---------- */
export function PollModal({ onClose, onCreate }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [multi, setMulti] = useState(false);
  const [duration, setDuration] = useState(DURATIONS[2].ms);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const clean = options.map((o) => o.trim()).filter(Boolean);
  const ok = question.trim() && clean.length >= 2;

  const setOpt = (i, v) => setOptions((o) => o.map((x, j) => (j === i ? v : x)));

  async function submit(e) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true); setErr('');
    try {
      await onCreate({
        question: question.trim().slice(0, 200),
        options: clean.map((o) => o.slice(0, 80)),
        multi,
        endsAt: duration ? Timestamp.fromMillis(Date.now() + duration) : null,
        closed: false,
      });
      onClose();
    } catch (x) { setErr(x.message); setBusy(false); }
  }

  return (
    <Modal title="📊 Crear encuesta" onClose={onClose}>
      <form onSubmit={submit}>
        <label>Pregunta
          <input autoFocus maxLength={200} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="¿Qué quieres preguntar?" />
        </label>
        <label>Respuestas</label>
        {options.map((o, i) => (
          <div key={i} className="poll-opt-in">
            <input maxLength={80} value={o} onChange={(e) => setOpt(i, e.target.value)} placeholder={`Respuesta ${i + 1}`} />
            {options.length > 2 && (
              <button type="button" className="icon-btn" onClick={() => setOptions((x) => x.filter((_, j) => j !== i))} title="Quitar">✕</button>
            )}
          </div>
        ))}
        {options.length < 10 && (
          <button type="button" className="btn small ghost" onClick={() => setOptions((x) => [...x, ''])}>+ Añadir respuesta</button>
        )}
        <div className="row-start poll-settings">
          <label className="check"><input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} /> Permitir varias respuestas</label>
          <select value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
            {DURATIONS.map((d) => <option key={d.label} value={d.ms}>Duración: {d.label}</option>)}
          </select>
        </div>
        {err && <div className="alert">{err}</div>}
        <div className="row-end">
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn" disabled={!ok || busy}>{busy ? 'Publicando…' : 'Publicar encuesta'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ---------- ver y votar ---------- */
export function PollView({ m, msgRef, ctx, canClose }) {
  const poll = m.poll;
  const uid = ctx.user.uid;
  const votes = m.votes || {}; // { uid: [índices] }
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);

  const endsMs = poll.endsAt?.toMillis?.() || 0;
  const ended = poll.closed || (endsMs && now >= endsMs);
  const mine = votes[uid] || [];
  const counts = poll.options.map((_, i) => Object.values(votes).filter((v) => v.includes(i)).length);
  const voters = Object.keys(votes).filter((u) => votes[u]?.length).length;
  const max = Math.max(0, ...counts);
  const showResults = ended || mine.length > 0;

  async function vote(i) {
    if (ended) return;
    let next;
    if (poll.multi) next = mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i].sort();
    else next = mine.includes(i) ? [] : [i];
    try { await updateDoc(msgRef, new FieldPath('votes', uid), next.length ? next : deleteField()); }
    catch (e) { ctx.setErr(e.message); }
  }

  async function close() {
    if (!confirm('¿Terminar la encuesta ya? Nadie más podrá votar.')) return;
    try { await updateDoc(msgRef, new FieldPath('poll', 'closed'), true); } catch (e) { ctx.setErr(e.message); }
  }

  return (
    <div className="poll">
      <div className="poll-q">{poll.question}</div>
      <div className="poll-hint muted">{ended ? 'Encuesta finalizada' : poll.multi ? 'Elige una o varias respuestas' : 'Elige una respuesta'}</div>
      {poll.options.map((opt, i) => {
        const pct = voters ? Math.round((counts[i] / voters) * 100) : 0;
        const names = Object.keys(votes).filter((u) => votes[u]?.includes(i)).map((u) => ctx.members[u]?.name || 'alguien');
        return (
          <button key={i} className={`poll-opt ${mine.includes(i) ? 'voted' : ''} ${ended && counts[i] === max && max > 0 ? 'winner' : ''}`}
            disabled={!!ended} onClick={() => vote(i)} title={names.length ? names.join(', ') : 'Sin votos'}>
            {showResults && <span className="poll-fill" style={{ width: `${pct}%` }} />}
            <span className={`poll-check ${poll.multi ? 'sq' : ''}`}>{mine.includes(i) ? '✓' : ''}</span>
            <span className="poll-label">{opt}</span>
            {showResults && <span className="poll-pct">{counts[i]} · {pct}%</span>}
            {ended && counts[i] === max && max > 0 && <span>🏆</span>}
          </button>
        );
      })}
      <div className="poll-foot muted">
        <span>{voters} voto{voters === 1 ? '' : 's'}</span>
        <span>·</span>
        <span>{poll.closed ? 'Finalizada' : endsMs ? timeLeft(endsMs - now) : 'Sin límite de tiempo'}</span>
        {!showResults && <span>· vota para ver los resultados</span>}
        {canClose && !ended && <button className="btn small ghost" onClick={close}>Terminar encuesta</button>}
      </div>
    </div>
  );
}
