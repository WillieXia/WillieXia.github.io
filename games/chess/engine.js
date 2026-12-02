// Chess rules engine (pure, no DOM) built on the vendored chess.js move generator.
// Source: FIDE Laws of Chess (see docs/games-rules.md). Move legality (castling
// rights and castling out of/through/into check, en passant, promotion, check,
// checkmate, stalemate) comes from chess.js; this module adds the game-level
// FIDE rules: draw claims (threefold repetition, fifty-move rule), automatic
// draws (fivefold repetition, seventy-five-move rule, insufficient material),
// draw offers, resignation and the optional clock.

import { Chess } from './vendor/chess.js';
import { clone, ok, fail, randInt } from '../lib/rng.js';

export const TIME_CONTROLS = {
  none: null,
  '3+2': { initialMs: 3 * 60e3, incMs: 2e3 },
  '5+0': { initialMs: 5 * 60e3, incMs: 0 },
  '10+0': { initialMs: 10 * 60e3, incMs: 0 },
  '15+10': { initialMs: 15 * 60e3, incMs: 10e3 },
};

export const meta = {
  id: 'chess',
  name: 'Chess',
  minPlayers: 2,
  maxPlayers: 2,
  options: [
    {
      key: 'hostColor', label: 'Host plays', type: 'select', default: 'random',
      choices: [{ value: 'random', label: 'Random' }, { value: 'w', label: 'White' }, { value: 'b', label: 'Black' }],
    },
    {
      key: 'time', label: 'Clock', type: 'select', default: 'none',
      choices: Object.keys(TIME_CONTROLS).map((k) => ({ value: k, label: k === 'none' ? 'No clock' : `${k} (min + sec/move)` })),
    },
  ],
};

const COLOR_NAME = { w: 'White', b: 'Black' };
const INCORRECT_CLAIM_BONUS_MS = 2 * 60e3;
const swap = (c) => (c === 'w' ? 'b' : 'w');

export function normalizeOptions(raw, n) {
  if (n !== 2) return fail('Chess needs exactly 2 players.');
  const hostColor = ['random', 'w', 'b'].includes(raw?.hostColor) ? raw.hostColor : 'random';
  const time = raw?.time in TIME_CONTROLS ? raw.time : 'none';
  return { ok: true, options: { hostColor, time } };
}

// `setup.fen` (tests only) starts from a custom position.
export function createGame(players, options, rng, setup = {}) {
  const o = normalizeOptions(options, players.length);
  if (!o.ok) throw new Error(o.error);
  const first = o.options.hostColor === 'random' ? (randInt(2, rng) ? 'w' : 'b') : o.options.hostColor;
  const tc = TIME_CONTROLS[o.options.time];
  return {
    game: 'chess',
    players: players.map((p, i) => ({ id: p.id, name: p.name, color: i === 0 ? first : swap(first) })),
    options: o.options,
    startFen: setup.fen ?? null,
    moves: [],
    status: 'playing',
    result: null,
    drawOffer: null,
    clock: tc ? { initialMs: tc.initialMs, incMs: tc.incMs, w: tc.initialMs, b: tc.initialMs, runningSince: null } : null,
    log: [],
  };
}

