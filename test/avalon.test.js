import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../games/avalon/engine.js';
import { seeded } from '../games/lib/rng.js';

const players = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
const NONE = { percival: false, morgana: false, mordred: false, oberon: false, lady: false };

function act(s, pid, action) {
  const r = A.applyAction(s, pid, action);
  assert.ok(r.ok, `${action.type} by ${pid} failed: ${r.error}`);
  return r.state;
}
const rejectAct = (s, pid, action, re) => {
  const r = A.applyAction(s, pid, action);
  assert.equal(r.ok, false, `${action.type} should be rejected`);
  if (re) assert.match(r.error, re);
};
const leaderOf = (s) => A.viewFor(s, 'p0').leader;
const ids = (s) => s.players.map((p) => p.id);
const evilIds = (s) => ids(s).filter((id) => A.isEvil(s.roles[id]));
const goodIds = (s) => ids(s).filter((id) => !A.isEvil(s.roles[id]));

function voteAll(s, approve) {
  for (const id of ids(s)) s = act(s, id, { type: 'vote', approve: typeof approve === 'function' ? approve(id) : approve });
  return s;
}
/** Propose `team` (or the first k good players), approve, and play cards. */
function runQuest(s, { fails = 0, team } = {}) {
  const size = A.viewFor(s, 'p0').teamSizes[s.quest];
  const evil = evilIds(s);
  const good = goodIds(s);
  team ??= [...evil.slice(0, fails), ...good].slice(0, size);
  s = act(s, leaderOf(s), { type: 'propose', team });
  s = voteAll(s, true);
  let failed = 0;
  for (const id of team) {
    const card = A.isEvil(s.roles[id]) && failed < fails ? 'fail' : 'success';
    if (card === 'fail') failed++;
    s = act(s, id, { type: 'quest', card });
  }
  return s;
}

test('good/evil split matches the rulebook for 5-10 players', () => {
  const expected = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 };
  for (let n = 5; n <= 10; n++) {
    const s = A.createGame(players(n), NONE, seeded(n));
    assert.equal(evilIds(s).length, expected[n], `evil count for ${n}`);
    assert.equal(goodIds(s).length, n - expected[n]);
    assert.equal(Object.values(s.roles).filter((r) => r === 'merlin').length, 1);
    assert.equal(Object.values(s.roles).filter((r) => r === 'assassin').length, 1);
  }
});

test('player counts outside 5-10 are refused', () => {
  assert.equal(A.normalizeOptions({}, 4).ok, false);
  assert.equal(A.normalizeOptions({}, 11).ok, false);
  assert.throws(() => A.createGame(players(4), NONE, seeded(1)));
});

test('team size is enforced for every quest at every player count', () => {
  const sizes = {
    5: [2, 3, 2, 3, 3], 6: [2, 3, 4, 3, 4], 7: [2, 3, 3, 4, 4],
    8: [3, 4, 4, 5, 5], 9: [3, 4, 4, 5, 5], 10: [3, 4, 4, 5, 5],
  };
  for (let n = 5; n <= 10; n++) {
    let s = A.createGame(players(n), NONE, seeded(100 + n));
    // Fail the first two quests and pass the next two so the game reaches quest 5.
    const plan = [1, 1, 0, 0, 0];
    for (let q = 0; q < 5; q++) {
      const size = sizes[n][q];
      assert.equal(A.viewFor(s, 'p0').teamSizes[q], size);
      const leader = leaderOf(s);
      rejectAct(s, leader, { type: 'propose', team: ids(s).slice(0, size - 1) }, /exactly/);
      rejectAct(s, leader, { type: 'propose', team: ids(s).slice(0, size + 1) }, /exactly/);
      rejectAct(s, leader, { type: 'propose', team: [...ids(s).slice(0, size - 1), ids(s)[0]] });
      s = runQuest(s, { fails: plan[q] });
      if (s.phase === 'over' || s.phase === 'assassinate') break;
    }
    assert.equal(s.questResults.length >= 4, true, `reached late quests for ${n}`);
  }
});

test('mission 4 needs two fail cards with 7+ players, one with fewer', () => {
  for (const n of [5, 6, 7, 8, 9, 10]) {
    let s = A.createGame(players(n), NONE, seeded(200 + n));
    s = runQuest(s, { fails: 0 });
    s = runQuest(s, { fails: 1 });
    s = runQuest(s, { fails: 0 }); // 2 successes, 1 fail
    assert.equal(s.quest, 3);
    // One fail card on quest 4 (index 3).
    const one = runQuest(s, { fails: 1 });
    assert.equal(one.questResults[3].fails, 1);
    assert.equal(one.questResults[3].success, n >= 7, `one fail on quest 4 with ${n} players`);
    if (n >= 7) {
      const two = runQuest(s, { fails: 2 });
      assert.equal(two.questResults[3].success, false);
    }
    assert.deepEqual(A.viewFor(s, 'p0').failsRequired, [1, 1, 1, n >= 7 ? 2 : 1, 1]);
  }
});

