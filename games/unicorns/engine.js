// Unstable Unicorns (2nd Edition base deck) rules engine: pure, no DOM.
// Source: Unstable Unicorns rulebook (2nd Edition) and the Unstable Games wiki
// card text; see docs/games-rules.md.
//
// Everything that happens is a task in `state.queue`. Tasks run one at a time;
// a task that needs a decision sets `state.prompt` and the engine waits for the
// prompted player's answer. All state is plain JSON so it can be cloned.
//
// Neigh timing uses the rulebook's "Option 2": players decide whether to Neigh
// a card before its targets are chosen.

import { CARDS, BABIES, BASE_DECK, TWO_PLAYER_REMOVED, isUnicornType, isNeighCard, nameLetters } from './cards.js';
import { shuffle, randInt, clone, ok, fail } from '../lib/rng.js';

export const meta = { id: 'unicorns', name: 'Unstable Unicorns', minPlayers: 2, maxPlayers: 8, options: [] };
export const HAND_LIMIT = 7;

export function normalizeOptions(_raw, n) {
  if (n < 2 || n > 8) return fail('Unstable Unicorns needs 2-8 players.');
  return { ok: true, options: {} };
}

/** Rulebook: 7 Unicorns to win with 2-5 players, 6 with 6-8 players. */
export const winThreshold = (n) => (n >= 6 ? 6 : 7);

// ---------------------------------------------------------------- setup

// `setup` is for tests: a fixed deck order (top = last, nothing dealt) and/or first player index.
export function createGame(players, _options, rng, { deckKeys, first } = {}) {
  const n = players.length;
  const s = {
    game: 'unicorns',
    players: players.map((p) => ({ id: p.id, name: p.name, hand: [], stable: [] })),
    defs: {},
    deck: [], discard: [], nursery: [],
    current: first ?? randInt(n, rng), // stands in for "whoever is wearing the most colors"
    phase: 'beginning',
    turn: null, turnNumber: 0, extraTurns: 0,
    queue: [], prompt: null, chain: null,
    winThreshold: winThreshold(n),
    winner: null, reason: '',
    log: [],
  };
  let next = 0;
  const mk = (key) => { const cid = `c${next++}`; s.defs[cid] = key; return cid; };
  const babies = shuffle([...BABIES], rng);
  for (const p of s.players) p.stable.push(mk(babies.pop()));
  s.nursery = babies.map(mk);
  let keys = deckKeys ? [...deckKeys] : BASE_DECK.flatMap(([k, c]) => Array(c).fill(k));
  if (!deckKeys && n === 2) {
    keys = keys.filter((k) => !TWO_PLAYER_REMOVED.has(k));
    // 2-player rules: each player starts with one Neigh in addition to 5 dealt cards.
    for (let i = 0; i < 2; i++) keys.splice(keys.indexOf('neigh'), 1);
    for (const p of s.players) p.hand.push(mk('neigh'));
  }
  if (!deckKeys) shuffle(keys, rng);
  // Ids are assigned after shuffling so an id never hints at a card's identity.
  s.deck = keys.map(mk); // top of the deck is the END of the array
  if (!deckKeys) for (let r = 0; r < 5; r++) for (const p of s.players) p.hand.push(s.deck.pop());
  s.log.push(`${s.players[s.current].name} goes first. ${s.winThreshold} Unicorns win.`);
  s.queue.push({ op: 'startTurn' });
  advance(s, rng);
  return s;
}

// ---------------------------------------------------------------- queries

const key = (s, cid) => s.defs[cid];
const card = (s, cid) => CARDS[s.defs[cid]];
export const playerById = (s, pid) => s.players.find((p) => p.id === pid);
const nameOf = (s, pid) => playerById(s, pid)?.name ?? '?';
const cname = (s, cid) => card(s, cid).name;
export const ownerOf = (s, cid) => s.players.find((p) => p.stable.includes(cid))?.id ?? null;
const blinded = (s, pid) => playerById(s, pid).stable.some((c) => key(s, c) === 'blinding_light');
const pandas = (s, pid) => playerById(s, pid).stable.some((c) => key(s, c) === 'pandamonium');

/** Does the card in pid's Stable currently have its effect? (Blinding Light strips Unicorn effects.) */
function active(s, cid, pid) {
  const t = card(s, cid).type;
  if (t === 'magical') return !blinded(s, pid);
  return t === 'upgrade' || t === 'downgrade';
}
export const hasActive = (s, pid, k) => playerById(s, pid).stable.some((c) => key(s, c) === k && active(s, c, pid));

/** A card in a Stable that counts as a "Unicorn card" for effects (Pandas do not). */
const stableUnicorn = (s, cid, pid) => isUnicornType(key(s, cid)) && !pandas(s, pid);

export function unicornCount(s, pid) {
  if (pandas(s, pid)) return 0;
  let n = 0;
  for (const c of playerById(s, pid).stable) {
    if (!isUnicornType(key(s, c))) continue;
    n += key(s, c) === 'ginormous_unicorn' && active(s, c, pid) ? 2 : 1;
  }
  return n;
}

function letters(s, pid) {
  if (pandas(s, pid)) return 0;
  return playerById(s, pid).stable.filter((c) => isUnicornType(key(s, c))).reduce((a, c) => a + nameLetters(key(s, c)), 0);
}

function matchKey(k, filter) {
  const t = CARDS[k].type;
  switch (filter) {
    case 'any': return true;
    case 'unicorn': return isUnicornType(k);
    case 'basic': return t === 'basic';
    case 'magic': return t === 'magic';
    case 'upgrade': return t === 'upgrade';
    case 'downgrade': return t === 'downgrade';
    case 'upgradeOrDowngrade': return t === 'upgrade' || t === 'downgrade';
    case 'neigh': return isNeighCard(k);
    case 'narwhal': return CARDS[k].name.includes('Narwhal');
    default: return false;
  }
}

function matchStable(s, cid, pid, filter) {
  if (filter === 'unicorn') return stableUnicorn(s, cid, pid);
  return matchKey(key(s, cid), filter);
}

/** Queen Bee: Basic Unicorns cannot enter any Stable except the Queen Bee owner's. */
export function canEnter(s, cid, dest) {
  if (card(s, cid).type !== 'basic') return true;
  return !s.players.some((p) => p.id !== dest && hasActive(s, p.id, 'queen_bee_unicorn'));
}

export function destroyable(s, cid, owner, byMagic) {
  if (isUnicornType(key(s, cid)) && !pandas(s, owner)) {
    if (hasActive(s, owner, 'rainbow_aura')) return false;
  }
  if (byMagic && key(s, cid) === 'magical_kittencorn' && active(s, cid, owner)) return false;
  return true;
}

const others = (s, pid) => s.players.filter((p) => p.id !== pid);
/** Players in turn order starting from pid. */
function fromPlayer(s, pid) {
  const i = s.players.findIndex((p) => p.id === pid);
  return [...s.players.slice(i), ...s.players.slice(0, i)];
}
const currentId = (s) => s.players[s.current].id;

