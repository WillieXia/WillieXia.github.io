// The Resistance: Avalon rules engine (pure, no DOM).
// Source: Indie Boards & Cards, "The Resistance: Avalon" rulebook (see docs/games-rules.md).

import { shuffle, randInt, clone, ok, fail } from '../lib/rng.js';

export const meta = {
  id: 'avalon',
  name: 'Avalon',
  minPlayers: 5,
  maxPlayers: 10,
  options: [
    { key: 'percival', label: 'Percival (good, sees Merlin)', type: 'bool', default: true },
    { key: 'morgana', label: 'Morgana (evil, appears as Merlin to Percival)', type: 'bool', default: true },
    { key: 'mordred', label: 'Mordred (evil, hidden from Merlin)', type: 'bool', default: false },
    { key: 'oberon', label: 'Oberon (evil, unknown to evil)', type: 'bool', default: false },
    { key: 'lady', label: 'Lady of the Lake', type: 'bool', default: false },
  ],
};

// Rulebook setup table: number of good / evil players per player count.
export const EVIL_COUNT = { 5: 2, 6: 2, 7: 3, 8: 3, 9: 3, 10: 4 };

// Rulebook quest table: team size for each of the five quests per player count.
export const TEAM_SIZES = {
  5: [2, 3, 2, 3, 3],
  6: [2, 3, 4, 3, 4],
  7: [2, 3, 3, 4, 4],
  8: [3, 4, 4, 5, 5],
  9: [3, 4, 4, 5, 5],
  10: [3, 4, 4, 5, 5],
};

export const EVIL_ROLES = new Set(['assassin', 'morgana', 'mordred', 'oberon', 'minion']);
export const ROLE_NAMES = {
  merlin: 'Merlin', percival: 'Percival', servant: 'Loyal Servant of Arthur',
  assassin: 'Assassin', morgana: 'Morgana', mordred: 'Mordred', oberon: 'Oberon', minion: 'Minion of Mordred',
};

/** Fails needed to fail quest `questIndex` (0-based) with n players: the 4th quest needs 2 with 7+. */
export function failsRequired(n, questIndex) {
  return questIndex === 3 && n >= 7 ? 2 : 1;
}

export const isEvil = (role) => EVIL_ROLES.has(role);

export function normalizeOptions(raw, n) {
  const o = {};
  for (const opt of meta.options) o[opt.key] = raw && typeof raw[opt.key] === 'boolean' ? raw[opt.key] : opt.default;
  if (!(n in EVIL_COUNT)) return fail(`Avalon needs 5-10 players (have ${n}).`);
  const evilSpecials = 1 + (o.morgana ? 1 : 0) + (o.mordred ? 1 : 0) + (o.oberon ? 1 : 0);
  if (evilSpecials > EVIL_COUNT[n]) {
    return fail(`Too many evil characters for ${n} players: only ${EVIL_COUNT[n]} evil seats (Assassin included).`);
  }
  return { ok: true, options: o };
}

export function createGame(players, options, rng) {
  const n = players.length;
  const norm = normalizeOptions(options, n);
  if (!norm.ok) throw new Error(norm.error);
  const o = norm.options;
  const evil = ['assassin'];
  if (o.morgana) evil.push('morgana');
  if (o.mordred) evil.push('mordred');
  if (o.oberon) evil.push('oberon');
  while (evil.length < EVIL_COUNT[n]) evil.push('minion');
  const good = ['merlin'];
  if (o.percival) good.push('percival');
  while (good.length < n - EVIL_COUNT[n]) good.push('servant');
  const deck = shuffle([...good, ...evil], rng);
  const roles = {};
  players.forEach((p, i) => { roles[p.id] = deck[i]; });
  const leader = randInt(n, rng);
  const ladyHolder = o.lady ? players[(leader - 1 + n) % n].id : null;
  return {
    game: 'avalon',
    players: players.map((p) => ({ id: p.id, name: p.name })),
    options: o,
    roles,
    phase: 'propose',
    leader,
    quest: 0,
    questResults: [],
    rejections: 0,
    team: [],
    votes: {},
    questCards: {},
    voteHistory: [],
    lady: o.lady ? { holder: ladyHolder, history: [ladyHolder], results: [] } : null,
    assassinTarget: null,
    winner: null,
    reason: '',
    log: ['The game begins. Roles have been dealt.'],
  };
}

