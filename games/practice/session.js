import { clone } from '../lib/rng.js';
import { canAct } from './bots.js';

const LOAD_GAME = {
  avalon: () => Promise.all([import('../avalon/engine.js'), import('./avalon.js')]),
  chess: () => Promise.all([import('../chess/engine.js'), import('./chess.js')]),
  codenames: () => Promise.all([import('../codenames/engine.js'), import('./codenames.js')]),
  unicorns: () => Promise.all([import('../unicorns/engine.js'), import('./unicorns.js')]),
};
const YOU = 's1';

/**
 * One in-memory round against bots, with no network or DOM dependencies.
 * start() loads the selected game and publishes its first update before the
 * promise resolves. send() accepts a raw engine action, and stop() is final.
 * Updates are { view, room, you }; errors are strings.
 * rng, now, and botDelayMs can be overridden for local simulation and tests.
 */
export function createPractice(game, {
  name, options, onUpdate = () => {}, onError = () => {},
  rng = Math.random, now = Date.now, botDelayMs = 420,
} = {}) {
  const loadGame = Object.hasOwn(LOAD_GAME, game) ? LOAD_GAME[game] : null;
  let engine;
  let chooseAction;
  let status = 'ready';
  let state = null;
  let room = null;
  let deadlineTimer = null;

  function apply(pid, action, nowMs = now()) {
    return engine.applyAction(state, pid, action, { rng, now: nowMs, isHost: pid === YOU });
  }

  function cancelTimer() {
    if (deadlineTimer !== null) clearTimeout(deadlineTimer.handle);
    deadlineTimer = null;
  }

  function schedule() {
    if (status !== 'running' || deadlineTimer !== null || engine.isOver(state)) return;
    const candidate = room.seats.find(({ bot, id }) => bot && canAct(engine.viewFor(state, id)));
    const nowMs = now();
    const botAt = candidate ? nowMs + botDelayMs : Infinity;
    // A timed chess game needs one flag deadline even during the human turn.
    // Untimed human turns never poll, and there is never a second timer for bots.
    let flagAt = Infinity;
    if (game === 'chess') {
      const view = engine.viewFor(state, YOU);
      if (view.clock && view.clock.runningSince !== null) flagAt = view.clock.runningSince + view.clock[view.turn];
    }
    const nextAt = Math.min(botAt, flagAt);
    if (!Number.isFinite(nextAt)) return;
    const timer = {};
    timer.handle = setTimeout(() => {
      if (deadlineTimer !== timer || status !== 'running') return;
      deadlineTimer = null;
      const time = now();
      const expired = game === 'chess' && engine.tick(state, time);
      if (expired) {
        state = expired;
      } else if (candidate && botAt <= flagAt) {
        // Ask the bot again using its fresh scoped view, never the human view.
        const action = chooseAction(engine.viewFor(state, candidate.id), rng);
        if (!action) { onError(`${candidate.name} has no legal practice action.`); return; }
        const result = apply(candidate.id, action, time);
        if (!result.ok) { onError(`${candidate.name}: ${result.error}`); return; }
        state = result.state;
      } else {
        // A browser clock can move backward; re-arm only the actual deadline.
        schedule();
        return;
      }
      publish();
    }, Math.max(0, nextAt - nowMs));
    deadlineTimer = timer;
  }

  function publish() {
    cancelTimer();
    // Server sessions get a detached value via JSON; local UI gets the same
    // isolation without any extra unscoped game state or bot views.
    onUpdate(clone({
      view: engine.viewFor(state, YOU),
      room: { ...room, over: engine.isOver(state) },
      you: YOU,
    }));
    schedule();
  }

  async function start() {
    if (status !== 'ready') return false;
    if (!loadGame) { onError('Unknown practice game.'); return false; }
    status = 'loading';
    let policy;
    try {
      [engine, policy] = await loadGame();
    } catch {
      if (status === 'loading') { status = 'ready'; onError('Could not load the practice game.'); }
      return false;
    }
    if (status !== 'loading') return false;
    chooseAction = policy.chooseAction;
    const { minPlayers, maxPlayers, options: optionSpecs } = engine.meta;
    // Mirror the lobby's accepted option types, with White preferred for local Chess.
    const optionsForGame = Object.fromEntries(optionSpecs.map((spec) => {
      const value = options?.[spec.key];
      const valid = spec.type === 'bool' ? typeof value === 'boolean' : spec.choices.some((choice) => choice.value === value);
      const fallback = game === 'chess' && spec.key === 'hostColor' ? 'w' : spec.default;
      return [spec.key, valid ? value : fallback];
    }));
    let n = minPlayers;
    let normalized = engine.normalizeOptions(optionsForGame, n);
    // Some optional Avalon characters need extra evil seats.
    while (game === 'avalon' && !normalized.ok && n < maxPlayers) {
      normalized = engine.normalizeOptions(optionsForGame, ++n);
    }
    if (!normalized.ok) { status = 'ready'; onError(normalized.error); return false; }
    const seats = Array.from({ length: n }, (_, i) => ({
      id: `s${i + 1}`, name: i ? `Bot ${i}` : name?.trim() || 'You', connected: true, bot: i > 0,
    }));
    room = { code: 'LOCAL', game, host: YOU, phase: 'playing', seats, options: normalized.options, optionSpecs, minPlayers, maxPlayers };
    // Codenames assigns the first player on each team as spymaster. Put the
    // human in the second red seat while retaining their public seat id.
    const order = game === 'codenames' ? [seats[2], seats[1], seats[0], seats[3]] : seats;
    state = engine.createGame(order, normalized.options, rng);
    if (game === 'codenames') {
      const result = apply(YOU, { type: 'begin' });
      if (!result.ok) { status = 'ready'; onError(result.error); return false; }
      state = result.state;
    }
    status = 'running';
    publish();
    return true;
  }

  function send(action) {
    if (status !== 'running') return false;
    const previous = state;
    const result = apply(YOU, action);
    if (!result.ok) { onError(result.error); return false; }
    state = result.state;
    if (game === 'codenames' && action.type === 'newRound') {
      // The ordinary UI's in-game new-round button keeps the practice lineup.
      const next = apply(YOU, { type: 'begin' });
      if (!next.ok) { state = previous; onError(next.error); return false; }
      state = next.state;
    }
    publish();
    return true;
  }

  function stop() {
    status = 'stopped';
    cancelTimer();
    state = null;
    room = null;
  }

  return { start, send, stop };
}