function destroyTargets(s, pid, filter, byMagic) {
  const out = [];
  for (const o of others(s, pid)) for (const c of o.stable) if (matchStable(s, c, o.id, filter) && destroyable(s, c, o.id, byMagic)) out.push(c);
  return out;
}

function canPlayNeigh(s, pid) {
  return !hasActive(s, pid, 'slowdown') && !hasActive(s, pid, 'ginormous_unicorn');
}

/** Requirement check: a card whose mandatory effect is impossible cannot be played. */
export function playProblem(s, pid, cid, target) {
  const p = playerById(s, pid);
  if (!p.hand.includes(cid)) return 'That card is not in your hand.';
  const k = key(s, cid);
  const t = CARDS[k].type;
  if (t === 'instant') return 'Instant cards can only be played in response to another card.';
  if (t === 'basic' && !canEnter(s, cid, pid)) return 'Queen Bee Unicorn stops Basic Unicorns from entering your Stable.';
  if (t === 'upgrade' || t === 'downgrade') {
    if (!s.players.some((q) => q.id === target)) return `Choose a Stable to put the ${t} card in.`;
    if (t === 'upgrade' && hasActive(s, pid, 'broken_stable')) return 'Broken Stable: you cannot play Upgrade cards.';
  }
  if (t !== 'magic') return null;
  const anyOtherStable = others(s, pid).some((o) => o.stable.length > 0);
  switch (k) {
    case 'back_kick': return anyOtherStable ? null : "No other player has a card in their Stable.";
    case 'blatant_thievery': return others(s, pid).some((o) => o.hand.length) ? null : 'No other player has cards in hand.';
    case 'glitter_tornado': return s.players.some((o) => o.stable.length) ? null : 'There are no cards in any Stable.';
    case 'kiss_of_life': return s.discard.some((c) => isUnicornType(key(s, c)) && canEnter(s, c, pid)) ? null : 'There is no Unicorn card in the discard pile.';
    case 're_target': return s.players.some((o) => o.stable.some((c) => matchKey(key(s, c), 'upgradeOrDowngrade'))) ? null : 'There are no Upgrade or Downgrade cards in play.';
    case 'targeted_destruction':
      return destroyTargets(s, pid, 'upgrade', true).length || p.stable.some((c) => key(s, c) && card(s, c).type === 'downgrade') ? null : 'There is no Upgrade card to destroy or Downgrade card to sacrifice.';
    case 'two_for_one': return p.stable.length ? null : 'You have no card to sacrifice.';
    case 'unicorn_poison': return destroyTargets(s, pid, 'unicorn', true).length ? null : 'There is no Unicorn card you can destroy.';
    case 'unicorn_swap':
      return p.stable.some((c) => stableUnicorn(s, c, pid) && others(s, pid).some((o) => canEnter(s, c, o.id))) ? null : 'You have no Unicorn card to move.';
    default: return null;
  }
}

// ---------------------------------------------------------------- engine core

function pushFront(s, ...tasks) { s.queue.unshift(...tasks.filter(Boolean)); }

function endGame(s, winnerId, reason) {
  s.phase = 'over';
  s.winner = winnerId;
  s.reason = reason;
  s.prompt = null;
  s.queue = [];
  s.chain = null;
  s.log.push(reason);
}

function bestByTiebreak(s, ids) {
  const counts = ids.map((id) => unicornCount(s, id));
  const top = Math.max(...counts);
  let tied = ids.filter((_, i) => counts[i] === top);
  if (tied.length === 1) return { id: tied[0], how: 'most Unicorns' };
  const lets = tied.map((id) => letters(s, id));
  const topL = Math.max(...lets);
  tied = tied.filter((_, i) => lets[i] === topL);
  return tied.length === 1 ? { id: tied[0], how: 'most letters in Unicorn names' } : { id: null, how: 'tie' };
}

function winCheck(s) {
  const reached = s.players.filter((p) => unicornCount(s, p.id) >= s.winThreshold).map((p) => p.id);
  if (!reached.length) return false;
  const { id } = bestByTiebreak(s, reached);
  if (id) endGame(s, id, `${nameOf(s, id)} has ${unicornCount(s, id)} Unicorns and wins!`);
  else endGame(s, null, 'Players tied on Unicorns and letters: everyone loses.');
  return true;
}

function deckOut(s) {
  const { id, how } = bestByTiebreak(s, s.players.map((p) => p.id));
  if (id) endGame(s, id, `The deck ran out. ${nameOf(s, id)} wins with the ${how}.`);
  else endGame(s, null, 'The deck ran out and the top players tied on Unicorns and letters: everyone loses. Ouch.');
}

/** Tiny Stable is checked "at any time"; returns true if it queued a sacrifice. */
function tinyStableCheck(s) {
  for (const p of s.players) {
    if (hasActive(s, p.id, 'tiny_stable') && unicornCount(s, p.id) > 5) {
      if (s.queue.some((t) => t.tiny === p.id)) return false;
      pushFront(s, { op: 'sacrifice', p: p.id, filter: 'unicorn', optional: false, tiny: p.id, why: 'Tiny Stable' });
      return true;
    }
  }
  return false;
}

function advance(s, rng) {
  for (let guard = 0; guard < 5000; guard++) {
    if (s.phase === 'over') return;
    if (!s.prompt) {
      if (winCheck(s)) return;
      if (tinyStableCheck(s)) continue;
    }
    if (s.prompt || !s.queue.length) return;
    runTask(s, s.queue.shift(), rng);
  }
  throw new Error('Unstable Unicorns engine did not settle.');
}

/** Ask `player` to pick. `counts` lists the allowed number of picks. Forced choices are auto-picked. */
function choose(s, { player, label, choice = 'card', eligible, counts, then, reveal = null, optionLabels = null }) {
  const allowed = [...new Set(counts)].filter((n) => n <= eligible.length);
  if (allowed.every((n) => n === 0)) return; // nothing to choose (impossible action): disregard
  if (allowed.length === 1 && allowed[0] === eligible.length && choice !== 'option' && !reveal) {
    pushFront(s, { ...then, picks: [...eligible] });
    return;
  }
  s.prompt = { kind: 'choose', player, label, choice, eligible, counts: allowed, then, reveal, optionLabels };
}

function draw(s, pid, n) {
  const p = playerById(s, pid);
  for (let i = 0; i < n; i++) {
    if (!s.deck.length) { deckOut(s); return false; }
    p.hand.push(s.deck.pop());
  }
  return true;
}

function toDiscard(s, cid) { s.discard.push(cid); }

/** Put a card into pid's Stable, firing "enters your Stable" effects. */
function enterStable(s, cid, pid) {
  playerById(s, pid).stable.push(cid);
  const k = key(s, cid);
  if (isUnicornType(k)) {
    if (hasActive(s, pid, 'barbed_wire') && !pandas(s, pid)) pushFront(s, { op: 'discard', p: pid, n: 1, optional: false, why: 'Barbed Wire' });
    if (CARDS[k].type === 'magical' && active(s, cid, pid) && ENTER[k]) pushFront(s, ...ENTER[k](s, pid, cid));
  }
}

