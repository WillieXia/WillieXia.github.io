// Avalon screen. Renders the per-player view sent by the server; every button
// maps to one engine action, and buttons for illegal actions are disabled.

import { esc, patch, nameOf, logHtml } from '../lib/ui.js';
import { animateOnce } from '../lib/motion.js';
import { mark, questShield } from './art.js';

const ROLE_INFO = {
  merlin: 'You know the agents of evil (except Mordred). Stay hidden: if the Assassin names you, evil wins.',
  percival: 'One of the two players below is Merlin, the other may be Morgana.',
  servant: 'Loyal to Arthur. Find the traitors and keep them off your quests.',
  assassin: 'Fail quests. If good wins three quests, you get one shot at naming Merlin.',
  morgana: 'Evil. Percival sees you as a possible Merlin.',
  mordred: 'Evil, and hidden even from Merlin.',
  oberon: 'Evil, but you do not know the other evil players and they do not know you.',
  minion: 'A Minion of Mordred. Fail quests without getting caught.',
};

const QUEST_STATUS = { pending: 'Pending', now: 'Current', ok: 'Success', bad: 'Failed' };
const EVIL_ROLES = new Set(['assassin', 'morgana', 'mordred', 'oberon', 'minion']);
let picked = new Set();
let pickKey = '';
let hideRole = false;
let questProgress = new WeakMap();

export function unmount() {
  picked = new Set();
  pickKey = '';
  questProgress = new WeakMap();
}

function badge(icon, label, variant = '', title = '') {
  return `<span class="g-badge av-badge ${variant}"${title ? ` title="${esc(title)}"` : ''}>${mark(icon)}${esc(label)}</span>`;
}

function roleHtml(v, you, name) {
  const me = v.you;
  if (!me) return '';
  if (hideRole) {
    return `<div class="av-role av-role-hidden"><div class="av-role-head">
      <b>Role hidden</b><button class="g-btn small ghost" data-act="toggleRole" type="button" aria-expanded="false">Show my role</button>
    </div></div>`;
  }
  const known = me.knowledge.map((k) => name(k.id)).join(', ');
  const knowLine = me.role === 'percival' ? `Merlin is one of: <b>${known || 'nobody'}</b>`
    : me.knowledge.length ? `Evil players you know: <b>${known}</b>` : '';
  const ladyMine = (v.lady?.results ?? []).filter((r) => r.by === you && r.allegiance);
  const side = me.side === 'evil' ? 'evil' : 'good';
  const portrait = Object.hasOwn(ROLE_INFO, me.role)
    ? `<img class="av-portrait" src="${new URL(`./portraits/${me.role}.svg`, import.meta.url).href}" alt="" width="320" height="200">`
    : '';
  return `<div class="av-role ${side}">
    ${portrait}
    <div class="av-role-copy">
      <div class="av-role-head">
        <div class="av-rolename">${esc(me.roleName)} ${badge(side, side, side)}</div>
        <button class="g-btn small ghost" data-act="toggleRole" type="button" aria-expanded="true" aria-label="Hide my role">Hide</button>
      </div>
      <div class="muted">${esc(ROLE_INFO[me.role])}</div>
      ${knowLine ? `<div>${knowLine}</div>` : ''}
      ${ladyMine.map((r) => `<div>Lady of the Lake: <b>${name(r.target)}</b> is <b>${esc(r.allegiance)}</b>.</div>`).join('')}
    </div>
  </div>`;
}

