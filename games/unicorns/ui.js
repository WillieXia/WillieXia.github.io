// Unstable Unicorns screen. The server's view controls which actions are available.
import { CARDS } from './cards.js';
import { cardArt, HAND_ICON, HORN_ICON } from './art.js';
import { esc, patch, nameOf, logHtml } from '../lib/ui.js';

let screens = new WeakMap();
export function unmount() { screens = new WeakMap(); }

const TYPE_LABEL = { baby: 'Baby Unicorn', basic: 'Basic Unicorn', magical: 'Magical Unicorn', magic: 'Magic', upgrade: 'Upgrade', downgrade: 'Downgrade', instant: 'Instant' };

const COMPACT = '(max-width: 640px), (orientation: landscape) and (max-height: 480px), (pointer: coarse) and (max-height: 550px)';

function cardTile(c, { cls = '', act = 'preview', note = '', full = false, canPlay = false, isNew = false } = {}) {
  const d = CARDS[c.key];
  return `<button class="uu-card t-${d.type} ${cls}" type="button" data-act="${act}" data-cid="${esc(c.cid)}"
    ${act === 'preview' ? 'aria-haspopup="dialog"' : `aria-pressed="${cls === 'picked'}"`}>
    <span class="uu-art" aria-hidden="true">${cardArt(d)}</span><span class="uu-name">${esc(d.name)}</span>
    <span class="uu-type">${TYPE_LABEL[d.type]}</span>
    ${canPlay || isNew || cls === 'picked' ? `<span class="uu-card-flags">${canPlay ? '<span class="uu-playable">Playable</span>' : ''}${isNew ? '<span class="uu-new">New</span>' : ''}${cls === 'picked' ? '<span class="uu-picked" aria-hidden="true">Selected</span>' : ''}</span>` : ''}
    ${full ? `<span class="uu-text">${esc(d.text)}</span>` : ''}${note ? `<span class="uu-note">${esc(note)}</span>` : ''}</button>`;
}

function getScreen(el) {
  let screen = screens.get(el);
  if (!screen) {
    patch(el, `<div class="uu"><div class="uu-announcer" role="status"></div><div class="uu-board"></div><dialog class="uu-preview" aria-labelledby="uu-preview-title"></dialog></div>`);
    screen = {
      board: el.querySelector('.uu-board'), dialog: el.querySelector('.uu-preview'), announcer: el.querySelector('.uu-announcer'),
      compact: el.ownerDocument.defaultView.matchMedia(COMPACT),
      selected: [], promptKey: '', targeting: null, preview: null, previous: null, newHand: new Set(),
    };
    screens.set(el, screen);
  }
  return screen;
}

const detailsKey = (el) => el.dataset.uuDetails ?? 'log';
const scrollKey = (el) => el.dataset.uuScroll ?? 'log';
const scrollers = (board) => board.querySelectorAll('[data-uu-scroll], .g-log ol');
const scopeOf = (el) => el.closest('[data-uu-scroll]')?.dataset.uuScroll;
const visibleInDetails = (el) => !el.closest('details:not([open])');

function sameButton(board, old) {
  if (!old?.dataset.act) return null;
  return [...board.querySelectorAll('button[data-act]')].find((b) =>
    scopeOf(b) === scopeOf(old) && ['act', 'cid', 'pid', 'id'].every((attr) => b.dataset[attr] === old.dataset[attr]) &&
    !b.disabled && visibleInDetails(b));
}

function summaryFor(board, old) {
  const parent = old.closest('details');
  if (!parent) return null;
  return [...board.querySelectorAll('details')].find((d) => detailsKey(d) === detailsKey(parent))?.querySelector('summary');
}

function fallbackFocus(board, old) {
  return summaryFor(board, old) ?? board.querySelector(old.closest('.g-panel, .uu-action-title, .uu-chain') ? '.uu-action-title' : '.uu-hand-title');
}