/** Take a card out of its Stable. `how`: sacrifice | destroy | return | move. */
function leaveStable(s, cid, how) {
  const pid = ownerOf(s, cid);
  if (!pid) return;
  const p = playerById(s, pid);
  const k = key(s, cid);
  const wasUnicorn = stableUnicorn(s, cid, pid);
  const hadEffect = active(s, cid, pid);
  p.stable.splice(p.stable.indexOf(cid), 1);
  const triggers = [];
  if (wasUnicorn && hasActive(s, pid, 'barbed_wire')) triggers.push({ op: 'discard', p: pid, n: 1, optional: false, why: 'Barbed Wire' });
  if (how !== 'move') {
    if (CARDS[k].type === 'baby') s.nursery.push(cid);
    else if (how === 'return') p.hand.push(cid);
    else if (CARDS[k].flyer && hadEffect) { p.hand.push(cid); s.log.push(`${cname(s, cid)} flies back to ${p.name}'s hand.`); }
    else toDiscard(s, cid);
    if (k === 'stabby_the_unicorn' && hadEffect && (how === 'sacrifice' || how === 'destroy')) {
      triggers.push({ op: 'destroy', p: pid, filter: 'unicorn', optional: true, why: 'Stabby the Unicorn' });
    }
  }
  pushFront(s, ...triggers);
}

function moveToStable(s, cid, dest) {
  leaveStable(s, cid, 'move');
  enterStable(s, cid, dest);
}

function shuffleDiscardIntoDeck(s, rng) {
  s.deck.push(...s.discard);
  s.discard = [];
  shuffle(s.deck, rng);
  s.log.push('The discard pile was shuffled into the deck.');
}

// ------------------------------------------------ "enters your Stable" effects

const ENTER = {
  alluring_narwhal: (s, p) => [{ op: 'steal', p, filter: 'upgrade', optional: true, why: 'Alluring Narwhal' }],
  americorn: (s, p) => [{ op: 'pullRandom', p }],
  annoying_flying_unicorn: (s, p) => [{ op: 'forceDiscard', p }],
  chainsaw_unicorn: (s, p) => [{ op: 'upDownTarget', p, optional: true, byMagic: false, why: 'Chainsaw Unicorn' }],
  classy_narwhal: (s, p) => [{ op: 'searchDeck', p, filter: 'upgrade', why: 'Classy Narwhal' }],
  dark_angel_unicorn: (s, p) => [{ op: 'sacrifice', p, filter: 'unicorn', optional: true, why: 'Dark Angel Unicorn', then: { op: 'bringFromDiscard', p, filter: 'unicorn' } }],
  extremely_destructive_unicorn: (s, p) => fromPlayer(s, p).map((q) => ({ op: 'sacrifice', p: q.id, filter: 'unicorn', optional: false, why: 'Extremely Destructive Unicorn' })),
  greedy_flying_unicorn: (s, p) => [{ op: 'draw', p, n: 1 }],
  llamacorn: (s, p) => fromPlayer(s, p).map((q) => ({ op: 'discard', p: q.id, n: 1, optional: false, why: 'Llamacorn' })),
  magical_flying_unicorn: (s, p) => [{ op: 'discardToHand', p, filter: 'magic', why: 'Magical Flying Unicorn' }],
  majestic_flying_unicorn: (s, p) => [{ op: 'discardToHand', p, filter: 'unicorn', why: 'Majestic Flying Unicorn' }],
  mermaid_unicorn: (s, p) => [{ op: 'returnCard', p, scope: 'others', why: 'Mermaid Unicorn' }],
  mother_goose_unicorn: (s, p) => [{ op: 'bringBaby', p }],
  narwhal_torpedo: (s, p) => [{ op: 'sacrificeAllDowngrades', p }],
  necromancer_unicorn: (s, p) => [{ op: 'discard', p, n: 2, filter: 'unicorn', optional: true, why: 'Necromancer Unicorn', then: { op: 'bringFromDiscard', p, filter: 'unicorn' } }],
  rainbow_unicorn: (s, p) => [{ op: 'basicFromHand', p }],
  seductive_unicorn: (s, p) => [{ op: 'discard', p, n: 1, optional: true, why: 'Seductive Unicorn', then: { op: 'steal', p, filter: 'unicorn', optional: false } }],
  shabby_the_narwhal: (s, p) => [{ op: 'searchDeck', p, filter: 'downgrade', why: 'Shabby the Narwhal' }],
  shark_with_a_horn: (s, p, cid) => [{ op: 'shark', p, cid }],
  swift_flying_unicorn: (s, p) => [{ op: 'discardToHand', p, filter: 'neigh', why: 'Swift Flying Unicorn' }],
  the_great_narwhal: (s, p) => [{ op: 'searchDeck', p, filter: 'narwhal', why: 'The Great Narwhal' }],
  unicorn_on_the_cob: (s, p) => [{ op: 'draw', p, n: 2, then: { op: 'discard', p, n: 1, optional: false, why: 'Unicorn on the Cob' } }],
  unicorn_oracle: (s, p) => [{ op: 'oracle', p }],
};

const MAGIC = {
  back_kick: (s, p) => [{ op: 'returnCard', p, scope: 'others', discardAfter: true, why: 'Back Kick' }],
  blatant_thievery: (s, p) => [{ op: 'blatant', p }],
  change_of_luck: (s, p) => [{ op: 'draw', p, n: 2, then: { op: 'discard', p, n: 3, optional: false, why: 'Change of Luck' } }, { op: 'extraTurn', p }],
  glitter_tornado: (s, p) => fromPlayer(s, p).map((q) => ({ op: 'returnCard', p, scope: q.id, why: 'Glitter Tornado' })),
  good_deal: (s, p) => [{ op: 'draw', p, n: 3, then: { op: 'discard', p, n: 1, optional: false, why: 'Good Deal' } }],
  kiss_of_life: (s, p) => [{ op: 'bringFromDiscard', p, filter: 'unicorn' }],
  mystical_vortex: (s, p) => [...fromPlayer(s, p).map((q) => ({ op: 'discard', p: q.id, n: 1, optional: false, why: 'Mystical Vortex' })), { op: 'shuffleDiscard' }],
  re_target: (s, p) => [{ op: 'reTarget', p }],
  reset_button: () => [{ op: 'resetButton' }],
  shake_up: (s, p) => [{ op: 'shakeUp', p }],
  targeted_destruction: (s, p) => [{ op: 'upDownTarget', p, optional: false, byMagic: true, why: 'Targeted Destruction' }],
  two_for_one: (s, p) => [{ op: 'sacrifice', p, filter: 'any', optional: false, why: 'Two-For-One', then: { op: 'destroy', p, filter: 'any', count: 2, byMagic: true, optional: false, why: 'Two-For-One' } }],
  unfair_bargain: (s, p) => [{ op: 'unfairBargain', p }],
  unicorn_poison: (s, p) => [{ op: 'destroy', p, filter: 'unicorn', byMagic: true, optional: false, why: 'Unicorn Poison' }],
  unicorn_swap: (s, p) => [{ op: 'unicornSwap', p }],
};

