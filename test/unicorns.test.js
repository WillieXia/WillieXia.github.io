import test from 'node:test';
import assert from 'node:assert/strict';
import * as U from '../games/unicorns/engine.js';
import { CARDS, BASE_DECK, TWO_PLAYER_REMOVED } from '../games/unicorns/cards.js';
import { seeded } from '../games/lib/rng.js';
import { botAction } from './helpers/unicorn-bot.js';

const players = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));

/** A controlled table: p0 to act, every hand empty, `deck` on top (last = top), fillers below. */
function scenario(n = 3, { deck = [], seed = 1 } = {}) {
  const s = U.createGame(players(n), {}, seeded(seed), { deckKeys: [...Array(40).fill('basic_orange'), ...deck, 'basic_yellow'], first: 0 });
  for (const p of s.players) p.hand = [];
  return s;
}
const add = (s, key, zone, pid) => U.addCard(s, key, zone, pid);
const P = (s, pid) => s.players.find((p) => p.id === pid);
const keys = (s, cids) => cids.map((c) => s.defs[c]);
const stableKeys = (s, pid) => keys(s, P(s, pid).stable);
const handKeys = (s, pid) => keys(s, P(s, pid).hand);
const turnOf = (s) => s.players[s.current].id;

function act(s, pid, action) {
  const r = U.applyAction(s, pid, action, { rng: seeded(3) });
  assert.ok(r.ok, `${action.type} by ${pid}: ${r.error}`);
  return r.state;
}
function refuse(s, pid, action, re) {
  const r = U.applyAction(s, pid, action, { rng: seeded(3) });
  assert.equal(r.ok, false, `${JSON.stringify(action)} by ${pid} should be refused`);
  if (re) assert.match(r.error, re);
}
const choose = (s, pid, picks) => act(s, pid, { type: 'choose', picks });
const play = (s, pid, cid, target) => act(s, pid, { type: 'play', cid, target });
const promptFor = (s) => s.prompt;

// ------------------------------------------------------------------ setup

test('setup: baby in every Stable, 5-card hands, Nursery, 114-card deck, win threshold', () => {
  const deckTotal = BASE_DECK.reduce((a, [, c]) => a + c, 0);
  assert.equal(deckTotal, 114, 'rulebook: 114 black-backed cards');
  for (let n = 2; n <= 8; n++) {
    const s = U.createGame(players(n), {}, seeded(n));
    for (const p of s.players) {
      assert.equal(p.stable.length, 1);
      assert.equal(CARDS[s.defs[p.stable[0]]].type, 'baby');
      const expected = (n === 2 ? 6 : 5) + (p.id === turnOf(s) ? 1 : 0); // first player has drawn
      assert.equal(p.hand.length, expected, `hand size for ${n} players`);
      assert.ok(p.hand.every((c) => CARDS[s.defs[c]].type !== 'baby'), 'babies never in hand');
    }
    assert.equal(s.nursery.length, 13 - n);
    assert.equal(s.winThreshold, n >= 6 ? 6 : 7);
    const all = Object.values(s.defs);
    if (n === 2) {
      assert.ok(!all.some((k) => TWO_PLAYER_REMOVED.has(k)), '2-player removals');
      assert.ok(s.players.every((p) => p.hand.some((c) => s.defs[c] === 'neigh')), 'each starts with a Neigh');
    } else {
      assert.equal(all.length, 127);
    }
  }
});

// ------------------------------------------------------------------ turn structure

test('turn: draw, then one action (play OR draw), then the next player', () => {
  let s = scenario(3, { deck: ['basic_green', 'basic_blue'] });
  add(s, 'basic_red', 'hand', 'p0');
  add(s, 'basic_purple', 'hand', 'p0');
  assert.equal(promptFor(s).kind, 'action');
  refuse(s, 'p1', { type: 'drawCard' }, /Action phase/);
  s = play(s, 'p0', P(s, 'p0').hand[0]);
  assert.equal(turnOf(s), 'p1', 'one action, then the turn passes');
  assert.deepEqual(handKeys(s, 'p1'), ['basic_blue'], 'p1 drew in their Draw phase');
  refuse(s, 'p0', { type: 'play', cid: P(s, 'p0').hand[0] }, /Action phase/);
  s = act(s, 'p1', { type: 'drawCard' });
  assert.deepEqual(handKeys(s, 'p1'), ['basic_blue', 'basic_green']);
  assert.equal(turnOf(s), 'p2');
  refuse(s, 'p2', { type: 'endActions' }, /must play a card or DRAW/);
});

test('end of turn: discard down to the hand limit of 7', () => {
  let s = scenario(3);
  for (let i = 0; i < 9; i++) add(s, 'basic_red', 'hand', 'p0');
  s = act(s, 'p0', { type: 'drawCard' }); // 10 cards
  assert.equal(promptFor(s).player, 'p0');
  assert.deepEqual(promptFor(s).counts, [3]);
  refuse(s, 'p0', { type: 'choose', picks: P(s, 'p0').hand.slice(0, 2) }, /Choose 3/);
  s = choose(s, 'p0', P(s, 'p0').hand.slice(0, 3));
  assert.equal(P(s, 'p0').hand.length, 7);
  assert.equal(turnOf(s), 'p1');
});

