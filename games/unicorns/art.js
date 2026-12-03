// Portraits and props drawn for this game, not scans of the printed deck.
import { BABY, NEIGH, NARWHAL } from './art-study.js';

const INK = '#302646';
const LINE = `stroke="${INK}" stroke-width="3.7" stroke-linecap="round" stroke-linejoin="round"`;
const GOLD = '#fff0ac';
const PINK = '#f6a3ba';
const MINT = '#9ae5cd';
const LILAC = '#b8a2ef';
const path = (d, fill = 'none') => `<path d="${d}" fill="${fill}"/>`;
const circle = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;
const outline = (shapes) => `<g ${LINE}>${shapes}</g>`;
const at = (transform, shapes) => `<g transform="${transform}">${shapes}</g>`;
const svg = (contents) => `<svg viewBox="0 0 320 200" aria-hidden="true">${contents}</svg>`;
const star = (x, y, s = 10) => path(`M${x} ${y - s}q2 ${s - 2} ${s} ${s}q-${s - 2} 2 -${s} ${s}q-2 -${s - 2} -${s} -${s}q${s - 2} -2 ${s} -${s}z`, '#fff6bf');
const cloud = path('M0 60q12-22 34-15 17-20 35-2 27-6 35 17zM234 43q7-18 24-14 15-15 31 1 23-1 31 13z', '#ffffffad');
const oval = (cx, cy, rx, ry, fill) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const ground = (sky, hills, shadow) => `<rect width="320" height="200" fill="${sky}"/>${cloud}${path('M0 134q58-49 128-18 72 24 192-2v86H0z', hills)}${oval(160, 171, 88, 9, shadow)}${star(49, 85, 8)}${star(272, 60, 9)}${star(102, 34, 7)}`;
const withOverlay = (plate, drawing) => plate.replace('</svg>', `${drawing}</svg>`);

const MANES = {
  red: '#ec799a', pink: '#f1a4d1', orange: '#f6ae76', yellow: '#ffd269', green: '#7acaac',
  blue: '#81bce9', indigo: '#9895eb', purple: '#a697f4', black: '#6d6087', white: '#fdf7ea',
  brown: '#cf977d', rainbow: '#f19cce', death: '#9d90ad',
};
const rainbow = `<g fill="none" stroke-width="10" stroke-linecap="round"><path stroke="#f382a2" d="M-52 16a52 52 0 0 1 104 0"/><path stroke="#ffe092" d="M-40 16a40 40 0 0 1 80 0"/><path stroke="#76d7b9" d="M-28 16a28 28 0 0 1 56 0"/><path stroke="#a391e8" d="M-16 16a16 16 0 0 1 32 0"/></g>`;
const bow = outline(path('M0 0q-31-24-30 0t30 0q31-24 30 0t-30 0m0 0-10 19m10-19 11 19', PINK) + circle(0, 0, 6, GOLD));
const skull = path('M-14-3a14 12 0 0 1 28 0q0 8-7 9v5H-7V6q-7-1-7-9z', '#fff6dc') + circle(-5, -2, 3, INK) + circle(5, -2, 3, INK);
const crown = outline(path('m-30-9 10-19L-7-15l8-26 13 22 17-10-4 28-50 6z', GOLD) + circle(1, -42, 4, PINK) + circle(0, -10, 4, '#cd8be2'));
const hat = outline(path('M-25 0-19-36q20-6 42 0l3 36z', '#51476e') + path('M-22-9h48v10h-49z', '#bf8fe5') + oval(0, 2, 39, 8, '#51476e'));
const wing = path('M142 139q-57 13-82-25-10-19-7-32 14 16 32 21-9-15-5-26 20 22 41 24-2-18 5-25 26 26 16 63z', '#f0e6ff') + path('M79 113q21 15 46 12');
const flame = path('M0-47q11 22 5 29 13-3 19-15Q39 0 20 16 4 34-18 20q-22-15-5-43 1 14 9 17Q-20-23 0-47z', '#f68f80') + path('M1-12Q20 3 10 16-2 26-10 15-16 6 1-12z', GOLD);
const bolt = path('m7-38-33 44 23-2-9 33L29-10 5-8z', GOLD);
const heart = path('M0 27C-11 16-35 4-35-14q0-14 14-16 13-2 21 11 8-13 21-11 14 2 14 16C35 4 11 16 0 27z', PINK);
const gem = path('m-24-9 12-16h24L24-9 0 28z', '#8fe4dc') + path('M-24-9h48M-12-25l4 16 8 37 8-37 4-16');
const spark = path('M0-33 6-8 28 0 6 8 0 33-6 8-28 0-6-8z', GOLD);
const card = (fill) => path('M-21-30h42q5 0 5 6v48q0 6-5 6h-42q-5 0-5-6v-48q0-6 5-6z', fill);
const pip = path('M0-13 4-4 13 0 4 4 0 13-4 4-13 0-4-4z', GOLD);
const fan = at('translate(-24 3) rotate(-23)', card(LILAC)) + at('translate(23 1) rotate(20)', card(MINT)) + at('rotate(-4)', card('#fff0f5') + pip);
const shield = path('M-29-22q29 12 58 0v25q-6 20-29 33-23-13-29-33z', '#8598c8') + pip;
const dagger = path('M-5 17 0-44q15 16 15 28L6 17z', '#dce9f6') + path('M-14 17h29v8H4v16H-6V25h-8z', '#bc91cf');

