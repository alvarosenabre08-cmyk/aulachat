import { useEffect, useRef, useState } from 'react';
import { collection, doc, getDoc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { PlayersBar } from '../GameView';

const SHAPES = ['▲', '◆', '●', '■'];

/* Quiz tipo Kahoot. El presentador (quien lo crea) tiene las preguntas en su zona
   privada y las va publicando una a una; la respuesta correcta solo se publica al corregir. */
export default function Quiz({ g, gref, base, gid, uid, setErr }) {
  const st = g.state;
  const isHost = uid === g.host.uid;
  const players = g.players.filter((p) => p.uid !== g.host.uid);
  const amPlayer = g.playerIds.includes(uid) && !isHost;
  const [questions, setQuestions] = useState(null); // solo el presentador
  const [answers, setAnswers] = useState([]);
  const [now, setNow] = useState(Date.now());
  const [picked, setPicked] = useState(null);
  const t0 = useRef(Date.now());
  const revealing = useRef(false);

  useEffect(() => {
    if (!isHost) return;
    getDoc(doc(db, 'users', uid, 'private', `quiz_${gid}`)).then((s) => setQuestions(s.exists() ? s.data().questions : [])).catch((e) => setErr(e.message));
  }, [isHost]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => onSnapshot(collection(db, ...base, 'games', gid, 'answers'),
    (s) => setAnswers(s.docs.map((d) => d.data())), () => {}), [gid]); // eslint-disable-line react-hooks/exhaustive-deps

  // reloj: empieza a contar cuando llega cada pregunta
  useEffect(() => { t0.current = Date.now(); setPicked(null); revealing.current = false; }, [st.q, st.phase]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, []);

  const q = st.question;
  const timeMs = (q?.time || 20) * 1000;
  const left = Math.max(0, timeMs - (now - t0.current));
  const qAnswers = answers.filter((a) => a.q === st.q);
  const myAnswer = qAnswers.find((a) => a.uid === uid);

  async function publish(i) {
    const qq = questions[i];
    await updateDoc(gref, {
      status: 'active',
      state: { ...st, phase: 'question', q: i, question: { text: qq.text, options: qq.options, time: qq.time }, correct: -1, stats: [], gained: {} },
    });
  }

  async function reveal() {
    if (revealing.current || !questions) return;
    revealing.current = true;
    const qq = questions[st.q];
    const stats = qq.options.map((_, i) => qAnswers.filter((a) => a.choice === i).length);
    const scores = { ...st.scores };
    const gained = {};
    for (const a of qAnswers) {
      if (a.uid === g.host.uid) continue;
      const pts = a.choice === qq.correct ? Math.round(500 + 500 * Math.max(0, 1 - a.ms / (qq.time * 1000))) : 0;
      gained[a.uid] = pts;
      scores[a.uid] = (scores[a.uid] || 0) + pts;
    }
    try { await updateDoc(gref, { state: { ...st, phase: 'reveal', correct: qq.correct, stats, scores, gained } }); }
    catch (e) { setErr(e.message); revealing.current = false; }
  }

  async function finish() {
    const top = Object.entries(st.scores).sort((a, b) => b[1] - a[1])[0];
    try { await updateDoc(gref, { status: 'done', winner: top ? top[0] : '', state: { ...st, phase: 'end' } }); } catch (e) { setErr(e.message); }
  }

  // el presentador corrige solo cuando se acaba el tiempo o han respondido todos
  useEffect(() => {
    if (!isHost || st.phase !== 'question' || !questions) return;
    const all = players.length > 0 && players.every((p) => qAnswers.some((a) => a.uid === p.uid));
    if (all || left <= 0) reveal();
  }, [now, answers.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function answer(i) {
    if (!amPlayer || myAnswer || picked !== null || left <= 0) return;
    setPicked(i);
    try {
      await setDoc(doc(db, ...base, 'games', gid, 'answers', `${uid}_${st.q}`), { uid, q: st.q, choice: i, ms: Math.round(now - t0.current) });
    } catch (e) { setErr(e.message); setPicked(null); }
  }

  const ranking = [...players].sort((a, b) => (st.scores[b.uid] || 0) - (st.scores[a.uid] || 0));

  /* ---------- pantallas ---------- */
  if (st.phase === 'lobby') {
    return (
      <div className="game-center">
        <h2>❓ {st.title}</h2>
        <p className="muted">{st.total} preguntas · Presenta <b>{g.host.name}</b></p>
        <div className="lobby-players">
          {players.length === 0 && <span className="muted">Aún no se ha unido nadie. Que pulsen "Unirse" en el chat.</span>}
          {players.map((p) => <span key={p.uid} className="lobby-chip">{p.name}</span>)}
        </div>
        {isHost
          ? <button className="btn big" disabled={!players.length || !questions?.length} onClick={() => publish(0).catch((e) => setErr(e.message))}>▶ Empezar ({players.length} jugadores)</button>
          : <p className="muted">Esperando a que {g.host.name} empiece…</p>}
      </div>
    );
  }

  if (st.phase === 'end') {
    return (
      <div className="game-center">
        <h2>🏆 Resultados</h2>
        <div className="podium">
          {ranking.slice(0, 3).map((p, i) => (
            <div key={p.uid} className={`podium-place p${i + 1}`}>
              <div className="podium-medal">{['🥇', '🥈', '🥉'][i]}</div>
              <b>{p.name}</b>
              <span>{st.scores[p.uid] || 0} pts</span>
            </div>
          ))}
        </div>
        <PlayersBar g={{ ...g, players }} uid={uid} scores={st.scores} />
      </div>
    );
  }

  const showCorrect = st.phase === 'reveal';
  return (
    <div className="quiz">
      <div className="quiz-top">
        <span className="muted">Pregunta {st.q + 1} de {st.total}</span>
        {st.phase === 'question' && <span className="quiz-timer">{Math.ceil(left / 1000)}</span>}
        <span className="muted">{qAnswers.filter((a) => a.uid !== g.host.uid).length}/{players.length} respuestas</span>
      </div>
      {st.phase === 'question' && <div className="quiz-bar"><span style={{ width: `${(left / timeMs) * 100}%` }} /></div>}
      <div className="quiz-question">{q?.text}</div>
      <div className="quiz-answers">
        {q?.options.map((o, i) => {
          const chosen = (myAnswer?.choice ?? picked) === i;
          return (
            <button key={i} className={`quiz-ans c${i} ${chosen ? 'chosen' : ''} ${showCorrect ? (i === st.correct ? 'right' : 'wrong') : ''}`}
              disabled={!amPlayer || !!myAnswer || picked !== null || st.phase !== 'question'} onClick={() => answer(i)}>
              <span className="quiz-shape">{SHAPES[i]}</span>
              <span className="quiz-text">{o}</span>
              {showCorrect && <span className="quiz-count">{st.stats?.[i] || 0}</span>}
              {showCorrect && i === st.correct && <span>✔</span>}
            </button>
          );
        })}
      </div>
      <div className="quiz-foot">
        {st.phase === 'question' && amPlayer && (myAnswer || picked !== null) && <span>✅ ¡Respuesta enviada! Espera a los demás…</span>}
        {st.phase === 'question' && !amPlayer && !isHost && <span className="muted">👀 Estás mirando.</span>}
        {st.phase === 'question' && isHost && <button className="btn small ghost" onClick={reveal}>Corregir ya</button>}
        {showCorrect && amPlayer && (
          <span className={st.gained?.[uid] ? 'quiz-ok' : 'quiz-ko'}>
            {st.gained?.[uid] ? `¡Correcto! +${st.gained[uid]} puntos` : myAnswer ? '¡Fallaste!' : 'No has respondido'}
          </span>
        )}
        {showCorrect && isHost && (st.q + 1 < st.total
          ? <button className="btn" onClick={() => publish(st.q + 1).catch((e) => setErr(e.message))}>Siguiente pregunta ▶</button>
          : <button className="btn" onClick={finish}>🏆 Ver resultados</button>)}
      </div>
      {showCorrect && <PlayersBar g={{ ...g, players: ranking.slice(0, 8) }} uid={uid} scores={st.scores} />}
    </div>
  );
}
