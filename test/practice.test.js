import test from 'node:test';
import assert from 'node:assert/strict';
import { createPractice } from '../games/practice/session.js';
import { canAct } from '../games/practice/bots.js';
import { chooseAction as avalonAction } from '../games/practice/avalon.js';
import { chooseAction as codenamesAction } from '../games/practice/codenames.js';
import { chooseAction as unicornsAction } from '../games/practice/unicorns.js';
import { clueProblem } from '../games/codenames/engine.js';
import { seeded } from '../games/lib/rng.js';

const DELAY = 10;

async function practice(t, game, config = {}) {
  const updates = [];
  const errors = [];
  const session = createPractice(game, {
    name: 'Human', rng: seeded(1), now: () => Date.now(), botDelayMs: DELAY, ...config,
    onUpdate: (event) => updates.push(event), onError: (msg) => errors.push(msg),
  });
  t.after(() => session.stop());
  assert.equal(await session.start(), true);
  assert.equal(updates.length, 1, 'start publishes before resolving');
  return { session, updates, errors, latest: () => updates.at(-1), step: () => t.mock.timers.tick(DELAY) };
}

function mockClock(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1000 });
}

test('Chess publishes only legal progression, leaves the human turn idle, and cancels on stop', async (t) => {
  mockClock(t);
  const { session, updates, errors, latest, step } = await practice(t, 'chess');
  const { room, you, view } = latest();
  assert.equal(room.code, 'LOCAL');
  assert.equal(room.host, you);
  assert.equal(room.phase, 'playing');
  assert.equal(room.over, false);
  assert.deepEqual(room.seats, [
    { id: you, name: 'Human', connected: true, bot: false },
    { id: 's2', name: 'Bot 1', connected: true, bot: true },
  ]);
  assert.equal(view.you.color, 'w');
  assert.equal(await session.start(), false);
  step();
  assert.equal(updates.length, 1);

  assert.equal(session.send({ type: 'move', from: 'e2', to: 'e5' }), false);
  assert.match(errors.shift(), /Illegal move/);
  assert.equal(updates.length, 1);
  assert.equal(session.send({ type: 'move', from: 'e2', to: 'e4' }), true);
  assert.deepEqual(latest().view.moves, ['e4']);
  const legal = latest().view.legal;
  step();
  const { lastMove } = latest().view;
  assert.ok(legal.some((m) => m.from === lastMove.from && m.to === lastMove.to));
  assert.equal(latest().view.moves.length, 2);
  assert.equal(latest().view.turn, 'w');
  const paused = updates.length;
  t.mock.timers.tick(100);
  assert.equal(updates.length, paused);

  const whiteMove = latest().view.legal[0];
  assert.equal(session.send({ type: 'move', ...whiteMove }), true);
  const stopped = updates.length;
  session.stop();
  session.stop();
  t.mock.timers.tick(100);
  assert.equal(updates.length, stopped);
  assert.equal(await session.start(), false);
  assert.equal(session.send({ type: 'resign' }), false);
  assert.deepEqual(errors, []);
});

test('timed Chess flags on its deadline while waiting for the human', async (t) => {
  mockClock(t);
  const { session, updates, errors, latest, step } = await practice(t, 'chess', { options: { time: '3+2', hostColor: 'b' } });
  assert.equal(latest().view.turn, 'w');
  assert.equal(latest().view.you.color, 'b');
  step();
  assert.equal(latest().view.moves.length, 1);
  assert.equal(latest().view.turn, 'b');
  t.mock.timers.tick(latest().view.clock.b - 1);
  assert.equal(updates.length, 2);
  t.mock.timers.tick(1);
  assert.equal(latest().room.over, true);
  assert.match(latest().view.result.reason, /Black ran out of time/);
  assert.equal(latest().view.result.winner, 'w');
  assert.equal(updates.length, 3);
  t.mock.timers.tick(500);
  assert.equal(updates.length, 3);
  assert.deepEqual(errors, []);
  session.stop();
});

test('stopping while the selected engine is loading suppresses callbacks', async (t) => {
  mockClock(t);
  const session = createPractice('chess', {
    options: { hostColor: 'b' },
    onUpdate: () => assert.fail('update after stop'),
    onError: () => assert.fail('error after stop'),
  });
  const startup = session.start();
  assert.equal(session.send({ type: 'resign' }), false);
  session.stop();
  assert.equal(await startup, false);
  t.mock.timers.tick(1000);
});

test('stopping during the first update cannot leave a bot timer behind', async (t) => {
  mockClock(t);
  let count = 0;
  const session = createPractice('chess', {
    options: { hostColor: 'b' }, botDelayMs: DELAY,
    onUpdate: () => { count += 1; session.stop(); },
  });
  assert.equal(await session.start(), true);
  t.mock.timers.tick(100);
  assert.equal(count, 1);
});

async function driveRound(t, game, config, humanAction, inspect) {
  const p = await practice(t, game, config);
  const humanRng = seeded(42);
  for (let turn = 0; turn < 400; turn++) {
    const event = p.latest();
    if (event.room.over) {
      p.session.stop();
      return event;
    }
    inspect(event);
    const before = p.updates.length;
    if (canAct(event.view)) {
      const action = humanAction(event.view, humanRng);
      assert.ok(action, `no human action in ${game}/${event.view.phase}`);
      assert.ok(p.session.send(action), `${game}/${event.view.phase}/${action.type}: ${p.errors.at(-1)}`);
    } else {
      p.step();
    }
    assert.deepEqual(p.errors, []);
    assert.equal(p.updates.length, before + 1, `no progression in ${game}/${event.view.phase}`);
  }
  assert.fail(`${game} round did not finish`);
}