function baby(key) {
  if (key === 'baby_narwhal') return withOverlay(NARWHAL, at('translate(158 70) scale(.54) rotate(-10)', bow));
  const color = key.slice(5);
  if (color === 'purple') return BABY;
  let drawing = BABY.replace('#af98ef', MANES[color]).replace('#a697f4', MANES[color]);
  if (color === 'rainbow') drawing = withOverlay(drawing, at('translate(62 72) scale(.65)', rainbow));
  if (color === 'death') drawing = withOverlay(drawing, at('translate(161 137) scale(.69)', outline(skull)));
  return drawing;
}

const SEA_PROPS = {
  alluring_narwhal: at('translate(217 75) rotate(15) scale(.58)', outline(heart)),
  classy_narwhal: at('translate(137 60) rotate(-12) scale(.83)', hat),
  shabby_the_narwhal: at('translate(142 68) rotate(-10)', outline(path('m-35 2 12-26 21 3 7-5 18 7 7 23z', '#aea38d') + path('m-5-17 4 10 6-4 4 10m-24-13-3 7'))),
  the_great_narwhal: at('translate(168 70) scale(.75)', crown) + at('translate(259 117) rotate(18)', outline(path('M0 42V-34m-15-1v6q0 15 15 15t15-15v-6m-20 3 5-9 5 9', '#ae8fda'))),
  narwhal_torpedo: at('translate(179 89) rotate(82) scale(.8)', outline(flame)) + outline(path('M163 66q22-25 56-10l18 10-13 15-28-3 16 17-28-2-10-12z', '#e69bc4') + circle(211, 65, 6, '#fff2be')),
  shark_with_a_horn: outline(path('M143 64q9-27 38-37l-5 23 16 20z', '#8199c0') + path('M81 120q21 12 50-2-14 18-26 18-11 1-24-16z', '#fff3f1') + path('m98 126 5 5 6-5 6 3 5-7')),
};

