'use strict';
/* Skyway: a 3D obstacle course in the sky, raced by everyone at once. Each browser runs its own runner and tells the
   others where it is; the host keeps the finishing times. Drawn with plain WebGL boxes, behind the usual 2D canvas,
   which carries the text. Loaded after arcade.js. */

const OB_DT = 1 / 120, OB_SEND = 80, OB_SPEED = 7, OB_JUMP = 11, OB_G = 28, OB_HW = 0.4, OB_HH = 0.8;
let OB = null;
const obCourses = {};
const obIn = { x: 0, z: 0, jump: false, hold: false };
const obKeys = {};
const obCam = { yaw: 0, pitch: 0.42 };

/* ---------- the course ---------- */
// The same seed builds the same course on every screen. Boxes are { x, y, z (centre), w, h, d, type, mv }.
function obCourse(seed, sections) {
  const key = seed + ':' + sections;
  if (obCourses[key]) return obCourses[key];
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const R = (lo, hi) => lo + rnd() * (hi - lo), pick = arr => arr[Math.floor(rnd() * arr.length)];
  const boxes = [], spins = [], path = [];
  let cx = 0, cy = 0, cz = 0, sec = 0, kindNow = '';   // the middle of the far edge of the last platform, at its top
  const box = (x, y, z, w, h, d, type, mv) => { const b = { x, y: y - h / 2, z, w, h, d, type: type || 'solid', mv: mv || null, sec, kind: kindNow, gone: -1 }; boxes.push(b); return b; };
  // a platform whose near edge starts `gap` after the last one, `dx` to the side and `dy` up
  const plat = (gap, dx, dy, w, d, type, mv) => { cx += dx; cy += dy; const b = box(cx, cy, cz + gap + d / 2, w, 1, d, type, mv); cz += gap + d; if (d > 5) path.push([cx, cy, cz - d + 0.8]); path.push([cx, cy, cz - d / 2]); if (d > 5) path.push([cx, cy, cz - 0.8]); return b; };
  const side = () => Math.max(-9, Math.min(9, cx + R(-2.6, 2.6))) - cx;

  const kinds = {
    hops() { const n = 5 + Math.floor(rnd() * 3); for (let i = 0; i < n; i++) plat(R(2, 3.1), side(), R(-0.6, 0.8), R(2.8, 3.6), R(2.8, 3.6)); },
    beams() {
      for (let i = 0; i < 2; i++) {
        const len = R(9, 12), b = plat(i ? 1.9 : 1.6, i ? pick([-1.3, 1.3]) : 0, 0, 1.7, len);
        box(b.x, b.y + b.h / 2 + 0.5, b.z - len / 2 + len * R(0.4, 0.62), 1.7, 0.5, 0.7, 'lava');
      }
    },
    movers() { for (let i = 0; i < 4; i++) { const d = 2.8; plat(R(2.2, 3), 0, 0, 3, d, 'solid', { ax: i % 2 ? 'x' : pick(['x', 'x', 'z']), amp: R(2.2, 3.4), per: R(2.8, 4), ph: rnd() * 6.28 }); if (boxes[boxes.length - 1].mv.ax === 'z') { boxes[boxes.length - 1].mv.amp = 1.2; } } },
    spinner() {
      for (let i = 0, n = 1 + Math.floor(rnd() * 2); i < n; i++) {
        const b = plat(i ? 2.6 : 1.8, 0, 0, 9, 9);
        spins.push({ x: b.x, y: b.y + b.h / 2 + 0.45, z: b.z, len: 8.4, per: (i === 1 ? R(4, 4.8) : R(2.6, 3.4)) * (rnd() < 0.5 ? 1 : -1), ph: rnd() * 6.28, two: i === 1 });
      }
    },
    vanish() {
      const rows = 5 + Math.floor(rnd() * 3), z0 = cz + 1.6;
      let col = 1;
      for (let i = 0; i < rows; i++) {
        for (let k = 0; k < 3; k++) box(cx + (k - 1) * 2.3, cy, z0 + i * 2.3 + 1, 2, 0.5, 2, 'vanish');
        col = Math.max(0, Math.min(2, col + pick([-1, 0, 1]))); path.push([cx + (col - 1) * 2.3, cy, z0 + i * 2.3 + 1]);
      }
      cz = z0 + rows * 2.3 - 0.3;
    },
    lava() {
      const len = R(22, 28), b = plat(1.8, 0, 0, 6, len);
      for (let z = 4; z < len - 4; z += R(7.5, 9)) {
        if (rnd() < 0.6) box(b.x, b.y + b.h / 2 + 0.3, b.z - len / 2 + z, 6, 0.3, R(1.1, 1.9), 'lava');
        else box(b.x, b.y + b.h / 2 + 0.7, b.z - len / 2 + z, 2, 0.7, 1, 'lava', { ax: 'x', amp: 2, per: R(1.8, 2.6), ph: rnd() * 6.28 });
      }
    },
    climb() {
      for (let i = 0; i < 4; i++) plat(R(1.6, 2.4), side(), 1.3, 2.6, 2.6);
      plat(2.2, 0, 0, 2.4, 2.4, 'bounce');
      plat(4.2, 0, 4.2, 4.5, 6);
    },
    lift() {
      plat(2.2, 0, 2, 3, 3, 'solid', { ax: 'y', amp: 2.4, per: R(3.4, 4.4), ph: rnd() * 6.28 });
      plat(2.4, side(), 2.2, 3, 3);
      plat(2.4, 0, 2, 3, 3, 'solid', { ax: 'y', amp: 2.4, per: R(3.4, 4.4), ph: rnd() * 6.28 });
      plat(2.4, side(), 2.2, 3, 3);
    },
  };
  const names = Object.keys(kinds), checks = [];
  let lastKind = '';
  path.push([0, 0, 0]);
  checks.push(box(0, 0, 0, 8, 1, 8, 'check')); cz = 4;
  for (sec = 1; sec <= sections; sec++) {
    let k; do k = sec === 1 ? 'hops' : pick(names); while (k === lastKind);
    lastKind = k; kindNow = k; kinds[k](); kindNow = '';
    if (cy > 14) cy -= 0;                         // the course is free to climb; the camera and the fog follow
    cx += Math.max(-6, Math.min(6, -cx * 0.5));   // drift back towards the middle
    checks.push(plat(2.6, 0, 0, 6, 5, sec === sections ? 'finish' : 'check'));
  }
  boxes.forEach((b, i) => { b.i = i; b.bx = b.x; b.by = b.y; b.bz = b.z; });
  let len = 0; for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
  // scenery: islands with trees off to the sides and clouds, from a random stream of its own so the course itself is the same as ever
  let d = (seed ^ 0x9e3779b9) >>> 0;
  const dr = () => { d = (d + 0x6D2B79F5) >>> 0; let t = d; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, D = (lo, hi) => lo + dr() * (hi - lo);
  const yAt = z => { let best = boxes[0]; for (const b of boxes) if (Math.abs(b.z - z) < Math.abs(best.z - z)) best = b; return best.y; };
  const isles = [], clouds = [];
  for (let z = -24; z < cz + 60; z += D(8, 13)) { const s = dr() < 0.5 ? -1 : 1, w = D(4, 9); isles.push({ x: s * D(14, 30), y: yAt(z) + D(-10, 2.5), z, w, d: D(4, 9), trees: Array.from({ length: Math.floor(D(0, 3)) }, () => [D(-0.3, 0.3) * w, D(-0.3, 0.3) * w, D(0.8, 1.25)]) }); }
  for (let z = -40; z < cz + 110; z += D(5, 9)) clouds.push({ x: D(-46, 46), y: yAt(z) + (dr() < 0.55 ? D(7, 20) : D(-16, -7)), z, w: D(5, 12), sp: D(0.15, 0.5) });
  return obCourses[key] = { boxes, spins, path, len, checks: checks.map(b => b.i), zEnd: cz, minY: Math.min(...boxes.map(b => b.y)) - 14, isles, clouds, theme: (seed >>> 0) % 3 };
}
// Where everything that moves is at time t (seconds since the start).
function obPlace(C, t) {
  for (const b of C.boxes) {
    if (!b.mv) continue;
    const o = Math.sin(t * 6.2832 / b.mv.per + b.mv.ph) * b.mv.amp;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.x = b.bx + (b.mv.ax === 'x' ? o : 0); b.y = b.by + (b.mv.ax === 'y' ? o : 0); b.z = b.bz + (b.mv.ax === 'z' ? o : 0);
  }
}
const obSolid = (b, t) => b.type !== 'lava' && !(b.type === 'vanish' && b.gone >= 0 && t > b.gone + 0.45 && t < b.gone + 3.2);

/* ---------- the runner ---------- */
function obSpawn(C, cp) { const b = C.boxes[C.checks[cp]]; return { x: b.bx, y: b.by + b.h / 2 + OB_HH + 0.05, z: b.bz }; }
function obNewRunner(C, slot) {
  const s = obSpawn(C, 0);
  return { x: s.x + (slot % 2 ? 1.2 : -1.2), y: s.y, z: s.z - 1.5 + Math.floor(slot / 2) * 1.6, vx: 0, vy: 0, vz: 0, yaw: 0, ground: -1, coy: 0, buf: 0, stun: 0, cp: 0, falls: 0, run: 0, dead: 0 };
}
function obHit(p, b, grow, ys) {
  return Math.abs(p.x - b.x) < OB_HW + b.w / 2 + grow && Math.abs(p.y - b.y) < OB_HH + b.h / 2 + grow - (ys || 0) && Math.abs(p.z - b.z) < OB_HW + b.d / 2 + grow;
}
// One physics step. Returns 'fin' on reaching the end.
function obStep(p, inp, C, t) {
  const dt = OB_DT;
  if (p.dead > 0) { p.dead -= dt; if (p.dead <= 0) { if (p.same >= 4 && p.cp < C.checks.length - 2) { p.cp++; p.same = 0; p.lifted = true; } const s = obSpawn(C, p.cp); p.x = s.x; p.y = s.y; p.z = s.z; p.vx = p.vy = p.vz = 0; p.ground = -1; } return ''; }
  obPlace(C, t);
  const g = p.ground >= 0 ? C.boxes[p.ground] : null;
  if (g && g.mv) { p.x += g.x - g.px; p.y += g.y - g.py; p.z += g.z - g.pz; }   // carried by what it stands on

  p.stun = Math.max(0, p.stun - dt);
  let ix = inp.x, iz = inp.z; const il = Math.hypot(ix, iz);
  if (il > 1) { ix /= il; iz /= il; }
  if (p.stun > 0) ix = iz = 0;
  const grip = (p.ground >= 0 ? 60 : 32) * dt, tx = ix * OB_SPEED, tz = iz * OB_SPEED;
  if (p.stun <= 0) {
    p.vx += Math.max(-grip, Math.min(grip, tx - p.vx)); p.vz += Math.max(-grip, Math.min(grip, tz - p.vz));
  }
  if (il > 0.1) { let d = Math.atan2(ix, iz) - p.yaw; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; p.yaw += d * Math.min(1, 14 * dt); }
  p.run += Math.hypot(p.vx, p.vz) * dt;

  p.coy = p.ground >= 0 ? 0.11 : Math.max(0, p.coy - dt);
  p.buf = inp.jump ? 0.13 : Math.max(0, p.buf - dt);
  inp.jump = false;
  if (p.buf > 0 && p.coy > 0 && p.stun <= 0) { p.vy = OB_JUMP; p.buf = 0; p.coy = 0; p.ground = -1; p.jumped = true; p.rising = true; }
  if (p.rising && (p.vy <= 0 || p.ground >= 0)) p.rising = false;
  if (p.rising && !inp.hold && p.vy > 7.5) { p.vy = 7.5; p.rising = false; }   // letting go early makes a shorter hop, but a quick tap still clears an ordinary gap
  p.vy = Math.max(-30, p.vy - OB_G * dt);

  const solids = C.boxes.filter(b => Math.abs(b.z - p.z) < b.d / 2 + 3 && obSolid(b, t));
  p.x += p.vx * dt;
  for (const b of solids) if (obHit(p, b, 0, 0.06)) { p.x = b.x + Math.sign(p.x - b.x || 1) * (b.w / 2 + OB_HW); p.vx = 0; }
  p.z += p.vz * dt;
  for (const b of solids) if (obHit(p, b, 0, 0.06)) { p.z = b.z + Math.sign(p.z - b.z || 1) * (b.d / 2 + OB_HW); p.vz = 0; }
  const was = p.ground;
  p.y += p.vy * dt; p.ground = -1;
  let out = '';
  for (const b of solids) {
    if (!obHit(p, b, 0)) continue;
    if (p.y > b.y) {                             // landed on top
      p.y = b.y + b.h / 2 + OB_HH; p.ground = b.i;
      if (b.type === 'bounce') { p.vy = 19.5; p.ground = -1; p.coy = 0; p.bounced = true; }
      else { if (p.vy < -6) p.landed = true; p.vy = 0; }
      if (b.type === 'vanish' && b.gone < 0) b.gone = t;
      if (b.type === 'check' || b.type === 'finish') { const k = C.checks.indexOf(b.i); if (k > p.cp) { p.cp = k; p.checked = true; if (b.type === 'finish') out = 'fin'; } }
    } else { p.y = b.y - b.h / 2 - OB_HH; if (p.vy > 0) p.vy = 0; }
  }
  if (p.ground < 0 && was >= 0 && p.vy <= 0) {     // still resting on a platform that is going down
    const b = C.boxes[was];
    if (b.mv && b.mv.ax === 'y' && obSolid(b, t) && Math.abs(p.x - b.x) < OB_HW + b.w / 2 && Math.abs(p.z - b.z) < OB_HW + b.d / 2 && Math.abs(p.y - OB_HH - (b.y + b.h / 2)) < 0.25) { p.y = b.y + b.h / 2 + OB_HH; p.vy = 0; p.ground = was; }
  }
  for (const b of C.boxes) if (b.type === 'vanish' && b.gone >= 0 && t > b.gone + 3.2) b.gone = -1;

  for (const s of C.spins) {                     // a sweeping bar: jump it or be thrown
    if (Math.abs(s.z - p.z) > 6 || p.stun > 0.2) continue;
    for (let k = 0; k < (s.two ? 2 : 1); k++) {
      const ang = t * 6.2832 / s.per + s.ph + k * 1.5708, ux = Math.cos(ang), uz = Math.sin(ang);
      const rx = p.x - s.x, rz = p.z - s.z, along = Math.max(-s.len / 2, Math.min(s.len / 2, rx * ux + rz * uz)), dx = rx - along * ux, dz = rz - along * uz;
      if (Math.hypot(dx, dz) < OB_HW + 0.32 && p.y - OB_HH < s.y + 0.3 && p.y + OB_HH > s.y - 0.3) {
        const dir = Math.sign(s.per) * Math.sign(along || 1);
        p.vx = -uz * dir * 5 + rx * 0.6; p.vz = ux * dir * 5 + rz * 0.6; p.vy = 7; p.stun = 0.4; p.ground = -1; p.knocked = true;
      }
    }
  }
  let died = p.y < C.minY;
  for (const b of C.boxes) if (b.type === 'lava' && Math.abs(b.z - p.z) < b.d / 2 + 2 && obHit(p, b, -0.08)) died = true;
  if (died) { p.dead = 0.7; p.falls++; p.fell = true; if (p.from === p.cp) p.same = (p.same || 0) + 1; else { p.from = p.cp; p.same = 1; } }
  return out;
}

/* ---------- this browser's race ---------- */
function obReset(r, fresh) {
  const C = obCourse(r.seed, r.n), now = performance.now(), mine = r.players.indexOf(me);
  for (const b of C.boxes) b.gone = -1;
  OB = { key: liveKey(r), C, t0: fresh ? now + COUNT_MS : now - 1e5, said: 4, me: mine, ctl: fresh && mine >= 0, p: mine >= 0 ? obNewRunner(C, mine) : null,
         steps: 0, done: false, fin: 0, last: 0, acc: 0, sent: 0, gh: {}, bot: null, cam: null, note: null };
  obCam.yaw = 0; obCam.pitch = 0.42;
  const bi = r.players.indexOf(BOT_ID);
  if (fresh && isHost && soloMode && bi >= 0) OB.bot = { d: 0, pace: 3.9 + (r.seed % 7) * 0.08 };
}
function obEmit(msg) { if (isHost) hostLive(me, msg); else send(msg); }
function obGhost(d) {
  if (!OB) return;
  const g = OB.gh[d.p], now = performance.now(), n = { x: d.x, y: d.y, z: d.z, yaw: (d.f | 0) / 100, run: d.r || 0, cp: d.c | 0, t: now };
  OB.gh[d.p] = Object.assign(n, g ? { px: g.x, py: g.y, pz: g.z, pyaw: g.yaw, pt: g.t } : { px: n.x, py: n.y, pz: n.z, pyaw: n.yaw, pt: now - OB_SEND });
}
function obGhostNow(g, now) {
  const f = Math.max(0, Math.min(1.3, (now - g.t) / Math.max(40, g.t - g.pt)));
  let da = g.yaw - g.pyaw; while (da > Math.PI) da -= 6.2832; while (da < -Math.PI) da += 6.2832;
  return { x: g.px + (g.x - g.px) * f, y: g.py + (g.y - g.py) * f, z: g.pz + (g.z - g.pz) * f, yaw: g.pyaw + da * f, run: g.run };
}
// Milo is not a real runner in 3D: he moves along the route at a steady pace, hopping from platform to platform.
function obBotAt(C, d) {
  const P = C.path; let left = Math.max(0, d);
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], seg = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (left <= seg || i === P.length - 1) { const f = Math.min(1, left / (seg || 1)); return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f + Math.sin(f * Math.PI) * Math.min(1.8, seg * 0.3) + OB_HH, z: a[2] + (b[2] - a[2]) * f, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) }; }
    left -= seg;
  }
  return { x: 0, y: OB_HH, z: 0, yaw: 0 };
}
function obInput() {
  const kx = (obKeys.right ? 1 : 0) - (obKeys.left ? 1 : 0), kz = (obKeys.up ? 1 : 0) - (obKeys.down ? 1 : 0);
  const sx = kx || obStick.x, sz = kz || obStick.z, c = Math.cos(obCam.yaw), s = Math.sin(obCam.yaw);
  obIn.x = sz * s - sx * c; obIn.z = sz * c + sx * s;           // the stick is read from where the camera is looking
  obCam.yaw += ((obKeys.camL ? 1 : 0) - (obKeys.camR ? 1 : 0)) * 0.02;
  if (coarse() && performance.now() - (obCam.at || 0) > 500) { obCam.yaw *= 0.985; obCam.pitch += (0.42 - obCam.pitch) * 0.015; }
}
function obTick(r, now) {
  const c = OB;
  if (now < c.t0 || r.over) { c.last = Math.max(now, c.t0); return; }
  if (!c.last || c.last < c.t0) c.last = c.t0;
  let acc = c.acc + Math.min(0.1, (now - c.last) / 1000);
  c.last = now;
  while (acc >= OB_DT) {
    acc -= OB_DT; c.steps++;
    const t = c.steps * OB_DT;
    if (c.p && c.ctl && !c.done) {
      obInput();
      const p = c.p;
      if (obStep(p, obIn, c.C, t) === 'fin') { c.done = true; c.fin = Math.round(t * 1000); obEmit({ t: 'lv', a: 'fin', ms: c.fin }); beep([659, 784, 1047], 0.09); }
      if (p.jumped) beep([520], 0.04); if (p.bounced) beep([392, 784], 0.06); if (p.knocked) beep([180], 0.08); if (p.fell) beep([220, 150], 0.1);
      if (p.checked && !c.done) { beep([784, 988], 0.07); c.note = { text: `Checkpoint ${p.cp} of ${r.n}`, t: now }; }
      if (p.lifted) { beep([523, 659], 0.07); c.note = { text: 'Carried on to the next checkpoint', t: now }; }
      p.jumped = p.bounced = p.knocked = p.fell = p.checked = p.landed = p.lifted = false;
    } else obPlace(c.C, t);
    if (c.bot && r.fin[BOT_ID] === undefined) { c.bot.d += c.bot.pace * OB_DT; if (c.bot.d >= c.C.len) { r.fin[BOT_ID] = Math.round(t * 1000); push(); raceCheckEnd(r); } }
  }
  c.acc = acc;
  if (c.bot) { const at = obBotAt(c.C, c.bot.d), pi = r.players.indexOf(BOT_ID); c.gh[pi] = { ...at, run: c.bot.d, cp: 0, t: now, px: at.x, py: at.y, pz: at.z, pyaw: at.yaw, pt: now - 16 }; }
  if (c.ctl && c.p && now - c.sent > OB_SEND) { c.sent = now; const p = c.p, q = v => Math.round(v * 100) / 100; obEmit({ t: 'lv', a: 'pos', x: q(p.x), y: q(p.y), z: q(p.z), f: Math.round(p.yaw * 100), r: q(p.run), c: p.cp }); }
}