test('Instant cards cannot be played as an action', () => {
  const s = scenario(3);
  const n = add(s, 'neigh', 'hand', 'p0');
  refuse(s, 'p0', { type: 'play', cid: n }, /Instant/);
  refuse(s, 'p0', { type: 'play', cid: 'c999' }, /not in your hand/);
});

test('Upgrade and Downgrade cards need a target Stable; Downgrades usually go to opponents', () => {
  let s = scenario(3);
  const d = add(s, 'slowdown', 'hand', 'p0');
  refuse(s, 'p0', { type: 'play', cid: d }, /Choose a Stable/);
  s = play(s, 'p0', d, 'p2');
  assert.ok(stableKeys(s, 'p2').includes('slowdown'));
});

// ------------------------------------------------------------------ Neigh

test("Neigh stops a card; only players holding a playable Neigh are asked", () => {
  let s = scenario(3);
  const b = add(s, 'basic_red', 'hand', 'p0');
  const n1 = add(s, 'neigh', 'hand', 'p1');
  s = play(s, 'p0', b);
  assert.equal(promptFor(s).kind, 'neigh');
  assert.deepEqual(promptFor(s).pending, ['p1']);
  refuse(s, 'p2', { type: 'pass' });
  refuse(s, 'p0', { type: 'neigh', cid: n1 });
  s = act(s, 'p1', { type: 'neigh', cid: n1 });
  assert.ok(!stableKeys(s, 'p0').includes('basic_red'));
  assert.deepEqual(keys(s, s.discard.slice(-2)).sort(), ['basic_red', 'neigh']);
  assert.equal(turnOf(s), 'p1', "a Neigh'd card still used the action");
});

test('a Neigh can be Neighed: an even number of Neighs lets the card resolve', () => {
  let s = scenario(3);
  const b = add(s, 'basic_red', 'hand', 'p0');
  const n0 = add(s, 'neigh', 'hand', 'p0');
  const n1 = add(s, 'neigh', 'hand', 'p1');
  s = play(s, 'p0', b);
  s = act(s, 'p1', { type: 'neigh', cid: n1 });
  assert.deepEqual(promptFor(s).pending, ['p0'], 'the original player may answer');
  s = act(s, 'p0', { type: 'neigh', cid: n0 });
  assert.ok(stableKeys(s, 'p0').includes('basic_red'));
});

test('Super Neigh cannot be Neighed', () => {
  let s = scenario(3);
  const b = add(s, 'basic_red', 'hand', 'p0');
  add(s, 'neigh', 'hand', 'p0');
  add(s, 'neigh', 'hand', 'p2');
  const sn = add(s, 'super_neigh', 'hand', 'p1');
  s = play(s, 'p0', b);
  s = act(s, 'p1', { type: 'neigh', cid: sn });
  assert.equal(s.chain, null, 'window closed immediately');
  assert.ok(!stableKeys(s, 'p0').includes('basic_red'));
});

test('passing: when every eligible player passes, the card resolves', () => {
  let s = scenario(3);
  const b = add(s, 'basic_red', 'hand', 'p0');
  add(s, 'neigh', 'hand', 'p1');
  add(s, 'neigh', 'hand', 'p2');
  s = play(s, 'p0', b);
  s = act(s, 'p1', { type: 'pass' });
  assert.deepEqual(promptFor(s).pending, ['p2']);
  s = act(s, 'p2', { type: 'pass' });
  assert.ok(stableKeys(s, 'p0').includes('basic_red'));
});

test("Yay: your cards cannot be Neigh'd; Slowdown and Ginormous Unicorn stop you Neighing", () => {
  let s = scenario(3);
  add(s, 'yay', 'stable', 'p0');
  add(s, 'neigh', 'hand', 'p1');
  s = play(s, 'p0', add(s, 'basic_red', 'hand', 'p0'));
  assert.ok(stableKeys(s, 'p0').includes('basic_red'), 'no Neigh window under Yay');

  let t = scenario(3);
  add(t, 'neigh', 'hand', 'p1');
  add(t, 'slowdown', 'stable', 'p1');
  add(t, 'neigh', 'hand', 'p2');
  add(t, 'ginormous_unicorn', 'stable', 'p2');
  t = play(t, 'p0', add(t, 'basic_red', 'hand', 'p0'));
  assert.ok(stableKeys(t, 'p0').includes('basic_red'), 'neither p1 nor p2 may Neigh');

  // Blinding Light strips Ginormous Unicorn of its effect, so p2 may Neigh again.
  let u = scenario(3);
  add(u, 'neigh', 'hand', 'p2');
  add(u, 'ginormous_unicorn', 'stable', 'p2');
  add(u, 'blinding_light', 'stable', 'p2');
  u = play(u, 'p0', add(u, 'basic_red', 'hand', 'p0'));
  assert.deepEqual(promptFor(u).pending, ['p2']);
});

// ------------------------------------------------------------------ winning