// The grown-up pony, with swappable silhouettes and props for magical variants.
const PORTRAITS = {
  americorn: { mane: MINT, prop: at('translate(188 67) scale(.85)', crown) + at('translate(252 104) rotate(13) scale(.61)', outline(flame)) },
  annoying_flying_unicorn: { wing: true, prop: at('translate(246 78) rotate(-22)', outline(path('m-20-8 33-13v39L-20 5z', GOLD) + path('m-16 8 5 11 8-3-3-13', PINK) + path('m20-15 13-7m-11 19 15-1m-14 10 11 5'))) },
  black_knight_unicorn: { mane: '#73689a', prop: at('translate(112 133) rotate(-12)', outline(shield)) },
  chainsaw_unicorn: { mane: '#eea772', prop: at('translate(122 136) rotate(10)', outline(path('M-7-10H52q14 10 0 21H-7z', '#c4d9ee') + path('m-8-10-9-11h-28v15m-2 0h42v24h-42z', PINK) + path('M2 1h45'))) },
  dark_angel_unicorn: { wing: true, mane: '#8574be', prop: at('translate(155 34) rotate(-14)', outline(oval(0, 0, 23, 7, GOLD) + oval(0, 0, 13, 3, '#ddd2fa'))) },
  extremely_destructive_unicorn: { mane: '#ed8f8d', prop: at('translate(73 105) scale(1.1)', outline(bolt)) },
  ginormous_unicorn: { pose: 'translate(-49 -21) scale(1.28)', mane: '#82b7da', prop: at('translate(77 62) scale(.55)', crown) },
  greedy_flying_unicorn: { wing: true, mane: GOLD, prop: at('translate(234 143) rotate(13) scale(.7)', outline(fan)) },
  llamacorn: { mane: '#ce9b79', head: 'M148 144q20-28 16-75-18-26-3-38 10-4 16 26l16-2q0-34 12-33 14 3 5 35 4 8 3 22 38 6 37 22-1 16-36 19l-9 28z' },
  magical_flying_unicorn: { wing: true, prop: at('translate(250 70) rotate(14) scale(.62)', outline(spark)) },
  magical_kittencorn: { mane: PINK, head: 'M142 144q11-16 8-39-7-16 1-31l-3-31 27 16q13-5 23 0l24-14-1 34q20 12 17 30-3 21-38 22l-8 17z', prop: outline(path('m223 106 22-3m-22 10 20 7')) },
  majestic_flying_unicorn: { wing: true, mane: '#8fc9ed', prop: at('translate(187 65) rotate(9) scale(.91)', crown) },
  mermaid_unicorn: { mane: '#72d1c3', prop: outline(path('M129 133q-38-43-71-6 14 8 7 32 27-4 38-16l32 10z', '#80cdd2') + path('M72 141q23-5 29-7')) },
  mother_goose_unicorn: { mane: '#ebcc91', prop: at('translate(187 70) scale(.89)', outline(path('M-29 8-15-22q32-9 52 20L25 12q-28-11-54-4z', '#f7d49d') + path('m-26 9-13 26 19-11 3 12 8-24', PINK))) },
  necromancer_unicorn: { mane: '#8dbbaf', prop: at('translate(73 107) rotate(-14)', outline(path('M0 52V-18', '#fff6dc') + at('translate(0 -20) scale(1.3)', skull))) },
  queen_bee_unicorn: { wing: true, mane: '#ffc46e', prop: at('translate(186 64) scale(.66)', crown) + at('translate(113 143) rotate(-12)', outline(oval(0, 0, 19, 12, GOLD) + path('M-8-10v20m10-21v22m10-19v15'))) },
  rainbow_unicorn: { mane: PINK, scenery: at('translate(112 119) scale(1.4)', rainbow) },
  rhinocorn: { mane: '#a9a2d0', head: 'M134 145q8-39 28-55-8-25 2-31 12-5 23 12 17-8 38 7 22 5 24 27 10 4 6 19-12 18-48 13l-5 11z', prop: outline(path('M226 93q15-20 25-27 6 12-2 31z', GOLD)) },
  seductive_unicorn: { mane: '#e87bb6', prop: at('translate(247 67) rotate(19) scale(.54)', outline(heart)) },
  stabby_the_unicorn: { mane: '#cf8fce', prop: at('translate(100 133) rotate(-32) scale(.78)', outline(dagger)) },
  swift_flying_unicorn: { wing: true, mane: '#9baceb', prop: outline(path('M26 141h43M34 151h56M55 162h30')) },
  unicorn_on_the_cob: { mane: GOLD, prop: at('translate(105 132) rotate(21)', outline(path('M-16 14q-10-45 8-51 20-6 24 29l-2 22z', GOLD) + path('M-15-15h29M-15-6h29M-5-32v31m10-35v32') + path('M0 24q-26 0-26-34Q-8-4 0 9q11-20 24-21-4 37-24 36z', MINT))) },
  unicorn_oracle: { mane: '#977fe1', prop: at('translate(92 123)', outline(circle(0, 0, 24, '#abc3f7') + path('m-14 19-9 11h46l-9-11z', GOLD) + at('scale(.47)', spark))) },
  unicorn_phoenix: { mane: '#ff967e', scenery: at('translate(94 104) scale(1.56)', outline(flame)), prop: at('translate(249 82) scale(.42)', outline(flame)) },
};

