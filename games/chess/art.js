// Original tabletop pieces, drawn to read at board and promotion-picker sizes.
const silhouettes = {
  k: 'M22 3h4v5h5v4h-5v4c8-5 16 1 13 8l-5 8H14l-5-8c-3-7 5-13 13-8v-4h-5V8h5z M13 35h22l3 7H10z',
  q: 'M9 13l9 9 6-13 6 13 9-9-5 19H14z M13 35h22l3 7H10z M10 6a3 3 0 1 0 0 .01Z M27 5a3 3 0 1 0 0 .01Z M44 6a3 3 0 1 0 0 .01Z',
  r: 'M9 8h8v6h3V8h8v6h3V8h8v11l-6 7v7H15v-7l-6-7z M15 36h18l5 6H10z',
  b: 'M24 5c6 5 12 12 12 19 0 3-2 6-4 8H16c-3-2-4-5-4-8 0-7 6-14 12-19Zm-5 19 9-10-2-2-9 10z M13 35h22l3 7H10z',
  n: 'M12 21l7-9V5l8 6c9 2 12 11 11 21H17l6-12-7 7-7-1z M23 16v2h3v-2z M15 35h22l3 7H10z',
  p: 'M24 8a8 8 0 0 1 4 15l4 8H16l4-8a8 8 0 0 1 4-15z M14 34h20l4 8H10z',
};
export const PIECE_NAME = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };

export function pieceArt(piece) {
  return `<svg class="ch-pc ${piece === piece.toUpperCase() ? 'w' : 'b'}" viewBox="0 0 48 46" aria-hidden="true" focusable="false"><path fill-rule="evenodd" d="${silhouettes[piece.toLowerCase()]}"/></svg>`;
}