test('7 Unicorns win with 2-5 players (Ginormous counts 2); 6 with 6-8; Pandas do not count', () => {
  let s = scenario(3);
  for (let i = 0; i < 5; i++) add(s, 'basic_red', 'stable', 'p0'); // baby + 5 = 6
  s = play(s, 'p0', add(s, 'basic_blue', 'hand', 'p0'));
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'p0');

  let g = scenario(4);
  for (let i = 0; i < 4; i++) add(g, 'basic_red', 'stable', 'p0'); // 5
  g = play(g, 'p0', add(g, 'ginormous_unicorn', 'hand', 'p0')); // +2 = 7
  assert.equal(g.winner, 'p0');

  let six = scenario(6);
  for (let i = 0; i < 4; i++) add(six, 'basic_red', 'stable', 'p0'); // 5
  six = play(six, 'p0', add(six, 'basic_blue', 'hand', 'p0'));
  assert.equal(six.winner, 'p0');

  let panda = scenario(3);
  for (let i = 0; i < 5; i++) add(panda, 'basic_red', 'stable', 'p0');
  add(panda, 'pandamonium', 'stable', 'p0');
  panda = play(panda, 'p0', add(panda, 'basic_blue', 'hand', 'p0'));
  assert.equal(panda.phase, 'action');
  assert.equal(U.unicornCount(panda, 'p0'), 0);
});

test('deck runs out: most Unicorns wins, then most letters, else everyone loses', () => {
  const empty = (s) => { s.deck = []; return s; };
  let s = empty(scenario(3));
  add(s, 'basic_red', 'stable', 'p1');
  s = act(s, 'p0', { type: 'drawCard' });
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'p1');

  // Tie on count (2 each): letters decide. "Unicorn on the Cob" beats "Basic Unicorn".
  let t = empty(scenario(3));
  for (const p of t.players) p.stable = [];
  add(t, 'basic_red', 'stable', 'p0'); add(t, 'basic_red', 'stable', 'p0');
  add(t, 'basic_red', 'stable', 'p1'); add(t, 'unicorn_on_the_cob', 'stable', 'p1');
  t = act(t, 'p0', { type: 'drawCard' });
  assert.equal(t.winner, 'p1');

  let u = empty(scenario(2));
  for (const p of u.players) p.stable = [];
  add(u, 'basic_red', 'stable', 'p0'); add(u, 'basic_red', 'stable', 'p1');
  u = act(u, 'p0', { type: 'drawCard' });
  assert.equal(u.phase, 'over');
  assert.equal(u.winner, null);
});

// ------------------------------------------------------------------ destruction rules

test('Unicorn Poison destroys; babies go back to the Nursery; impossible cards cannot be played', () => {
  let s = scenario(3);
  const baby = P(s, 'p1').stable[0];
  const nursery = s.nursery.length;
  add(s, 'basic_red', 'stable', 'p2');
  s = play(s, 'p0', add(s, 'unicorn_poison', 'hand', 'p0'));
  assert.equal(promptFor(s).player, 'p0');
  refuse(s, 'p0', { type: 'choose', picks: [P(s, 'p0').stable[0]] }, /not a valid choice/); // cannot destroy your own
  s = choose(s, 'p0', [baby]);
  assert.equal(s.nursery.length, nursery + 1);
  assert.ok(s.nursery.includes(baby));
  assert.equal(P(s, 'p1').stable.length, 0);

  const t = scenario(2);
  for (const p of t.players) p.stable = [];
  refuse(t, 'p0', { type: 'play', cid: add(t, 'unicorn_poison', 'hand', 'p0') }, /no Unicorn card you can destroy/);
});

test('Rainbow Aura protects Unicorns; Magical Kittencorn ignores Magic but not other effects', () => {
  const s = scenario(2);
  add(s, 'rainbow_aura', 'stable', 'p1');
  refuse(s, 'p0', { type: 'play', cid: add(s, 'unicorn_poison', 'hand', 'p0') }, /no Unicorn card/);

  const k = scenario(2);
  P(k, 'p1').stable = [];
  const kit = add(k, 'magical_kittencorn', 'stable', 'p1');
  refuse(k, 'p0', { type: 'play', cid: add(k, 'unicorn_poison', 'hand', 'p0') }, /no Unicorn card/);
  // Stable Artillery (an Upgrade effect, not Magic) can destroy it.
  let a = scenario(2, { deck: ['basic_red'] });
  P(a, 'p1').stable = [];
  const kit2 = add(a, 'magical_kittencorn', 'stable', 'p1');
  add(a, 'stable_artillery', 'stable', 'p1');
  for (let i = 0; i < 3; i++) add(a, 'basic_red', 'hand', 'p1');
  a = act(a, 'p0', { type: 'drawCard' }); // p1's turn begins
  assert.equal(promptFor(a).kind, 'bot');
  void kit;
  // p1's artillery targets p0's units only, so swap roles: give p0 the kittencorn instead.
  let b = scenario(2, { deck: ['basic_red', 'basic_red'] });
  P(b, 'p0').stable = [];
  const kit3 = add(b, 'magical_kittencorn', 'stable', 'p0');
  add(b, 'stable_artillery', 'stable', 'p1');
  for (let i = 0; i < 2; i++) add(b, 'basic_red', 'hand', 'p1');
  b = act(b, 'p0', { type: 'drawCard' });
  b = act(b, 'p1', { type: 'useEffect', cid: P(b, 'p1').stable.find((c) => b.defs[c] === 'stable_artillery') });
  b = choose(b, 'p1', P(b, 'p1').hand.slice(0, 2));
  assert.ok(!P(b, 'p0').stable.includes(kit3), 'artillery destroyed the kittencorn');
  void kit2;
});

