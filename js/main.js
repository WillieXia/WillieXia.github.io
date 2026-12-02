const tabs = document.querySelectorAll('.tab');
const links = document.querySelectorAll('nav a');

function show(name) {
  if (!document.getElementById(name)) name = 'about';
  tabs.forEach(t => t.classList.toggle('active', t.id === name));
  links.forEach(l => l.classList.toggle('active', l.dataset.tab === name));
}

window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1) || 'about');
