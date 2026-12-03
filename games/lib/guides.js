// Quick, optional walkthroughs. A real practice game starts separately.
const guides = {
  avalon: [
    ['Know your loyalty', 'Open your private role and read what you know. Loyal servants need three successful quests; evil players try to sabotage that plan. Some roles know more than others.'],
    ['Build the quest team', 'The leader picks the required number of players, then everyone votes on the proposal. A tie rejects it. Five rejected proposals in a row give evil the win.'],
    ['Resolve the quest', 'Only members of the approved team play quest cards. Loyal players must choose Success; evil players may choose either. Some quests require two Fail cards.'],
    ['Protect Merlin', 'Three failed quests give evil the win. After three successful quests, the Assassin has one chance to identify Merlin and steal the win.'],
  ],
  codenames: [
    ['Pick a side and role', 'Each team has one spymaster and at least one operative. Only the spymasters can see which words belong to each team before they’re revealed.'],
    ['Give one clue', 'A spymaster gives one word plus a number that says how many cards it points to. The clue can’t be a visible board word or a form of one.'],
    ['Make your guesses', 'Operatives tap the cards they think match. Make at least one guess; you can stop after that, or normally guess up to one more than the clue number. A wrong guess ends the turn.'],
    ['Find your agents', 'Reveal all your team’s agents first to win. If your team reveals the assassin, you lose immediately.'],
  ],
  chess: [
    ['Take your turn', 'White moves first. Tap one of your pieces to show its legal targets, then tap a highlighted square. You can capture an opposing piece by moving onto its square.'],
    ['Learn how pieces move', 'Rooks go straight, bishops go diagonally, queens do both, and kings go one square. Knights jump in an L. Pawns move forward but capture diagonally.'],
    ['Watch for special moves', 'A pawn can advance two squares on its first move if both squares are clear. A neighboring pawn can immediately capture that move en passant. Reach the far rank to promote. A king can castle with an eligible rook if the path is clear and the king isn’t moving through check.'],
    ['Checkmate the king', 'You must respond to check and can’t move into it. Checkmate wins when the king is in check and there’s no legal escape. No legal move without check is stalemate, a draw.'],
  ],
  unicorns: [
    ['Meet your herd', 'You start with a Baby Unicorn and five cards. Your goal is to fill your Stable; the game shows how many Unicorns you need. Tap a card to read it without playing it.'],
    ['Take your turn', 'Resolve any beginning-of-turn effects, draw a card, then usually play one card or draw another. At the end of the turn, discard down to seven cards.'],
    ['Play to the table', 'Unicorns build your Stable. Magic resolves immediately, and Upgrades or Downgrades go into a Stable. Some cards ask you to choose a player or another card.'],
    ['Watch for a Neigh', 'A Neigh can stop the card someone is trying to play, and another Neigh can counter it. A Super Neigh can’t be countered. Keep an eye on the table while others play.'],
  ],
};

export function renderGuide(dialog, game, name, index) {
  const steps = guides[game];
  const [title, copy] = steps[index];
  const last = index === steps.length - 1;
  // Only constant guide content and the game catalogue enter this markup.
  dialog.innerHTML = `<div class="g-guide-top"><span class="g-guide-label">${name} · Quick guide</span>
      <button class="g-btn small ghost" data-shell="help-close" aria-label="Close quick guide" type="button">Close</button></div>
    <p class="g-guide-count">Step ${index + 1} of ${steps.length}</p>
    <h4 id="g-guide-title" tabindex="-1">${title}</h4><p class="g-guide-copy">${copy}</p>
    <div class="g-guide-actions">
      ${index === 0 ? '' : '<button class="g-btn" data-shell="help-prev" type="button">Back</button>'}
      <button class="g-btn primary" data-shell="${last ? 'help-close' : 'help-next'}" type="button">${last ? 'Done' : 'Next step'}</button>
    </div>`;
}