test('Black Knight Unicorn may be sacrificed instead; Unicorn Phoenix may discard instead', () => {
  let s = scenario(2);
  const target = add(s, 'basic_red', 'stable', 'p1');
  add(s, 'black_knight_unicorn', 'stable', 'p1');
  s = play(s, 'p0', add(s, 'unicorn_poison', 'hand', 'p0'));
  s = choose(s, 'p0', [target]);
  assert.equal(promptFor(s).player, 'p1');
  assert.deepEqual(promptFor(s).eligible, ['allow', 'knight']);
  s = choose(s, 'p1', ['knight']);
  assert.ok(P(s, 'p1').stable.includes(target));
  assert.ok(!stableKeys(s, 'p1').includes('black_knight_unicorn'));

  let f = scenario(2);
  const phoenix = add(f, 'unicorn_phoenix', 'stable', 'p1');
  add(f, 'basic_red', 'hand', 'p1');
  f = play(f, 'p0', add(f, 'unicorn_poison', 'hand', 'p0'));
  f = choose(f, 'p0', [phoenix]);
  f = choose(f, 'p1', ['phoenix']);
  assert.ok(P(f, 'p1').stable.includes(phoenix));
  assert.ok(keys(f, f.discard).includes('basic_red'), 'discarded a card instead');
});

test('Stabby the Unicorn strikes back; flying Unicorns return to hand', () => {
  let s = scenario(2);
  const stabby = add(s, 'stabby_the_unicorn', 'stable', 'p1');
  const mine = add(s, 'basic_red', 'stable', 'p0');
  s = play(s, 'p0', add(s, 'unicorn_poison', 'hand', 'p0'));
  s = choose(s, 'p0', [stabby]);
  assert.equal(promptFor(s).player, 'p1', 'Stabby owner may destroy');
  s = choose(s, 'p1', [mine]);
  assert.ok(!P(s, 'p0').stable.includes(mine));

  let f = scenario(2);
  const greedy = add(f, 'greedy_flying_unicorn', 'stable', 'p1');
  f = play(f, 'p0', add(f, 'unicorn_poison', 'hand', 'p0'));
  f = choose(f, 'p0', [greedy]);
  assert.ok(P(f, 'p1').hand.includes(greedy));
});

// ------------------------------------------------------------------ downgrades / upgrades

test('Barbed Wire: a Unicorn entering your Stable makes you discard', () => {
  let s = scenario(3);
  add(s, 'barbed_wire', 'stable', 'p0');
  add(s, 'basic_green', 'hand', 'p0');
  s = play(s, 'p0', add(s, 'basic_red', 'hand', 'p0'));
  assert.ok(handKeys(s, 'p0').length === 0, 'the only other card was discarded');
});

test('Tiny Stable: more than 5 Unicorns forces a sacrifice', () => {
  let s = scenario(3);
  add(s, 'tiny_stable', 'stable', 'p0');
  for (let i = 0; i < 4; i++) add(s, 'basic_red', 'stable', 'p0'); // 5
  s = play(s, 'p0', add(s, 'basic_blue', 'hand', 'p0'));
  assert.equal(promptFor(s).player, 'p0');
  assert.match(promptFor(s).label, /Tiny Stable/);
  s = choose(s, 'p0', [P(s, 'p0').stable.find((c) => s.defs[c] === 'basic_red')]);
  assert.equal(U.unicornCount(s, 'p0'), 5);
});

test('Queen Bee keeps Basic Unicorns out of other Stables; Broken Stable blocks Upgrades', () => {
  const s = scenario(3);
  add(s, 'queen_bee_unicorn', 'stable', 'p1');
  refuse(s, 'p0', { type: 'play', cid: add(s, 'basic_red', 'hand', 'p0') }, /Queen Bee/);
  const b = scenario(3);
  add(b, 'broken_stable', 'stable', 'p0');
  refuse(b, 'p0', { type: 'play', cid: add(b, 'yay', 'hand', 'p0'), target: 'p0' }, /Broken Stable/);
});

test('Nanny Cam makes a hand visible to everyone; other hands stay private', () => {
  const s = scenario(3);
  add(s, 'basic_red', 'hand', 'p1');
  add(s, 'basic_red', 'hand', 'p2');
  add(s, 'nanny_cam', 'stable', 'p2');
  const v = U.viewFor(s, 'p0');
  assert.equal(v.players[1].hand, null);
  assert.equal(v.players[1].handCount, 1);
  assert.deepEqual(v.players[2].hand.map((c) => c.key), ['basic_red']);
});

test('Blinding Light: Unicorns entering have no effects', () => {
  let s = scenario(3, { deck: ['basic_green'] });
  add(s, 'blinding_light', 'stable', 'p0');
  s = play(s, 'p0', add(s, 'greedy_flying_unicorn', 'hand', 'p0'));
  assert.equal(P(s, 'p0').hand.length, 0, 'Greedy Flying Unicorn did not draw');
});

test('Double Dutch: two cards in one Action phase', () => {
  let s = scenario(3);
  add(s, 'double_dutch', 'stable', 'p1');
  s = act(s, 'p0', { type: 'drawCard' });
  const a = add(s, 'basic_red', 'hand', 'p1');
  const b = add(s, 'basic_blue', 'hand', 'p1');
  s = play(s, 'p1', a);
  assert.equal(turnOf(s), 'p1');
  refuse(s, 'p1', { type: 'drawCard' }, /already played/);
  s = play(s, 'p1', b);
  assert.equal(turnOf(s), 'p2');
});