/** Rebuild the chess.js position and the repetition counts of positions reached since the last capture or pawn move. */
export function replay(s) {
  const chess = s.startFen ? new Chess(s.startFen) : new Chess();
  const counts = new Map([[chess.hash(), 1]]);
  for (const m of s.moves) {
    const mv = chess.move({ from: m.from, to: m.to, promotion: m.promotion });
    if (mv.piece === 'p' || mv.captured) counts.clear();
    const h = chess.hash();
    counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  return { chess, counts, repetitions: counts.get(chess.hash()) };
}

function halfmoveClock(chess) {
  return Number(chess.fen().split(' ')[4]);
}

/** Lone king can never deliver mate (FIDE 6.9: flag fall vs. no mating material is a draw). */
function hasMatingMaterial(chess, color) {
  return chess.board().flat().some((p) => p && p.color === color && p.type !== 'k');
}

function finish(s, winner, reason) {
  s.status = 'over';
  s.result = { winner, reason };
  s.drawOffer = null;
  if (s.clock) s.clock.runningSince = null;
  s.log.push(winner ? `${COLOR_NAME[winner]} wins: ${reason}.` : `Draw: ${reason}.`);
}

const playerColor = (s, pid) => s.players.find((p) => p.id === pid)?.color;

/** Validate a {from, to, promotion} move for the side to move. Returns { ok, move } or a failure. */
function legalMove(chess, raw) {
  if (!raw || typeof raw !== 'object') return fail('Malformed move.');
  const { from, to } = raw;
  const promotion = raw.promotion ?? undefined;
  if (typeof from !== 'string' || typeof to !== 'string' || !/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) return fail('Malformed move.');
  if (promotion !== undefined && !['q', 'r', 'b', 'n'].includes(promotion)) return fail('Promote to a queen, rook, bishop or knight.');
  const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!legal.length) return fail('Illegal move.');
  const needsPromo = legal.some((m) => m.promotion);
  if (needsPromo && !promotion) return fail('Choose a piece to promote to.');
  if (!needsPromo && promotion) return fail('That move is not a promotion.');
  return { ok: true, move: { from, to, promotion } };
}

/** FIDE 9.2.1.1 / 9.3.1: the draw reason if playing `move` would produce a third repetition or complete 50 moves. */
function claimByMove(chess, counts, move) {
  chess.move(move);
  const reason = (counts.get(chess.hash()) ?? 0) + 1 >= 3 ? 'threefold repetition (claimed)'
    : halfmoveClock(chess) >= 100 ? 'fifty-move rule (claimed)' : null;
  chess.undo();
  return reason;
}

/** Legal moves for the side to move that would make a correct declared-move draw claim. */
function claimMoves(chess, counts) {
  const canRepeat = [...counts.values()].some((n) => n >= 2);
  if (!canRepeat && halfmoveClock(chess) < 99) return [];
  return chess.moves({ verbose: true })
    .filter((m) => claimByMove(chess, counts, m))
    .map((m) => ({ from: m.from, to: m.to, promotion: m.promotion ?? null }));
}

/** Play a validated move for `color`, run the clock and apply the automatic game endings. Mutates s and chess. */
function playMove(s, chess, counts, color, move, now) {
  const mv = chess.move(move);
  s.moves.push({ from: move.from, to: move.to, promotion: move.promotion ?? null, san: mv.san });
  if (s.clock) {
    if (s.clock.runningSince !== null) s.clock[color] -= now - s.clock.runningSince;
    s.clock[color] += s.clock.incMs;
    s.clock.runningSince = now;
  }
  // A move by the opponent of the player who offered a draw declines it.
  if (s.drawOffer && s.drawOffer !== color) s.drawOffer = null;
  const reps = (counts.get(chess.hash()) ?? 0) + 1;
  if (chess.isCheckmate()) finish(s, color, 'checkmate');
  else if (chess.isStalemate()) finish(s, null, 'stalemate');
  else if (chess.isInsufficientMaterial()) finish(s, null, 'insufficient material (no checkmate possible)');
  else if (reps >= 5) finish(s, null, 'fivefold repetition');
  else if (halfmoveClock(chess) >= 150) finish(s, null, 'seventy-five-move rule');
}

/** Apply flag fall if the side to move has run out of time at `now`. Mutates s. */
function applyClock(s, chess, now) {
  if (!s.clock || s.status !== 'playing' || s.clock.runningSince === null || typeof now !== 'number') return false;
  const turn = chess.turn();
  const left = s.clock[turn] - (now - s.clock.runningSince);
  if (left > 0) return false;
  s.clock[turn] = 0;
  if (hasMatingMaterial(chess, swap(turn))) finish(s, swap(turn), `${COLOR_NAME[turn]} ran out of time`);
  else finish(s, null, `${COLOR_NAME[turn]} ran out of time but ${COLOR_NAME[swap(turn)]} cannot checkmate`);
  return true;
}

/** Server hook: called periodically / before actions so a flag fall is noticed without the opponent claiming. */
export function tick(state, now) {
  if (state.status !== 'playing' || !state.clock) return null;
  const s = clone(state);
  const { chess } = replay(s);
  return applyClock(s, chess, now) ? s : null;
}

