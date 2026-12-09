import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { updateDoc } from 'firebase/firestore';

const GLYPH = {
  wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙',
  bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟',
};
const FILES = 'abcdefgh';
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export default function ChessGame({ g, gref, uid, setErr }) {
  const { fen, history = [], last } = g.state;
  const game = useMemo(() => new Chess(fen), [fen]);
  const mine = g.playerIds.indexOf(uid); // 0 = blancas, 1 = negras
  const color = mine === 0 ? 'w' : mine === 1 ? 'b' : null;
  const myTurn = g.status === 'active' && color === game.turn();
  const [sel, setSel] = useState(null);
  const [promo, setPromo] = useState(null); // { from, to }
  const flipped = color === 'b';

  const targets = useMemo(() => (sel ? game.moves({ square: sel, verbose: true }) : []), [sel, game]);
  const board = game.board();

  async function doMove(from, to, promotion) {
    const c = new Chess(fen);
    let mv;
    try { mv = c.move({ from, to, promotion }); } catch { return; }
    if (!mv) return;
    setSel(null); setPromo(null);
    const end = c.isCheckmate() ? { status: 'done', winner: uid }
      : c.isDraw() || c.isStalemate() || c.isThreefoldRepetition() || c.isInsufficientMaterial() ? { status: 'done', winner: 'draw' } : {};
    try {
      await updateDoc(gref, { state: { fen: c.fen(), history: [...history, mv.san], last: { from, to } }, ...end });
    } catch (e) { setErr(e.message); }
  }

  function click(sq) {
    if (!myTurn) return;
    const piece = game.get(sq);
    if (sel) {
      const t = targets.filter((m) => m.to === sq);
      if (t.length) {
        if (t.some((m) => m.promotion)) setPromo({ from: sel, to: sq });
        else doMove(sel, sq);
        return;
      }
    }
    setSel(piece && piece.color === color ? sq : null);
  }

  async function resign() {
    if (!confirm('¿Rendirte?')) return;
    try { await updateDoc(gref, { status: 'done', winner: g.playerIds[1 - mine] }); } catch (e) { setErr(e.message); }
  }

  // piezas capturadas (comparando con el material inicial)
  const captured = { w: [], b: [] };
  const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  for (const c of ['w', 'b']) {
    const count = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    board.flat().forEach((p) => { if (p && p.color === c && p.type !== 'k') count[p.type]++; });
    for (const t of Object.keys(start)) for (let i = count[t]; i < start[t]; i++) captured[c].push(t);
  }
  const material = (c) => captured[c === 'w' ? 'b' : 'w'].reduce((s, t) => s + VALUE[t], 0);
  const diff = material('w') - material('b');

  const names = g.players.map((p) => p.name);
  let msg;
  if (g.status === 'done') msg = g.winner === 'draw' ? '🤝 Tablas' : `🏆 ¡Ha ganado ${g.players.find((p) => p.uid === g.winner)?.name}!${game.isCheckmate() ? ' (jaque mate)' : ''}`;
  else if (myTurn) msg = game.inCheck() ? '⚠️ ¡Estás en jaque! Te toca.' : '¡Te toca mover!';
  else msg = `Turno de ${names[game.turn() === 'w' ? 0 : 1]}${game.inCheck() ? ' (en jaque)' : ''}`;

  const rows = flipped ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
  const cols = flipped ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
  const sideRow = (c) => (
    <div className="chess-side">
      <b>{c === 'w' ? '⚪' : '⚫'} {names[c === 'w' ? 0 : 1]}</b>
      <span className="chess-captured">{captured[c === 'w' ? 'b' : 'w'].map((t, i) => <span key={i}>{GLYPH[(c === 'w' ? 'b' : 'w') + t]}</span>)}</span>
      {(c === 'w' ? diff : -diff) > 0 && <small>+{c === 'w' ? diff : -diff}</small>}
    </div>
  );

  return (
    <div className="chess-wrap">
      <div className="chess-main">
        {sideRow(flipped ? 'w' : 'b')}
        <div className="chess-board">
          {rows.map((r) => cols.map((c) => {
            const sq = FILES[c] + (8 - r);
            const p = board[r][c];
            const dark = (r + c) % 2 === 1;
            const isTarget = targets.some((m) => m.to === sq);
            const isLast = last && (last.from === sq || last.to === sq);
            const inCheck = p && p.type === 'k' && p.color === game.turn() && game.inCheck();
            return (
              <div key={sq} data-sq={sq} className={`chess-sq ${dark ? 'dark' : 'light'} ${sel === sq ? 'sel' : ''} ${isLast ? 'last' : ''} ${inCheck ? 'check' : ''}`}
                onClick={() => click(sq)}>
                {p && <span className={`chess-piece ${p.color}`}>{GLYPH[p.color + p.type]}</span>}
                {isTarget && <span className={p ? 'chess-capture' : 'chess-dot'} />}
                {c === (flipped ? 7 : 0) && <span className="chess-coord r">{8 - r}</span>}
                {r === (flipped ? 0 : 7) && <span className="chess-coord f">{FILES[c]}</span>}
              </div>
            );
          }))}
        </div>
        {sideRow(flipped ? 'b' : 'w')}
      </div>
      <div className="chess-panel">
        <div className={`c4-msg ${myTurn ? 'go' : ''}`}>{msg}</div>
        {promo && (
          <div className="chess-promo">
            <span>Coronar en:</span>
            {['q', 'r', 'b', 'n'].map((t) => (
              <button key={t} onClick={() => doMove(promo.from, promo.to, t)}>{GLYPH[color + t]}</button>
            ))}
          </div>
        )}
        <div className="chess-moves">
          {history.length === 0 && <span className="muted">Aún no hay movimientos.</span>}
          {Array.from({ length: Math.ceil(history.length / 2) }, (_, i) => (
            <div key={i}><span className="muted">{i + 1}.</span> {history[i * 2]} {history[i * 2 + 1] || ''}</div>
          ))}
        </div>
        {mine >= 0 && g.status === 'active' && <button className="btn small ghost danger" onClick={resign}>🏳️ Rendirse</button>}
      </div>
    </div>
  );
}