test('Rhinocorn: destroy at the beginning of your turn, then the turn ends at once', () => {
  let s = scenario(2);
  add(s, 'rhinocorn', 'stable', 'p1');
  const victim = add(s, 'basic_red', 'stable', 'p0');
  s = act(s, 'p0', { type: 'drawCard' });
  assert.equal(promptFor(s).kind, 'bot');
  const handBefore = P(s, 'p1').hand.length;
  s = act(s, 'p1', { type: 'useEffect', cid: P(s, 'p1').stable.find((c) => s.defs[c] === 'rhinocorn') });
  s = choose(s, 'p1', [victim]);
  assert.equal(turnOf(s), 'p0', 'p1 skipped Draw and Action');
  assert.equal(P(s, 'p1').hand.length, handBefore);
});

test('Rhinocorn ending the turn also skips the remaining beginning-of-turn effects', () => {
  let s = scenario(2);
  add(s, 'rhinocorn', 'stable', 'p1');
  add(s, 'glitter_bomb', 'stable', 'p1');
  const victim = add(s, 'basic_red', 'stable', 'p0');
  s = act(s, 'p0', { type: 'drawCard' });
  assert.ok(promptFor(s).eligible.length >= 2, 'both effects offered at first');
  s = act(s, 'p1', { type: 'useEffect', cid: P(s, 'p1').stable.find((c) => s.defs[c] === 'rhinocorn') });
  s = choose(s, 'p1', [victim]);
  assert.equal(turnOf(s), 'p0', 'no further Glitter Bomb prompt after the turn ended');
  assert.notEqual(promptFor(s)?.kind === 'bot' && promptFor(s).player, 'p1');
});

test('Sadistic Ritual is mandatory at the beginning of your turn', () => {
  let s = scenario(2, { deck: ['basic_green', 'basic_green'] });
  add(s, 'sadistic_ritual', 'stable', 'p1');
  add(s, 'basic_red', 'stable', 'p1');
  s = act(s, 'p0', { type: 'drawCard' });
  assert.equal(promptFor(s).player, 'p1');
  assert.deepEqual(promptFor(s).counts, [1], 'cannot skip');
  s = choose(s, 'p1', [P(s, 'p1').stable.find((c) => s.defs[c] === 'basic_red')]);
  assert.equal(P(s, 'p1').hand.length, 2, 'ritual draw + Draw phase');
});

test('BOT upgrades: Claw Machine, Caffeine Overload, Glitter Bomb, Rainbow Lasso', () => {
  let s = scenario(2, { deck: Array(6).fill('basic_green') });
  for (const k of ['claw_machine', 'caffeine_overload', 'glitter_bomb', 'rainbow_lasso']) add(s, k, 'stable', 'p1');
  for (let i = 0; i < 4; i++) add(s, 'basic_red', 'hand', 'p1');
  const target = add(s, 'basic_purple', 'stable', 'p0');
  s = act(s, 'p0', { type: 'drawCard' });
  const cidOf = (k) => P(s, 'p1').stable.find((c) => s.defs[c] === k);
  assert.equal(promptFor(s).eligible.length, 4);
  s = act(s, 'p1', { type: 'useEffect', cid: cidOf('rainbow_lasso') });
  s = choose(s, 'p1', P(s, 'p1').hand.slice(0, 3));
  s = choose(s, 'p1', [target]);
  assert.ok(P(s, 'p1').stable.includes(target), 'lasso stole the unicorn');
  s = act(s, 'p1', { type: 'useEffect', cid: cidOf('claw_machine') });
  s = choose(s, 'p1', [P(s, 'p1').hand[0]]);
  assert.equal(P(s, 'p1').hand.length, 1, 'discard 1, draw 1');
  refuse(s, 'p1', { type: 'useEffect', cid: cidOf('claw_machine') }, /not available/);
  s = act(s, 'p1', { type: 'skipEffects' });
  assert.equal(promptFor(s).kind, 'action');
});

// ------------------------------------------------------------------ magic cards

test('Change of Luck: draw 2, discard 3, then take another turn', () => {
  let s = scenario(3);
  for (let i = 0; i < 2; i++) add(s, 'basic_red', 'hand', 'p0');
  s = play(s, 'p0', add(s, 'change_of_luck', 'hand', 'p0'));
  s = choose(s, 'p0', P(s, 'p0').hand.slice(0, 3));
  assert.equal(turnOf(s), 'p0');
  assert.equal(promptFor(s).kind, 'action');
});

