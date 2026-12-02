// Integration tests: real server on an ephemeral port, real WebSocket clients,
// a full game of each of the four games, and the room/limit edge cases.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createGameServer } from '../server/app.js';
import { TestClient } from './helpers/ws-client.js';
import { botAction } from './helpers/unicorn-bot.js';
import { seeded } from '../games/lib/rng.js';

let app;
let base;
let fakeNow = null;
before(async () => {
  app = createGameServer({ log: () => {}, sweepMs: 3600e3, heartbeatMs: 3600e3, now: () => fakeNow ?? Date.now(), rateBurst: 400, ratePerSec: 400 });
  const addr = await app.listen(0, '127.0.0.1');
  base = `127.0.0.1:${addr.port}`;
});
after(async () => { await app.close(); });

const url = () => `ws://${base}/ws`;
async function connect(n) {
  const cs = Array.from({ length: n }, () => new TestClient(url()));
  await Promise.all(cs.map((c) => c.opened));
  return cs;
}

/** Host creates a room, the others join. Returns clients, code and seat ids (seat order). */
async function room(game, names) {
  const clients = await connect(names.length);
  const created = await clients[0].request({ t: 'create', game, name: names[0] });
  assert.equal(created.t, 'room');
  const code = created.room.code;
  assert.match(code, /^[A-HJKMNP-Z]{5}$/);
  for (let i = 1; i < names.length; i++) {
    const marks = clients.map((c) => c.mark());
    const r = await clients[i].request({ t: 'join', code, name: names[i] });
    assert.equal(r.t, 'room', r.error);
    // Wait until everyone already seated has seen the join, so later replies are not stale.
    await Promise.all(clients.slice(0, i).map((c, j) => c.next((m) => m.t === 'room' && m.room.seats.length === i + 1, { from: marks[j] })));
  }
  const seats = clients.map((c) => c.messages.find((m) => m.t === 'welcome').seat);
  return { clients, code, seats };
}

/** Send from `actor`; on success wait until every connected client has the new room state. */
async function step(clients, actor, msg) {
  const marks = clients.map((c) => c.mark());
  actor.send(msg);
  const i = clients.indexOf(actor);
  const reply = await actor.next((m) => m.t === 'room' || m.t === 'error', { from: marks[i] });
  if (reply.t === 'room') await Promise.all(clients.map((c, j) => (c === actor || c.closed ? null : c.next((m) => m.t === 'room', { from: marks[j] }))));
  return reply;
}
const view = (c) => c.lastRoom.view;
const closeAll = (cs) => cs.forEach((c) => c.close());
const roomState = (code) => app.rooms.rooms.get(code).state;

// ------------------------------------------------------------------ full games

test('Avalon: full 5-player game over the wire; roles never leak; illegal intents rejected', async () => {
  const { clients, code, seats } = await room('avalon', ['Ann', 'Ben', 'Cat', 'Dan', 'Eve']);
  assert.equal((await step(clients, clients[1], { t: 'start' })).code, 'not_host');
  await step(clients, clients[0], { t: 'options', options: { percival: true, morgana: true } });
  assert.equal((await step(clients, clients[0], { t: 'start' })).t, 'room');
  const roles = roomState(code).roles;
  const bySeat = (id) => clients[seats.indexOf(id)];

  // Illegal: someone who is not the leader proposes; a loyal servant plays Fail.
  const leader = view(clients[0]).leader;
  const notLeader = clients.find((_, i) => seats[i] !== leader);
  assert.equal((await step(clients, notLeader, { t: 'action', action: { type: 'propose', team: seats.slice(0, 2) } })).code, 'illegal');

  let guard = 0;
  let checkedFail = false;
  while (view(clients[0]).phase !== 'over') {
    assert.ok(guard++ < 200, 'avalon game did not end');
    const v = view(clients[0]);
    if (v.phase === 'propose') {
      await step(clients, bySeat(v.leader), { t: 'action', action: { type: 'propose', team: seats.slice(0, v.teamSizes[v.quest]) } });
    } else if (v.phase === 'vote') {
      const id = seats.find((s) => !v.voted.includes(s));
      await step(clients, bySeat(id), { t: 'action', action: { type: 'vote', approve: true } });
    } else if (v.phase === 'quest') {
      const id = v.team.find((s) => !v.questPlayed.includes(s));
      const good = !['assassin', 'morgana', 'mordred', 'oberon', 'minion'].includes(roles[id]);
      if (good && !checkedFail) {
        assert.equal((await step(clients, bySeat(id), { t: 'action', action: { type: 'quest', card: 'fail' } })).code, 'illegal');
        checkedFail = true;
      }
      await step(clients, bySeat(id), { t: 'action', action: { type: 'quest', card: 'success' } });
    } else if (v.phase === 'assassinate') {
      const assassin = seats.find((s) => roles[s] === 'assassin');
      await step(clients, bySeat(assassin), { t: 'action', action: { type: 'assassinate', target: seats.find((s) => s !== assassin) } });
    }
  }
  assert.ok(checkedFail);
  assert.ok(['good', 'evil'].includes(view(clients[0]).winner));
  // Hidden information: every message each client ever received.
  const roleValue = /"(merlin|percival|servant|assassin|morgana|mordred|oberon|minion)"(?!:)/;
  clients.forEach((c, i) => {
    for (const m of c.messages.filter((x) => x.t === 'room' && x.view)) {
      assert.equal(m.view.you.role, roles[seats[i]]);
      if (m.view.phase === 'over') continue;
      assert.equal(m.view.roles, null);
      assert.doesNotMatch(JSON.stringify({ ...m.view, you: null }), roleValue);
    }
  });
  // Play again in the same room.
  assert.equal((await step(clients, clients[0], { t: 'restart' })).room.over, false);
  closeAll(clients);
});

