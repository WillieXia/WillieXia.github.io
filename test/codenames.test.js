import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../games/codenames/engine.js';
import { seeded } from '../games/lib/rng.js';

const players = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));

function act(s, pid, action, ctx = {}) {
  const r = C.applyAction(s, pid, action, { rng: seeded(7), ...ctx });
  assert.ok(r.ok, `${action.type} by ${pid}: ${r.error}`);
  return r.state;
}
function rejectAct(s, pid, action, re, ctx = {}) {
  const r = C.applyAction(s, pid, action, { rng: seeded(7), ...ctx });
  assert.equal(r.ok, false, `${action.type} by ${pid} should be rejected`);
  if (re) assert.match(r.error, re);
}

/** 4 players: p0 red spymaster, p1 blue spymaster, p2 red operative, p3 blue operative. */
function started(seed = 1) {
  const s = C.createGame(players(4), {}, null);
  const r = C.applyAction(s, 'p0', { type: 'begin' }, { rng: seeded(seed), isHost: true });
  assert.ok(r.ok, r.error);
  return r.state;
}
const spy = (s, team) => s.players.find((p) => p.team === team && p.spymaster).id;
const op = (s, team) => s.players.find((p) => p.team === team && !p.spymaster).id;
const idx = (s, kind, n = 1) => s.key.map((k, i) => (k === kind && !s.revealed[i] ? i : -1)).filter((i) => i >= 0).slice(0, n);
const other = (t) => (t === 'red' ? 'blue' : 'red');
const safeClue = (s) => ['ZZYZX', 'QWOP', 'XYLYL', 'VROOM'].find((w) => !C.clueProblem(s, w));

test('the board is 5x5 with 9/8 agents, 7 bystanders and 1 assassin; the 9-agent team starts', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const s = started(seed);
    assert.equal(s.words.length, 25);
    assert.equal(new Set(s.words).size, 25);
    const count = (k) => s.key.filter((x) => x === k).length;
    assert.equal(count(s.startingTeam), 9);
    assert.equal(count(other(s.startingTeam)), 8);
    assert.equal(count('neutral'), 7);
    assert.equal(count('assassin'), 1);
    assert.equal(s.turn, s.startingTeam);
    assert.equal(s.phase, 'clue');
  }
});

test('setup: each team needs 2+ players and exactly one spymaster; only the host starts', () => {
  let s = C.createGame(players(4), {}, null);
  rejectAct(s, 'p1', { type: 'begin' }, /host/, { isHost: false });
  s = act(s, 'p2', { type: 'setTeam', team: 'blue' });
  rejectAct(s, 'p0', { type: 'begin' }, /at least 2/, { isHost: true });
  s = act(s, 'p2', { type: 'setTeam', team: 'red' });
  rejectAct(s, 'p2', { type: 'setSpymaster', value: true }, /already has a spymaster/);
  s = act(s, 'p0', { type: 'setSpymaster', value: false });
  rejectAct(s, 'p0', { type: 'begin' }, /exactly one spymaster/, { isHost: true });
  s = act(s, 'p2', { type: 'setSpymaster', value: true });
  s = act(s, 'p0', { type: 'begin' }, { isHost: true });
  assert.equal(s.phase, 'clue');
  rejectAct(s, 'p0', { type: 'setTeam', team: 'blue' }, /between rounds/);
  assert.equal(C.normalizeOptions({}, 3).ok, false);
});

test('only the current spymaster gives a one-word clue that is not on the board', () => {
  const s = started(2);
  const t = s.turn;
  rejectAct(s, op(s, t), { type: 'clue', word: 'ZZYZX', number: 1 }, /spymaster/);
  rejectAct(s, spy(s, other(t)), { type: 'clue', word: 'ZZYZX', number: 1 }, /spymaster/);
  rejectAct(s, spy(s, t), { type: 'clue', word: 'two words', number: 1 }, /single word/);
  rejectAct(s, spy(s, t), { type: 'clue', word: s.words[0].toLowerCase(), number: 1 }, /on the board/);
  rejectAct(s, spy(s, t), { type: 'clue', word: `${s.words[3]}S`, number: 1 }, /on the board/);
  rejectAct(s, spy(s, t), { type: 'clue', word: 'ZZYZX', number: 10 }, /0-9/);
  rejectAct(s, spy(s, t), { type: 'clue', word: 'ZZYZX', number: -1 }, /0-9/);
  rejectAct(s, op(s, t), { type: 'guess', index: 0 }, /not time/);
  const s2 = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 2 });
  assert.equal(s2.phase, 'guess');
  assert.equal(s2.maxGuesses, 3);
});

test('clue forms are blocked but coincidental overlaps are allowed (rulebook: "sparrow" with ROW)', () => {
  const s = started(13);
  s.words[0] = 'ROW';
  s.words[1] = 'HORSESHOE';
  s.revealed[0] = s.revealed[1] = false;
  assert.equal(C.clueProblem(s, 'sparrow'), null);
  assert.match(C.clueProblem(s, 'rows'), /form of ROW/);
  assert.match(C.clueProblem(s, 'horse'), /HORSESHOE/);
});

test('a word stops blocking clues once it is covered', () => {
  let s = started(3);
  const t = s.turn;
  const [mine] = idx(s, t);
  s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 1 });
  s = act(s, op(s, t), { type: 'guess', index: mine });
  assert.equal(C.clueProblem(s, s.words[mine]), null);
});

