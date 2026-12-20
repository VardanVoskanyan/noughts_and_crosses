// Milo must play with intent: against a player who moves at random it should all but always win, and never place a stray mark.
import { launch } from './lib.mjs';
const b = await launch(), page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(process.argv[2]); await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
const out = await page.evaluate(() => {
  const log = [], rndOf = a => a[Math.floor(Math.random() * a.length)];
  const setup = (g, mode) => { soloMode = true; clearTimeout(botTimer); isHost = true; initState(); S.seats.push({ id: BOT_ID, name: 'Milo', on: true, c: 1, bot: true }); startRound(g, null, mode); clearTimeout(botTimer); };
  const mine = r => { if (r.kind === 'board') return r.gravity ? { i: rndOf(Array.from({ length: r.cols }, (_, i) => i).filter(i => r.cells[i] === -1)) } : { i: rndOf(r.cells.map((c, i) => c === -1 ? i : -1).filter(i => i >= 0)) }; if (r.kind === 'rev') return { i: rndOf(revMoves(r.cells, me)) }; const open = []; for (const k of ['h', 'v']) r[k].forEach((o, i) => { if (o === -1) open.push({ i, k }); }); return rndOf(open); };
  for (const [g, mode, need] of [['ttt', null, 0], ['five', null, 10], ['five', 'endless', 10], ['four', null, 9], ['rev', null, 8], ['dots', null, 8]]) {
    let won = 0, lost = 0, stray = 0, stuck = 0;
    for (let n = 0; n < 10; n++) {
      setup(g, mode); const r0 = S.r; let guard = 0;
      while (S.r === r0 && !S.r.over && guard++ < 900) {
        const r = S.r, who = r.turn, before = r.kind === 'board' ? r.cells.slice() : null, cols = r.cols;
        const mv = who === BOT_ID ? botAction(r) : mine(r);
        if (who === BOT_ID && r.kind === 'board' && !r.gravity && before.some(c => c !== -1) && r.cols === cols) { const x = mv.i % cols, y = Math.floor(mv.i / cols); let near = false; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const xx = x + i, yy = y + j; if (xx >= 0 && yy >= 0 && xx < cols && yy < r.rows && before[yy * cols + xx] !== -1) near = true; } if (!near) stray++; }
        hostPlay(who, mv); clearTimeout(botTimer);
        if (S.r.turn === who && !S.r.over && r.kind === 'board') { stuck++; break; }
      }
      clearTimeout(botTimer);
      const w = S.r.winners || (S.r.winner !== undefined ? [S.r.winner] : []);
      if (!S.r.over) stuck++; else if (w.includes(BOT_ID) && !w.includes(me)) won++; else if (w.includes(me) && !w.includes(BOT_ID)) lost++;
    }
    log.push(`${g}${mode ? '/' + mode : ''}: Milo won ${won}, lost ${lost} of 10 against random play` + (won < need ? ` FAIL (needs ${need})` : '') + (g === 'ttt' && lost ? ' FAIL: lost a game of noughts and crosses to random play' : '') + (stray ? ` FAIL: ${stray} marks placed away from all the play` : '') + (stuck ? ` FAIL: ${stuck} games did not finish` : ''));
  }
  return log;
});
for (const l of out) console.log(l);
for (const e of [...new Set(errs)]) console.log('FAIL script error: ' + e);
console.log(`${out.length} lines of checks`);
await b.close();
process.exit(out.some(l => /FAIL/.test(l)) || errs.length ? 1 : 0);