export function render(el, ctx) {
  const { view: v, room, you, send } = ctx;
  if (!v) {
    el.replaceChildren();
    el.onclick = null;
    questProgress.delete(el);
    return;
  }
  const name = (id) => esc(nameOf(room, id));
  const me = v.you;
  const n = v.players.length;
  const size = v.teamSizes[v.quest] ?? 0;
  const amLeader = v.leader === you;
  const key = `${v.phase}:${v.quest}:${v.voteHistory.length}`;
  if (key !== pickKey) { picked = new Set(); pickKey = key; }

  // A fresh mount takes the current result count as its baseline.
  const previous = questProgress.get(el);
  const completed = v.questResults.length;
  const newResult = previous && previous.room === room.code && previous.you === you && completed > previous.completed;
  questProgress.set(el, { room: room.code, you, completed });

  // --- quest track
  const track = v.teamSizes.map((s, i) => {
    const res = v.questResults[i];
    const state = res ? (res.success ? 'ok' : 'bad') : i === v.quest && v.phase !== 'over' ? 'now' : 'pending';
    return `<div class="av-quest ${state}" data-quest="${i}" title="Quest ${i + 1}">
      <span class="av-visually-hidden">Quest ${i + 1}, team of ${s}: </span>${questShield(state, s)}
      <b>${QUEST_STATUS[state]}</b>${v.failsRequired[i] === 2 ? '<small>2 fails needed</small>' : ''}${res ? `<small>${res.fails} fail${res.fails === 1 ? '' : 's'}</small>` : ''}
    </div>`;
  }).join('');
  const rejects = Array.from({ length: 5 }, (_, i) => `<span class="av-rej ${i < v.rejections ? 'on' : ''}"></span>`).join('');

  // --- players
  const choosing = me && ((v.phase === 'propose' && amLeader) || (v.phase === 'lady' && v.lady?.holder === you) || (v.phase === 'assassinate' && me.role === 'assassin'));
  const ladyBlocked = (id) => v.phase === 'lady' && (id === you || v.lady.history.includes(id));
  const players = v.players.map((p) => {
    const tags = [];
    if (p.id === v.leader && v.phase !== 'over') tags.push(badge('crown', 'leader', '', 'Leader'));
    if (v.lady?.holder === p.id) tags.push(badge('lake', 'lady', '', 'Lady of the Lake'));
    if (v.team.includes(p.id)) tags.push(badge('banner', 'on team', 'you'));
    if (v.phase === 'vote' && v.voted.includes(p.id)) tags.push(badge('ballot', 'voted'));
    if (v.phase === 'quest' && v.questPlayed.includes(p.id)) tags.push(badge('cards', 'played'));
    const publicRole = v.phase === 'over' && v.roles?.[p.id];
    if (publicRole) {
      const side = EVIL_ROLES.has(publicRole) ? 'evil' : 'good';
      tags.push(badge(side, publicRole, side));
    }
    const disabled = !choosing || ladyBlocked(p.id) || (v.phase === 'assassinate' && p.id === you);
    return `<li><button class="av-player ${picked.has(p.id) ? 'picked' : ''}" data-act="pick" data-id="${p.id}" type="button" ${disabled ? 'disabled' : ''}>
      ${name(p.id)}${p.id === you ? ' (you)' : ''}</button> ${tags.join(' ')}</li>`;
  }).join('');

  // --- phase panel
  let panel = '';
  const teamNames = v.team.map(name).join(', ');
  if (v.phase === 'propose') {
    panel = amLeader
      ? `<p><b>You are the Leader.</b> Pick exactly ${size} players for quest ${v.quest + 1}, then propose.</p>
         <button class="g-btn primary" data-act="propose" type="button" ${picked.size === size ? '' : 'disabled'}>Propose team (${picked.size}/${size})</button>`
      : `<p>Waiting for <b>${name(v.leader)}</b> to propose a team of ${size}.</p>`;
  } else if (v.phase === 'vote') {
    panel = `<p>Proposed team: <b>${teamNames}</b></p>` + (v.myVote === null
      ? `<p>Do you approve this team?</p><button class="g-btn primary" data-act="vote" data-v="1" type="button">Approve</button>
         <button class="g-btn" data-act="vote" data-v="0" type="button">Reject</button>`
      : `<p>You voted <b>${v.myVote ? 'approve' : 'reject'}</b>. Waiting for ${n - v.voted.length} more vote(s).</p>`);
  } else if (v.phase === 'quest') {
    const onTeam = v.team.includes(you);
    panel = `<p>Quest ${v.quest + 1} team: <b>${teamNames}</b>${v.failsRequired[v.quest] === 2 ? ' (two Fail cards needed to fail it)' : ''}</p>` + (onTeam && !v.myQuestCard && me
      ? `<button class="g-btn primary av-card-action" data-act="quest" data-card="success" type="button">${mark('ok')}Success</button>
         <button class="g-btn av-card-action" data-act="quest" data-card="fail" type="button" ${me.side === 'good' ? 'disabled title="Loyal servants must play Success"' : ''}>${mark('bad')}Fail</button>`
      : `<p>${onTeam && v.myQuestCard ? `You played <b>${esc(v.myQuestCard)}</b>. ` : ''}Waiting for ${v.team.length - v.questPlayed.length} quest card(s).</p>`);
  } else if (v.phase === 'lady') {
    panel = v.lady.holder === you
      ? `<p>Use the Lady of the Lake: pick a player to learn their loyalty.</p>
         <button class="g-btn primary" data-act="lady" type="button" ${picked.size === 1 ? '' : 'disabled'}>Examine</button>`
      : `<p>Waiting for <b>${name(v.lady.holder)}</b> to use the Lady of the Lake.</p>`;
  } else if (v.phase === 'assassinate') {
    panel = me?.role === 'assassin'
      ? `<p><b>Good completed three quests.</b> Discuss with evil, then name the player you think is Merlin.</p>
         <button class="g-btn primary" data-act="assassinate" type="button" ${picked.size === 1 ? '' : 'disabled'}>Assassinate</button>`
      : `<p>Good completed three quests. The Assassin is choosing who to name as Merlin…</p>`;
  } else if (v.phase === 'over') {
    panel = `<div class="g-result ${v.winner}"><b>${v.winner === 'good' ? 'Good' : 'Evil'} wins!</b> ${esc(v.reason)}</div>`;
  }

  const history = v.voteHistory.length ? `<details class="g-log"><summary>Vote history</summary><ol>${v.voteHistory.map((h) => `<li>Quest ${h.quest + 1}, leader ${name(h.leader)}: ${h.team.map(name).join(', ')} —
    <b>${h.approved ? 'approved' : 'rejected'}</b> (approve: ${Object.entries(h.votes).filter(([, a]) => a).map(([id]) => name(id)).join(', ') || 'none'})</li>`).join('')}</ol></details>` : '';

  patch(el, `
    <div class="av">
      ${roleHtml(v, you, name)}
      <div class="av-board"><div class="av-quests" role="group" aria-label="Quest track">${track}</div><div class="av-rejects" title="Rejected proposals in a row (5 = evil wins)">Rejections ${rejects}</div></div>
      <div class="g-turn">${phaseTitle(v, name)}</div>
      <div class="g-panel">${panel}</div>
      <ul class="av-players">${players}</ul>
      ${history}
      ${logHtml(v.log)}
    </div>`);

  if (newResult) {
    const shield = el.querySelector(`[data-quest="${completed - 1}"] .av-shield`);
    animateOnce(shield, [
      { transform: 'translateY(3px) scale(.86)', opacity: .6 },
      { transform: 'translateY(-4px) scale(1.08)', opacity: 1, offset: .58 },
      { transform: 'translateY(0) scale(1)', opacity: 1 },
    ], 320);
  }

  el.onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'toggleRole') {
      hideRole = !hideRole;
      render(el, ctx);
      const toggle = el.querySelector('[data-act="toggleRole"]');
      toggle?.focus();
      if (!hideRole) {
        animateOnce(el.querySelector('.av-portrait'), [
          { transform: 'translateY(3px)', opacity: .7 },
          { transform: 'translateY(0)', opacity: 1 },
        ], 180);
      }
      return;
    }
    if (act === 'pick') {
      const id = b.dataset.id;
      if (v.phase === 'propose') { if (picked.has(id)) picked.delete(id); else if (picked.size < size) picked.add(id); } else picked = new Set([id]);
      render(el, ctx);
      return;
    }
    if (act === 'propose') send({ type: 'propose', team: [...picked] });
    if (act === 'vote') send({ type: 'vote', approve: b.dataset.v === '1' });
    if (act === 'quest') send({ type: 'quest', card: b.dataset.card });
    if (act === 'lady') send({ type: 'lady', target: [...picked][0] });
    if (act === 'assassinate') send({ type: 'assassinate', target: [...picked][0] });
  };
}

function phaseTitle(v, name) {
  switch (v.phase) {
    case 'propose': return `Quest ${v.quest + 1}: ${name(v.leader)} is choosing a team`;
    case 'vote': return `Quest ${v.quest + 1}: everyone votes on the team`;
    case 'quest': return `Quest ${v.quest + 1}: the team is on the quest`;
    case 'lady': return 'Lady of the Lake';
    case 'assassinate': return 'Assassination';
    default: return 'Game over';
  }
}