function closePreview(screen) {
  const { board, dialog, preview } = screen;
  if (!preview) return;
  screen.preview = null;
  dialog.close();
  const opener = sameButton(board, preview.opener);
  opener?.classList.remove('uu-lifted');
  (opener ?? fallbackFocus(board, preview.opener))?.focus({ preventScroll: true });
}

function restoreBoard(screen, html) {
  if (html === screen.html) return;
  const { board } = screen;
  const active = board.ownerDocument.activeElement;
  const hadFocus = board.contains(active);
  const activeRail = hadFocus && active.closest('.uu-rail');
  // If the user deliberately scrolled away from a focused card, don't pull it back.
  const followFocus = activeRail && active.matches(':focus-visible') && inRail(active, activeRail);
  const open = new Map([...board.querySelectorAll('details')].map((d) => [detailsKey(d), d.open]));
  const offsets = new Map([...scrollers(board)].map((el) => [scrollKey(el), [el.scrollLeft, el.scrollTop]]));
  patch(board, html);
  screen.html = html;
  for (const d of board.querySelectorAll('details')) if (open.has(detailsKey(d))) d.open = open.get(detailsKey(d));
  for (const el of scrollers(board)) {
    const offset = offsets.get(scrollKey(el));
    if (offset) [el.scrollLeft, el.scrollTop] = offset;
  }
  if (hadFocus) {
    const next = sameButton(board, active) ?? fallbackFocus(board, active);
    next?.focus({ preventScroll: true });
    if (followFocus && next?.closest('.uu-rail')) revealInRail(next, next.closest('.uu-rail'));
  }
}

function inRail(card, rail) {
  const a = card.getBoundingClientRect();
  const b = rail.getBoundingClientRect();
  return a.left >= b.left && a.right <= b.right;
}

function revealInRail(card, rail) {
  if (inRail(card, rail)) return;
  const a = card.getBoundingClientRect();
  const b = rail.getBoundingClientRect();
  rail.scrollLeft += a.left < b.left ? a.left - b.left - 6 : a.right - b.right + 6;
}

// Read only fresh entries in the server's rolling log, not old entries on join.
function newLogLines(before, after) {
  if (!before?.length) return [];
  const offset = before.findIndex((_, i) => before.slice(i).every((line, j) => line === after[j]));
  return offset < 0 ? [] : after.slice(before.length - offset);
}

function playLabel(play, instant) {
  if (play?.ok) return play.needsTarget ? 'Choose a Stable' : 'Play card';
  return instant ? `Play ${instant.name}` : '';
}

function syncPreview(screen, card, play, canNeigh) {
  const { dialog } = screen;
  const d = CARDS[card.key];
  // Don't turn a read-only inspection into a playable confirmation mid-gesture.
  const canOfferPlay = !dialog.open || screen.preview.offeredPlay;
  const label = canOfferPlay ? playLabel(play, canNeigh ? d : null) : '';
  screen.preview.offeredPlay = Boolean(label);
  if (!dialog.open) {
    dialog.innerHTML = `<div class="uu-preview-body t-${d.type}">
      <div class="uu-preview-heading"><span class="uu-type">${TYPE_LABEL[d.type]}</span><h3 id="uu-preview-title">${esc(d.name)}</h3></div>
      <div class="uu-preview-content" tabindex="0" role="region" aria-label="Card rules">
        <span class="uu-art" aria-hidden="true">${cardArt(d)}</span>
        <div class="uu-preview-copy"><p>${esc(d.text)}</p><p class="uu-note" hidden></p></div>
      </div>
      <div class="uu-preview-actions">
        <button class="g-btn ghost" data-act="close-preview" type="button" autofocus>Close</button>
      </div></div>`;
  }
  const confirm = dialog.querySelector('[data-act="play"]');
  if (label && !confirm) {
    dialog.querySelector('.uu-preview-actions').insertAdjacentHTML('beforeend', `<button class="g-btn primary" data-act="play" type="button">${esc(label)}</button>`);
  } else if (confirm && !label) {
    if (dialog.ownerDocument.activeElement === confirm) dialog.querySelector('[data-act="close-preview"]').focus();
    confirm.remove();
  } else if (confirm && confirm.textContent !== label) confirm.textContent = label;
  const problem = dialog.querySelector('.uu-note');
  if (problem.textContent !== (play?.problem ?? '')) problem.textContent = play?.problem ?? '';
  problem.hidden = !play?.problem;
  if (!dialog.open) dialog.showModal();
}