/** Optional "beginning of your turn" effects (Sadistic Ritual is mandatory and queued separately). */
const BOT = {
  rhinocorn: { can: () => true, tasks: (s, p) => [{ op: 'destroy', p, filter: 'unicorn', optional: true, why: 'Rhinocorn', then: { op: 'endTurnNow', p } }] },
  caffeine_overload: { can: (s, p) => playerById(s, p).stable.length > 0, tasks: (s, p) => [{ op: 'sacrifice', p, filter: 'any', optional: true, why: 'Caffeine Overload', then: { op: 'draw', p, n: 2 } }] },
  claw_machine: { can: (s, p) => playerById(s, p).hand.length >= 1, tasks: (s, p) => [{ op: 'discard', p, n: 1, optional: true, why: 'Claw Machine', then: { op: 'draw', p, n: 1 } }] },
  glitter_bomb: { can: (s, p) => playerById(s, p).stable.length > 0, tasks: (s, p) => [{ op: 'sacrifice', p, filter: 'any', optional: true, why: 'Glitter Bomb', then: { op: 'destroy', p, filter: 'any', optional: false, why: 'Glitter Bomb' } }] },
  rainbow_lasso: { can: (s, p) => playerById(s, p).hand.length >= 3, tasks: (s, p) => [{ op: 'discard', p, n: 3, optional: true, why: 'Rainbow Lasso', then: { op: 'steal', p, filter: 'unicorn', optional: false } }] },
  stable_artillery: { can: (s, p) => playerById(s, p).hand.length >= 2, tasks: (s, p) => [{ op: 'discard', p, n: 2, optional: true, why: 'Stable Artillery', then: { op: 'destroy', p, filter: 'unicorn', optional: false, why: 'Stable Artillery' } }] },
};

function botOptions(s) {
  const pid = currentId(s);
  return playerById(s, pid).stable.filter((c) => BOT[key(s, c)] && active(s, c, pid) && !s.turn.botUsed.includes(c) && BOT[key(s, c)].can(s, pid));
}

// ---------------------------------------------------------------- task runner

