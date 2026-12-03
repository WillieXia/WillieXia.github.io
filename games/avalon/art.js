// Small heraldic marks, paired with visible text in the Avalon UI.
const MARKS = {
  crown: '<path d="m3 7 4 4 3-6 3 6 4-4-2 9H5z"/>',
  lake: '<path d="M2 8q2-3 4 0t4 0 4 0 4 0M2 13q2-3 4 0t4 0 4 0 4 0"/>',
  banner: '<path d="M5 17V4h11l-2.5 4 2.5 4H5"/>',
  ballot: '<path d="M3 11h14v6H3zm4 0V6l4-3 4 5-4 3m-4 3h6"/>',
  cards: '<path d="m6 5 2-2 9 3-2 8m-12-8h9v11H3zm3 4h3m-3 3h3"/>',
  good: '<circle cx="10" cy="10" r="3"/><path d="M10 2v2m0 12v2M2 10h2m12 0h2M4.5 4.5 6 6m8 8 1.5 1.5m0-11L14 6m-8 8-1.5 1.5"/>',
  evil: '<path d="M14 3a7.5 7.5 0 1 0 3 11A7 7 0 0 1 14 3z"/>',
  ok: '<path d="m5 10 3.5 3.5 6.5-7"/>',
  bad: '<path d="m6 6 8 8m0-8-8 8"/>',
  now: '<path d="M10 4v12M4 10h12m-6-6 2.5 6-2.5 6-2.5-6z"/>',
  pending: '<circle cx="10" cy="10" r="2.5"/>',
};

export function mark(kind) {
  return `<svg class="av-mark" viewBox="0 0 20 20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${MARKS[kind]}</svg>`;
}

export function questShield(state, size) {
  return `<svg class="av-shield" viewBox="0 0 54 59" aria-hidden="true" focusable="false">
    <path class="av-shield-rim" d="M3 5Q15 5 27 2q12 3 24 3v20q0 18-24 31Q3 43 3 25z"/>
    <path class="av-shield-line" d="M8 10q11 0 19-3 8 3 19 3v15q0 14-19 25Q8 39 8 25z"/>
    <g transform="translate(17 9)" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${MARKS[state]}</g>
    <text x="27" y="41" text-anchor="middle">${size}</text>
  </svg>`;
}
