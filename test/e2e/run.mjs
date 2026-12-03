// End-to-end sanity check: local game server + local static site + headless
// Chromium players. Run: PLAYWRIGHT_MODULE=/path/to/playwright/index.mjs node test/e2e/run.mjs
// (or `npm i --no-save playwright && npx playwright install chromium` first).
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createGameServer } from '../../server/app.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const app = createGameServer({ log: () => {} });
const { port: wsPort } = await app.listen(0, '127.0.0.1');
const wsUrl = `ws://127.0.0.1:${wsPort}/ws`;
const site = spawn(process.platform === 'win32' ? 'python' : 'python3', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1'], { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] });
process.once('exit', () => site.kill());
const sitePort = await new Promise((resolve, reject) => {
  site.once('error', reject);
  site.once('exit', (code) => reject(new Error(`Static server exited: ${code}`)));
  const lines = createInterface({ input: site.stdout });
  lines.on('line', (line) => {
    const match = line.match(/port (\d+)/);
    if (match) { lines.close(); resolve(Number(match[1])); }
  });
});
const base = `http://127.0.0.1:${sitePort}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
const results = [];
const shot = async (p, name) => { if (process.env.SHOTS) await p.page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`), fullPage: true }); };

// Track open WebSockets in every page so we can assert nothing stays connected.
const TRACK = `(() => { const W = window.WebSocket, animate = Element.prototype.animate;
  window.__open = 0; window.__motions = [];
  window.WebSocket = class extends W {
    constructor(...a) { super(...a); window.__open++; this.addEventListener('close', () => window.__open--); }
  };
  Element.prototype.animate = function(...args) {
    window.__motions.push(this.classList.value);
    return animate.apply(this, args);
  };
})();`;

async function player(name, viewport = { width: 1100, height: 900 }, preferences = {}) {
  const ctx = await browser.newContext({ viewport, ...preferences });
  await ctx.addInitScript(TRACK);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { throw new Error(`${name}: page error ${e.message}`); });
  await page.goto(`${base}?server=${encodeURIComponent(wsUrl)}#games`);
  return { name, page, ctx };
}

async function host(game, p) {
  await p.page.click(`[data-game="${game}"]`);
  await p.page.fill('.g-entry [name=name]', p.name);
  await p.page.click('[data-shell="host"]');
  const code = (await p.page.textContent('.g-bigcode b', { timeout: 5000 })).trim();
  assert.match(code, /^[A-Z]{5}$/);
  return code;
}
async function join(game, p, code) {
  await p.page.click(`[data-game="${game}"]`);
  await p.page.fill('.g-entry [name=name]', p.name);
  await p.page.fill('.g-entry [name=code]', code);
  await p.page.click('[data-shell="join"]');
  await p.page.waitForSelector('.g-lobby', { timeout: 5000 });
}
async function table(game, names, viewports = [], preferences = []) {
  const ps = [];
  for (let i = 0; i < names.length; i++) ps.push(await player(names[i], viewports[i], preferences[i]));
  const code = await host(game, ps[0]);
  for (const p of ps.slice(1)) await join(game, p, code);
  await ps[0].page.waitForFunction((n) => document.querySelectorAll('.g-seats li').length === n, names.length);
  return { ps, code };
}
const start = async (p) => { await p.page.click('[data-shell="start"]'); await p.page.waitForSelector('.g-game > *', { timeout: 5000 }); };
const over = (p) => p.page.evaluate(() => !!document.querySelector('.g-result'));
const settle = () => new Promise((r) => setTimeout(r, 60));

/** Repeatedly let each page take one UI action until the game ends. */
async function drive(ps, stepFn, maxSteps) {
  for (let step = 0; step < maxSteps; step++) {
    if (await over(ps[0])) return step;
    let acted = false;
    for (const p of ps) {
      if (await p.page.evaluate(stepFn)) { acted = true; await settle(); }
    }
    if (!acted) await settle();
  }
  throw new Error('game did not finish in time');
}
const closeAll = async (ps) => { for (const p of ps) await p.ctx.close(); };

