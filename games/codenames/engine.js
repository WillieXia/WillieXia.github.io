// Codenames rules engine (pure, no DOM).
// Source: Czech Games Edition, "Codenames" rulebook (see docs/games-rules.md).

import { shuffle, randInt, clone, ok, fail } from '../lib/rng.js';
import { WORDS } from './words.js';

export const meta = {
  id: 'codenames',
  name: 'Codenames',
  minPlayers: 4,
  maxPlayers: 12,
  options: [],
};

export const TEAMS = ['red', 'blue'];
const other = (t) => (t === 'red' ? 'blue' : 'red');

export function normalizeOptions(_raw, n) {
  if (n < meta.minPlayers || n > meta.maxPlayers) return fail(`Codenames needs ${meta.minPlayers}-${meta.maxPlayers} players.`);
  return { ok: true, options: {} };
}

export function createGame(players, _options, _rng) {
  // Seats alternate red/blue; the first player on each team starts as spymaster.
  return {
    game: 'codenames',
    players: players.map((p, i) => ({ id: p.id, name: p.name, team: TEAMS[i % 2], spymaster: i < 2 })),
    phase: 'setup',
    words: [],
    key: [],
    revealed: [],
    startingTeam: null,
    turn: null,
    clue: null,
    guessesMade: 0,
    maxGuesses: null,
    clues: [],
    winner: null,
    reason: '',
    round: 0,
    log: ['Pick teams and one spymaster per team, then the host starts the round.'],
  };
}

/** Deal a fresh 5x5 board and key card. The starting team has 9 agents, the other 8; 7 bystanders; 1 assassin. */
export function deal(s, rng) {
  s.words = shuffle([...WORDS], rng).slice(0, 25);
  s.startingTeam = TEAMS[randInt(2, rng)];
  const key = [
    ...Array(9).fill(s.startingTeam),
    ...Array(8).fill(other(s.startingTeam)),
    ...Array(7).fill('neutral'),
    'assassin',
  ];
  s.key = shuffle(key, rng);
  s.revealed = Array(25).fill(false);
  s.turn = s.startingTeam;
  s.phase = 'clue';
  s.clue = null;
  s.guessesMade = 0;
  s.maxGuesses = null;
  s.clues = [];
  s.winner = null;
  s.reason = '';
  s.round += 1;
  s.log = [`Round ${s.round}: ${s.startingTeam.toUpperCase()} goes first and has 9 agents to find.`];
}

export function remaining(s, team) {
  return s.key.filter((k, i) => k === team && !s.revealed[i]).length;
}

export function setupProblem(s) {
  for (const t of TEAMS) {
    const members = s.players.filter((p) => p.team === t);
    if (members.length < 2) return `Team ${t} needs at least 2 players.`;
    const spies = members.filter((p) => p.spymaster).length;
    if (spies !== 1) return `Team ${t} needs exactly one spymaster.`;
  }
  return null;
}

/**
 * A clue must be one word and may not be a visible word or a form of one. We refuse a clue
 * that equals a visible word or shares its start with one (BREAK/BROKEN aside: BREAKDOWN,
 * HORSE for HORSESHOE). Coincidental overlaps the rulebook allows ("sparrow" with ROW out)
 * are accepted; judgment calls beyond that are left to the opposing spymaster, as in the rules.
 */