test('Codenames: full game over the wire; operatives never receive the key card', async () => {
  const { clients, seats } = await room('codenames', ['Red Spy', 'Blue Spy', 'Red Op', 'Blue Op']);
  await step(clients, clients[0], { t: 'start' });
  assert.equal((await step(clients, clients[1], { t: 'action', action: { type: 'begin' } })).code, 'illegal', 'only the host begins');
  await step(clients, clients[0], { t: 'action', action: { type: 'begin' } });
  const role = (i) => view(clients[i]).players.find((p) => p.id === seats[i]);
  let guard = 0;
  while (view(clients[0]).phase !== 'over') {
    assert.ok(guard++ < 200);
    const v = view(clients[0]);
    const team = v.turn;
    const spy = clients.find((_, i) => role(i).team === team && role(i).spymaster);
    const op = clients.find((_, i) => role(i).team === team && !role(i).spymaster);
    if (v.phase === 'clue') {
      assert.equal((await step(clients, op, { t: 'action', action: { type: 'clue', word: 'ZZYZX', number: 1 } })).code, 'illegal');
      await step(clients, spy, { t: 'action', action: { type: 'clue', word: 'ZZYZX', number: 1 } });
    } else {
      const index = v.revealed.findIndex((r) => !r);
      await step(clients, op, { t: 'action', action: { type: 'guess', index } });
    }
  }
  assert.ok(['red', 'blue'].includes(view(clients[0]).winner));
  clients.forEach((c, i) => {
    const spymaster = i < 2;
    for (const m of c.messages.filter((x) => x.t === 'room' && x.view && x.view.phase !== 'setup' && x.view.phase !== 'over')) {
      m.view.key.forEach((k, idx) => {
        if (spymaster) assert.notEqual(k, null);
        else assert.equal(k === null, !m.view.revealed[idx], 'operative saw an unrevealed color');
      });
    }
  });
  closeAll(clients);
});

test('Chess: full game over the wire; illegal and out-of-turn moves rejected', async () => {
  const { clients, seats } = await room('chess', ['White', 'Black']);
  await step(clients, clients[0], { t: 'options', options: { hostColor: 'w' } });
  await step(clients, clients[0], { t: 'start' });
  const [w, b] = clients;
  assert.equal(view(w).you.color, 'w');
  assert.equal((await step(clients, b, { t: 'action', action: { type: 'move', from: 'e7', to: 'e5' } })).code, 'illegal');
  assert.equal((await step(clients, w, { t: 'action', action: { type: 'move', from: 'e2', to: 'e5' } })).code, 'illegal');
  for (const [c, from, to] of [[w, 'f2', 'f3'], [b, 'e7', 'e5'], [w, 'g2', 'g4'], [b, 'd8', 'h4']]) {
    const r = await step(clients, c, { t: 'action', action: { type: 'move', from, to } });
    assert.equal(r.t, 'room');
  }
  assert.deepEqual(view(w).result, { winner: 'b', reason: 'checkmate' });
  assert.equal(w.lastRoom.room.over, true);
  void seats;
  closeAll(clients);
});

