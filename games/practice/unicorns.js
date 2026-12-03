import { shuffle } from '../lib/rng.js';
import { CARDS, isNeighCard, isUnicornType } from '../unicorns/cards.js';
import { pick } from './bots.js';

// Adapted from the engine suite's view-driven random bot. All prompt choices
// come from the eligible ids and selection counts the engine exposes to this seat.
export function chooseAction(v, rng) {
  const pr = v.prompt;
  const me = v.players.find((p) => p.id === v.you);
  switch (pr.kind) {
    case 'action': {
      const playable = v.playable.filter((p) => p.ok);
      if (playable.length) {
        const byId = new Map(me.hand.map((c) => [c.cid, c.key]));
        const unicorns = playable.filter((p) => isUnicornType(byId.get(p.cid)));
        const choices = unicorns.length && rng() < 0.8 ? unicorns : playable;
        const card = pick(choices, rng);
        const type = CARDS[byId.get(card.cid)].type;
        const preferred = card.targets.filter((id) => type === 'upgrade' ? id === v.you : id !== v.you);
        if (card.needsTarget && !preferred.length && v.turn.played > 0) return { type: 'endActions' };
        if (card.needsTarget && !preferred.length && rng() < 0.75) return { type: 'drawCard' };
        return { type: 'play', cid: card.cid, ...(card.needsTarget && { target: pick(preferred.length ? preferred : card.targets, rng) }) };
      }
      return { type: v.turn.played > 0 ? 'endActions' : 'drawCard' };
    }
    case 'bot':
      return pr.eligible.length && rng() < 0.75
        ? { type: 'useEffect', cid: pick(pr.eligible, rng) }
        : { type: 'skipEffects' };
    case 'neigh': {
      const neighs = me.hand.filter((c) => isNeighCard(c.key));
      return neighs.length && rng() < 0.45
        ? { type: 'neigh', cid: pick(neighs, rng).cid }
        : { type: 'pass' };
    }
    case 'choose':
      return { type: 'choose', picks: shuffle([...pr.eligible], rng).slice(0, pick(pr.counts, rng)) };
    default: return null;
  }
}