function pony(d) {
  const magical = d.type === 'magical';
  const { mane = MANES[d.key.slice(6)] ?? LILAC, pose = '', head, wing: flying, prop = '', scenery = '' } = PORTRAITS[d.key] ?? {};
  const scene = magical ? ground('#e2d7fa', '#bdafe8', '#a897d0') : ground('#d7eee7', '#a9dacf', '#84bdb0');
  const body = outline([
    path('M116 125q-29-33-49-17-15 11 4 21-12 10 1 20 15 5 48-9z', mane),
    path('M98 144q11-36 56-26l28-25 33 22-12 36q-13 17-31 17h-36q-39-1-38-24z', '#fff1f9'),
    path('m117 150 4 17 17 1 5-12m32 0 2 12 16-1 7-17', '#edd8f5'),
    flying ? wing : '',
    path('m178 75 19-39 11 43z', GOLD),
    path(head ?? 'M141 138q9-30 15-48-7-19 3-35l15 16q21-8 38 7l11 17q30 1 29 17-2 17-31 18l-18-2-10 19z', '#fff1f9'),
    path('M176 72q-27-17-37 1-22 7-17 29-15 11-6 29-8 13 4 22 19-10 27-24 0 13 9 17 17-22 13-44 1-17 17-16 10 6 16-8-13 3-26-6z', mane),
    path('M204 96v5m28 10h.2m-30 7q6 5 12 0'),
  ].join('')) + oval(205, 110, 7, 3, PINK);
  return svg(scene + scenery + (pose ? at(pose, body) : body) + prop);
}

