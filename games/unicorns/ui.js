// Unstable Unicorns screen. Cards use original emoji art; text from cards.js.

import { CARDS } from './cards.js';
import { esc, patch, nameOf, logHtml } from '../lib/ui.js';

let selected = [];
let selKey = '';
let targeting = null; // cid of an Upgrade/Downgrade waiting for a Stable choice

export function unmount() { selected = []; selKey = ''; targeting = null; }

const TYPE_LABEL = { baby: 'Baby Unicorn', basic: 'Basic Unicorn', magical: 'Magical Unicorn', magic: 'Magic', upgrade: 'Upgrade', downgrade: 'Downgrade', instant: 'Instant' };

function cardTile(c, { cls = '', act = '', disabled = true, note = '', full = false } = {}) {
  const d = CARDS[c.key];
  return `<button class="uu-card t-${d.type} ${cls}" type="button" ${act ? `data-act="${act}" data-cid="${c.cid}"` : ''} ${disabled ? 'disabled' : ''} title="${esc(`${d.name} (${TYPE_LABEL[d.type]}): ${d.text}`)}">
    <span class="uu-art" aria-hidden="true">${d.emoji}</span><span class="uu-name">${esc(d.name)}</span>
    <span class="uu-type">${TYPE_LABEL[d.type]}</span>${full ? `<span class="uu-text">${esc(d.text)}</span>` : ''}${note ? `<span class="uu-note">${esc(note)}</span>` : ''}</button>`;
}

