import { Chess } from '../chess/vendor/chess.js';

const PIECE = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 };
const center = (square) => 7 - Math.abs(square.charCodeAt(0) - 100.5) - Math.abs(Number(square[1]) - 4.5);

export function chooseAction(view, rng) {
  if (view.canClaimDraw) return { type: 'claimDraw' };
  const chess = new Chess(view.fen);
  let best = null;
  let bestScore = -Infinity;
  // A shallow opponent: favor captures, development and checks, but notice immediate replies.
  const moves = chess.moves({ verbose: true });
  for (const move of moves) {
    if (move.san.endsWith('#')) return { type: 'move', from: move.from, to: move.to, promotion: move.promotion };
    const { captured, promotion, piece, to, from, san } = move;
    const reply = new Chess(move.after);
    let risk = 0;
    // No need to build SAN for reply moves just to tell whether the moved piece is attacked.
    const enemy = reply.turn();
    const attackers = reply.attackers(to, enemy);
    if (piece !== 'k' && attackers.length) {
      const defended = reply.isAttacked(to, view.you.color);
      const cheapest = Math.min(...attackers.map((square) => PIECE[reply.get(square).type] || 10));
      risk = Math.max(0, PIECE[promotion ?? piece] - (defended ? cheapest : 0));
    }
    const score = (PIECE[captured] ?? 0) + (promotion ? PIECE[promotion] - 1 : 0) - risk * 0.95
      + (san.endsWith('+') ? 0.25 : 0) + (san.startsWith('O-O') ? 0.65 : 0)
      + (piece === 'n' || piece === 'p' || piece === 'b' ? (center(to) - center(from)) * 0.12 : 0)
      + rng() * 0.65;
    if (score > bestScore) { best = { type: 'move', from, to, promotion }; bestScore = score; }
  }
  return best;
}
