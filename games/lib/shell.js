// Game shell: name/host/join screen, room lobby, and the in-game frame.
// Loaded only when a game card is opened (see js/main.js).

import { serverUrl, sessionKey, STORE } from '../config.js';
import { GameConnection } from './client.js';
import { esc, patch } from './ui.js';

export const GAMES = {
  avalon: { name: 'Avalon', players: '5-10 players', blurb: 'Hidden loyalties. Send knights on quests; evil wins by sabotage or by finding Merlin.' },
  codenames: { name: 'Codenames', players: '4+ players', blurb: 'Two spymasters, one-word clues, 25 secret agents. Avoid the assassin.' },
  chess: { name: 'Chess', players: '2 players', blurb: 'FIDE rules, optional clock, draw offers and claims.' },
  unicorns: { name: 'Unstable Unicorns', players: '2-8 players', blurb: 'Build a Unicorn army, Neigh your friends, betray everyone.' },
};

const NAME_KEY = `${STORE}:name`;
const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { if (!k) return; try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

let current = null;

function ensureCss() {
  if (document.getElementById('games-css')) return;
  const link = document.createElement('link');
  link.id = 'games-css';
  link.rel = 'stylesheet';
  link.href = new URL('../games.css', import.meta.url).href;
  document.head.appendChild(link);
}

const artworkCss = { avalon: '../avalon/art.css', unicorns: '../unicorns/artwork.css' };
function ensureArtworkCss(game) {
  const href = artworkCss[game];
  if (!href || document.getElementById(`game-art-${game}`)) return;
  const link = document.createElement('link');
  link.id = `game-art-${game}`;
  link.rel = 'stylesheet';
  link.href = new URL(href, import.meta.url).href;
  document.head.appendChild(link);
}

/** Open a game screen inside `root`. `onExit` restores the game picker. */
export function openGame(game, root, { onExit, joinCode } = {}) {
  if (!GAMES[game]) return;
  ensureCss();
  current?.destroy();
  current = new Shell(game, root, onExit, joinCode);
}

class Shell {
  constructor(game, root, onExit, joinCode) {
    this.game = game;
    this.meta = GAMES[game];
    this.root = root;
    this.onExit = onExit;
    this.url = serverUrl();
    this.conn = null;
    this.status = 'idle';
    this.room = null;
    this.you = null;
    this.view = null;
    this.notice = '';
    this.error = '';
    this.sessionKey = this.url ? sessionKey(game, this.url) : null;
    this.session = this.sessionKey ? load(this.sessionKey) : null;
    this.prefillCode = joinCode ?? '';
    this.ui = null;
    this.uiModule = null;
    this.pending = null;
    root.hidden = false;
    root.innerHTML = '<div class="g-shell"><div class="g-head"></div><div class="g-body"></div></div>';
    this.head = root.querySelector('.g-head');
    this.body = root.querySelector('.g-body');
    this.gameEl = null;
    root.onclick = (e) => this.onClick(e);
    root.onsubmit = (e) => { e.preventDefault(); this.onSubmit(e.target); };
    root.onchange = (e) => this.onChange(e);
    this.render();
    if (this.session && this.url) this.connectThen({ t: 'resume', code: this.session.code, token: this.session.token });
  }

  destroy() {
    if (this.room) this.conn?.send({ t: 'leave' });
    this.conn?.close();
    this.conn = null;
    this.uiModule?.unmount?.();
    this.root.onclick = this.root.onsubmit = this.root.onchange = null;
    this.root.innerHTML = '';
    this.root.hidden = true;
    if (current === this) current = null;
  }

  // ------------------------------------------------------------ networking

  connectThen(msg) {
    this.pending = msg;
    if (this.conn?.send(msg)) { this.pending = null; return; }
    if (this.conn) { this.conn.reconnectNow(); return; }
    this.conn = new GameConnection(this.url, {
      onOpen: () => {
        // After a reconnect, resume the seat we hold; otherwise send what the user asked for.
        const resume = this.session && this.room ? { t: 'resume', code: this.session.code, token: this.session.token } : null;
        const next = resume ?? this.pending;
        this.pending = null;
        if (next) this.conn.send(next);
      },
      onMessage: (m) => this.onMessage(m),
      onStatus: (s) => { this.status = s; this.renderHead(); },
    });
    this.conn.connect();
  }

  send(msg) {
    if (!this.conn?.send(msg)) this.flash('Not connected to the game server.');
  }

  onMessage(m) {
    switch (m.t) {
      case 'welcome':
        this.session = { code: m.code, token: m.token, name: m.name };
        save(this.sessionKey, this.session);
        save(NAME_KEY, m.name);
        this.error = '';
        break;
      case 'room':
        this.room = m.room;
        this.you = m.you;
        this.view = m.view;
        this.serverOffset = m.serverNow - Date.now();
        this.error = '';
        this.notice = m.notice ?? '';
        this.render();
        return;
      case 'error':
        if (['bad_code', 'bad_token'].includes(m.code) && this.session && !this.room) {
          // Our saved seat is gone (room expired); forget it quietly.
          this.session = null;
          save(this.sessionKey, null);
        }
        this.flash(m.error);
        return;
      case 'kicked':
        this.leaveRoom('The host removed you from the room.');
        return;
      case 'closed':
        this.leaveRoom(m.reason);
        return;
      default:
    }
  }

  leaveRoom(reason = '') {
    this.session = null;
    save(this.sessionKey, null);
    this.room = null;
    this.view = null;
    this.uiModule?.unmount?.();
    this.uiModule = null;
    this.gameEl = null;
    this.conn?.close();
    this.conn = null;
    this.status = 'idle';
    this.error = reason;
    this.render();
  }

  flash(text, isError = true) {
    if (isError) this.error = text; else this.notice = text;
    const el = this.root.querySelector('.g-toast');
    if (el) {
      el.textContent = text;
      el.className = `g-toast ${isError ? 'err' : 'ok'}`;
    }
  }

  // ------------------------------------------------------------ events

  onClick(e) {
    const b = e.target.closest('[data-shell]');
    if (!b || b.disabled) return;
    const act = b.dataset.shell;
    if (act === 'exit') { this.destroy(); this.onExit?.(); }
    else if (act === 'leave') { this.send({ t: 'leave' }); this.leaveRoom(''); }
    else if (act === 'start') this.send({ t: 'start' });
    else if (act === 'restart') this.send({ t: 'restart' });
    else if (act === 'lobby') this.send({ t: 'lobby' });
    else if (act === 'endgame') { if (confirm('End this game for everyone and go back to the lobby?')) this.send({ t: 'lobby' }); }
    else if (act === 'kick') this.send({ t: 'kick', seat: b.dataset.seat });
    else if (act === 'rejoin') this.connectThen({ t: 'resume', code: this.session.code, token: this.session.token });
    else if (act === 'forget') { this.session = null; save(this.sessionKey, null); this.render(); }
    else if (act === 'retry') this.conn?.reconnectNow();
    else if (act === 'copy') {
      const link = `${location.origin}${location.pathname}?game=${this.game}&room=${this.room.code}#games`;
      navigator.clipboard?.writeText(link).then(() => this.flash('Invite link copied.', false), () => this.flash(link, false));
    } else if (act === 'host' || act === 'join') this.onSubmit(b.form, act);
  }

  onSubmit(form, which) {
    if (!form?.classList.contains('g-entry')) return;
    const name = form.querySelector('[name=name]').value.trim();
    const code = form.querySelector('[name=code]').value.trim().toUpperCase();
    if (!this.url) return this.flash('The game server is not configured yet (see games/config.js).');
    if (!name) return this.flash('Enter your name first.');
    const action = which ?? (code ? 'join' : 'host');
    if (action === 'join' && !/^[A-Z]{5}$/.test(code)) return this.flash('Room codes are 5 letters.');
    save(NAME_KEY, name);
    this.error = '';
    this.connectThen(action === 'host' ? { t: 'create', game: this.game, name } : { t: 'join', code, name });
  }

  onChange(e) {
    const opt = e.target.closest('[data-option]');
    if (!opt) return;
    const key = opt.dataset.option;
    const value = opt.type === 'checkbox' ? opt.checked : opt.value;
    this.send({ t: 'options', options: { [key]: value } });
  }

  // ------------------------------------------------------------ rendering

  render() {
    this.renderHead();
    if (!this.room) return this.renderEntry();
    if (this.room.phase === 'lobby') return this.renderLobby();
    return this.renderGame();
  }

  renderHead() {
    const statusText = { online: 'connected', connecting: 'connecting…', reconnecting: 'reconnecting…', offline: 'offline', idle: '' }[this.status];
    this.head.innerHTML = `
      <button class="g-btn ghost" data-shell="exit" type="button">← All games</button>
      <h3><img class="game-icon" src="${new URL(`../../img/games/${this.game}.svg`, import.meta.url).href}" width="28" height="28" alt=""> ${esc(this.meta.name)}</h3>
      ${this.room ? `<span class="g-code" title="Room code">Room <b>${esc(this.room.code)}</b></span>` : ''}
      ${statusText ? `<span class="g-status ${this.status}">${statusText}</span>` : ''}
      ${this.status === 'offline' ? '<button class="g-btn small" data-shell="retry" type="button">Retry</button>' : ''}`;
  }

  toast() {
    const t = this.error || this.notice;
    return `<div class="g-toast ${this.error ? 'err' : 'ok'}" role="status" aria-live="polite">${esc(t)}</div>`;
  }

  renderEntry() {
    this.gameEl = null;
    const name = load(NAME_KEY) ?? '';
    const s = this.session;
    patch(this.body, `
      <p class="muted">${esc(this.meta.blurb)} <b>${esc(this.meta.players)}.</b></p>
      ${this.url ? '' : '<p class="g-warn">The game server address is not set yet, so rooms cannot be created from this page.</p>'}
      ${s ? `<div class="g-rejoin">You were in room <b>${esc(s.code)}</b> as <b>${esc(s.name)}</b>.
        <button class="g-btn" data-shell="rejoin" type="button">Rejoin</button>
        <button class="g-btn ghost" data-shell="forget" type="button">Forget</button></div>` : ''}
      <form class="g-entry" autocomplete="off">
        <label>Your name <input name="name" data-keep="name" maxlength="20" required value="${esc(name)}" placeholder="e.g. Willie"></label>
        <div class="g-entry-row">
          <button class="g-btn primary" data-shell="host" type="button">Host a new room</button>
        </div>
        <div class="g-or">or join a friend</div>
        <div class="g-entry-row">
          <input name="code" data-keep="code" class="g-codein" maxlength="5" placeholder="CODE" value="${esc(this.prefillCode)}" aria-label="Room code"
            autocapitalize="characters" spellcheck="false">
          <button class="g-btn" data-shell="join" type="button">Join</button>
        </div>
      </form>
      ${this.toast()}`);
  }

  renderLobby() {
    this.uiModule?.unmount?.();
    this.uiModule = null;
    this.gameEl = null;
    const r = this.room;
    const isHost = r.host === this.you;
    const n = r.seats.length;
    const enough = n >= r.minPlayers && n <= r.maxPlayers;
    const allOn = r.seats.every((s) => s.connected);
    const opts = (r.optionSpecs ?? []).map((o) => {
      const v = r.options[o.key];
      if (o.type === 'bool') return `<label class="g-opt"><input type="checkbox" data-option="${esc(o.key)}" ${v ? 'checked' : ''} ${isHost ? '' : 'disabled'}> ${esc(o.label)}</label>`;
      return `<label class="g-opt">${esc(o.label)} <select data-option="${esc(o.key)}" ${isHost ? '' : 'disabled'}>${o.choices.map((c) => `<option value="${esc(c.value)}" ${c.value === v ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>`;
    }).join('');
    patch(this.body, `
      <div class="g-lobby">
        <div class="g-bigcode"><span>Room code</span><b>${esc(r.code)}</b>
          <button class="g-btn small" data-shell="copy" type="button">Copy invite link</button></div>
        <p class="muted">Friends open this page, pick ${esc(this.meta.name)}, and type the code.</p>
        <h4>Players (${n}/${r.maxPlayers})</h4>
        <ul class="g-seats">${r.seats.map((s) => `<li class="${s.connected ? '' : 'away'}">
          <span class="dot ${s.connected ? 'on' : ''}"></span>${esc(s.name)}${s.id === r.host ? ' <span class="g-badge">host</span>' : ''}${s.id === this.you ? ' <span class="g-badge you">you</span>' : ''}
          ${isHost && s.id !== this.you ? `<button class="g-x" data-shell="kick" data-seat="${esc(s.id)}" type="button" aria-label="Remove ${esc(s.name)}">✕</button>` : ''}</li>`).join('')}</ul>
        ${opts ? `<h4>Options</h4><div class="g-opts">${opts}</div>` : ''}
        <div class="g-actions">
          ${isHost
            ? `<button class="g-btn primary" data-shell="start" type="button" ${enough && allOn ? '' : 'disabled'}>Start game</button>
               <span class="muted">${!enough ? `Needs ${esc(this.meta.players)} (have ${n}).` : !allOn ? 'Waiting for everyone to reconnect.' : ''}</span>`
            : '<span class="muted">Waiting for the host to start…</span>'}
          <button class="g-btn ghost" data-shell="leave" type="button">Leave room</button>
        </div>
      </div>
      ${this.toast()}`);
  }

  async renderGame() {
    const r = this.room;
    const isHost = r.host === this.you;
    if (!this.gameEl) {
      this.body.innerHTML = `<div class="g-game"></div><div class="g-foot"></div>${this.toast()}`;
      this.gameEl = this.body.querySelector('.g-game');
    }
    const foot = this.body.querySelector('.g-foot');
    const away = r.seats.filter((s) => !s.connected).map((s) => s.name);
    foot.innerHTML = `${away.length && !r.over ? `<span class="muted">Waiting for ${esc(away.join(', '))} to reconnect.</span>` : ''}
      ${r.over ? (isHost
      ? '<button class="g-btn primary" data-shell="restart" type="button">Play again</button> <button class="g-btn" data-shell="lobby" type="button">Back to lobby</button>'
      : '<span class="muted">Game over. Waiting for the host to start another…</span>') : isHost ? '<button class="g-btn" data-shell="endgame" type="button">End game</button>' : ''}
      <button class="g-btn ghost" data-shell="leave" type="button">Leave room</button>`;
    if (!this.uiModule) {
      ensureArtworkCss(this.game);
      const el = this.gameEl;
      const mod = await import(`../${this.game}/ui.js`);
      if (this.gameEl !== el) return; // left while loading
      this.uiModule = mod;
    }
    const t = this.body.querySelector('.g-toast');
    if (t) { t.textContent = this.error || this.notice; t.className = `g-toast ${this.error ? 'err' : 'ok'}`; }
    this.uiModule.render(this.gameEl, {
      view: this.view,
      room: r,
      you: this.you,
      isHost,
      serverOffset: this.serverOffset ?? 0,
      send: (action) => this.send({ t: 'action', action }),
    });
  }
}
