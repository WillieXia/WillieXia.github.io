import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../games/chess/engine.js';
import { Chess } from '../games/chess/vendor/chess.js';
import { seeded } from '../games/lib/rng.js';

const P = [{ id: 'w', name: 'White' }, { id: 'b', name: 'Black' }];
const game = (fen, options = { hostColor: 'w', time: 'none' }) => G.createGame(P, options, seeded(1), { fen });

function mv(s, from, to, promotion, now) {
  const pid = G.viewFor(s, 'w').turn === 'w' ? 'w' : 'b';
  const r = G.applyAction(s, pid, { type: 'move', from, to, promotion }, { now });
  assert.ok(r.ok, `${from}${to}: ${r.error}`);
  return r.state;
}
function illegal(s, pid, action, re, now) {
  const r = G.applyAction(s, pid, action, { now });
  assert.equal(r.ok, false, `${JSON.stringify(action)} should be illegal`);
  if (re) assert.match(r.error, re);
}
const play = (s, line) => line.trim().split(/\s+/).reduce((st, m) => mv(st, m.slice(0, 2), m.slice(2, 4), m[4]), s);

function perft(chess, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of chess.moves({ verbose: true })) {
    chess.move(m);
    n += perft(chess, depth - 1);
    chess.undo();
  }
  return n;
}