/* ---------- drawing ---------- */
const GLS = { gl: null, w: 0, h: 0 };
function obGL() {
  if (GLS.gl !== null) return GLS.gl;
  const cv = $('gl'), gl = cv.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) { GLS.gl = false; return false; }
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, `attribute vec3 aP; attribute vec3 aN; uniform mat4 uVP; uniform vec3 uPos, uSize; uniform float uYaw; varying vec3 vN; varying float vD; varying vec3 vL;
    void main() { float c = cos(uYaw), s = sin(uYaw); vec3 q = aP * uSize; vec3 w = vec3(q.x * c + q.z * s, q.y, q.z * c - q.x * s) + uPos;
      vN = vec3(aN.x * c + aN.z * s, aN.y, aN.z * c - aN.x * s); vL = aP; gl_Position = uVP * vec4(w, 1.0); vD = gl_Position.w; }`));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `precision mediump float; varying vec3 vN; varying float vD; varying vec3 vL; uniform vec3 uCol, uFog; uniform float uA, uEdge;
    void main() { float l = 0.58 + 0.42 * max(dot(normalize(vN), normalize(vec3(0.35, 0.85, -0.4))), 0.0);
      vec3 a = abs(vL); float e = max(max(min(a.x, a.y), min(a.y, a.z)), min(a.x, a.z)); l *= 1.0 - uEdge * smoothstep(0.44, 0.5, e) * 0.22; l *= 1.0 - uEdge * 0.2 * (0.5 - vL.y) * (1.0 - abs(normalize(vN).y));
      float f = clamp((vD - 30.0) / 85.0, 0.0, 1.0); gl_FragColor = vec4(mix(uCol * l, uFog, f), uA); }`));
  gl.linkProgram(pr); gl.useProgram(pr);
  const V = [], N = [], face = (n, u, v) => { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { V.push(...[0, 1, 2].map(i => (n[i] + u[i] * a + v[i] * b) / 2)); N.push(...n); } };
  face([0, 1, 0], [1, 0, 0], [0, 0, 1]); face([0, -1, 0], [1, 0, 0], [0, 0, 1]); face([1, 0, 0], [0, 1, 0], [0, 0, 1]); face([-1, 0, 0], [0, 1, 0], [0, 0, 1]); face([0, 0, 1], [1, 0, 0], [0, 1, 0]); face([0, 0, -1], [1, 0, 0], [0, 1, 0]);
  const buf = (data, name) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); const l = gl.getAttribLocation(pr, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); };
  buf(V, 'aP'); buf(N, 'aN');
  gl.enable(gl.DEPTH_TEST);
  GLS.u = {}; for (const n of ['uVP', 'uPos', 'uSize', 'uYaw', 'uCol', 'uFog', 'uA', 'uEdge']) GLS.u[n] = gl.getUniformLocation(pr, n);
  return GLS.gl = gl;
}
const obRGB = hex => { const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim()); const n = m ? parseInt(m[1], 16) : 0x8899aa; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const OB_COLS = [[0.36, 0.62, 0.86], [0.55, 0.47, 0.85], [0.33, 0.72, 0.66], [0.87, 0.6, 0.36], [0.8, 0.48, 0.66], [0.48, 0.68, 0.4]];
function obCube(x, y, z, w, h, d, col, yaw, alpha, edge) {
  const gl = GLS.gl, u = GLS.u;
  gl.uniform3f(u.uPos, x, y, z); gl.uniform3f(u.uSize, w, h, d); gl.uniform1f(u.uYaw, yaw || 0); gl.uniform3f(u.uCol, col[0], col[1], col[2]); gl.uniform1f(u.uA, alpha === undefined ? 1 : alpha); gl.uniform1f(u.uEdge, edge ? 1 : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 36);
}
// A runner built from six boxes; arms and legs swing with the distance run.
function obFigure(a, col, alpha) {
  const s = Math.sin(a.yaw), c = Math.cos(a.yaw), sw = Math.sin(a.run * 2.4) * 0.32, y = a.y - OB_HH, dark = col.map(v => v * 0.55), skin = [0.98, 0.86, 0.68];
  const part = (ox, oy, oz, w, h, d, k) => obCube(a.x + ox * c + oz * s, y + oy, a.z + oz * c - ox * s, w, h, d, k, a.yaw, alpha);
  const ink = [0.12, 0.13, 0.2], sole = [0.96, 0.96, 0.98], bob = Math.abs(Math.sin(a.run * 2.4)) * 0.04;
  part(-0.11, 0.36, sw, 0.16, 0.6, 0.18, dark); part(0.11, 0.36, -sw, 0.16, 0.6, 0.18, dark);                    // legs
  part(-0.11, 0.05, sw + 0.05, 0.17, 0.1, 0.28, sole); part(0.11, 0.05, -sw + 0.05, 0.17, 0.1, 0.28, sole);      // shoes
  part(0, 0.96 + bob, 0, 0.4, 0.6, 0.23, col);                                                                  // body
  part(-0.27, 0.98 + bob, -sw * 0.8, 0.12, 0.5, 0.14, col); part(0.27, 0.98 + bob, sw * 0.8, 0.12, 0.5, 0.14, col);
  part(-0.27, 0.68 + bob, -sw * 1.1, 0.11, 0.1, 0.13, skin); part(0.27, 0.68 + bob, sw * 1.1, 0.11, 0.1, 0.13, skin);   // hands
  part(0, 1.3 + bob, 0, 0.13, 0.08, 0.13, skin);                                                                // neck
  part(0, 1.49 + bob, 0, 0.3, 0.3, 0.3, skin); part(0, 1.67 + bob, -0.01, 0.34, 0.1, 0.34, dark); part(0, 1.57 + bob, -0.15, 0.34, 0.2, 0.07, dark);
  part(-0.07, 1.51 + bob, 0.155, 0.05, 0.07, 0.02, ink); part(0.07, 1.51 + bob, 0.155, 0.05, 0.07, 0.02, ink);   // eyes
  part(0, 1.0 + bob, -0.17, 0.28, 0.36, 0.12, dark);                                                            // pack
}
const OB_THEMES = [
  { low: [0.82, 0.92, 0.99], high: [0.32, 0.6, 0.93], sea: [0.28, 0.56, 0.78], tint: [1, 1, 1], sun: [1, 0.98, 0.82], cloud: [1, 1, 1] },
  { low: [1, 0.8, 0.58], high: [0.4, 0.36, 0.68], sea: [0.5, 0.4, 0.56], tint: [1, 0.9, 0.8], sun: [1, 0.84, 0.5], cloud: [1, 0.88, 0.8] },
  { low: [0.22, 0.27, 0.48], high: [0.04, 0.05, 0.15], sea: [0.07, 0.1, 0.22], tint: [0.66, 0.72, 0.95], sun: [0.92, 0.94, 1], cloud: [0.5, 0.56, 0.78] }];