test('guesses are limited to number + 1', () => {
  let s = started(4);
  const t = s.turn;
  const mine = idx(s, t, 3);
  s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 2 });
  s = act(s, op(s, t), { type: 'guess', index: mine[0] });
  s = act(s, op(s, t), { type: 'guess', index: mine[1] });
  assert.equal(s.turn, t);
  s = act(s, op(s, t), { type: 'guess', index: mine[2] });
  assert.equal(s.turn, other(t), 'third correct guess (number + 1) ends the turn');
  assert.equal(s.phase, 'clue');
});

test('0 and unlimited clues allow any number of guesses', () => {
  for (const number of [0, 'inf']) {
    let s = started(5);
    const t = s.turn;
    const mine = idx(s, t, 5);
    s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number });
    assert.equal(s.maxGuesses, null);
    for (const i of mine) s = act(s, op(s, t), { type: 'guess', index: i });
    assert.equal(s.turn, t);
  }
});

test('a bystander or an opposing agent ends the turn', () => {
  let s = started(6);
  const t = s.turn;
  s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 3 });
  s = act(s, op(s, t), { type: 'guess', index: idx(s, 'neutral')[0] });
  assert.equal(s.turn, other(t));
  const t2 = s.turn;
  s = act(s, spy(s, t2), { type: 'clue', word: safeClue(s), number: 3 });
  s = act(s, op(s, t2), { type: 'guess', index: idx(s, other(t2))[0] });
  assert.equal(s.turn, other(t2));
});

test('touching the assassin loses immediately', () => {
  let s = started(7);
  const t = s.turn;
  s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 1 });
  s = act(s, op(s, t), { type: 'guess', index: idx(s, 'assassin')[0] });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, other(t));
  rejectAct(s, op(s, other(t)), { type: 'guess', index: 0 }, /not time/);
});

test('at least one guess is required before ending the turn', () => {
  let s = started(8);
  const t = s.turn;
  s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 1 });
  rejectAct(s, op(s, t), { type: 'endTurn' }, /at least one guess/);
  s = act(s, op(s, t), { type: 'guess', index: idx(s, t)[0] });
  rejectAct(s, spy(s, t), { type: 'endTurn' }, /operatives/);
  s = act(s, op(s, t), { type: 'endTurn' });
  assert.equal(s.turn, other(t));
});

test('spymasters and the other team cannot guess; revealed cards cannot be guessed again', () => {
  let s = started(9);
  const t = s.turn;
  s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 2 });
  rejectAct(s, spy(s, t), { type: 'guess', index: 0 }, /operatives/);
  rejectAct(s, op(s, other(t)), { type: 'guess', index: 0 }, /operatives/);
  const i = idx(s, t)[0];
  s = act(s, op(s, t), { type: 'guess', index: i });
  rejectAct(s, op(s, t), { type: 'guess', index: i }, /already/);
  rejectAct(s, op(s, t), { type: 'guess', index: 25 }, /No such card/);
});

test('finding all your agents wins, even if the other team reveals the last one', () => {
  let s = started(10);
  const t = s.turn;
  // The starting team finds all but one of its agents.
  while (C.remaining(s, t) > 1) {
    if (s.turn !== t) {
      s = act(s, spy(s, s.turn), { type: 'clue', word: safeClue(s), number: 1 });
      s = act(s, op(s, s.turn), { type: 'guess', index: idx(s, 'neutral')[0] ?? idx(s, s.turn)[0] });
      if (s.phase === 'guess') s = act(s, op(s, s.turn), { type: 'endTurn' });
      continue;
    }
    s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 'inf' });
    while (C.remaining(s, t) > 1) s = act(s, op(s, t), { type: 'guess', index: idx(s, t)[0] });
    s = act(s, op(s, t), { type: 'endTurn' });
  }
  assert.equal(s.turn, other(t));
  // Now the other team accidentally touches t's last agent: t wins.
  s = act(s, spy(s, other(t)), { type: 'clue', word: safeClue(s), number: 1 });
  s = act(s, op(s, other(t)), { type: 'guess', index: idx(s, t)[0] });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, t);
});

test('the key card is visible only to spymasters until the round ends', () => {
  let s = started(11);
  const t = s.turn;
  for (const p of s.players) {
    const v = C.viewFor(s, p.id);
    if (p.spymaster) assert.deepEqual(v.key, s.key);
    else assert.ok(v.key.every((k) => k === null), 'operative sees no colors before any reveal');
  }
  s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 1 });
  const i = idx(s, t)[0];
  s = act(s, op(s, t), { type: 'guess', index: i });
  const v = C.viewFor(s, op(s, other(t)));
  assert.equal(v.key[i], t);
  assert.equal(v.key.filter((k) => k !== null).length, 1);
  s = act(s, op(s, t), { type: 'guess', index: idx(s, 'assassin')[0] });
  assert.deepEqual(C.viewFor(s, op(s, t)).key, s.key);
});

test('a new round returns to team selection and deals a fresh board', () => {
  let s = started(12);
  const t = s.turn;
  s = act(s, spy(s, t), { type: 'clue', word: safeClue(s), number: 1 });
  s = act(s, op(s, t), { type: 'guess', index: idx(s, 'assassin')[0] });
  rejectAct(s, 'p1', { type: 'newRound' }, /host/, { isHost: false });
  s = act(s, 'p0', { type: 'newRound' }, { isHost: true });
  assert.equal(s.phase, 'setup');
  const before = s.words.join();
  s = act(s, 'p0', { type: 'begin' }, { isHost: true, rng: seeded(99) });
  assert.notEqual(s.words.join(), before);
  assert.ok(s.revealed.every((r) => !r));
});
