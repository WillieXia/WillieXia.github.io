// Unstable Unicorns screen. The server's view controls which actions are available.
import { CARDS } from './cards.js';
import { cardArt, HAND_ICON, HORN_ICON } from './art.js';
import { esc, patch, nameOf, logHtml } from '../lib/ui.js';

let screens = new WeakMap();
export function unmount() { screens = new WeakMap(); }

const TYPE_LABEL = { baby: 'Baby Unicorn', basic: 'Basic Unicorn', magical: 'Magical Unicorn', magic: 'Magic', upgrade: 'Upgrade', downgrade: 'Downgrade', instant: 'Instant' };

function cardTile(c, { cls = '', act = 'preview', note = '', full = false } = {}) {
  const d = CARDS[c.key];
  return `<button class="uu-card t-${d.type} ${cls}" type="button" data-act="${act}" data-cid="${esc(c.cid)}"
    ${act === 'preview' ? 'aria-haspopup="dialog"' : `aria-pressed="${cls === 'picked'}"`}>
    <span class="uu-art" aria-hidden="true">${cardArt(d)}</span><span class="uu-name">${esc(d.name)}</span>
    <span class="uu-type">${TYPE_LABEL[d.type]}</span>${full ? `<span class="uu-text">${esc(d.text)}</span>` : ''}${note ? `<span class="uu-note">${esc(note)}</span>` : ''}</button>`;
}

function getScreen(el) {
  let screen = screens.get(el);
  if (!screen) {
    patch(el, `<div class="uu"><div class="uu-board"></div><dialog class="uu-preview" aria-labelledby="uu-preview-title"></dialog></div>`);
    screen = { board: el.querySelector('.uu-board'), dialog: el.querySelector('.uu-preview'), selected: [], promptKey: '', targeting: null, preview: null, previous: null };
    screens.set(el, screen);
  }
  return screen;
}

function sameButton(board, old) {
  if (!old?.dataset.act) return null;
  return [...board.querySelectorAll('button[data-act]')].find((b) =>
    ['act', 'cid', 'pid', 'id'].every((attr) => b.dataset[attr] === old.dataset[attr]) && !b.disabled);
}