const OB_MAT = { hops: [[0.45, 0.74, 0.36], [0.56, 0.43, 0.31]], climb: [[0.45, 0.74, 0.36], [0.56, 0.43, 0.31]], lift: [[0.5, 0.76, 0.5], [0.5, 0.45, 0.4]], beams: [[0.8, 0.62, 0.4], [0.6, 0.44, 0.28]],
                 movers: [[0.66, 0.72, 0.8], [0.44, 0.49, 0.58]], spinner: [[0.76, 0.76, 0.74], [0.52, 0.52, 0.55]], lava: [[0.76, 0.76, 0.74], [0.52, 0.52, 0.55]], '': [[0.96, 0.93, 0.82], [0.62, 0.6, 0.56]] };
const OB_ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function obVP(eye, at, aspect) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const f = norm(sub(at, eye)), sd = norm(cross(f, [0, 1, 0])), up = cross(sd, f), t = 1 / Math.tan(0.52), n = 0.3, fr = 220;
  const view = [sd[0], up[0], -f[0], 0, sd[1], up[1], -f[1], 0, sd[2], up[2], -f[2], 0, -dot(sd, eye), -dot(up, eye), dot(f, eye), 1];
  const proj = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (fr + n) / (n - fr), -1, 0, 0, 2 * fr * n / (n - fr), 0], m = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let v = 0; for (let k = 0; k < 4; k++) v += proj[k * 4 + j] * view[i * 4 + k]; m[i * 4 + j] = v; }
  return m;
}
function obProject(m, x, y, z, W, H) {
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  if (w < 0.3) return null;
  return [(1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * W / 2, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * H / 2, w];
}
function obDraw(r, ctx, W, H, now) {
  const c = OB, C = c.C, gl = obGL(), cv = $('gl');
  const t = Math.max(0, c.steps * OB_DT);
  const ghosts = r.players.map((p, pi) => (pi === c.me || !c.gh[pi] ? null : { pi, p, at: obGhostNow(c.gh[pi], now) })).filter(Boolean);
  const lead = ghosts.slice().sort((a, b) => b.at.z - a.at.z)[0];
  const f = c.p ? (c.p.dead > 0 ? (c.cam || c.p) : c.p) : lead ? lead.at : { x: 0, y: 1, z: 0 };
  const tgt = { x: f.x, y: f.y + 0.9, z: f.z };
  c.cam = c.cam ? { x: c.cam.x + (tgt.x - c.cam.x) * 0.25, y: c.cam.y + (tgt.y - c.cam.y) * 0.12, z: c.cam.z + (tgt.z - c.cam.z) * 0.25 } : tgt;
  const dist = W < 560 ? 11.5 : 10, cp = Math.cos(obCam.pitch), eye = [c.cam.x - Math.sin(obCam.yaw) * cp * dist, c.cam.y + Math.sin(obCam.pitch) * dist, c.cam.z - Math.cos(obCam.yaw) * cp * dist];
  const vp = obVP(eye, [c.cam.x, c.cam.y, c.cam.z], W / H);

  if (gl) {
    const pw = Math.round(W * LV.dpr), ph = Math.round(H * LV.dpr);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    const TH = OB_THEMES[C.theme || 0], sky = TH.low, u = GLS.u, tint = col => [col[0] * TH.tint[0], col[1] * TH.tint[1], col[2] * TH.tint[2]];
    gl.viewport(0, 0, pw, ph); gl.clearColor(sky[0], sky[1], sky[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    gl.uniformMatrix4fv(u.uVP, false, OB_ID); gl.uniform3f(u.uFog, sky[0], sky[1], sky[2]);                    // the sky: bands from the horizon up, then the sun or moon
    for (let k = 0; k < 20; k++) { const f = Math.pow(k / 19, 0.8); obCube(0, -0.25 + (k + 0.5) * 1.25 / 20, 0, 2, 1.25 / 20 + 0.002, 0, TH.low.map((v, i) => (v + (TH.high[i] - v) * f) / 0.75)); }
    { const sy = 0.5 - obCam.pitch * 0.25, sx = 0.5 - obCam.yaw * 0.5, sw = 0.2 * H / W; obCube(sx, sy, 0, sw, 0.2, 0, TH.sun.map(v => v / 0.75)); }
    gl.enable(gl.DEPTH_TEST);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    obCube(c.cam.x, C.minY - 8, c.cam.z + 60, 700, 1, 700, TH.sea);
    for (const s of C.isles) {
      if (s.z > c.cam.z + 125 || s.z < eye[2] - 30) continue;
      obCube(s.x, s.y, s.z, s.w, 0.5, s.d, tint([0.42, 0.7, 0.36]), 0, 1, true); obCube(s.x, s.y - 1.2, s.z, s.w * 0.82, 1.9, s.d * 0.82, tint([0.55, 0.42, 0.31]), 0, 1, true); obCube(s.x, s.y - 2.9, s.z, s.w * 0.45, 1.6, s.d * 0.45, tint([0.46, 0.35, 0.27]), 0, 1, true);
      for (const [tx, tz, k] of s.trees) { obCube(s.x + tx, s.y + 0.25 + 0.7 * k, s.z + tz, 0.34 * k, 1.4 * k, 0.34 * k, tint([0.45, 0.32, 0.22])); obCube(s.x + tx, s.y + 0.25 + 1.9 * k, s.z + tz, 1.7 * k, 1.5 * k, 1.7 * k, tint([0.25, 0.56, 0.3]), 0, 1, true); obCube(s.x + tx, s.y + 0.25 + 2.9 * k, s.z + tz, 1 * k, 0.9 * k, 1 * k, tint([0.3, 0.62, 0.34]), 0, 1, true); }
    }
    const fade = [];
    for (const b of C.boxes) {
      if (b.z - b.d / 2 > c.cam.z + 120 || b.z + b.d / 2 < eye[2] - 30) continue;
      const col = b.type === 'lava' ? [0.92, 0.3, 0.2] : b.type === 'bounce' ? [0.3, 0.85, 0.45] : b.type === 'check' ? [0.96, 0.93, 0.82] : b.type === 'finish' ? [0.98, 0.78, 0.2] : b.type === 'vanish' ? [0.97, 0.85, 0.42] : OB_COLS[b.sec % OB_COLS.length];
      if (b.type === 'vanish' && b.gone >= 0) { if (t < b.gone + 0.45) fade.push([b, col, 0.4 + 0.6 * (1 - (t - b.gone) / 0.45)]); else if (t > b.gone + 2.8) fade.push([b, col, (t - b.gone - 2.8) / 0.4]); continue; }
      const glow = b.type === 'lava' ? 0.85 + 0.15 * Math.sin(now / 160) : 1;
      if (b.type === 'solid' || b.type === 'check' || b.type === 'finish') {                                     // a top to stand on, a body, and a root hanging below
        const m = OB_MAT[b.kind] || OB_MAT[''], top = b.type === 'solid' ? tint(m[0]) : tint(col), body = tint(m[1]), big = b.w > 1.4 && b.d > 1.4;
        obCube(b.x, b.y + b.h / 2 - 0.12, b.z, b.w, 0.24, b.d, top, 0, 1, true);
        obCube(b.x, b.y - 0.12, b.z, b.w * (big ? 0.93 : 1), b.h - 0.24, b.d * (big ? 0.93 : 1), body, 0, 1, true);
        if (big && !b.mv) obCube(b.x, b.y - b.h / 2 - 0.4, b.z, b.w * 0.6, 0.8, b.d * 0.6, body.map(v => v * 0.86), 0, 1, true);
      } else obCube(b.x, b.y, b.z, b.w, b.h, b.d, b.type === 'lava' ? col.map(v => v * glow) : tint(col), 0, 1, true);
      if (b.type === 'check' || b.type === 'finish') { obCube(b.x - b.w / 2 + 0.3, b.y + b.h / 2 + 1.5, b.z, 0.14, 3, 0.14, [0.3, 0.3, 0.35]); obCube(b.x - b.w / 2 + 0.85, b.y + b.h / 2 + 2.6, b.z, 1, 0.7, 0.06, b.type === 'finish' ? [0.15, 0.15, 0.2] : c.p && C.checks.indexOf(b.i) <= c.p.cp ? [0.3, 0.8, 0.45] : [0.85, 0.3, 0.3]); }
    }
    for (const s of C.spins) {
      if (Math.abs(s.z - c.cam.z) > 110) continue;
      obCube(s.x, s.y, s.z, 0.7, 0.9, 0.7, [0.3, 0.3, 0.36]);
      for (let k = 0; k < (s.two ? 2 : 1); k++) obCube(s.x, s.y, s.z, s.len, 0.5, 0.5, [0.92, 0.3, 0.2], -(t * 6.2832 / s.per + s.ph + k * 1.5708), 1, false);
    }
    for (const o of ghosts) obFigure(o.at, obRGB(pcol(o.pi)));
    if (c.p && c.p.dead <= 0) obFigure(c.p, obRGB(pcol(c.me)));
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (const k of C.clouds) {
      if (k.z > c.cam.z + 125 || k.z < eye[2] - 30) continue;
      const x = k.x + Math.sin(t * 0.06 * k.sp + k.z) * 7;
      obCube(x, k.y, k.z, k.w, 1.1, k.w * 0.55, TH.cloud, 0, 0.9); obCube(x + k.w * 0.18, k.y + 0.7, k.z, k.w * 0.55, 1, k.w * 0.4, TH.cloud, 0, 0.9);
    }
    for (const [b, col, al] of fade) obCube(b.x, b.y, b.z, b.w, b.h, b.d, col, 0, Math.max(0, Math.min(1, al)), true);
    for (const a of [c.p && c.p.dead <= 0 ? c.p : null, ...ghosts.map(o => o.at)]) {     // a shadow straight below: the only way to judge a landing
      if (!a) continue;
      let top = -1e9;
      for (const b of C.boxes) if (obSolid(b, t) && Math.abs(a.x - b.x) < b.w / 2 + 0.2 && Math.abs(a.z - b.z) < b.d / 2 + 0.2 && b.y + b.h / 2 <= a.y - OB_HH + 0.3) top = Math.max(top, b.y + b.h / 2);
      if (top > -1e8) { const k = Math.max(0.35, 1 - (a.y - OB_HH - top) / 9); obCube(a.x, top + 0.02, a.z, 0.6 * k, 0.02, 0.6 * k, [0, 0, 0], 0, 0.38); }
    }
  } else liveText(ctx, 'This browser cannot draw 3D (WebGL is off).', W / 2, H / 2, 15, LC.ink);

  for (const o of ghosts) { const s = obProject(vp, o.at.x, o.at.y + 1.3, o.at.z, W, H); if (s && s[2] < 70) liveText(ctx, nameOf(o.p), s[0], s[1], Math.max(10, Math.min(15, 150 / s[2])), pcol(o.pi), 0.95); }
  if (c.p) {
    const p = c.p, prog = q => q.cp * 1000 + q.z, place = 1 + ghosts.filter(o => r.fin[o.p] !== undefined || (c.gh[o.pi].cp || 0) * 1000 + o.at.z > prog(p) || (!c.gh[o.pi].cp && o.at.z > p.z)).length;
    const ms = c.done ? c.fin : t * 1000;
    liveText(ctx, `Checkpoint ${p.cp}/${r.n}`, 14 + LV.inset, 22, 16, LC.ink, 1, 'left');
    liveText(ctx, `${['1st', '2nd', '3rd', '4th'][Math.min(3, place - 1)]} · ${(ms / 1000).toFixed(1)} s${p.falls ? ` · ${p.falls} ${p.falls === 1 ? 'fall' : 'falls'}` : ''}`, 14 + LV.inset, 45, 13, LC.ink, 1, 'left');
    const bw = Math.min(220, W * 0.4), bx = W - bw - 14;                 // how far along everyone is
    ctx.fillStyle = LC.solid; ctx.globalAlpha = 0.8; rr(ctx, bx, 16, bw, 10, 5); ctx.fill(); ctx.globalAlpha = 1;
    for (const o of ghosts) { ctx.fillStyle = pcol(o.pi); ctx.beginPath(); ctx.arc(bx + bw * clamp01(o.at.z / C.zEnd), 21, 5, 0, 7); ctx.fill(); }
    ctx.fillStyle = pcol(c.me); ctx.strokeStyle = LC.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx + bw * clamp01(p.z / C.zEnd), 21, 6.5, 0, 7); ctx.fill(); ctx.stroke();
    if (p.dead > 0) liveText(ctx, 'Back to the checkpoint', W / 2, H * 0.4, Math.max(15, W * 0.035), LC.warn);
    else if (c.note && now - c.note.t < 1400 && !c.done) liveText(ctx, c.note.text, W / 2, H * 0.3, Math.max(15, W * 0.035), LC.ink, 1 - (now - c.note.t) / 1400);
  }
  if (c.p && c.ctl && !c.done && (obStick.id !== null || LV.over)) {       // the run stick: it waits in the corner, and moves to wherever the thumb lands
    const on = obStick.id !== null, R = Math.max(40, Math.min(54, Math.min(W, H) * 0.13)), ox = on ? obStick.ox : 24 + R, oy = on ? obStick.oy : H - 28 - R;
    ctx.save(); ctx.globalAlpha = on ? 0.5 : 0.3; ctx.fillStyle = LC.solid; ctx.beginPath(); ctx.arc(ox, oy, R, 0, 7); ctx.fill();
    ctx.globalAlpha = on ? 0.6 : 0.42; ctx.strokeStyle = LC.ink; ctx.lineWidth = 2.5; ctx.stroke();
    if (!on) { ctx.fillStyle = LC.ink; for (let k = 0; k < 4; k++) { const a = k * 1.5708, x = ox + Math.cos(a) * R * 0.72, y = oy + Math.sin(a) * R * 0.72, ux = Math.cos(a), uy = Math.sin(a); ctx.beginPath(); ctx.moveTo(x + ux * 6, y + uy * 6); ctx.lineTo(x - uy * 5, y + ux * 5); ctx.lineTo(x + uy * 5, y - ux * 5); ctx.fill(); } }
    ctx.globalAlpha = on ? 0.75 : 0.5; ctx.fillStyle = LC.ink; ctx.beginPath(); ctx.arc(ox + obStick.x * R, oy - obStick.z * R, R * 0.42, 0, 7); ctx.fill(); ctx.restore();
    obStick.r = R;
  }
  if (c.done && !r.over) liveText(ctx, `Finished · ${secs(c.fin)}`, W / 2, H * 0.4, Math.max(18, W * 0.05), LC.ink);
  liveCount(ctx, c, W, H, now);
}

function obStatus(r) {
  const playing = inRound(me);
  const order = r.players.slice().sort((a, b) => (r.fin[a] === undefined ? Infinity : r.fin[a]) - (r.fin[b] === undefined ? Infinity : r.fin[b]));
  const times = order.map(p => `${who(p)} ${r.fin[p] === undefined ? (r.over ? 'did not finish' : 'still running') : secs(r.fin[p])}`).join(' · ');
  if (r.over) return overSt(r, times, 'race', 'Run again');
  const hint = coarse() ? 'Left thumb runs, right thumb jumps. Hold Jump to go higher and further.' : 'WASD or arrows to run, Space to jump (hold to jump further), drag to look around.';
  if (r.phase === 'count') return { status: 'Get ready…', detail: playing ? hint : '', tone: playing ? 'mine' : '' };
  if (playing && r.fin[me] !== undefined) return { status: `You finished in ${secs(r.fin[me])}`, detail: times, tone: 'good' };
  if (r.dl) return { status: `${listNames(order.filter(p => r.fin[p] !== undefined))} finished: ${dlLeft(r)} seconds left`, detail: times, tone: playing ? 'mine' : '' };
  return { status: playing ? 'Reach the gold platform first' : 'Race in progress', detail: playing ? hint : times, tone: playing ? 'mine' : '', quiet: playing };
}
function obSub(r, s) {
  if (r.fin[s.id] !== undefined) return secs(r.fin[s.id]);
  if (r.over) return 'did not finish';
  const pi = r.players.indexOf(s.id), cp = OB ? (pi === OB.me && OB.p ? OB.p.cp : OB.gh[pi] ? OB.gh[pi].cp || 0 : 0) : 0;
  return r.phase === 'run' ? (s.id === BOT_ID ? 'running' : `checkpoint ${cp} of ${r.n}`) : 'ready';
}

/* ---------- controls ---------- */
const obStick = { id: null, ox: 0, oy: 0, x: 0, z: 0, r: 44 };
{
  const keys = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'up', w: 'up', ArrowDown: 'down', s: 'down', q: 'camL', e: 'camR' };
  const live = () => { const r = S && S.r; return !!r && r.kind === 'obby' && !r.over; };
  const set = (e, on) => {
    if (!live() || e.metaKey || e.ctrlKey || e.altKey || (e.target.closest && e.target.closest('input, textarea, dialog'))) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (key === ' ') { e.preventDefault(); if (on && !e.repeat) obIn.jump = true; obIn.hold = on; return; }
    if (!keys[key]) return;
    e.preventDefault(); obKeys[keys[key]] = on;
  };
  addEventListener('keydown', e => set(e, true));
  addEventListener('keyup', e => set(e, false));
  addEventListener('blur', () => { for (const k in obKeys) obKeys[k] = false; obStick.id = null; obStick.x = obStick.z = 0; });

  const cv = $('live'), look = {};
  cv.addEventListener('pointerdown', e => {
    if (!live()) return;
    const box = cv.getBoundingClientRect();
    if (e.pointerType !== 'mouse' && e.clientX < box.left + box.width * 0.5 && obStick.id === null) { obStick.id = e.pointerId; obStick.ox = e.clientX - box.left; obStick.oy = e.clientY - box.top; obStick.x = obStick.z = 0; }
    else look[e.pointerId] = { x: e.clientX, y: e.clientY };
  });
  cv.addEventListener('pointermove', e => {
    if (!live()) return;
    const box = cv.getBoundingClientRect();
    if (e.pointerId === obStick.id) { let dx = (e.clientX - box.left - obStick.ox) / obStick.r, dz = -(e.clientY - box.top - obStick.oy) / obStick.r; const l = Math.hypot(dx, dz); if (l > 1) { dx /= l; dz /= l; } obStick.x = l < 0.15 ? 0 : dx; obStick.z = l < 0.15 ? 0 : dz; }
    else if (look[e.pointerId]) { const L = look[e.pointerId]; obCam.yaw -= (e.clientX - L.x) * 0.006; obCam.pitch = Math.max(0.12, Math.min(1.1, obCam.pitch + (e.clientY - L.y) * 0.004)); L.x = e.clientX; L.y = e.clientY; obCam.at = performance.now(); }
  });
  const up = e => { if (e.pointerId === obStick.id) { obStick.id = null; obStick.x = obStick.z = 0; } delete look[e.pointerId]; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  const jb = $('obJump');
  jb.addEventListener('pointerdown', e => { e.preventDefault(); try { jb.setPointerCapture(e.pointerId); } catch (x) {} jb.classList.add('down'); if (live()) { obIn.jump = true; obIn.hold = true; } });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) jb.addEventListener(ev, () => { obIn.hold = false; jb.classList.remove('down'); });
  jb.addEventListener('contextmenu', e => e.preventDefault());
}