test('Unfair Bargain swaps hands; Blatant Thievery reveals a hand only to the thief', () => {
  let s = scenario(3);
  const x = add(s, 'basic_red', 'hand', 'p2');
  s = play(s, 'p0', add(s, 'unfair_bargain', 'hand', 'p0'));
  s = choose(s, 'p0', ['p2']);
  assert.deepEqual(P(s, 'p0').hand, [x]);

  let t = scenario(3);
  const y = add(t, 'basic_red', 'hand', 'p1');
  add(t, 'basic_blue', 'hand', 'p1');
  t = play(t, 'p0', add(t, 'blatant_thievery', 'hand', 'p0'));
  // Only p1 has cards, so the player choice is forced and skipped.
  assert.equal(U.viewFor(t, 'p0').prompt.reveal.length, 2);
  assert.equal(U.viewFor(t, 'p1').prompt.reveal, undefined);
  assert.equal(U.viewFor(t, 'p2').prompt.eligible, undefined);
  t = choose(t, 'p0', [y]);
  assert.ok(P(t, 'p0').hand.includes(y));
});

test('Back Kick returns a card and makes its owner discard', () => {
  let s = scenario(2);
  const u = add(s, 'basic_red', 'stable', 'p1');
  add(s, 'basic_blue', 'hand', 'p1');
  s = play(s, 'p0', add(s, 'back_kick', 'hand', 'p0'));
  s = choose(s, 'p0', [u]);
  assert.equal(s.prompt.player, 'p1', 'p1 chooses what to discard');
  s = choose(s, 'p1', [u]);
  assert.ok(s.discard.includes(u));
  assert.equal(P(s, 'p1').hand.length, 2, 'kept one card, then drew for the turn');
});

test('Two-For-One: sacrifice a card, then destroy two', () => {
  let s = scenario(3);
  const mine = add(s, 'basic_red', 'stable', 'p0');
  const a = add(s, 'basic_red', 'stable', 'p1');
  const b = add(s, 'yay', 'stable', 'p2');
  s = play(s, 'p0', add(s, 'two_for_one', 'hand', 'p0'));
  s = choose(s, 'p0', [mine]);
  assert.deepEqual(promptFor(s).counts, [2]);
  s = choose(s, 'p0', [a, b]);
  assert.ok(!P(s, 'p1').stable.includes(a) && !P(s, 'p2').stable.includes(b));
});

test('Reset Button and Mystical Vortex shuffle the discard pile into the deck', () => {
  let s = scenario(3);
  add(s, 'yay', 'stable', 'p1');
  add(s, 'slowdown', 'stable', 'p2');
  const deckBefore = s.deck.length;
  s = play(s, 'p0', add(s, 'reset_button', 'hand', 'p0'));
  assert.ok(s.players.every((p) => p.stable.every((c) => !['upgrade', 'downgrade'].includes(CARDS[s.defs[c]].type))));
  assert.equal(s.discard.length, 0);
  assert.equal(s.deck.length, deckBefore + 3 - 1, 'yay, slowdown and the Reset Button went into the deck; p1 then drew');

  let v = scenario(3);
  for (const p of v.players) add(v, 'basic_red', 'hand', p.id);
  v = play(v, 'p0', add(v, 'mystical_vortex', 'hand', 'p0'));
  assert.ok(v.players.every((p) => p.id === 'p1' || p.hand.length === 0));
  assert.equal(v.discard.length, 0);
});

test('Re-Target, Targeted Destruction, Unicorn Swap, Kiss of Life, Good Deal, Shake Up, Glitter Tornado', () => {
  let s = scenario(3);
  const up = add(s, 'yay', 'stable', 'p1');
  s = play(s, 'p0', add(s, 're_target', 'hand', 'p0'));
  // The only Upgrade in play is picked automatically; choose where it goes.
  assert.deepEqual(s.prompt.eligible, ['p0', 'p2']);
  s = choose(s, 'p0', ['p0']);
  assert.ok(P(s, 'p0').stable.includes(up));

  let t = scenario(2);
  const down = add(t, 'slowdown', 'stable', 'p0');
  add(t, 'yay', 'stable', 'p1');
  t = play(t, 'p0', add(t, 'targeted_destruction', 'hand', 'p0'));
  t = choose(t, 'p0', [down]);
  assert.ok(!P(t, 'p0').stable.includes(down), 'sacrificed own downgrade');

  let w = scenario(2);
  const give = add(w, 'basic_red', 'stable', 'p0');
  const want = add(w, 'unicorn_on_the_cob', 'stable', 'p1');
  w = play(w, 'p0', add(w, 'unicorn_swap', 'hand', 'p0'));
  w = choose(w, 'p0', [give]);
  w = choose(w, 'p0', [want]);
  assert.ok(P(w, 'p1').stable.includes(give));
  assert.ok(P(w, 'p0').stable.includes(want));

  let k = scenario(2);
  const dead = add(k, 'basic_red', 'discard');
  k = play(k, 'p0', add(k, 'kiss_of_life', 'hand', 'p0'));
  assert.ok(P(k, 'p0').stable.includes(dead));

  let g = scenario(2, { deck: ['basic_green', 'basic_green', 'basic_green'] });
  g = play(g, 'p0', add(g, 'good_deal', 'hand', 'p0'));
  g = choose(g, 'p0', [P(g, 'p0').hand[0]]);
  assert.equal(P(g, 'p0').hand.length, 2);

  let u = scenario(2);
  add(u, 'basic_red', 'hand', 'p0');
  add(u, 'basic_red', 'discard');
  const total = u.deck.length + u.discard.length + 2;
  u = play(u, 'p0', add(u, 'shake_up', 'hand', 'p0'));
  assert.equal(P(u, 'p0').hand.length, 5);
  assert.equal(u.deck.length + u.discard.length + P(u, 'p0').hand.length + P(u, 'p1').hand.length, total);

  let gt = scenario(3);
  gt = play(gt, 'p0', add(gt, 'glitter_tornado', 'hand', 'p0'));
  assert.ok(gt.players.every((p) => p.stable.length === 0), 'every baby returned to the Nursery');
});