function runTask(s, t, rng) {
  const P = (id) => playerById(s, id);
  const why = t.why ? `${t.why}: ` : '';
  switch (t.op) {
    // ----- turn structure
    case 'startTurn': {
      const pid = currentId(s);
      s.turnNumber += 1;
      s.phase = 'beginning';
      s.turn = { actionsLeft: hasActive(s, pid, 'double_dutch') ? 2 : 1, played: 0, botUsed: [], endNow: false };
      s.log.push(`— ${nameOf(s, pid)}'s turn —`);
      const rituals = P(pid).stable.filter((c) => key(s, c) === 'sadistic_ritual');
      pushFront(s, ...rituals.map(() => ({ op: 'sacrifice', p: pid, filter: 'unicorn', optional: false, why: 'Sadistic Ritual', then: { op: 'draw', p: pid, n: 1 } })), { op: 'botMenu' });
      return;
    }
    case 'botMenu': {
      if (s.turn.endNow) { pushFront(s, { op: 'drawPhase' }); return; }
      const opts = botOptions(s);
      if (!opts.length) { pushFront(s, { op: 'drawPhase' }); return; }
      s.prompt = { kind: 'bot', player: currentId(s), label: 'Use beginning-of-turn effects, then draw.', eligible: opts };
      return;
    }
    case 'drawPhase': {
      if (s.turn.endNow) { pushFront(s, { op: 'endPhase' }); return; }
      if (!draw(s, currentId(s), 1)) return;
      pushFront(s, { op: 'actionPhase' });
      return;
    }
    case 'actionPhase':
      if (s.turn.endNow) { pushFront(s, { op: 'endPhase' }); return; }
      s.phase = 'action';
      s.prompt = { kind: 'action', player: currentId(s), label: s.turn.played ? 'Play another card or end your Action phase.' : 'Play a card or DRAW a card.' };
      return;
    case 'afterAction':
      pushFront(s, s.turn.actionsLeft > 0 && !s.turn.endNow ? { op: 'actionPhase' } : { op: 'endPhase' });
      return;
    case 'endTurnNow':
      s.turn.endNow = true;
      s.log.push(`${nameOf(s, t.p)}'s turn ends immediately.`);
      return;
    case 'endPhase': {
      s.phase = 'end';
      const pid = currentId(s);
      const over = P(pid).hand.length - HAND_LIMIT;
      pushFront(s, over > 0 ? { op: 'discard', p: pid, n: over, optional: false, why: 'Hand limit' } : null, { op: 'nextTurn' });
      return;
    }
    case 'nextTurn':
      if (s.extraTurns > 0) { s.extraTurns -= 1; s.log.push(`${nameOf(s, currentId(s))} takes another turn.`); }
      else s.current = (s.current + 1) % s.players.length;
      pushFront(s, { op: 'startTurn' });
      return;
    case 'extraTurn':
      s.extraTurns += 1;
      return;

    // ----- playing a card
    case 'resolvePlay': {
      const { cid, by, target } = t;
      if (t.stopped) { toDiscard(s, cid); s.log.push(`${cname(s, cid)} was Neigh'd.`); return; }
      const k = key(s, cid);
      const type = CARDS[k].type;
      if (type === 'magic') {
        toDiscard(s, cid);
        s.log.push(`${nameOf(s, by)} played ${cname(s, cid)}.`);
        pushFront(s, ...MAGIC[k](s, by));
      } else if (type === 'upgrade' || type === 'downgrade') {
        s.log.push(`${nameOf(s, by)} put ${cname(s, cid)} in ${nameOf(s, target)}'s Stable.`);
        enterStable(s, cid, target);
      } else {
        if (!canEnter(s, cid, by)) { toDiscard(s, cid); return; }
        s.log.push(`${nameOf(s, by)} played ${cname(s, cid)}.`);
        enterStable(s, cid, by);
      }
      return;
    }

    // ----- primitive actions
    case 'draw':
      if (draw(s, t.p, t.n)) { s.log.push(`${nameOf(s, t.p)} drew ${t.n} card${t.n > 1 ? 's' : ''}.`); pushFront(s, t.then); }
      return;
    case 'discard': {
      const filter = t.filter ?? 'any';
      const eligible = P(t.p).hand.filter((c) => matchKey(key(s, c), filter));
      const n = t.optional ? t.n : Math.min(t.n, eligible.length);
      if (n === 0) return;
      choose(s, {
        player: t.p, label: `${why}${t.optional ? 'You may DISCARD' : 'DISCARD'} ${n} card${n > 1 ? 's' : ''}${filter === 'unicorn' ? ' (Unicorn cards)' : ''}.`,
        eligible, counts: t.optional ? [0, n] : [n], then: { op: 'discardDo', p: t.p, need: t.n, then: t.then, tiny: t.tiny },
      });
      return;
    }
    case 'discardDo': {
      const p = P(t.p);
      for (const c of t.picks) { p.hand.splice(p.hand.indexOf(c), 1); toDiscard(s, c); }
      if (t.picks.length) s.log.push(`${p.name} discarded ${t.picks.map((c) => cname(s, c)).join(', ')}.`);
      if (t.picks.length === t.need) pushFront(s, t.then);
      return;
    }
    case 'sacrifice': {
      const filter = t.filter ?? 'any';
      const eligible = P(t.p).stable.filter((c) => matchStable(s, c, t.p, filter));
      choose(s, {
        player: t.p, label: `${why}${t.optional ? 'You may SACRIFICE' : 'SACRIFICE'} a${filter === 'unicorn' ? ' Unicorn' : ''} card.`,
        eligible, counts: t.optional ? [0, 1] : [1], then: { op: 'removePicks', how: 'sacrifice', by: t.p, then: t.then, tiny: t.tiny },
      });
      return;
    }
    case 'destroy': {
      const filter = t.filter ?? 'any';
      const count = t.count ?? 1;
      const eligible = destroyTargets(s, t.p, filter, !!t.byMagic);
      const most = Math.min(count, eligible.length);
      choose(s, {
        player: t.p, label: `${why}${t.optional ? 'You may DESTROY' : 'DESTROY'} ${count > 1 ? `${count} cards` : filter === 'unicorn' ? 'a Unicorn card' : 'a card'}.`,
        eligible, counts: t.optional ? [0, most] : [most], then: { op: 'removePicks', how: 'destroy', by: t.p, byMagic: !!t.byMagic, then: t.then },
      });
      return;
    }
    case 'removePicks': {
      const picks = t.picks;
      pushFront(s, ...picks.map((cid, i) => ({ op: 'removeAttempt', cid, how: t.how, by: t.by, byMagic: t.byMagic, tiny: t.tiny, then: i === picks.length - 1 ? t.then : null })));
      return;
    }
    case 'removeAttempt': {
      const owner = ownerOf(s, t.cid);
      if (!owner) return;
      const opts = ['allow'];
      if (key(s, t.cid) === 'unicorn_phoenix' && active(s, t.cid, owner) && P(owner).hand.length) opts.push('phoenix');
      if (t.how === 'destroy' && stableUnicorn(s, t.cid, owner)) {
        const knight = P(owner).stable.find((c) => c !== t.cid && key(s, c) === 'black_knight_unicorn' && active(s, c, owner));
        if (knight) opts.push('knight');
      }
      if (opts.length === 1) { pushFront(s, { ...t, op: 'removeReplace', picks: ['allow'] }); return; }
      s.prompt = {
        kind: 'choose', player: owner, choice: 'option', eligible: opts, counts: [1],
        label: `${cname(s, t.cid)} would be ${t.how === 'destroy' ? 'destroyed' : 'sacrificed'}.`,
        optionLabels: { allow: `Let it be ${t.how === 'destroy' ? 'destroyed' : 'sacrificed'}`, phoenix: 'Unicorn Phoenix: DISCARD a card instead', knight: 'Black Knight Unicorn: SACRIFICE it instead' },
        then: { ...t, op: 'removeReplace' },
      };
      return;
    }
    case 'removeReplace': {
      const owner = ownerOf(s, t.cid);
      if (!owner) return;
      const pick = t.picks[0];
      if (pick === 'phoenix') {
        s.log.push(`${nameOf(s, owner)} discards a card to save Unicorn Phoenix.`);
        pushFront(s, { op: 'discard', p: owner, n: 1, optional: false, why: 'Unicorn Phoenix', tiny: t.tiny });
        return;
      }
      if (pick === 'knight') {
        const knight = P(owner).stable.find((c) => c !== t.cid && key(s, c) === 'black_knight_unicorn');
        s.log.push(`${nameOf(s, owner)} sacrificed Black Knight Unicorn to save ${cname(s, t.cid)}.`);
        leaveStable(s, knight, 'sacrifice');
        return;
      }
      s.log.push(`${t.how === 'destroy' ? `${nameOf(s, t.by)} destroyed` : `${nameOf(s, owner)} sacrificed`} ${cname(s, t.cid)}${t.how === 'destroy' ? ` (${nameOf(s, owner)})` : ''}.`);
      leaveStable(s, t.cid, t.how);
      pushFront(s, t.then);
      return;
    }
    case 'steal': {
      const pool = t.from ? [P(t.from)] : others(s, t.p);
      const eligible = pool.flatMap((o) => o.stable.filter((c) => matchStable(s, c, o.id, t.filter) && canEnter(s, c, t.p)));
      choose(s, {
        player: t.p, label: `${why}${t.optional ? 'You may STEAL' : 'STEAL'} ${t.filter === 'upgrade' ? 'an Upgrade' : 'a Unicorn'} card.`,
        eligible, counts: t.optional ? [0, 1] : [1], then: { op: 'stealDo', p: t.p },
      });
      return;
    }
    case 'stealDo': {
      const cid = t.picks[0];
      if (!cid) return;
      s.log.push(`${nameOf(s, t.p)} stole ${cname(s, cid)} from ${nameOf(s, ownerOf(s, cid))}.`);
      moveToStable(s, cid, t.p);
      return;
    }
    case 'returnCard': {
      const pool = t.scope === 'others' ? others(s, t.p) : [P(t.scope)];
      const eligible = pool.flatMap((o) => o.stable);
      choose(s, {
        player: t.p, label: `${why}Return a card in ${t.scope === 'others' ? "another player's" : `${nameOf(s, t.scope)}'s`} Stable to their hand.`,
        eligible, counts: [1], then: { op: 'returnDo', discardAfter: !!t.discardAfter, by: t.p },
      });
      return;
    }
    case 'returnDo': {
      const cid = t.picks[0];
      const owner = ownerOf(s, cid);
      if (!owner) return;
      s.log.push(`${cname(s, cid)} returned to ${nameOf(s, owner)}'s ${card(s, cid).type === 'baby' ? 'Nursery' : 'hand'}.`);
      leaveStable(s, cid, 'return');
      if (t.discardAfter) pushFront(s, { op: 'discard', p: owner, n: 1, optional: false, why: 'Back Kick' });
      return;
    }
    case 'bringFromDiscard': {
      const eligible = s.discard.filter((c) => matchKey(key(s, c), t.filter) && canEnter(s, c, t.p));
      choose(s, { player: t.p, label: 'Bring a Unicorn card from the discard pile into your Stable.', eligible, counts: [1], then: { op: 'bringDo', p: t.p } });
      return;
    }
    case 'bringDo': {
      const cid = t.picks[0];
      s.discard.splice(s.discard.indexOf(cid), 1);
      s.log.push(`${nameOf(s, t.p)} brought ${cname(s, cid)} back from the discard pile.`);
      enterStable(s, cid, t.p);
      return;
    }
    case 'discardToHand': {
      const eligible = s.discard.filter((c) => matchKey(key(s, c), t.filter));
      choose(s, { player: t.p, label: `${why}You may add a card from the discard pile to your hand.`, eligible, counts: [0, 1], then: { op: 'discardToHandDo', p: t.p } });
      return;
    }
    case 'discardToHandDo': {
      const cid = t.picks[0];
      if (!cid) return;
      s.discard.splice(s.discard.indexOf(cid), 1);
      P(t.p).hand.push(cid);
      s.log.push(`${nameOf(s, t.p)} took ${cname(s, cid)} from the discard pile.`);
      return;
    }
    case 'searchDeck': {
      const eligible = s.deck.filter((c) => matchKey(key(s, c), t.filter));
      if (!eligible.length) { shuffle(s.deck, rng); s.log.push(`${nameOf(s, t.p)} searched the deck and found nothing.`); return; }
      s.prompt = { kind: 'choose', player: t.p, choice: 'card', label: `${why}You may take a card from the deck.`, eligible, counts: [0, 1], reveal: eligible, then: { op: 'searchDo', p: t.p } };
      return;
    }
    case 'searchDo': {
      const cid = t.picks[0];
      if (cid) {
        s.deck.splice(s.deck.indexOf(cid), 1);
        P(t.p).hand.push(cid);
        s.log.push(`${nameOf(s, t.p)} searched the deck and revealed ${cname(s, cid)}.`);
      }
      shuffle(s.deck, rng);
      return;
    }
    case 'bringBaby':
      if (!s.nursery.length) return;
      s.prompt = { kind: 'choose', player: t.p, choice: 'option', eligible: ['yes', 'no'], counts: [1], label: 'Mother Goose Unicorn: bring a Baby Unicorn from the Nursery?', optionLabels: { yes: 'Bring a Baby Unicorn', no: 'No thanks' }, then: { op: 'bringBabyDo', p: t.p } };
      return;
    case 'bringBabyDo':
      if (t.picks[0] !== 'yes' || !s.nursery.length) return;
      s.log.push(`${nameOf(s, t.p)} brought a Baby Unicorn from the Nursery.`);
      enterStable(s, s.nursery.pop(), t.p);
      return;
    case 'pullRandom': {
      const eligible = others(s, t.p).filter((o) => o.hand.length).map((o) => o.id);
      choose(s, { player: t.p, choice: 'player', label: "Americorn: you may pull a random card from another player's hand.", eligible, counts: [0, 1], then: { op: 'pullDo', p: t.p } });
      return;
    }
    case 'pullDo': {
      const from = t.picks[0];
      if (!from) return;
      const h = P(from).hand;
      const [cid] = h.splice(randInt(h.length, rng), 1);
      P(t.p).hand.push(cid);
      s.log.push(`${nameOf(s, t.p)} pulled a card from ${nameOf(s, from)}'s hand.`);
      return;
    }
    case 'forceDiscard': {
      const eligible = others(s, t.p).filter((o) => o.hand.length).map((o) => o.id);
      choose(s, { player: t.p, choice: 'player', label: 'Annoying Flying Unicorn: you may force another player to DISCARD a card.', eligible, counts: [0, 1], then: { op: 'forceDiscardDo' } });
      return;
    }
    case 'forceDiscardDo':
      if (t.picks[0]) pushFront(s, { op: 'discard', p: t.picks[0], n: 1, optional: false, why: 'Annoying Flying Unicorn' });
      return;
    case 'upDownTarget': {
      // Chainsaw Unicorn / Targeted Destruction: DESTROY an Upgrade card or SACRIFICE a Downgrade card.
      const eligible = [...destroyTargets(s, t.p, 'upgrade', t.byMagic), ...P(t.p).stable.filter((c) => card(s, c).type === 'downgrade')];
      choose(s, { player: t.p, label: `${why}DESTROY an Upgrade card or SACRIFICE a Downgrade card.`, eligible, counts: t.optional ? [0, 1] : [1], then: { op: 'upDownDo', p: t.p, byMagic: t.byMagic } });
      return;
    }
    case 'upDownDo': {
      const cid = t.picks[0];
      if (!cid) return;
      pushFront(s, { op: 'removeAttempt', cid, how: ownerOf(s, cid) === t.p ? 'sacrifice' : 'destroy', by: t.p, byMagic: t.byMagic });
      return;
    }
    case 'sacrificeAllDowngrades':
      for (const c of P(t.p).stable.filter((c) => card(s, c).type === 'downgrade')) { s.log.push(`${nameOf(s, t.p)} sacrificed ${cname(s, c)}.`); leaveStable(s, c, 'sacrifice'); }
      return;
    case 'basicFromHand': {
      const eligible = P(t.p).hand.filter((c) => card(s, c).type === 'basic' && canEnter(s, c, t.p));
      choose(s, { player: t.p, label: 'Rainbow Unicorn: you may bring a Basic Unicorn card from your hand into your Stable.', eligible, counts: [0, 1], then: { op: 'basicFromHandDo', p: t.p } });
      return;
    }
    case 'basicFromHandDo': {
      const cid = t.picks[0];
      if (!cid) return;
      const h = P(t.p).hand;
      h.splice(h.indexOf(cid), 1);
      s.log.push(`${nameOf(s, t.p)} brought ${cname(s, cid)} into their Stable.`);
      enterStable(s, cid, t.p);
      return;
    }
    case 'shark':
      if (ownerOf(s, t.cid) !== t.p) return;
      s.prompt = { kind: 'choose', player: t.p, choice: 'option', eligible: ['yes', 'no'], counts: [1], label: 'Shark With a Horn: SACRIFICE it to DESTROY a Unicorn card?', optionLabels: { yes: 'Sacrifice and destroy', no: 'Keep the shark' }, then: { op: 'sharkDo', p: t.p, cid: t.cid } };
      return;
    case 'sharkDo':
      if (t.picks[0] !== 'yes' || ownerOf(s, t.cid) !== t.p) return;
      pushFront(s, { op: 'removeAttempt', cid: t.cid, how: 'sacrifice', by: t.p, then: { op: 'destroy', p: t.p, filter: 'unicorn', optional: false, why: 'Shark With a Horn' } });
      return;
    case 'oracle': {
      const top = s.deck.slice(-3).reverse();
      if (!top.length) return;
      s.prompt = { kind: 'choose', player: t.p, choice: 'card', label: 'Unicorn Oracle: add one of the top cards to your hand.', eligible: top, counts: [1], reveal: top, then: { op: 'oracleKeep', p: t.p, top } };
      return;
    }
    case 'oracleKeep': {
      const cid = t.picks[0];
      s.deck.splice(s.deck.indexOf(cid), 1);
      P(t.p).hand.push(cid);
      s.log.push(`${nameOf(s, t.p)} looked at the top of the deck and took a card.`);
      const rest = t.top.filter((c) => c !== cid);
      if (rest.length === 2) s.prompt = { kind: 'choose', player: t.p, choice: 'card', label: 'Unicorn Oracle: choose the card to put on top of the deck.', eligible: rest, counts: [1], reveal: rest, then: { op: 'oracleOrder' } };
      return;
    }
    case 'oracleOrder': {
      const cid = t.picks[0];
      s.deck.splice(s.deck.indexOf(cid), 1);
      s.deck.push(cid);
      return;
    }
    case 'blatant': {
      const eligible = others(s, t.p).filter((o) => o.hand.length).map((o) => o.id);
      choose(s, { player: t.p, choice: 'player', label: "Blatant Thievery: look at another player's hand.", eligible, counts: [1], then: { op: 'blatantLook', p: t.p } });
      return;
    }
    case 'blatantLook': {
      const from = t.picks[0];
      const hand = [...P(from).hand];
      s.prompt = { kind: 'choose', player: t.p, choice: 'card', label: `Blatant Thievery: take a card from ${nameOf(s, from)}'s hand.`, eligible: hand, counts: [1], reveal: hand, then: { op: 'blatantTake', p: t.p, from } };
      return;
    }
    case 'blatantTake': {
      const cid = t.picks[0];
      const h = P(t.from).hand;
      h.splice(h.indexOf(cid), 1);
      P(t.p).hand.push(cid);
      s.log.push(`${nameOf(s, t.p)} took a card from ${nameOf(s, t.from)}'s hand.`);
      return;
    }
    case 'shuffleDiscard':
      shuffleDiscardIntoDeck(s, rng);
      return;
    case 'reTarget': {
      const eligible = s.players.flatMap((o) => o.stable.filter((c) => matchKey(key(s, c), 'upgradeOrDowngrade')));
      choose(s, { player: t.p, label: 'Re-Target: choose an Upgrade or Downgrade card to move.', eligible, counts: [1], then: { op: 'reTargetTo', p: t.p } });
      return;
    }
    case 'reTargetTo': {
      const cid = t.picks[0];
      const eligible = others(s, ownerOf(s, cid)).map((o) => o.id);
      choose(s, { player: t.p, choice: 'player', label: `Re-Target: move ${cname(s, cid)} to which Stable?`, eligible, counts: [1], then: { op: 'reTargetDo', cid } });
      return;
    }
    case 'reTargetDo':
      s.log.push(`${cname(s, t.cid)} moved to ${nameOf(s, t.picks[0])}'s Stable.`);
      moveToStable(s, t.cid, t.picks[0]);
      return;
    case 'resetButton':
      for (const p of s.players) for (const c of p.stable.filter((c) => matchKey(key(s, c), 'upgradeOrDowngrade'))) leaveStable(s, c, 'sacrifice');
      s.log.push('Every Upgrade and Downgrade card was sacrificed.');
      pushFront(s, { op: 'shuffleDiscard' });
      return;
    case 'shakeUp': {
      const p = P(t.p);
      s.deck.push(...p.hand, ...s.discard);
      p.hand = [];
      s.discard = [];
      shuffle(s.deck, rng);
      s.log.push(`${p.name} shuffled their hand and the discard pile into the deck.`);
      pushFront(s, { op: 'draw', p: t.p, n: 5 });
      return;
    }
    case 'unfairBargain': {
      const eligible = others(s, t.p).map((o) => o.id);
      choose(s, { player: t.p, choice: 'player', label: 'Unfair Bargain: trade hands with which player?', eligible, counts: [1], then: { op: 'unfairDo', p: t.p } });
      return;
    }
    case 'unfairDo': {
      const a = P(t.p), b = P(t.picks[0]);
      [a.hand, b.hand] = [b.hand, a.hand];
      s.log.push(`${a.name} traded hands with ${b.name}.`);
      return;
    }
    case 'unicornSwap': {
      const eligible = P(t.p).stable.filter((c) => stableUnicorn(s, c, t.p) && others(s, t.p).some((o) => canEnter(s, c, o.id)));
      choose(s, { player: t.p, label: 'Unicorn Swap: choose a Unicorn card in your Stable to give away.', eligible, counts: [1], then: { op: 'swapTo', p: t.p } });
      return;
    }
    case 'swapTo': {
      const cid = t.picks[0];
      const eligible = others(s, t.p).filter((o) => canEnter(s, cid, o.id)).map((o) => o.id);
      choose(s, { player: t.p, choice: 'player', label: `Unicorn Swap: move ${cname(s, cid)} to which player's Stable?`, eligible, counts: [1], then: { op: 'swapDo', p: t.p, cid } });
      return;
    }
    case 'swapDo': {
      const to = t.picks[0];
      s.log.push(`${nameOf(s, t.p)} moved ${cname(s, t.cid)} to ${nameOf(s, to)}'s Stable.`);
      moveToStable(s, t.cid, to);
      pushFront(s, { op: 'steal', p: t.p, from: to, filter: 'unicorn', optional: false, why: 'Unicorn Swap' });
      return;
    }
    default:
      throw new Error(`Unknown task ${t.op}`);
  }
}

