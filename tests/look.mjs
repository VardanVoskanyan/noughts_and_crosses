// node look.mjs <outDir> [game,game]   — screenshots of games a few moves in, after the opening card has gone, for a human to look at.
import path from 'node:path';
import fs from 'node:fs';
import { launch, serve, VIEWS, pageSetup } from './lib.mjs';

const out = process.argv[2], only = (process.argv[3] || 'holdem,liars,sets,dice,sea').split(',');
fs.mkdirSync(out, { recursive: true });
// Each step is run in the page as whoever is to move; a shot is taken after each.
const any = () => { const r = S.r, p = r.turn; if (r.kind === 'holdem') { if (r.phase === 'show') return hostOnData(r.players[0], { t: 'play', a: 'deal' }); return hostOnData(p, { t: 'play', a: r.cur - r.bet[p] > 0 ? 'call' : 'check' }); }
  if (r.kind === 'liars') { if (r.phase === 'show') return hostOnData(r.players[0], { t: 'play', a: 'deal' }); const b = r.bid; return hostOnData(p, !b ? { t: 'play', a: 'bid', n: 2, k: 5 } : b.n < 4 ? { t: 'play', a: 'bid', n: b.n + 1, k: b.k } : { t: 'play', a: 'call' }); }
  if (r.kind === 'dice') return hostOnData(p, { t: 'play', a: r.pot > 8 ? 'bank' : 'roll' });
  return null; };
const STEPS = { holdem: 18, liars: 6, dice: 7, sets: 0, sea: 0 };
const srv = await serve(), b = await launch();
for (const v of VIEWS.filter(v => ['laptop', 'phone', 'small', 'tablet'].includes(v.name))) {
  const ctx = await b.newContext({ viewport: { width: v.width, height: v.height }, hasTouch: v.touch, deviceScaleFactor: 2 }), page = await ctx.newPage();
  page.on('pageerror', e => console.log('page error', String(e)));
  await page.goto(srv.url, { waitUntil: 'load' });
  await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
  for (const g of only) {
    await page.evaluate(pageSetup, [g, g === 'sea' ? 2 : 4, null]);
    await page.waitForTimeout(3500);
    await page.screenshot({ path: path.join(out, `${v.name}-${g}-0.png`) });
    for (let k = 1; k <= (STEPS[g] || 0); k++) {
      await page.evaluate(any);
      if (k % 2 === 0 || k === STEPS[g]) { await page.waitForTimeout(900); await page.screenshot({ path: path.join(out, `${v.name}-${g}-${k}.png`) }); }
    }
  }
  await ctx.close();
}
await b.close(); srv.close();
console.log('engine', b.engine);