export function applyAction(state, pid, action, ctx = {}) {
  if (!action || typeof action.type !== 'string') return fail('Malformed action.');
  const color = playerColor(state, pid);
  if (!color) return fail('You are not in this game.');
  if (state.status !== 'playing') return fail('The game is over.');
  const s = clone(state);
  const { chess, counts, repetitions } = replay(s);
  const now = ctx.now ?? Date.now();
  if (applyClock(s, chess, now)) return ok(s);

  switch (action.type) {
    case 'move': {
      if (chess.turn() !== color) return fail('It is not your turn.');
      const m = legalMove(chess, action);
      if (!m.ok) return m;
      playMove(s, chess, counts, color, m.move, now);
      return ok(s);
    }
    case 'resign':
      finish(s, swap(color), `${COLOR_NAME[color]} resigned`);
      return ok(s);
    case 'offerDraw':
      if (s.drawOffer === color) return fail('You already offered a draw.');
      if (s.drawOffer === swap(color)) return fail('Your opponent has offered a draw; accept or decline it.');
      s.drawOffer = color;
      s.log.push(`${COLOR_NAME[color]} offers a draw.`);
      return ok(s);
    case 'acceptDraw':
      if (s.drawOffer !== swap(color)) return fail('There is no draw offer to accept.');
      finish(s, null, 'agreed');
      return ok(s);
    case 'declineDraw':
      if (s.drawOffer !== swap(color)) return fail('There is no draw offer to decline.');
      s.drawOffer = null;
      s.log.push(`${COLOR_NAME[color]} declines the draw.`);
      return ok(s);
    case 'claimDraw': {
      // FIDE 9.2/9.3: only the player having the move may claim.
      if (chess.turn() !== color) return fail('Only the player whose turn it is may claim a draw.');
      if (action.move !== undefined) {
        const m = legalMove(chess, action.move);
        if (!m.ok) return m;
        const reason = claimByMove(chess, counts, m.move);
        if (reason) { finish(s, null, reason); return ok(s); }
        // FIDE 9.4: an incorrect claim with a declared move means the move stands.
        s.log.push(`${COLOR_NAME[color]}'s draw claim was incorrect; the declared move is played.`);
        playMove(s, chess, counts, color, m.move, now);
        // FIDE 9.5.3: the opponent receives two extra minutes.
        if (s.clock && s.status === 'playing') s.clock[swap(color)] += INCORRECT_CLAIM_BONUS_MS;
        return ok(s);
      }
      if (repetitions >= 3) { finish(s, null, 'threefold repetition (claimed)'); return ok(s); }
      if (halfmoveClock(chess) >= 100) { finish(s, null, 'fifty-move rule (claimed)'); return ok(s); }
      return fail('No draw can be claimed in this position.');
    }
    case 'flag':
      // The opponent's clock hit zero on screen; the server's own clock (checked above) decides.
      return fail('No flag has fallen.');
    default:
      return fail(`Unknown action "${action.type}".`);
  }
}

export function viewFor(s, pid) {
  const { chess, counts, repetitions } = replay(s);
  const legal = s.status === 'playing' ? chess.moves({ verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion ?? null })) : [];
  const claimer = s.status === 'playing' && playerColor(s, pid) === chess.turn();
  return {
    game: 'chess',
    you: s.players.find((p) => p.id === pid) ?? null,
    players: s.players,
    options: s.options,
    fen: chess.fen(),
    turn: chess.turn(),
    inCheck: chess.inCheck(),
    moves: s.moves.map((m) => m.san),
    lastMove: s.moves.length ? { from: s.moves.at(-1).from, to: s.moves.at(-1).to } : null,
    legal,
    canClaimDraw: claimer && (repetitions >= 3 || halfmoveClock(chess) >= 100),
    claimMoves: claimer ? claimMoves(chess, counts) : [],
    drawOffer: s.drawOffer,
    clock: s.clock,
    status: s.status,
    result: s.result,
    log: s.log.slice(-10),
  };
}

export const isOver = (s) => s.status === 'over';