// ---------------------------------------------------------------- Neigh windows

function chainTop(s) {
  const c = s.chain;
  return c.neighs.length ? c.neighs[c.neighs.length - 1] : { cid: c.cid, by: c.by };
}

/** Players who may respond to the top card right now. */
export function neighResponders(s) {
  const top = chainTop(s);
  if (key(s, top.cid) === 'super_neigh') return []; // Super Neigh cannot be Neigh'd
  if (hasActive(s, top.by, 'yay')) return []; // Yay: cards you play cannot be Neigh'd
  return s.players.filter((p) => p.id !== top.by && canPlayNeigh(s, p.id) && p.hand.some((c) => isNeighCard(key(s, c)))).map((p) => p.id);
}

function refreshChain(s) {
  const pending = neighResponders(s);
  if (pending.length) { s.prompt = { kind: 'neigh', pending, label: 'Neigh window' }; return; }
  closeChain(s);
}

/** Resolve the pile top-down: an odd number of Neighs stops the original card. */
function closeChain(s) {
  const c = s.chain;
  const stopped = c.neighs.length % 2 === 1;
  for (const n of c.neighs) toDiscard(s, n.cid);
  s.chain = null;
  s.prompt = null;
  pushFront(s, { op: 'resolvePlay', cid: c.cid, by: c.by, target: c.target, stopped });
}

