'use strict';
/* Skyway: a 3D obstacle course in the sky, raced by everyone at once. Each browser runs its own runner and tells the
   others where it is; the host keeps the finishing times. Drawn with plain WebGL boxes, behind the usual 2D canvas,
   which carries the text. Loaded after arcade.js. */

const OB_DT = 1 / 120, OB_SEND = 80, OB_SPEED = 7, OB_JUMP = 11, OB_G = 28, OB_HW = 0.4, OB_HH = 0.8;
let OB = null;
const obCourses = {};
const obIn = { x: 0, z: 0, jump: false, hold: false, dash: false };
const obKeys = {};
const obCam = { yaw: 0, pitch: 0.42 };

/* ---------- the course ---------- */
// The same seed builds the same course on every screen. Boxes are { x, y, z (centre), w, h, d, type, mv }.
function obCourse(seed, sections, adv) {
  const key = seed + ':' + sections + (adv ? ':a' : '');
  if (obCourses[key]) return obCourses[key];
  let a = seed >>> 0;
  const rnd = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const R = (lo, hi) => lo + rnd() * (hi - lo), pick = arr => arr[Math.floor(rnd() * arr.length)];
  const boxes = [], spins = [], path = [], swings = [], wheels = [];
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
    fork() {                                    // the ways part: wide islands curving out to one side, or small stones that drop away, straight ahead
      plat(2.4, 0, 0, 5.2, 3.2);
      const s = pick([-1, 1]), sx = cx, sy = cy, sz = cz;
      for (let i = 0; i < 4; i++) box(sx, sy, sz + 2.44 * (i + 1) + 1.7 * i + 0.85, 1.7, 0.5, 1.7, i === 1 || i === 2 ? 'vanish' : 'solid').alt = 1;
      plat(2.2, s * 4, 0, 3.4, 3.4); plat(2.2, s * 1.5, R(0, 0.5), 3.4, 3.4); plat(2.2, -s * 1.5, 0, 3.4, 3.4);
      plat(2.2, -s * 4, 0, 5.2, 3.2);
    },
    rings() {                                   // launch pads: land on one and be thrown across a gap far too wide to jump
      for (let i = 0; i < 2; i++) { plat(i ? 2.2 : 2, 0, 0, 3.4, 3.4, 'boost'); plat(8, 0, R(0.4, 1.3), 5.6, 6.6); }
    },
    shrooms() {                                 // a chain of toadstools: each bounce carries you to the next
      plat(2.2, 0, 0, 3.2, 3.2);
      for (let i = 0; i < 3; i++) plat(i ? 4.6 : 2.4, side() * 0.5, 1.1, 2.8, 2.8, 'bounce');
      plat(4.4, 0, 1.4, 5.4, 5.4);
    },
    pendulum() {                                // a rope bridge under swinging hammers: time each one
      const len = R(20, 25), b = plat(1.8, 0, 0, 3.2, len);
      for (let i = 0; i < 3; i++) swings.push({ x: b.x, y: b.y + b.h / 2 + 5.3, z: b.z - len / 2 + len * (i + 1) / 4, len: 4.6, amp: 1.05, per: R(2.5, 3.3), ph: rnd() * 6.28 });
    },
    wheel() {                                   // a carousel: four platforms circling a hub; ride one round, or hop across the middle
      const Rr = 5.4, zc = cz + 2.3 + 1.4 + Rr, per = R(12, 15) * (rnd() < 0.5 ? 1 : -1), ph = rnd() * 6.28;
      for (let k = 0; k < 4; k++) box(cx, cy, zc, 2.8, 0.6, 2.8, 'solid', { ax: 'o', amp: Rr, per, ph: ph + k * 1.5708 });
      box(cx, cy, zc, 2.8, 1, 2.8, 'solid');
      wheels.push({ x: cx, y: cy, z: zc, r: Rr, per, ph });
      path.push([cx, cy, zc - Rr], [cx, cy, zc], [cx, cy, zc + Rr]);
      cz = zc + Rr + 1.4;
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
  const items = [], secrets = [];
  if (adv) {                                      // from a random stream of its own, so the course itself is the one Classic would build
    let e = (seed ^ 0x51ed270b) >>> 0;
    const er = () => { e = (e + 0x6D2B79F5) >>> 0; let t = e; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    for (const b of boxes) if ((b.type === 'solid' && !b.mv && er() < 0.45) || b.alt) items.push({ type: 'gem', x: b.x, y: b.y + b.h / 2 + 1.25, z: b.z });
    for (const k of [...new Set([1, Math.round(sections * 0.55)])]) { const b = checks[k]; if (b && k < sections) items.push({ type: 'feather', x: b.x + 1.9, y: b.y + b.h / 2 + 1.2, z: b.z }); }
    const ks = [1 + Math.floor(er() * Math.max(1, Math.floor((sections - 2) / 2)))];
    if (ks[0] + 2 <= sections - 2) ks.push(ks[0] + 2 + Math.floor(er() * (sections - 3 - ks[0])));
    for (const k of ks) {                         // a bridge you cannot see until you are close, out to an island with a way through
      if (k > sections - 2) continue;
      const b = checks[k], s = er() < 0.5 ? -1 : 1, top = b.y + b.h / 2;
      sec = k; kindNow = 'secret';
      let x = b.x + s * (b.w / 2);
      for (let j = 0; j < 3; j++) { x += s * (2.5 + 1); const g = box(x, top + 0.45 * (j + 1), b.z + (j === 1 ? 1.1 : -0.5), 2, 0.5, 2, 'ghost'); x += s; items.push({ type: 'gem', x: g.x, y: g.y + 1.5, z: g.z }); }
      x += s * (2.4 + 2.6);
      const isle = box(x, top + 1.8, b.z, 5.2, 1, 5.2, 'solid');
      items.push({ type: 'portal', x: x + s * 0.9, y: top + 1.8 + 1.35, z: b.z, to: k + 1 });
      secrets.push({ k, s, x, z: b.z, y: top, from: b.x + s * (b.w / 2) });
    }
    kindNow = '';
  }
  boxes.forEach((b, i) => { b.i = i; b.bx = b.x; b.by = b.y; b.bz = b.z; });
  let len = 0; for (let i = 1; i < path.length; i++) len += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
  // scenery: islands with trees off to the sides and clouds, from a random stream of its own so the course itself is the same as ever
  let d = (seed ^ 0x9e3779b9) >>> 0;
  const dr = () => { d = (d + 0x6D2B79F5) >>> 0; let t = d; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, D = (lo, hi) => lo + dr() * (hi - lo);
  const yAt = z => { let best = boxes[0]; for (const b of boxes) if (Math.abs(b.z - z) < Math.abs(best.z - z)) best = b; return best.y; };
  const isles = [], clouds = [];
  for (let z = -24; z < cz + 60; z += D(8, 13)) { const s = dr() < 0.5 ? -1 : 1, w = D(4, 9); if (secrets.some(q => q.s === s && Math.abs(q.z - z) < 12)) { dr(); dr(); dr(); dr(); continue; } isles.push({ x: s * D(14, 30), y: yAt(z) + D(-10, 2.5), z, w, d: D(4, 9), trees: Array.from({ length: Math.floor(D(0, 3)) }, () => [D(-0.3, 0.3) * w, D(-0.3, 0.3) * w, D(0.8, 1.25)]) }); }
  for (let z = -40; z < cz + 110; z += D(5, 9)) clouds.push({ x: D(-46, 46), y: yAt(z) + (dr() < 0.55 ? D(7, 20) : D(-16, -7)), z, w: D(5, 12), sp: D(0.15, 0.5) });
  const far = [], balloons = [];
  for (let z = -30; z < cz + 170; z += D(30, 50)) { const sd = dr() < 0.5 ? -1 : 1; far.push({ s: sd, x: sd * D(56, 92), y: yAt(z) + D(-14, 5), z, w: D(22, 38), peaks: Array.from({ length: 1 + Math.floor(D(0, 2.99)) }, () => [D(-0.28, 0.28), D(-0.22, 0.22), D(0.55, 1)]), fall: dr() < 0.65, trees: Array.from({ length: 4 }, () => [D(-0.4, 0.4), D(-0.35, 0.35), D(2, 3.4)]) }); }
  for (let z = 26; z < cz + 60; z += D(40, 70)) balloons.push({ x: (dr() < 0.5 ? -1 : 1) * D(15, 32), y: yAt(z) + D(7, 16), z, c: Math.floor(D(0, 5)) });
  return obCourses[key] = { far, balloons, swings, wheels, boxes, spins, path, len, checks: checks.map(b => b.i), zEnd: cz, minY: Math.min(...boxes.map(b => b.y)) - 14, isles, clouds, theme: (seed >>> 0) % 3, items, secrets, adv: !!adv };
}
// Where everything that moves is at time t (seconds since the start).
function obPlace(C, t) {
  for (const b of C.boxes) {
    if (!b.mv) continue;
    const o = Math.sin(t * 6.2832 / b.mv.per + b.mv.ph) * b.mv.amp;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    if (b.mv.ax === 'o') { const a = t * 6.2832 / b.mv.per + b.mv.ph; b.x = b.bx + Math.cos(a) * b.mv.amp; b.z = b.bz + Math.sin(a) * b.mv.amp; continue; }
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
  if (p.dead > 0) { p.dead -= dt; if (p.dead <= 0) { if (p.same >= 6 && p.cp < C.checks.length - 2) { p.cp++; p.same = 0; p.lifted = true; p.safe = -1; } const sb = p.safe >= 0 ? C.boxes[p.safe] : null, s = sb && sb.bz >= C.boxes[C.checks[p.cp]].bz - 1 ? { x: sb.x, y: sb.y + sb.h / 2 + OB_HH + 0.05, z: sb.d > 5 ? sb.z - sb.d / 2 + 0.9 : sb.z } : obSpawn(C, p.cp); p.x = s.x; p.y = s.y; p.z = s.z; p.vx = p.vy = p.vz = 0; p.ground = -1; } return ''; }
  obPlace(C, t);
  const g = p.ground >= 0 ? C.boxes[p.ground] : null;
  if (g && g.mv) { p.x += g.x - g.px; p.y += g.y - g.py; p.z += g.z - g.pz; }   // carried by what it stands on

  p.stun = Math.max(0, p.stun - dt);
  let ix = inp.x, iz = inp.z; const il = Math.hypot(ix, iz);
  if (il > 1) { ix /= il; iz /= il; }
  if (p.stun > 0) ix = iz = 0;
  const grip = (p.ground >= 0 ? 60 : 32) * dt, tx = ix * OB_SPEED, tz = iz * OB_SPEED;
  p.fling = Math.max(0, (p.fling || 0) - dt); p.dcd = Math.max(0, (p.dcd || 0) - dt); p.dsh = Math.max(0, (p.dsh || 0) - dt);
  if (inp.dash) {                                 // a dash: a short burst the way you are steering (or facing), on the ground or in the air
    inp.dash = false;
    if (p.dcd <= 0 && p.stun <= 0 && p.fling <= 0) { const dx = il > 0.2 ? ix / Math.max(il, 0.001) * Math.min(1, il) / Math.min(1, il) : Math.sin(p.yaw), dz = il > 0.2 ? iz / Math.max(il, 0.001) : Math.cos(p.yaw), l = Math.hypot(dx, dz) || 1; p.dvx = dx / l * 17; p.dvz = dz / l * 17; p.dsh = 0.2; p.dcd = 1.6; p.dashed = true; }
  }
  if (p.dsh > 0) { p.vx = p.dvx; p.vz = p.dvz; }
  else if (p.stun <= 0 && p.fling <= 0) {
    p.vx += Math.max(-grip, Math.min(grip, tx - p.vx)); p.vz += Math.max(-grip, Math.min(grip, tz - p.vz));
  }
  if (il > 0.1) { let d = Math.atan2(ix, iz) - p.yaw; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; p.yaw += d * Math.min(1, 14 * dt); }
  p.run += Math.hypot(p.vx, p.vz) * dt;

  p.coy = p.ground >= 0 ? 0.11 : Math.max(0, p.coy - dt);
  p.buf = inp.jump ? 0.13 : Math.max(0, p.buf - dt);
  inp.jump = false;
  if (p.ground >= 0) p.dj = false;
  if (p.buf > 0 && p.coy > 0 && p.stun <= 0) { p.vy = OB_JUMP; p.buf = 0; p.coy = 0; p.ground = -1; p.jumped = true; p.rising = true; }
  else if (p.buf > 0 && p.ground < 0 && !p.dj && (p.wing || 0) > t && p.stun <= 0) { p.vy = OB_JUMP * 0.95; p.buf = 0; p.dj = true; p.jumped = true; p.rising = true; p.puff = t; }
  if (p.rising && (p.vy <= 0 || p.ground >= 0)) p.rising = false;
  if (p.rising && !inp.hold && p.vy > 7.5) { p.vy = 7.5; p.rising = false; }   // letting go early makes a shorter hop, but a quick tap still clears an ordinary gap
  if (p.dsh > 0) p.vy = Math.max(p.vy, 0); else p.vy = Math.max(-30, p.vy - OB_G * dt);   // a dash holds its height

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
      else if (b.type === 'boost') { p.vy = 12.5; p.vz = 15; p.vx = 0; p.fling = 0.72; p.dsh = 0; p.ground = -1; p.coy = 0; p.yaw = 0; p.boosted = true; }
      else { if (p.vy < -6) p.landed = true; p.vy = 0; }
      if ((b.type === 'solid' || b.type === 'check') && !b.mv && b.w >= 1.6 && b.d >= 1.6) p.safe = b.i;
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
  for (const s of C.swings) {                     // a swinging hammer: it sends you flying off the bridge
    if (Math.abs(s.z - p.z) > 1.3 || p.stun > 0.2) continue;
    const a = s.amp * Math.sin(t * 6.2832 / s.per + s.ph), hx = s.x + Math.sin(a) * s.len, hy = s.y - Math.cos(a) * s.len;
    if (Math.hypot(hx - p.x, (hy - p.y) * 0.8, (s.z - p.z) * 1.1) < 1.15) { const dir = Math.sign(Math.cos(t * 6.2832 / s.per + s.ph)) || 1; p.vx = dir * 7.5; p.vz *= 0.3; p.vy = 6.5; p.stun = 0.5; p.ground = -1; p.dsh = 0; p.knocked = true; }
  }
  if (C.items) for (const it of C.items) {        // things to pick up, and the ways through
    if (Math.abs(it.z - p.z) > 2.5) continue;
    if (it.type === 'feather' && it.got && t > it.got + 12) it.got = 0;
    if (it.got) continue;
    const dx = it.x - p.x, dy = it.y - p.y, dz = it.z - p.z;
    if (dx * dx + dy * dy * 0.45 + dz * dz > 1.5) continue;
    if (it.type === 'gem') { it.got = t || 0.01; p.gems = (p.gems || 0) + 1; p.gemmed = true; }
    else if (it.type === 'feather') { it.got = t || 0.01; p.wing = t + 10; p.feathered = true; }
    else if (it.type === 'portal') { const s = obSpawn(C, it.to); p.x = s.x; p.y = s.y + 0.6; p.z = s.z - 0.8; p.vx = p.vz = 0; p.vy = 3; p.ground = -1; if (it.to > p.cp) { p.cp = it.to; } p.safe = -1; p.warped = true; }
  }
  let low = 1e9; for (const b of C.boxes) if (Math.abs(b.bz - p.z) < 16) low = Math.min(low, b.by - (b.mv && b.mv.ax === 'y' ? b.mv.amp : 0));
  let died = p.y < Math.max(C.minY, low < 1e8 ? low - 9 : C.minY);
  for (const b of C.boxes) if (b.type === 'lava' && Math.abs(b.z - p.z) < b.d / 2 + 2 && obHit(p, b, -0.08)) died = true;
  if (died) { p.dead = 0.5; p.falls++; p.fell = true; if (p.from === p.cp) p.same = (p.same || 0) + 1; else { p.from = p.cp; p.same = 1; } }
  return out;
}

/* ---------- this browser's race ---------- */
function obReset(r, fresh) {
  const C = obCourse(r.seed, r.n, r.adv), now = performance.now(), mine = r.players.indexOf(me);
  for (const b of C.boxes) b.gone = -1;
  for (const it of C.items) it.got = 0;
  OB = { key: liveKey(r), C, t0: fresh ? now + COUNT_MS : now - 1e5, said: 4, me: mine, ctl: fresh && mine >= 0, p: mine >= 0 ? obNewRunner(C, mine) : null,
         steps: 0, done: false, fin: 0, last: 0, acc: 0, sent: 0, gh: {}, bot: null, cam: null, note: null, fx: [] };
  obCam.yaw = 0; obCam.pitch = 0.42;
  try { OB.best = +localStorage.getItem('sky-best-' + r.n + (r.adv ? 'a' : '')) || 0; } catch (e) {}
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
      if (obStep(p, obIn, c.C, t) === 'fin') { c.done = true; c.fin = Math.max(1000, Math.round(t * 1000) - (p.gems || 0) * 500); obEmit({ t: 'lv', a: 'fin', ms: c.fin }); beep([659, 784, 1047], 0.09);
        try { const k = 'sky-best-' + r.n + (r.adv ? 'a' : ''), old = +localStorage.getItem(k) || 0; c.best = old; if (!old || c.fin < old) { localStorage.setItem(k, c.fin); c.newBest = true; } } catch (e) {} }
      { const fy = p.y - OB_HH + 0.1; if (p.jumped) obFx(p.x, fy, p.z, 6, [0.95, 0.95, 0.9], 1.6, 0.8, 0.4, 0.16); if (p.landed) obFx(p.x, fy, p.z, 9, [0.95, 0.93, 0.86], 2.4, 0.6, 0.45, 0.18); if (p.bounced) obFx(p.x, fy, p.z, 12, [1, 0.6, 0.6], 2.5, 3, 0.6, 0.16);
        if (p.gemmed) obFx(p.x, p.y + 0.3, p.z, 12, [0.5, 0.95, 1], 3, 3, 0.6, 0.14); if (p.checked) obFx(p.x, p.y, p.z, 26, [0.5, 1, 0.6], 4, 6, 0.9, 0.18); if (p.feathered) obFx(p.x, p.y, p.z, 18, [1, 1, 0.85], 3, 4, 0.8, 0.16); if (p.warped) obFx(p.x, p.y, p.z, 30, [0.75, 0.5, 1], 4, 4, 1, 0.2); if (p.knocked) obFx(p.x, p.y, p.z, 10, [1, 0.6, 0.3], 4, 3, 0.5, 0.16); }
      if (p.dashed) { beep([392, 660], 0.05); obFx(p.x, p.y, p.z, 10, [0.7, 0.95, 1], 2, 1, 0.4, 0.16); } if (p.dsh > 0 && c.steps % 3 === 0) obFx(p.x, p.y - 0.1, p.z, 1, [0.7, 0.95, 1], 0.5, 0.3, 0.35, 0.2);
      if (p.boosted) { beep([330, 494, 740, 988], 0.06); obFx(p.x, p.y - OB_HH, p.z, 22, [0.4, 0.95, 1], 3.5, 5, 0.7, 0.18); c.note = { text: 'Launched!', t: now }; }
      if (p.jumped) beep([520], 0.04); if (p.bounced) beep([392, 784], 0.06); if (p.knocked) beep([180], 0.08); if (p.fell) beep([220, 150], 0.1);
      if (p.checked && !c.done) { beep([784, 988], 0.07); c.note = { text: `Checkpoint ${p.cp} of ${r.n}`, t: now }; }
      if (p.gemmed) beep([1319, 1760], 0.05);
      if (p.feathered) { beep([880, 1175, 1568], 0.07); c.note = { text: 'Feather! Jump again in mid-air', t: now }; }
      if (p.warped) { beep([523, 784, 1047, 1568], 0.08); c.note = { text: 'A secret way through!', t: now }; }
      if (p.lifted) { beep([523, 659], 0.07); c.note = { text: 'Carried on to the next checkpoint', t: now }; }
      p.jumped = p.bounced = p.knocked = p.fell = p.checked = p.landed = p.lifted = p.gemmed = p.feathered = p.warped = p.dashed = p.boosted = false;
    } else obPlace(c.C, t);
    if (c.bot && r.fin[BOT_ID] === undefined) { c.bot.d += c.bot.pace * OB_DT; if (c.bot.d >= c.C.len) { r.fin[BOT_ID] = Math.round(t * 1000); push(); raceCheckEnd(r); } }
  }
  c.acc = acc;
  if (c.bot) { const at = obBotAt(c.C, c.bot.d), pi = r.players.indexOf(BOT_ID); c.gh[pi] = { ...at, run: c.bot.d, cp: 0, t: now, px: at.x, py: at.y, pz: at.z, pyaw: at.yaw, pt: now - 16 }; }
  if (c.ctl && c.p && now - c.sent > OB_SEND) { c.sent = now; const p = c.p, q = v => Math.round(v * 100) / 100; obEmit({ t: 'lv', a: 'pos', x: q(p.x), y: q(p.y), z: q(p.z), f: Math.round(p.yaw * 100), r: q(p.run), c: p.cp }); }
}

/* ---------- drawing ---------- */
const GLS = { gl: null, w: 0, h: 0, op: [], bl: [], cur: null, sh: null };
// One buffer holds four shapes, each one unit across: a box, a ball, a drum and a cone. Everything in the world is these, stretched.
// The world is drawn twice: once from the sun into a depth picture (who is in whose shadow), then from the camera.
function obGL() {
  if (GLS.gl !== null) return GLS.gl;
  const cv = $('gl'), gl = cv.getContext('webgl', { antialias: !coarse(), alpha: false, powerPreference: 'high-performance' });
  if (!gl) { GLS.gl = false; return false; }
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, `attribute vec3 aP; attribute vec3 aN; uniform mat4 uVP, uLVP; uniform vec3 uPos, uSize; uniform float uYaw, uTilt, uPivot;
    varying vec3 vN; varying vec3 vL; varying vec3 vW; varying vec3 vE; varying float vD; varying vec4 vS;
    void main() { vec3 q = aP * uSize; q.y -= uPivot * uSize.y; vec3 n = aN / max(abs(uSize), vec3(0.0001)) * sign(uSize + vec3(0.00001));
      float ct = cos(uTilt), st = sin(uTilt); q = vec3(q.x, q.y * ct - q.z * st, q.y * st + q.z * ct); n = vec3(n.x, n.y * ct - n.z * st, n.y * st + n.z * ct);
      float c = cos(uYaw), s = sin(uYaw); vec3 w = vec3(q.x * c + q.z * s, q.y, q.z * c - q.x * s) + uPos;
      vN = vec3(n.x * c + n.z * s, n.y, n.z * c - n.x * s); vL = aP; vW = w; vE = (0.5 - abs(aP)) * abs(uSize);
      vS = uLVP * vec4(w, 1.0); gl_Position = uVP * vec4(w, 1.0); vD = gl_Position.w; }`));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec3 vN; varying vec3 vL; varying vec3 vW; varying vec3 vE; varying float vD; varying vec4 vS;
    uniform vec3 uCol, uCol2, uFog, uSun, uSunCol, uAmb, uEye, uSky, uRight, uUp, uFwd, uCloud;
    uniform float uA, uMat, uTime, uLip, uStar, uAsp, uPass, uShOn, uBox, uTex; uniform sampler2D uShadow;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm(vec2 p) { return vn(p) * 0.5 + vn(p * 2.03 + 11.0) * 0.27 + vn(p * 4.1 + 5.0) * 0.15 + vn(p * 8.3) * 0.08; }
    vec3 air(vec3 d) {                                                  // the colour of empty sky in a direction: used for the sky itself, for haze, and for what the sea mirrors
      vec3 c = mix(uFog, uSky, pow(clamp(d.y, 0.0, 1.0), 0.5));
      float sd = max(dot(d, uSun), 0.0);
      return c + uSunCol * (0.22 * pow(sd, 6.0) + 0.3 * pow(sd, 40.0)) * (1.0 - 0.45 * uStar);
    }
    void main() {
      if (uPass > 0.5) { gl_FragColor = vec4(1.0); return; }            // the sun's view: only depth matters
      if (uMat > 5.5 && uMat < 6.5) {                                  // the sky
        vec3 d = normalize(uFwd + uRight * (vL.x * 2.0 * uAsp * 0.5726) + uUp * (vL.y * 2.0 * 0.5726)); vec3 c = air(d);
        float sd = dot(d, uSun);
        c += uSunCol * smoothstep(0.99915, 0.9995, sd) * (uStar > 0.5 ? 0.85 - 0.25 * vn(d.xy * 90.0) : 1.6);       // the sun, or a mottled moon
        if (uStar > 0.01) { vec3 q = d * 150.0, cell = floor(q), fr = fract(q) - 0.5; float st = step(0.9975, h(cell.xy + cell.z * 7.31)); c += uStar * st * smoothstep(0.4, 0.0, length(fr)) * (0.7 + 0.3 * sin(uTime * 2.3 + cell.x)) * smoothstep(0.0, 0.25, d.y) * 1.3;
          float au = fbm(vec2(d.x * 2.2 + uTime * 0.012, d.z * 0.6)); c += uStar * vec3(0.15, 0.75, 0.55) * smoothstep(0.45, 0.8, au) * smoothstep(0.05, 0.3, d.y) * smoothstep(0.75, 0.3, d.y) * 0.3; }
        if (d.y > 0.015) { vec2 uv = d.xz / (d.y + 0.14) * 0.55 + vec2(uTime * 0.006, uTime * 0.002); float cl = fbm(uv), cv = smoothstep(0.5, 0.76, cl) * smoothstep(0.015, 0.16, d.y);
          float lt = smoothstep(0.45, 0.95, fbm(uv + uSun.xz * 0.12)); vec3 cc = mix(uCloud, mix(uFog, uCloud, 0.35) * 0.86, lt) + uSunCol * 0.25 * pow(max(sd, 0.0), 10.0); c = mix(c, cc, cv * 0.9); }
        gl_FragColor = vec4(c, 1.0); return; }
      vec3 n = normalize(vN), col = uCol, v = normalize(uEye - vW); float f = clamp((vD - 42.0) / 125.0, 0.0, 1.0); f *= f; float spec = 0.0;
      vec3 haze = air(vec3(-v.x, max(-v.y, 0.0) * 0.4 + 0.02, -v.z));
      if (uMat > 4.5 && uMat < 5.5) { gl_FragColor = vec4(mix(uCol, haze, f * 0.5), uA); return; }                 // light of its own
      if (uMat > 6.5 && uMat < 7.5) { float l = vn(vW.xz * 1.6 + uTime * 0.5) * vn(vW.zx * 2.7 - uTime * 0.35); float cr = smoothstep(0.22, 0.3, l); gl_FragColor = vec4(mix(mix(vec3(0.3, 0.05, 0.03), uCol * (0.9 + 1.6 * l) + vec3(0.35, 0.2, 0.0) * l, cr), haze, f * 0.5), uA); return; }
      if (uMat > 3.5 && uMat < 4.5) {                                  // the sea: it mirrors the sky, more so at a glancing angle, and glitters towards the sun
        vec2 p = vW.xz * 0.17; float w1 = vn(p + uTime * 0.13), w2 = vn(p * 2.3 - uTime * 0.18), w3 = vn(p.yx * 6.1 + uTime * 0.3);
        vec3 nn = normalize(vec3((w1 - 0.5) * 0.3 + (w3 - 0.5) * 0.22, 1.0, (w2 - 0.5) * 0.3 + (w3 - 0.5) * 0.22)); vec3 r = reflect(-v, nn); r.y = abs(r.y);
        float fr = pow(1.0 - max(dot(nn, v), 0.0), 4.0), rs = max(dot(r, uSun), 0.0);
        vec3 c = mix(uCol * (0.62 + 0.5 * w1 + 0.2 * w2), mix(uFog, uSky, pow(clamp(r.y, 0.0, 1.0), 0.5)), 0.12 + 0.8 * fr);
        c += uSunCol * (pow(rs, 420.0) * 1.8 + pow(rs, 60.0) * 0.22) * (1.0 - 0.4 * uStar);
        gl_FragColor = vec4(mix(c, haze, clamp(f * 1.15, 0.0, 1.0)), uA); return; }
      if (uMat > 0.5 && uMat < 1.5) {                                  // ground: grass on top that hangs over the edge, rock down the sides
        float lip = step(0.5 - uLip * (0.75 + 0.6 * vn(vec2(vW.x + vW.z, vW.x - vW.z) * 2.4)), vL.y);
        if (n.y > 0.6 || lip > 0.5) { float g = vn(vW.xz * 1.3) * 0.5 + vn(vW.xz * 5.5) * 0.3 + h(floor(vW.xz * 26.0)) * 0.2; col = uCol * (0.74 + 0.5 * g); col = mix(col, col * vec3(1.25, 1.12, 0.6), smoothstep(0.58, 0.8, vn(vW.xz * 0.55 + 3.0)) * 0.5);
          col = mix(col, uCol * 0.6, smoothstep(0.7, 0.9, vn(vW.xz * 0.9 - 7.0)) * 0.35); }
        else { float s = vn(vec2(vW.x + vW.z, vW.y * 2.6) * 1.2) * 0.6 + vn(vec2(vW.x - vW.z, vW.y) * 5.0) * 0.4; col = uCol2 * (0.66 + 0.5 * s); col *= 0.84 + 0.16 * step(0.5, fract(vW.y * 1.3 + s * 1.5)); }
      } else if (uMat > 1.5 && uMat < 2.5) {                           // stone; flat tops are paved in slabs
        float s = vn(vec2(vW.x + vW.z, vW.y * 2.0) * 1.3) * 0.6 + vn(vW.xz * 5.0 + vW.y) * 0.4; col = uCol * (0.74 + 0.4 * s);
        if (uTex > 0.5 && n.y > 0.6) { vec2 g = vW.xz * 0.8; float row = floor(g.y); g.x += 0.5 * mod(row, 2.0); vec2 fr = fract(g), id = floor(g); float gap = smoothstep(0.0, 0.05, fr.x) * smoothstep(1.0, 0.95, fr.x) * smoothstep(0.0, 0.07, fr.y) * smoothstep(1.0, 0.93, fr.y); col *= (0.88 + 0.2 * h(id)) * (0.72 + 0.28 * gap); }
        else if (uTex > 0.5) { col *= 0.86 + 0.14 * step(0.12, fract(vW.y * 1.6 + 0.3)); }
      } else if (uMat > 2.5 && uMat < 3.5) { float pl = fract(vW.z * 0.85), k = floor(vW.z * 0.85); col = uCol * (0.78 + 0.34 * vn(vec2(vW.x * 9.0 + k * 3.1, vW.z * 0.7))) * (0.9 + 0.2 * h(vec2(k, 1.0))) * (1.0 - 0.5 * smoothstep(0.9, 1.0, pl)); // planks
      } else if (uMat > 8.5) { spec = pow(max(dot(reflect(-uSun, n), v), 0.0), 18.0) * 0.9 + pow(1.0 - max(dot(n, v), 0.0), 2.0) * 0.5; }   // crystal
      float dl = max(dot(n, uSun), 0.0), hemi = n.y * 0.5 + 0.5, shd = 1.0;
      if (uShOn > 0.0) { vec3 s = vS.xyz / vS.w * 0.5 + 0.5;
        if (s.x > 0.0 && s.x < 1.0 && s.y > 0.0 && s.y < 1.0 && s.z < 1.0) { float bias = 0.0016 + 0.004 * (1.0 - dl), o = uShOn, k = 0.0;
          k += step(s.z - bias, texture2D(uShadow, s.xy + vec2(-o, -o)).r); k += step(s.z - bias, texture2D(uShadow, s.xy + vec2(o, -o)).r); k += step(s.z - bias, texture2D(uShadow, s.xy + vec2(-o, o)).r); k += step(s.z - bias, texture2D(uShadow, s.xy + vec2(o, o)).r); k += step(s.z - bias, texture2D(uShadow, s.xy).r);
          float edge = max(abs(s.x - 0.5), abs(s.y - 0.5)); shd = mix(k / 5.0, 1.0, smoothstep(0.42, 0.5, edge)); } }
      if (uBox > 0.5) {                                                // a block: light catches the top rim, the sides darken towards the foot and the corners
        if (n.y > 0.6) col *= 1.0 + 0.2 * smoothstep(0.16, 0.02, min(vE.x, vE.z));
        else if (n.y > -0.6) col *= (0.74 + 0.26 * smoothstep(-0.5, 0.35, vL.y)) * (0.86 + 0.14 * smoothstep(0.0, 0.22, max(vE.x, vE.z)));
        else col *= 0.6; }
      vec3 lit = col * (uAmb * (0.36 + 0.34 * hemi) + uFog * 0.1 * (1.0 - hemi) + uSunCol * dl * shd * 0.92) + uSunCol * spec * shd;
      if (uMat > 7.5 && uMat < 8.5) lit += uSunCol * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.2 * (0.5 + 0.5 * shd);      // people and soft things: a rim of light
      lit = lit * (1.0 + lit * 0.12) / (1.0 + lit * 0.22) * 1.06;
      gl_FragColor = vec4(mix(lit, haze, f), uA); }`));
  gl.linkProgram(pr); gl.useProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(pr));
  const V = [], N = [], shapes = {}, tri = (a, b, c, na, nb, nc) => { V.push(...a, ...b, ...c); N.push(...na, ...(nb || na), ...(nc || na)); };
  const begin = () => V.length / 3, end = (name, from) => { shapes[name] = [from, V.length / 3 - from]; };
  let from = begin();
  const face = (n, u, v) => { const p = (a, b) => [0, 1, 2].map(i => (n[i] + u[i] * a + v[i] * b) / 2); tri(p(-1, -1), p(1, -1), p(1, 1), n); tri(p(-1, -1), p(1, 1), p(-1, 1), n); };
  face([0, 1, 0], [1, 0, 0], [0, 0, 1]); face([0, -1, 0], [1, 0, 0], [0, 0, 1]); face([1, 0, 0], [0, 1, 0], [0, 0, 1]); face([-1, 0, 0], [0, 1, 0], [0, 0, 1]); face([0, 0, 1], [1, 0, 0], [0, 1, 0]); face([0, 0, -1], [1, 0, 0], [0, 1, 0]);
  end('box', from); from = begin();
  const LA = 8, LO = 14, sp = (i, j) => { const a = Math.PI * i / LA, b = 2 * Math.PI * j / LO; return [Math.sin(a) * Math.cos(b) / 2, Math.cos(a) / 2, Math.sin(a) * Math.sin(b) / 2]; }, x2 = p => p.map(v => v * 2);
  for (let i = 0; i < LA; i++) for (let j = 0; j < LO; j++) { const a = sp(i, j), b = sp(i + 1, j), c = sp(i + 1, j + 1), d = sp(i, j + 1); tri(a, b, c, x2(a), x2(b), x2(c)); tri(a, c, d, x2(a), x2(c), x2(d)); }
  end('ball', from); from = begin();
  const SG = 16, ring = (j, y, r) => { const b = 2 * Math.PI * j / SG; return [Math.cos(b) * r, y, Math.sin(b) * r]; }, rn = j => { const b = 2 * Math.PI * j / SG; return [Math.cos(b), 0, Math.sin(b)]; };
  for (let j = 0; j < SG; j++) { const a = ring(j, 0.5, 0.5), b = ring(j, -0.5, 0.5), c = ring(j + 1, -0.5, 0.5), d = ring(j + 1, 0.5, 0.5); tri(a, b, c, rn(j), rn(j), rn(j + 1)); tri(a, c, d, rn(j), rn(j + 1), rn(j + 1)); tri([0, 0.5, 0], a, d, [0, 1, 0]); tri([0, -0.5, 0], c, b, [0, -1, 0]); }
  end('drum', from); from = begin();
  for (let j = 0; j < SG; j++) { const b = ring(j, -0.5, 0.5), c = ring(j + 1, -0.5, 0.5), k = v => { const l = Math.hypot(v[0], 0.5, v[2]); return [v[0] / l, 0.5 / l, v[2] / l]; }, mid = k(rn(j + 0.5)); tri([0, 0.5, 0], c, b, mid, k(rn(j + 1)), k(rn(j))); tri([0, -0.5, 0], b, c, [0, -1, 0]); }
  end('cone', from);
  const buf = (data, name) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); const l = gl.getAttribLocation(pr, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); };
  buf(V, 'aP'); buf(N, 'aN');
  gl.enable(gl.DEPTH_TEST);
  GLS.shapes = shapes; GLS.u = {};
  for (const n of ['uVP', 'uLVP', 'uPos', 'uSize', 'uYaw', 'uTilt', 'uPivot', 'uCol', 'uCol2', 'uFog', 'uSun', 'uSunCol', 'uAmb', 'uEye', 'uSky', 'uA', 'uMat', 'uTime', 'uLip', 'uStar', 'uAsp', 'uRight', 'uUp', 'uFwd', 'uCloud', 'uPass', 'uShOn', 'uBox', 'uTex', 'uShadow']) GLS.u[n] = gl.getUniformLocation(pr, n);
  gl.uniform1i(GLS.u.uShadow, 0); gl.uniform1f(GLS.u.uShOn, 0); gl.uniform1f(GLS.u.uPass, 0);
  if (gl.getExtension('WEBGL_depth_texture')) {                        // the sun's depth picture; without it the world is simply unshadowed
    const size = coarse() ? 1024 : 2048, tex = gl.createTexture(), colr = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, colr); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, size, size, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colr, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) GLS.sh = { fb, tex, size };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
  }
  return GLS.gl = gl;
}
const obRGB = hex => { const m = /^#?([0-9a-f]{6})$/i.exec((hex || '').trim()); const n = m ? parseInt(m[1], 16) : 0x8899aa; return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const OB_COLS = [[0.36, 0.62, 0.86], [0.55, 0.47, 0.85], [0.33, 0.72, 0.66], [0.87, 0.6, 0.36], [0.8, 0.48, 0.66], [0.48, 0.68, 0.4]];
// Draw one shape. mat: 0 plain, 1 ground (grass over rock), 2 stone, 3 planks, 4 sea, 5 glowing, 6 sky, 7 lava, 8 soft, 9 crystal.
// Shapes are noted down first (solid ones, then see-through ones) and drawn when the whole frame is known: once for the sun, once for the eye.
function obM(shape, mat, x, y, z, w, h, d, col, o) { GLS.cur.push([shape, mat, x, y, z, w, h, d, col, o]); }
function obNow(q) {
  const gl = GLS.gl, u = GLS.u, sg = GLS.shapes[q[0]], col = q[8], o = q[9];
  gl.uniform3f(u.uPos, q[2], q[3], q[4]); gl.uniform3f(u.uSize, q[5], q[6], q[7]); gl.uniform3f(u.uCol, col[0], col[1], col[2]); gl.uniform1f(u.uMat, q[1]);
  gl.uniform1f(u.uYaw, (o && o.yaw) || 0); gl.uniform1f(u.uTilt, (o && o.tilt) || 0); gl.uniform1f(u.uPivot, (o && o.pivot) || 0); gl.uniform1f(u.uA, o && o.a !== undefined ? o.a : 1);
  gl.uniform1f(u.uBox, q[0] === 'box' && !(o && o.flat) ? 1 : 0); gl.uniform1f(u.uTex, o && o.tex ? 1 : 0);
  if (o && o.col2) gl.uniform3f(u.uCol2, o.col2[0], o.col2[1], o.col2[2]);
  gl.uniform1f(u.uLip, (o && o.lip) || 0);
  gl.drawArrays(gl.TRIANGLES, sg[0], sg[1]);
}
// The sun's view of the stretch around the camera: a square looking down its rays, moved in whole-dot steps so shadows do not swim.
function obLVP(c, L, R, size) {
  const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const f = [-L[0], -L[1], -L[2]], sd = norm(cross(f, [0, 1, 0])), up = cross(sd, f), tx = 2 * R / size;
  const cs = dot(c, sd), cu = dot(c, up), ox = Math.round(cs / tx) * tx - cs, oy = Math.round(cu / tx) * tx - cu;
  const cc = [c[0] + sd[0] * ox + up[0] * oy, c[1] + sd[1] * ox + up[1] * oy, c[2] + sd[2] * ox + up[2] * oy], eye = [cc[0] + L[0] * 90, cc[1] + L[1] * 90, cc[2] + L[2] * 90], n = 1, fr = 220;
  const view = [sd[0], up[0], -f[0], 0, sd[1], up[1], -f[1], 0, sd[2], up[2], -f[2], 0, -dot(sd, eye), -dot(up, eye), dot(f, eye), 1];
  const proj = [1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -2 / (fr - n), 0, 0, 0, -(fr + n) / (fr - n), 1], m = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let v = 0; for (let k = 0; k < 4; k++) v += proj[k * 4 + j] * view[i * 4 + k]; m[i * 4 + j] = v; }
  return m;
}
// A runner: rounded, with arms and legs that swing from the shoulder and the hip.
function obFigure(a, col, alpha, wing, ch) {
  const s = Math.sin(a.yaw), c = Math.cos(a.yaw), ph = a.run * 2.3, sw = Math.sin(ph) * 0.75, y = a.y - OB_HH, bob = Math.abs(Math.cos(ph)) * 0.05;
  const C = ch || CHARS[0], T = C.top, dark = col.map(v => v * 0.5), skin = obRGB(C.skin), hair = obRGB(C.hair), mz = obRGB(C.muzzle || '#ffffff'), er = obRGB(C.ear || C.skin), legc = C.animal ? skin.map(v => v * 0.82) : dark, shoe = C.animal ? (T === 'robot' ? [0.5, 0.53, 0.6] : mz) : [0.97, 0.97, 0.99], O = { yaw: a.yaw, a: alpha === undefined ? 1 : alpha };
  const at = (ox, oy, oz) => [a.x + ox * c + oz * s, y + oy + bob, a.z + oz * c - ox * s];
  const P = (shape, ox, oy, oz, w, h, d, k, extra) => { const q = at(ox, oy, oz); obM(shape, 8, q[0], q[1], q[2], w, h, d, k, extra ? { ...O, ...extra } : O); };
  for (const sd of [-1, 1]) {                                          // legs, then arms: each hangs from its top and swings
    const t = sw * sd, ly = 0.8, len = 0.66;
    P('drum', sd * 0.11, ly, 0, 0.17, len, 0.18, legc, { tilt: t, pivot: 0.5 });
    P('ball', sd * 0.11, ly - Math.cos(t) * len, -Math.sin(t) * len + 0.05, 0.2, 0.15, 0.32, shoe);
    const ta = -sw * sd * 0.9, ay = 1.3, al = 0.5;
    P('drum', sd * 0.27, ay, 0, 0.12, al, 0.12, col, { tilt: ta, pivot: 0.5 });
    P('ball', sd * 0.27, ay - Math.cos(ta) * al, -Math.sin(ta) * al, 0.13, 0.13, 0.13, skin);
    P('ball', sd * 0.25, ay, 0, 0.17, 0.17, 0.17, col);
  }
  P('ball', 0, 0.8, 0, 0.36, 0.26, 0.25, dark);                        // hips
  P('drum', 0, 1.06, 0, 0.36, 0.44, 0.23, col); P('ball', 0, 1.28, 0, 0.42, 0.22, 0.25, col);
  P('ball', 0, 1.02, -0.17, 0.27, 0.36, 0.15, dark);                   // pack
  P('drum', 0, 1.4, 0, 0.11, 0.1, 0.11, skin);
  if (T === 'robot') P('box', 0, 1.6, 0, 0.36, 0.32, 0.32, skin); else P('ball', 0, 1.6, 0, 0.33, 0.35, 0.33, skin);
  let eye = [0.1, 0.1, 0.16], ex = 0.07, ey = 1.61, ez = 0.15;
  if (!C.animal) {
    P('ball', 0, 1.66, -0.035, 0.36, 0.3, 0.35, hair);
    if (T === 'pony') { P('ball', 0, 1.67, -0.2, 0.1, 0.1, 0.1, [1, 0.44, 0.57]); P('ball', 0, 1.47, -0.25, 0.13, 0.36, 0.13, hair); }
    else if (T === 'long') P('ball', 0, 1.45, -0.09, 0.4, 0.46, 0.24, hair);
    else if (T === 'puffs') for (const sd of [-1, 1]) P('ball', sd * 0.19, 1.8, -0.04, 0.2, 0.2, 0.2, hair);
    else if (T === 'cap') { P('ball', 0, 1.72, 0, 0.37, 0.2, 0.37, col); P('box', 0, 1.69, 0.22, 0.26, 0.03, 0.2, col); }
  } else if (T === 'fox' || T === 'cat') {
    for (const sd of [-1, 1]) P('cone', sd * 0.12, 1.84, 0, 0.14, T === 'fox' ? 0.24 : 0.18, 0.1, skin);
    P('ball', 0, 1.54, 0.15, 0.17, 0.12, 0.14, mz); P('ball', 0, 1.56, 0.22, 0.05, 0.04, 0.04, eye);
    P('ball', 0, 0.98, -0.3, T === 'fox' ? 0.17 : 0.09, T === 'fox' ? 0.17 : 0.09, 0.42, skin); P('ball', 0, 1.0, -0.5, T === 'fox' ? 0.13 : 0.08, T === 'fox' ? 0.13 : 0.08, 0.14, T === 'fox' ? mz : skin);
  } else if (T === 'bear') {
    for (const sd of [-1, 1]) { P('ball', sd * 0.15, 1.8, 0, 0.13, 0.13, 0.08, er); P('ball', sd * 0.075, 1.62, 0.14, 0.1, 0.12, 0.05, er); }
    P('ball', 0, 1.54, 0.15, 0.13, 0.1, 0.1, mz); P('ball', 0, 1.56, 0.2, 0.045, 0.035, 0.03, eye); eye = [1, 1, 1]; ez = 0.165;
  } else if (T === 'rabbit') {
    for (const sd of [-1, 1]) P('ball', sd * 0.09, 1.96, -0.02, 0.09, 0.4, 0.07, skin);
    P('ball', 0, 1.54, 0.15, 0.13, 0.1, 0.1, mz); P('ball', 0, 0.9, -0.18, 0.14, 0.14, 0.14, mz);
  } else if (T === 'frog') {
    for (const sd of [-1, 1]) { P('ball', sd * 0.11, 1.79, 0.07, 0.14, 0.14, 0.14, skin); P('ball', sd * 0.11, 1.8, 0.12, 0.08, 0.09, 0.05, [1, 1, 1]); }
    ex = 0.11; ey = 1.8; ez = 0.15;
  } else if (T === 'robot') {
    P('drum', 0, 1.82, 0, 0.03, 0.12, 0.03, [0.5, 0.53, 0.6]); { const q = at(0, 1.91, 0); obM('ball', 5, q[0], q[1], q[2], 0.08, 0.08, 0.08, er, O); }
    P('box', 0, 1.6, 0.155, 0.28, 0.18, 0.03, mz); eye = er; ez = 0.175;
  }
  for (const sd of [-1, 1]) P('ball', sd * ex, ey, ez, 0.05, 0.065, 0.04, eye);
  if (wing) for (const sd of [-1, 1]) { const q = at(sd * 0.3, 1.2, -0.22); obM('ball', 5, q[0], q[1], q[2], 0.5, 0.2 + 0.08 * Math.sin(ph * 2 + 1), 0.08, [1, 1, 1], { yaw: a.yaw + sd * 0.5, a: 0.85 }); }
}
const obH = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
// Sparks, dust and bursts: short-lived points of light that fly and fade.
function obFx(x, y, z, n, col, spd, up, life, size) {
  if (!OB) return; const F = OB.fx || (OB.fx = []);
  for (let k = 0; k < n && F.length < 220; k++) { const a = Math.random() * 6.2832, r = spd * (0.4 + Math.random() * 0.6); F.push({ x, y, z, vx: Math.cos(a) * r, vy: up * (0.5 + Math.random() * 0.7), vz: Math.sin(a) * r, t: 0, life: life * (0.6 + Math.random() * 0.6), col, size: size * (0.6 + Math.random() * 0.7) }); }
}
const OB_N = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
const OB_THEMES = [
  { low: [0.78, 0.9, 0.98], high: [0.16, 0.46, 0.9], sea: [0.1, 0.42, 0.62], sun: [1, 0.95, 0.8], amb: [0.74, 0.84, 1], dir: OB_N([0.5, 0.62, 0.6]), cloud: [1, 1, 1], star: 0, leaf: [0.22, 0.56, 0.26], grass: [0.4, 0.72, 0.28] },
  { low: [1, 0.72, 0.48], high: [0.26, 0.24, 0.58], sea: [0.3, 0.24, 0.46], sun: [1, 0.68, 0.4], amb: [0.72, 0.58, 0.7], dir: OB_N([-0.5, 0.36, 0.78]), cloud: [1, 0.82, 0.74], star: 0.2, leaf: [0.56, 0.4, 0.18], grass: [0.52, 0.62, 0.26] },
  { low: [0.2, 0.26, 0.5], high: [0.03, 0.04, 0.16], sea: [0.06, 0.14, 0.3], sun: [0.78, 0.86, 1.1], amb: [0.5, 0.58, 0.9], dir: OB_N([0.36, 0.5, 0.78]), cloud: [0.5, 0.56, 0.8], star: 1, leaf: [0.16, 0.42, 0.38], grass: [0.26, 0.54, 0.4] }];
// What each kind of stretch is made of: [look, top colour, side colour]
const OB_MAT = { rings: [2, [0.66, 0.7, 0.8]], shrooms: [1, null, [0.5, 0.4, 0.33]], pendulum: [3, [0.72, 0.52, 0.32]], wheel: [3, [0.7, 0.52, 0.34]], hops: [1, null, [0.5, 0.4, 0.33]], climb: [1, null, [0.52, 0.46, 0.42]], lift: [2, [0.62, 0.66, 0.74]], beams: [3, [0.72, 0.52, 0.32]], movers: [2, [0.6, 0.64, 0.76]], spinner: [2, [0.7, 0.68, 0.64]], lava: [2, [0.56, 0.52, 0.52]], vanish: [2, [0.7, 0.68, 0.64]], secret: [1, null, [0.42, 0.36, 0.5]], '': [2, [0.86, 0.82, 0.72]] };
const OB_ID = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function obVP(eye, at, aspect) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const f = norm(sub(at, eye)), sd = norm(cross(f, [0, 1, 0])), up = cross(sd, f), t = 1 / Math.tan(0.52), n = 0.3, fr = 260;
  GLS.axes = [sd, up, f];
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
const OBQ = { q: 1, ema: 16, last: 0, n: 0, warm: 0 };
function obQual(now) {                           // the share of full sharpness this device keeps up with
  const Q = OBQ, dt = now - Q.last; Q.last = now;
  if (!(dt > 0 && dt < 250)) return Q.q;
  if (Q.warm < 180) { Q.warm++; return Q.q; }    // the first seconds are loading, not a fair measure
  Q.ema += (dt - Q.ema) * 0.08;
  if (++Q.n >= 30) { Q.n = 0; if (Q.ema > 24 && Q.q > 0.6) { Q.q = Math.max(0.6, Q.q - 0.2); Q.ema = 17; Q.warm = 30; } }
  return Q.q;
}
function obDraw(r, ctx, W, H, now) {
  const c = OB, C = c.C, cv = $('gl');
  const t = Math.max(0, c.steps * OB_DT);
  const ghosts = r.players.map((p, pi) => (pi === c.me || !c.gh[pi] ? null : { pi, p, at: obGhostNow(c.gh[pi], now) })).filter(Boolean);
  const lead = ghosts.slice().sort((a, b) => b.at.z - a.at.z)[0];
  const f = c.p ? (c.p.dead > 0 ? (c.cam || c.p) : c.p) : lead ? lead.at : { x: 0, y: 1, z: 0 };
  const tgt = { x: f.x, y: f.y + 0.9, z: f.z };
  c.cam = c.cam ? { x: c.cam.x + (tgt.x - c.cam.x) * 0.25, y: c.cam.y + (tgt.y - c.cam.y) * 0.12, z: c.cam.z + (tgt.z - c.cam.z) * 0.25 } : tgt;
  const dist = W < 560 ? 11.5 : 10, cp = Math.cos(obCam.pitch), eye = [c.cam.x - Math.sin(obCam.yaw) * cp * dist, c.cam.y + Math.sin(obCam.pitch) * dist, c.cam.z - Math.cos(obCam.yaw) * cp * dist];
  const vp = obVP(eye, [c.cam.x, c.cam.y, c.cam.z], W / H);

  const s3 = sky3Frame({ c, C, r, now, W, H, eye, at: [c.cam.x, c.cam.y, c.cam.z], ghosts, t }), gl = s3 === 'off' ? obGL() : null;
  if (s3 === 'loading') liveText(ctx, 'Building the world…', W / 2, H / 2, 16, LC.ink);
  else if (s3 === 'ok') { /* drawn by skyview.js */ }
  else if (gl) {
    const q = obQual(now), qs = coarse() ? Math.max(0.75, Math.min(1, q + 0.15)) : 1, pw = Math.round(W * LV.dpr * qs), ph = Math.round(H * LV.dpr * qs);
    if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
    const TH = OB_THEMES[C.theme || 0], u = GLS.u, T = now / 1000, v3 = (loc, a) => gl.uniform3f(loc, a[0], a[1], a[2]);
    v3(u.uFog, TH.low); v3(u.uSky, TH.high); v3(u.uSun, TH.dir); v3(u.uSunCol, TH.sun); v3(u.uAmb, TH.amb); v3(u.uEye, eye); v3(u.uCloud, TH.cloud);
    v3(u.uRight, GLS.axes[0]); v3(u.uUp, GLS.axes[1]); v3(u.uFwd, GLS.axes[2]);
    gl.uniform1f(u.uTime, T % 10000); gl.uniform1f(u.uStar, TH.star); gl.uniform1f(u.uAsp, W / H);
    GLS.op.length = 0; GLS.bl.length = 0; GLS.cur = GLS.op;
    const near = z => z < c.cam.z + 125 && z > eye[2] - 30, rock = [0.5, 0.42, 0.36], bark = [0.42, 0.3, 0.2], me3 = c.p || c.cam;
    const tree = (x, y, z, k, n) => {
      obM('drum', 2, x, y + 0.7 * k, z, 0.3 * k, 1.4 * k, 0.3 * k, bark);
      if (C.theme === 1) { obM('cone', 8, x, y + 1.7 * k, z, 1.5 * k, 1.5 * k, 1.5 * k, TH.leaf); obM('cone', 8, x, y + 2.5 * k, z, 1.1 * k, 1.3 * k, 1.1 * k, TH.leaf.map(v => v * 1.12)); }
      else { obM('ball', 8, x, y + 1.9 * k, z, 1.7 * k, 1.5 * k, 1.7 * k, TH.leaf); obM('ball', 8, x + 0.45 * k * Math.cos(n), y + 2.5 * k, z + 0.45 * k * Math.sin(n), 1.15 * k, 1.05 * k, 1.15 * k, TH.leaf.map(v => v * 1.14)); obM('ball', 8, x - 0.5 * k * Math.cos(n), y + 1.6 * k, z - 0.4 * k * Math.sin(n), 1.05 * k, 0.95 * k, 1.05 * k, TH.leaf.map(v => v * 0.9)); }
    };
    const fade = [], glow = [], hid = [];
    const NS = { nosh: 1 }, night = TH.star > 0.5, lampA = night ? 0.3 : TH.star > 0.1 ? 0.2 : 0.07, PET = [[1, 0.42, 0.5], [1, 0.86, 0.3], [0.96, 0.96, 1], [0.7, 0.5, 1]], gHi = TH.grass.map(v => Math.min(1, v * 1.25));
    const deco = (b, top) => {                                         // what grows on a grassy top: tufts, flowers, stones, toadstools
      if (b.z > c.cam.z + 55 || b.z < eye[2] - 8) return;
      const n = Math.min(10, Math.round(b.w * b.d * 0.55));
      for (let k = 0; k < n; k++) {
        const x = b.x + (obH(b.i, k) - 0.5) * (b.w - 0.5), z = b.z + (obH(b.i + 31, k) - 0.5) * (b.d - 0.5), kind = obH(b.i + 7, k), sw = Math.sin(T * 1.7 + x + z) * 0.12;
        if (kind < 0.5) { for (let j = 0; j < 3; j++) obM('cone', 8, x + (j - 1) * 0.11, top + 0.15, z + (j % 2) * 0.1, 0.13, 0.3 + j * 0.05, 0.13, j === 1 ? gHi : TH.grass, { nosh: 1, tilt: sw + (j - 1) * 0.25 }); }
        else if (kind < 0.78) { obM('drum', 8, x, top + 0.15, z, 0.04, 0.3, 0.04, TH.leaf, NS); obM('ball', 8, x, top + 0.33, z, 0.2, 0.11, 0.2, PET[k % 4], NS); obM('ball', 8, x, top + 0.36, z, 0.08, 0.08, 0.08, [1, 0.8, 0.2], NS); }
        else if (kind < 0.92) { const q = 0.6 + obH(b.i, k + 9) * 0.7; obM('ball', 2, x, top + 0.06, z, 0.55 * q, 0.36 * q, 0.46 * q, [0.62, 0.62, 0.66], { yaw: k }); }
        else { obM('drum', 8, x, top + 0.12, z, 0.08, 0.24, 0.08, [0.95, 0.92, 0.84], NS); obM('ball', 8, x, top + 0.26, z, 0.26, 0.16, 0.26, night ? [0.4, 0.95, 0.9] : [0.9, 0.3, 0.3], NS); if (night) glow.push(['ball', x, top + 0.26, z, 0.7, 0.5, 0.7, [0.4, 1, 0.9], 0.18]); }
      }
    };
    const lamp = (x, y, z) => { obM('drum', 0, x, y + 0.75, z, 0.1, 1.5, 0.1, [0.28, 0.26, 0.3]); obM('box', 0, x, y + 1.58, z, 0.3, 0.06, 0.3, [0.28, 0.26, 0.3]); obM('ball', 5, x, y + 1.76, z, 0.26, 0.3, 0.26, [1, 0.84, 0.5], NS); if (TH.star > 0.1) glow.push(['ball', x, y + 1.76, z, 1.5, 1.5, 1.5, [1, 0.8, 0.4], lampA]); };
    for (const s of C.far) {                                           // mountain islands on the horizon, some with a waterfall
      if (s.z > c.cam.z + 190 || s.z < eye[2] - 60) continue;
      const hh = s.w * 0.7;
      obM('drum', 1, s.x, s.y, s.z, s.w, 3, s.w * 0.8, TH.grass, { col2: rock, lip: 0.12, nosh: 1 });
      obM('cone', 2, s.x, s.y - 1.5 - hh / 2, s.z, s.w * 0.96, -hh, s.w * 0.77, rock, NS);
      for (const [px, pz, k] of s.peaks) { const ph2 = s.w * 0.55 * k, pw2 = s.w * 0.42 * k; obM('cone', 2, s.x + px * s.w, s.y + 1.4 + ph2 / 2, s.z + pz * s.w, pw2, ph2, pw2, [0.52, 0.5, 0.56], NS); obM('cone', 8, s.x + px * s.w, s.y + 1.4 + ph2 * 0.86, s.z + pz * s.w, pw2 * 0.29, ph2 * 0.29, pw2 * 0.29, [0.97, 0.98, 1], NS); }
      for (const [tx, tz, k] of s.trees) { const x = s.x + tx * s.w, z = s.z + tz * s.w; obM('drum', 2, x, s.y + 1.5 + 0.5 * k, z, 0.3 * k, k, 0.3 * k, bark, NS); obM('ball', 8, x, s.y + 1.5 + 1.5 * k, z, 1.6 * k, 1.5 * k, 1.6 * k, TH.leaf, NS); }
      if (s.fall) { const fx = s.x - s.s * s.w * 0.47, fz = s.z + s.w * 0.1; glow.push(['box', fx, s.y - 16, fz, 1.6, 34, 1.6, [0.82, 0.93, 1], 0.42 + 0.06 * Math.sin(T * 9 + s.z)]); glow.push(['box', fx + 0.5, s.y - 16, fz, 0.5, 34, 1.8, [1, 1, 1], 0.4]); glow.push(['ball', fx, s.y - 33, fz, 9, 5, 9, [0.9, 0.96, 1], 0.2]); }
    }
    for (const q of C.balloons) {                                      // hot-air balloons drifting by
      if (!near(q.z)) continue;
      const BC = [[0.93, 0.3, 0.3], [1, 0.74, 0.2], [0.3, 0.62, 0.95], [0.6, 0.42, 0.9], [0.25, 0.75, 0.55]][q.c], by = q.y + Math.sin(T * 0.5 + q.z) * 0.7, bx = q.x + Math.sin(T * 0.13 + q.z) * 3;
      obM('ball', 8, bx, by, q.z, 3.4, 3.8, 3.4, BC, NS); obM('ball', 8, bx, by + 0.02, q.z, 3.46, 1.1, 3.46, [1, 0.97, 0.9], NS); obM('cone', 8, bx, by - 2.1, q.z, 2.3, -1.7, 2.3, BC.map(v => v * 0.82), NS); obM('box', 3, bx, by - 3.5, q.z, 0.7, 0.6, 0.7, [0.6, 0.42, 0.26], NS);
      if (night) glow.push(['ball', bx, by - 2.6, q.z, 1.2, 1.2, 1.2, [1, 0.7, 0.3], 0.5]);
    }
    for (const s of C.isles) {                                         // islands off to the sides: grass over rock, tapering to a point below
      if (!near(s.z) || Math.hypot(s.x - eye[0], s.z - eye[2]) < s.w * 0.5 + 7) continue;
      const hh = Math.min(s.w, s.d) * 0.8;
      obM('box', 1, s.x, s.y, s.z, s.w, 0.9, s.d, TH.grass, { col2: rock, lip: 0.3 });
      obM('cone', 2, s.x, s.y - 0.45 - hh / 2, s.z, s.w * 0.96, -hh, s.d * 0.96, rock);
      obM('ball', 2, s.x + s.w * 0.3, s.y + 0.5, s.z - s.d * 0.28, 0.9, 0.6, 0.8, [0.6, 0.6, 0.62]);
      s.trees.forEach(([tx, tz, k], n) => tree(s.x + tx, s.y + 0.4, s.z + tz, k, n * 2.1 + s.z));
    }
    for (const b of C.boxes) {
      if (b.z - b.d / 2 > c.cam.z + 120 || b.z + b.d / 2 < eye[2] - 30) continue;
      const top = b.y + b.h / 2;
      if (b.type === 'lava') { obM('box', 7, b.x, b.y, b.z, b.w, b.h, b.d, [0.95, 0.3, 0.12]); continue; }
      if (b.type === 'ghost') { hid.push(b); continue; }
      if (b.type === 'boost') {                                        // a launch pad: stone, a lit plate, arrows that run forwards
        obM('box', 2, b.x, b.y, b.z, b.w, b.h, b.d, [0.5, 0.54, 0.66], { tex: 1 }); obM('cone', 2, b.x, b.y - b.h / 2 - 0.8, b.z, b.w * 0.9, -1.6, b.d * 0.9, [0.4, 0.42, 0.52]);
        obM('box', 5, b.x, top + 0.03, b.z, b.w * 0.82, 0.05, b.d * 0.82, [0.2, 0.75 + 0.2 * Math.sin(T * 6), 1], NS);
        for (let k = 0; k < 3; k++) { const f = (T * 1.4 + k / 3) % 1; obM('cone', 5, b.x, top + 0.5 + f * 2.2, b.z + 0.6 + f * 3.4, 1.1, 0.9, 0.5, [0.6, 1, 1], { tilt: 1.05, a: 1, nosh: 1 }); glow.push(['ball', b.x, top + 0.5 + f * 2.2, b.z + 0.6 + f * 3.4, 1.4, 1.4, 1.4, [0.4, 0.9, 1], 0.2 * (1 - f)]); }
        glow.push(['drum', b.x, top + 1.6, b.z, b.w * 0.8, 3.2, b.d * 0.8, [0.4, 0.9, 1], 0.12 + 0.04 * Math.sin(T * 5)]);
        continue;
      }
      if (b.type === 'bounce') {                                       // a mushroom to bounce on
        obM('drum', 8, b.x, b.y - 0.1, b.z, b.w * 0.42, b.h * 0.8, b.d * 0.42, [0.95, 0.92, 0.84]);
        obM('ball', 8, b.x, top - 0.12, b.z, b.w * 1.12, 0.9, b.d * 1.12, [0.88, 0.22, 0.26]);
        for (let k = 0; k < 5; k++) obM('ball', 8, b.x + Math.cos(k * 1.26) * b.w * 0.3, top + 0.2, b.z + Math.sin(k * 1.26) * b.d * 0.3, 0.34, 0.2, 0.34, [1, 1, 1]);
        continue;
      }
      if (b.type === 'vanish') {
        const col = [0.98, 0.84, 0.36];
        if (b.gone >= 0) { if (t < b.gone + 0.45) fade.push([b, col, 0.4 + 0.6 * (1 - (t - b.gone) / 0.45)]); else if (t > b.gone + 2.8) fade.push([b, col, (t - b.gone - 2.8) / 0.4]); continue; }
        obM('box', 9, b.x, b.y, b.z, b.w, b.h * 0.5, b.d, col); continue;
      }
      const M = OB_MAT[b.kind] || OB_MAT[''], big = b.w > 2 && b.d > 2;
      if (b.type === 'check' || b.type === 'finish') {
        const fin = b.type === 'finish', got = c.p && C.checks.indexOf(b.i) <= c.p.cp;
        obM('box', 2, b.x, b.y, b.z, b.w, b.h, b.d, fin ? [0.98, 0.8, 0.3] : [0.86, 0.83, 0.76], { tex: 1 });
        obM('box', 2, b.x, top + 0.04, b.z - b.d / 2 + 0.2, b.w, 0.08, 0.4, fin ? [1, 0.9, 0.5] : [0.7, 0.66, 0.6]); obM('box', 2, b.x, top + 0.04, b.z + b.d / 2 - 0.2, b.w, 0.08, 0.4, fin ? [1, 0.9, 0.5] : [0.7, 0.66, 0.6]);
        if (b.z < c.cam.z + 70) { lamp(b.x + b.w / 2 - 0.4, top, b.z + b.d / 2 - 0.4); lamp(b.x + b.w / 2 - 0.4, top, b.z - b.d / 2 + 0.4); }
        if (fin) { const G = [1, 0.82, 0.32]; for (const sd of [-1, 1]) { obM('drum', 9, b.x + sd * (b.w / 2 - 0.5), top + 2, b.z, 0.5, 4, 0.5, G); obM('ball', 9, b.x + sd * (b.w / 2 - 0.5), top + 4.15, b.z, 0.8, 0.8, 0.8, G); }
          obM('box', 9, b.x, top + 3.7, b.z, b.w - 0.6, 0.4, 0.4, G); for (const sd of [-1, 1]) obM('cone', 9, b.x, top + 5 + sd * 0.42, b.z, 0.9, 0.84 * sd, 0.9, [1, 0.9, 0.4], { yaw: T * 1.5 }); glow.push(['ball', b.x, top + 5, b.z, 2.6, 2.6, 2.6, [1, 0.9, 0.5], 0.22 + 0.06 * Math.sin(T * 4)]); }
        obM('drum', 2, b.x, top + 0.03, b.z, 2.6, 0.06, 2.6, fin ? [1, 0.9, 0.5] : got ? [0.45, 0.85, 0.55] : [0.7, 0.72, 0.8]);
        obM('cone', 2, b.x, b.y - b.h / 2 - 1.3, b.z, b.w * 0.9, -2.6, b.d * 0.9, rock);
        obM('drum', 0, b.x - b.w / 2 + 0.4, top + 1.6, b.z, 0.12, 3.2, 0.12, [0.32, 0.3, 0.34]);
        obM('box', 8, b.x - b.w / 2 + 0.95, top + 2.7 + Math.sin(T * 3 + b.z) * 0.03, b.z + Math.sin(T * 4 + b.z) * 0.07, 1.1, 0.7, 0.05, fin ? [0.14, 0.14, 0.2] : got ? [0.3, 0.8, 0.45] : [0.86, 0.3, 0.3]);
        if (!got && b.z > c.cam.z + 9) glow.push(['drum', b.x, top + 5, b.z, 2.3, 10, 2.3, fin ? [1, 0.85, 0.4] : [0.7, 0.8, 1], fin ? 0.16 : 0.09]);
      } else if (M[0] === 1) {
        obM('box', 1, b.x, b.y, b.z, b.w, b.h, b.d, TH.grass, { col2: M[2], lip: 0.26 / b.h }); deco(b, top);
        if (big && !b.mv) { const hh = Math.min(b.w, b.d) * 0.75; obM('cone', 2, b.x, b.y - b.h / 2 - hh / 2, b.z, b.w * 0.94, -hh, b.d * 0.94, M[2].map(v => v * 0.9)); }
        if (b.kind === 'secret') tree(b.x - 1.6, top - 0.1, b.z - 1.5, 0.9, b.z);
      } else if (M[0] === 3) {
        obM('box', 3, b.x, b.y + 0.25, b.z, b.w, b.h * 0.5, b.d, M[1]);
        for (const e of [-1, 1]) for (const q of [-1, 1]) obM('drum', 2, b.x + q * (b.w / 2 - 0.08), b.y - 0.2, b.z + e * (b.d / 2 - 0.3), 0.22, 1.5, 0.22, bark);
      } else {
        obM('box', 2, b.x, b.y, b.z, b.w, b.h, b.d, M[1], { tex: 1 });
        if (b.mv) { obM('drum', 5, b.x, b.y - b.h / 2 - 0.06, b.z, b.w * 0.7, 0.1, b.d * 0.7, [0.5, 0.92, 1]); glow.push(['cone', b.x, b.y - b.h / 2 - 0.9, b.z, b.w * 0.7, -1.6, b.d * 0.7, [0.5, 0.9, 1], 0.16 + 0.06 * Math.sin(T * 4 + b.z)]); }   // held up by magic
        else if (big) obM('cone', 2, b.x, b.y - b.h / 2 - 0.9, b.z, b.w * 0.9, -1.8, b.d * 0.9, M[1].map(v => v * 0.8));
      }
    }
    for (const s of C.swings) {                                        // hammers on chains, hung from a floating beam
      if (Math.abs(s.z - c.cam.z) > 110) continue;
      const a = s.amp * Math.sin(t * 6.2832 / s.per + s.ph), hx = s.x + Math.sin(a) * s.len, hy = s.y - Math.cos(a) * s.len;
      obM('box', 2, s.x, s.y + 0.2, s.z, 3.4, 0.5, 0.7, [0.34, 0.32, 0.4]); obM('drum', 5, s.x, s.y - 0.1, s.z, 0.5, 0.12, 0.5, [0.5, 0.92, 1], NS); glow.push(['cone', s.x, s.y + 1.2, s.z, 2.2, 1.6, 0.8, [0.5, 0.9, 1], 0.14]);
      obM('drum', 0, s.x, s.y, s.z, 0.12, s.len - 0.5, 0.12, [0.3, 0.3, 0.36], { tilt: a, yaw: -1.5708, pivot: 0.5 });
      obM('ball', 2, hx, hy, s.z, 1.5, 1.5, 1.5, [0.3, 0.3, 0.38]); obM('drum', 7, hx, hy, s.z, 1.56, 0.34, 1.56, [0.95, 0.3, 0.12], { tilt: 1.5708, nosh: 1 });
      for (let k = 0; k < 6; k++) { const q = k * 1.047 + a; obM('cone', 2, hx + Math.cos(q) * 0.85, hy + Math.sin(q) * 0.85, s.z, 0.3, 0.3, 0.5, [0.75, 0.75, 0.8], NS); }
    }
    for (const w of C.wheels) {                                        // the carousel's hub and spokes
      if (Math.abs(w.z - c.cam.z) > 110) continue;
      const a0 = t * 6.2832 / w.per + w.ph;
      obM('drum', 2, w.x, w.y - 1.6, w.z, 1, 2.2, 1, [0.4, 0.38, 0.46]); obM('cone', 2, w.x, w.y - 3.6, w.z, 2.4, -2.2, 2.4, [0.36, 0.34, 0.42]); obM('ball', 5, w.x, w.y + 0.25, w.z, 0.6, 0.6, 0.6, [1, 0.8, 0.4], NS);
      for (let k = 0; k < 2; k++) obM('box', 3, w.x, w.y - 0.75, w.z, w.r * 2, 0.22, 0.4, [0.62, 0.45, 0.28], { yaw: -(a0 + k * 1.5708) });
    }
    for (const s of C.spins) {
      if (Math.abs(s.z - c.cam.z) > 110) continue;
      obM('drum', 2, s.x, s.y, s.z, 0.8, 0.95, 0.8, [0.36, 0.36, 0.42]); obM('ball', 5, s.x, s.y + 0.6, s.z, 0.4, 0.4, 0.4, [1, 0.5, 0.3]);
      for (let k = 0; k < (s.two ? 2 : 1); k++) obM('box', 7, s.x, s.y, s.z, s.len, 0.42, 0.42, [0.95, 0.3, 0.12], { yaw: -(t * 6.2832 / s.per + s.ph + k * 1.5708) });
    }
    for (const it of C.items) {                                        // Adventure: gems, feathers, portals
      if (!near(it.z)) continue;
      const by = it.y + Math.sin(T * 2.2 + it.x + it.z) * 0.14;
      if (it.type === 'gem') { if (it.got) continue; const o = { yaw: T * 2 + it.z }; obM('cone', 9, it.x, by + 0.2, it.z, 0.44, 0.4, 0.44, [0.3, 0.86, 1], o); obM('cone', 9, it.x, by - 0.2, it.z, 0.44, -0.4, 0.44, [0.2, 0.7, 0.95], o); glow.push(['ball', it.x, by, it.z, 1, 1, 1, [0.5, 0.95, 1], 0.14]); }
      else if (it.type === 'feather') { if (it.got) continue; obM('ball', 5, it.x, by, it.z, 0.2, 0.75, 0.07, [1, 1, 1], { yaw: T * 1.6, tilt: 0.5 }); glow.push(['ball', it.x, by, it.z, 1.3, 1.3, 1.3, [1, 1, 0.8], 0.2 + 0.08 * Math.sin(T * 5)]); }
      else if (it.type === 'portal') {
        for (let k = 0; k < 14; k++) { const a = k * 0.4488 + T * 1.3, q = 0.16 + 0.07 * Math.sin(T * 6 + k); obM('ball', 5, it.x, it.y + Math.sin(a) * 1.25, it.z + Math.cos(a) * 1.05, q, q, q, k % 2 ? [0.75, 0.5, 1] : [0.5, 0.9, 1]); }
        glow.push(['ball', it.x, it.y, it.z, 0.1, 2.3, 1.9, [0.55, 0.35, 1], 0.5 + 0.12 * Math.sin(T * 3)]); glow.push(['ball', it.x, it.y, it.z, 0.14, 1.4 + 0.2 * Math.cos(T * 2.4), 1.1 + 0.2 * Math.sin(T * 2), [0.9, 0.85, 1], 0.4]);
      }
    }
    for (const o of ghosts) obFigure(o.at, obRGB(pcol(o.pi)), 1, false, charBy((seatOf(S.r.players[o.pi]) || {}).ch));
    if (c.p && c.p.dead <= 0) obFigure(c.p, obRGB(pcol(c.me)), 1, (c.p.wing || 0) > t, charBy((seatOf(S.r.players[c.me]) || {}).ch));
    GLS.cur = GLS.bl;
    for (const [b, col, al] of fade) obM('box', 9, b.x, b.y, b.z, b.w, b.h * 0.5, b.d, col, { a: Math.max(0, Math.min(1, al)) });
    for (const b of hid) {                                             // the hidden bridge: a shimmer from afar, a crystal step up close
      const dist = Math.hypot(b.x - me3.x, b.z - me3.z), a = Math.max(0, Math.min(1, 1 - (dist - 4.5) / 4));
      if (a > 0) obM('box', 9, b.x, b.y, b.z, b.w, b.h, b.d, [0.74, 0.6, 1], { a: 0.2 + 0.65 * a });
      for (let k = 0; k < 3; k++) { const tw = Math.max(0, Math.sin(T * 3 + k * 2.1 + b.x)), q = 0.1 * tw; obM('ball', 5, b.x + Math.sin(k * 2.4 + b.x) * 0.7, b.y + 0.5 + 0.25 * k, b.z + Math.cos(k * 1.7) * 0.7, q, q, q, [1, 0.95, 1], { a: tw }); }
    }
    for (const q of C.secrets) for (let k = 0; k < 3; k++) { const tw = Math.max(0, Math.sin(T * 2.6 + k * 2 + q.z)), d = 0.12 * tw; obM('ball', 5, q.from + q.s * (0.5 + k * 0.5), q.y + 0.7 + 0.3 * Math.sin(T + k), q.z + (k - 1) * 0.4, d, d, d, [1, 0.9, 1], { a: tw }); }
    for (const g of glow) obM(g[0], 5, g[1], g[2], g[3], g[4], g[5], g[6], g[7], { a: g[8] });
    { const dtf = Math.min(0.05, (now - (c.fxT || now)) / 1000); c.fxT = now; const F = c.fx || (c.fx = []);
      for (let k = F.length - 1; k >= 0; k--) { const e = F[k]; e.t += dtf; if (e.t >= e.life) { F.splice(k, 1); continue; } e.vy -= 9 * dtf; e.x += e.vx * dtf; e.y += e.vy * dtf; e.z += e.vz * dtf; const a = 1 - e.t / e.life, q = e.size * (0.5 + 0.5 * a); obM('ball', 5, e.x, e.y, e.z, q, q, q, e.col, { a: a * 0.9 }); }
      if (c.done && Math.random() < 0.12) { const b = C.boxes[C.checks[C.checks.length - 1]]; obFx(b.x + (Math.random() - 0.5) * 7, b.y + 5 + Math.random() * 4, b.z + (Math.random() - 0.5) * 4, 16, [[1, 0.5, 0.5], [1, 0.9, 0.4], [0.5, 0.9, 1], [0.8, 0.6, 1]][Math.floor(Math.random() * 4)], 5, 3, 1.1, 0.22); }
      const wrap = (v, m) => v - Math.floor(v / m) * m;
      for (let k = 0; k < 26; k++) { const x = c.cam.x + wrap(obH(k, 1) * 44 - c.cam.x, 44) - 22, z = c.cam.z + wrap(obH(k, 3) * 56 - c.cam.z, 56) - 16, y = c.cam.y + obH(k, 2) * 9 - 2 + Math.sin(T * 0.6 + k) * 0.8, tw = night ? Math.max(0, Math.sin(T * 1.6 + k * 2.4)) : 0.4; obM('ball', 5, x + Math.sin(T * 0.4 + k) * 0.8, y, z, 0.08, 0.08, 0.08, night ? [0.85, 1, 0.5] : [1, 1, 1], { a: tw }); }
      for (let k = 0; k < 5; k++) { const a = T * 0.22 + k * 0.33, x = c.cam.x + Math.sin(a) * 16 + (k - 2) * 1.1, y = c.cam.y + 9 + Math.sin(T * 0.6 + k) * 0.8 + Math.abs(k - 2) * 0.3, z = c.cam.z + 30 + Math.cos(a) * 12, fl = Math.sin(T * 7 + k) * 0.22, yw = a + 1.57; for (const sd of [-1, 1]) obM('box', 0, x + Math.cos(yw) * sd * 0.32, y + fl * 0.6, z - Math.sin(yw) * sd * 0.32, 0.66, 0.05, 0.22, [0.16, 0.16, 0.22], { yaw: yw, a: 0.9, flat: 1 }); }
    }
    for (const k of C.clouds) {
      if (!near(k.z) || (Math.abs(k.x - c.cam.x) < 20 && k.y > c.cam.y - 7) || Math.hypot(k.x - eye[0], k.z - eye[2]) < 16) continue;
      const x = k.x + Math.sin(T * 0.06 * k.sp + k.z) * 7;
      obM('ball', 8, x, k.y, k.z, k.w, k.w * 0.3, k.w * 0.55, TH.cloud, { a: 0.9 }); obM('ball', 8, x + k.w * 0.22, k.y + k.w * 0.1, k.z, k.w * 0.6, k.w * 0.34, k.w * 0.5, TH.cloud, { a: 0.9 }); obM('ball', 8, x - k.w * 0.26, k.y + k.w * 0.04, k.z + 0.3, k.w * 0.5, k.w * 0.26, k.w * 0.42, TH.cloud, { a: 0.9 });
    }
    for (const a of [c.p && c.p.dead <= 0 ? c.p : null, ...ghosts.map(o => o.at)]) {     // a shadow straight below: the only way to judge a landing
      if (!a) continue;
      let top = -1e9;
      for (const b of C.boxes) if (obSolid(b, t) && Math.abs(a.x - b.x) < b.w / 2 + 0.2 && Math.abs(a.z - b.z) < b.d / 2 + 0.2 && b.y + b.h / 2 <= a.y - OB_HH + 0.3) top = Math.max(top, b.y + b.h / 2);
      if (top > -1e8) { const k = Math.max(0.35, 1 - (a.y - OB_HH - top) / 9); obM('drum', 5, a.x, top + 0.03, a.z, 0.75 * k, 0.02, 0.75 * k, [0, 0, 0], { a: GLS.sh && q > 0.7 ? 0.2 : 0.34 }); }
    }
    const shOn = GLS.sh && q > 0.7;                                   // a device that is struggling gives up shadows before sharpness
    if (shOn) {
      const R = 30, fw = GLS.axes[2], lvp = obLVP([c.cam.x + fw[0] * 16, c.cam.y, c.cam.z + fw[2] * 16], TH.dir, R, GLS.sh.size);
      gl.bindTexture(gl.TEXTURE_2D, null); gl.bindFramebuffer(gl.FRAMEBUFFER, GLS.sh.fb); gl.viewport(0, 0, GLS.sh.size, GLS.sh.size);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.colorMask(false, false, false, false); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(u.uPass, 1); gl.uniform1f(u.uShOn, 0); gl.uniformMatrix4fv(u.uVP, false, lvp); gl.uniformMatrix4fv(u.uLVP, false, lvp);
      for (const k of GLS.op) if (!(k[9] && k[9].nosh)) obNow(k);
      gl.colorMask(true, true, true, true); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, GLS.sh.tex);
      gl.uniform1f(u.uPass, 0); gl.uniform1f(u.uShOn, 1.1 / GLS.sh.size);
    } else { gl.uniform1f(u.uPass, 0); gl.uniform1f(u.uShOn, 0); }
    gl.viewport(0, 0, pw, ph); gl.clearColor(TH.low[0], TH.low[1], TH.low[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(true);
    gl.uniformMatrix4fv(u.uVP, false, OB_ID); obNow(['box', 6, 0, 0, 0, 2, 2, 0, TH.high, null]);
    gl.enable(gl.DEPTH_TEST); gl.uniformMatrix4fv(u.uVP, false, vp);
    obNow(['box', 4, c.cam.x, C.minY - 8, c.cam.z + 60, 1400, 1, 1400, TH.sea, { flat: 1 }]);
    for (const k of GLS.op) obNow(k);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    for (const k of GLS.bl) obNow(k);
    gl.depthMask(true); GLS.calls = GLS.op.length * (shOn ? 2 : 1) + GLS.bl.length;
  } else liveText(ctx, 'This browser cannot draw 3D (WebGL is off).', W / 2, H / 2, 15, LC.ink);

  for (const o of ghosts) { const s = obProject(vp, o.at.x, o.at.y + 1.3, o.at.z, W, H); if (s && s[2] < 70) liveText(ctx, nameOf(o.p), s[0], s[1], Math.max(10, Math.min(15, 150 / s[2])), pcol(o.pi), 0.95); }
  if (c.p) {
    const p = c.p, prog = q => q.cp * 1000 + q.z, place = 1 + ghosts.filter(o => r.fin[o.p] !== undefined || (c.gh[o.pi].cp || 0) * 1000 + o.at.z > prog(p) || (!c.gh[o.pi].cp && o.at.z > p.z)).length;
    const ms = c.done ? c.fin : t * 1000;
    liveText(ctx, `Checkpoint ${p.cp}/${r.n}`, 14 + LV.inset, 22, 16, LC.ink, 1, 'left');
    liveText(ctx, `${['1st', '2nd', '3rd', '4th'][Math.min(3, place - 1)]} · ${(ms / 1000).toFixed(1)} s${p.falls ? ` · ${p.falls} ${p.falls === 1 ? 'fall' : 'falls'}` : ''}`, 14 + LV.inset, 45, 13, LC.ink, 1, 'left');
    if (C.adv) liveText(ctx, `◆ ${p.gems || 0} gems · −${((p.gems || 0) * 0.5).toFixed(1)} s${(p.wing || 0) > t ? ` · feather ${Math.ceil(p.wing - t)} s` : ''}`, 14 + LV.inset, 66, 13, LC.ink, 1, 'left');
    const bw = Math.min(220, W * 0.4), bx = W - bw - 14;                 // how far along everyone is
    ctx.fillStyle = LC.solid; ctx.globalAlpha = 0.8; rr(ctx, bx, 16, bw, 10, 5); ctx.fill(); ctx.globalAlpha = 1;
    for (const o of ghosts) { ctx.fillStyle = pcol(o.pi); ctx.beginPath(); ctx.arc(bx + bw * clamp01(o.at.z / C.zEnd), 21, 5, 0, 7); ctx.fill(); }
    ctx.fillStyle = pcol(c.me); ctx.strokeStyle = LC.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx + bw * clamp01(p.z / C.zEnd), 21, 6.5, 0, 7); ctx.fill(); ctx.stroke();
    { const k = 1 - (p.dcd || 0) / 1.6, x = 14 + LV.inset, y = C.adv ? 80 : 59, w = 74;
      ctx.globalAlpha = 0.85; ctx.fillStyle = LC.solid; rr(ctx, x, y, w, 9, 4.5); ctx.fill(); ctx.fillStyle = k >= 1 ? LC.near : LC.muted; rr(ctx, x, y, Math.max(9, w * k), 9, 4.5); ctx.fill(); ctx.globalAlpha = 1;
      liveText(ctx, k >= 1 ? 'dash ready' : 'dash', x + w + 8, y + 9, 12, LC.ink, 0.9, 'left'); }
    if (c.best && !c.done) liveText(ctx, `best ${secs(c.best)}`, W - 14, 46, 12, LC.ink, 0.85, 'right');
    if (p.dead > 0) liveText(ctx, 'Back you go', W / 2, H * 0.4, Math.max(15, W * 0.035), LC.warn);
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
  if (c.done && !r.over) { liveText(ctx, `Finished · ${secs(c.fin)} · ${'★'.repeat(obStars(C, c.fin))}${'☆'.repeat(3 - obStars(C, c.fin))}`, W / 2, H * 0.4, Math.max(18, W * 0.05), LC.ink); if (c.newBest) liveText(ctx, c.best ? `A new best! (was ${secs(c.best)})` : 'Your first time on the board', W / 2, H * 0.4 + Math.max(24, W * 0.055), Math.max(13, W * 0.028), LC.near); }
  liveCount(ctx, c, W, H, now);
}

const obStars = (C, ms) => (ms / 1000 <= C.len / 5.2 ? 3 : ms / 1000 <= C.len / 4.2 ? 2 : 1);   // three stars for a brisk clean run
function obStatus(r) {
  const playing = inRound(me);
  const order = r.players.slice().sort((a, b) => (r.fin[a] === undefined ? Infinity : r.fin[a]) - (r.fin[b] === undefined ? Infinity : r.fin[b]));
  const times = order.map(p => `${who(p)} ${r.fin[p] === undefined ? (r.over ? 'did not finish' : 'still running') : secs(r.fin[p])}`).join(' · ');
  if (r.over) return overSt(r, times, 'race', 'Run again');
  const hint = coarse() ? 'Left thumb runs, right thumb jumps. Hold Jump to go further; Dash for a burst.' : 'Arrows or WASD to run, Space to jump, Shift to dash, drag to look.';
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
    if (key === 'Shift' || key === 'f') { e.preventDefault(); if (on && !e.repeat) obIn.dash = true; return; }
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
  const db = $('obDash');
  db.addEventListener('pointerdown', e => { e.preventDefault(); db.classList.add('down'); if (live()) obIn.dash = true; });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) db.addEventListener(ev, () => db.classList.remove('down'));
  db.addEventListener('contextmenu', e => e.preventDefault());
}