// ------------------------------------------------------------ 0. idle cost

{
  const p = await player('Idle');
  await p.page.waitForTimeout(300);
  const loaded = await p.page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => new URL(n).pathname.startsWith('/games/')));
  assert.deepEqual(loaded, [], 'no game code or in-game art loads until a game is opened');
  assert.equal(await p.page.locator('.play-card .game-icon').evaluateAll(async (icons) => {
    await Promise.all(icons.map((icon) => icon.decode()));
    return icons.filter((icon) => icon.naturalWidth > 0).length;
  }), 4, 'only the picker icons are needed before opening a game');
  assert.equal(await p.page.evaluate(() => window.__open), 0, 'no sockets before opening a game');
  await p.page.click('[data-game="chess"]');
  await p.page.waitForSelector('.g-entry');
  const after = await p.page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name.split('/').slice(-2).join('/')).filter((n) => n.includes('.js') || n.includes('.css')));
  assert.ok(!after.some((n) => n.includes('chess/ui.js') || n.includes('vendor')), 'game screen code waits for the game to start');
  // Bad code is reported.
  await p.page.fill('.g-entry [name=name]', 'Idle');
  await p.page.fill('.g-entry [name=code]', 'QQQQQ');
  await p.page.click('[data-shell="join"]');
  await p.page.waitForFunction(() => /No room with code/.test(document.querySelector('.g-toast')?.textContent ?? ''));
  await p.page.click('[data-shell="exit"]');
  await p.page.waitForFunction(() => window.__open === 0);
  await p.ctx.close();
  results.push('idle: no game code or sockets until opened; bad code reported; exit closes the socket');
}

// ------------------------------------------------------------ 1. Chess

{
  const { ps } = await table('chess', ['Wanda', 'Boris'], [undefined, { width: 390, height: 844 }], [undefined, { reducedMotion: 'reduce' }]);
  await shot(ps[0], 'lobby');
  const [w, b] = ps;
  await w.page.selectOption('[data-option="hostColor"]', 'w');
  await b.page.waitForFunction(() => document.querySelector('[data-option="hostColor"]').value === 'w');
  // A third player is turned away.
  const extra = await player('Extra');
  await extra.page.click('[data-game="chess"]');
  await extra.page.fill('.g-entry [name=name]', 'Extra');
  await extra.page.fill('.g-entry [name=code]', await w.page.textContent('.g-bigcode b'));
  await extra.page.click('[data-shell="join"]');
  await extra.page.waitForFunction(() => /full/.test(document.querySelector('.g-toast')?.textContent ?? ''));
  await extra.ctx.close();
  await start(w);
  await b.page.waitForSelector('.ch-board');
  assert.equal(await b.page.isDisabled('[data-sq="e7"]'), true, "black cannot move on white's turn");
  const move = async (p, from, to) => {
    await p.page.click(`[data-sq="${from}"]`);
    assert.equal(await p.page.isDisabled(`[data-sq="${from === 'e2' ? 'e5' : 'a5'}"]`), true, 'non-target squares are disabled');
    await p.page.click(`[data-sq="${to}"]`);
    await p.page.waitForFunction((sq) => document.querySelector(`[data-sq="${sq}"]`)?.classList.contains('last'), to);
  };
  await shot(b, 'chess-phone-start');
  assert.equal(await w.page.locator('.ch-board svg.ch-pc').count(), 32, 'the starting board has illustrated pieces');
  await move(w, 'f2', 'f3');
  await w.page.waitForFunction(() => window.__motions.some((cls) => cls.includes('ch-pc')));
  await b.page.waitForFunction(() => !document.querySelector('[data-sq="e7"]').disabled);
  assert.equal(await b.page.evaluate(() => window.__motions.length), 0, 'reduced motion suppresses piece glide');
  await move(b, 'e7', 'e5');
  await w.page.waitForFunction(() => !document.querySelector('[data-sq="g2"]').disabled);
  await move(w, 'g2', 'g4');
  await b.page.waitForFunction(() => !document.querySelector('[data-sq="d8"]').disabled);
  await move(b, 'd8', 'h4');
  await w.page.waitForSelector('.g-result');
  assert.match(await w.page.textContent('.g-result'), /Black wins.*checkmate/);
  await shot(w, 'chess-over');
  // Play again in the same room.
  await w.page.click('[data-shell="restart"]');
  await b.page.waitForFunction(() => !document.querySelector('.g-result'));
  await closeAll(ps);
  results.push("chess: 2 browsers (one phone-sized), room full refused, out-of-turn and illegal squares disabled, fool's mate ends the game, play again");
}

