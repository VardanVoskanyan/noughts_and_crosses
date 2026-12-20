// Plays every game with a real pointer in the installed Chrome and saves what a player would see: node walk.mjs <outDir> [game,game]
import fs from 'node:fs';
import { chromium } from 'playwright';
import { pageSetup } from './lib.mjs';
const out = process.argv[2].replace(/\/?$/, '/'), only = process.argv[3] ? process.argv[3].split(',') : null;
fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
const pickTarget = () => { const bs = [...document.querySelectorAll('#arena button')].filter(e => !e.disabled && !e.closest('[hidden]') && e.getBoundingClientRect().width > 0 && (q => { const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!t && (t === e || e.contains(t)); })(e.getBoundingClientRect()) && !/fold|call the|^call$/i.test(e.textContent.trim())); const pick = bs.find(e => e.matches('#setsPanel .pkActs > button, #setsPanel .pkBtns button:not(.on)')) || bs.find(e => e.matches('.hint, .free, .aim')) || bs.find(e => e.matches('#tgrid.pairs button:not(.up):not(.done), #setsPanel .lrRanks button:not(.on)')) || (l => l.length ? l[Math.floor(l.length * 0.47)] : null)(bs.filter(e => e.matches('#board button, #nest button, #tgrid button') && !e.textContent.trim() && !e.querySelector('svg') && !e.className.match(/\bp\d|taken|done|own|burned/))) || bs[bs.length - 1]; if (!pick) return null; const r = pick.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: (pick.id || pick.className || pick.textContent).toString().slice(0, 30) }; };
for (const [name, w, h, touch, scale] of [['desk', 1440, 800, false, 1], ['phone', 390, 664, true, 2]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale }), page = await ctx.newPage(), errs = [];
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto('http://127.0.0.1:8765/'); await page.waitForTimeout(400);
  if (!only) await page.screenshot({ path: `${out}${name}-0-lobby.png` });
  await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn'); await page.waitForTimeout(500);
  if (!only) await page.screenshot({ path: `${out}${name}-0-shelf.png` });
  const games = await page.evaluate(() => Object.keys(GAMES).map(g => ({ g, solo: SOLO_GAMES.includes(g), live: LIVE_KINDS.includes(GAMES[g].kind) })));
  for (const G of games) {
    if (only && !only.includes(G.g)) continue;
    if (G.solo) await page.evaluate(g => { soloMode = true; clearTimeout(botTimer); isHost = true; initState(); S.seats.push({ id: BOT_ID, name: 'Milo', on: true, c: 1, bot: true }); document.body.classList.add('solo'); startRound(g, null, null); push(); }, G.g);
    else await page.evaluate(pageSetup, [G.g, 2, null]);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}${name}-${G.g}-1.png` });
    if (G.live) { await page.waitForTimeout(4500); await page.screenshot({ path: `${out}${name}-${G.g}-2.png` }); continue; }
    let moved = 0; const log = [];
    for (let k = 0; k < 30 && moved < 7; k++) {
      const st = await page.evaluate(solo => { const r = S.r; if (!solo && r.turn !== undefined && r.turn !== me && !r.over) { me = r.turn; render(); } return { over: r.over, mine: isActive(r, me) || (r.kind === 'liars' && r.phase === 'show') || (r.kind === 'holdem' && r.phase !== 'bet') }; }, G.solo);
      if (st.over) break;
      if (!st.mine) { await page.waitForTimeout(300); continue; }
      const t = await page.evaluate(pickTarget);
      if (!t) { await page.waitForTimeout(300); continue; }
      if (touch) await page.touchscreen.tap(t.x, t.y); else await page.mouse.click(t.x, t.y);
      moved++; log.push(t.label);
      await page.waitForTimeout(moved === 3 ? 140 : 900);
      if (moved === 3) { await page.screenshot({ path: `${out}${name}-${G.g}-2.png` }); await page.waitForTimeout(800); }
    }
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${out}${name}-${G.g}-3.png` });
    console.log(name, G.g, 'moves', moved, log.join(' | '));
  }
  for (const e of [...new Set(errs)]) console.log(name, 'SCRIPT ERROR', e);
  await ctx.close();
}
await b.close();
