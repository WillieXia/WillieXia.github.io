import { pick } from './bots.js';

export function chooseAction(v, rng) {
  const { id, knowledge, side } = v.you;
  const evil = side === 'evil';
  const known = new Map(knowledge.filter((p) => p.as === 'evil').map((p) => [p.id, 'evil']));
  for (const { target, allegiance } of v.lady?.results ?? []) {
    if (allegiance) known.set(target, allegiance);
  }
  const others = v.players.map((p) => p.id).filter((pid) => pid !== id);
  switch (v.phase) {
    case 'propose': {
      const ranked = others.map((pid) => {
        const allegiance = known.get(pid);
        const suspicion = v.questResults.reduce((score, q) => q.team.includes(pid) ? score + q.fails / q.team.length : score, 0);
        return { pid, score: rng() + (allegiance ? (allegiance === side ? 0.65 : -0.85) : 0) - (evil ? 0 : suspicion) };
      }).sort((a, b) => b.score - a.score);
      return { type: 'propose', team: [id, ...ranked.slice(0, v.teamSizes[v.quest] - 1).map((p) => p.pid)] };
    }
    case 'vote': {
      const identifiedEvil = v.team.filter((pid) => known.get(pid) === 'evil' || (evil && pid === id)).length;
      const needs = v.failsRequired[v.quest];
      let approval = evil ? (identifiedEvil >= needs ? 0.96 : 0.65)
        : (identifiedEvil >= needs ? 0.38 : (v.team.includes(id) ? 0.94 : 0.81));
      // Good players should try to avoid losing to the fifth rejected proposal.
      if (!evil && v.rejections === 4) approval = 1;
      if (evil && v.rejections === 4) approval = 0;
      return { type: 'vote', approve: rng() < approval };
    }
    case 'quest':
      return { type: 'quest', card: evil && (v.quest > 0 || rng() < 0.75) ? 'fail' : 'success' };
    case 'lady': {
      const eligible = others.filter((pid) => !v.lady.history.includes(pid));
      const unknown = eligible.filter((pid) => !known.has(pid));
      return { type: 'lady', target: pick(unknown.length ? unknown : eligible, rng) };
    }
    case 'assassinate': {
      const eligible = others.filter((pid) => known.get(pid) !== 'evil');
      return { type: 'assassinate', target: pick(eligible.length ? eligible : others, rng) };
    }
  }
}
