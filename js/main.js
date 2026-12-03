const tabs = document.querySelectorAll('.tab');
const links = document.querySelectorAll('nav a');

function show(name) {
  if (!document.getElementById(name)) name = 'about';
  tabs.forEach(t => t.classList.toggle('active', t.id === name));
  links.forEach(l => l.classList.toggle('active', l.dataset.tab === name));
}

window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1) || 'about');

// Games: each game's code is loaded only when its card is opened.
const grid = document.querySelector('.game-grid');
const gameIntro = document.querySelector('.game-intro');
const gameRoot = document.getElementById('game-root');
let closeGame = null;
let openingGame = 0;

function showPicker(focusGame) {
  openingGame++;
  closeGame?.close();
  closeGame = null;
  grid.hidden = false;
  gameIntro.hidden = false;
  if (focusGame) grid.querySelector(`[data-game="${focusGame}"]`)?.focus({ preventScroll: true });
}

function openGame(game, joinCode) {
  const request = ++openingGame;
  import('../games/lib/shell.js').then((m) => {
    if (request !== openingGame || !document.getElementById('games').classList.contains('active')) return;
    grid.hidden = true;
    gameIntro.hidden = true;
    closeGame = m.openGame(game, gameRoot, { joinCode, onExit: () => showPicker(game) });
    gameRoot.querySelector('h3')?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }).catch(() => { if (request === openingGame) showPicker(game); });
}

window.addEventListener('hashchange', () => {
  if (!document.getElementById('games').classList.contains('active')) {
    openingGame++;
    if (closeGame?.pause()) showPicker();
  }
});

grid?.addEventListener('click', (e) => {
  const card = e.target.closest('[data-game]');
  if (card) openGame(card.dataset.game);
});

// Cheap check so pages without a saved seat load no game code at all.
function hasSavedSeat() {
  try { return Object.keys(localStorage).some((k) => k.startsWith('wx-games:session:')); } catch { return false; }
}

// Invite links look like ?game=avalon&room=ABCDE#games
const params = new URLSearchParams(location.search);
const inviteGame = params.get('game');
if (grid && [...grid.querySelectorAll('[data-game]')].some((card) => card.dataset.game === inviteGame)) {
  show('games');
  openGame(inviteGame, (params.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5));
} else if (grid && location.hash === '#games' && hasSavedSeat()) {
  // After a reload, drop straight back into a room we still hold a seat in.
  import('../games/config.js').then(({ serverUrl, sessionKey }) => {
    const url = serverUrl();
    if (!url) return;
    const saved = [...grid.querySelectorAll('[data-game]')].map((c) => c.dataset.game)
      .find((g) => { try { return !!localStorage.getItem(sessionKey(g, url)); } catch { return false; } });
    if (saved) openGame(saved);
  }).catch(() => {});
}