test('move generator matches standard perft counts', () => {
  // Initial position and "Kiwipete" (Chess Programming Wiki perft results).
  const start = new Chess();
  assert.equal(perft(start, 1), 20);
  assert.equal(perft(start, 2), 400);
  assert.equal(perft(start, 3), 8902);
  const kiwi = new Chess('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1');
  assert.equal(perft(kiwi, 1), 48);
  assert.equal(perft(kiwi, 2), 2039);
  // Position 3 exercises en passant and checks; position 4 promotions and castling.
  assert.equal(perft(new Chess('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), 3), 2812);
  assert.equal(perft(new Chess('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'), 2), 264);
});

test('players may only move their own pieces on their own turn', () => {
  const s = game();
  illegal(s, 'b', { type: 'move', from: 'e7', to: 'e5' }, /not your turn/);
  illegal(s, 'w', { type: 'move', from: 'e7', to: 'e5' }, /Illegal/);
  illegal(s, 'w', { type: 'move', from: 'e2', to: 'e5' }, /Illegal/);
  illegal(s, 'w', { type: 'move', from: 'z9', to: 'e4' }, /Malformed/);
  illegal(s, 'x', { type: 'move', from: 'e2', to: 'e4' }, /not in this game/);
});

test('castling: allowed normally, refused through check, out of check, or after the king moved', () => {
  const base = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
  assert.equal(mv(game(base), 'e1', 'g1').moves[0].san, 'O-O');
  assert.equal(mv(game(base), 'e1', 'c1').moves[0].san, 'O-O-O');
  // f1 attacked by a rook on f8: kingside castling would pass through check.
  illegal(game('5r2/4k3/8/8/8/8/8/R3K2R w KQ - 0 1'), 'w', { type: 'move', from: 'e1', to: 'g1' }, /Illegal/);
  assert.ok(mv(game('5r2/4k3/8/8/8/8/8/R3K2R w KQ - 0 1'), 'e1', 'c1'));
  // King in check: no castling either side.
  illegal(game('4r3/3k4/8/8/8/8/8/R3K2R w KQ - 0 1'), 'w', { type: 'move', from: 'e1', to: 'g1' }, /Illegal/);
  // Destination attacked.
  illegal(game('6r1/3k4/8/8/8/8/8/R3K2R w KQ - 0 1'), 'w', { type: 'move', from: 'e1', to: 'g1' }, /Illegal/);
  // King moved and came back: castling rights are gone.
  let s = game('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  s = play(s, 'e1e2 e8d8 e2e1 d8e8');
  illegal(s, 'w', { type: 'move', from: 'e1', to: 'g1' }, /Illegal/);
  // Rook moved: only that side is lost.
  s = play(game('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'), 'h1h2 e8d8 h2h1 d8e8');
  illegal(s, 'w', { type: 'move', from: 'e1', to: 'g1' }, /Illegal/);
  assert.ok(mv(s, 'e1', 'c1'));
});

test('en passant is legal only immediately after the double step', () => {
  let s = play(game(), 'e2e4 a7a6 e4e5 d7d5');
  const ep = mv(s, 'e5', 'd6');
  assert.equal(ep.moves.at(-1).san, 'exd6');
  assert.match(G.viewFor(ep, 'w').fen, /^rnbqkbnr\/1pp1pppp\/p2P4\//, 'captured pawn removed');
  s = play(s, 'h2h3 h7h6');
  illegal(s, 'w', { type: 'move', from: 'e5', to: 'd6' }, /Illegal/);
});

test('promotion requires a choice and allows under-promotion', () => {
  const s = game('8/P6k/8/8/8/8/8/K7 w - - 0 1');
  illegal(s, 'w', { type: 'move', from: 'a7', to: 'a8' }, /promote/);
  illegal(s, 'w', { type: 'move', from: 'a7', to: 'a8', promotion: 'k' }, /queen, rook, bishop or knight/);
  assert.equal(mv(s, 'a7', 'a8', 'n').moves[0].san, 'a8=N');
  assert.equal(mv(s, 'a7', 'a8', 'q').moves[0].san, 'a8=Q');
  illegal(game(), 'w', { type: 'move', from: 'e2', to: 'e4', promotion: 'q' }, /not a promotion/);
});

test('you may not leave your king in check', () => {
  const s = game('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1');
  illegal(s, 'w', { type: 'move', from: 'e1', to: 'f2' }, /Illegal/); // still attacked along the 2nd rank
  assert.ok(mv(s, 'e1', 'e2'), 'capturing the checker is legal');
  const pinned = game('4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1');
  illegal(pinned, 'w', { type: 'move', from: 'e2', to: 'd3' }, /Illegal/);
});

test('checkmate ends the game', () => {
  const s = play(game(), 'f2f3 e7e5 g2g4 d8h4');
  assert.equal(s.status, 'over');
  assert.deepEqual(s.result, { winner: 'b', reason: 'checkmate' });
  illegal(s, 'w', { type: 'move', from: 'a2', to: 'a3' }, /over/);
});

test('stalemate is a draw', () => {
  const st = mv(game('k7/8/8/8/8/8/8/1Q5K w - - 0 1'), 'b1', 'b6');
  assert.equal(st.status, 'over');
  assert.deepEqual(st.result, { winner: null, reason: 'stalemate' });
});

test('threefold repetition can be claimed; fivefold ends the game automatically', () => {
  let s = game();
  illegal(s, 'w', { type: 'claimDraw' }, /No draw/);
  const cycle = 'g1f3 g8f6 f3g1 f6g8';
  s = play(s, cycle);
  illegal(s, 'w', { type: 'claimDraw' }, /No draw/); // position seen twice
  s = play(s, cycle); // initial position now seen three times, White to move
  assert.equal(G.viewFor(s, 'w').canClaimDraw, true);
  assert.equal(G.viewFor(s, 'b').canClaimDraw, false, 'only the side to move may claim');
  illegal(s, 'b', { type: 'claimDraw' }, /whose turn/);
  const claimed = G.applyAction(s, 'w', { type: 'claimDraw' });
  assert.ok(claimed.ok);
  assert.equal(claimed.state.result.reason, 'threefold repetition (claimed)');
  s = play(s, cycle);
  assert.equal(s.status, 'playing', 'four times: still only claimable');
  s = play(s, cycle);
  assert.equal(s.status, 'over');
  assert.equal(s.result.reason, 'fivefold repetition');
});

test('the fifty-move rule can be claimed; seventy-five moves end the game', () => {
  const s = game('4k3/8/8/8/8/8/8/4K2R w K - 99 80');
  illegal(s, 'w', { type: 'claimDraw' }, /No draw/);
  const s2 = mv(s, 'h1', 'h2'); // halfmove clock reaches 100
  assert.equal(G.viewFor(s2, 'b').canClaimDraw, true);
  assert.equal(G.viewFor(s2, 'w').canClaimDraw, false);
  illegal(s2, 'w', { type: 'claimDraw' }, /whose turn/);
  assert.equal(G.applyAction(s2, 'b', { type: 'claimDraw' }).state.result.reason, 'fifty-move rule (claimed)');
  // A pawn move resets the count.
  const reset = mv(game('4k3/8/8/8/8/8/P7/4K2R w K - 99 80'), 'a2', 'a3');
  assert.equal(G.viewFor(reset, 'b').canClaimDraw, false);
  const s75 = mv(game('4k3/8/8/8/8/8/8/4K2R w K - 149 120'), 'h1', 'h2');
  assert.equal(s75.status, 'over');
  assert.equal(s75.result.reason, 'seventy-five-move rule');
});

test('a draw may be claimed by declaring the move that completes it (FIDE 9.2/9.3/9.4)', () => {
  const cycle = 'g1f3 g8f6 f3g1 f6g8';
  // Black to move; the start position has occurred twice, so ...Ng8 would bring it a third time.
  let s = play(game(), `${cycle} g1f3 g8f6 f3g1`);
  const v = G.viewFor(s, 'b');
  assert.equal(v.canClaimDraw, false);
  assert.deepEqual(v.claimMoves, [{ from: 'f6', to: 'g8', promotion: null }]);
  assert.deepEqual(G.viewFor(s, 'w').claimMoves, [], 'never offered to the side not to move');
  illegal(s, 'w', { type: 'claimDraw', move: { from: 'g1', to: 'f3' } }, /whose turn/);
  illegal(s, 'b', { type: 'claimDraw', move: { from: 'f6', to: 'f5' } }, /Illegal/);
  // Correct claim: drawn, and the declared move is not played.
  const ok = G.applyAction(s, 'b', { type: 'claimDraw', move: { from: 'f6', to: 'g8' } });
  assert.ok(ok.ok);
  assert.equal(ok.state.result.reason, 'threefold repetition (claimed)');
  assert.equal(ok.state.moves.length, s.moves.length);
  // Incorrect claim: the declared move is played and the game goes on.
  const bad = G.applyAction(s, 'b', { type: 'claimDraw', move: { from: 'b8', to: 'c6' } });
  assert.ok(bad.ok);
  assert.equal(bad.state.status, 'playing');
  assert.equal(bad.state.moves.at(-1).san, 'Nc6');
  assert.equal(G.viewFor(bad.state, 'w').turn, 'w');
  // In a clocked game an incorrect claim also gives the opponent two extra minutes (FIDE 9.5.3).
  const t = `${cycle} g1f3 g8f6 f3g1`.split(' ')
    .reduce((st, m, i) => mv(st, m.slice(0, 2), m.slice(2, 4), undefined, i * 100), game(undefined, { hostColor: 'w', time: '5+0' }));
  const timed = G.applyAction(t, 'b', { type: 'claimDraw', move: { from: 'b8', to: 'c6' } }, { now: 3600 });
  assert.ok(timed.ok);
  assert.equal(timed.state.moves.at(-1).san, 'Nc6');
  assert.equal(timed.state.clock.b, t.clock.b - 3000);
  assert.equal(timed.state.clock.w, 300000 - 300 + 120000, 'White used 3 x 100 ms, then gained two minutes');
  assert.equal(timed.state.clock.w, t.clock.w + 120000);
  const fair = G.applyAction(t, 'b', { type: 'claimDraw', move: { from: 'f6', to: 'g8' } }, { now: 3600 });
  assert.equal(fair.state.result.reason, 'threefold repetition (claimed)');
  assert.equal(fair.state.clock.w, t.clock.w, 'no bonus for a correct claim');
  // Fifty-move form: halfmove clock 99, a quiet move reaches 100 but a pawn move does not.
  s = game('4k3/8/8/8/8/8/P7/4K2R w K - 99 80');
  const quiet = G.viewFor(s, 'w').claimMoves;
  assert.ok(quiet.some((m) => m.from === 'h1' && m.to === 'h2'));
  assert.ok(!quiet.some((m) => m.from === 'a2'));
  assert.equal(G.applyAction(s, 'w', { type: 'claimDraw', move: { from: 'h1', to: 'h2' } }).state.result.reason, 'fifty-move rule (claimed)');
  const pawn = G.applyAction(s, 'w', { type: 'claimDraw', move: { from: 'a2', to: 'a3' } }).state;
  assert.equal(pawn.status, 'playing');
  assert.equal(pawn.moves.at(-1).san, 'a3');
});

test('insufficient material is an automatic draw', () => {
  // K+N v K+R; capturing the rook leaves K+N v K.
  const s = mv(game('4k3/8/8/8/8/8/3r4/1N2K3 w - - 0 1'), 'b1', 'd2');
  assert.equal(s.status, 'over');
  assert.match(s.result.reason, /insufficient material/);
  // K+B v K+B with same-colored bishops after a capture.
  const b = mv(game('4k3/8/8/8/8/2b5/8/B1B1K3 w - - 0 1'), 'a1', 'c3');
  assert.equal(b.status, 'over');
  // K+R v K is not a draw.
  assert.equal(mv(game('4k3/8/8/8/8/8/8/R3K3 w - - 0 1'), 'a1', 'a2').status, 'playing');
});

test('resignation and draw offers', () => {
  let s = game();
  assert.deepEqual(G.applyAction(s, 'w', { type: 'resign' }).state.result, { winner: 'b', reason: 'White resigned' });
  illegal(s, 'b', { type: 'acceptDraw' }, /no draw offer/);
  s = G.applyAction(s, 'w', { type: 'offerDraw' }).state;
  illegal(s, 'w', { type: 'offerDraw' }, /already/);
  illegal(s, 'w', { type: 'acceptDraw' }, /no draw offer/);
  const accepted = G.applyAction(s, 'b', { type: 'acceptDraw' }).state;
  assert.deepEqual(accepted.result, { winner: null, reason: 'agreed' });
  const declined = G.applyAction(s, 'b', { type: 'declineDraw' }).state;
  assert.equal(declined.drawOffer, null);
  // White offers, then moves; Black's reply move declines the offer.
  s = mv(s, 'e2', 'e4');
  assert.equal(s.drawOffer, 'w');
  s = mv(s, 'e7', 'e5');
  assert.equal(s.drawOffer, null);
});

test('clock: increment, flag fall loses, flag fall against a lone king draws', () => {
  let s = game(undefined, { hostColor: 'w', time: '3+2' });
  assert.equal(s.clock.w, 180000);
  s = mv(s, 'e2', 'e4', undefined, 0); // White's first move starts Black's clock
  assert.equal(s.clock.w, 182000);
  s = mv(s, 'e7', 'e5', undefined, 10000);
  assert.equal(s.clock.b, 180000 - 10000 + 2000);
  // White thinks for longer than their remaining time: flag falls.
  const late = 10000 + 182001;
  const r = G.applyAction(s, 'w', { type: 'move', from: 'g1', to: 'f3' }, { now: late });
  assert.ok(r.ok);
  assert.equal(r.state.result.winner, 'b');
  assert.match(r.state.result.reason, /ran out of time/);
  // The server tick notices without any move.
  assert.equal(G.tick(s, late).result.winner, 'b');
  assert.equal(G.tick(s, 10001), null);
  // The opponent can only call a flag that has actually fallen.
  illegal(s, 'b', { type: 'flag' }, /No flag/, 10001);
  // Lone king cannot win on time.
  let k = game('4k3/r7/8/8/8/8/8/4K3 w - - 0 1', { hostColor: 'w', time: '5+0' });
  k = mv(k, 'e1', 'e2', undefined, 0);
  assert.deepEqual(G.tick(k, 300001).result.winner, null);
});

test('views include the legal moves for the side to move only while playing', () => {
  const s = game();
  const v = G.viewFor(s, 'w');
  assert.equal(v.legal.length, 20);
  assert.equal(v.you.color, 'w');
  assert.equal(G.viewFor(s, 'b').you.color, 'b');
  const random = G.createGame(P, { hostColor: 'random', time: 'none' }, seeded(5));
  assert.notEqual(random.players[0].color, random.players[1].color);
});

test('repetition counts only cover positions since the last capture or pawn move', () => {
  const early = play(game(), 'g1f3 g8f6 f3g1 f6g8');
  assert.equal(G.replay(early).counts.get(G.replay(early).chess.hash()), 2);
  const s = play(early, 'e2e4');
  const { counts } = G.replay(s);
  assert.equal(counts.size, 1, 'positions before the pawn move can never recur');
  assert.deepEqual(G.viewFor(s, 'b').claimMoves, []);
  const back = play(s, 'g8f6 g1f3 f6g8 f3g1 g8f6 g1f3 f6g8');
  assert.deepEqual(G.viewFor(back, 'w').claimMoves, [{ from: 'f3', to: 'g1', promotion: null }]);
});
