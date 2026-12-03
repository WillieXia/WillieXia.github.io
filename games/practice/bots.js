// Readiness is derived from the seat's normal engine view. In games with
// simultaneous actions (Avalon votes or a Neigh window), only the remaining
// eligible bots are scheduled; no human action is submitted for the player.
export function canAct(view) {
  switch (view.game) {
    case 'chess': return view.status === 'playing' && view.turn === view.you.color;
    case 'codenames':
      return view.you.team === view.turn && view.phase === (view.you.spymaster ? 'clue' : 'guess');
    case 'unicorns': return !!view.prompt?.mine;
    case 'avalon': {
      const id = view.you.id;
      switch (view.phase) {
        case 'propose': return view.leader === id;
        case 'vote': return !view.voted.includes(id);
        case 'quest': return view.team.includes(id) && !view.questPlayed.includes(id);
        case 'lady': return view.lady.holder === id;
        case 'assassinate': return view.you.role === 'assassin';
        default: return false;
      }
    }
    default: return false;
  }
}

export const pick = (list, rng) => list[Math.floor(rng() * list.length)];