test('Unstable Unicorns: full 3-player game over the wire; hands and deck stay private', async () => {
  const { clients, code, seats } = await room('unicorns', ['Uma', 'Vic', 'Wes']);
  await step(clients, clients[0], { t: 'start' });
  const rng = seeded(42);
  let guard = 0;
  let illegalChecked = false;
  while (!clients[0].lastRoom.room.over) {
    assert.ok(guard++ < 6000, 'unicorns game did not end');
    const actor = clients.find((c) => view(c).prompt?.mine);
    assert.ok(actor, 'someone must be prompted');
    if (!illegalChecked) {
      const idle = clients.find((c) => c !== actor);
      assert.equal((await step(clients, idle, { t: 'action', action: { type: 'drawCard' } })).code, 'illegal');
      illegalChecked = true;
    }
    const r = await step(clients, actor, { t: 'action', action: botAction(view(actor), rng) });
    assert.equal(r.t, 'room', r.error);
  }
  const final = roomState(code);
  assert.equal(final.phase, 'over');
  clients.forEach((c, i) => {
    for (const m of c.messages.filter((x) => x.t === 'room' && x.view)) {
      assert.equal(m.view.deck, undefined);
      if (m.view.phase === 'over') continue;
      for (const p of m.view.players) {
        if (p.id === seats[i]) continue;
        const nanny = p.stable.some((x) => x.key === 'nanny_cam');
        if (!nanny) assert.equal(p.hand, null, `${seats[i]} saw ${p.id}'s hand`);
      }
      if (m.view.prompt && !m.view.prompt.mine) assert.equal(m.view.prompt.reveal, undefined);
    }
  });
  closeAll(clients);
});

// ------------------------------------------------------------------ rooms

test('join errors: bad code, duplicate name, full room, game already started', async () => {
  const { clients, code } = await room('chess', ['A', 'B']);
  const [x] = await connect(1);
  assert.equal((await x.request({ t: 'join', code: 'ZZZZZ', name: 'X' })).code, 'bad_code');
  assert.equal((await x.request({ t: 'join', code, name: 'a' })).code, 'name_taken');
  assert.equal((await x.request({ t: 'join', code, name: 'C' })).code, 'full');
  const { clients: av, code: avCode } = await room('codenames', ['A', 'B', 'C', 'D']);
  await step(av, av[0], { t: 'start' });
  assert.equal((await x.request({ t: 'join', code: avCode, name: 'E' })).code, 'started');
  closeAll([...clients, ...av, x]);
});

test('reconnect: token resume and rejoin-by-name restore the seat and its private view', async () => {
  const { clients, code, seats } = await room('codenames', ['A', 'B', 'C', 'D']);
  await step(clients, clients[0], { t: 'start' });
  await step(clients, clients[0], { t: 'action', action: { type: 'begin' } });
  const token = clients[2].messages.find((m) => m.t === 'welcome').token;
  const before = view(clients[2]);
  const mark = clients[0].mark();
  clients[2].close();
  const dropped = await clients[0].next((m) => m.t === 'room' && m.room.seats.some((s) => s.id === seats[2] && !s.connected), { from: mark });
  assert.match(dropped.notice, /disconnected/);
  const [again] = await connect(1);
  const r = await again.request({ t: 'resume', code, token });
  assert.equal(r.you, seats[2]);
  assert.deepEqual(r.view.words, before.words);
  assert.ok(r.view.key.every((k) => k === null), 'still an operative view');
  // Rejoin by name after another disconnect.
  again.close();
  await clients[0].next((m) => m.t === 'room' && m.room.seats.some((s) => s.id === seats[2] && !s.connected));
  const [byName] = await connect(1);
  assert.equal((await byName.request({ t: 'join', code, name: 'c' })).you, seats[2]);
  // A bad token is refused.
  const [bad] = await connect(1);
  assert.equal((await bad.request({ t: 'resume', code, token: 'f'.repeat(32) })).code, 'bad_token');
  closeAll([...clients, byName, bad]);
});

