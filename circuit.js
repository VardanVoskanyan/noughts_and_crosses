'use strict';
/* Circuit: a top-down lap race. Every browser drives its own car with the same physics and tells the others where it is;
   the host only keeps the finishing times. Loaded after arcade.js, which owns the canvas, the clock and the countdown. */

const CT_DT = 1 / 120, CT_SEND = 80, CT_ROAD = 36, CT_GRASS = 34, CT_PAD = 130, CT_Q = 1.25;
const CT_CARS = {
  agile: { label: 'Agile', note: 'Grips and turns best', vmax: 312, acc: 300, grip: 610, turn: 3.5 },
  even:  { label: 'Balanced', note: 'A bit of everything', vmax: 336, acc: 282, grip: 530, turn: 3.15 },
  fast:  { label: 'Fast', note: 'Top speed, needs early braking', vmax: 366, acc: 262, grip: 455, turn: 2.9 },
};
// Each track is a closed loop through these points, in a world CT_W by CT_H units.
const CT_W = 1600, CT_H = 1100;
const CT_TRACKS = {
  harbour:  [[220, 190], [600, 130], [1000, 170], [1360, 150], [1470, 380], [1270, 520], [1430, 700], [1380, 930], [1080, 970], [900, 780], [700, 950], [420, 980], [190, 880], [220, 690], [570, 560], [340, 350], [140, 330]],
  hairpins: [[170, 210], [520, 130], [840, 190], [800, 440], [1010, 500], [1200, 320], [1080, 130], [1420, 170], [1480, 520], [1200, 660], [1440, 860], [1200, 990], [960, 790], [740, 970], [440, 930], [600, 680], [410, 560], [215, 870], [60, 480]],
  speedway: [[260, 260], [700, 150], [1100, 150], [1440, 240], [1470, 540], [1210, 620], [1230, 880], [820, 970], [420, 910], [170, 710], [130, 440]],
};
let CT = null, ctCar = 'even';
const CT_TURF = '#9bcb7c';
const ctTracks = {};
const ctIn = { left: false, right: false, gas: false, brake: false, boost: false };
const ctWheel = { id: null, ox: 0, oy: 0, v: 0, r: 70 };   // the steering wheel under a thumb: v runs from -1 (full left) to 1

// The centre line as evenly spaced points, with how sharply it bends at each one.
function ctTrack(id) {
  if (ctTracks[id]) return ctTracks[id];
  const P = CT_TRACKS[id] || CT_TRACKS.harbour, m = P.length, raw = [];
  for (let i = 0; i < m; i++) {
    const a = P[(i + m - 1) % m], b = P[i], c = P[(i + 1) % m], d = P[(i + 2) % m];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t;
      raw.push({ x: 0.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3),
                 y: 0.5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3) });
    }
  }
  let len = 0;
  const cum = raw.map((p, i) => { const q = raw[(i + 1) % raw.length], at = len; len += Math.hypot(q.x - p.x, q.y - p.y); return at; });
  const n = Math.round(len / 6), pts = [];
  for (let i = 0, j = 0; i < n; i++) {
    const s = i * len / n;
    while (j < raw.length - 1 && cum[j + 1] <= s) j++;
    const p = raw[j], q = raw[(j + 1) % raw.length], seg = (j < raw.length - 1 ? cum[j + 1] : len) - cum[j], f = seg ? (s - cum[j]) / seg : 0;
    pts.push({ x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f });
  }
  const dirAt = i => { const p = pts[(i + n - 1) % n], q = pts[(i + 1) % n]; return Math.atan2(q.y - p.y, q.x - p.x); };
  const bend = pts.map((_, i) => { let d = dirAt((i + 3) % n) - dirAt((i + n - 3) % n); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d) / (6 * len / n); });
  return ctTracks[id] = { id, pts, n, len, step: len / n, bend, dirAt, img: null };
}
// The centre-line point nearest to (x, y), looking near where the car was last time.
function ctNear(T, x, y, hint) {
  let best = -1, bd = Infinity;
  const look = (i) => { const p = T.pts[i], d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; best = i; } };
  if (hint === undefined || hint < 0) for (let i = 0; i < T.n; i++) look(i);
  else for (let k = -30; k <= 30; k++) look(((hint + k) % T.n + T.n) % T.n);
  return { i: best, d: Math.sqrt(bd) };
}
function ctNewCar(T, slot, type) {
  const i = ((T.n - 10 - slot * 6) % T.n + T.n) % T.n, a = T.dirAt(i), side = (slot % 2 ? 1 : -1) * 14;
  return { x: T.pts[i].x - Math.sin(a) * side, y: T.pts[i].y + Math.cos(a) * side, a, vx: 0, vy: 0, i, lap: 0, cp: 0, boost: 0.3, slide: 0, on: true, slip: false, burn: false, type };
}

