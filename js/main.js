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
const gameRoot = document.getElementById('game-root');

function openGame(game, joinCode) {
  import('../games/lib/shell.js').then((m) => {
    grid.hidden = true;
    m.openGame(game, gameRoot, { joinCode, onExit: () => { grid.hidden = false; } });
  }).catch(() => { grid.hidden = false; });
}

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
if (grid && params.get('game') && document.querySelector(`[data-game="${params.get('game')}"]`)) {
  show('games');
  openGame(params.get('game'), (params.get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5));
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