test('host powers: only the host starts/kicks; leaving hands the host to the next player', async () => {
  const { clients, seats } = await room('avalon', ['H', 'G1', 'G2']);
  assert.equal((await step(clients, clients[1], { t: 'kick', seat: seats[2] })).code, 'not_host');
  const kickedMark = clients[2].mark();
  await step(clients.slice(0, 2), clients[0], { t: 'kick', seat: seats[2] });
  assert.ok(await clients[2].next((m) => m.t === 'kicked', { from: kickedMark }));
  assert.equal((await step(clients.slice(0, 2), clients[0], { t: 'start' })).t, 'error', 'too few players');
  // The host can end a game that cannot go on.
  const { clients: cn } = await room('codenames', ['A', 'B', 'C', 'D']);
  await step(cn, cn[0], { t: 'start' });
  assert.equal((await step(cn, cn[1], { t: 'lobby' })).code, 'not_host');
  const ended = await step(cn, cn[0], { t: 'lobby' });
  assert.equal(ended.room.phase, 'lobby');
  assert.match(ended.notice, /ended the game/);
  closeAll(cn);
  const mark = clients[1].mark();
  clients[0].send({ t: 'leave' });
  const r = await clients[1].next((m) => m.t === 'room', { from: mark });
  assert.equal(r.room.host, seats[1]);
  assert.match(r.notice, /left/);
  closeAll(clients);
});

test('protocol: malformed, unknown, oversized and flooding messages are refused', async () => {
  const [c] = await connect(1);
  assert.equal((await c.request('not json')).code, 'bad_message');
  assert.equal((await c.request({ t: 'nope' })).code, 'bad_message');
  assert.equal((await c.request({ t: 'create', game: 'poker', name: 'A' })).code, 'bad_message');
  assert.equal((await c.request({ t: 'create', game: 'chess', name: 'A', extra: 1 })).code, 'bad_message');
  assert.equal((await c.request({ t: 'create', game: 'chess', name: 'x'.repeat(40) })).code, 'bad_message');
  assert.equal((await c.request({ t: 'action', action: { type: 'move' } })).code, 'no_room');
  assert.equal((await c.request({ t: 'action', action: { type: 'x', deep: [[[[[[1]]]]]] } })).code, 'bad_message');
  c.send('x'.repeat(20000));
  await c.next(() => false, { allowClose: true });
  assert.equal(c.closed, true, 'oversized frame closes the socket');
});

test('rate limiting and origin checks', async () => {
  const strict = createGameServer({ log: () => {}, rateBurst: 5, ratePerSec: 1 });
  const addr = await strict.listen(0, '127.0.0.1');
  const c = new TestClient(`ws://127.0.0.1:${addr.port}/ws`);
  await c.opened;
  for (let i = 0; i < 8; i++) c.send({ t: 'leave' });
  const limited = await c.next((m) => m.code === 'rate_limited');
  assert.ok(limited);
  const evil = new TestClient(`ws://127.0.0.1:${addr.port}/ws`, { origin: 'https://evil.example' });
  await assert.rejects(evil.opened);
  const good = new TestClient(`ws://127.0.0.1:${addr.port}/ws`, { origin: 'https://williexia.github.io' });
  await good.opened;
  const health = await (await fetch(`http://127.0.0.1:${addr.port}/healthz`)).json();
  assert.equal(health.ok, true);
  assert.equal((await fetch(`http://127.0.0.1:${addr.port}/nope`)).status, 404);
  c.close(); good.close();
  await strict.close();
});

test('housekeeping: empty rooms expire; an absent host hands over; chess flags fall without a move', async () => {
  const t0 = Date.now();
  fakeNow = t0;
  try {
    const { clients, code } = await room('chess', ['A', 'B']);
    await step(clients, clients[0], { t: 'options', options: { hostColor: 'w', time: '3+2' } });
    await step(clients, clients[0], { t: 'start' });
    await step(clients, clients[0], { t: 'action', action: { type: 'move', from: 'e2', to: 'e4' } });
    // Black never moves: after 3 minutes the sweep notices the flag.
    fakeNow = t0 + 181e3;
    const mark = clients[0].mark();
    app.rooms.sweep();
    const r = await clients[0].next((m) => m.t === 'room', { from: mark });
    assert.equal(r.view.result.winner, 'w');
    // Host disconnects: after the grace period the other player becomes host.
    clients[0].close();
    await clients[1].next((m) => m.t === 'room' && m.room.seats.some((s) => !s.connected));
    fakeNow = t0 + 181e3 + 61e3;
    const mark2 = clients[1].mark();
    app.rooms.sweep();
    const handed = await clients[1].next((m) => m.t === 'room' && m.notice?.includes('now the host'), { from: mark2 });
    assert.equal(handed.room.host, handed.you);
    clients[1].close();
    await new Promise((res) => setTimeout(res, 100));
    fakeNow += 11 * 60e3;
    app.rooms.sweep();
    assert.equal(app.rooms.rooms.has(code), false, 'empty room expired');
  } finally {
    fakeNow = null;
  }
});