test('loyal servants cannot play Fail; evil may play either', () => {
  let s = A.createGame(players(5), NONE, seeded(3));
  const team = [goodIds(s)[0], evilIds(s)[0]];
  s = act(s, leaderOf(s), { type: 'propose', team });
  s = voteAll(s, true);
  rejectAct(s, team[0], { type: 'quest', card: 'fail' }, /Success/);
  rejectAct(s, goodIds(s)[1], { type: 'quest', card: 'success' }, /team members/);
  s = act(s, team[0], { type: 'quest', card: 'success' });
  rejectAct(s, team[0], { type: 'quest', card: 'success' }, /already/);
  s = act(s, team[1], { type: 'quest', card: 'fail' });
  assert.equal(s.questResults[0].success, false);
});

test('only the leader proposes, leadership rotates clockwise, a tie vote rejects', () => {
  let s = A.createGame(players(6), NONE, seeded(4));
  const l0 = s.leader;
  const notLeader = ids(s)[(l0 + 1) % 6];
  rejectAct(s, notLeader, { type: 'propose', team: ids(s).slice(0, 2) }, /Leader/);
  s = act(s, ids(s)[l0], { type: 'propose', team: ids(s).slice(0, 2) });
  rejectAct(s, ids(s)[0], { type: 'propose', team: ids(s).slice(0, 2) });
  s = voteAll(s, (id) => Number(id.slice(1)) < 3); // 3-3 tie
  assert.equal(s.voteHistory[0].approved, false);
  assert.equal(s.rejections, 1);
  assert.equal(s.leader, (l0 + 1) % 6);
  assert.equal(s.phase, 'propose');
});

test('five rejected proposals in a row: evil wins; an approval resets the count', () => {
  let s = A.createGame(players(5), NONE, seeded(5));
  for (let i = 0; i < 4; i++) {
    s = act(s, leaderOf(s), { type: 'propose', team: ids(s).slice(0, 2) });
    s = voteAll(s, false);
  }
  assert.equal(s.rejections, 4);
  const saved = s;
  s = act(s, leaderOf(s), { type: 'propose', team: ids(s).slice(0, 2) });
  s = voteAll(s, false);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'evil');
  // Alternative: the fifth is approved; after the quest the counter is back to zero.
  s = runQuest(saved);
  assert.equal(s.rejections, 0);
});

test('a player votes once per proposal', () => {
  let s = A.createGame(players(5), NONE, seeded(6));
  s = act(s, leaderOf(s), { type: 'propose', team: ids(s).slice(0, 2) });
  s = act(s, 'p0', { type: 'vote', approve: true });
  rejectAct(s, 'p0', { type: 'vote', approve: false }, /already/);
});

test('three failed quests: evil wins', () => {
  let s = A.createGame(players(5), NONE, seeded(7));
  for (let i = 0; i < 3; i++) s = runQuest(s, { fails: 1 });
  assert.equal(s.winner, 'evil');
  rejectAct(s, 'p0', { type: 'vote', approve: true }, /over/);
});

test('three successes lead to the assassination; naming Merlin wins it for evil', () => {
  let s = A.createGame(players(5), NONE, seeded(8));
  for (let i = 0; i < 3; i++) s = runQuest(s);
  assert.equal(s.phase, 'assassinate');
  const assassin = ids(s).find((id) => s.roles[id] === 'assassin');
  const merlin = ids(s).find((id) => s.roles[id] === 'merlin');
  const servant = goodIds(s).find((id) => id !== merlin);
  rejectAct(s, servant, { type: 'assassinate', target: merlin }, /Assassin/);
  assert.equal(act(s, assassin, { type: 'assassinate', target: merlin }).winner, 'evil');
  assert.equal(act(s, assassin, { type: 'assassinate', target: servant }).winner, 'good');
});