// Each non-creature card gets a single oversized illustrated object or scene.
const house = path('M-47-4 0-42 47-4v46h-94z', '#eab18c') + path('m-53 0 53-47L53 0H38L0-33-38 0z', LILAC) + path('m-19 42 1-31q16-20 36 0v31z', '#796485');
const loop = path('M-37-7q8-24 34-24 26 0 39 19l8-8v29H15l9-10Q9-20-6-17q-13 1-18 15zM37 7q-8 24-34 24-26 0-39-19l-8 8V-9h29l-9 10Q-9 20 6 17q13-1 18-15z', MINT);
const swirl = path('M-56-25q49-27 112-6 24 14-16 26-24 8-58 6 81 3 53 23-11 7-33 9 23 5 5 13L-1 58q-10-5-6-12-55-17-20-28-53-4-37-22 6-6 44-11-28-2-39 3z', LILAC);
const bomb = circle(0, 3, 28, '#8674af') + path('M-6-22v-13H7v12m-8-12q5-15 18-14') + at('translate(24 -49) scale(.4)', spark) + path('M-17-1q0-8 8-11');
const potion = path('M-10-26h20v16q27 10 23 31-3 19-33 19t-33-19q-4-21 23-31z', '#bce9ed') + path('M-30 12q11-8 30 0t30 0q8 25-30 27-38-2-30-27z', '#a1ddab') + path('M-14-37h28v12h-28z', '#ddaa88') + at('translate(0 22) scale(.57)', skull);
const contrail = path('M-65 27h42m-56-14h47m-33 28h25');
const PROPS = {
  back_kick: at('rotate(21)', path('M-22-42h21l-5 35 33-14 13 20-44 24q-20 7-21-16z', '#f8dced') + path('m21-18 6-3 13 20-11 6z', LILAC)) + boltAt(-43, 12, .49),
  blatant_thievery: at('rotate(-12)', fan) + at('translate(32 19) rotate(20)', path('M-12 18q-25-12-22-25 2-8 11-2l7 6-6-25q1-9 9-4l12 18q14-8 19 2 7 16-13 35z', PINK)),
  change_of_luck: path('M0 4q-21 24-33 9-11-17 17-22-23-15-9-29 15-9 25 13 11-22 24-13 15 14-8 29 28 5 17 22Q22 28 0 4z', '#84d9a7') + path('M0 0q-1 26 14 40'),
  glitter_tornado: swirl + at('translate(51 -7) scale(.45)', spark) + at('translate(-43 28) scale(.29)', spark),
  good_deal: fan + at('translate(0 40) scale(.48)', gem),
  kiss_of_life: heart + at('translate(0 -2) scale(.53)', spark),
  mystical_vortex: path('M-56 2q9-40 55-40 44-1 58 33 11 27-22 39-38 13-63-8-18-16-3-30 4 30 42 20 18-5 13-17-14-21-43-10-22 8-37 13z', '#8f9ee6') + at('translate(37 -34) scale(.37)', spark),
  re_target: circle(0, 0, 40, '#fcbbc5') + circle(0, 0, 26, '#fff3d6') + circle(0, 0, 11, '#ec92aa') + path('M0 0 44-43m-3 14 13-14-11-2-2-11-14 13-1 15z', MINT),
  reset_button: path('M-48 6h96v26q-48 17-96 0z', '#9384ba') + oval(0, 6, 48, 17, '#c8b4e1') + path('M-29-14h58V5q-29 14-58 0z', '#ee849c') + oval(0, -14, 29, 12, '#ffb0bc') + path('M-20-15q5-6 13-5'),
  shake_up: contrail + at('rotate(22)', fan) + path('M42-47l8 9-6 7 8 6m-103 41-7 11 11 5-6 10'),
  targeted_destruction: bomb + contrail,
  two_for_one: at('translate(-26 0) rotate(-15) scale(.78)', card(LILAC) + pip) + at('translate(27 6) rotate(15) scale(.78)', card(PINK) + pip) + boltAt(0, 0, .74),
  unfair_bargain: loop,
  unicorn_poison: potion,
  unicorn_swap: at('rotate(-20)', loop) + at('translate(0 -2) scale(.42)', spark),
  caffeine_overload: path('M26 0q43-13 36 10-7 19-34 15', '#f4bf9b') + path('M-34-6h69L26 28q-27 19-51 0z', '#fff2dc') + oval(0, -6, 35, 9, '#8e594f') + path('M-14-19q-10-12 5-20 11-6 3-14M8-20q-7-10 7-17 9-4 4-13') + boltAt(1, 15, .26),
  claw_machine: path('M-47-45h94v89h-94z', '#e1b3ee') + path('M-39-37h78v56h-78z', '#b7e5eb') + path('M0-36v16m-21 24q0-23 21-24Q21-19 21 4m-42 0 10 6m32-6-10 6') + circle(25, 32, 5, GOLD) + path('M-35 32h21'),
  double_dutch: path('M-42 23q-25-49 13-54 26-4 38 38 12 33 37 18 24-17 6-43-19-24-40-10-13 9-28 45-14 33-34 7') + path('m-43 15 12 17-7 10-14-19zm93-5 17 7-5 12-19-7z', PINK),
  glitter_bomb: bomb + at('translate(-42 -21) scale(.38)', spark) + at('translate(42 23) scale(.36)', spark),
  rainbow_aura: at('translate(0 14)', rainbow) + at('translate(0 8) scale(.6)', shield),
  rainbow_lasso: at('translate(0 15)', rainbow) + path('M-55 14q21 14 59 9 37-5 51 1 20 11-12 21L10 47'),
  stable_artillery: circle(-16, 20, 20, '#bd9cd1') + path('m-36-8 72-26 8 25-59 28z', '#9293bb') + oval(39, -22, 10, 15, '#635a85') + circle(-16, 20, 8, GOLD) + boltAt(66, -38, .36),
  yay: path('m-38 34 17-65 48 49z', '#f4a6c4') + at('rotate(-46 4 -6)', oval(4, -6, 10, 32, '#8d72bd')) + path('m-28 4 17 21M20-24l13-19M30-15l20-5m-21 17 19 8') + at('translate(51 -34) scale(.36)', spark),
  barbed_wire: path('M-63-4q34 28 69 4t57-2M-63 5q34 28 69 4t57-2m-92-21 12 43m-21-8 25-28m33-14 8 40m-16-6 24-35'),
  blinding_light: at('rotate(-26)', path('M-56-12h33l12-10h16v44h-16L-23 12h-33z', '#a396cb') + path('m5-17 65-24v82L5 17z', GOLD) + path('M19 0h40')),
  broken_stable: house + path('m8-24-9 15 10 5-8 12m-46 9 13-5-2 13 14 4', 'none'),
  nanny_cam: path('M-48-26h78v53h-78z', '#c6b0e7') + path('m30-6 21-13v39L30 8z', MINT) + circle(-16, 0, 18, '#8c96bd') + circle(-16, 0, 9, '#e0f4f9') + circle(18, -15, 4, '#ed8197') + path('M-17 27v14m-19 0H4'),
  pandamonium: circle(-34, -28, 16, '#6c607e') + circle(34, -28, 16, '#6c607e') + oval(0, 3, 49, 37, '#fff3f5') + oval(-20, 2, 10, 13, '#6c607e') + oval(20, 2, 10, 13, '#6c607e') + circle(-19, 0, 3, '#fff3f5') + circle(19, 0, 3, '#fff3f5') + path('m-6 15 6 4 6-4z', INK) + path('M0 19q-5 9-12 6m12-6q5 9 12 6'),
  sadistic_ritual: at('translate(0 -24) scale(.53)', flame) + path('M-15-13h29V35h-29z', '#ad96d0') + path('M-15-10v18q5 7 9 0v-8q7 7 11 0l9-2v-11z', '#e1bee8') + oval(0, 39, 32, 7, '#9780b3'),
  slowdown: path('M-45 27q-9-18 9-21l50 8 7-27q2-14 13-10 9 1 11 10l3 26q21 4 16 14-3 8-22 8h-79q-8-2-8-8z', MINT) + circle(-15, -4, 28, '#e5a6bf') + path('M-14 13q-20-1-19-17 1-18 19-17 15 0 15 12-2 10-13 8m40-20-6-15m15 14 9-13m-11 24v5'),
  tiny_stable: at('translate(0 16) scale(.58)', house) + path('M-52 16v-11h-9l13-13 13 13h-9v11zm104 0v-11h9L48-8 35 5h9v11z', PINK),
};
function boltAt(x, y, scale) { return at(`translate(${x} ${y}) scale(${scale})`, bolt); }

