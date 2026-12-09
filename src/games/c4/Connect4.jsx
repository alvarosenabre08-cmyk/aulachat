import { updateDoc } from 'firebase/firestore';

const COLS = 7;
const ROWS = 6;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

// Devuelve las 4 (o más) casillas ganadoras que pasan por idx, o null
export function winLine(board, idx) {
  const piece = board[idx];
  if (piece === '.') return null;
  const r0 = Math.floor(idx / COLS); const c0 = idx % COLS;
  for (const [dr, dc] of DIRS) {
    const line = [idx];
    for (const s of [1, -1]) {
      let r = r0 + dr * s; let c = c0 + dc * s;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r * COLS + c] === piece) {
        line.push(r * COLS + c); r += dr * s; c += dc * s;
      }
    }
    if (line.length >= 4) return line;
  }
  return null;
}

export function dropRow(board, col) {
  for (let r = ROWS - 1; r >= 0; r--) if (board[r * COLS + col] === '.') return r;
  return -1;
}

export default function Connect4({ g, gref, uid, setErr }) {
  const { board, turn, last } = g.state;
  const mine = g.playerIds.indexOf(uid); // 0 = rojo, 1 = amarillo, -1 = espectador
  const myTurn = g.status === 'active' && mine === turn;
  const line = last >= 0 ? winLine(board, last) : null;
  const pieces = ['r', 'y'];

  async function drop(col) {
    if (!myTurn) return;
    const r = dropRow(board, col);
    if (r < 0) return;
    const idx = r * COLS + col;
    const nb = board.slice(0, idx) + pieces[mine] + board.slice(idx + 1);
    const won = winLine(nb, idx);
    const full = !nb.includes('.');
    try {
      await updateDoc(gref, {
        state: { board: nb, turn: 1 - turn, last: idx },
        ...(won ? { status: 'done', winner: uid } : full ? { status: 'done', winner: 'draw' } : {}),
      });
    } catch (e) { setErr(e.message); }
  }

  async function resign() {
    if (!confirm('¿Rendirte?')) return;
    try { await updateDoc(gref, { status: 'done', winner: g.playerIds[1 - mine] }); } catch (e) { setErr(e.message); }
  }

  const names = g.players.map((p) => p.name);
  let msg;
  if (g.status === 'done') msg = g.winner === 'draw' ? '🤝 ¡Empate!' : `🏆 ¡Ha ganado ${g.players.find((p) => p.uid === g.winner)?.name}!`;
  else if (myTurn) msg = '¡Te toca! Elige una columna.';
  else msg = `Turno de ${names[turn]}`;

  return (
    <div className="c4-wrap">
      <div className="c4-players">
        {names.map((n, i) => (
          <span key={i} className={`c4-player ${turn === i && g.status === 'active' ? 'on' : ''}`}><i className={`c4-dot ${pieces[i]}`} /> {n}</span>
        ))}
      </div>
      <div className={`c4-msg ${myTurn ? 'go' : ''}`}>{msg}</div>
      <div className={`c4-board ${myTurn ? 'can' : ''}`}>
        {Array.from({ length: COLS }, (_, c) => (
          <div key={c} className="c4-col" onClick={() => drop(c)}>
            {Array.from({ length: ROWS }, (__, r) => {
              const idx = r * COLS + c;
              const p = board[idx];
              return (
                <div key={r} className="c4-cell">
                  {p !== '.' && <i className={`c4-dot ${p} ${idx === last ? 'last' : ''} ${line?.includes(idx) ? 'win' : ''}`} />}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {mine >= 0 && g.status === 'active' && <button className="btn small ghost danger" onClick={resign}>🏳️ Rendirse</button>}
    </div>
  );
}