const nameOf = (s, id) => s.players.find((p) => p.id === id)?.name ?? '?';
const leaderId = (s) => s.players[s.leader].id;

function nextLeader(s) {
  s.leader = (s.leader + 1) % s.players.length;
  s.team = [];
  s.votes = {};
  s.phase = 'propose';
}

function endGame(s, winner, reason) {
  s.phase = 'over';
  s.winner = winner;
  s.reason = reason;
  s.log.push(reason);
}

export function applyAction(state, pid, action, _ctx = {}) {
  if (!action || typeof action.type !== 'string') return fail('Malformed action.');
  if (!state.players.some((p) => p.id === pid)) return fail('You are not in this game.');
  if (state.phase === 'over') return fail('The game is over.');
  const s = clone(state);
  const n = s.players.length;
  const ids = s.players.map((p) => p.id);

  switch (action.type) {
    case 'propose': {
      if (s.phase !== 'propose') return fail('It is not time to propose a team.');
      if (pid !== leaderId(s)) return fail('Only the Leader may propose a team.');
      const team = action.team;
      const size = TEAM_SIZES[n][s.quest];
      if (!Array.isArray(team) || team.length !== size) return fail(`The team for this quest must have exactly ${size} players.`);
      if (new Set(team).size !== team.length || !team.every((t) => ids.includes(t))) return fail('Invalid team members.');
      s.team = [...team];
      s.votes = {};
      s.phase = 'vote';
      s.log.push(`${nameOf(s, pid)} proposed: ${team.map((t) => nameOf(s, t)).join(', ')}.`);
      return ok(s);
    }
    case 'vote': {
      if (s.phase !== 'vote') return fail('There is no team vote right now.');
      if (typeof action.approve !== 'boolean') return fail('Vote must be approve or reject.');
      if (pid in s.votes) return fail('You already voted.');
      s.votes[pid] = action.approve;
      if (Object.keys(s.votes).length < n) return ok(s);
      const approvals = Object.values(s.votes).filter(Boolean).length;
      const approved = approvals > n / 2; // strict majority; a tie rejects
      s.voteHistory.push({ quest: s.quest, leader: leaderId(s), team: [...s.team], votes: { ...s.votes }, approved });
      s.log.push(`Team ${approved ? 'APPROVED' : 'REJECTED'} (${approvals}-${n - approvals}).`);
      if (approved) {
        s.phase = 'quest';
        s.questCards = {};
        return ok(s);
      }
      s.rejections += 1;
      if (s.rejections >= 5) {
        endGame(s, 'evil', 'Five team proposals in a row were rejected: Evil wins.');
        return ok(s);
      }
      nextLeader(s);
      return ok(s);
    }
    case 'quest': {
      if (s.phase !== 'quest') return fail('No quest is underway.');
      if (!s.team.includes(pid)) return fail('Only team members go on the quest.');
      if (pid in s.questCards) return fail('You already played a quest card.');
      if (action.card !== 'success' && action.card !== 'fail') return fail('Choose Success or Fail.');
      if (action.card === 'fail' && !isEvil(s.roles[pid])) return fail('Loyal servants of Arthur must play Success.');
      s.questCards[pid] = action.card;
      if (Object.keys(s.questCards).length < s.team.length) return ok(s);
      const fails = Object.values(s.questCards).filter((c) => c === 'fail').length;
      const failed = fails >= failsRequired(n, s.quest);
      s.questResults.push({ team: [...s.team], fails, success: !failed });
      s.log.push(`Quest ${s.quest + 1} ${failed ? 'FAILED' : 'SUCCEEDED'} with ${fails} fail card${fails === 1 ? '' : 's'}.`);
      s.questCards = {};
      s.rejections = 0;
      const wins = s.questResults.filter((q) => q.success).length;
      const losses = s.questResults.length - wins;
      const finished = s.quest;
      s.quest += 1;
      if (losses >= 3) { endGame(s, 'evil', 'Three quests failed: Evil wins.'); return ok(s); }
      if (wins >= 3) {
        s.phase = 'assassinate';
        s.team = [];
        s.log.push('Three quests succeeded. The Assassin may now try to name Merlin.');
        return ok(s);
      }
      // Lady of the Lake is used after the 2nd, 3rd and 4th quests.
      if (s.lady && finished >= 1 && finished <= 3) {
        s.phase = 'lady';
        s.team = [];
        return ok(s);
      }
      nextLeader(s);
      return ok(s);
    }
    case 'lady': {
      if (s.phase !== 'lady') return fail('The Lady of the Lake is not in use now.');
      if (pid !== s.lady.holder) return fail('Only the holder of the Lady of the Lake may use her.');
      const t = action.target;
      if (!ids.includes(t) || t === pid) return fail('Choose another player.');
      if (s.lady.history.includes(t)) return fail('That player has already held the Lady of the Lake.');
      s.lady.results.push({ by: pid, target: t, allegiance: isEvil(s.roles[t]) ? 'evil' : 'good' });
      s.lady.holder = t;
      s.lady.history.push(t);
      s.log.push(`${nameOf(s, pid)} used the Lady of the Lake on ${nameOf(s, t)}.`);
      nextLeader(s);
      return ok(s);
    }
    case 'assassinate': {
      if (s.phase !== 'assassinate') return fail('It is not time for the assassination.');
      if (s.roles[pid] !== 'assassin') return fail('Only the Assassin may name Merlin.');
      const t = action.target;
      if (!ids.includes(t) || t === pid) return fail('Choose another player.');
      s.assassinTarget = t;
      if (s.roles[t] === 'merlin') endGame(s, 'evil', `The Assassin named ${nameOf(s, t)}, who is Merlin: Evil wins.`);
      else endGame(s, 'good', `The Assassin named ${nameOf(s, t)}, who is not Merlin: Good wins.`);
      return ok(s);
    }
    default:
      return fail(`Unknown action "${action.type}".`);
  }
}

