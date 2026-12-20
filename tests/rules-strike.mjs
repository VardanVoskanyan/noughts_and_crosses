// Keep going: every scored five must be crossed out along its own direction, so players can see which marks are still free that way.
import { launch } from './lib.mjs';
const b = await launch(), page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(process.argv[2]); await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
const cells = await page.evaluate(() => {
  soloMode = true; clearTimeout(botTimer); isHost = true; initState(); S.seats.push({ id: BOT_ID, name: 'Milo', on: true, c: 1, bot: true }); document.body.classList.add('solo'); startRound('five', null, 'points'); clearTimeout(botTimer);
  const r = S.r, c = r.cols, m = Math.floor(r.rows / 2) * c + Math.floor(c / 2), row = [0, 1, 2, 3, 4].map(d => m - 2 + d), col = [-2, -1, 1, 2].map(d => m + d * c), far = [0, 1, 2, 3, 5, 6, 7, 8, 9].map(d => m + 4 * c - 4 + d);
  [...row, ...col].forEach((i, k) => { hostPlay(me, { i }); clearTimeout(botTimer); if (S.r.turn === BOT_ID) { hostPlay(BOT_ID, { i: far[k] }); clearTimeout(botTimer); } });
  push(); const i = document.getElementById('intro'); if (i) i.hidden = true;
  return { row, col, m, loose: far[0], pts: S.r.pts[me], cols: S.r.cols, c0: c };
});
await page.waitForTimeout(900);
const out = await page.evaluate(({ row, col, m, loose, pts, c0 }) => {
  const log = [], r = S.r, sh = (r.cols - c0) / 2, at = i => document.getElementById('board').children[(Math.floor(i / c0) + sh) * r.cols + i % c0 + sh];
  const bg = e => getComputedStyle(e, '::after').backgroundImage, n = s => (s.match(/gradient/g) || []).length;
  log.push(`two crossing fives scored ${pts} points` + (pts === 2 ? '' : ' FAIL: expected 2'));
  const badRow = row.filter(i => i !== m && (!at(i).classList.contains('u0') || n(bg(at(i))) !== 1)), badCol = col.filter(i => !at(i).classList.contains('u1') || n(bg(at(i))) !== 1);
  log.push(`the row's marks carry one strike across` + (badRow.length ? ` FAIL: ${badRow.length} do not` : ''));
  log.push(`the column's marks carry one strike down` + (badCol.length ? ` FAIL: ${badCol.length} do not` : ''));
  log.push(`the shared mark carries both strikes` + (n(bg(at(m))) === 2 ? '' : ` FAIL: it shows ${n(bg(at(m)))}`));
  const a = at(row[0]), h = bg(a), w = bg(at(col[0]));
  log.push(`strikes differ by direction` + (h !== w ? '' : ' FAIL: the row and column strikes look the same'));
  log.push(`a mark outside any five carries no strike` + (n(bg(at(loose))) === 0 ? '' : ' FAIL: it is crossed out'));
  // Milo must treat a crossed-out five as finished: no "blocking" its ends, no adding a sixth mark to it
  const ends = [row[0] - 1, row[4] + 1, col[0] - c0, col[3] + c0].map(i => (Math.floor(i / c0) + sh) * r.cols + i % c0 + sh); let dead = 0;
  for (let k = 0; k < 20; k++) if (ends.includes(lineMove(r))) dead++;
  log.push(`Milo leaves the ends of a crossed-out five alone` + (dead ? ` FAIL: it played there ${dead} times in 20` : ''));
  return log;
}, cells);
for (const l of out) console.log(l);
for (const e of [...new Set(errs)]) console.log('FAIL script error: ' + e);
console.log(`${out.length} lines of checks`);
await b.close();
process.exit(out.some(l => /FAIL/.test(l)) || errs.length ? 1 : 0);
