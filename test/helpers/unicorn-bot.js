// Random legal-move bot for Unstable Unicorns, driven only through the public view.
import { CARDS } from '../../games/unicorns/cards.js';

export function botAction(view, rng) {
  const pr = view.prompt;
  if (!pr || !pr.mine) return null;
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  if (pr.kind === 'action') {
    const ok = view.playable.filter((p) => p.ok);
    if (view.turn.played > 0 && rng() < 0.5) return { type: 'endActions' };
    if (ok.length && rng() < 0.8) {
      const c = pick(ok);
      return { type: 'play', cid: c.cid, target: c.needsTarget ? pick(c.targets) : undefined };
    }
    return view.turn.played > 0 ? { type: 'endActions' } : { type: 'drawCard' };
  }
  if (pr.kind === 'bot') return rng() < 0.6 ? { type: 'useEffect', cid: pr.eligible?.[0] ?? null } : { type: 'skipEffects' };
  if (pr.kind === 'neigh') {
    const me = view.players.find((p) => p.id === view.you);
    const neighs = me.hand.filter((c) => CARDS[c.key].type === 'instant');
    return neighs.length && rng() < 0.4 ? { type: 'neigh', cid: neighs[0].cid } : { type: 'pass' };
  }
  if (pr.kind === 'choose') {
    const n = pick(pr.counts);
    const pool = [...pr.eligible];
    const picks = [];
    for (let i = 0; i < n; i++) picks.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return { type: 'choose', picks };
  }
  return null;
}