// ------------------------------------------------------------------ magical unicorn enter effects

test('enter effects: Extremely Destructive, Llamacorn, Seductive, Americorn, Annoying Flying', () => {
  let s = scenario(3);
  s = play(s, 'p0', add(s, 'extremely_destructive_unicorn', 'hand', 'p0'));
  while (s.prompt?.kind === 'choose') s = choose(s, s.prompt.player, [s.prompt.eligible[0]]);
  assert.ok(s.players.every((p) => p.stable.length <= 1));

  let l = scenario(3);
  for (const p of l.players) add(l, 'basic_red', 'hand', p.id);
  l = play(l, 'p0', add(l, 'llamacorn', 'hand', 'p0'));
  assert.ok(l.players.filter((p) => p.id !== 'p1').every((p) => p.hand.length === 0));

  let d = scenario(2);
  add(d, 'basic_red', 'hand', 'p0');
  const prize = add(d, 'basic_purple', 'stable', 'p1');
  d = play(d, 'p0', add(d, 'seductive_unicorn', 'hand', 'p0'));
  d = choose(d, 'p0', [P(d, 'p0').hand[0]]);
  d = choose(d, 'p0', [prize]);
  assert.ok(P(d, 'p0').stable.includes(prize));

  let a = scenario(2);
  const only = add(a, 'basic_red', 'hand', 'p1');
  a = play(a, 'p0', add(a, 'americorn', 'hand', 'p0'));
  a = choose(a, 'p0', ['p1']);
  assert.ok(P(a, 'p0').hand.includes(only));

  let f = scenario(3);
  add(f, 'basic_red', 'hand', 'p2');
  f = play(f, 'p0', add(f, 'annoying_flying_unicorn', 'hand', 'p0'));
  f = choose(f, 'p0', ['p2']);
  assert.equal(P(f, 'p2').hand.length, 0);
});

test('enter effects: searching the deck reveals only to the searcher; Oracle; Cob', () => {
  let s = scenario(2, { deck: ['yay'] });
  s.deck.unshift(add(s, 'rainbow_aura', 'deck'), add(s, 'narwhal', 'deck'));
  s.deck.pop(); s.deck.pop(); // addCard pushed duplicates on top; keep them at the bottom only
  s = play(s, 'p0', add(s, 'classy_narwhal', 'hand', 'p0'));
  const pv = U.viewFor(s, 'p0').prompt;
  assert.ok(pv.reveal.every((c) => CARDS[c.key].type === 'upgrade'));
  assert.equal(U.viewFor(s, 'p1').prompt.reveal, undefined);
  s = choose(s, 'p0', [pv.eligible[0]]);
  assert.equal(CARDS[s.defs[P(s, 'p0').hand[0]]].type, 'upgrade');

  let o = scenario(2, { deck: ['basic_green', 'yay', 'slowdown', 'neigh'] });
  o = play(o, 'p0', add(o, 'unicorn_oracle', 'hand', 'p0'));
  const top3 = U.viewFor(o, 'p0').prompt.reveal.map((c) => c.key);
  assert.deepEqual(top3, ['neigh', 'slowdown', 'yay']);
  o = choose(o, 'p0', [o.prompt.eligible[0]]);
  const yayCid = o.prompt.eligible.find((c) => o.defs[c] === 'yay');
  o = choose(o, 'p0', [yayCid]);
  assert.equal(o.defs[P(o, 'p1').hand[0]], 'yay', 'chosen card was put on top and p1 drew it');

  let c = scenario(2, { deck: ['basic_green', 'basic_green'] });
  c = play(c, 'p0', add(c, 'unicorn_on_the_cob', 'hand', 'p0'));
  c = choose(c, 'p0', [P(c, 'p0').hand[0]]);
  assert.equal(P(c, 'p0').hand.length, 1);
});

