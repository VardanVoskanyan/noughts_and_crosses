// The action games on a touch screen: every control is on the screen and big enough for a thumb, on a phone and a tablet, upright and sideways,
// and each game can really be played with touches alone (two thumbs at once, holds, swipes). Nothing here uses the keyboard or calls the game directly to move.
import { launch, pageSetup, pageAudit } from './lib.mjs';
const b = await launch(), out = [], errs = [];
const VIEWS = [['phone upright', 390, 664], ['phone sideways', 740, 360], ['small phone sideways', 640, 320], ['tablet upright', 820, 1100], ['tablet sideways', 1100, 820]];
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null, VONLY = process.env.VIEW || '', SEEDS = (process.env.SEEDS || '1,7').split(',').map(Number), want = g => !ONLY || ONLY.includes(g);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const say = (ok, text, why) => out.push(text + (ok ? '' : ` FAIL${why ? ': ' + why : ''}`));

for (const [vn, w, h] of VIEWS) {
  if (VONLY && !vn.includes(VONLY)) continue;
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), page = await ctx.newPage();
  page.on('pageerror', e => errs.push(`${vn}: ${e}`));
  page.on('dialog', d => d.accept());
  const cdp = await ctx.newCDPSession(page), pts = new Map();
  const send = type => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...pts].map(([id, p]) => ({ x: Math.round(p.x), y: Math.round(p.y), id })) });
  const down = async (id, x, y) => { pts.set(id, { x, y }); await send('touchStart'); };
  const move = async (id, x, y) => { pts.set(id, { x, y }); await send('touchMove'); };
  const lift = list => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: list.map(([id, p]) => ({ x: Math.round(p.x), y: Math.round(p.y), id })) });   // the points listed are the ones lifted
  const up = async id => { if (!pts.has(id)) return; const p = pts.get(id); pts.delete(id); await lift([[id, p]]); };
  const allUp = async () => { if (!pts.size) return; const all = [...pts]; pts.clear(); await lift(all); };
  const mid = sel => page.evaluate(s => { const e = document.querySelector(s); if (!e || e.hidden || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, l: r.left, t: r.top, r: r.right, b: r.bottom }; }, sel);
  const start = async g => {
    await page.goto(process.argv[2]); await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
    await page.waitForFunction(() => typeof S !== 'undefined' && S);
    await page.evaluate(pageSetup, [g, 2, null]);
    await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
    await sleep(600);
    const early = await page.evaluate(pageAudit, true);
    await sleep(2900);
    const fails = [...new Set([...early, ...await page.evaluate(pageAudit, true)])];
    say(!fails.length, `${vn}, ${g}: the screen is in order during the countdown and the race`, fails.join(' | '));
    const lay = await page.evaluate(() => { const c = document.getElementById('live').getBoundingClientRect(); return { share: c.width * c.height / (innerWidth * innerHeight), scroll: document.scrollingElement.scrollHeight - innerHeight, full: document.body.classList.contains('livefull'), w: c.width, h: c.height }; });
    say(lay.scroll <= 0, `${vn}, ${g}: nothing to scroll`, `${lay.scroll}px`);
    if (h <= 540) say(lay.full && (g === 'trail' ? lay.h > h * 0.95 : lay.share > 0.8), `${vn}, ${g}: sideways on a phone the game takes the whole screen (${g === 'trail' ? 'the square board is as tall as the screen' : Math.round(lay.share * 100) + '%'})`);
    return lay;
  };

  /* ---- Obstacle race ---- */
  if (want('race')) {
    await start('race');
    const J = await mid('#rcJump'), D = await mid('#rcDuck');
    say(!!J && !!D, `${vn}, race: Jump and Duck are on the screen`);
    if (J && D) {
      say(D.x < w * 0.4 && J.x > w * 0.6, `${vn}, race: Duck is under the left thumb and Jump under the right`, `duck at ${Math.round(D.x)}, jump at ${Math.round(J.x)} of ${w}`);
      await down(1, J.x, J.y); await sleep(120); const y = await page.evaluate(() => RC.y); await allUp();
      say(y > 0, `${vn}, race: a touch on Jump jumps`);
      await sleep(700);
      await down(1, D.x, D.y); await sleep(100); const d1 = await page.evaluate(() => RC.down);
      await down(2, J.x, J.y); await sleep(80); await up(2); await sleep(60); const d2 = await page.evaluate(() => RC.down);
      await allUp(); await sleep(80); const d3 = await page.evaluate(() => RC.down);
      say(d1 && d2 && !d3, `${vn}, race: Duck holds while the other thumb taps Jump, and lets go when released`, `held ${d1}, still held after the jump ${d2}, after letting go ${d3}`);
      const Rn = await mid('#rcRun');
      say(!!Rn && Rn.x < w * 0.6 && Rn.w >= 54, `${vn}, race: Sprint is on the screen by the left thumb`);
      if (Rn) {
        await page.evaluate(() => { RC.mul = 1; RC.en = 1; RC.tired = false; });
        const v0 = await page.evaluate(() => RC.v); await down(1, Rn.x, Rn.y); await sleep(500);
        const s1 = await page.evaluate(() => ({ v: RC.v / (RC.mul || 1), en: RC.en, fast: RC.fast })); await sleep(1900);
        const s2 = await page.evaluate(() => ({ v: RC.v, en: RC.en, fast: RC.fast, tired: RC.tired, mul: RC.mul })); await allUp(); await sleep(1200);
        const s3 = await page.evaluate(() => ({ en: RC.en, tired: RC.tired }));
        say(s1.fast && s1.v > v0 * 1.2 && s1.en < 0.85, `${vn}, race: holding Sprint runs faster and spends energy`, `speed ${Math.round(v0)} → ${Math.round(s1.v)}, energy ${s1.en.toFixed(2)}`);
        say(!s2.fast && s2.en < 0.05 && s2.tired, `${vn}, race: the energy runs out after about two seconds and the sprint stops`, JSON.stringify(s2));
        say(s3.en > s2.en && s3.en < 0.3, `${vn}, race: energy comes back slowly once Sprint is let go`, `energy ${s3.en.toFixed(2)} after 1.2 seconds`);
      }
      // play it: jump what must be jumped, duck what must be ducked, with touches only
      await page.evaluate(() => { for (const o of RC.obs) o.hit = false; RC.mul = 1; RC.inv = 0; });
      const x0 = await page.evaluate(() => RC.x); let ducking = false;
      for (const t0 = Date.now(); Date.now() - t0 < 11000;) {
        const s = await page.evaluate(() => { const o = RC.obs.find(o => o.x + o.w > RC.x - 14); return { x: RC.x, y: RC.y, v: RC.v, o: o ? { x: o.x, w: o.w, type: o.type } : null }; });
        const o = s.o, gap = o ? o.x - s.x : 1e9;
        const wantDuck = !!o && o.type === 'b' && gap < 70 && s.x < o.x + o.w + 16;
        if (wantDuck !== ducking) { if (wantDuck) await down(1, D.x, D.y); else await up(1); ducking = wantDuck; }
        if (o && o.type !== 'b' && s.y <= 0 && gap > 0 && gap < (o.type === 'w' ? 52 : 74) * (s.v / 280)) { await down(2, J.x, J.y); await sleep(40); await up(2); }
        await sleep(12);
      }
      await allUp();
      const res = await page.evaluate(x0 => ({ passed: RC.obs.filter(o => o.x > x0 && o.x + o.w < RC.x - 14).length, hit: RC.obs.filter(o => o.x > x0 && o.x + o.w < RC.x - 14 && o.hit).length }), x0);
      say(res.passed >= 5 && res.hit <= 1, `${vn}, race: played by touch for 11 seconds, ${res.passed} obstacles met and ${res.passed - res.hit} cleared`);
    }
  }

  /* ---- Skyway ---- */
  if (want('skyway')) {
    const lay = await start('skyway');
    const J = await mid('#obJump'), C = await mid('#live');
    say(!!J && J.x > w * 0.6, `${vn}, skyway: Jump is under the right thumb`);
    if (J && C) {
      const sx = C.l + 80, sy = C.b - 90, z0 = await page.evaluate(() => OB.p.z);
      await down(1, sx, sy); await move(1, sx, sy - 30); await move(1, sx, sy - 60); await sleep(900);
      const z1 = await page.evaluate(() => OB.p.z);
      say(z1 - z0 > 2.5, `${vn}, skyway: the left thumb pushed up runs forward`, `moved ${(z1 - z0).toFixed(1)}`);
      await down(2, J.x, J.y); await sleep(90); const st = await page.evaluate(() => ({ up: OB.p.vy > 0 || OB.p.ground < 0, stick: obStick.id !== null })); await up(2); await sleep(50);
      const still = await page.evaluate(() => obStick.id !== null && obStick.z > 0.5);
      say(st.up && st.stick && still, `${vn}, skyway: the right thumb jumps while the left keeps running`, `jumped ${st.up}, stick held ${st.stick}, still running after ${still}`);
      await move(1, sx + 60, sy); await sleep(150); const side = await page.evaluate(() => ({ x: obStick.x, vx: OB.p.vx }));
      await allUp(); await sleep(80);
      say(Math.abs(side.x) > 0.8 && await page.evaluate(() => obStick.id === null), `${vn}, skyway: the stick follows the thumb sideways and lets go when lifted`);
      // play it: follow the route to the first checkpoint with the stick and the Jump button only, on a course that is the same every time
      for (const seed of SEEDS) {
        await page.evaluate(seed => { S.r.seed = seed; obReset(S.r, true); OB.t0 = performance.now() - 10; OB.said = -1; obCam.yaw = 0; }, seed);
        await sleep(300);
        let k = 1, held = false, jumping = false, air = false, best = 0;
        const R = 50, fallsAt = [];
        for (const t0 = Date.now(); Date.now() - t0 < 60000;) {
          const s = await page.evaluate(k => {
            const p = OB.p, C = OB.C, g = p.ground >= 0 ? C.boxes[p.ground] : null, P = C.path;
            while (k < P.length - 1 && (P[k][2] < p.z - 0.2 || Math.hypot(P[k][0] - p.x, P[k][2] - p.z) < 0.55)) k++;
            const q = P[k], tb = C.boxes.find(b => b.type !== 'lava' && Math.abs(q[0] - b.bx) <= b.w / 2 + 0.01 && Math.abs(q[2] - b.bz) <= b.d / 2 + 0.01 && Math.abs(q[1] - (b.by + b.h / 2)) < 0.6);
            const tx = tb ? q[0] + tb.x - tb.bx : q[0], tz = tb ? q[2] + tb.z - tb.bz : q[2];
            const lava = C.boxes.some(b => b.type === 'lava' && Math.abs(b.x - p.x) < b.w / 2 + 0.5 && b.z - b.d / 2 - p.z > -0.2 && b.z - b.d / 2 - p.z < 1.3 && Math.abs(b.y - p.y) < 2);
            const spin = C.spins.some(sp => { if (Math.abs(sp.z - p.z) > 6) return false; const t = OB.steps * OB_DT; for (let j = 0; j < (sp.two ? 2 : 1); j++) { const ang = (t + 0.16 * Math.sign(sp.per)) * 6.2832 / sp.per + sp.ph + j * 1.5708, ux = Math.cos(ang), uz = Math.sin(ang), rx = p.x - sp.x, rz = p.z - sp.z, al = Math.max(-sp.len / 2, Math.min(sp.len / 2, rx * ux + rz * uz)); if (Math.hypot(rx - al * ux, rz - al * uz) < 1.1) return true; } return false; });
            return { k, x: p.x, z: p.z, cp: p.cp, dead: p.dead > 0, falls: p.falls, done: OB.done, tx, tz, lava, spin, g: g && { x: g.x, z: g.z, w: g.w, d: g.d }, same: !!g && tb === g, tmv: !!(tb && tb.mv), gapTo: tb && g ? Math.hypot(Math.max(0, Math.abs(tb.x - g.x) - tb.w / 2 - g.w / 2), Math.max(0, Math.abs(tb.z - g.z) - tb.d / 2 - g.d / 2)) : 0 };
          }, k);
          k = s.k;
          if (s.cp >= 1 || s.done) { best = 1; break; }
          if (s.falls > fallsAt.length) fallsAt.push(Math.round(s.z));
          if (s.dead) { k = 1; if (held || jumping) { await allUp(); held = jumping = false; } await sleep(120); continue; }
          const dx = s.tx - s.x, dz = s.tz - s.z, l = Math.hypot(dx, dz) || 1, g = s.g, on = !!g;
          const wait = on && !s.same && s.tmv && s.gapTo > 3.1;                       // a platform that has drifted away: stand and wait for it
          if (!held) { await down(1, sx, sy); held = true; }
          const m = R * Math.min(1, Math.max(0.3, l / 1.2));                            // ease off the stick when the target is close, as a thumb would
          await move(1, wait ? sx : sx - dx / l * m, wait ? sy : sy - dz / l * m);    // screen right is world -x when the camera looks straight on
          const edge = on ? Math.min(dx > 0 ? (g.x + g.w / 2 - s.x) / (dx / l) : dx < 0 ? (g.x - g.w / 2 - s.x) / (dx / l) : 1e9, dz > 0 ? (g.z + g.d / 2 - s.z) / (dz / l) : dz < 0 ? (g.z - g.d / 2 - s.z) / (dz / l) : 1e9) : 0;
          if (on && !jumping && !wait && ((!s.same && edge < 0.5) || s.lava || s.spin)) { await down(2, J.x, J.y); jumping = Date.now(); air = false; }
          else if (jumping) { if (!on) air = true; if ((air && (on || l < 1.5)) || Date.now() - jumping > 700) { await up(2); jumping = false; } }
          await sleep(8);
        }
        await allUp();
        say(best === 1, `${vn}, skyway: the first checkpoint was reached by touch alone on course ${seed} (${fallsAt.length} falls on the way${fallsAt.length ? ', at ' + fallsAt.join(' ') : ''})`, 'did not get there in 60 seconds');
      }
    }
  }

  /* ---- Circuit ---- */
  if (want('circuit')) {
    await start('circuit');
    const cvB = await mid('#live'), L = cvB && { x: cvB.l + cvB.w * 0.3, y: cvB.t + cvB.h * 0.62 }, Rt = L, arrows = await mid('#ctBtns [data-in="left"]'), B = await mid('#ctBtns [data-in="brake"]'), Bo = await mid('#ctBtns [data-in="boost"]'), G = await mid('#ctBtns [data-in="gas"]');
    say(!!L && !arrows && !!B && !!Bo && !!G, `${vn}, circuit: the picture is the wheel (no arrow buttons); Gas, Brake and Boost are on the screen`);
    if (L && Rt && B && Bo && G) {
      say(B.x > w / 2 && Bo.x > w / 2 && G.x > w / 2 && G.w >= 54 && G.h >= 54, `${vn}, circuit: Gas, Brake and Boost are under the right thumb`);
      { const far = (a, b) => Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - 1 || Math.abs(a.y - b.y) >= (a.h + b.h) / 2 - 1; say(far(G, B) && far(G, Bo) && far(B, Bo), `${vn}, circuit: the three pedals do not overlap`); }
      // the track picture: small pieces, all painted, and painted again if the phone drops one
      const tr = await page.evaluate(() => ({ n: CT.T.img.length, big: Math.max(...CT.T.img.map(t => Math.max(t.cv.width, t.cv.height))), ok: ctTrackOk(CT.T) }));
      say(tr.ok && tr.big <= 1024, `${vn}, circuit: the track is drawn from ${tr.n} pieces no bigger than 1024px, all painted`, `largest ${tr.big}`);
      await page.evaluate(() => { const t = CT.T.img[0]; t.g.save(); t.g.setTransform(1, 0, 0, 1, 0, 0); t.g.clearRect(0, 0, t.cv.width, t.cv.height); t.g.restore(); });
      await sleep(2200);
      say(await page.evaluate(() => ctTrackOk(CT.T)), `${vn}, circuit: a piece of the track that goes blank is painted again within two seconds`);
      await page.evaluate(() => Object.assign(CT.car, ctNewCar(CT.T, 0, ctCar)));
      await sleep(900);
      const v0 = await page.evaluate(() => Math.hypot(CT.car.vx, CT.car.vy));
      say(v0 < 5, `${vn}, circuit: the car stays put until Gas is pressed`, `speed ${Math.round(v0)}`);
      await down(5, G.x, G.y); await sleep(900);
      const v1 = await page.evaluate(() => Math.hypot(CT.car.vx, CT.car.vy));
      say(v1 > 40, `${vn}, circuit: holding Gas pulls away`, `speed ${Math.round(v1)}`);
      const a0 = await page.evaluate(() => CT.car.a); await down(1, L.x, L.y); await move(1, L.x - 80, L.y); await sleep(300); const a1 = await page.evaluate(() => CT.car.a);
      await move(1, L.x + 80, L.y); await sleep(500); const a2 = await page.evaluate(() => CT.car.a); const wv = await page.evaluate(() => ctWheel.v); await up(1);
      say(a1 < a0 && a2 > a1 && wv > 0.9, `${vn}, circuit: sliding a thumb on the picture steers left and right`, `angles ${a0.toFixed(2)} ${a1.toFixed(2)} ${a2.toFixed(2)}, wheel ${wv}`);
      say(await page.evaluate(() => ctWheel.id === null && ctWheel.v === 0), `${vn}, circuit: the wheel centres when the thumb lifts`);
      await allUp(); const vb = await page.evaluate(() => Math.hypot(CT.car.vx, CT.car.vy)); await down(1, B.x, B.y); await sleep(900); const v2 = await page.evaluate(() => { const c = CT.car; return c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a); }); await allUp();
      say(v2 < vb * 0.5, `${vn}, circuit: Brake slows the car`, `from ${Math.round(vb)} to ${Math.round(v2)}`);
      // pinned against the barrier off the road, Gas held: the car is put back on the road
      await page.evaluate(() => { const T = CT.T, k = CT.car, p = T.pts[40], q = T.pts[41], nx = -(q.y - p.y), ny = q.x - p.x, l = Math.hypot(nx, ny); k.x = p.x + nx / l * 69; k.y = p.y + ny / l * 69; k.a = Math.atan2(ny, nx); k.vx = k.vy = 0; k.i = 40; k.on = false; });
      await down(5, G.x, G.y); await sleep(2600); const back = await page.evaluate(() => ({ on: CT.car.on, v: Math.hypot(CT.car.vx, CT.car.vy) })); await allUp();
      say(back.on && back.v > 20, `${vn}, circuit: a car stuck against the barrier is back on the road and moving within 2.6 seconds`, JSON.stringify(back));
      // play it: drive the way Milo decides, but through the on-screen buttons only
      await page.evaluate(() => Object.assign(CT.car, ctNewCar(CT.T, 0, ctCar), { hit: 0 }));
      const held = {}, at = { brake: B, boost: Bo }, ids = { brake: 3, boost: 4 };
      let turn = 0; await down(1, L.x, L.y); await down(5, G.x, G.y);   // one thumb stays on the picture as the wheel, the other holds Gas
      let off = 0, n = 0, laps0 = await page.evaluate(() => CT.car.lap), prog = 0, last = await page.evaluate(() => CT.car.i);
      for (const t0 = Date.now(); Date.now() - t0 < 22000;) {
        const s = await page.evaluate(() => ({ want: ctBotInput(CT.car, CT.T), on: CT.car.on, i: CT.car.i, n: CT.T.n }));
        const dir = (s.want.right ? 1 : 0) - (s.want.left ? 1 : 0); if (dir !== turn) { await move(1, L.x + dir * 80, L.y); turn = dir; }
        for (const key of ['brake', 'boost']) if (!!s.want[key] !== !!held[key]) { if (s.want[key]) await down(ids[key], at[key].x, at[key].y); else await up(ids[key]); held[key] = !!s.want[key]; }
        n++; if (!s.on) off++;
        prog += ((s.i - last) % s.n + s.n) % s.n > s.n / 2 ? 0 : ((s.i - last) % s.n + s.n) % s.n; last = s.i;
        await sleep(10);
      }
      await allUp();
      const tn = await page.evaluate(() => CT.T.n);
      say(prog > tn * 0.55 && off / n < 0.15, `${vn}, circuit: driven by touch for 22 seconds, ${Math.round(prog / tn * 100)}% of a lap covered, off the road ${Math.round(off / n * 100)}% of the time`);
    }
  }

  /* ---- Light trails ---- */
  if (want('trail')) {
    await start('trail');
    const P = await mid('#livePanel'), C = await mid('#live');
    if (P && C) {
      const x = C.l > P.l + 60 ? P.l + 30 : C.l + 40, y = C.t + C.h / 2, d0 = await page.evaluate(() => TR.dir);
      const vert = d0 === 0 || d0 === 2;
      await down(1, x, y); await move(1, x + (vert ? 0 : 20), y + (vert ? 20 : 0)); await move(1, x + (vert ? 0 : 44), y + (vert ? 44 : 0)); await allUp(); await sleep(260);
      const d1 = await page.evaluate(() => TR.dir);
      say(d1 !== d0, `${vn}, light trails: a swipe ${C.l > P.l + 60 ? 'beside the board' : 'on the board'} turns`, `heading ${d0} before, ${d1} after`);
    }
    if (h <= 540) {
      const E = await mid('#liveExit');
      say(!!E && E.w >= 44, `${vn}: the full-screen view has a way back`);
      if (E) { await page.touchscreen.tap(E.x, E.y); await sleep(500); const home = await page.evaluate(() => !S.r && !document.body.classList.contains('livefull') && !document.getElementById('home').hidden); say(home, `${vn}: the way back returns to the game list with everything in place`); }
    }
  }
  /* ---- Lane dash ---- */
  if (want('lanes')) {
    await page.goto(process.argv[2]); await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
    await page.waitForFunction(() => typeof S !== 'undefined' && S);
    await page.evaluate(() => { const g = 'lanes'; if (!S.scores[g]) { S.scores[g] = { d: 0, w: {} }; S.rounds[g] = 0; } act({ t: 'pick', game: g }); });
    await sleep(900); await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
    await sleep(3600);
    const C = await mid('.ld-cv'), road = C && await page.evaluate(() => (document.querySelector('.ld-cv').dataset.road || '').split(',').map(Number));
    say(!!C && road && road.length === 2 && road[1] > 0, `${vn}, lane dash: the road is on the screen`);
    if (C && road && road[1] > 0) {
      const lane = () => page.evaluate(() => S.r.pos[me].l), laneX = k => C.l + road[0] + road[1] * (k + 0.5) / 3, y = C.t + C.h * 0.5;
      if (w < 560) say(road[1] / C.w >= 0.42, `${vn}, lane dash: your own road takes most of a narrow screen`, `${Math.round(road[1] / C.w * 100)}% of the width`);
      say(road[1] / 3 >= 44, `${vn}, lane dash: each lane is wide enough for a thumb`, `${Math.round(road[1] / 3)}px`);
      const got = [];
      const ay = C.t + C.h * 0.93;                                   // where the arrows are drawn
      for (const k of [2, 0, 0, 0, 2, 2]) { await down(1, laneX(k), ay); await sleep(40); await up(1); await sleep(520); got.push(await lane()); }
      say(got.join('') === '210012', `${vn}, lane dash: the arrows on your road work all race: right of the car moves one lane right, left one lane left`, `tapped right, left, left, left, right, right from the middle lane: got ${got.join(' ')} (want 2 1 0 0 1 2)`);
      await down(1, C.l + C.w * 0.8, C.t + C.h * 0.3); await move(1, C.l + C.w * 0.8 - 40, C.t + C.h * 0.3); await sleep(520); const s1 = await lane();
      await move(1, C.l + C.w * 0.8 - 80, C.t + C.h * 0.3); await sleep(520); const s2 = await lane(); await move(1, C.l + C.w * 0.8 - 40, C.t + C.h * 0.3); await sleep(520); const s3 = await lane(); await allUp(); await sleep(300);
      say(s1 === 1 && s2 === 0 && s3 === 1 && await lane() === 1, `${vn}, lane dash: swiping anywhere moves one lane at a time, and lifting the thumb does nothing more`, `2 → ${s1} → ${s2} → ${s3}`);
      const fails = [...new Set(await page.evaluate(pageAudit, true))];
      say(!fails.length, `${vn}, lane dash: the screen is in order while racing`, fails.join(' | '));
    }
  }
  await ctx.close();
}
for (const l of out) console.log(l);
for (const e of [...new Set(errs)]) console.log('FAIL script error: ' + e);
console.log(`${out.length} lines of checks`);
await b.close();
process.exit(out.some(l => /FAIL/.test(l)) || errs.length ? 1 : 0);