// One physics step. Tyres can only pull the car sideways so hard, so too much speed into a corner means sliding wide.
function ctStep(c, inp, T, others) {
  const K = CT_CARS[c.type] || CT_CARS.even, dt = CT_DT;
  let fx = Math.cos(c.a), fy = Math.sin(c.a), vf = c.vx * fx + c.vy * fy;
  const steer = inp.steer !== undefined ? inp.steer : (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
  c.a += steer * K.turn * Math.max(inp.gas || inp.brake ? 0.3 : 0, Math.min(1, Math.abs(vf) / 90)) / (1 + Math.abs(vf) / 420) * Math.sign(vf || 1) * dt;
  fx = Math.cos(c.a); fy = Math.sin(c.a);
  vf = c.vx * fx + c.vy * fy;
  let vl = -c.vx * fy + c.vy * fx;

  c.slip = false;                                // tucked in close behind another car: less drag
  for (const o of others) { const dx = o.x - c.x, dy = o.y - c.y, d = Math.hypot(dx, dy); if (d > 16 && d < 120 && (dx * fx + dy * fy) / d > 0.92) c.slip = true; }
  c.burn = !!inp.boost && c.boost > 0 && vf > 40;
  if (c.burn) c.boost = Math.max(0, c.boost - 0.45 * dt);
  const vmax = K.vmax * (c.on ? 1 : 0.38) * (c.burn ? 1.18 : 1) * (c.slip ? 1.06 : 1);
  if (inp.gas && vf < vmax) vf += K.acc * (c.burn ? 1.6 : 1) * (1 - Math.max(0, vf) / vmax) * dt;
  if (inp.brake) vf -= (vf > 4 ? 560 : 150) * dt;
  if (vf < -70) vf = -70;
  vf -= vf * (c.on ? 0.22 : 2.2) * dt;
  if (vf > vmax) vf -= (vf - vmax) * 2.5 * dt;

  const pull = K.grip * (c.on ? 1 : 0.55) * dt;  // the most sideways speed the tyres can take away in one step
  c.slide = Math.abs(vl);
  if (Math.abs(vl) <= pull) vl = 0; else { vl -= Math.sign(vl) * pull; vf -= Math.sign(vf) * Math.min(Math.abs(vf), Math.abs(vl) * 0.9 * dt); }
  if (c.slide > 28 && c.on && vf > 150) c.boost = Math.min(1, c.boost + 0.22 * dt);   // boost is earned by drifting and by slipstreaming
  if (c.slip && vf > 150) c.boost = Math.min(1, c.boost + 0.16 * dt);

  c.vx = fx * vf - fy * vl; c.vy = fy * vf + fx * vl;
  c.x += c.vx * dt; c.y += c.vy * dt;

  const near = ctNear(T, c.x, c.y, c.i), p = T.pts[near.i], edge = CT_ROAD + CT_GRASS;
  c.on = near.d <= CT_ROAD;
  if (near.d > edge) {                           // the barrier: back inside, and the speed into it is lost
    const nx = (c.x - p.x) / near.d, ny = (c.y - p.y) / near.d, out = c.vx * nx + c.vy * ny;
    c.x = p.x + nx * edge; c.y = p.y + ny * edge;
    if (out > 0) { c.vx -= nx * out * 1.3; c.vy -= ny * out * 1.3; }
    if (out > 45) { c.vx *= 0.72; c.vy *= 0.72; c.hit = 0.25; }                // a real knock costs speed; scraping along the wall hardly does
    else { c.vx *= 0.997; c.vy *= 0.997; }
  }
  c.hit = Math.max(0, (c.hit || 0) - dt);
  const was = c.i / T.n, f = near.i / T.n;
  c.i = near.i;
  if (c.cp === 0 && f > 0.3 && f < 0.45) c.cp = 1; else if (c.cp === 1 && f > 0.6 && f < 0.75) c.cp = 2;
  if (was > 0.9 && f < 0.1 && c.cp === 2) { c.lap++; c.cp = 0; return true; }   // across the line, having been all the way round
  return false;
}

// Milo drives the same car and physics: aim at a point further up the road, and slow down for what is coming.
function ctWant(c, T) {
  const K = CT_CARS[c.type] || CT_CARS.even;
  let want = K.vmax;
  for (let k = 0; k < 45; k++) {                 // every bend within braking distance sets a speed limit for now
    const b = T.bend[(c.i + k) % T.n], vCorner = b > 0.0008 ? Math.sqrt(K.grip * 0.8 / b) : K.vmax, dist = k * T.step;
    want = Math.min(want, Math.sqrt(vCorner * vCorner + 2 * 430 * dist));
  }
  return want;
}
function ctBotInput(c, T, pace) {
  const K = CT_CARS[c.type] || CT_CARS.even, vf = Math.hypot(c.vx, c.vy), ahead = T.pts[(c.i + 9 + Math.round(vf / 40)) % T.n];
  let d = Math.atan2(ahead.y - c.y, ahead.x - c.x) - c.a;
  while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  const want = ctWant(c, T) * (pace || 0.93);
  return { left: d < -0.04, right: d > 0.04, gas: vf < want, brake: vf > want + 14, boost: c.boost > 0.5 && want >= K.vmax * 0.9 };
}

function ctReset(r, fresh) {
  const T = ctTrack(r.track), now = performance.now(), mine = r.players.indexOf(me);
  CT = { key: liveKey(r), T, t0: fresh ? now + COUNT_MS : now - 1e5, said: 4, me: mine, ctl: fresh && mine >= 0, car: mine >= 0 ? ctNewCar(T, mine, ctCar) : null,
         steps: 0, done: false, fin: 0, laps: [], lapAt: 0, last: 0, acc: 0, sent: 0, gh: {}, bot: null, botSteps: 0 };
  ctWheel.id = null; ctWheel.v = 0;
  const bi = r.players.indexOf(BOT_ID);
  if (fresh && isHost && soloMode && bi >= 0) CT.bot = ctNewCar(T, bi, 'even');
}
function ctEmit(msg) { if (isHost) hostLive(me, msg); else send(msg); }
function ctGhost(d) {
  if (!CT) return;
  const g = CT.gh[d.p], now = performance.now();
  CT.gh[d.p] = { x: d.x, y: d.y, a: d.f / 100, lap: d.l | 0, i: d.i | 0, type: d.c, t: now, px: g ? g.x : d.x, py: g ? g.y : d.y, pa: g ? g.a : d.f / 100, pt: g ? g.t : now - CT_SEND };
}
// Where a rival's car is drawn right now: between its last two reports, running a little behind.
function ctGhostNow(g, now) {
  const span = Math.max(40, g.t - g.pt), f = Math.max(0, Math.min(1.4, (now - g.t) / span));
  let da = g.a - g.pa; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  return { x: g.px + (g.x - g.px) * f, y: g.py + (g.y - g.py) * f, a: g.pa + da * f };
}
function ctTick(r, now) {
  const c = CT;
  if (now < c.t0 || r.over) { c.last = Math.max(now, c.t0); return; }
  if (!c.last || c.last < c.t0) c.last = c.t0;
  let acc = c.acc + Math.min(0.1, (now - c.last) / 1000);
  c.last = now;
  const others = Object.entries(c.gh).filter(([pi]) => Number(pi) !== c.me).map(([, g]) => g);
  let inp = coarse() ? { ...ctIn, gas: ctIn.gas || !ctIn.brake } : ctIn;        // on a touch screen the car pulls away by itself: one thumb steers, the other brakes
  const touch = coarse();
  while (acc >= CT_DT) {
    acc -= CT_DT;
    if (c.ctl && c.car && !c.done) {
      c.steps++;
      if (touch) {
        const k = c.car, wheel = ctWheel.id !== null, tgt = wheel ? ctWheel.v : (ctIn.right ? 1 : 0) - (ctIn.left ? 1 : 0), cur = c.st || 0;
        if (wheel) c.st = cur + (tgt - cur) * 0.2;                              // the wheel: as much lock as the thumb has moved
        else if (tgt && Math.sign(cur) !== tgt) c.st = tgt * 0.4;               // a tap is a nudge, a hold is full lock
        else { const rate = (tgt ? 4.5 : 10) * CT_DT; c.st = cur + Math.max(-rate, Math.min(rate, tgt - cur)); }
        const v = Math.hypot(k.vx, k.vy), lim = ctWant(k, c.T) * 0.94, ahead = c.T.pts[(k.i + 9 + Math.round(v / 40)) % c.T.n];
        let aim = Math.atan2(ahead.y - k.y, ahead.x - k.x) - k.a; while (aim > Math.PI) aim -= 2 * Math.PI; while (aim < -Math.PI) aim += 2 * Math.PI;
        const help = Math.max(-1, Math.min(1, aim * 2.4)) * (Math.abs(tgt) > 0.1 ? 0.4 : k.on ? 0.8 : 1);   // the car leans towards the road by itself; thumbs do the rest
        const go = ctIn.gas && !ctIn.brake;                                     // the pedal is yours; while it is down the car eases off for the bends and leans towards the road
        inp = { ...inp, steer: Math.max(-1, Math.min(1, c.st + (go ? help : 0))), gas: go && v < lim, brake: ctIn.brake || (go && v > lim + 26) };
      }
      { const k = c.car, slow = Math.hypot(k.vx, k.vy) < 22, trying = inp.gas || inp.brake;      // stuck off the road while trying to drive: back on it, facing the right way
        c.stuck = !k.on && slow && trying ? (c.stuck || 0) + CT_DT : 0;
        if (c.stuck > 1.4) { const p = c.T.pts[k.i], q = c.T.pts[(k.i + 3) % c.T.n]; k.x = p.x; k.y = p.y; k.a = Math.atan2(q.y - p.y, q.x - p.x); k.vx = k.vy = 0; k.on = true; c.camA = undefined; c.stuck = 0; c.rescued = now; beep([523, 659], 0.05); } }
      if (ctStep(c.car, inp, c.T, others)) {
        const t = Math.round(c.steps * CT_DT * 1000);
        c.laps.push(t - c.lapAt); c.lapAt = t; beep([784, 1047], 0.06);
        if (c.car.lap >= r.laps) { c.done = true; c.fin = t; beep([659, 784, 1047], 0.09); ctEmit({ t: 'lv', a: 'fin', ms: t }); }
      }
    } else if (c.car && c.done) { ctStep(c.car, { brake: true }, c.T, []); }
    if (c.bot && r.fin[BOT_ID] === undefined) {
      c.botSteps++;
      if (ctStep(c.bot, ctBotInput(c.bot, c.T, 0.85), c.T, c.car ? [c.car] : []) && c.bot.lap >= r.laps) { r.fin[BOT_ID] = Math.round(c.botSteps * CT_DT * 1000); push(); raceCheckEnd(r); }
    }
  }
  c.acc = acc;
  { const sig = (c.car ? c.car.lap : 0) + ':' + Object.values(c.gh).map(g => g.lap).join(','); if (sig !== c.lapSig) { c.lapSig = sig; renderSeats(); } }
  if (c.bot) { const b = c.bot, pi = r.players.indexOf(BOT_ID); c.gh[pi] = { x: b.x, y: b.y, a: b.a, lap: b.lap, i: b.i, type: b.type, t: now, px: b.x, py: b.y, pa: b.a, pt: now - 16 }; }
  if (c.ctl && c.car && now - c.sent > CT_SEND) { c.sent = now; ctEmit({ t: 'lv', a: 'pos', x: Math.round(c.car.x * 10) / 10, y: Math.round(c.car.y * 10) / 10, f: Math.round(c.car.a * 100), l: c.car.lap, i: c.car.i, c: c.car.type }); }
}

/* drawing */
const CT_TILE = 760, CT_LAP = 2;
function ctPaintTrack(T) {
  const W = CT_W + 2 * CT_PAD, H = CT_H + 2 * CT_PAD, tiles = [];
  for (let ty = 0; ty * CT_TILE < H; ty++) for (let tx = 0; tx * CT_TILE < W; tx++) {
    const x = -CT_PAD + tx * CT_TILE - CT_LAP, y = -CT_PAD + ty * CT_TILE - CT_LAP, w = Math.min(CT_TILE, W - tx * CT_TILE) + 2 * CT_LAP, h = Math.min(CT_TILE, H - ty * CT_TILE) + 2 * CT_LAP;
    const cv = document.createElement('canvas'); cv.width = Math.ceil(w * CT_Q); cv.height = Math.ceil(h * CT_Q);
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.scale(CT_Q, CT_Q); g.translate(-x - CT_PAD, -y - CT_PAD);
    ctPaintPart(T, g);
    tiles.push({ cv, g, x, y, w: cv.width / CT_Q, h: cv.height / CT_Q });
  }
  T.img = tiles; T.cols = LC.soft + LC.ink; T.seen = performance.now();
}
// true while every piece still holds its picture (the middle of each is always painted)
function ctTrackOk(T) { try { return T.img.every(t => t.g.getImageData(t.cv.width >> 1, t.cv.height >> 1, 1, 1).data[3] > 0); } catch (e) { return false; } }
function ctPaintPart(T, g) {
  const W = CT_W + 2 * CT_PAD, H = CT_H + 2 * CT_PAD;
  g.translate(CT_PAD, CT_PAD);
  let sd = 7 + T.n;
  const rnd = () => (sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, edge0 = CT_ROAD + CT_GRASS;
  g.fillStyle = CT_TURF; g.fillRect(-CT_PAD, -CT_PAD, W, H);
  for (let k = 0; k < 260; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,.07)' : 'rgba(30,80,30,.07)'; g.beginPath(); g.ellipse(-CT_PAD + rnd() * W, -CT_PAD + rnd() * H, 30 + rnd() * 70, 18 + rnd() * 40, rnd() * 3, 0, 7); g.fill(); }
  const free = (x, y, m) => ctNear(T, x, y).d > edge0 + m;
  for (let k = 0; k < 16; k++) {                                                                           // ponds, sheds and stands well away from the road
    const x = -CT_PAD + 40 + rnd() * (W - 80), y = -CT_PAD + 40 + rnd() * (H - 80), a = rnd() * 3.14;
    if (!free(x, y, 70)) continue;
    g.save(); g.translate(x, y); g.rotate(a);
    if (k % 3 === 0) { g.fillStyle = '#7fc3e6'; g.beginPath(); g.ellipse(0, 0, 44, 28, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 3; g.stroke(); }
    else { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(-27, -15, 60, 38); g.fillStyle = ['#e8b6a2', '#c9d3e6', '#f0dca6'][k % 3]; g.fillRect(-30, -19, 60, 38); g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(-30, -1, 60, 2); }
    g.restore();
  }
  for (let k = 0; k < 420; k++) {                                                                          // trees
    const x = -CT_PAD + rnd() * W, y = -CT_PAD + rnd() * H, q = 9 + rnd() * 9;
    if (!free(x, y, 22)) continue;
    g.fillStyle = 'rgba(0,0,0,.16)'; g.beginPath(); g.arc(x + 5, y + 6, q, 0, 7); g.fill();
    g.fillStyle = k % 4 ? '#3f8f4c' : '#5a9f4a'; g.beginPath(); g.arc(x, y, q, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.arc(x - q * 0.25, y - q * 0.25, q * 0.55, 0, 7); g.fill();
  }
  const path = () => { g.beginPath(); T.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); };
  g.lineJoin = g.lineCap = 'round';
  path(); g.strokeStyle = '#2b2f3a'; g.lineWidth = 2 * (CT_ROAD + CT_GRASS) + 12; g.stroke();              // barrier: a wall of tyres
  path(); g.strokeStyle = '#f4f4f6'; g.lineWidth = 2 * (CT_ROAD + CT_GRASS) + 12; g.setLineDash([10, 22]); g.lineCap = 'butt'; g.stroke(); g.setLineDash([]); g.lineCap = 'round';
  path(); g.strokeStyle = '#e3d5a4'; g.lineWidth = 2 * (CT_ROAD + CT_GRASS); g.stroke();                   // run-off: gravel
  path(); g.strokeStyle = 'rgba(120,96,40,.16)'; g.lineWidth = 2 * (CT_ROAD + CT_GRASS) - 14; g.setLineDash([3, 9]); g.stroke(); g.setLineDash([]);
  path(); g.strokeStyle = '#e3d5a4'; g.lineWidth = 2 * CT_ROAD + 30; g.stroke();
  path(); g.strokeStyle = '#fff'; g.lineWidth = 2 * CT_ROAD + 8; g.stroke();                               // kerb
  g.lineCap = 'butt'; path(); g.strokeStyle = '#d9473c'; g.lineWidth = 2 * CT_ROAD + 8; g.setLineDash([14, 14]); g.stroke(); g.setLineDash([]); g.lineCap = 'round';
  path(); g.strokeStyle = '#484c55'; g.lineWidth = 2 * CT_ROAD; g.stroke();                                // road
  path(); g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = CT_ROAD * 0.9; g.stroke();                // the racing line, worn lighter
  path(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.setLineDash([12, 18]); g.stroke(); g.setLineDash([]);
  const s = T.pts[0], a = T.dirAt(0);                                                                      // the start and finish line
  g.save(); g.translate(s.x, s.y); g.rotate(a);
  for (let k = 0; k < 12; k++) for (let j = 0; j < 2; j++) { g.fillStyle = (k + j) % 2 ? '#fff' : '#16182c'; g.fillRect(j * 6 - 6, -CT_ROAD + k * 6, 6, 6); }
  g.restore();
}
function ctDrawCar(ctx, x, y, a, col, alpha, K) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(0,0,0,.25)'; rr(ctx, -12, -6, 26, 15, 4); ctx.fill();
  ctx.fillStyle = '#16182c'; for (const [wx, wy] of [[-9, -9], [5, -9], [-9, 6], [5, 6]]) ctx.fillRect(wx, wy, 7, 3);
  ctx.fillStyle = col; rr(ctx, -13, -7.5, 26, 15, 5); ctx.fill();
  ctx.strokeStyle = '#16182c'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#16182c'; rr(ctx, K === 'fast' ? 0 : -1, -5, K === 'agile' ? 6 : 7, 10, 2.5); ctx.fill();
  ctx.restore();
}
function ctDraw(r, ctx, W, H, now) {
  const c = CT, T = c.T;
  if (!T.img || T.cols !== LC.soft + LC.ink) ctPaintTrack(T);
  else if (now - T.seen > 1500) { T.seen = now; if (!ctTrackOk(T)) ctPaintTrack(T); }
  const ghosts = r.players.map((p, pi) => (pi === c.me || !c.gh[pi] ? null : { pi, p, g: c.gh[pi], at: ctGhostNow(c.gh[pi], now) })).filter(Boolean);
  const lead = ghosts.slice().sort((a, b) => b.g.lap * T.n + b.g.i - (a.g.lap * T.n + a.g.i))[0];
  const f = c.car ? { x: c.car.x + c.car.vx * 0.3, y: c.car.y + c.car.vy * 0.3 } : lead ? lead.at : T.pts[0];
  const chase = coarse() && !!c.car;              // on a touch screen the camera sits behind the car, so left is always left
  if (chase) { const z = 1 + 0.3 * Math.min(1, Math.hypot(c.car.vx, c.car.vy) / 330); c.zoom = c.zoom ? c.zoom + (z - c.zoom) * 0.04 : 1; }
  const s = chase ? (W < H ? W / 400 : Math.min(W / 760, H / 330)) / c.zoom : Math.min(W / (W < 560 ? 560 : 1050), H / 430);
  if (chase) { let d = c.car.a - (c.camA === undefined ? c.car.a : c.camA); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; c.camA = (c.camA === undefined ? c.car.a : c.camA) + d * 0.1; }
  const cx = W / 2, cy = chase ? H * (W < H ? 0.7 : 0.7) : H / 2, rot = chase ? -c.camA - Math.PI / 2 : 0, cr = Math.cos(rot), sr = Math.sin(rot);
  const fo = chase ? c.car : f, toScreen = (x, y) => { const dx = (x - fo.x) * s, dy = (y - fo.y) * s; return [cx + dx * cr - dy * sr, cy + dx * sr + dy * cr]; };
  ctx.fillStyle = CT_TURF; ctx.fillRect(0, 0, W, H);
  ctx.save();
  if (c.car && c.car.hit > 0) ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
  ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(s, s); ctx.translate(-fo.x, -fo.y);
  for (const t of T.img) ctx.drawImage(t.cv, t.x, t.y, t.w, t.h);
  for (const o of ghosts) ctDrawCar(ctx, o.at.x, o.at.y, o.at.a, pcol(o.pi), c.me >= 0 ? 0.8 : 1, o.g.type);
  if (c.car) {
    const k = c.car;
    if (k.slide > 28 && k.on) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.arc(k.x - Math.cos(k.a) * 14, k.y - Math.sin(k.a) * 14, 5 + Math.random() * 4, 0, 7); ctx.fill(); }
    if (k.burn) { ctx.fillStyle = LC.near; ctx.beginPath(); ctx.arc(k.x - Math.cos(k.a) * 17, k.y - Math.sin(k.a) * 17, 4 + Math.random() * 3, 0, 7); ctx.fill(); }
    ctDrawCar(ctx, k.x, k.y, k.a, pcol(c.me), 1, k.type);
  }
  ctx.restore();
  for (const o of ghosts) { const q = toScreen(o.at.x, o.at.y); liveText(ctx, nameOf(o.p), q[0], q[1] - 20 * s - 6, 12, pcol(o.pi), 0.95); }

  const mw = Math.min(150, W * 0.3), ms = mw / CT_W, mx = W - mw - 10, my = 10;                           // the whole track, small
  ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = LC.solid; rr(ctx, mx - 6, my - 6, mw + 12, CT_H * ms + 12, 9); ctx.fill(); ctx.globalAlpha = 1;
  ctx.strokeStyle = LC.muted; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.beginPath();
  for (let i = 0; i < T.n; i += 3) { const p = T.pts[i]; if (i) ctx.lineTo(mx + p.x * ms, my + p.y * ms); else ctx.moveTo(mx + p.x * ms, my + p.y * ms); }
  ctx.closePath(); ctx.stroke();
  for (const o of ghosts) { ctx.fillStyle = pcol(o.pi); ctx.beginPath(); ctx.arc(mx + o.at.x * ms, my + o.at.y * ms, 3.5, 0, 7); ctx.fill(); }
  if (c.car) { ctx.fillStyle = pcol(c.me); ctx.strokeStyle = LC.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(mx + c.car.x * ms, my + c.car.y * ms, 4.5, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.restore();

  if (c.car) {
    const k = c.car, t = c.done ? c.fin : Math.max(0, c.steps * CT_DT * 1000), mine = k.lap * T.n + k.i + (k.lap === 0 && k.cp === 0 && k.i > T.n * 0.8 ? -T.n : 0);
    const place = 1 + ghosts.filter(o => r.fin[o.p] !== undefined || o.g.lap * T.n + o.g.i + (o.g.lap === 0 && o.g.i > T.n * 0.8 ? -T.n : 0) > mine).length;
    liveText(ctx, `Lap ${Math.min(r.laps, k.lap + 1)}/${r.laps}`, 14 + LV.inset, 22, 17, LC.ink, 1, 'left');
    liveText(ctx, `${['1st', '2nd', '3rd', '4th'][place - 1]} · ${(t / 1000).toFixed(1)} s`, 14 + LV.inset, 46, 14, LC.ink, 1, 'left');
    if (c.laps.length) liveText(ctx, `Best lap ${(Math.min(...c.laps) / 1000).toFixed(2)}`, 14 + LV.inset, 68, 12, LC.muted, 1, 'left');
    const gx0 = LV.over ? W / 2 - 92 : 14, tall = LV.over && W < H, lift = tall ? Math.min(96, Math.max(64, W * 0.19)) + 34 : 0, note = H - (LV.over || W < 480 ? 50 : 22) - lift;          // the speed and the boost bar sit between the thumbs
    const sx = LV.over ? 14 + LV.inset : gx0, sy = LV.over ? (c.laps.length ? 96 : 74) : H - 20 - lift, big = LV.over ? 17 : 24, bx = sx + (LV.over ? 46 : 56), bwid = LV.over ? 84 : 110;
    liveText(ctx, `${Math.round(Math.hypot(k.vx, k.vy) * 0.62)}`, sx, sy, big, k.on ? LC.ink : LC.warn, 1, 'left');
    ctx.fillStyle = LC.solid; ctx.globalAlpha = 0.85; rr(ctx, bx, sy - 8, bwid, 14, 7); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = k.burn ? LC.warn : LC.near; rr(ctx, bx + 2, sy - 6, (bwid - 4) * k.boost, 10, 5); ctx.fill();
    if (k.slip) liveText(ctx, 'Slipstream', W / 2, note, 13, LC.near);
    else if (!k.on && !c.done) liveText(ctx, 'Off the track', W / 2, chase ? cy + 34 * s + 8 : note, 13, LC.warn);
  }
  if (chase && c.ctl && !c.done && !r.over) {                           // the steering wheel: it waits in the corner, and comes to wherever the thumb lands
    const on = ctWheel.id !== null, R = Math.max(44, Math.min(62, Math.min(W, H) * 0.15)), ox = on ? ctWheel.ox : 26 + R, oy = on ? ctWheel.oy : H - 30 - R, a = (on ? ctWheel.v : 0) * 1.5;
    ctWheel.r = R * 1.25;
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(a); ctx.globalAlpha = on ? 0.85 : 0.55; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = R * 0.3; ctx.beginPath(); ctx.arc(0, 0, R * 0.84, 0, 7); ctx.stroke();
    ctx.strokeStyle = '#1b1d2e'; ctx.lineWidth = R * 0.2; ctx.beginPath(); ctx.arc(0, 0, R * 0.84, 0, 7); ctx.stroke();
    ctx.lineWidth = R * 0.16; for (const q of [Math.PI, 0, Math.PI / 2]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(q) * R * 0.8, Math.sin(q) * R * 0.8); ctx.stroke(); }
    ctx.fillStyle = '#1b1d2e'; ctx.beginPath(); ctx.arc(0, 0, R * 0.26, 0, 7); ctx.fill();
    ctx.fillStyle = pcol(c.me); ctx.fillRect(-R * 0.07, -R * 0.94, R * 0.14, R * 0.2);
    ctx.restore();
    if (!on && c.steps < 120 * 6) { ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = '#fff'; for (const s of [-1, 1]) { const x = ox + s * (R + 16); ctx.beginPath(); ctx.moveTo(x + s * 9, oy); ctx.lineTo(x - s * 5, oy - 9); ctx.lineTo(x - s * 5, oy + 9); ctx.fill(); } ctx.restore(); }
  }
  if (c.done && !r.over) liveText(ctx, `Finished · ${secs(c.fin)}`, W / 2, H * 0.4, Math.max(18, W * 0.05), LC.ink);
  liveCount(ctx, c, W, H, now);
}

function ctStatus(r) {
  const playing = inRound(me);
  const order = r.players.slice().sort((a, b) => (r.fin[a] === undefined ? Infinity : r.fin[a]) - (r.fin[b] === undefined ? Infinity : r.fin[b]));
  const times = order.map(p => `${who(p)} ${r.fin[p] === undefined ? (r.over ? 'did not finish' : 'still racing') : secs(r.fin[p])}`).join(' · ');
  if (r.over) return overSt(r, times, 'race', 'Race again');
  const hint = coarse() ? 'Put a thumb on the picture and slide it left and right: that is your steering wheel. Hold Gas to drive; the car eases off for the bends by itself.' : 'Arrows or WASD to drive, Space to boost. Brake before the bends.';
  if (r.phase === 'count') return { status: 'Pick your car and get ready…', detail: playing ? hint : '', tone: playing ? 'mine' : '' };
  if (playing && r.fin[me] !== undefined) return { status: `You finished in ${secs(r.fin[me])}`, detail: times, tone: 'good' };
  if (r.dl) return { status: `${listNames(order.filter(p => r.fin[p] !== undefined))} finished: ${dlLeft(r)} seconds left`, detail: times, tone: playing ? 'mine' : '' };
  return { status: playing ? `${r.laps} laps: stay on the road` : 'Race in progress', detail: playing ? 'Drifting and slipstreaming fill the boost bar.' : times, tone: playing ? 'mine' : '', quiet: playing };
}
function ctSub(r, s) {
  if (r.fin[s.id] !== undefined) return secs(r.fin[s.id]);
  if (r.over) return 'did not finish';
  const pi = r.players.indexOf(s.id), lap = CT ? (pi === CT.me && CT.car ? CT.car.lap : CT.gh[pi] ? CT.gh[pi].lap : 0) : 0;
  return r.phase === 'run' ? `lap ${Math.min(r.laps, lap + 1)} of ${r.laps}` : 'on the grid';
}
function ctButtons(r) {
  const playing = inRound(me) && !r.over;
  $('ctBtns').hidden = !(playing && r.phase !== 'count');
  $('ctCars').hidden = !(playing && r.phase === 'count');
  for (const b of document.querySelectorAll('#ctCars button')) { const on = b.dataset.car === ctCar; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
}

/* controls */
{
  const keys = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'gas', w: 'gas', ArrowDown: 'brake', s: 'brake', ' ': 'boost', Shift: 'boost' };
  const live = () => { const r = S && S.r; return !!r && r.kind === 'circuit' && !r.over; };
  const set = (e, on) => {
    if (!live() || e.metaKey || e.ctrlKey || e.altKey || (e.target.closest && e.target.closest('input, textarea, dialog'))) return;
    const k = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!k) return;
    e.preventDefault(); ctIn[k] = on;
  };
  addEventListener('keydown', e => set(e, true));
  addEventListener('keyup', e => set(e, false));
  addEventListener('blur', () => { for (const k in ctIn) ctIn[k] = false; });
  for (const b of document.querySelectorAll('#ctBtns button')) {
    const k = b.dataset.in, off = () => { ctIn[k] = false; b.classList.remove('down'); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} ctIn[k] = true; b.classList.add('down'); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, off);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  const cv = $('live');                                                 // the wheel: any thumb on the picture, slid sideways
  cv.addEventListener('pointerdown', e => {
    if (!live() || e.pointerType === 'mouse' || !CT || !CT.car || !CT.ctl || ctWheel.id !== null) return;
    const box = cv.getBoundingClientRect();
    ctWheel.id = e.pointerId; ctWheel.ox = e.clientX - box.left; ctWheel.oy = e.clientY - box.top; ctWheel.v = 0;
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId !== ctWheel.id) return;
    const box = cv.getBoundingClientRect(), v = (e.clientX - box.left - ctWheel.ox) / ctWheel.r;
    ctWheel.v = Math.abs(v) < 0.06 ? 0 : Math.max(-1, Math.min(1, v));
  });
  for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, e => { if (e.pointerId === ctWheel.id) { ctWheel.id = null; ctWheel.v = 0; } });
  $('ctCars').addEventListener('click', e => {
    const b = e.target.closest('button'), r = S && S.r;
    if (!b || !r || r.kind !== 'circuit' || r.phase !== 'count' || !CT || !CT.car) return;
    ctCar = b.dataset.car; CT.car.type = ctCar; ctButtons(r);
  });
}
