// Chess screen: board from the server's FEN, legal targets from the server's
// legal-move list, optional clock display.

import { esc, patch, nameOf, logHtml } from '../lib/ui.js';
import { animateOnce } from '../lib/motion.js';
import { pieceArt, PIECE_NAME } from './art.js';

const positionByBoard = new WeakMap();
const FILES = 'abcdefgh';

let selected = null;
let promo = null; // { from, to }
let pending = null; // { from, to, promotion } that could also claim a draw
let clockTimer = null;
let flagSentFor = null;

export function unmount() {
  clearInterval(clockTimer);
  clockTimer = null;
  selected = null;
  promo = null;
  pending = null;
}

const sameMove = (a, b) => a.from === b.from && a.to === b.to && (a.promotion ?? null) === (b.promotion ?? null);

function parseFen(fen) {
  const board = {};
  fen.split(' ')[0].split('/').forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else { board[`${FILES[f]}${8 - r}`] = ch; f++; }
    }
  });
  return board;
}

const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function render(el, ctx) {
  const { view: v, room, send } = ctx;
  if (!v) return;
  const me = v.you;
  const board = parseFen(v.fen);
  const previous = positionByBoard.get(el);
  const last = v.lastMove;
  const justMoved = last && previous?.room === room.code && previous.color === me.color &&
    v.moves.length === previous.ply + 1 && previous.board[last.from] && board[last.to];
  positionByBoard.set(el, { room: room.code, color: me.color, ply: v.moves.length, board });
  const myTurn = v.status === 'playing' && v.turn === me.color;
  if (!myTurn) { selected = null; promo = null; pending = null; }
  const targets = selected ? v.legal.filter((m) => m.from === selected) : [];
  const ranks = me.color === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = me.color === 'w' ? [...FILES] : [...FILES].reverse();
  const kingSq = v.inCheck ? Object.keys(board).find((sq) => board[sq] === (v.turn === 'w' ? 'K' : 'k')) : null;
  let squares = '';
  for (const r of ranks) {
    for (const f of files) {
      const sq = `${f}${r}`;
      const piece = board[sq];
      const dark = (FILES.indexOf(f) + r) % 2 === 0;
      const isTarget = targets.some((m) => m.to === sq);
      const mine = piece && (piece === piece.toUpperCase() ? 'w' : 'b') === me.color;
      const movable = myTurn && mine && v.legal.some((m) => m.from === sq);
      const cls = ['ch-sq', dark ? 'dark' : 'light', selected === sq ? 'sel' : '', isTarget ? 'target' : '',
        v.lastMove && (v.lastMove.from === sq || v.lastMove.to === sq) ? 'last' : '', kingSq === sq ? 'check' : ''].join(' ');
      squares += `<button class="${cls}" data-sq="${sq}" type="button" ${movable || isTarget ? '' : 'disabled'} aria-label="${sq}${piece ? `, ${piece === piece.toUpperCase() ? 'white' : 'black'} ${PIECE_NAME[piece.toLowerCase()]}` : ''}">
        ${piece ? pieceArt(piece) : ''}${isTarget && !piece ? '<i></i>' : ''}</button>`;
    }
  }
  const opp = v.players.find((p) => p.color !== me.color);
  const clockFor = (c) => (v.clock ? `<span class="ch-clock ${v.turn === c && v.status === 'playing' ? 'run' : ''}" data-clock="${c}">${fmt(v.clock[c])}</span>` : '');
  const pairs = [];
  for (let i = 0; i < v.moves.length; i += 2) pairs.push(`<li>${esc(v.moves[i])} ${esc(v.moves[i + 1] ?? '')}</li>`);
  let status;
  if (v.status === 'over') {
    const r = v.result;
    status = `<div class="g-result ${r.winner === me.color ? 'good' : r.winner ? 'evil' : ''}"><b>${r.winner ? `${r.winner === 'w' ? 'White' : 'Black'} wins` : 'Draw'}</b> by ${esc(r.reason)}.</div>`;
  } else {
    status = `${myTurn ? '<b>Your move</b>' : `Waiting for ${esc(nameOf(room, opp.id))}`} (${v.turn === 'w' ? 'White' : 'Black'} to play)${v.inCheck ? ' — <b>check!</b>' : ''}`;
  }
  const offerIn = v.drawOffer && v.drawOffer !== me.color;
  const controls = v.status === 'playing' ? `
    ${offerIn ? '<span>Your opponent offers a draw.</span> <button class="g-btn primary" data-act="acceptDraw" type="button">Accept</button> <button class="g-btn" data-act="declineDraw" type="button">Decline</button>' : ''}
    <button class="g-btn" data-act="offerDraw" type="button" ${v.drawOffer ? 'disabled' : ''}>${v.drawOffer === me.color ? 'Draw offered' : 'Offer draw'}</button>
    ${myTurn ? `<button class="g-btn" data-act="claimDraw" type="button" ${v.canClaimDraw ? '' : 'disabled title="Available after threefold repetition or 50 moves without a capture or pawn move"'}>Claim draw</button>` : ''}
    <button class="g-btn ghost" data-act="resign" type="button">Resign</button>` : '';
  const promoPicker = promo ? `<div class="ch-promo" role="dialog" aria-label="Promote to">${['q', 'r', 'b', 'n'].map((p) => `<button class="g-btn" data-promo="${p}" type="button" aria-label="Promote to ${PIECE_NAME[p]}">${pieceArt(me.color === 'w' ? p.toUpperCase() : p)}</button>`).join('')}
    <button class="g-btn ghost" data-promo="" type="button">Cancel</button></div>` : '';
  const claimPicker = pending ? `<div class="ch-promo" role="dialog" aria-label="Move or claim a draw">
    <button class="g-btn" data-pending="move" type="button">Just move</button>
    <button class="g-btn primary" data-pending="claim" type="button">Move and claim draw</button>
    <button class="g-btn ghost" data-pending="" type="button">Cancel</button></div>` : '';

  patch(el, `
    <div class="ch">
      <div class="ch-table">
        <div class="ch-player">${esc(nameOf(room, opp.id))} (${opp.color === 'w' ? 'White' : 'Black'}) ${clockFor(opp.color)}</div>
        <div class="ch-board">${squares}</div>
        <div class="ch-player">${esc(nameOf(room, me.id))} (you, ${me.color === 'w' ? 'White' : 'Black'}) ${clockFor(me.color)}</div>
      </div>
      <div class="ch-controls">
        <div class="g-turn">${status}</div>
        ${promoPicker}${claimPicker}
        <div class="g-panel">${controls}</div>
        ${pairs.length ? `<details class="g-log" open><summary>Moves</summary><ol class="ch-moves">${pairs.join('')}</ol></details>` : ''}
        ${logHtml(v.log)}
      </div>
    </div>`);

  if (justMoved) {
    const glide = (from, to) => {
      const source = el.querySelector(`[data-sq="${from}"]`);
      const dest = el.querySelector(`[data-sq="${to}"]`);
      if (!source || !dest) return;
      const a = source.getBoundingClientRect();
      const b = dest.getBoundingClientRect();
      dest.classList.add('ch-moving');
      const anim = animateOnce(dest.querySelector('.ch-pc'), [
        { transform: `translate(${a.x - b.x}px, ${a.y - b.y}px) scale(1.12)` },
        { transform: 'translate(0, 0) scale(1)' },
      ], 320);
      if (anim) anim.addEventListener('finish', () => dest.classList.remove('ch-moving'), { once: true });
      else dest.classList.remove('ch-moving');
    };
    glide(last.from, last.to);
    // Castling also moves the rook; derive its squares from the confirmed king move.
    if (previous.board[last.from].toLowerCase() === 'k' && last.from[0] === 'e' && ['c', 'g'].includes(last.to[0])) {
      const kingSide = last.to[0] === 'g';
      const rank = last.to[1];
      glide(`${kingSide ? 'h' : 'a'}${rank}`, `${kingSide ? 'f' : 'd'}${rank}`);
    }
  }

  // The clock display ticks only while a timed game is running.
  clearInterval(clockTimer);
  clockTimer = null;
  if (v.clock && v.status === 'playing' && v.clock.runningSince !== null) {
    const tick = () => {
      const now = Date.now() + (ctx.serverOffset ?? 0);
      const left = v.clock[v.turn] - (now - v.clock.runningSince);
      const span = el.querySelector(`[data-clock="${v.turn}"]`);
      if (span) span.textContent = fmt(left);
      if (left <= 0 && flagSentFor !== v.moves.length) {
        flagSentFor = v.moves.length;
        send({ type: 'flag' });
      }
    };
    tick();
    clockTimer = setInterval(tick, 250);
  }

  // A move that would make a correct declared-move draw claim (FIDE 9.2/9.3) asks first.
  const submit = (m) => {
    selected = null;
    promo = null;
    if ((v.claimMoves ?? []).some((c) => sameMove(c, m))) { pending = m; render(el, ctx); return; }
    send({ type: 'move', ...m });
    render(el, ctx);
  };

  el.onclick = (e) => {
    const c = e.target.closest('[data-pending]');
    if (c) {
      if (c.dataset.pending === 'move') send({ type: 'move', ...pending });
      if (c.dataset.pending === 'claim') send({ type: 'claimDraw', move: pending });
      pending = null;
      render(el, ctx);
      return;
    }
    const p = e.target.closest('[data-promo]');
    if (p) {
      if (p.dataset.promo) { submit({ from: promo.from, to: promo.to, promotion: p.dataset.promo }); return; }
      promo = null; selected = null;
      render(el, ctx);
      return;
    }
    const a = e.target.closest('[data-act]');
    if (a && !a.disabled) {
      if (a.dataset.act === 'resign' && !confirm('Resign this game?')) return;
      send({ type: a.dataset.act });
      return;
    }
    const b = e.target.closest('[data-sq]');
    if (!b || b.disabled) return;
    const sq = b.dataset.sq;
    const move = targets.filter((m) => m.to === sq);
    if (selected && move.length) {
      if (move.some((m) => m.promotion)) { promo = { from: selected, to: sq }; render(el, ctx); return; }
      submit({ from: selected, to: sq });
      return;
    }
    selected = selected === sq ? null : sq;
    render(el, ctx);
  };
}