test('default Avalon uses five seats and omits Lady of the Lake', async (t) => {
  mockClock(t);
  const over = await driveRound(t, 'avalon', {}, avalonAction, ({ room, view }) => {
    assert.equal(room.seats.length, 5);
    assert.equal(room.options.lady, false);
    assert.equal(view.lady, null);
    assert.equal(view.roles, null);
  });
  assert.ok(over.view.winner);
});

test('Avalon bots finish votes, quests, Lady and assassination with scoped views', async (t) => {
  mockClock(t);
  const botPhases = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const over = await driveRound(t, 'avalon', { options: { lady: true, mordred: true }, rng: seeded(seed) }, avalonAction, ({ view, room, you }) => {
      assert.equal(room.seats.length, 7, 'grow the table to fit optional evil roles');
      assert.equal(view.roles, null);
      for (const result of view.lady.results) {
        assert.equal(result.allegiance === null, result.by !== you);
      }
      if (!canAct(view)) botPhases.add(view.phase);
    });
    assert.ok(over.view.winner);
    assert.equal(Object.keys(over.view.roles).length, 7);
  }
  assert.deepEqual([...botPhases].sort(), ['assassinate', 'lady', 'propose', 'quest', 'vote']);
});

test('Codenames gives scoped clues, waits for the human operative, guesses as blue, and redeals', async (t) => {
  mockClock(t);
  const { session, updates, errors, latest, step } = await practice(t, 'codenames');
  const { view, you } = latest();
  assert.deepEqual(view.you, { id: you, team: 'red', spymaster: false });
  assert.equal(view.words.length, 25);
  assert.ok(view.key.every((k) => k === null));
  step();
  assert.equal(latest().view.phase, 'guess');
  assert.equal(latest().view.turn, 'red');
  assert.ok(/^\p{L}+$/u.test(latest().view.clue.word));
  assert.equal(clueProblem(view, latest().view.clue.word), null);
  const paused = updates.length;
  t.mock.timers.tick(100);
  assert.equal(updates.length, paused);

  let blueGuess = false;
  const humanRng = seeded(13);
  for (let turn = 0; turn < 100 && !latest().room.over; turn++) {
    const before = latest().view;
    if (canAct(before)) assert.ok(session.send(codenamesAction(before, humanRng)));
    else step();
    const after = latest().view;
    if (before.turn === 'blue' && before.phase === 'guess' && after.revealed.some((r, i) => r && !before.revealed[i])) blueGuess = true;
    assert.ok(after.key.every((k, i) => after.phase === 'over' || after.revealed[i] === (k !== null)));
  }
  assert.deepEqual(errors, []);
  assert.ok(blueGuess);
  assert.ok(latest().room.over);
  const dealt = latest().view.words;
  assert.equal(session.send({ type: 'newRound' }), true);
  assert.equal(latest().view.phase, 'clue');
  assert.equal(latest().room.over, false);
  assert.notDeepEqual(latest().view.words, dealt);
  assert.ok(latest().view.key.every((k) => k === null));
});

test('Codenames operative ranks visible semantic matches without reading a key', () => {
  const view = {
    game: 'codenames', phase: 'guess', turn: 'blue', you: { team: 'blue', spymaster: false },
    clue: { word: 'CITRUS', number: 1 }, guessesMade: 0,
    words: ['TABLE', 'LEMON', 'MOUNTAIN'], revealed: [false, false, false],
    get key() { assert.fail('operative read key'); },
  };
  assert.deepEqual(codenamesAction(view, seeded(1)), { type: 'guess', index: 1 });
});

test('Unstable Unicorns bot answers every prompt type and other hands stay private', async (t) => {
  mockClock(t);
  const botPrompts = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const over = await driveRound(t, 'unicorns', { rng: seeded(seed) }, unicornsAction, ({ view, you }) => {
      const human = view.players.find((p) => p.id === you);
      assert.equal(human.hand.length, human.handCount);
      for (const bot of view.players.filter((p) => p.id !== you)) {
        if (!bot.stable.some((c) => c.key === 'nanny_cam')) assert.equal(bot.hand, null);
      }
      if (!canAct(view)) {
        assert.equal(view.prompt.eligible, undefined);
        assert.equal(view.prompt.reveal, undefined);
        botPrompts.add(view.prompt.kind);
      }
    });
    assert.ok(over.view.winner || over.view.reason);
  }
  assert.deepEqual([...botPrompts].sort(), ['action', 'bot', 'choose', 'neigh']);
});

test('the UI cannot mutate session snapshots or settings', async (t) => {
  mockClock(t);
  const { session, latest, step } = await practice(t, 'codenames');
  const snapshot = latest();
  snapshot.room.seats[0].name = 'changed';
  snapshot.view.words[0] = 'CHANGED';
  snapshot.view.you.team = 'blue';
  step();
  assert.equal(latest().room.seats[0].name, 'Human');
  assert.notEqual(latest().view.words[0], 'CHANGED');
  assert.equal(latest().view.you.team, 'red');
  session.stop();
});