test('enter effects: flyers from the discard pile, Mermaid, Mother Goose, Torpedo, Necromancer, Rainbow, Shark, Chainsaw, Alluring, Dark Angel', () => {
  const run = (key, setup, drive) => {
    let s = scenario(3);
    setup(s);
    s = play(s, 'p0', add(s, key, 'hand', 'p0'));
    return drive(s);
  };
  // Magical / Majestic / Swift Flying Unicorn
  for (const [key, discardKey] of [['magical_flying_unicorn', 'good_deal'], ['majestic_flying_unicorn', 'basic_red'], ['swift_flying_unicorn', 'neigh']]) {
    let target;
    const s = run(key, (st) => { target = add(st, discardKey, 'discard'); }, (st) => choose(st, 'p0', [target]));
    assert.ok(P(s, 'p0').hand.includes(target), key);
  }
  let m;
  let s = run('mermaid_unicorn', (st) => { m = add(st, 'yay', 'stable', 'p1'); }, (st) => choose(st, 'p0', [m]));
  assert.ok(P(s, 'p1').hand.includes(m));
  s = run('mother_goose_unicorn', () => {}, (st) => choose(st, 'p0', ['yes']));
  assert.equal(stableKeys(s, 'p0').filter((k) => CARDS[k].type === 'baby').length, 2);
  s = run('narwhal_torpedo', (st) => { add(st, 'slowdown', 'stable', 'p0'); add(st, 'barbed_wire', 'stable', 'p0'); }, (st) => st);
  assert.ok(!stableKeys(s, 'p0').some((k) => CARDS[k].type === 'downgrade'));
  let dead;
  s = run('necromancer_unicorn', (st) => { add(st, 'basic_red', 'hand', 'p0'); add(st, 'basic_blue', 'hand', 'p0'); dead = add(st, 'rhinocorn', 'discard'); },
    (st) => { const t = choose(st, 'p0', P(st, 'p0').hand.slice(0, 2)); return choose(t, 'p0', [dead]); });
  assert.ok(P(s, 'p0').stable.includes(dead));
  let basic;
  s = run('rainbow_unicorn', (st) => { basic = add(st, 'basic_red', 'hand', 'p0'); }, (st) => choose(st, 'p0', [basic]));
  assert.ok(P(s, 'p0').stable.includes(basic));
  let prey;
  s = run('shark_with_a_horn', (st) => { prey = add(st, 'basic_red', 'stable', 'p2'); }, (st) => choose(choose(st, 'p0', ['yes']), 'p0', [prey]));
  assert.ok(!P(s, 'p2').stable.includes(prey));
  assert.ok(!stableKeys(s, 'p0').includes('shark_with_a_horn'));
  let up;
  s = run('chainsaw_unicorn', (st) => { up = add(st, 'yay', 'stable', 'p1'); }, (st) => choose(st, 'p0', [up]));
  assert.ok(!P(s, 'p1').stable.includes(up));
  s = run('alluring_narwhal', (st) => { up = add(st, 'rainbow_aura', 'stable', 'p2'); }, (st) => choose(st, 'p0', [up]));
  assert.ok(P(s, 'p0').stable.includes(up));
  let back;
  s = run('dark_angel_unicorn', (st) => { add(st, 'basic_red', 'stable', 'p0'); back = add(st, 'unicorn_phoenix', 'discard'); },
    (st) => { const t = choose(st, 'p0', [P(st, 'p0').stable.find((c) => st.defs[c] === 'basic_red')]); return choose(t, 'p0', [back]); });
  assert.ok(P(s, 'p0').stable.includes(back));
});

// ------------------------------------------------------------------ hidden information + fuzz

test('views: other hands, the deck order and private prompts are never exposed', () => {
  const s = U.createGame(players(4), {}, seeded(21));
  for (const p of s.players) {
    const v = U.viewFor(s, p.id);
    for (const q of v.players) {
      if (q.id === p.id) assert.equal(q.hand.length, P(s, p.id).hand.length);
      else assert.equal(q.hand, null);
    }
    assert.equal(v.deck, undefined);
    assert.equal(typeof v.deckCount, 'number');
    const text = JSON.stringify(v);
    for (const cid of s.deck) assert.ok(!text.includes(`"${cid}"`), 'deck card id leaked');
    for (const q of s.players) if (q.id !== p.id) for (const cid of q.hand) assert.ok(!text.includes(`"${cid}"`), 'hand card id leaked');
  }
});

test('random full games always finish, conserve cards and never leak hidden cards', () => {
  for (let seed = 1; seed <= 120; seed++) {
    const n = 2 + (seed % 7);
    const rng = seeded(seed);
    let s = U.createGame(players(n), {}, rng);
    let steps = 0;
    while (s.phase !== 'over') {
      assert.ok(++steps < 5000, `seed ${seed} did not finish`);
      const pid = s.prompt.kind === 'neigh' ? s.prompt.pending[0] : s.prompt.player;
      const view = U.viewFor(s, pid);
      const r = U.applyAction(s, pid, botAction(view, rng), { rng });
      assert.ok(r.ok, `seed ${seed}: ${r.error}`);
      s = r.state;
      if (s.prompt?.kind === 'choose') {
        assert.ok(s.prompt.eligible.length > 0 && s.prompt.counts.some((c) => c > 0), `seed ${seed}: empty choice prompt ${s.prompt.label}`);
      }
      const total = s.deck.length + s.discard.length + s.nursery.length + s.players.reduce((a, p) => a + p.hand.length + p.stable.length, 0) + (s.chain ? 1 + s.chain.neighs.length : 0);
      assert.equal(total, Object.keys(s.defs).length, `seed ${seed}: card conservation`);
      if (steps % 25 === 0 && s.phase !== 'over') {
        const other = s.players.find((p) => p.id !== pid);
        const text = JSON.stringify(U.viewFor(s, other.id));
        for (const q of s.players) {
          if (q.id === other.id || U.hasActive(s, q.id, 'nanny_cam')) continue;
          const visible = new Set([...s.discard, ...s.players.flatMap((x) => x.stable), ...(s.chain ? [s.chain.cid, ...s.chain.neighs.map((x) => x.cid)] : [])]);
          for (const cid of q.hand) if (!visible.has(cid)) assert.ok(!text.includes(`"${cid}"`), `seed ${seed}: ${q.id}'s hand leaked to ${other.id}`);
        }
      }
    }
  }
});