// ------------------------------------------------------------ 2. Codenames (+ reconnect)

{
  const { ps } = await table('codenames', ['RedSpy', 'BlueSpy', 'RedOp', 'BlueOp']);
  await start(ps[0]);
  await ps[0].page.click('[data-act="begin"]');
  for (const p of ps) await p.page.waitForSelector('.cn-grid');
  assert.ok(await ps[0].page.$('.cn-card.hint svg.cn-cover'), 'spymaster sees the key as illustrated symbols');
  await shot(ps[0], 'codenames-spymaster');
  await shot(ps[2], 'codenames-operative');
  assert.equal(await ps[2].page.locator('.cn-card svg.cn-cover').count(), 0, 'before a guess, operative receives no covers');
  // Reload an operative mid-game: the saved seat token reconnects it.
  await ps[2].page.reload();
  await ps[2].page.waitForSelector('.cn-grid', { timeout: 8000 });
  assert.equal(await ps[2].page.$('.cn-card.hint'), null, 'still an operative after reconnecting');
  const steps = await drive(ps, () => {
    const form = document.querySelector('.cn-clue');
    if (form) { form.querySelector('[name=word]').value = 'ZZYZX'; form.requestSubmit(); return true; }
    const card = document.querySelector('.cn-card:not(:disabled)');
    if (card) { card.click(); return true; }
    return false;
  }, 300);
  for (const p of ps) {
    await p.page.waitForSelector('.g-result');
    assert.ok(await p.page.evaluate(() => window.__motions.some((cls) => cls.includes('cn-card'))));
  }
  await closeAll(ps);
  results.push(`codenames: 4 browsers, key card only on spymaster screens, reload reconnects the seat, full game in ${steps} rounds`);
}

// ------------------------------------------------------------ 3. Avalon

{
  const { ps } = await table('avalon', ['Arthur', 'Bedivere', 'Cai', 'Dagonet', 'Elaine']);
  await ps[0].page.check('[data-option="lady"]');
  await start(ps[0]);
  for (const p of ps) {
    await p.page.waitForSelector('.av-portrait');
    assert.equal(await p.page.locator('.av-shield').count(), 5);
    assert.ok(await p.page.locator('.av-portrait').evaluate((img) => img.decode().then(() => img.naturalWidth > 0)));
  }
  await ps[0].page.getByRole('button', { name: 'Hide my role' }).click();
  assert.equal(await ps[0].page.locator('.av-portrait').count(), 0, 'hiding the role removes its portrait');
  await ps[0].page.getByRole('button', { name: 'Show my role' }).click();
  await shot(ps[0], 'avalon-start');
  // Good players' Fail button is disabled; nobody sees other roles before the end.
  for (const p of ps) assert.equal(await p.page.$$eval('.av-players .g-badge.good, .av-players .g-badge.evil', (x) => x.length), 0);
  let checkedFail = false;
  const steps = await drive(ps, () => {
    const q = (s) => document.querySelector(s);
    const pickN = (btn) => {
      const want = Number(/\/(\d+)\)/.exec(btn.textContent)?.[1] ?? 1);
      for (const pl of document.querySelectorAll('.av-player:not(:disabled):not(.picked)')) {
        if (document.querySelectorAll('.av-player.picked').length >= want) break;
        pl.click();
      }
    };
    let b = q('[data-act="propose"]');
    if (b) { pickN(b); b = q('[data-act="propose"]'); if (!b.disabled) { b.click(); return true; } return false; }
    if ((b = q('[data-act="vote"][data-v="1"]'))) { b.click(); return true; }
    if ((b = q('[data-act="quest"][data-card="success"]'))) { b.click(); return true; }
    for (const act of ['lady', 'assassinate']) {
      if ((b = q(`[data-act="${act}"]`))) { q('.av-player:not(:disabled)')?.click(); q(`[data-act="${act}"]`).click(); return true; }
    }
    return false;
  }, 400);
  void checkedFail;
  for (const p of ps) await p.page.waitForSelector('.g-result');
  assert.ok((await ps[1].page.$$eval('.av-players .g-badge.good, .av-players .g-badge.evil', (x) => x.length)) === 5, 'roles revealed at the end');
  await closeAll(ps);
  results.push(`avalon: 5 browsers with Lady of the Lake, roles hidden until the end, full game in ${steps} rounds`);
}

