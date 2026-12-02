// Tiny DOM helpers shared by the game screens.

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** Replace el's content, keeping the value and focus of inputs marked data-keep. */
export function patch(el, html) {
  const kept = {};
  el.querySelectorAll('[data-keep]').forEach((i) => { kept[i.dataset.keep] = i.value; });
  const focused = document.activeElement?.dataset?.keep;
  el.innerHTML = html;
  for (const [k, v] of Object.entries(kept)) {
    const i = el.querySelector(`[data-keep="${k}"]`);
    if (i && !i.hasAttribute('data-reset')) i.value = v;
  }
  if (focused) el.querySelector(`[data-keep="${focused}"]`)?.focus();
}

export const nameOf = (room, id) => room.seats.find((s) => s.id === id)?.name ?? '?';
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function logHtml(lines) {
  if (!lines?.length) return '';
  return `<details class="g-log"><summary>Game log</summary><ol>${lines.slice().reverse().map((l) => `<li>${esc(l)}</li>`).join('')}</ol></details>`;
}
