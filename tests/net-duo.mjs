// Two real devices in one room (a desktop host, a phone guest), playing the games that need both sides' secrets:
// sea battle and the word game. Real taps; every shot and guess must show up on both screens.   node duo.mjs <url> <outDir>
import fs from 'node:fs';
import { chromium } from 'playwright';
import { pageAudit } from './lib.mjs';
const url = process.argv[2], out = (process.argv[3] || '').replace(/\/?$/, '/'), fails = [], notes = [];
if (out !== '/') fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
const mk = async (name, u, vp, touch) => { const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 }), page = await ctx.newPage(); page.touchy = touch; page.who = name; page.on('pageerror', e => fails.push(`${name}: script error: ${e}`)); await page.goto(u); await page.fill('#nameInput', name); await page.click('#enterBtn'); return page; };
const A = await mk('Ann', url, { width: 1440, height: 800 }, false);
await A.waitForFunction(() => typeof S !== 'undefined' && S, null, { timeout: 30000 });
const B = await mk('Bo', await A.evaluate(() => location.href), { width: 390, height: 664 }, true);
let ok = false; for (let i = 0; i < 80 && !ok; i++) { await B.waitForTimeout(500); ok = await B.evaluate(() => typeof S !== 'undefined' && !!S && me !== null && !document.getElementById('app').hidden); }
if (!ok) { console.log('FAIL the guest never joined the room'); await b.close(); process.exit(1); }
const shot = (p, n) => out !== '/' ? p.screenshot({ path: `${out}${p.who}-${n}.png` }) : null;
const tapAt = (p, x, y) => p.touchy ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
const tap = async (p, sel) => { const q = await p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length && !x.disabled); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel); if (!q) return false; await tapAt(p, q[0], q[1]); return true; };
const start = async g => { await A.evaluate(g => { startRound(g, null, null); push(); }, g); await A.waitForTimeout(1600); for (const p of [A, B]) { if (await p.evaluate(g => !S.r || S.r.game !== g, g)) fails.push(`${p.who}: ${g} did not open`); await p.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; }); } };

// ---- sea battle
await start('sea'); await shot(B, 'sea-place');
for (const p of [A, B]) if (!await tap(p, '#readyBtn')) fails.push(`${p.who} sea: no Ready button`);
await A.waitForTimeout(1200);
if (await A.evaluate(() => S.r.phase) !== 'firing') fails.push('sea: the battle did not start after both pressed Ready');
let shots = 0, slow = 0, worst = 0;
for (let k = 0; k < 60; k++) {
  const st = await A.evaluate(() => ({ over: S.r.over, turn: S.r.turn, host: me }));
  if (st.over) break;
  const p = st.turn === st.host ? A : B;
  const q = await p.evaluate(() => { const done = new Set(S.r.shots[me].map(x => x.i)); const bs = [...document.querySelectorAll('#seaTarget button')].filter(e => e.getClientRects().length && !done.has(Number(e.dataset.i))); const hot = S.r.shots[me].filter(x => x.hit && !x.sunk).map(x => x.i), near = bs.filter(e => hot.some(h => Math.abs(h % 10 - e.dataset.i % 10) + Math.abs(Math.floor(h / 10) - Math.floor(e.dataset.i / 10)) === 1)); const e = near[0] || bs[Math.floor(Math.random() * bs.length)]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, i: Number(e.dataset.i), w: r.width, n: S.r.shots[me].length }; });
  if (!q) { fails.push(`${p.who} sea: nothing to fire at on move ${k + 1}`); break; }
  if (p.touchy && q.w < 28 && k < 2) fails.push(`${p.who} sea: the squares to fire at are ${Math.round(q.w)}px wide: too small for a finger`);
  const t0 = Date.now(); await tapAt(p, q.x, q.y);
  const seen = await p.waitForFunction(([i, n]) => S.r.shots[me].length > n && /hit|miss|sunk/.test(document.querySelector(`#seaTarget button[data-i="${i}"]`).className), [q.i, q.n], { timeout: 4000 }).then(() => true, () => false);
  const ms = Date.now() - t0; worst = Math.max(worst, ms);
  if (!seen) { fails.push(`${p.who} sea: shot ${shots + 1} never showed on the shooter's own screen`); break; }
  if (ms > 700) slow++;
  shots++;
  if (shots === 6 || shots === 30) { await A.waitForTimeout(500); await shot(A, 'sea-mid'); await shot(B, 'sea-mid'); for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} sea after ${shots} shots: ${f}`); }
  await p.waitForTimeout(250);
  const other = p === A ? B : A, both = await other.evaluate(([n]) => Object.values(S.r.shots).reduce((a, x) => a + x.length, 0), []), mine = await p.evaluate(() => Object.values(S.r.shots).reduce((a, x) => a + x.length, 0));
  if (both !== mine) { await other.waitForTimeout(600); if (await other.evaluate(() => Object.values(S.r.shots).reduce((a, x) => a + x.length, 0)) !== mine) fails.push(`sea: after shot ${shots} the two screens disagree about the shots fired`); }
}
notes.push(`sea battle: ${shots} shots, slowest answer ${worst}ms`);
if (shots < 20) fails.push(`sea: only ${shots} shots could be fired`);
if (slow > 2) fails.push(`sea: ${slow} shots took over 0.7s to show`);
await shot(A, 'sea-end'); await shot(B, 'sea-end');

// ---- the word game
await start('word'); await shot(B, 'word-pick');
const type = async (p, s) => { for (const ch of s) { const q = await p.evaluate(ch => { const e = [...document.querySelectorAll('#keys button')].find(x => x.textContent.trim().toUpperCase() === ch && x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, ch); if (!q) { fails.push(`${p.who} word: no key for ${ch}`); return; } await tapAt(p, q[0], q[1]); await p.waitForTimeout(50); } await p.waitForTimeout(120); if (!await tap(p, '#keys button.go')) fails.push(`${p.who} word: no button to confirm`); };
await type(A, 'CRANE'); await type(B, 'STONE');
await A.waitForFunction(() => S.r.phase === 'guessing', null, { timeout: 9000 }).catch(() => fails.push('word: guessing did not start after both locked a word in'));
for (const [k, [ga, gb]] of [['PLANT', 'BRING'], ['STORE', 'CRATE'], ['STONE', 'CRANE']].entries()) {
  for (const [p, gu] of [[A, ga], [B, gb]]) {
    if (await p.evaluate(() => S.r.over || (S.r.boards[me] && S.r.boards[me].done))) continue;
    const n = await p.evaluate(() => S.r.boards[me].guesses.length);
    await type(p, gu);
    const seen = await p.waitForFunction(n => S.r.boards[me].guesses.length > n, n, { timeout: 4000 }).then(() => true, () => false);
    if (!seen) fails.push(`${p.who} word: guess ${k + 1} (${gu}) was not taken: "${await p.evaluate(() => (document.getElementById('status').textContent + ' / ' + (document.querySelector('#guessErr, .err') || {}).textContent).slice(0, 90))}"`);
  }
  if (k === 0) { await A.waitForTimeout(500); await shot(A, 'word-mid'); await shot(B, 'word-mid'); for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} word after a guess: ${f}`); }
}
await A.waitForTimeout(900);
if (!await A.evaluate(() => S.r.over)) fails.push('word: both players guessed the word but the round did not end');
await shot(A, 'word-end'); await shot(B, 'word-end');
await b.close();
for (const n of notes) console.log('NOTE ' + n);
for (const f of fails) console.log('FAIL ' + f);
console.log(fails.length ? `duo: ${fails.length} problems` : 'duo: ok');
process.exit(fails.length ? 1 : 0);
