// The guessing games at every length they offer, on two small phones in one room: nothing may overlap, be cut off or need
// scrolling, while choosing a secret and after a few guesses.   node net-lengths.mjs <url>
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { pageAudit, ROOT } from './lib.mjs';
const url = process.argv[2], fails = [];
const words = fs.readFileSync(path.join(ROOT, 'words.txt'), 'utf8').split(/\s+/).filter(Boolean);
const pick = (n, k) => words.filter(w => w.length === n).slice(k * 37, k * 37 + 400).filter((w, i) => i % 97 === 0)[0].toUpperCase();
const b = await chromium.launch({ channel: 'chrome' });
const mk = async (name, u, vp) => { const ctx = await b.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), page = await ctx.newPage(); page.who = name; page.on('pageerror', e => fails.push(`${name}: script error: ${e}`)); await page.goto(u); await page.fill('#nameInput', name); await page.click('#enterBtn'); return page; };
const A = await mk('Ann', url, { width: 360, height: 600 });
await A.waitForFunction(() => typeof S !== 'undefined' && S, null, { timeout: 30000 });
const B = await mk('Bo', await A.evaluate(() => location.href), { width: 390, height: 664 });
for (let i = 0; i < 80; i++) { await B.waitForTimeout(500); if (await B.evaluate(() => typeof S !== 'undefined' && !!S && me !== null && !document.getElementById('app').hidden)) break; }
const type = async (p, s) => { for (const ch of s) { await p.evaluate(ch => { const e = [...document.querySelectorAll('#keys button')].find(x => (x.dataset.k || x.textContent.trim()).toUpperCase() === ch && x.getClientRects().length); if (e) e.click(); }, ch); await p.waitForTimeout(30); } await p.waitForTimeout(100); await p.evaluate(() => { const e = document.querySelector('#keys button.go'); if (e) e.click(); }); await p.waitForTimeout(500); };
const audit = async (tag) => { for (const p of [A, B]) { const f = [...new Set(await p.evaluate(pageAudit, true))]; console.log(`${f.length ? 'FAIL' : 'ok  '} ${tag} on ${p.who}'s phone${f.length ? ': ' + f.join(' | ').slice(0, 500) : ''}`); if (f.length) fails.push(tag); } };
const cases = [];
for (const n of [4, 5, 6, 7, 8]) cases.push(['word', n]);
for (const n of [2, 3, 4, 5, 6, 7, 8]) cases.push(['duel', n]);
cases.push(['code', 4], ['eq', 8]);
for (const [g, n] of cases) {
  await A.evaluate(([g, n]) => { startRound(g, null, g === 'duel' ? 'digits' : null, g === 'duel' ? n : undefined); if (g === 'word') hostSetLen(n); push(); }, [g, n]); await A.waitForTimeout(1500);
  for (const p of [A, B]) await p.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
  const sec = k => g === 'word' ? pick(n, k) : g === 'eq' ? ['12+34=46', '9*8-7=65', '56/7+1=9', '3*4+5=17'][k] : g === 'code' ? ['1234', '5678', '9012', '3456'][k] : String(k + 1).repeat(n);
  await audit(`${g} at length ${n}, choosing a secret`);
  await type(A, sec(0)); await type(B, sec(1));
  await A.waitForFunction(() => S.r.phase === 'guessing', null, { timeout: 9000 }).catch(() => { console.log(`FAIL ${g} ${n}: guessing never started`); fails.push(g + n); });
  for (let k = 2; k < 5; k++) { for (const p of [A, B]) { await type(p, sec(k % 4 === 0 ? 3 : k)); await p.waitForTimeout(700); } }
  await A.waitForTimeout(800);
  await audit(`${g} at length ${n}, after three guesses each`);
}
await b.close();
console.log(fails.length ? `lengths: ${fails.length} problems` : 'lengths: ok');
process.exit(fails.length ? 1 : 0);