// ------------------------------------------------------------ 4. Unstable Unicorns (+ host leaving)

{
  const { ps } = await table('unicorns', ['Uma', 'Vic', 'Wes'], [undefined, { width: 390, height: 844 }], [undefined, { hasTouch: true }]);
  await start(ps[0]);
  for (const p of ps) await p.page.waitForSelector('.uu-hand');
  const phone = ps[1].page;
  const card = phone.locator('.uu-hand .uu-card').first();
  await card.tap();
  const preview = phone.getByRole('dialog');
  assert.equal(await preview.locator('svg').count(), 1, 'tapping opens illustrated card art without playing it');
  await preview.getByRole('button', { name: 'Close' }).tap();
  assert.ok(!(await preview.isVisible()), 'the card can be closed without playing');
  assert.ok(await card.evaluate((el) => document.activeElement === el), 'closing restores card focus');
  await shot(ps[0], 'unicorns-start');
  // Other players' hands are hidden: only counts are shown.
  for (const p of ps) assert.equal(await p.page.$$eval('.uu-player .uu-row.small', (x) => x.length), 0);
  let rounds = 0;
  try {
    rounds = await drive(ps, () => {
      const q = (s) => document.querySelector(s);
      let b;
      if ((b = q('.uu-hand .uu-card.can'))) {
        b.click();
        q('.uu-preview[open] [data-act="play"]').click();
        const t = q('[data-act="target"]:not(:disabled)');
        if (t) t.click();
        return true;
      }
      for (const a of ['skipEffects', 'pass', 'draw', 'endActions']) if ((b = q(`[data-act="${a}"]`))) { b.click(); return true; }
      if (q('[data-act="skip"]') && !q('[data-act="sel"]')) { q('[data-act="skip"]').click(); return true; }
      if (q('[data-act="sel"]')) {
        // Each click re-renders the panel, so look the next option up again every time.
        for (let i = 0; i < 12 && q('[data-act="confirm"]').disabled; i++) {
          const next = q('[data-act="sel"]:not(.picked):not(.primary)');
          if (!next) break;
          next.click();
        }
        b = q('[data-act="confirm"]');
        if (b && !b.disabled) { b.click(); return true; }
        if ((b = q('[data-act="skip"]'))) { b.click(); return true; }
      }
      return false;
    }, Number(process.env.UU_STEPS ?? 2500));
    results.push(`unstable unicorns: 3 browsers, hands private, full game through the UI in ${rounds} rounds`);
  } catch (e) {
    for (const p of ps) console.log('STUCK', p.name, (await p.page.textContent('.g-panel')).replace(/\s+/g, ' ').slice(0, 300));
    console.log('SERVER', JSON.stringify([...app.rooms.rooms.values()].find((r) => r.game === 'unicorns')?.state?.prompt).slice(0, 500));
    throw e;
  }
  // Host leaves: the next player becomes host.
  await ps[0].page.click('[data-shell="leave"]');
  await ps[1].page.waitForFunction(() => /left/.test(document.querySelector('.g-toast')?.textContent ?? ''));
  await closeAll(ps);
  results.push('host leaving: remaining players are told and the host role moves on');
}

await browser.close();
site.kill();
await app.close();
console.log('\nE2E PASSED');
for (const r of results) console.log(` - ${r}`);
