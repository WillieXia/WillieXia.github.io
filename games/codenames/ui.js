// Codenames screen.

import { esc, patch, nameOf, logHtml } from '../lib/ui.js';
import { animateOnce } from '../lib/motion.js';

const covers = {
  red: '<path d="m24 5 19 34H5zM17 28h14m-12 6h10"/>',
  blue: '<circle cx="24" cy="24" r="17"/><path d="m24 14 8 10-8 10-8-10z"/>',
  neutral: '<path d="M8 16h32v22H8zM16 12h16M14 24h20m-20 6h20"/>',
  assassin: '<path d="M6 24q18-23 36 0-18 23-36 0zm5 15L37 9"/>',
};
const grids = new WeakMap();
const coverArt = (team) => `<svg class="cn-cover" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round">${covers[team]}</g></svg>`;

export function unmount() {}

export function render(el, ctx) {
  const { view: v, room, you, isHost, send } = ctx;
  if (!v) return;
  const me = v.you;
  const name = (id) => esc(nameOf(room, id));
  const teamList = (t) => v.players.filter((p) => p.team === t)
    .map((p) => `<li>${name(p.id)}${p.spymaster ? ' <span class="g-badge">spymaster</span>' : ''}${p.id === you ? ' <span class="g-badge you">you</span>' : ''}</li>`).join('');

  let html;
  if (v.phase === 'setup') {
    html = `
      <div class="cn-setup">
        <div class="cn-team red"><h4>Red team</h4><ul>${teamList('red')}</ul></div>
        <div class="cn-team blue"><h4>Blue team</h4><ul>${teamList('blue')}</ul></div>
      </div>
      <div class="g-panel">
        <button class="g-btn" data-act="team" data-team="red" type="button" ${me.team === 'red' ? 'disabled' : ''}>Join red</button>
        <button class="g-btn" data-act="team" data-team="blue" type="button" ${me.team === 'blue' ? 'disabled' : ''}>Join blue</button>
        <button class="g-btn" data-act="spy" data-v="${me.spymaster ? '0' : '1'}" type="button">${me.spymaster ? 'Be an operative' : 'Be the spymaster'}</button>
        ${isHost ? `<button class="g-btn primary" data-act="begin" type="button" ${v.setupProblem ? 'disabled' : ''}>Start round</button>` : ''}
        <p class="muted">${esc(v.setupProblem ?? (isHost ? 'Ready when you are.' : 'Waiting for the host to start the round.'))}</p>
      </div>`;
  } else {
    const myTurn = me.team === v.turn;
    const canGuess = v.phase === 'guess' && myTurn && !me.spymaster;
    const canClue = v.phase === 'clue' && myTurn && me.spymaster;
    const cards = v.words.map((w, i) => {
      const k = v.key[i];
      const cls = ['cn-card', v.revealed[i] ? `rev ${k}` : k ? `hint ${k}` : ''].join(' ');
      return `<button class="${cls}" data-act="guess" data-i="${i}" type="button" ${canGuess && !v.revealed[i] ? '' : 'disabled'}
        aria-label="${esc(w)}${k ? `, ${k}${v.revealed[i] ? ' revealed' : ''}` : ''}">${k ? coverArt(k) : ''}<span>${esc(w)}</span></button>`;
    }).join('');
    const left = v.maxGuesses === null ? 'unlimited guesses' : `${v.maxGuesses - v.guessesMade} guess(es) left`;
    let turn;
    if (v.phase === 'over') turn = `<div class="g-result ${v.winner}"><b>${v.winner.toUpperCase()} wins!</b> ${esc(v.reason)}</div>`;
    else if (v.phase === 'clue') turn = `<b class="cn-${v.turn}">${v.turn.toUpperCase()}</b> spymaster is thinking of a clue…${canClue ? ' <b>(that is you)</b>' : ''}`;
    else turn = `<b class="cn-${v.turn}">${v.turn.toUpperCase()}</b> operatives are guessing: clue <b>“${esc(v.clue.word)}” ${v.clue.number === 'inf' ? '∞' : v.clue.number}</b>, ${left}.`;
    const clueForm = canClue ? `
      <form class="cn-clue" data-form="clue" autocomplete="off">
        <input data-keep="clue" name="word" maxlength="30" placeholder="One-word clue" required aria-label="Clue word">
        <select name="number" data-keep="num" aria-label="Number">${[...Array(10).keys()].map((i) => `<option value="${i}" ${i === 1 ? 'selected' : ''}>${i}</option>`).join('')}<option value="inf">∞</option></select>
        <button class="g-btn primary" type="submit">Give clue</button>
      </form>` : '';
    const endBtn = canGuess ? `<button class="g-btn" data-act="end" type="button" ${v.guessesMade >= 1 ? '' : 'disabled title="Make at least one guess first"'}>End turn</button>` : '';
    html = `
      <div class="cn-round">
        <div class="cn-round-info">
          <div class="cn-score"><span class="cn-red">Red: ${v.remaining.red} left</span><span class="cn-blue">Blue: ${v.remaining.blue} left</span>
            <span class="muted">You: ${me.team}${me.spymaster ? ' spymaster' : ' operative'}</span></div>
          <div class="g-turn">${turn}</div>
          ${clueForm}
        </div>
        <div class="cn-grid ${me.spymaster ? 'spy' : ''}">${cards}</div>
        ${endBtn || (v.phase === 'over' && isHost) ? `<div class="g-panel cn-round-actions">${endBtn}${v.phase === 'over' && isHost ? '<button class="g-btn" data-act="newRound" type="button">New round (keep teams)</button>' : ''}</div>` : ''}
      </div>
      <div class="cn-setup small"><div class="cn-team red"><h4>Red</h4><ul>${teamList('red')}</ul></div><div class="cn-team blue"><h4>Blue</h4><ul>${teamList('blue')}</ul></div></div>
      ${v.clues.length ? `<details class="g-log"><summary>Clues</summary><ol>${v.clues.map((c) => `<li class="cn-${c.team}">${esc(c.word)} ${c.number === 'inf' ? '∞' : c.number}</li>`).join('')}</ol></details>` : ''}`;
  }
  const previous = grids.get(el);
  const sameRound = v.phase !== 'setup' && previous?.room === room.code &&
    v.words.length === previous.words.length && v.words.every((word, i) => word === previous.words[i]);
  if (v.phase === 'setup') grids.delete(el);
  else grids.set(el, { room: room.code, words: v.words, revealed: v.revealed });
  patch(el, `<div class="cn">${html}${logHtml(v.log)}</div>`);
  if (sameRound) v.revealed.forEach((revealed, i) => {
    if (revealed && !previous.revealed[i]) animateOnce(el.querySelector(`.cn-card[data-i="${i}"]`), [
      { transform: 'perspective(480px) rotateX(-84deg) translateY(-9px)', opacity: .75 },
      { offset: .78, transform: 'perspective(480px) rotateX(7deg)', opacity: 1 },
      { transform: 'perspective(480px) rotateX(0)' },
    ], 320);
  });

  el.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'team') send({ type: 'setTeam', team: b.dataset.team });
    if (a === 'spy') send({ type: 'setSpymaster', value: b.dataset.v === '1' });
    if (a === 'begin') send({ type: 'begin' });
    if (a === 'guess') send({ type: 'guess', index: Number(b.dataset.i) });
    if (a === 'end') send({ type: 'endTurn' });
    if (a === 'newRound') send({ type: 'newRound' });
  };
  el.onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.dataset.form !== 'clue') return;
    const num = f.number.value;
    send({ type: 'clue', word: f.word.value.trim(), number: num === 'inf' ? 'inf' : Number(num) });
    f.word.value = '';
  };
}