test('chess flag fall found while handling an action is broadcast at once', async () => {
  const t0 = Date.now();
  fakeNow = t0;
  try {
    const timed = async () => {
      const { clients } = await room('chess', ['W', 'B']);
      await step(clients, clients[0], { t: 'options', options: { hostColor: 'w', time: '3+2' } });
      await step(clients, clients[0], { t: 'start' });
      await step(clients, clients[0], { t: 'action', action: { type: 'move', from: 'e2', to: 'e4' } });
      return clients;
    };
    fakeNow = t0;
    const [w, b] = await timed();
    fakeNow = t0 + 181e3;
    // White claims Black's flag: the claim succeeds and both players see the result.
    const claimed = await step([w, b], w, { t: 'action', action: { type: 'flag' } });
    assert.equal(claimed.t, 'room');
    assert.equal(claimed.view.result.winner, 'w');
    assert.equal(view(b).result.winner, 'w');
    closeAll([w, b]);

    fakeNow = t0;
    const [w2, b2] = await timed();
    fakeNow = t0 + 181e3;
    // Black moves after their flag fell: the move is refused but the result still reaches both.
    const marks = [w2.mark(), b2.mark()];
    b2.send({ t: 'action', action: { type: 'move', from: 'e7', to: 'e5' } });
    const err = await b2.next((m) => m.t === 'error', { from: marks[1] });
    assert.equal(err.code, 'illegal');
    const seenW = await w2.next((m) => m.t === 'room' && m.view?.status === 'over', { from: marks[0] });
    const seenB = await b2.next((m) => m.t === 'room' && m.view?.status === 'over', { from: marks[1] });
    assert.equal(seenW.view.result.winner, 'w');
    assert.equal(seenB.view.result.winner, 'w');
    closeAll([w2, b2]);
  } finally {
    fakeNow = null;
  }
});

test('the host role always points at an existing seat', async () => {
  const { clients, code, seats } = await room('avalon', ['H', 'G1', 'G2']);
  const r = app.rooms.rooms.get(code);
  // Both guests drop, then the host leaves the lobby for good.
  clients[1].close();
  clients[2].close();
  await clients[0].next((m) => m.t === 'room' && m.room.seats.filter((s) => !s.connected).length === 2);
  clients[0].send({ t: 'leave' });
  await new Promise((res) => setTimeout(res, 100));
  assert.ok(app.rooms.rooms.has(code), 'room kept for the disconnected guests');
  assert.ok(r.seats.some((s) => s.id === r.host), 'host handed to a remaining (disconnected) seat');
  assert.notEqual(r.host, seats[0]);
  // A returning guest finds a working host who can start the game.
  const [g1] = await connect(1);
  const back = await g1.request({ t: 'join', code, name: 'G1' });
  assert.ok(back.room.seats.some((s) => s.id === back.room.host));
  // The sweep repairs a host id that matches no seat.
  r.host = 's999';
  const mark = g1.mark();
  app.rooms.sweep();
  const repaired = await g1.next((m) => m.t === 'room' && m.notice?.includes('now the host'), { from: mark });
  assert.ok(repaired.room.seats.some((s) => s.id === repaired.room.host));
  assert.equal(repaired.room.host, seats[1], 'a connected seat is preferred');
  closeAll([...clients, g1]);
});

test('room cap: the server refuses new rooms when full', async () => {
  const capped = createGameServer({ log: () => {}, limits: { maxRooms: 1 } });
  const addr = await capped.listen(0, '127.0.0.1');
  const a = new TestClient(`ws://127.0.0.1:${addr.port}/ws`);
  const b = new TestClient(`ws://127.0.0.1:${addr.port}/ws`);
  await Promise.all([a.opened, b.opened]);
  assert.equal((await a.request({ t: 'create', game: 'chess', name: 'A' })).t, 'room');
  assert.equal((await b.request({ t: 'create', game: 'chess', name: 'B' })).code, 'server_full');
  a.close(); b.close();
  await capped.close();
});