function closePreview(screen) {
  const { board, dialog, preview } = screen;
  if (!preview) return;
  screen.preview = null;
  dialog.close();
  const opener = sameButton(board, preview.opener);
  opener?.classList.remove('uu-lifted');
  (opener ?? board.querySelector('.uu-hand-title'))?.focus({ preventScroll: true });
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

function oneShots(previous, v, me) {
  const lines = newLogLines(previous?.log, v.log);
  const drawPrefix = `${me.name} drew `;
  const drew = previous?.deckCount > v.deckCount && lines.some((line) =>
    line.startsWith(drawPrefix) && /^(?:\d+ cards?\.|a card for their action\.)$/.test(line.slice(drawPrefix.length)));
  const flashedNeigh = lines.some((line) => /: (?:Super )?Neigh!$/.test(line));
  return {
    drawn: new Set(drew ? me.hand.filter((c) => !previous.hand.has(c.cid)).map((c) => c.cid) : []),
    neighs: new Set(previous ? (v.chain?.neighs ?? []).filter((c) => !previous.neighs.has(c.cid)).map((c) => c.cid) : []),
    flashedNeigh,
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
    closePreview(screen);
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
  if (screen.preview && !where.has(screen.preview.cid)) closePreview(screen);

  const { drawn, neighs, flashedNeigh } = oneShots(screen.previous, v, me);
  screen.previous = { log: v.log, deckCount: v.deckCount, hand: new Set(me.hand.map((c) => c.cid)), neighs: new Set((v.chain?.neighs ?? []).map((c) => c.cid)) };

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
      ? `<p>Put <b>${esc(CARDS[where.get(screen.targeting).key].name)}</b> in whose Stable?</p>${v.players.map((p) => `<button class="g-btn" data-act="target" data-pid="${esc(p.id)}" type="button" ${play.targets.includes(p.id) ? '' : 'disabled'}>${name(p.id)}${p.id === you ? ' (you)' : ''}</button>`).join(' ')}
         <button class="g-btn ghost" data-act="untarget" type="button">Cancel</button>`
      : `<p><b>Your Action phase.</b> ${esc(pr.label)} Select a highlighted card to preview it, then confirm to play.</p>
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
      options = pr.eligible.map((id) => `<button class="g-btn ${selected.includes(id) ? 'primary' : ''}" data-act="sel" data-id="${esc(id)}" type="button">${name(id)}</button>`).join(' ');
    } else if (pr.choice === 'option') {
      options = pr.eligible.map((o) => `<button class="g-btn ${selected.includes(o) ? 'primary' : ''}" data-act="sel" data-id="${esc(o)}" type="button">${esc(pr.optionLabels?.[o] ?? o)}</button>`).join(' ');
    } else {
      options = `<div class="uu-row">${pr.eligible.map((cid) => {
        const c = where.get(cid) ?? { cid, key: 'neigh' };
        return cardTile(c, { act: 'sel', cls: selected.includes(cid) ? 'picked' : '', note: c.place, full: true });
      }).join('')}</div>`;
    }
    panel = `<p><b>${esc(pr.label)}</b> ${need.length ? `(choose ${need.join(' or ')})` : ''}</p>${options}
      <div class="uu-row"><button class="g-btn primary" data-act="confirm" type="button" ${okCount && selected.length ? '' : 'disabled'}>Confirm</button>
      ${pr.counts.includes(0) ? '<button class="g-btn ghost" data-act="skip" type="button">Skip</button>' : ''}</div>`;
  }

  // ---- chain (card being played) and players' stables
  const chain = v.chain ? `<div class="uu-chain"><b>${name(v.chain.by)}</b> is playing ${cardTile(v.chain.card, { full: true })}
    ${v.chain.neighs.map((n) => `<span class="uu-neigh ${neighs.has(n.cid) ? 'uu-neigh-new' : ''}"><span class="uu-art" aria-hidden="true">${cardArt(CARDS[n.key])}</span>${name(n.by)}: ${esc(CARDS[n.key].name)}!</span>`).join(' ')}</div>` : '';
  const stables = v.players.map((p) => `
    <div class="uu-player ${p.id === v.current ? 'current' : ''}">
      <div class="uu-phead"><b>${name(p.id)}</b>${p.id === you ? ' (you)' : ''} ${p.id === v.current ? '<span class="g-badge you">turn</span>' : ''}
        <span class="uu-count">${HORN_ICON}<span>${p.unicorns}/${v.winThreshold} Unicorns</span></span> <span class="muted uu-hand-count">${HAND_ICON}<span>${p.handCount} in hand</span></span></div>
      <div class="uu-row">${p.stable.map((c) => cardTile(c)).join('') || '<span class="muted">empty Stable</span>'}</div>
      ${p.id !== you && p.hand ? `<div class="uu-row small"><span class="muted">Hand (visible):</span>${p.hand.map((c) => cardTile(c)).join('')}</div>` : ''}
    </div>`).join('');
  const hand = me.hand.map((c) => {
    const pl = playable.get(c.cid);
    const canPlay = pl?.ok || neighable.has(c.cid);
    const cls = [canPlay ? 'can' : '', drawn.has(c.cid) ? 'uu-drawn' : ''].filter(Boolean).join(' ');
    return cardTile(c, { full: true, cls, note: pl && !pl.ok ? pl.problem : '' });
  }).join('');

  const phaseName = { beginning: 'Beginning of turn', action: 'Action phase', end: 'End of turn', over: 'Game over' }[v.phase] ?? v.phase;
  const active = el.ownerDocument.activeElement;
  const detailsOpen = ['.uu-discard', '.g-log:not(.uu-discard)'].filter((selector) => board.querySelector(selector)?.open);
  patch(board, `
    <div class="g-turn ${flashedNeigh && !neighs.size ? 'uu-neigh-settled' : ''}">${v.phase === 'over' ? 'Game over' : `${curName}'s turn — ${phaseName}`} · ${v.winThreshold} Unicorns to win ·
      <span class="muted">deck ${v.deckCount} · nursery ${v.nurseryCount} · discard ${v.discard.length}</span></div>
    ${chain}
    <div class="g-panel">${panel}</div>
    <h4 class="uu-hand-title" tabindex="-1">Your hand (${me.hand.length})</h4>
    <div class="uu-row uu-hand">${hand || '<span class="muted">no cards</span>'}</div>
    <h4>Stables</h4>
    ${stables}
    ${v.discard.length ? `<details class="g-log uu-discard"><summary>Discard pile (${v.discard.length})</summary><div class="uu-row small">${v.discard.slice().reverse().map((c) => cardTile(c)).join('')}</div></details>` : ''}
    ${logHtml(v.log)}`);
  for (const selector of detailsOpen) board.querySelector(selector)?.setAttribute('open', '');
  if (screen.preview) sameButton(board, screen.preview.opener)?.classList.add('uu-lifted');
  if (active?.dataset.act && !active.isConnected) {
    (sameButton(board, active) ?? board.querySelector('.uu-hand-title')).focus({ preventScroll: true });
  }

  dialog.oncancel = (e) => { e.preventDefault(); closePreview(screen); };
  el.onclick = (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b || b.disabled) return;
    const { act: a, cid, pid } = b.dataset;
    if (a === 'preview') {
      if (!where.has(cid) || dialog.open) return;
      const d = CARDS[where.get(cid).key];
      const pl = playable.get(cid);
      const label = playLabel(pl, neighable.has(cid) ? d : null);
      screen.preview = { cid, opener: b };
      b.classList.add('uu-lifted');
      dialog.innerHTML = `<div class="uu-preview-body t-${d.type}">
        <span class="uu-art" aria-hidden="true">${cardArt(d)}</span>
        <div class="uu-preview-copy"><span class="uu-type">${TYPE_LABEL[d.type]}</span>
          <h3 id="uu-preview-title">${esc(d.name)}</h3><p>${esc(d.text)}</p>
          ${pl?.problem ? `<p class="uu-note">${esc(pl.problem)}</p>` : ''}</div>
        <div class="uu-preview-actions">
          <button class="g-btn ghost" data-act="close-preview" type="button" autofocus>Close</button>
          ${label ? `<button class="g-btn primary" data-act="play" type="button">${label}</button>` : ''}
        </div></div>`;
      dialog.showModal();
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