// ---------------------------------------------------------------- actions

export function applyAction(state, pid, action, ctx = {}) {
  if (!action || typeof action.type !== 'string') return fail('Malformed action.');
  if (!playerById(state, pid)) return fail('You are not in this game.');
  if (state.phase === 'over') return fail('The game is over.');
  const rng = ctx.rng ?? Math.random;
  const s = clone(state);
  const pr = s.prompt;
  const me = playerById(s, pid);

  switch (action.type) {
    case 'play': {
      if (pr?.kind !== 'action' || pr.player !== pid) return fail('You can only play a card during your Action phase.');
      const problem = playProblem(s, pid, action.cid, action.target);
      if (problem) return fail(problem);
      me.hand.splice(me.hand.indexOf(action.cid), 1);
      s.turn.actionsLeft -= 1;
      s.turn.played += 1;
      s.prompt = null;
      const t = card(s, action.cid).type;
      s.chain = { cid: action.cid, by: pid, target: t === 'upgrade' || t === 'downgrade' ? action.target : null, neighs: [] };
      s.log.push(`${me.name} is playing ${cname(s, action.cid)}…`);
      pushFront(s, { op: 'afterAction' });
      refreshChain(s);
      break;
    }
    case 'drawCard': {
      if (pr?.kind !== 'action' || pr.player !== pid) return fail('You can only draw during your Action phase.');
      if (s.turn.played > 0) return fail('You already played a card this Action phase.');
      s.prompt = null;
      s.turn.actionsLeft = 0;
      if (draw(s, pid, 1)) { s.log.push(`${me.name} drew a card for their action.`); pushFront(s, { op: 'endPhase' }); }
      break;
    }
    case 'endActions': {
      if (pr?.kind !== 'action' || pr.player !== pid) return fail('It is not your Action phase.');
      if (s.turn.played === 0) return fail('You must play a card or DRAW a card.');
      s.prompt = null;
      s.turn.actionsLeft = 0;
      pushFront(s, { op: 'endPhase' });
      break;
    }
    case 'useEffect': {
      if (pr?.kind !== 'bot' || pr.player !== pid) return fail('You can only use that at the beginning of your turn.');
      if (!pr.eligible.includes(action.cid)) return fail('That effect is not available.');
      s.turn.botUsed.push(action.cid);
      s.prompt = null;
      pushFront(s, ...BOT[key(s, action.cid)].tasks(s, pid), { op: 'botMenu' });
      break;
    }
    case 'skipEffects': {
      if (pr?.kind !== 'bot' || pr.player !== pid) return fail('It is not your beginning of turn.');
      s.prompt = null;
      pushFront(s, { op: 'drawPhase' });
      break;
    }
    case 'neigh': {
      if (pr?.kind !== 'neigh') return fail('There is nothing to Neigh.');
      if (!pr.pending.includes(pid)) return fail('You cannot Neigh this card.');
      const cid = action.cid;
      if (!me.hand.includes(cid) || !isNeighCard(key(s, cid))) return fail('Choose a Neigh card from your hand.');
      me.hand.splice(me.hand.indexOf(cid), 1);
      s.chain.neighs.push({ cid, by: pid });
      s.log.push(`${me.name}: ${cname(s, cid)}!`);
      refreshChain(s);
      break;
    }
    case 'pass': {
      if (pr?.kind !== 'neigh' || !pr.pending.includes(pid)) return fail('You have nothing to pass on.');
      pr.pending = pr.pending.filter((x) => x !== pid);
      if (!pr.pending.length) closeChain(s);
      break;
    }
    case 'choose': {
      if (pr?.kind !== 'choose' || pr.player !== pid) return fail('You have nothing to choose.');
      const picks = action.picks;
      if (!Array.isArray(picks) || new Set(picks).size !== picks.length) return fail('Malformed choice.');
      if (!picks.every((x) => pr.eligible.includes(x))) return fail('That is not a valid choice.');
      if (!pr.counts.includes(picks.length)) return fail(`Choose ${pr.counts.filter(Boolean).join(' or ')}${pr.counts.includes(0) ? ' (or skip)' : ''}.`);
      s.prompt = null;
      pushFront(s, { ...pr.then, picks });
      break;
    }
    default:
      return fail(`Unknown action "${action.type}".`);
  }
  advance(s, rng);
  return ok(s);
}

