import { useEffect, useState } from 'react';
import { collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Modal } from '../ui';
import { BATTLE_MODES, FORMATS, MOVE_MODES, randomSeed } from './pokemon/formats';
import { GAMES } from './registry';
import { startOpenFront } from './OpenFront';

const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const emptyQ = () => ({ text: '', options: ['', '', '', ''], correct: 0, time: 20 });

/* Menú del botón 🎮 */
export function GameMenu({ ctx, onClose, post }) {
  const [view, setView] = useState('list'); // list | pokemon | quiz | draw
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const me = { uid: ctx.user.uid, name: ctx.profile.name.slice(0, 24) };

  async function run(fn) {
    setBusy(true); setErr('');
    try { await fn(); onClose(); } catch (e) { setErr(e.message); setBusy(false); }
  }

  async function createGame(type, state) {
    const ref = doc(collection(db, ...ctx.base, 'games'));
    await setDoc(ref, {
      type, host: me, players: [me], playerIds: [me.uid], max: GAMES[type].max,
      status: 'open', state, winner: '', createdAt: serverTimestamp(),
    });
    await post({ game: { id: ref.id, type } });
    return ref;
  }

  /* ---- Pokémon ---- */
  const [battleMode, setBattleMode] = useState('single');
  const [format, setFormat] = useState(FORMATS[0].id);
  const [moveMode, setMoveMode] = useState('');
  const modeFormats = BATTLE_MODES.find((m) => m.id === battleMode).formats;
  const pickMode = (m) => { setBattleMode(m); setFormat(BATTLE_MODES.find((x) => x.id === m).formats[0].id); };
  const createPokemon = () => run(async () => {
    const ref = doc(collection(db, ...ctx.base, 'battles'));
    const fmt = moveMode ? `${format}@${moveMode}` : format;
    const four = battleMode === 'multi';
    await setDoc(ref, {
      format: fmt, seed: randomSeed(), t1: randomSeed(), t2: randomSeed(),
      ...(four ? { t3: randomSeed(), t4: randomSeed(), p3: null, p4: null } : {}),
      p1: me, p2: null, status: 'open', winner: '', forfeit: '', createdAt: serverTimestamp(),
    });
    await post({ battle: { id: ref.id, format: fmt } });
  });

  /* ---- Dibuja y adivina ---- */
  const [rounds, setRounds] = useState(2);
  const [drawTime, setDrawTime] = useState(80);

  /* ---- Quiz ---- */
  const [title, setTitle] = useState('');
  const [questions, setQuestions] = useState([emptyQ()]);
  const [saved, setSaved] = useState([]);
  useEffect(() => {
    if (view !== 'quiz') return;
    getDoc(doc(db, 'users', ctx.user.uid, 'private', 'quizzes')).then((s) => setSaved(s.exists() ? s.data().list || [] : [])).catch(() => {});
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const setQ = (i, patch) => setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const validQs = questions.filter((q) => q.text.trim() && q.options.filter((o) => o.trim()).length >= 2 && q.options[q.correct]?.trim());

  const createQuiz = () => run(async () => {
    const qs = validQs.map((q) => {
      // quitar respuestas vacías y recolocar la correcta
      const opts = q.options.map((o, i) => ({ o: o.trim(), i })).filter((x) => x.o);
      return { text: q.text.trim(), options: opts.map((x) => x.o), correct: opts.findIndex((x) => x.i === q.correct), time: q.time };
    });
    const t = title.trim() || 'Quiz';
    const list = [{ title: t, questions: qs }, ...saved.filter((s) => s.title !== t)].slice(0, 20);
    await setDoc(doc(db, 'users', ctx.user.uid, 'private', 'quizzes'), { list }).catch(() => {});
    const ref = doc(collection(db, ...ctx.base, 'games'));
    // las preguntas (con las respuestas correctas) se quedan en tu zona privada; solo se publican al jugar
    await setDoc(doc(db, 'users', ctx.user.uid, 'private', `quiz_${ref.id}`), { questions: qs });
    await setDoc(ref, {
      type: 'quiz', host: me, players: [me], playerIds: [me.uid], max: GAMES.quiz.max,
      status: 'open', state: { title: t.slice(0, 60), total: qs.length, phase: 'lobby', q: -1, scores: {} },
      winner: '', createdAt: serverTimestamp(),
    });
    await post({ game: { id: ref.id, type: 'quiz' } });
  });

  let body;
  if (view === 'list') {
    body = (
      <div className="game-list">
        <button className="game-option" onClick={() => setView('pokemon')}>
          <div className="game-option-icon">⚔️</div>
          <div><div className="perm-name">Pokémon Random Battle</div><div className="hint">Combate 1 contra 1 con equipos aleatorios (simulador de Showdown).</div></div>
        </button>
        <button className="game-option" onClick={() => {
          if (startOpenFront({ ctx, post })) onClose();
          else setErr('Tu navegador ha bloqueado la pestaña de OpenFront. Permite las ventanas emergentes para AulaChat y vuelve a pulsar.');
        }}>
          <div className="game-option-icon">🌍</div>
          <div><div className="perm-name">OpenFront</div><div className="hint">Conquista el mapa contra tus amigos. Se abre el juego con la partida creada y se publica en el canal para que se unan.</div></div>
        </button>
        <button className="game-option" onClick={() => {
          // Tribes Arena vive en public/tribes/ y usa la misma sesión de AulaChat
          const url = `/tribes/index.html?name=${encodeURIComponent(ctx.profile.name.slice(0, 16))}`;
          if (window.open(url, '_blank')) onClose();
          else setErr('Tu navegador ha bloqueado la pestaña de Tribes Arena. Permite las ventanas emergentes para AulaChat y vuelve a pulsar.');
        }}>
          <div className="game-option-icon">🏹</div>
          <div><div className="perm-name">Tribes Arena</div><div className="hint">Combate por equipos en 3D: 1v1, 2v2, 3v3 y salas personalizadas. Se abre en una pestaña nueva.</div></div>
        </button>
        {Object.entries(GAMES).map(([type, g]) => (
          <button key={type} className="game-option" disabled={busy}
            onClick={() => {
              if (type === 'quiz' || type === 'draw') setView(type);
              else if (type === 'haxball') {
                // código de sala del Haxball (empieza por "A" para no chocar con las salas normales)
                const code = `A${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
                run(async () => { await createGame('haxball', { code, name: `Partido de ${me.name}`.slice(0, 40), result: '' }); });
              }
              else run(() => createGame(type, type === 'c4' ? { board: '.'.repeat(42), turn: 0, last: -1 } : { fen: START_FEN, history: [], last: null }));
            }}>
            <div className="game-option-icon">{g.icon}</div>
            <div><div className="perm-name">{g.name}</div><div className="hint">{g.desc} {g.max === 2 ? '· 1 contra 1' : `· hasta ${g.max}`}</div></div>
          </button>
        ))}
      </div>
    );
  } else if (view === 'pokemon') {
    body = (
      <>
        <p className="hint">{battleMode === 'multi'
          ? 'Se juega en parejas: tú y otro contra dos más. Cada uno lleva 3 Pokémon y controla 1 en el campo. Empieza cuando estéis los 4.'
          : 'El primero que acepte el reto es tu rival. El resto de la sala puede mirar.'}</p>
        <select className="game-select" value={battleMode} onChange={(e) => pickMode(e.target.value)}>
          {BATTLE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        <select className="game-select" value={format} onChange={(e) => setFormat(e.target.value)}>
          {modeFormats.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
        <select className="game-select" value={moveMode} onChange={(e) => setMoveMode(e.target.value)}>
          {MOVE_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
        <div className="row-end">
          <button className="btn ghost" onClick={() => setView('list')}>Atrás</button>
          <button className="btn" disabled={busy} onClick={createPokemon}>⚔️ Lanzar reto</button>
        </div>
      </>
    );
  } else if (view === 'draw') {
    body = (
      <>
        <p className="hint">Se abre una sala de espera. Cuando estéis todos, pulsas "Empezar". Cada ronda dibuja una vez cada jugador.</p>
        <div className="row-start">
          <label className="inline-label">Rondas
            <select className="game-select" value={rounds} onChange={(e) => setRounds(Number(e.target.value))}>
              {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="inline-label">Tiempo por dibujo
            <select className="game-select" value={drawTime} onChange={(e) => setDrawTime(Number(e.target.value))}>
              {[60, 80, 100, 120].map((n) => <option key={n} value={n}>{n} s</option>)}
            </select>
          </label>
        </div>
        <div className="row-end">
          <button className="btn ghost" onClick={() => setView('list')}>Atrás</button>
          <button className="btn" disabled={busy} onClick={() => run(() => createGame('draw', { phase: 'lobby', rounds, time: drawTime, scores: {} }))}>🎨 Crear sala</button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        {saved.length > 0 && (
          <div className="row-start">
            <span className="hint">Tus quizzes:</span>
            {saved.map((s) => (
              <button key={s.title} className="btn small ghost" onClick={() => {
                setTitle(s.title);
                setQuestions(s.questions.map((q) => ({ ...q, options: [...q.options, '', '', '', ''].slice(0, 4) })));
              }}>{s.title} ({s.questions.length})</button>
            ))}
          </div>
        )}
        <label>Título<input maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej: Repaso de Java tema 3" /></label>
        <div className="quiz-editor">
          {questions.map((q, i) => (
            <div key={i} className="quiz-q">
              <div className="quiz-q-head">
                <b>Pregunta {i + 1}</b>
                <select value={q.time} onChange={(e) => setQ(i, { time: Number(e.target.value) })}>
                  {[10, 20, 30, 60].map((t) => <option key={t} value={t}>{t} s</option>)}
                </select>
                {questions.length > 1 && <button className="icon-btn" onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))} title="Quitar">✕</button>}
              </div>
              <input maxLength={200} value={q.text} onChange={(e) => setQ(i, { text: e.target.value })} placeholder="Escribe la pregunta" />
              <div className="quiz-opts">
                {q.options.map((o, j) => (
                  <div key={j} className={`quiz-opt-in c${j} ${q.correct === j ? 'ok' : ''}`}>
                    <input type="radio" name={`c${i}`} checked={q.correct === j} onChange={() => setQ(i, { correct: j })} title="Respuesta correcta" />
                    <input maxLength={80} value={o} placeholder={`Respuesta ${j + 1}${j > 1 ? ' (opcional)' : ''}`}
                      onChange={(e) => setQ(i, { options: q.options.map((x, k) => (k === j ? e.target.value : x)) })} />
                  </div>
                ))}
              </div>
            </div>
          ))}
          {questions.length < 50 && <button className="btn small ghost" onClick={() => setQuestions((qs) => [...qs, emptyQ()])}>+ Añadir pregunta</button>}
        </div>
        <p className="hint">Marca con el círculo la respuesta correcta. El quiz se guarda para que puedas reutilizarlo.</p>
        <div className="row-end">
          <button className="btn ghost" onClick={() => setView('list')}>Atrás</button>
          <button className="btn" disabled={busy || !validQs.length} onClick={createQuiz}>❓ Crear quiz ({validQs.length} preguntas)</button>
        </div>
      </>
    );
  }

  return (
    <Modal title={view === 'list' ? '🎮 Juegos' : view === 'quiz' ? '❓ Crear quiz' : view === 'draw' ? '🎨 Dibuja y adivina' : '⚔️ Pokémon Random Battle'} onClose={onClose}>
      {body}
      {err && <div className="alert">{err}</div>}
    </Modal>
  );
}