function oneShots(previous, v, me) {
  const lines = newLogLines(previous?.log, v.log);
  return {
    // A card can also arrive from another hand or pile, or a draw can refill the deck.
    drawn: new Set(previous ? me.hand.filter((c) => !previous.hand.has(c.cid)).map((c) => c.cid) : []),
    neighs: new Set(previous ? (v.chain?.neighs ?? []).filter((c) => !previous.neighs.has(c.cid)).map((c) => c.cid) : []),
    flashedNeigh: lines.some((line) => /: (?:Super )?Neigh!$/.test(line)),
  };
}

export function render(el, ctx) {
  const { view: v, room, you, send } = ctx;
  if (!v) return;
  const screen = getScreen(el);
  const { board, dialog } = screen;
  const name = (id) => esc(nameOf(room, id));
  const me = v.players.find((p) => p.id === you);
  const pr = v.prompt;
  const key = JSON.stringify([v.current, v.phase, pr, v.chain?.card.cid, v.chain?.neighs.length, v.log]);
  if (key !== screen.promptKey) {
    screen.selected = [];
    screen.promptKey = key;
    screen.targeting = null;
  }
  const { selected } = screen;
  const playable = new Map((pr?.mine && pr.kind === 'action' ? v.playable ?? [] : []).map((p) => [p.cid, p]));
  const neighable = new Set(pr?.mine && pr.kind === 'neigh'
    ? me.hand.filter((c) => CARDS[c.key].type === 'instant').map((c) => c.cid) : []);
  const play = playable.get(screen.targeting);
  if (!play?.ok || !play.needsTarget) screen.targeting = null;

  // Lookup for cards already visible to this seat; the preview never fetches cards.
  const where = new Map();
  for (const p of v.players) {
    p.stable.forEach((c) => where.set(c.cid, { ...c, place: `${p.id === you ? 'your' : `${nameOf(room, p.id)}'s`} Stable` }));
    (p.hand ?? []).forEach((c) => where.set(c.cid, { ...c, place: `${p.id === you ? 'your' : `${nameOf(room, p.id)}'s`} hand` }));
  }
  v.discard.forEach((c) => where.set(c.cid, { ...c, place: 'discard pile' }));
  (pr?.reveal ?? []).forEach((c) => where.set(c.cid, { ...c, place: where.get(c.cid)?.place ?? 'deck' }));
  if (v.chain) where.set(v.chain.card.cid, { ...v.chain.card, place: 'being played' });
  const { drawn, neighs, flashedNeigh } = oneShots(screen.previous, v, me);
  const handIds = new Set(me.hand.map((c) => c.cid));
  screen.previous = { log: v.log, hand: handIds, neighs: new Set((v.chain?.neighs ?? []).map((c) => c.cid)) };
  screen.newHand = new Set([...screen.newHand, ...drawn].filter((cid) => handIds.has(cid)));

  // ---- prompt panel
  let panel = '';
  const curName = name(v.current);
  if (v.phase === 'over') {
    panel = `<div class="g-result ${v.winner === you ? 'good' : 'evil'}"><b>${v.winner ? `${name(v.winner)} wins!` : 'Nobody wins.'}</b> ${esc(v.reason)}</div>`;
  } else if (!pr) {
    panel = '<p>Resolving…</p>';
  } else if (!pr.mine) {
    const who = pr.kind === 'neigh' ? 'other players' : name(pr.player);
    panel = `<p>Waiting for ${who}${pr.kind === 'neigh' ? ' to decide whether to Neigh' : `: ${esc(pr.label)}`}</p>`;
  } else if (pr.kind === 'action') {
    panel = screen.targeting
      ? `<p>Put <b>${esc(CARDS[where.get(screen.targeting).key].name)}</b> in whose Stable?</p><div class="uu-decision">${v.players.map((p) => `<button class="g-btn" data-act="target" data-pid="${esc(p.id)}" type="button" ${play.targets.includes(p.id) ? '' : 'disabled'}>${name(p.id)}${p.id === you ? ' (you)' : ''}</button>`).join(' ')}
         <button class="g-btn ghost" data-act="untarget" type="button">Cancel</button></div>`
      : `<p><b>Your Action phase.</b> ${esc(pr.label)} Open a Playable card, then confirm to play.</p>
         ${v.turn.played ? '<button class="g-btn" data-act="endActions" type="button">End Action phase</button>' : '<button class="g-btn" data-act="draw" type="button">Draw a card instead</button>'}`;
  } else if (pr.kind === 'bot') {
    panel = `<p><b>Beginning of your turn.</b> Use any of these effects, then draw.</p>
      ${pr.eligible.map((cid) => `<button class="g-btn" data-act="useEffect" data-cid="${esc(cid)}" type="button">Use ${esc(CARDS[where.get(cid).key].name)}</button>`).join(' ')}
      <button class="g-btn primary" data-act="skipEffects" type="button">Done: draw a card</button>`;
  } else if (pr.kind === 'neigh') {
    const options = me.hand.filter((c) => CARDS[c.key].type === 'instant');
    panel = `<p><b>Neigh?</b> Someone is trying to play a card (see above).</p>
      ${options.map((c) => `<button class="g-btn primary" data-act="neigh" data-cid="${esc(c.cid)}" type="button">Play ${esc(CARDS[c.key].name)}</button>`).join(' ')}
      <button class="g-btn" data-act="pass" type="button">Let it happen</button>`;
  } else if (pr.kind === 'choose') {
    const okCount = pr.counts.includes(selected.length);
    const need = pr.counts.filter((n) => n > 0);
    let options;
    if (pr.choice === 'player') {
      options = pr.eligible.map((id) => `<button class="g-btn ${selected.includes(id) ? 'primary' : ''}" data-act="sel" data-id="${esc(id)}" type="button" aria-pressed="${selected.includes(id)}">${name(id)}</button>`).join(' ');
    } else if (pr.choice === 'option') {
      options = pr.eligible.map((o) => `<button class="g-btn ${selected.includes(o) ? 'primary' : ''}" data-act="sel" data-id="${esc(o)}" type="button" aria-pressed="${selected.includes(o)}">${esc(pr.optionLabels?.[o] ?? o)}</button>`).join(' ');
    } else {
      options = `<div class="uu-row uu-rail uu-choices" data-uu-scroll="choices" role="group" aria-label="Cards to choose from">${pr.eligible.map((cid) => {
        const c = where.get(cid) ?? { cid, key: 'neigh' };
        return cardTile(c, { act: 'sel', cls: selected.includes(cid) ? 'picked' : '', note: c.place, full: true });
      }).join('')}</div>`;
    }
    panel = `<p><b>${esc(pr.label)}</b> ${need.length ? `(choose ${need.join(' or ')})` : ''}</p>${pr.choice === 'player' || pr.choice === 'option' ? `<div class="uu-decision">${options}</div>` : `<span class="uu-rail-hint">Swipe sideways for more choices</span>${options}`}
      <div class="uu-decision"><button class="g-btn primary" data-act="confirm" type="button" ${okCount && selected.length ? '' : 'disabled'}>Confirm</button>
      ${pr.counts.includes(0) ? '<button class="g-btn ghost" data-act="skip" type="button">Skip</button>' : ''}</div>`;
  }

  // ---- chain (card being played) and players' stables
  const chain = v.chain ? `<div class="uu-chain" data-uu-scroll="chain"><span><b>${name(v.chain.by)}</b> is playing</span> ${cardTile(v.chain.card, { full: true })}
    ${v.chain.neighs.map((n) => `<span class="uu-neigh ${neighs.has(n.cid) ? 'uu-neigh-new' : ''}"><span class="uu-art" aria-hidden="true">${cardArt(CARDS[n.key])}</span>${name(n.by)}: ${esc(CARDS[n.key].name)}!</span>`).join(' ')}</div>` : '';
  const stables = v.players.map((p) => `
    <details class="uu-player ${p.id === v.current ? 'current' : ''}" data-uu-details="stable:${esc(p.id)}" ${screen.compact.matches ? '' : 'open'}>
      <summary><span class="uu-phead"><b>${name(p.id)}${p.id === you ? ' (you)' : ''}</b> ${p.id === v.current ? '<span class="g-badge you">turn</span>' : ''}
        <span class="uu-count">${HORN_ICON}<span>${p.unicorns}/${v.winThreshold} Unicorns</span></span> <span class="muted uu-hand-count">${HAND_ICON}<span>${p.handCount} in hand</span></span></span></summary>
      <div class="uu-row uu-rail" data-uu-scroll="stable:${esc(p.id)}" role="group" aria-label="Stable cards">${p.stable.map((c) => cardTile(c)).join('') || '<span class="muted">empty Stable</span>'}</div>
      ${p.id !== you && p.hand ? `<div class="uu-visible-hand muted">Hand (visible):</div><div class="uu-row uu-rail small" data-uu-scroll="visible:${esc(p.id)}" role="group" aria-label="Visible hand">${p.hand.map((c) => cardTile(c)).join('') || '<span class="muted">no cards</span>'}</div>` : ''}
    </details>`).join('');
  const hand = me.hand.map((c) => {
    const pl = playable.get(c.cid);
    const canPlay = pl?.ok || neighable.has(c.cid);
    const cls = [canPlay ? 'can' : '', drawn.has(c.cid) ? 'uu-drawn' : ''].filter(Boolean).join(' ');
    return cardTile(c, { full: true, cls, canPlay, isNew: screen.newHand.has(c.cid), note: pl && !pl.ok ? pl.problem : '' });
  }).join('');

  const phaseName = { beginning: 'Beginning of turn', action: 'Action phase', end: 'End of turn', over: 'Game over' }[v.phase] ?? v.phase;
  restoreBoard(screen, `
    <div class="uu-shortcuts" role="group" aria-label="Jump to game controls">
      <button class="g-btn" data-act="jump-action" type="button">Current action</button>
      <button class="g-btn" data-act="jump-hand" type="button">Your hand (${me.hand.length})</button>
    </div>
    <div class="g-turn ${flashedNeigh && !neighs.size ? 'uu-neigh-settled' : ''}">${v.phase === 'over' ? 'Game over' : `${curName}'s turn — ${phaseName}`} · ${v.winThreshold} Unicorns to win ·
      <span class="muted">deck ${v.deckCount} · nursery ${v.nurseryCount} · discard ${v.discard.length}</span></div>
    <h4 class="uu-action-title" tabindex="-1">Current action</h4>
    ${chain}
    <div class="g-panel">${panel}</div>
    <div class="uu-hand-head">
      <div><h4 id="uu-hand-title" class="uu-hand-title" tabindex="-1">Your hand (${me.hand.length})</h4>
        ${me.hand.length ? `<p class="uu-rail-hint">${me.hand.length > 1 ? 'Swipe sideways · ' : ''}Open a card for rules</p>` : ''}</div>
      ${screen.newHand.size ? `<button class="g-btn" data-act="show-new" type="button">View new (${screen.newHand.size})</button>` : ''}
    </div>
    <div class="uu-row uu-rail uu-hand" role="group" aria-labelledby="uu-hand-title" data-uu-scroll="hand">${hand || '<span class="muted">no cards</span>'}</div>
    <h4>Stables</h4>
    ${stables}
    ${v.discard.length ? `<details class="g-log uu-discard" data-uu-details="discard"><summary>Discard pile (${v.discard.length})</summary><div class="uu-row uu-rail small" data-uu-scroll="discard">${v.discard.slice().reverse().map((c) => cardTile(c)).join('')}</div></details>` : ''}
    ${logHtml(v.log)}`);
  if (drawn.size) screen.announcer.textContent = `New in your hand: ${me.hand.filter((c) => drawn.has(c.cid)).map((c) => CARDS[c.key].name).join(', ')}.`;
  if (screen.preview) {
    const { cid, opener } = screen.preview;
    const current = where.get(cid);
    // A once-visible hand or deck reveal can become private on a later view.
    if (!current) closePreview(screen);
    else {
      sameButton(board, opener)?.classList.add('uu-lifted');
      syncPreview(screen, current, playable.get(cid), neighable.has(cid));
    }
  }

  dialog.oncancel = (e) => { e.preventDefault(); closePreview(screen); };
  el.onclick = (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled || b.hidden) return;
    const { act: a, cid, pid } = b.dataset;
    if (a === 'jump-action' || a === 'jump-hand') {
      const destination = board.querySelector(a === 'jump-action' ? '.uu-action-title' : '.uu-hand-title');
      destination.focus({ preventScroll: true });
      destination.scrollIntoView({ block: 'start' });
    } else if (a === 'show-new') {
      const unread = [...board.querySelectorAll('.uu-hand .uu-card')].find((c) => screen.newHand.has(c.dataset.cid));
      unread?.focus({ preventScroll: true });
      unread?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } else if (a === 'preview') {
      if (!where.has(cid) || dialog.open) return;
      screen.preview = { cid, opener: b };
      // Keep the opener and rail in place while acknowledging the new card.
      if (b.closest('.uu-hand') && screen.newHand.delete(cid)) render(el, ctx);
      else {
        b.classList.add('uu-lifted');
        syncPreview(screen, where.get(cid), playable.get(cid), neighable.has(cid));
      }
    } else if (a === 'close-preview') closePreview(screen);
    else if (a === 'play') {
      const chosen = screen.preview?.cid;
      const pl = playable.get(chosen);
      const canNeigh = neighable.has(chosen);
      if (!dialog.open || (!pl?.ok && !canNeigh)) return;
      closePreview(screen);
      if (canNeigh) send({ type: 'neigh', cid: chosen });
      else if (pl.needsTarget) {
        screen.targeting = pl.cid;
        render(el, ctx);
        board.querySelector('[data-act="target"]:enabled')?.focus();
      } else send({ type: 'play', cid: pl.cid });
    } else if (a === 'target') {
      const target = playable.get(screen.targeting);
      if (!target?.ok || !target.needsTarget || !target.targets.includes(pid)) return;
      screen.targeting = null;
      send({ type: 'play', cid: target.cid, target: pid });
    } else if (a === 'untarget') {
      const chosen = screen.targeting;
      screen.targeting = null;
      render(el, ctx);
      [...board.querySelectorAll('.uu-hand button')].find((card) => card.dataset.cid === chosen)?.focus();
    } else if (a === 'draw') send({ type: 'drawCard' });
    else if (a === 'endActions') send({ type: 'endActions' });
    else if (a === 'useEffect') send({ type: 'useEffect', cid });
    else if (a === 'skipEffects') send({ type: 'skipEffects' });
    else if (a === 'neigh') send({ type: 'neigh', cid });
    else if (a === 'pass') send({ type: 'pass' });
    else if (a === 'sel') {
      const id = b.dataset.id ?? cid;
      const max = Math.max(...pr.counts);
      if (selected.includes(id)) screen.selected = selected.filter((x) => x !== id);
      else if (max === 1) screen.selected = [id];
      else if (selected.length < max) screen.selected = [...selected, id];
      render(el, ctx);
    } else if (a === 'confirm') send({ type: 'choose', picks: selected });
    else if (a === 'skip') send({ type: 'choose', picks: [] });
  };
}
