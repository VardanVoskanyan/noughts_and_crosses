import { launch } from './lib.mjs';
const b = await launch(), page = await b.newPage({ viewport: { width: 1280, height: 800 } }), errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(process.argv[2]);
const out = await page.evaluate(() => {
  const log = [], stuck = {}, fallsBy = {}; let done = 0, total = 0, times = [], ratio = [];
  const kindOf = (C, sec) => (C.boxes.find(b => b.sec === sec && b.kind) || {}).kind || 'end';
  for (let seed = 1; seed <= 30; seed++) {
    const C = obCourse(seed * 7919, 8); for (const x of C.boxes) x.gone = -1;
    const p = obNewRunner(C, 0); let t = 0, wp = 1, fin = false, lastCp = 0, lastCpT = 0;
    const under = (x, z, y) => C.boxes.some(q => obSolid(q, t) && Math.abs(x - q.x) < q.w / 2 && Math.abs(z - q.z) < q.d / 2 && q.y + q.h / 2 <= y + 0.2 && q.y + q.h / 2 > y - 1.2);
    while (t < 400 && !fin) {
      t += OB_DT;
      if (p.dead > 0) { obStep(p, { x: 0, z: 0 }, C, t); if (p.dead <= 0) { wp = 1; while (wp < C.path.length - 1 && C.path[wp][2] < p.z + 0.9) wp++; } continue; }
      while ((p.ground >= 0 || p.vy > 12 || C.spins.some(s => Math.hypot(s.x - p.x, s.z - p.z) < 4.4)) && wp < C.path.length - 1 && Math.hypot(C.path[wp][0] + (C.spins.some(s => Math.abs(s.x - C.path[wp][0]) < 0.1 && Math.abs(s.z - C.path[wp][2]) < 0.1) ? 3.2 : 0) - p.x, C.path[wp][2] - p.z) < 0.8) wp++;
      while (wp < C.path.length - 1 && C.boxes.some(q => q.type === 'lava' && Math.abs(q.bx - C.path[wp][0]) < 3.5 && Math.abs(q.bz - C.path[wp][2]) < 2.6)) wp++;
      const w1 = C.path[wp], sp = C.spins.find(s => Math.abs(s.x - w1[0]) < 0.1 && Math.abs(s.z - w1[2]) < 0.1), w0 = sp ? [w1[0] + 3.2, w1[1], w1[2]] : w1, mb = C.boxes.find(q => q.mv && q.mv.ax !== 'o' && q.type !== 'lava' && Math.abs(q.bx - w0[0]) < 0.1 && Math.abs(q.bz - w0[2]) < 0.1), w = mb ? [mb.x, 0, mb.z] : w0; let dx = w[0] - p.x, dz = w[2] - p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const feet = p.y - OB_HH; let jump = false, go = Math.min(1, l / 1.2);
      if (p.ground >= 0) {
        const ahead = under(p.x + dx * 0.55, p.z + dz * 0.55, feet), far = [1.5, 2.5, 3.5, 4.3].some(d => C.boxes.some(q => obSolid(q, t) && q.type !== 'lava' && Math.abs(p.x + dx * d - q.x) < q.w / 2 + 0.2 && Math.abs(p.z + dz * d - q.z) < q.d / 2 + 0.2 && Math.abs(q.y + q.h / 2 - feet) < 1.5 && q.i !== p.ground));
        if (!ahead) { if (far) jump = true; else go = 0; }
        if (C.boxes.some(q => q.type === 'lava' && Math.abs(q.x - p.x - dx * 1.2) < q.w / 2 + 0.5 && Math.abs(q.z - p.z - dz * 1.2) < q.d / 2 + 0.3 && Math.abs(q.y - feet) < 1.5)) jump = true;
        for (const s of C.spins) if (Math.hypot(s.x - p.x, s.z - p.z) < 5) for (let k = 0; k < (s.two ? 2 : 1); k++) { for (const ft of [0.12, 0.25, 0.4]) { const a = (t + ft) * 6.2832 / s.per + s.ph + k * 1.5708, ux = Math.cos(a), uz = Math.sin(a), rx = p.x + p.vx * ft - s.x, rz = p.z + p.vz * ft - s.z, al = Math.max(-4.2, Math.min(4.2, rx * ux + rz * uz)); if (Math.hypot(rx - al * ux, rz - al * uz) < 0.8) jump = true; } }
      }
      if (obStep(p, { x: dx * go, z: dz * go, jump, hold: true }, C, t) === 'fin') fin = true;
      if (p.cp !== lastCp) { lastCp = p.cp; lastCpT = t; }
      if (p.fell) { const k = kindOf(C, p.cp + 1); fallsBy[k] = (fallsBy[k] || 0) + 1; p.fell = false; }
    }
    total++; if (fin) { done++; times.push(t); ratio.push(C.len / t); } else { const k = kindOf(C, p.cp + 1); stuck[k] = (stuck[k] || 0) + 1; }
  }
  const C = obCourse(7919, 8);
  {                                                // the dash: a burst of about five paces, then a wait before the next
    const D = obCourse(7919, 8); for (const x of D.boxes) x.gone = -1; const p = obNewRunner(D, 0); let t = 0; p.x = 0; p.z = -3;
    for (let i = 0; i < 30; i++) { t += OB_DT; obStep(p, { x: 0, z: 0 }, D, t); }
    const z0 = p.z; obStep(p, { x: 0, z: 1, dash: true }, D, t += OB_DT); for (let i = 0; i < 36; i++) obStep(p, { x: 0, z: 0 }, D, t += OB_DT);
    const d1 = p.z - z0; const z1 = p.z; obStep(p, { x: 0, z: 1, dash: true }, D, t += OB_DT); for (let i = 0; i < 36; i++) obStep(p, { x: 0, z: 0 }, D, t += OB_DT);
    const d2 = p.z - z1;
    log.push(`${d1 > 3.5 && d1 < 7 ? 'ok' : 'FAIL'} a dash carries the runner a few paces (${d1.toFixed(1)})`);
    log.push(`${d2 < 1.5 ? 'ok' : 'FAIL'} a second dash straight after does nothing until it has recharged (${d2.toFixed(1)})`);
  }
  {                                                // every kind of stretch turns up, and a launch pad throws the runner onto the next platform
    const seen = new Set(); let thrown = 0, landed = 0;
    for (let seed = 1; seed <= 60; seed++) { const D = obCourse(seed * 31, 10); for (const b of D.boxes) if (b.kind) seen.add(b.kind);
      const pad = D.boxes.find(b => b.type === 'boost'); if (!pad || thrown >= 8) continue; thrown++;
      for (const x of D.boxes) x.gone = -1; const p = obNewRunner(D, 0); let t = 0; p.x = pad.x; p.z = pad.z; p.y = pad.y + pad.h / 2 + OB_HH + 0.5; p.vx = p.vy = p.vz = 0; p.ground = -1;
      for (let i = 0; i < 300 && !(p.ground >= 0 && p.ground !== pad.i) && p.dead <= 0; i++) obStep(p, { x: 0, z: 0 }, D, t += OB_DT);
      if (p.ground >= 0 && D.boxes[p.ground].z > pad.z + 6) landed++; }
    const want = ['hops', 'beams', 'movers', 'spinner', 'vanish', 'lava', 'climb', 'lift', 'rings', 'shrooms', 'pendulum', 'wheel', 'fork'], miss = want.filter(k => !seen.has(k));
    log.push(`${miss.length ? 'FAIL' : 'ok'} all thirteen kinds of stretch turn up${miss.length ? ' (missing ' + miss.join(' ') + ')' : ''}`);
    log.push(`${thrown && landed === thrown ? 'ok' : 'FAIL'} a launch pad throws a runner who does nothing onto the next platform (${landed} of ${thrown})`);
  }
  if (done < 20) log.push(`FAIL only ${done} of ${total} courses could be finished by the test runner`);
  log.push(`finished ${done}/${total} · times ${times.map(x => Math.round(x)).join(' ')} · route speed ${ratio.map(x => x.toFixed(1)).join(' ')}`);
  log.push('stuck in: ' + JSON.stringify(stuck) + ' · falls by stretch: ' + JSON.stringify(fallsBy));
  log.push(`example course: ${C.boxes.length} boxes, route ${Math.round(C.len)} long, ends z=${Math.round(C.zEnd)}, lowest ${Math.round(C.minY)}`);
  return log;
});
console.log(out.join('\n')); console.log('errors', errs); await b.close();