/** What `pid` knows at game start, per the rulebook's night phase. */
export function knowledgeFor(s, pid) {
  const role = s.roles[pid];
  const others = s.players.filter((p) => p.id !== pid);
  if (role === 'merlin') {
    return others.filter((p) => isEvil(s.roles[p.id]) && s.roles[p.id] !== 'mordred').map((p) => ({ id: p.id, as: 'evil' }));
  }
  if (role === 'percival') {
    return others.filter((p) => ['merlin', 'morgana'].includes(s.roles[p.id])).map((p) => ({ id: p.id, as: 'merlin?' }));
  }
  if (isEvil(role) && role !== 'oberon') {
    return others.filter((p) => isEvil(s.roles[p.id]) && s.roles[p.id] !== 'oberon').map((p) => ({ id: p.id, as: 'evil' }));
  }
  return [];
}

export function viewFor(s, pid) {
  const n = s.players.length;
  const over = s.phase === 'over';
  const me = s.roles[pid];
  const lastVote = s.voteHistory[s.voteHistory.length - 1] ?? null;
  return {
    game: 'avalon',
    you: me ? { id: pid, role: me, roleName: ROLE_NAMES[me], side: isEvil(me) ? 'evil' : 'good', knowledge: knowledgeFor(s, pid) } : null,
    players: s.players,
    options: s.options,
    phase: s.phase,
    leader: leaderId(s),
    quest: s.quest,
    teamSizes: TEAM_SIZES[n],
    failsRequired: TEAM_SIZES[n].map((_, i) => failsRequired(n, i)),
    questResults: s.questResults,
    rejections: s.rejections,
    team: s.team,
    voted: s.phase === 'vote' ? Object.keys(s.votes) : [],
    myVote: s.phase === 'vote' && pid in s.votes ? s.votes[pid] : null,
    questPlayed: s.phase === 'quest' ? Object.keys(s.questCards) : [],
    myQuestCard: s.phase === 'quest' ? s.questCards[pid] ?? null : null,
    voteHistory: s.voteHistory,
    lastVote,
    lady: s.lady ? {
      holder: s.lady.holder,
      history: s.lady.history,
      // Only the examiner learns the loyalty; everyone sees who examined whom.
      results: s.lady.results.map((r) => ({ by: r.by, target: r.target, allegiance: r.by === pid || over ? r.allegiance : null })),
    } : null,
    assassinTarget: s.assassinTarget,
    winner: s.winner,
    reason: s.reason,
    roles: over ? s.roles : null,
    log: s.log.slice(-30),
  };
}

export const isOver = (s) => s.phase === 'over';
