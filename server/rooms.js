// Room and seat management for the game server. Pure logic: it talks to
// "clients" (anything with send(obj) and close()), so it is testable without
// sockets. All game state lives here; clients only ever receive their own view.

import { randomBytes, randomInt } from 'node:crypto';
import { CODE_ALPHABET, CODE_LENGTH } from './protocol.js';
import { cryptoRng } from '../games/lib/rng.js';
import * as avalon from '../games/avalon/engine.js';
import * as codenames from '../games/codenames/engine.js';
import * as chess from '../games/chess/engine.js';
import * as unicorns from '../games/unicorns/engine.js';

export const ENGINES = { avalon, codenames, chess, unicorns };

export const DEFAULT_LIMITS = {
  maxRooms: 200,
  emptyRoomTtlMs: 10 * 60e3, // a room with nobody connected is deleted after this
  maxRoomAgeMs: 24 * 60 * 60e3,
  hostGraceMs: 60e3, // a disconnected host hands over to another player after this
};

const defaultOptions = (engine) => Object.fromEntries(engine.meta.options.map((o) => [o.key, o.default]));

export class RoomManager {
  constructor({ limits = {}, now = () => Date.now(), rng = cryptoRng, log = () => {} } = {}) {
    this.limits = { ...DEFAULT_LIMITS, ...limits };
    this.now = now;
    this.rng = rng;
    this.log = log;
    this.rooms = new Map();
  }

  // ------------------------------------------------------------ helpers

