// The games walk.mjs cannot play by tapping blindly: sea battle and the three guessing games, played through in Chrome with two seats on one page.
import fs from 'node:fs';
import { chromium } from 'playwright';
import { pageSetup } from './lib.mjs';
const out = process.argv[2].replace(/\/?$/, '/'); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
for (const [name, w, h, touch, scale] of [['desk', 1440, 800, false, 1], ['phone', 390, 664, true, 2]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale }), page = await ctx.newPage();
  page.on('pageerror', e => console.log(name, 'SCRIPT ERROR', String(e)));
  await page.goto('http://127.0.0.1:8765/'); await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
  const tap = async sel => { const q = await page.evaluate(s => { const e = typeof s === 'string' ? [...document.querySelectorAll(s)].find(x => x.getClientRects().length && !x.disabled) : null; if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel); if (!q) return false; if (touch) await page.touchscreen.tap(q[0], q[1]); else await page.mouse.click(q[0], q[1]); return true; };
  const as = p => page.evaluate(p => { me = p; render(); }, p);
  const shot = n => page.screenshot({ path: `${out}${name}-${n}.png` });
  const key = async ch => { const q = await page.evaluate(ch => { const e = [...document.querySelectorAll('#keys button')].find(x => x.textContent.trim().toUpperCase() === ch && x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, ch); if (!q) { console.log(name, 'no key', ch); return; } if (touch) await page.touchscreen.tap(q[0], q[1]); else await page.mouse.click(q[0], q[1]); await page.waitForTimeout(60); };
  const type = async (s, enter) => { for (const ch of s) await key(ch); await page.waitForTimeout(150); const ok = await tap(enter); await page.waitForTimeout(500); return ok; };
  // sea battle
  await page.evaluate(pageSetup, ['sea', 2, null]); await page.waitForTimeout(600);
  await page.evaluate(() => { document.getElementById('intro').hidden = true; });
  await tap('#readyBtn'); await page.waitForTimeout(300); await as(1); await page.waitForTimeout(200); await tap('#readyBtn'); await page.waitForTimeout(500);
  for (let k = 0; k < 12; k++) {
    await page.evaluate(() => { if (S.r.turn !== undefined && !S.r.over) { me = S.r.turn; render(); } }); await page.waitForTimeout(120);
    const q = await page.evaluate(k => { const bs = [...document.querySelectorAll('.sea button')].filter(e => e.getClientRects().length && !e.disabled && !e.className.match(/hit|miss|sunk|own|ship/) && getComputedStyle(e).pointerEvents !== 'none' && getComputedStyle(e).cursor === 'pointer'); const e = bs[(k * 17 + 5) % Math.max(1, bs.length)]; if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, bs.length]; }, k);
    if (!q) { console.log(name, 'sea: nothing to shoot at, move', k); break; }
    if (touch) await page.touchscreen.tap(q[0], q[1]); else await page.mouse.click(q[0], q[1]);
    await page.waitForTimeout(k === 5 ? 150 : 700); if (k === 5) { await shot('sea-shot'); await page.waitForTimeout(600); }
  }
  await shot('sea-battle');
  // word, equation, code
  for (const [g, secretA, secretB, guesses] of [['word', 'CRANE', 'STONE', ['PLANT', 'STORE', 'STONE']], ['eq', null, null, null], ['code', null, null, null]]) {
    await page.evaluate(pageSetup, [g, 2, null]); await page.waitForTimeout(600);
    await page.evaluate(() => { document.getElementById('intro').hidden = true; });
    await shot(`${g}-start`);
    console.log(name, g, await page.evaluate(() => ({ phase: S.r.phase, keys: [...document.querySelectorAll('#keys button')].filter(x => x.getClientRects().length).map(x => x.textContent.trim()).join(' '), btns: [...document.querySelectorAll('#arena button')].filter(x => x.getClientRects().length && !x.closest('#keys')).map(x => (x.id || x.className) + ':' + x.textContent.trim()).join(' | ').slice(0, 300) })));
    if (g !== 'word') continue;
    await as(0); await type(secretA, '#keys button.wide'); await as(1); await page.waitForTimeout(200); await type(secretB, '#keys button.wide'); await page.waitForTimeout(400);
    for (const [k, gu] of guesses.entries()) { await page.evaluate(() => { if (S.r.turn !== undefined && !S.r.over) { me = S.r.turn; render(); } }); await as(k % 2); await page.waitForTimeout(150); await type(gu, '#keys button.wide'); await as(1 - k % 2); await page.waitForTimeout(100); await type(gu, '#keys button.wide'); await page.waitForTimeout(500); if (k === 1) await shot('word-mid'); }
    await shot('word-end');
  }
  await ctx.close();
}
await b.close();