// ---------------------------------------------------------------- views

export function viewFor(s, pid) {
  const over = s.phase === 'over';
  const cardRef = (cid) => ({ cid, key: s.defs[cid] });
  const pr = s.prompt;
  let prompt = null;
  if (pr) {
    prompt = { kind: pr.kind, player: pr.player ?? null, label: pr.label, mine: pr.kind === 'neigh' ? pr.pending.includes(pid) : pr.player === pid };
    if (prompt.mine && pr.kind !== 'neigh') {
      Object.assign(prompt, {
        choice: pr.choice ?? null,
        eligible: pr.eligible ?? null,
        counts: pr.counts ?? null,
        optionLabels: pr.optionLabels ?? null,
        reveal: pr.reveal ? pr.reveal.map(cardRef) : null,
      });
    }
  }
  const me = playerById(s, pid);
  let playable = null;
  if (pr?.kind === 'action' && pr.player === pid) {
    playable = me.hand.map((cid) => {
      const t = card(s, cid).type;
      const needsTarget = t === 'upgrade' || t === 'downgrade';
      const targets = needsTarget ? s.players.filter((p) => !playProblem(s, pid, cid, p.id)).map((p) => p.id) : [];
      const problem = needsTarget ? (targets.length ? null : playProblem(s, pid, cid, pid)) : playProblem(s, pid, cid, null);
      return { cid, ok: !problem, problem, needsTarget, targets };
    });
  }
  return {
    game: 'unicorns',
    you: pid,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      handCount: p.hand.length,
      // Hands are private, except your own, a Nanny Cam victim's, or after the game.
      hand: p.id === pid || over || hasActive(s, p.id, 'nanny_cam') ? p.hand.map(cardRef) : null,
      stable: p.stable.map(cardRef),
      unicorns: unicornCount(s, p.id),
    })),
    deckCount: s.deck.length,
    discard: s.discard.map(cardRef),
    nurseryCount: s.nursery.length,
    current: currentId(s),
    phase: s.phase,
    turn: s.turn ? { actionsLeft: s.turn.actionsLeft, played: s.turn.played } : null,
    prompt,
    playable,
    chain: s.chain ? { card: cardRef(s.chain.cid), by: s.chain.by, target: s.chain.target, neighs: s.chain.neighs.map((n) => ({ ...cardRef(n.cid), by: n.by })) } : null,
    winThreshold: s.winThreshold,
    winner: s.winner,
    reason: s.reason,
    log: s.log.slice(-40),
  };
}

export const isOver = (s) => s.phase === 'over';

/** Test/setup helper: create a card of `cardKey` in a zone ('hand' | 'stable' | 'deck' | 'discard'). */
export function addCard(s, cardKey, zone, pid = null) {
  if (!CARDS[cardKey]) throw new Error(`Unknown card ${cardKey}`);
  const cid = `t${Object.keys(s.defs).length}`;
  s.defs[cid] = cardKey;
  if (zone === 'deck') s.deck.push(cid);
  else if (zone === 'discard') s.discard.push(cid);
  else playerById(s, pid)[zone].push(cid);
  return cid;
}