  newCode() {
    for (let i = 0; i < 1000; i++) {
      let code = '';
      for (let j = 0; j < CODE_LENGTH; j++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Could not allocate a room code.');
  }

  error(client, error, code = 'error') {
    client.send({ t: 'error', code, error });
  }

  publicRoom(room) {
    return {
      code: room.code,
      game: room.game,
      host: room.host,
      phase: room.phase,
      options: room.options,
      optionSpecs: room.engine.meta.options,
      seats: room.seats.map((s) => ({ id: s.id, name: s.name, connected: !!s.client })),
      minPlayers: room.engine.meta.minPlayers,
      maxPlayers: room.engine.meta.maxPlayers,
      over: room.phase === 'playing' && room.engine.isOver(room.state),
    };
  }

  /** Send every connected seat the room summary plus its own private view. */
  broadcast(room, notice = null) {
    const pub = this.publicRoom(room);
    for (const seat of room.seats) {
      if (!seat.client) continue;
      const view = room.phase === 'playing' ? room.engine.viewFor(room.state, seat.id) : null;
      seat.client.send({ t: 'room', room: pub, you: seat.id, view, serverNow: this.now(), notice });
    }
  }

  seatOf(client) {
    const room = client.roomCode ? this.rooms.get(client.roomCode) : null;
    const seat = room?.seats.find((s) => s.id === client.seatId && s.client === client);
    return seat ? { room, seat } : null;
  }

  attach(room, seat, client) {
    if (seat.client && seat.client !== client) {
      // The same seat opened elsewhere: the newest connection wins.
      seat.client.send({ t: 'closed', reason: 'You joined this room from another tab or device.' });
      seat.client.roomCode = null;
      seat.client.close?.();
    }
    seat.client = client;
    seat.awaySince = null;
    client.roomCode = room.code;
    client.seatId = seat.id;
    room.emptySince = null;
    client.send({ t: 'welcome', code: room.code, game: room.game, seat: seat.id, token: seat.token, name: seat.name });
  }

  makeSeat(room, name) {
    room.seatSeq += 1;
    return { id: `s${room.seatSeq}`, name, token: randomBytes(16).toString('hex'), client: null, awaySince: null };
  }

  // ------------------------------------------------------------ messages

  handle(client, msg) {
    const at = this.seatOf(client);
    if (['create', 'join', 'resume'].includes(msg.t)) {
      if (at) this.leave(client); // switching rooms
      return this[msg.t](client, msg);
    }
    if (!at) return this.error(client, 'You are not in a room.', 'no_room');
    const { room, seat } = at;
    const isHost = room.host === seat.id;
    switch (msg.t) {
      case 'leave': return this.leave(client, true);
      case 'options': {
        if (!isHost) return this.error(client, 'Only the host can change options.', 'not_host');
        if (room.phase !== 'lobby') return this.error(client, 'Options can only change in the lobby.');
        const allowed = new Set(room.engine.meta.options.map((o) => o.key));
        for (const [k, v] of Object.entries(msg.options)) {
          const spec = room.engine.meta.options.find((o) => o.key === k);
          if (!allowed.has(k)) continue;
          if (spec.type === 'bool' && typeof v === 'boolean') room.options[k] = v;
          if (spec.type === 'select' && spec.choices.some((c) => c.value === v)) room.options[k] = v;
        }
        return this.broadcast(room);
      }
      case 'start':
      case 'restart': {
        if (!isHost) return this.error(client, 'Only the host can start the game.', 'not_host');
        if (msg.t === 'start' && room.phase !== 'lobby') return this.error(client, 'The game has already started.');
        if (msg.t === 'restart' && !(room.phase === 'playing' && room.engine.isOver(room.state))) return this.error(client, 'The game is not over yet.');
        return this.startGame(room, client);
      }
      case 'lobby': {
        // The host may also end an unfinished game (e.g. a player left for good).
        if (!isHost) return this.error(client, 'Only the host can do that.', 'not_host');
        const aborted = room.phase === 'playing' && !room.engine.isOver(room.state);
        room.phase = 'lobby';
        room.state = null;
        // Seats whose players left for good drop out between games.
        room.seats = room.seats.filter((s) => s.client || !s.left);
        return this.broadcast(room, aborted ? 'The host ended the game.' : null);
      }
      case 'kick': {
        if (!isHost) return this.error(client, 'Only the host can remove players.', 'not_host');
        if (room.phase !== 'lobby') return this.error(client, 'Players can only be removed in the lobby.');
        const target = room.seats.find((s) => s.id === msg.seat);
        if (!target || target.id === seat.id) return this.error(client, 'No such player.');
        room.seats = room.seats.filter((s) => s !== target);
        if (target.client) { target.client.send({ t: 'kicked' }); target.client.roomCode = null; }
        return this.broadcast(room, `${target.name} was removed by the host.`);
      }
      case 'action': {
        if (room.phase !== 'playing') return this.error(client, 'The game has not started.');
        // A flag fall noticed here is broadcast even if the action itself is then refused.
        const ticked = this.tickRoom(room);
        if (ticked && msg.action.type === 'flag') return this.broadcast(room);
        const res = room.engine.applyAction(room.state, seat.id, msg.action, { rng: this.rng, now: this.now(), isHost });
        if (!res.ok) {
          if (ticked) this.broadcast(room);
          return this.error(client, res.error, 'illegal');
        }
        room.state = res.state;
        return this.broadcast(room);
      }
      default:
        return this.error(client, 'Unknown message.');
    }
  }

  create(client, { game, name }) {
    if (this.rooms.size >= this.limits.maxRooms) return this.error(client, 'The server is full right now. Try again later.', 'server_full');
    const engine = ENGINES[game];
    const room = {
      code: this.newCode(), game, engine, host: null, phase: 'lobby', options: defaultOptions(engine),
      seats: [], seatSeq: 0, state: null, createdAt: this.now(), emptySince: null,
    };
    const seat = this.makeSeat(room, name);
    room.host = seat.id;
    room.seats.push(seat);
    this.rooms.set(room.code, room);
    this.attach(room, seat, client);
    this.log(`room ${room.code} created (${game})`);
    this.broadcast(room);
  }

  join(client, { code, name }) {
    const room = this.rooms.get(code);
    if (!room) return this.error(client, `No room with code ${code}.`, 'bad_code');
    const same = room.seats.find((s) => s.name.toLowerCase() === name.toLowerCase());
    if (same) {
      // Rejoin by name restores a seat whose player is disconnected.
      if (same.client) return this.error(client, 'That name is taken in this room.', 'name_taken');
      same.left = false;
      this.attach(room, same, client);
      return this.broadcast(room, `${same.name} rejoined.`);
    }
    if (room.phase !== 'lobby') return this.error(client, 'That game has already started.', 'started');
    if (room.seats.length >= room.engine.meta.maxPlayers) return this.error(client, 'That room is full.', 'full');
    const seat = this.makeSeat(room, name);
    room.seats.push(seat);
    this.attach(room, seat, client);
    this.broadcast(room, `${name} joined.`);
  }

  resume(client, { code, token }) {
    const room = this.rooms.get(code);
    if (!room) return this.error(client, 'That room no longer exists.', 'bad_code');
    const seat = room.seats.find((s) => s.token === token);
    if (!seat) return this.error(client, 'Your seat in that room is gone.', 'bad_token');
    seat.left = false;
    this.attach(room, seat, client);
    this.broadcast(room, `${seat.name} reconnected.`);
  }

  startGame(room, client) {
    const n = room.seats.length;
    const { minPlayers, maxPlayers } = room.engine.meta;
    if (n < minPlayers || n > maxPlayers) return this.error(client, `${room.engine.meta.name} needs ${minPlayers === maxPlayers ? minPlayers : `${minPlayers}-${maxPlayers}`} players (have ${n}).`);
    if (room.seats.some((s) => !s.client)) return this.error(client, 'Wait until every player is connected (or remove them in the lobby).');
    const norm = room.engine.normalizeOptions(room.options, n);
    if (!norm.ok) return this.error(client, norm.error);
    room.state = room.engine.createGame(room.seats.map((s) => ({ id: s.id, name: s.name })), norm.options, this.rng);
    room.phase = 'playing';
    this.broadcast(room, 'The game has started.');
  }

  /** The client explicitly left (or its socket closed, when explicit is false). */
  leave(client, explicit = false) {
    const at = this.seatOf(client);
    client.roomCode = null;
    if (!at) return;
    const { room, seat } = at;
    seat.client = null;
    seat.awaySince = this.now();
    if (explicit) seat.left = true;
    if (room.phase === 'lobby' && explicit) room.seats = room.seats.filter((s) => s !== seat);
    if (room.host === seat.id && explicit) this.passHost(room, true);
    if (!room.seats.some((s) => s.client)) room.emptySince = this.now();
    if (!room.seats.length) { this.rooms.delete(room.code); return; }
    this.broadcast(room, explicit ? `${seat.name} left.` : `${seat.name} disconnected.`);
  }

  /** Hand the host role to a connected seat; with anySeat, fall back to any other seat so room.host never dangles. */
  passHost(room, anySeat = false) {
    const others = room.seats.filter((s) => s.id !== room.host);
    const next = others.find((s) => s.client) ?? (anySeat ? others[0] : null);
    if (!next) return false;
    room.host = next.id;
    return next;
  }

  tickRoom(room) {
    if (room.phase !== 'playing' || !room.engine.tick) return false;
    const next = room.engine.tick(room.state, this.now());
    if (!next) return false;
    room.state = next;
    return true;
  }

  /** Periodic housekeeping: expire rooms, hand over host, notice chess flag falls. */
  sweep() {
    const now = this.now();
    for (const room of [...this.rooms.values()]) {
      const empty = !room.seats.some((s) => s.client);
      if ((empty && room.emptySince !== null && now - room.emptySince > this.limits.emptyRoomTtlMs) || now - room.createdAt > this.limits.maxRoomAgeMs) {
        for (const s of room.seats) if (s.client) { s.client.send({ t: 'closed', reason: 'This room expired.' }); s.client.roomCode = null; }
        this.rooms.delete(room.code);
        this.log(`room ${room.code} expired`);
        continue;
      }
      const host = room.seats.find((s) => s.id === room.host);
      if (!host) {
        const next = this.passHost(room, true);
        if (next) this.broadcast(room, `${next.name} is now the host.`);
      } else if (!host.client && host.awaySince !== null && now - host.awaySince > this.limits.hostGraceMs) {
        const next = this.passHost(room);
        if (next) this.broadcast(room, `${host.name} is away; ${next.name} is now the host.`);
      }
      if (this.tickRoom(room)) this.broadcast(room);
    }
  }

  stats() {
    let players = 0;
    for (const r of this.rooms.values()) players += r.seats.filter((s) => s.client).length;
    return { rooms: this.rooms.size, players };
  }
}