test('night-phase knowledge: Merlin, Percival, Mordred, Morgana, Oberon', () => {
  const s = A.createGame(players(10), { percival: true, morgana: true, mordred: true, oberon: true, lady: false }, seeded(9));
  const byRole = (r) => ids(s).find((id) => s.roles[id] === r);
  const known = (id) => A.viewFor(s, id).you.knowledge.map((k) => k.id).sort();
  const sorted = (a) => [...a].sort();
  // Merlin sees all evil except Mordred (Oberon included).
  assert.deepEqual(known(byRole('merlin')), sorted(evilIds(s).filter((id) => s.roles[id] !== 'mordred')));
  // Percival sees Merlin and Morgana without knowing which is which.
  assert.deepEqual(known(byRole('percival')), sorted([byRole('merlin'), byRole('morgana')]));
  assert.ok(A.viewFor(s, byRole('percival')).you.knowledge.every((k) => k.as === 'merlin?'));
  // Evil (not Oberon) see each other but not Oberon; Oberon sees nobody.
  const visibleEvil = evilIds(s).filter((id) => s.roles[id] !== 'oberon');
  for (const id of visibleEvil) assert.deepEqual(known(id), sorted(visibleEvil.filter((x) => x !== id)));
  assert.deepEqual(known(byRole('oberon')), []);
  // Loyal servants learn nothing.
  assert.deepEqual(known(byRole('servant')), []);
});

test('views never reveal other roles before the game ends', () => {
  let s = A.createGame(players(7), { percival: true, morgana: true, mordred: false, oberon: false, lady: false }, seeded(10));
  const roleValue = /"(merlin|percival|servant|assassin|morgana|mordred|oberon|minion)"(?!:)/;
  for (const id of ids(s)) {
    const v = A.viewFor(s, id);
    assert.equal(v.roles, null);
    assert.equal(v.you.role, s.roles[id]);
    assert.ok(v.you.knowledge.every((k) => Object.keys(k).sort().join() === 'as,id' && ['evil', 'merlin?'].includes(k.as)));
    assert.doesNotMatch(JSON.stringify({ ...v, you: null }), roleValue, `view for ${id} leaks a role`);
  }
  for (let i = 0; i < 3; i++) s = runQuest(s, { fails: 1 });
  assert.deepEqual(A.viewFor(s, 'p0').roles, s.roles);
});

test('vote choices stay hidden until everyone has voted, then are public', () => {
  let s = A.createGame(players(5), NONE, seeded(11));
  s = act(s, leaderOf(s), { type: 'propose', team: ids(s).slice(0, 2) });
  s = act(s, 'p0', { type: 'vote', approve: false });
  const v1 = A.viewFor(s, 'p1');
  assert.deepEqual(v1.voted, ['p0']);
  assert.equal(v1.myVote, null);
  assert.equal(v1.lastVote, null);
  assert.equal(A.viewFor(s, 'p0').myVote, false);
  for (const id of ['p1', 'p2', 'p3', 'p4']) s = act(s, id, { type: 'vote', approve: true });
  const v = A.viewFor(s, 'p1');
  assert.deepEqual(v.lastVote.votes, { p0: false, p1: true, p2: true, p3: true, p4: true });
  assert.equal(v.lastVote.approved, true);
});

test('quest cards are anonymous: only the number of fails is revealed', () => {
  let s = A.createGame(players(5), NONE, seeded(12));
  s = runQuest(s, { fails: 1 });
  const v = A.viewFor(s, 'p0');
  assert.deepEqual(Object.keys(v.questResults[0]).sort(), ['fails', 'success', 'team']);
});

test('too many evil characters for the player count is refused', () => {
  assert.equal(A.normalizeOptions({ morgana: true, mordred: true }, 5).ok, false);
  assert.equal(A.normalizeOptions({ morgana: true }, 5).ok, true);
  assert.equal(A.normalizeOptions({ morgana: true, mordred: true, oberon: true }, 10).ok, true);
});

test('Lady of the Lake: used after quests 2-4, past holders immune, result private', () => {
  let s = A.createGame(players(7), { ...NONE, lady: true }, seeded(13));
  const firstHolder = s.lady.holder;
  assert.equal(firstHolder, s.players[(s.leader - 1 + 7) % 7].id, 'starts to the right of the first leader');
  s = runQuest(s);
  assert.notEqual(s.phase, 'lady', 'not after quest 1');
  s = runQuest(s, { fails: 1 });
  assert.equal(s.phase, 'lady');
  const holder = s.lady.holder;
  const other = ids(s).find((id) => id !== holder);
  rejectAct(s, other, { type: 'lady', target: holder }, /holder/);
  rejectAct(s, holder, { type: 'lady', target: holder });
  const target = ids(s).find((id) => id !== holder);
  s = act(s, holder, { type: 'lady', target });
  assert.equal(A.viewFor(s, holder).lady.results[0].allegiance, A.isEvil(s.roles[target]) ? 'evil' : 'good');
  for (const id of ids(s).filter((x) => x !== holder)) assert.equal(A.viewFor(s, id).lady.results[0].allegiance, null);
  s = runQuest(s);
  if (s.phase === 'lady') rejectAct(s, s.lady.holder, { type: 'lady', target: holder }, /already held/);
});