const PROP_PALETTES = {
  magic: ['#d9ebfe', '#b4cef2', '#9fb8e0'],
  upgrade: ['#fff1cf', '#f8d39d', '#e6bd81'],
  downgrade: ['#f4d7e7', '#ddadca', '#c992b5'],
};
function propScene(d) {
  const [sky, hills, shadow] = PROP_PALETTES[d.type];
  return svg(ground(sky, hills, shadow) + circle(160, 94, 68, '#ffffff87') + star(240, 130) + star(78, 119, 7) + at('translate(160 97) scale(1.23)', outline(PROPS[d.key] ?? spark)));
}

const cache = new Map();
export function cardArt(d) {
  if (!cache.has(d.key)) {
    let drawing;
    if (d.type === 'baby') drawing = baby(d.key);
    else if (d.key === 'narwhal') drawing = NARWHAL;
    else if (SEA_PROPS[d.key]) drawing = withOverlay(NARWHAL, SEA_PROPS[d.key]);
    else if (d.key === 'neigh') drawing = NEIGH;
    else if (d.key === 'super_neigh') drawing = withOverlay(NEIGH.replace('#ffdbdb', '#ded2fc').replace('#ff9cba', '#ac8de7'), at('translate(249 144) scale(.62)', outline(shield + boltAt(0, 4, .49))));
    else if (d.type === 'basic' || d.type === 'magical') drawing = pony(d);
    else drawing = propScene(d);
    cache.set(d.key, drawing);
  }
  return cache.get(d.key);
}

const icon = (content) => `<svg class="uu-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${content}</svg>`;
export const HORN_ICON = icon('<path d="m7 20 5-16 5 16zM10 11l5 4m-6 0 5 4M4 9v4m-2-2h4m13-6v4m-2-2h4"/>');
export const HAND_ICON = icon('<rect x="7" y="4" width="12" height="16" rx="2"/><path d="M4 17 2 7a2 2 0 0 1 2-2m9 3 1.5 4L13 16l-1.5-4z"/>');