export function clueProblem(s, word) {
  if (typeof word !== 'string') return 'The clue must be a word.';
  const w = word.trim().toUpperCase();
  if (!w) return 'The clue cannot be empty.';
  if (w.length > 30) return 'That clue is too long.';
  if (!/^[\p{L}\p{N}'’-]+$/u.test(w)) return 'The clue must be a single word (no spaces).';
  for (let i = 0; i < 25; i++) {
    if (s.revealed[i]) continue;
    const v = s.words[i];
    if (w === v || w.startsWith(v) || v.startsWith(w)) return `"${w}" is a form of ${v}, which is on the board.`;
  }
  return null;
}

function endTurn(s, why) {
  s.log.push(why);
  s.turn = other(s.turn);
  s.phase = 'clue';
  s.clue = null;
  s.guessesMade = 0;
  s.maxGuesses = null;
}

function finish(s, winner, reason) {
  s.phase = 'over';
  s.winner = winner;
  s.reason = reason;
  s.log.push(reason);
}

export function applyAction(state, pid, action, ctx = {}) {
  if (!action || typeof action.type !== 'string') return fail('Malformed action.');
  const me = state.players.find((p) => p.id === pid);
  if (!me) return fail('You are not in this game.');
  const s = clone(state);
  const player = s.players.find((p) => p.id === pid);

  switch (action.type) {
    case 'setTeam': {
      if (s.phase !== 'setup') return fail('Teams can only change between rounds.');
      if (!TEAMS.includes(action.team)) return fail('Unknown team.');
      if (player.team !== action.team) { player.team = action.team; player.spymaster = false; }
      return ok(s);
    }
    case 'setSpymaster': {
      if (s.phase !== 'setup') return fail('Roles can only change between rounds.');
      if (typeof action.value !== 'boolean') return fail('Malformed action.');
      if (action.value && s.players.some((p) => p.team === player.team && p.spymaster && p.id !== pid)) {
        return fail(`Team ${player.team} already has a spymaster.`);
      }
      player.spymaster = action.value;
      return ok(s);
    }
    case 'begin': {
      if (s.phase !== 'setup') return fail('The round has already started.');
      if (!ctx.isHost) return fail('Only the host can start the round.');
      const problem = setupProblem(s);
      if (problem) return fail(problem);
      deal(s, ctx.rng ?? Math.random);
      return ok(s);
    }
    case 'newRound': {
      if (s.phase !== 'over') return fail('The round is not over.');
      if (!ctx.isHost) return fail('Only the host can start a new round.');
      s.phase = 'setup';
      s.log.push('Back to team selection.');
      return ok(s);
    }
    case 'clue': {
      if (s.phase !== 'clue') return fail('It is not time for a clue.');
      if (player.team !== s.turn || !player.spymaster) return fail('Only the current team\'s spymaster can give a clue.');
      const problem = clueProblem(s, action.word);
      if (problem) return fail(problem);
      const num = action.number;
      const unlimited = num === 'inf' || num === 0;
      if (!(num === 'inf' || (Number.isInteger(num) && num >= 0 && num <= 9))) return fail('The number must be 0-9 or unlimited.');
      s.clue = { word: action.word.trim().toUpperCase(), number: num, team: s.turn };
      s.clues.push({ ...s.clue });
      s.guessesMade = 0;
      // Up to number + 1 guesses; "0" and "unlimited" allow any number of guesses.
      s.maxGuesses = unlimited ? null : num + 1;
      s.phase = 'guess';
      s.log.push(`${player.name} (${s.turn}): "${s.clue.word}" ${num === 'inf' ? '∞' : num}.`);
      return ok(s);
    }
    case 'guess': {
      if (s.phase !== 'guess') return fail('It is not time to guess.');
      if (player.team !== s.turn || player.spymaster) return fail('Only the current team\'s operatives can guess.');
      const i = action.index;
      if (!Number.isInteger(i) || i < 0 || i >= 25) return fail('No such card.');
      if (s.revealed[i]) return fail('That card is already revealed.');
      s.revealed[i] = true;
      s.guessesMade += 1;
      const k = s.key[i];
      const team = s.turn;
      s.log.push(`${player.name} touched ${s.words[i]}: ${k === 'neutral' ? 'bystander' : k === 'assassin' ? 'ASSASSIN' : `${k} agent`}.`);
      if (k === 'assassin') { finish(s, other(team), `${team.toUpperCase()} contacted the assassin. ${other(team).toUpperCase()} wins!`); return ok(s); }
      // Revealing a team's last agent wins it for that team, whoever touched it.
      for (const t of [team, other(team)]) {
        if (remaining(s, t) === 0) { finish(s, t, `All ${t.toUpperCase()} agents found. ${t.toUpperCase()} wins!`); return ok(s); }
      }
      if (k !== team) { endTurn(s, `Turn over for ${team}.`); return ok(s); }
      if (s.maxGuesses !== null && s.guessesMade >= s.maxGuesses) { endTurn(s, `${team} used all guesses.`); return ok(s); }
      return ok(s);
    }
    case 'endTurn': {
      if (s.phase !== 'guess') return fail('It is not time to guess.');
      if (player.team !== s.turn || player.spymaster) return fail('Only the current team\'s operatives can end the turn.');
      if (s.guessesMade < 1) return fail('You must make at least one guess each turn.');
      endTurn(s, `${player.name} ended ${s.turn}'s turn.`);
      return ok(s);
    }
    default:
      return fail(`Unknown action "${action.type}".`);
  }
}

export function viewFor(s, pid) {
  const me = s.players.find((p) => p.id === pid) ?? null;
  const seeAll = s.phase === 'over' || (me && me.spymaster && s.phase !== 'setup');
  const inRound = s.words.length > 0;
  return {
    game: 'codenames',
    you: me ? { id: pid, team: me.team, spymaster: me.spymaster } : null,
    players: s.players,
    phase: s.phase,
    words: s.words,
    revealed: s.revealed,
    // The key card goes only to spymasters (and to everyone once the round is over).
    key: inRound ? s.key.map((k, i) => (seeAll || s.revealed[i] ? k : null)) : [],
    startingTeam: s.startingTeam,
    turn: s.turn,
    clue: s.clue,
    guessesMade: s.guessesMade,
    maxGuesses: s.maxGuesses,
    remaining: inRound ? { red: remaining(s, 'red'), blue: remaining(s, 'blue') } : null,
    clues: s.clues,
    setupProblem: s.phase === 'setup' ? setupProblem(s) : null,
    winner: s.winner,
    reason: s.reason,
    log: s.log.slice(-30),
  };
}

export const isOver = (s) => s.phase === 'over';
