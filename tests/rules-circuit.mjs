import { launch } from './lib.mjs';
const b = await launch(), page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(process.argv[2]);
const out = await page.evaluate(() => {
  const log = [];
  for (const id of Object.keys(CT_TRACKS)) {
    const T = ctTrack(id);
    log.push(`${id}: length ${Math.round(T.len)}, points ${T.n}, sharpest bend radius ${Math.round(1 / Math.max(...T.bend))}`);
    let close = Infinity; for (let i = 0; i < T.n; i += 2) for (let j = i + 40; j < T.n; j += 2) { if (T.n - j + i < 40) continue; close = Math.min(close, Math.hypot(T.pts[i].x - T.pts[j].x, T.pts[i].y - T.pts[j].y)); }
    const xs = T.pts.map(p => p.x), ys = T.pts.map(p => p.y);
    log.push(`  nearest two stretches ${Math.round(close)} apart (needs 150) · spans x ${Math.round(Math.min(...xs))}–${Math.round(Math.max(...xs))}, y ${Math.round(Math.min(...ys))}–${Math.round(Math.max(...ys))}`);
    { let w = null, bd = 1e9; for (let i = 0; i < T.n; i += 2) for (let j = i + 40; j < T.n; j += 2) { if (T.n - j + i < 40) continue; const d = Math.hypot(T.pts[i].x - T.pts[j].x, T.pts[i].y - T.pts[j].y); if (d < bd) { bd = d; w = [T.pts[i], T.pts[j]]; } }
      const sharp = []; T.bend.forEach((b, i) => { if (1 / b < 45 && (!sharp.length || i - sharp[sharp.length - 1][2] > 20)) sharp.push([Math.round(T.pts[i].x), Math.round(T.pts[i].y), i, Math.round(1 / b)]); });
      log.push('  closest at ' + w.map(p => Math.round(p.x) + ',' + Math.round(p.y)).join(' & ') + ' · tight bends ' + JSON.stringify(sharp.map(x => [x[0], x[1], x[3]]))); }
    for (const type of Object.keys(CT_CARS)) for (const drv of ['bot', 'flat']) {
      const c = ctNewCar(T, 0, type); let steps = 0, off = 0, hits = 0; const laps = []; let at = 0;
      while (c.lap < 3 && steps < 120 * 240) {
        steps++;
        const inp = ctBotInput(c, T); if (drv === 'flat') { inp.gas = true; inp.brake = false; }
        if (ctStep(c, inp, T, [])) { laps.push(((steps - at) / 120).toFixed(1)); at = steps; }
        if (!c.on) off++; if (c.hit > 0.24) hits++;
      }
      log.push(`  ${type} ${drv}: laps ${laps.join(' / ') || 'none'} · ${(off / steps * 100).toFixed(0)}% off road · ${hits} barrier hits${c.lap < 3 ? ' · DID NOT FINISH' : ''}`);
    }
  }
  return log;
});
console.log(out.join('\n')); console.log('errors', errs); await b.close();
