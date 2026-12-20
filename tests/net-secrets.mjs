// Two real devices in one room (a desktop host, a phone guest) playing the equation and code games start to finish
// with real taps on the on-screen keys.   node net-secrets.mjs <url> <outDir>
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
const type = async (p, g, s) => {
  for (const ch of s) {
    const q = await p.evaluate(ch => { const e = [...document.querySelectorAll('#keys button')].find(x => (x.dataset.k || x.textContent.trim()).toUpperCase() === ch && x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; }, ch);
    if (!q) { fails.push(`${p.who} ${g}: no key for ${ch}`); return; }
    if (p.touchy && Math.min(q[2], q[3]) < 30) fails.push(`${p.who} ${g}: the ${ch} key is ${Math.round(q[2])}x${Math.round(q[3])}px: too small for a finger`);
    await tapAt(p, q[0], q[1]); await p.waitForTimeout(50);
  }
  await p.waitForTimeout(120);
  if (!await tap(p, '#keys button.go')) fails.push(`${p.who} ${g}: no button to confirm`);
};
const play = async (g, sa, sb, rounds) => {
  await start(g); await shot(A, g + '-pick'); await shot(B, g + '-pick');
  for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} ${g} choosing a secret: ${f}`);
  await type(A, g, sa); await type(B, g, sb);
  const began = await A.waitForFunction(() => S.r.phase === 'guessing', null, { timeout: 9000 }).then(() => true, () => false);
  if (!began) { fails.push(`${g}: guessing did not start after both locked a secret in ("${await A.evaluate(() => document.getElementById('status').textContent.slice(0, 90))}")`); return; }
  for (const [k, [ga, gb]] of rounds.entries()) {
    for (const [p, gu] of [[A, ga], [B, gb]]) {
      if (await p.evaluate(() => S.r.over || (S.r.boards[me] && S.r.boards[me].done))) continue;
      const n = await p.evaluate(() => S.r.boards[me].guesses.length);
      const t0 = Date.now(); await type(p, g, gu);
      const seen = await p.waitForFunction(n => S.r.boards[me].guesses.length > n, n, { timeout: 4000 }).then(() => true, () => false);
      if (!seen) fails.push(`${p.who} ${g}: guess ${k + 1} (${gu}) was not taken: "${await p.evaluate(() => document.getElementById('status').textContent.slice(0, 90))}"`);
      else notes.push(`${g}: ${p.who}'s guess ${k + 1} showed ${Date.now() - t0}ms after the first key`);
    }
    if (k === 0) { const lit = await B.evaluate(() => { const ks = [...document.querySelectorAll('#keys button')].filter(e => !e.className || e.className === 'alt'), bg = e => getComputedStyle(e).backgroundColor + getComputedStyle(e).filter, m = {}; for (const e of ks) m[bg(e)] = (m[bg(e)] || 0) + 1; const odd = ks.filter(e => m[bg(e)] === 1 && ks.length > 3); return odd.map(e => e.textContent.trim()).join(' '); }); if (lit) fails.push(`Bo ${g}: the key ${lit} still looks lit after the tap`); }
    if (k === 0) { await A.waitForTimeout(500); await shot(A, g + '-mid'); await shot(B, g + '-mid'); for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} ${g} after a guess: ${f}`); }
  }
  await A.waitForTimeout(900);
  if (!await A.evaluate(() => S.r.over)) fails.push(`${g}: both players found the secret but the round did not end`);
  await shot(A, g + '-end'); await shot(B, g + '-end');
  for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} ${g} at the end: ${f}`);
};
// touch screens: no style may depend on hover unless the device really has it (a tapped key must not stay lit)
for (const [i, l] of fs.readFileSync(new URL('../style.css', import.meta.url), 'utf8').split('\n').entries()) if (l.includes(':hover') && !l.includes('hover: hover') && !/:hover \{ filter: none; \}/.test(l)) fails.push(`style.css line ${i + 1}: a hover style that would stick after a tap on a touch screen`);
await play('eq', '12+35=47', '20+31=51', [['10+20=30', '40+50=90'], ['20+31=51', '12+35=47']]);
await play('code', '4071', '9382', [['1234', '5678'], ['9382', '4071']]);
await b.close();
for (const n of notes) console.log('NOTE ' + n);
for (const f of fails) console.log('FAIL ' + f);
console.log(fails.length ? `net-secrets: ${fails.length} problems` : 'net-secrets: ok');
process.exit(fails.length ? 1 : 0);