export function render(el, ctx) {
  const { view: v, room, you, send } = ctx;
  if (!v) return;
  const name = (id) => esc(nameOf(room, id));
  const me = v.players.find((p) => p.id === you);
  const pr = v.prompt;
  const key = `${pr?.kind}:${pr?.label}:${v.log.length}`;
  if (key !== selKey) { selected = []; selKey = key; targeting = null; }

  // Lookup for any card visible to me, with where it sits.
  const where = new Map();
  for (const p of v.players) {
    p.stable.forEach((c) => where.set(c.cid, { ...c, place: `${p.id === you ? 'your' : `${nameOf(room, p.id)}'s`} Stable` }));
    (p.hand ?? []).forEach((c) => where.set(c.cid, { ...c, place: `${p.id === you ? 'your' : `${nameOf(room, p.id)}'s`} hand` }));
  }
  v.discard.forEach((c) => where.set(c.cid, { ...c, place: 'discard pile' }));
  (pr?.reveal ?? []).forEach((c) => where.set(c.cid, { ...c, place: where.get(c.cid)?.place ?? 'deck' }));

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
    const t = targeting ? CARDS[where.get(targeting).key] : null;
    const play = targeting ? v.playable.find((p) => p.cid === targeting) : null;
    panel = targeting
      ? `<p>Put <b>${esc(t.name)}</b> in whose Stable?</p>${v.players.map((p) => `<button class="g-btn" data-act="target" data-pid="${p.id}" type="button" ${play.targets.includes(p.id) ? '' : 'disabled'}>${name(p.id)}${p.id === you ? ' (you)' : ''}</button>`).join(' ')}
         <button class="g-btn ghost" data-act="untarget" type="button">Cancel</button>`
      : `<p><b>Your Action phase.</b> ${esc(pr.label)} Tap a highlighted card in your hand to play it.</p>
         ${v.turn.played ? '<button class="g-btn" data-act="endActions" type="button">End Action phase</button>' : '<button class="g-btn" data-act="draw" type="button">Draw a card instead</button>'}`;
  } else if (pr.kind === 'bot') {
    panel = `<p><b>Beginning of your turn.</b> Use any of these effects, then draw.</p>
      ${pr.eligible.map((cid) => `<button class="g-btn" data-act="useEffect" data-cid="${cid}" type="button">Use ${esc(CARDS[where.get(cid).key].name)}</button>`).join(' ')}
      <button class="g-btn primary" data-act="skipEffects" type="button">Done: draw a card</button>`;
  } else if (pr.kind === 'neigh') {
    const neighs = me.hand.filter((c) => CARDS[c.key].type === 'instant');
    panel = `<p><b>Neigh?</b> Someone is trying to play a card (see above).</p>
      ${neighs.map((c) => `<button class="g-btn primary" data-act="neigh" data-cid="${c.cid}" type="button">Play ${esc(CARDS[c.key].name)}</button>`).join(' ')}
      <button class="g-btn" data-act="pass" type="button">Let it happen</button>`;
  } else if (pr.kind === 'choose') {
    const okCount = pr.counts.includes(selected.length);
    const need = pr.counts.filter((n) => n > 0);
    let options;
    if (pr.choice === 'player') {
      options = pr.eligible.map((id) => `<button class="g-btn ${selected.includes(id) ? 'primary' : ''}" data-act="sel" data-id="${id}" type="button">${name(id)}</button>`).join(' ');
    } else if (pr.choice === 'option') {
      options = pr.eligible.map((o) => `<button class="g-btn ${selected.includes(o) ? 'primary' : ''}" data-act="sel" data-id="${o}" type="button">${esc(pr.optionLabels?.[o] ?? o)}</button>`).join(' ');
    } else {
      options = `<div class="uu-row">${pr.eligible.map((cid) => {
        const c = where.get(cid) ?? { cid, key: 'neigh' };
        return cardTile(c, { act: 'sel', disabled: false, cls: selected.includes(cid) ? 'picked' : '', note: c.place, full: true }).replace(`data-cid="${cid}"`, `data-cid="${cid}" data-id="${cid}"`);
      }).join('')}</div>`;
    }
    panel = `<p><b>${esc(pr.label)}</b> ${need.length ? `(choose ${need.join(' or ')})` : ''}</p>${options}
      <div class="uu-row"><button class="g-btn primary" data-act="confirm" type="button" ${okCount && selected.length ? '' : 'disabled'}>Confirm</button>
      ${pr.counts.includes(0) ? '<button class="g-btn ghost" data-act="skip" type="button">Skip</button>' : ''}</div>`;
  }

  // ---- chain (card being played)
  const chain = v.chain ? `<div class="uu-chain"><b>${name(v.chain.by)}</b> is playing ${cardTile(v.chain.card, { full: true })}
    ${v.chain.neighs.map((n) => `<span class="uu-neigh">${name(n.by)}: ${esc(CARDS[n.key].name)}!</span>`).join(' ')}</div>` : '';

  // ---- players' stables
  const playable = new Map((v.playable ?? []).map((p) => [p.cid, p]));
  const stables = v.players.map((p) => `
    <div class="uu-player ${p.id === v.current ? 'current' : ''}">
      <div class="uu-phead"><b>${name(p.id)}</b>${p.id === you ? ' (you)' : ''} ${p.id === v.current ? '<span class="g-badge you">turn</span>' : ''}
        <span class="uu-count">🦄 ${p.unicorns}/${v.winThreshold}</span> <span class="muted">✋ ${p.handCount} in hand</span></div>
      <div class="uu-row">${p.stable.map((c) => cardTile(c)).join('') || '<span class="muted">empty Stable</span>'}</div>
      ${p.id !== you && p.hand ? `<div class="uu-row small"><span class="muted">Hand (visible):</span>${p.hand.map((c) => cardTile(c)).join('')}</div>` : ''}
    </div>`).join('');

  const hand = me.hand.map((c) => {
    const pl = playable.get(c.cid);
    return cardTile(c, { full: true, act: pl ? 'play' : '', disabled: !(pl && pl.ok), cls: pl?.ok ? 'can' : '', note: pl && !pl.ok ? pl.problem : '' });
  }).join('');

  const phaseName = { beginning: 'Beginning of turn', action: 'Action phase', end: 'End of turn', over: 'Game over' }[v.phase] ?? v.phase;
  patch(el, `
    <div class="uu">
      <div class="g-turn">${v.phase === 'over' ? 'Game over' : `${curName}'s turn — ${phaseName}`} · ${v.winThreshold} Unicorns to win ·
        <span class="muted">deck ${v.deckCount} · nursery ${v.nurseryCount} · discard ${v.discard.length}</span></div>
      ${chain}
      <div class="g-panel">${panel}</div>
      <h4>Your hand (${me.hand.length})</h4>
      <div class="uu-row uu-hand">${hand || '<span class="muted">no cards</span>'}</div>
      <h4>Stables</h4>
      ${stables}
      ${v.discard.length ? `<details class="g-log"><summary>Discard pile (${v.discard.length})</summary><div class="uu-row small">${v.discard.slice().reverse().map((c) => cardTile(c)).join('')}</div></details>` : ''}
      ${logHtml(v.log)}
    </div>`);

  el.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act;
    if (a === 'play') {
      const pl = playable.get(b.dataset.cid);
      if (pl.needsTarget) { targeting = pl.cid; render(el, ctx); return; }
      send({ type: 'play', cid: pl.cid });
    } else if (a === 'target') { send({ type: 'play', cid: targeting, target: b.dataset.pid }); targeting = null; }
    else if (a === 'untarget') { targeting = null; render(el, ctx); }
    else if (a === 'draw') send({ type: 'drawCard' });
    else if (a === 'endActions') send({ type: 'endActions' });
    else if (a === 'useEffect') send({ type: 'useEffect', cid: b.dataset.cid });
    else if (a === 'skipEffects') send({ type: 'skipEffects' });
    else if (a === 'neigh') send({ type: 'neigh', cid: b.dataset.cid });
    else if (a === 'pass') send({ type: 'pass' });
    else if (a === 'sel') {
      const id = b.dataset.id;
      const max = Math.max(...pr.counts);
      if (selected.includes(id)) selected = selected.filter((x) => x !== id);
      else if (max === 1) selected = [id];
      else if (selected.length < max) selected = [...selected, id];
      render(el, ctx);
    } else if (a === 'confirm') send({ type: 'choose', picks: selected });
    else if (a === 'skip') send({ type: 'choose', picks: [] });
  };
}
