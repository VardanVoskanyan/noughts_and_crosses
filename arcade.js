'use strict';
/* Real-time games. Every browser moves its own piece, so steering is instant whatever the connection;
   the host referees (who crashed first, who finished) and passes each player's moves on to the others. */

const LIVE_KINDS = ['trail', 'race', 'circuit', 'obby'];
const COUNT_MS = 3000;
const TR_N = 44, TR_MS = 85, TR_GRACE = 450, TR_GAP = 2400, TR_LOST = 24;   // grid, ms per step, host waits
const RC_VW = 520, RC_DT = 1 / 120, RC_DNF = 15000, RC_SEND = 80;           // world units across the screen
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];                               // right, down, left, up

const isLive = r => !!r && LIVE_KINDS.includes(r.kind);
const liveKey = r => `${r.turnId}:${r.heat || 0}`;
const clamp01 = v => Math.max(0, Math.min(1, v));
const secs = ms => (ms / 1000).toFixed(2) + ' s';
const coarse = () => matchMedia('(pointer: coarse)').matches;

let TR = null, RC = null;       // this browser's view of the heat or race being played
let LC = null;                  // theme colours for the canvas
const LV = { w: 0, h: 0, dpr: 1, raf: 0, font: 'sans-serif', over: false, inset: 0, st: null, stAt: 0 };
let trEnding = '';              // host: the heat that is being wrapped up

/* ---------- host: referee ---------- */
function hostLiveStart(r) {
  const heat = r.heat;
  setTimeout(() => {
    if (!S || S.r !== r || r.over || r.phase !== 'count' || r.heat !== heat) return;
    r.phase = 'run'; push();
    if (r.kind === 'trail') trailCheckEnd(r);
  }, COUNT_MS);
}

function hostLive(sid, d) {
  const r = S.r;
  if (!isLive(r) || r.over || !d) return;
  const pi = r.players.indexOf(sid);
  if (pi < 0) return;
  const others = msg => { for (const [x] of conns) if (x !== sid) sendTo(x, msg); };

  if (r.kind === 'trail') {
    if (d.h !== r.heat || r.phase === 'gap' || !r.alive[sid] || !TR || TR.key !== liveKey(r)) return;
    const n = d.n, k = d.k;
    if (!Number.isInteger(n) || n <= TR.lastN[pi] || !Number.isInteger(k) || k < -1 || k >= r.n * r.n) return;
    TR.lastN[pi] = n;
    if (k === -1) return trailKill(r, pi, n);
    const o = TR.grid[k];
    if (o !== -1) {                              // the square is taken: whoever got there later crashed
      const m = TR.at[k];
      if (o === pi || n >= m) { trailKill(r, pi, n); if (o !== pi && n === m) trailKill(r, o, m); return; }
      trailKill(r, o, m);                        // this move was earlier but arrived later
    }
    trSet(pi, n, k);
    others({ t: 'lv', h: r.heat, p: pi, n, k });
    return;
  }

  if (r.kind === 'obby') {
    if (d.a === 'pos') {
      if (![d.x, d.y, d.z].every(Number.isFinite)) return;
      const msg = { t: 'lv', a: 'pos', p: pi, x: d.x, y: d.y, z: d.z, f: d.f | 0, r: Number.isFinite(d.r) ? d.r : 0, c: d.c | 0 };
      obGhost(msg); others(msg);
    } else if (d.a === 'fin') {
      if (r.fin[sid] !== undefined || !Number.isFinite(d.ms) || d.ms < obCourse(r.seed, r.n, r.adv).len / 10 * 1000 * (r.adv ? 0.3 : 1)) return;   // faster than anyone can run
      r.fin[sid] = Math.round(d.ms);
      push(); raceCheckEnd(r);
    }
    return;
  }
  if (r.kind === 'circuit') {
    if (d.a === 'pos') {
      if (!Number.isFinite(d.x) || !Number.isFinite(d.y) || !CT_CARS[d.c]) return;
      const msg = { t: 'lv', a: 'pos', p: pi, x: d.x, y: d.y, f: d.f | 0, l: d.l | 0, i: d.i | 0, c: d.c };
      ctGhost(msg); others(msg);
    } else if (d.a === 'fin') {
      if (r.fin[sid] !== undefined || !Number.isFinite(d.ms) || d.ms < r.laps * ctTrack(r.track).len / 460 * 1000) return;   // faster than any car can go
      r.fin[sid] = Math.round(d.ms);
      push(); raceCheckEnd(r);
    }
    return;
  }

  if (d.a === 'pos') {
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) return;
    const msg = { t: 'lv', a: 'pos', p: pi, x: d.x, y: d.y, f: d.f | 0 };
    rcGhost(msg); others(msg);
  } else if (d.a === 'trap') {
    const to = r.players[d.to];
    if (!Number.isInteger(d.to) || to === undefined || to === sid || r.fin[to] !== undefined) return;
    const msg = { t: 'lv', a: 'trap', from: pi, kind: rnd(2) ? 'h' : 'b' };
    if (to === me) rcTrap(msg); else sendTo(to, msg);
  } else if (d.a === 'fin') {
    if (r.fin[sid] !== undefined || !Number.isFinite(d.ms) || d.ms < r.len * 2.5) return;   // faster than the top speed
    r.fin[sid] = Math.round(d.ms);
    push(); raceCheckEnd(r);
  }
}

function trailKill(r, pi, n) {
  const sid = r.players[pi];
  if (!r.alive[sid]) return;
  r.alive[sid] = false; r.dead[sid] = n;
  trDead(pi, n);
  broadcast({ t: 'lvDead', h: r.heat, p: pi, n });
  push(); trailCheckEnd(r);
}

// One player left (or none): wait a moment for moves still on their way, then score the heat.
function trailCheckEnd(r) {
  const key = liveKey(r), heat = r.heat;
  if (r.phase !== 'run' || trEnding === key || r.players.filter(p => r.alive[p]).length > 1) return;
  trEnding = key;
  setTimeout(() => {
    if (!S || S.r !== r || r.heat !== heat || r.phase !== 'run') return;
    const left = r.players.filter(p => r.alive[p]);
    let w = left.length === 1 ? left[0] : -1;
    if (!left.length) {                          // everyone crashed: whoever lasted longest takes it
      const when = p => (r.dead[p] === undefined ? -1 : r.dead[p]), top = Math.max(...r.players.map(when)), last = r.players.filter(p => when(p) === top);
      if (last.length === 1) w = last[0];
    }
    r.hw = w;
    if (w !== -1 && ++r.pts[w] >= r.goal) { r.phase = 'over'; finish([w]); push(); return; }
    r.phase = 'gap'; push();
    setTimeout(() => {
      if (!S || S.r !== r || r.heat !== heat) return;
      r.heat++; r.phase = 'count'; r.alive = fill(r.players, p => isOn(p)); r.dead = {}; r.hw = null;
      push(); hostLiveStart(r);
    }, TR_GAP);
  }, TR_GRACE);
}

// The race ends when everyone still here has finished, or a while after the first one did.
function raceCheckEnd(r) {
  if ((r.kind !== 'race' && r.kind !== 'circuit' && r.kind !== 'obby') || r.over || !Object.keys(r.fin).length) return;
  const end = () => {
    if (!S || S.r !== r || r.over) return;
    const best = Math.min(...Object.values(r.fin));
    r.phase = 'over'; finish(r.players.filter(p => r.fin[p] === best)); push();
  };
  if (r.players.every(p => r.fin[p] !== undefined || !isOn(p))) return end();
  if (!r.dl) { r.dl = true; setTimeout(end, dnfMs(r)); push(); }
}
function liveSeatLeft() { if (isLive(S.r)) raceCheckEnd(S.r); }

// Someone (re)joined: tell them how far the countdown is and what is on the board.
function liveSync(sid) {
  const r = S.r, st = r && r.kind === 'trail' ? TR : r && r.kind === 'circuit' ? CT : r && r.kind === 'obby' ? OB : RC;
  if (!isLive(r) || r.over || !st || st.key !== liveKey(r)) return;
  const d = { t: 'lvSync', key: st.key, left: Math.round(st.t0 - performance.now()) };
  if (r.kind === 'trail') { d.g = Array.from(TR.grid); d.a = Array.from(TR.at); }
  sendTo(sid, d);
}

/* ---------- everyone else: what the host passes on ---------- */
function liveOnData(d) {
  const r = S && S.r;
  if (!isLive(r)) return;
  const pOk = p => Number.isInteger(p) && p >= 0 && p < r.players.length;
  if (d.t === 'lvSync') {
    const st = r.kind === 'trail' ? TR : r.kind === 'circuit' ? CT : r.kind === 'obby' ? OB : RC;
    if (!st || st.key !== d.key || !Number.isFinite(d.left)) return;
    if (d.left > 0) { st.t0 = performance.now() + Math.min(d.left, COUNT_MS); return; }
    st.ctl = false;                              // it is already under way: watch this one
    if (r.kind === 'trail' && Array.isArray(d.g) && Array.isArray(d.a) && d.g.length === TR.grid.length && d.a.length === TR.grid.length) {
      d.g.forEach((o, k) => { TR.grid[k] = pOk(o) ? o : -1; TR.at[k] = Number.isInteger(d.a[k]) ? d.a[k] : 0; });
      r.players.forEach((_, pi) => trHeadFrom(pi));
      TR.dirty = true;
    }
  } else if (r.kind === 'trail') {
    if (!TR || TR.key !== liveKey(r) || d.h !== r.heat || !pOk(d.p) || !Number.isInteger(d.n)) return;
    if (d.t === 'lvDead') trDead(d.p, d.n);
    else if (d.p !== TR.me && Number.isInteger(d.k) && d.k >= 0 && d.k < TR.grid.length) trSet(d.p, d.n, d.k);
  } else if (r.kind === 'obby') {
    if (d.t === 'lv' && d.a === 'pos' && pOk(d.p) && [d.x, d.y, d.z].every(Number.isFinite)) obGhost(d);
  } else if (r.kind === 'circuit') {
    if (d.t === 'lv' && d.a === 'pos' && pOk(d.p) && Number.isFinite(d.x) && Number.isFinite(d.y) && CT_CARS[d.c]) ctGhost(d);
  } else if (d.t === 'lv') {
    if (d.a === 'pos' && pOk(d.p) && Number.isFinite(d.x) && Number.isFinite(d.y)) rcGhost(d);
    else if (d.a === 'trap' && pOk(d.from)) rcTrap(d);
  }
}

/* ---------- light trails ---------- */
function trStart(r, pi) {
  const n = r.n, q = 8, m = n >> 1, slot = (pi + r.heat - 1) % Math.max(r.players.length, 2);
  return [[q, m, 0], [n - 1 - q, m - 1, 2], [m - 1, q, 1], [m, n - 1 - q, 3]][slot];
}
function trReset(r, fresh) {
  const n = r.n, now = performance.now();
  TR = { key: liveKey(r), n, t0: fresh ? now + COUNT_MS : now - 1e5, tick: 0, grid: new Int8Array(n * n).fill(-1), at: new Int32Array(n * n), heads: [],
         lastN: r.players.map(() => 0), gone: r.players.map(() => 0), me: r.players.indexOf(me), dir: 0, q: [], ctl: false, dirty: true, said: 4, layer: null };
  r.players.forEach((p, pi) => { const [x, y, d] = trStart(r, pi), k = y * n + x; TR.grid[k] = pi; TR.heads[pi] = { k, prev: k, t: 0, d }; });
  TR.ctl = fresh && TR.me >= 0 && !!r.alive[me];
  if (TR.me >= 0) TR.dir = TR.heads[TR.me].d;
}
function trSet(pi, n, k) {
  const h = TR.heads[pi];
  if (TR.layer && h.prev !== h.k) trSeg(TR.layer.getContext('2d'), h.prev, h.k, pi, LV.w / TR.n, 1);   // the step before is now final
  TR.grid[k] = pi; TR.at[k] = n;
  TR.heads[pi] = { k, prev: h.k, t: performance.now(), d: h.d };
}
function trHeadFrom(pi) {
  let best = -1;
  TR.grid.forEach((o, k) => { if (o === pi && (best < 0 || TR.at[k] > TR.at[best])) best = k; });
  if (best >= 0) TR.heads[pi] = { k: best, prev: best, t: 0, d: TR.heads[pi].d };
}
// A crash at step n: anything that player did from then on did not happen.
function trDead(pi, n) {
  TR.grid.forEach((o, k) => { if (o === pi && TR.at[k] >= n) TR.grid[k] = -1; });
  trHeadFrom(pi);
  TR.dirty = true;
  if (pi === TR.me) TR.ctl = false;
  if (!TR.gone[pi]) { TR.gone[pi] = performance.now(); beep(pi === TR.me ? [196, 147] : [330], pi === TR.me ? 0.16 : 0.06); }
}
function trTurn(d) {
  if (!TR || !TR.ctl) return;
  const base = TR.q.length ? TR.q[TR.q.length - 1] : TR.dir;
  if (d === base || d === (base + 2) % 4 || TR.q.length >= 2) return;
  TR.q.push(d);
}
function trTick(r, now) {
  const due = Math.floor((now - TR.t0) / TR_MS), n = TR.n;
  if (!TR.ctl) TR.tick = Math.max(TR.tick, due);
  while (TR.ctl && TR.tick < due) {
    const t = ++TR.tick, h = TR.heads[TR.me];
    if (TR.q.length) TR.dir = TR.q.shift();
    let x = h.k % n + DX[TR.dir], y = Math.floor(h.k / n) + DY[TR.dir];
    if (r.wrap) { x = (x + n) % n; y = (y + n) % n; }
    const k = x < 0 || y < 0 || x >= n || y >= n || TR.grid[y * n + x] !== -1 ? -1 : y * n + x;
    const msg = { t: 'lv', h: r.heat, n: t, k };
    if (isHost) hostLive(me, msg);
    else {
      if (k >= 0) trSet(TR.me, t, k);
      else { TR.ctl = false; if (!TR.gone[TR.me]) { TR.gone[TR.me] = now; beep([196, 147], 0.16); } }
      send(msg);
    }
  }
  if (isHost && r.phase === 'run') {             // a player who has gone quiet is out
    r.players.forEach((p, pi) => { if (p !== me && r.alive[p] && due - TR.lastN[pi] > TR_LOST) trailKill(r, pi, TR.lastN[pi] + 1); });
  }
}

const pcol = pi => { const s = seatOf(S.r.players[pi]); return LC.p[s ? s.c : pi % 4]; };
const trNear = (a, b, n) => { const d = Math.abs(a - b); return d === n || (d === 1 && Math.floor(a / n) === Math.floor(b / n)); };
function trSeg(ctx, a, b, pi, cs, f) {
  const n = TR.n, bx = (b % n + 0.5) * cs, by = (Math.floor(b / n) + 0.5) * cs;
  ctx.strokeStyle = ctx.fillStyle = pcol(pi); ctx.lineWidth = cs * 0.62; ctx.lineCap = 'round';
  ctx.beginPath();
  if (a !== b && trNear(a, b, n)) {
    const ax = (a % n + 0.5) * cs, ay = (Math.floor(a / n) + 0.5) * cs;
    ctx.moveTo(ax, ay); ctx.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f); ctx.stroke();
  } else if (f >= 1) { ctx.arc(bx, by, cs * 0.31, 0, 7); ctx.fill(); }
}
function trLayer(r, cs) {
  const cv = $('live'), n = TR.n;
  TR.layer = TR.layer || document.createElement('canvas');
  TR.layer.width = cv.width; TR.layer.height = cv.height;
  const ctx = TR.layer.getContext('2d');
  ctx.setTransform(LV.dpr, 0, 0, LV.dpr, 0, 0);
  TR.grid.forEach((o, k) => {
    if (o === -1) return;
    const h = TR.heads[o];
    if (h.k === k && h.prev !== k) return;       // still on its way there: drawn frame by frame
    const x = k % n, y = Math.floor(k / n), want = TR.at[k] - 1;
    let prev = k;
    for (let d = 0; d < 4; d++) {
      let px = x + DX[d], py = y + DY[d];
      if (r.wrap) { px = (px + n) % n; py = (py + n) % n; }
      if (px < 0 || py < 0 || px >= n || py >= n) continue;
      const j = py * n + px;
      if (TR.grid[j] === o && TR.at[j] === want) { prev = j; break; }
    }
    trSeg(ctx, prev, k, o, cs, 1);
    if (prev !== k && !trNear(prev, k, n)) trSeg(ctx, k, k, o, cs, 1);
  });
  TR.dirty = false;
}

function rr(ctx, x, y, w, h, rad) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.max(0, Math.min(rad, w / 2, h / 2))); else ctx.rect(x, y, w, h);
}
function liveText(ctx, text, x, y, px, color, alpha, align) {
  ctx.save();
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  ctx.font = `800 ${px}px ${LV.font}`; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = Math.max(2, px / 6); ctx.lineJoin = 'round'; ctx.strokeStyle = LC.bg; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
  ctx.restore();
}
// 3, 2, 1, Go: every browser counts from the moment it heard about the heat.
function liveCount(ctx, st, W, H, now) {
  const left = st.t0 - now;
  if (left > 0) {
    const num = Math.ceil(left / 1000), f = 1 - (left / 1000) % 1;
    if (num !== st.said) { st.said = num; beep([440], 0.12); }
    liveText(ctx, String(num), W / 2, H / 2, Math.min(W, H) * (0.3 - f * 0.08), LC.ink, 1 - f * 0.6);
  } else if (left > -700 && st.said !== -1) {
    if (st.said !== 0) { st.said = 0; beep([880], 0.25); }
    liveText(ctx, 'Go!', W / 2, H / 2, Math.min(W, H) * 0.2, LC.ink, 1 + left / 700);
  }
}

function trDraw(r, ctx, W, now) {
  const n = TR.n, cs = W / n, pos = (h, f) => {
    const bx = (h.k % n + 0.5) * cs, by = (Math.floor(h.k / n) + 0.5) * cs;
    if (h.prev === h.k || !trNear(h.prev, h.k, n)) return [bx, by];
    const ax = (h.prev % n + 0.5) * cs, ay = (Math.floor(h.prev / n) + 0.5) * cs;
    return [ax + (bx - ax) * f, ay + (by - ay) * f];
  };
  if (TR.dirty || !TR.layer) trLayer(r, cs);
  ctx.fillStyle = LC.solid; ctx.fillRect(0, 0, W, W);
  ctx.strokeStyle = LC.line; ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.beginPath();
  for (let i = 4; i < n; i += 4) { ctx.moveTo(i * cs, 0); ctx.lineTo(i * cs, W); ctx.moveTo(0, i * cs); ctx.lineTo(W, i * cs); }
  ctx.stroke(); ctx.globalAlpha = 1;
  ctx.drawImage(TR.layer, 0, 0, W, W);
  ctx.strokeStyle = r.wrap ? LC.muted : LC.ink; ctx.lineWidth = 3; ctx.setLineDash(r.wrap ? [7, 7] : []);
  rr(ctx, 1.5, 1.5, W - 3, W - 3, 13); ctx.stroke(); ctx.setLineDash([]);

  const waiting = now < TR.t0;
  TR.heads.forEach((h, pi) => {
    const col = pcol(pi), gone = TR.gone[pi], f = clamp01((now - h.t) / TR_MS), [x, y] = pos(h, f);
    if (!gone && h.prev !== h.k) trSeg(ctx, h.prev, h.k, pi, cs, f);
    if (gone) {
      const age = (now - gone) / 600;
      if (age < 1) { ctx.strokeStyle = col; ctx.globalAlpha = 1 - age; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, cs * (0.6 + age * 3), 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      ctx.strokeStyle = LC.ink; ctx.lineWidth = Math.max(2, cs * 0.22); ctx.lineCap = 'round'; ctx.beginPath();
      ctx.moveTo(x - cs * 0.5, y - cs * 0.5); ctx.lineTo(x + cs * 0.5, y + cs * 0.5); ctx.moveTo(x + cs * 0.5, y - cs * 0.5); ctx.lineTo(x - cs * 0.5, y + cs * 0.5); ctx.stroke();
      return;
    }
    ctx.save(); ctx.shadowColor = col; ctx.shadowBlur = cs * 1.4; ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, cs * 0.52, 0, 7); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, cs * 0.2, 0, 7); ctx.fill();
    if (pi === TR.me) { ctx.strokeStyle = LC.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, cs * (waiting ? 1.1 + Math.sin(now / 160) * 0.25 : 0.85), 0, 7); ctx.stroke(); }
    if (waiting) {                               // which way each one is about to go
      const dx = DX[h.d], dy = DY[h.d], ax = x + dx * cs * 2.1, ay = y + dy * cs * 2.1;
      ctx.fillStyle = col; ctx.beginPath();
      ctx.moveTo(ax + dx * cs * 0.8, ay + dy * cs * 0.8); ctx.lineTo(ax - dy * cs * 0.6, ay + dx * cs * 0.6); ctx.lineTo(ax + dy * cs * 0.6, ay - dx * cs * 0.6); ctx.fill();
      liveText(ctx, pi === TR.me ? 'You' : nameOf(r.players[pi]), Math.max(40, Math.min(W - 40, x)), y + (y > W / 2 ? -1 : 1) * cs * 2.6 * (dy ? -dy * (y > W / 2 ? -1 : 1) : 1), Math.max(12, cs * 1.25), col);
    }
  });
  if (LV.inset) liveText(ctx, r.players.map(p => `${who(p)} ${r.pts[p]}`).join(' · ') + ` · first to ${r.goal}`, W / 2, 16, 12, LC.ink, 0.85);
  liveCount(ctx, TR, W, W, now);
  if (r.phase === 'gap') liveText(ctx, r.hw === -1 ? 'No point' : `${r.hw === me ? 'You score' : nameOf(r.hw) + ' scores'}`, W / 2, W / 2, Math.max(18, W * 0.07), r.hw === -1 ? LC.ink : pcol(r.players.indexOf(r.hw)));
}

/* ---------- obstacle race ---------- */
function rcRng(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// The same seed lays the same course in every browser. Types: h hurdle (jump), b barrier (duck), w wide spikes (jump).
function rcCourse(seed, len) {
  const R = rcRng(seed), obs = [], bolts = [];
  let x = 640;
  while (x < len - 460) {
    const prog = x / len, roll = R(), type = roll < 0.44 ? 'h' : roll < 0.74 ? 'b' : 'w';
    const w = type === 'h' ? 20 : type === 'b' ? 40 + Math.floor(R() * 30) : 68, gap = 260 + R() * 200 - prog * 50, pick = R();
    obs.push({ x, w, type });
    let end = x + w;
    if (type === 'h' && R() < 0.2 + prog * 0.2) { const x2 = end + 150 + prog * 70; obs.push({ x: x2, w: 20, type: 'h' }); end = x2 + 20; }
    if (pick < 0.2 && type === 'h') bolts.push({ x: x + w / 2, y: 74 });                 // over a hurdle
    else if (pick < 0.48) bolts.push({ x: end + gap * 0.5, y: 16 });                      // on the ground
    else if (pick < 0.66 && gap > 330) bolts.push({ x: end + gap * 0.45, y: 78 });        // needs a jump of its own
    x = end + gap;
  }
  return { obs, bolts };
}
function rcReset(r, fresh) {
  const now = performance.now(), c = rcCourse(r.seed, r.len);
  RC = { key: liveKey(r), t0: fresh ? now + COUNT_MS : now - 1e5, said: 4, me: r.players.indexOf(me), ctl: false, obs: c.obs, items: c.bolts,
         x: 0, y: 0, vy: 0, v: 0, mul: 1, inv: 0, duck: false, down: false, jumpBuf: 0, bolts: 0, en: 1, rest: 0, tired: false, sprint: false, fast: false, steps: 0, done: false, coast: 1, fin: 0,
         last: 0, acc: 0, sent: 0, thrown: 0, shake: 0, warn: null, note: null, gh: {}, shown: -1 };
  RC.ctl = fresh && RC.me >= 0;
}
function rcEmit(msg) { if (isHost) hostLive(me, msg); else send(msg); }
function rcJump() { if (RC && RC.ctl && !RC.done) RC.jumpBuf = 0.14; }
function rcThrow() {
  const r = S && S.r, now = performance.now();
  if (!RC || !RC.ctl || RC.done || RC.bolts < 1 || now - RC.thrown < 500 || now < RC.t0) return;
  const rivals = r.players.map((p, pi) => ({ pi, p, g: RC.gh[pi] })).filter(o => o.pi !== RC.me && o.g && r.fin[o.p] === undefined);
  const ahead = rivals.filter(o => o.g.x > RC.x).sort((a, b) => a.g.x - b.g.x), behind = rivals.filter(o => o.g.x <= RC.x).sort((a, b) => b.g.x - a.g.x);
  const to = ahead[0] || behind[0];
  if (!to) return;
  RC.bolts--; RC.thrown = now; RC.note = { text: `Trap sent to ${nameOf(to.p)}`, t: now, col: pcol(to.pi) };
  beep([700, 500, 350], 0.05);
  rcEmit({ t: 'lv', a: 'trap', to: to.pi });
}
function rcGhost(d) {
  if (!RC) return;
  const now = performance.now(), g = RC.gh[d.p];
  RC.gh[d.p] = { x: d.x, y: d.y, f: d.f, t: now, v: g && now > g.t ? Math.max(0, Math.min(420, (d.x - g.x) / (now - g.t) * 1000)) : 0 };
}
// A rival dropped something on my course, a little way ahead.
function rcTrap(d) {
  const r = S && S.r;
  if (!RC || !RC.ctl || RC.done || !r) return;
  const type = d.kind === 'b' ? 'b' : 'h', w = type === 'b' ? 44 : 20;
  let x = RC.x + 330;
  while (RC.obs.some(o => x < o.x + o.w + 120 && x + w > o.x - 120)) x += 60;
  if (x > r.len - 200) return;
  const at = RC.obs.findIndex(o => o.x > x);
  RC.obs.splice(at < 0 ? RC.obs.length : at, 0, { x, w, type, by: d.from });
  RC.warn = { from: d.from, t: performance.now() };
  beep([880, 660, 880], 0.07);
}
function rcStep(r) {
  const c = RC, dt = RC_DT;
  c.steps++;
  c.mul = Math.min(1, c.mul + 0.45 * dt);
  c.inv = Math.max(0, c.inv - dt); c.shake = Math.max(0, c.shake - dt);
  if (c.done) c.coast = Math.max(0, c.coast - 0.9 * dt);
  c.fast = c.sprint && !c.done && !c.tired && c.en > 0;                 // sprinting spends energy; it comes back slowly, and an empty bar must refill a quarter first
  if (c.fast) { c.en = Math.max(0, c.en - dt / 2); c.rest = 0.6; if (c.en <= 0) c.tired = true; }
  else { c.rest = Math.max(0, c.rest - dt); if (c.rest <= 0) c.en = Math.min(1, c.en + dt / 7); if (c.tired && c.en >= 0.25) c.tired = false; }
  c.v = (235 + 105 * Math.min(1, c.x / r.len)) * c.mul * (c.fast ? 1.35 : 1) * (c.done ? c.coast : 1);
  c.x += c.v * dt;
  if (c.jumpBuf > 0) { c.jumpBuf -= dt; if (c.y <= 0 && !c.done) { c.vy = 640; c.y = 0.01; c.jumpBuf = 0; beep([520], 0.04); } }
  if (c.y > 0) { c.vy -= (c.down ? 5600 : 2200) * dt; c.y += c.vy * dt; if (c.y <= 0) { c.y = 0; c.vy = 0; } }   // holding duck in the air drops you fast
  c.duck = c.down && c.y <= 0;
  if (c.done) return;
  const H = c.duck ? 24 : 46;
  for (const o of c.obs) {
    if (o.x > c.x + 12) break;
    if (o.hit || o.x + o.w < c.x - 11) continue;
    if (!(o.type === 'b' ? c.y + H > 30 : c.y < (o.type === 'w' ? 14 : 34))) continue;
    o.hit = true;
    if (c.inv > 0) continue;
    c.mul = 0.35; c.inv = 1; c.shake = 0.3;
    beep([160, 120], 0.09);
  }
  for (const b of c.items) {
    if (b.x > c.x + 20) break;
    if (b.got || b.x < c.x - 20 || b.y + 12 < c.y || b.y - 12 > c.y + H) continue;
    b.got = true;
    if (c.bolts < 3) c.bolts++;
    beep([784, 1047], 0.05);
  }
  if (c.x >= r.len) { c.done = true; c.fin = Math.round(c.steps * dt * 1000); beep([659, 784, 1047], 0.09); rcEmit({ t: 'lv', a: 'fin', ms: c.fin }); }
}
function rcTick(r, now) {
  const c = RC;
  if (!c.ctl || now < c.t0) { c.last = Math.max(now, c.t0); return; }
  if (!c.last || c.last < c.t0) c.last = c.t0;
  let acc = c.acc + Math.min(30, (now - c.last) / 1000);
  c.last = now;
  while (acc >= RC_DT) { rcStep(r); acc -= RC_DT; }
  c.acc = acc;
  if (now - c.sent > RC_SEND) { c.sent = now; rcEmit({ t: 'lv', a: 'pos', x: Math.round(c.x), y: Math.round(c.y), f: (c.duck ? 1 : 0) | (c.inv > 0.4 ? 2 : 0) }); }
}

function rcRunner(ctx, x, gy, s, yU, col, duck, hurt, phase, alpha, tag, tagUp) {
  const w = (duck ? 34 : 24) * s, h = (duck ? 24 : 46) * s, lg = (duck ? 6 : 12) * s, air = yU > 0;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, gy - yU * s);
  if (hurt) ctx.rotate(-0.3);
  ctx.strokeStyle = col; ctx.lineWidth = 5 * s; ctx.lineCap = 'round';
  const sw = air ? 0.7 : Math.sin(phase);
  ctx.beginPath(); ctx.moveTo(-5 * s, -lg); ctx.lineTo(-5 * s + sw * 8 * s, -1.5 * s); ctx.moveTo(5 * s, -lg); ctx.lineTo(5 * s - sw * 8 * s, -1.5 * s); ctx.stroke();
  ctx.fillStyle = col; rr(ctx, -w / 2, -h, w, h - lg * 0.6, Math.min(w, h) * 0.42); ctx.fill();
  const ey = -h + (h - lg) * 0.36;
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(w * 0.2, ey, 4.4 * s, 0, 7); ctx.fill();
  ctx.fillStyle = '#16182c'; ctx.beginPath(); ctx.arc(w * 0.2 + 1.5 * s, ey + (hurt ? 1 : 0) * s, 2.1 * s, 0, 7); ctx.fill();
  ctx.restore();
  if (tag) liveText(ctx, tag, x, gy - yU * s - h - (12 + (tagUp || 0)) * s, Math.max(10, 12 * s), col, Math.min(1, alpha + 0.3));
}
function rcBolt(ctx, x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = col; ctx.globalAlpha *= 0.22; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill(); ctx.globalAlpha /= 0.22;
  ctx.beginPath(); ctx.moveTo(3, -11); ctx.lineTo(-6, 1.5); ctx.lineTo(-1, 1.5); ctx.lineTo(-3, 11); ctx.lineTo(6, -2.5); ctx.lineTo(1, -2.5); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function rcDraw(r, ctx, W, H, now) {
  const c = RC, s = W / RC_VW, gy = Math.round(LV.over ? Math.max(H * 0.6, Math.min(H * 0.8, H - 124)) : H * 0.8), gold = LC.near;
  const gx = g => g.x + g.v * Math.min(now - g.t, 250) / 1000;
  const lead = Math.max(0, ...Object.values(c.gh).map(gx)), focus = c.me >= 0 ? c.x : lead, cam = focus - RC_VW * 0.22;
  const sx = wx => (wx - cam) * s;
  ctx.save();
  if (c.shake > 0) ctx.translate((Math.random() - 0.5) * 10 * c.shake / 0.3, (Math.random() - 0.5) * 8 * c.shake / 0.3);

  const sky = ctx.createLinearGradient(0, 0, 0, gy);
  sky.addColorStop(0, LC.solid); sky.addColorStop(1, LC.soft2);
  ctx.fillStyle = sky; ctx.fillRect(-12, -12, W + 24, H + 24);
  for (const [par, amp, base, a] of [[0.12, 0.13, 0.5, 0.45], [0.3, 0.09, 0.66, 0.8]]) {   // far and near hills
    ctx.fillStyle = LC.soft; ctx.globalAlpha = a; ctx.beginPath(); ctx.moveTo(-12, gy);
    for (let px = -12; px <= W + 12; px += 12) { const wx = px / s + cam * par; ctx.lineTo(px, H * base - (Math.sin(wx * 0.011) + Math.sin(wx * 0.027 + 1.7) * 0.5) * amp * H); }
    ctx.lineTo(W + 12, gy); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = LC.soft; ctx.fillRect(-12, gy, W + 24, H - gy + 12);
  ctx.strokeStyle = LC.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-12, gy); ctx.lineTo(W + 12, gy);
  for (let wx = Math.floor(cam / 70) * 70; wx < cam + RC_VW + 70; wx += 70) { ctx.moveTo(sx(wx), gy + 10 * s); ctx.lineTo(sx(wx) - 16 * s, gy + 10 * s + (H - gy) * 0.5); }
  ctx.stroke();
  for (let wx = Math.max(1000, Math.ceil(cam / 1000) * 1000); wx < Math.min(r.len, cam + RC_VW + 50); wx += 1000) liveText(ctx, `${(r.len - wx) / 1000 | 0 || ''}${r.len - wx >= 1000 ? ' k left' : ''}`, sx(wx), gy + (H - gy) * 0.55, Math.max(10, 12 * s), LC.muted, 0.8);

  const fx = sx(r.len);                          // the finish
  if (fx < W + 40) {
    ctx.fillStyle = LC.ink; ctx.fillRect(fx - 2 * s, gy - 150 * s, 4 * s, 150 * s);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { ctx.fillStyle = (i + j) % 2 ? LC.ink : LC.solid; ctx.fillRect(fx + 2 * s + i * 11 * s, gy - 150 * s + j * 11 * s, 11 * s, 11 * s); }
  }
  if (sx(0) > -40) { ctx.fillStyle = LC.muted; ctx.fillRect(sx(0) + 14 * s, gy, 3 * s, H - gy); }

  for (const o of c.obs) {
    const x = sx(o.x), w = o.w * s;
    if (x > W + 20) break;
    if (x + w < -20) continue;
    const col = o.by !== undefined ? pcol(o.by) : o.type === 'b' ? LC.accent : LC.warn;
    ctx.globalAlpha = o.hit ? 0.3 : 1; ctx.fillStyle = col;
    if (o.type === 'b') {                        // a barrier hanging down: only a gap at the bottom
      rr(ctx, x, -20, w, gy - 30 * s + 20, 7 * s); ctx.fill();
      ctx.strokeStyle = LC.solid; ctx.lineWidth = 2.5 * s; ctx.lineCap = 'round'; ctx.beginPath();
      for (let k = 0; k < 3; k++) { const yy = gy - (44 + k * 16) * s; ctx.moveTo(x + w * 0.28, yy - 5 * s); ctx.lineTo(x + w / 2, yy); ctx.lineTo(x + w * 0.72, yy - 5 * s); }
      ctx.stroke();
    } else if (o.type === 'w') {
      ctx.beginPath(); ctx.moveTo(x, gy);
      for (let k = 0; k < 5; k++) { ctx.lineTo(x + (k + 0.5) * w / 5, gy - 14 * s); ctx.lineTo(x + (k + 1) * w / 5, gy); }
      ctx.fill();
    } else {
      rr(ctx, x, gy - 34 * s, w, 34 * s + 4, 5 * s); ctx.fill();
      ctx.fillStyle = LC.solid; ctx.globalAlpha *= 0.45; ctx.fillRect(x, gy - 25 * s, w, 5 * s); ctx.fillRect(x, gy - 13 * s, w, 5 * s);
    }
    ctx.globalAlpha = 1;
    if (o.by !== undefined && !o.hit) rcBolt(ctx, x + w / 2, gy - (o.type === 'b' ? 12 : 52) * s, s * 0.8, col);
  }
  for (const b of c.items) {
    const x = sx(b.x);
    if (x > W + 20) break;
    if (!b.got && x > -20) rcBolt(ctx, x, gy - b.y * s + Math.sin(now / 220 + b.x) * 2 * s, s, gold);
  }

  r.players.forEach((p, pi) => {                 // the others, as they were a moment ago
    const g = c.gh[pi];
    if (pi === c.me || !g) return;
    const x = sx(gx(g)), n = r.players.length, lane = c.me >= 0 ? (pi - c.me + n) % n : pi + 1;   // each a little further back, so they never hide one another
    if (x > -40 && x < W + 40) rcRunner(ctx, x, gy - lane * 5 * s, s * (1 - lane * 0.05), g.y, pcol(pi), !!(g.f & 1), !!(g.f & 2), gx(g) / 9, c.me >= 0 ? 0.6 : 1, nameOf(p), (lane - 1) * 13);
  });
  if (c.me >= 0 && c.fast) { ctx.strokeStyle = pcol(c.me); ctx.lineWidth = 2.5 * s; ctx.lineCap = 'round'; for (let k = 0; k < 3; k++) { const y = gy - (12 + k * 13) * s - c.y * s, x = sx(c.x) - (20 + (k * 7 + now / 30) % 14) * s; ctx.globalAlpha = 0.5 - k * 0.1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 16 * s, y); ctx.stroke(); } ctx.globalAlpha = 1; }
  if (c.me >= 0) rcRunner(ctx, sx(c.x), gy, s, c.y, pcol(c.me), c.duck, c.inv > 0.4, c.x / 9, c.inv > 0 && Math.floor(now / 70) % 2 ? 0.55 : 1, '');
  ctx.restore();

  // top: where everyone is on the course
  const x0 = 18 + LV.inset, x1 = W - 30, at = v => x0 + (x1 - x0) * clamp01(v / r.len);
  ctx.strokeStyle = LC.line; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, 16); ctx.lineTo(x1, 16); ctx.stroke();
  ctx.fillStyle = LC.ink; ctx.fillRect(x1 + 2, 7, 2.5, 18); ctx.fillRect(x1 + 4, 7, 9, 7);
  const where = r.players.map((p, pi) => [pi, r.fin[p] !== undefined ? r.len : pi === c.me ? c.x : c.gh[pi] ? gx(c.gh[pi]) : 0]);
  for (const [pi, v] of where.filter(a => a[0] !== c.me).concat(where.filter(a => a[0] === c.me))) {
    ctx.fillStyle = pcol(pi); ctx.beginPath(); ctx.arc(at(v), 16, pi === c.me ? 7.5 : 5.5, 0, 7); ctx.fill();
    if (pi === c.me) { ctx.strokeStyle = LC.ink; ctx.lineWidth = 2; ctx.stroke(); }
  }
  if (c.me >= 0) {
    for (let k = 0; k < 3; k++) { ctx.globalAlpha = k < c.bolts ? 1 : 0.22; rcBolt(ctx, 26 + LV.inset + k * 26, 46, 0.95, k < c.bolts ? gold : LC.muted); }
    ctx.globalAlpha = 1;
    { const ex = 26 + LV.inset + 78, ew = Math.min(96, W * 0.22);                 // sprint energy
      ctx.fillStyle = LC.line; rr(ctx, ex, 41, ew, 10, 5); ctx.fill();
      ctx.fillStyle = c.tired ? LC.muted : c.fast ? LC.warn : LC.near; rr(ctx, ex, 41, ew * c.en, 10, 5); ctx.fill();
      if (c.tired) { ctx.strokeStyle = LC.ink; ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ex + ew * 0.25, 39); ctx.lineTo(ex + ew * 0.25, 53); ctx.stroke(); ctx.globalAlpha = 1; } }
    const place = 1 + where.filter(a => a[0] !== c.me && a[1] > c.x).length, t = c.done ? c.fin : Math.max(0, c.steps * RC_DT * 1000);
    liveText(ctx, `${['1st', '2nd', '3rd', '4th'][place - 1]} · ${(t / 1000).toFixed(1)} s`, W - 16, 46, 15, LC.ink, 1, 'right');
    if (c.shown !== c.bolts) { c.shown = c.bolts; $('rcThrow').querySelector('b').textContent = c.bolts; $('rcThrow').disabled = !c.bolts; }
  }
  if (c.warn && now - c.warn.t < 1500) liveText(ctx, `⚡ Trap from ${nameOf(r.players[c.warn.from])}!`, W / 2, H * 0.3, Math.max(15, W * 0.04), pcol(c.warn.from), Math.floor((now - c.warn.t) / 130) % 2 ? 0.55 : 1);
  else if (c.note && now - c.note.t < 1300) liveText(ctx, `⚡ ${c.note.text}`, W / 2, H * 0.3, Math.max(14, W * 0.032), c.note.col, 1 - (now - c.note.t) / 1300);
  if (c.done && !r.over) liveText(ctx, `Finished · ${secs(c.fin)}`, W / 2, H * 0.45, Math.max(18, W * 0.05), LC.ink);
  liveCount(ctx, c, W, H, now);
}

/* ---------- shared: screen, clock, controls ---------- */
function liveCols() {
  const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue(n).trim();
  LC = { p: [g('--p0'), g('--p1'), g('--p2'), g('--p3')], bg: g('--bg'), solid: g('--solid'), soft: g('--soft'), soft2: g('--soft2'), ink: g('--ink'), muted: g('--muted'),
         line: g('--line'), accent: g('--accent'), warn: g('--warn'), near: g('--near') };
  LV.font = getComputedStyle(document.body).fontFamily || 'sans-serif';
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { liveCols(); if (TR) TR.dirty = true; });

function liveLayout() {
  const r = S && S.r, p = $('livePanel'), cv = $('live'), btns = [$('liveBtns'), $('ctBtns'), $('ctCars'), $('obBtns')].find(b => !b.hidden) || $('liveBtns');
  if (!isLive(r) || p.hidden) return;
  liveChrome();
  const w = p.clientWidth, h = p.clientHeight - (btns.hidden || LV.over ? 0 : btns.offsetHeight + 8);
  let cw, ch;
  if (LV.over) { cw = Math.max(200, Math.floor(w)); ch = Math.max(140, Math.floor(h)); }
  else if (r.kind === 'trail') cw = ch = Math.max(120, Math.floor(Math.min(w, h, 760)));
  else if (r.kind === 'circuit' || r.kind === 'obby') { cw = Math.max(200, Math.floor(Math.min(w, 1100))); ch = Math.floor(Math.max(140, Math.min(h, cw * (cw < 600 ? 1.45 : 0.64)))); }
  else { cw = Math.max(200, Math.floor(Math.min(w, 980))); ch = Math.floor(Math.max(120, Math.min(h, cw * (h > cw ? 0.8 : 0.56)))); }
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (LV.w === cw && LV.h === ch && LV.dpr === dpr) return;
  LV.w = cw; LV.h = ch; LV.dpr = dpr;
  cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  if (TR) TR.dirty = true;
}
addEventListener('resize', () => { liveChrome(); liveLayout(); });
new ResizeObserver(liveLayout).observe($('livePanel'));

// Makes sure this browser has the heat or race the room is on.
function liveEnsure(r) {
  const now = performance.now();
  if (r.kind === 'trail') {
    if (!TR || TR.key !== liveKey(r)) { RC = CT = OB = null; trReset(r, r.phase === 'count'); }
    if (r.phase === 'gap' || r.over) TR.ctl = false;
    r.players.forEach((p, pi) => { if (!r.alive[p] && !TR.gone[pi]) { TR.gone[pi] = now - 5000; if (pi === TR.me) TR.ctl = false; } });
  } else if (r.kind === 'obby') {
    if (!OB || OB.key !== liveKey(r)) { TR = RC = CT = null; obReset(r, r.phase === 'count'); }
    if (r.over) OB.ctl = false;
  } else if (r.kind === 'circuit') {
    if (!CT || CT.key !== liveKey(r)) { TR = RC = OB = null; ctReset(r, r.phase === 'count'); }
    if (r.over) CT.ctl = false;
  } else {
    if (!RC || RC.key !== liveKey(r)) { TR = CT = OB = null; rcReset(r, r.phase === 'count'); }
    if (r.over) RC.ctl = false;
  }
}
function liveTick() {
  const r = S && S.r;
  if (!isLive(r)) return false;
  liveEnsure(r);
  const now = performance.now();
  if (r.kind === 'trail') trTick(r, now); else if (r.kind === 'circuit') ctTick(r, now); else if (r.kind === 'obby') obTick(r, now); else rcTick(r, now);
  return true;
}
function liveFrame() {
  LV.raf = 0;
  if (!liveTick() || $('livePanel').hidden) return;
  const r = S.r, ctx = $('live').getContext('2d'), now = performance.now();
  if (!LC) liveCols();
  ctx.setTransform(LV.dpr, 0, 0, LV.dpr, 0, 0);
  ctx.clearRect(0, 0, LV.w, LV.h);
  if (r.kind === 'trail') trDraw(r, ctx, LV.w, now); else if (r.kind === 'circuit') ctDraw(r, ctx, LV.w, LV.h, now); else if (r.kind === 'obby') obDraw(r, ctx, LV.w, LV.h, now); else rcDraw(r, ctx, LV.w, LV.h, now);
  liveNotice(ctx, r, LV.w, LV.h, now);
  LV.raf = requestAnimationFrame(liveFrame);
}
setInterval(liveTick, 50);                       // keeps the clock going when the page is not being drawn

function liveRender(r) {
  const panel = $('livePanel');
  panel.hidden = false;
  liveEnsure(r);
  $('liveBtns').hidden = !(r.kind === 'race' && inRound(me) && !r.over);
  if (r.kind === 'circuit') ctButtons(r); else $('ctBtns').hidden = $('ctCars').hidden = true;
  $('obBtns').hidden = !(r.kind === 'obby' && inRound(me) && !r.over);
  LV.st = null; liveChrome(); liveLayout();
  $('gl').hidden = r.kind !== 'obby';
  $('live').setAttribute('aria-label', GAMES[r.game].label);
  liveLayout();
  if (!LV.raf) LV.raf = requestAnimationFrame(liveFrame);
}
function liveStop() { $('livePanel').hidden = true; document.body.classList.remove('liveplay', 'livefull'); LV.over = false; LV.inset = 0; TR = null; RC = null; CT = null; OB = null; }

// On a touch screen the status line is put away while a race is on, so the picture gets the room. What it would have said is drawn here.
const DL = { key: '', t: 0 }, dnfMs = r => (r.kind === 'race' ? RC_DNF : 30000);
function dlLeft(r) {                              // seconds left once somebody has finished, counted from when this screen first heard of it
  const k = liveKey(r);
  if (DL.key !== k) { DL.key = k; DL.t = performance.now(); }
  return Math.max(0, Math.ceil((dnfMs(r) - (performance.now() - DL.t)) / 1000));
}
function liveNotice(ctx, r, W, H, now) {
  if (!document.body.classList.contains('liveplay')) return;
  if (!LV.st || now - LV.stAt > 250) { LV.st = liveStatus(r); LV.stAt = now; }
  const st = LV.st, count = r.phase === 'count';
  if (st.quiet || (!count && !st.status)) return;
  const lines = [], px = Math.max(13, Math.min(17, W * 0.036)), maxW = Math.min(W - 28, 560);
  ctx.save(); ctx.font = `700 ${px}px ${LV.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const wrap = text => { let line = ''; for (const w of String(text).split(' ')) { const t = line ? line + ' ' + w : w; if (line && ctx.measureText(t).width > maxW - 28) { lines.push(line); line = w; } else line = t; } if (line) lines.push(line); };
  if (count) wrap(st.detail || st.status); else { wrap(st.status); if (st.detail && r.kind === 'trail') wrap(st.detail); }
  const lh = px * 1.4, bw = Math.min(maxW, Math.max(...lines.map(l => ctx.measureText(l).width)) + 28), bh = lines.length * lh + 14;
  const top = count ? Math.min(H - bh - (LV.over ? 120 : 12), H / 2 + Math.min(W, H) * 0.2) : Math.min(84, H * 0.22);
  ctx.globalAlpha = 0.9; ctx.fillStyle = LC.solid; rr(ctx, W / 2 - bw / 2, top, bw, bh, 14); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = LC.ink; lines.forEach((l, i) => ctx.fillText(l, W / 2, top + 7 + lh * (i + 0.5)));
  ctx.restore();
}
// Which way the touch controls are laid out: 'over' the picture in its bottom corners, or as a 'deck' below it.
function liveMode(r) {
  const p = $('livePanel'), w = p.clientWidth, h = p.clientHeight;
  if (!coarse() || r.kind === 'trail') return 'deck';
  return r.kind === 'obby' || r.kind === 'circuit' || w > h * 1.3 ? 'over' : 'deck';   // the side-on race keeps its shape: on a tall screen its buttons go below
}
function liveChrome() {
  const r = S && S.r, p = $('livePanel'), play = isLive(r) && !p.hidden && !r.over && inRound(me) && coarse(), full = play && innerHeight <= 540;
  document.body.classList.toggle('liveplay', play); document.body.classList.toggle('livefull', full);
  LV.over = play && liveMode(r) === 'over'; LV.inset = full ? 52 : 0;
  p.classList.toggle('over', LV.over); $('liveExit').hidden = !full;
}
function liveStatus(r) {
  if (r.kind === 'circuit') return ctStatus(r);
  if (r.kind === 'obby') return obStatus(r);
  const playing = inRound(me);
  if (r.kind === 'trail') {
    const score = r.players.map(p => `${who(p)} ${r.pts[p]}`).join(' · ');
    if (r.over) return overSt(r, score + ' points', 'match', 'Play again');
    const hint = coarse() ? 'Swipe the way you want to turn.' : 'Steer with the arrow keys or WASD.';
    if (r.phase === 'gap') return { status: r.hw === -1 ? 'Nobody scores this heat' : r.hw === me ? 'You take the heat!' : `${nameOf(r.hw)} takes the heat`, detail: `${score} · first to ${r.goal}`, tone: r.hw === me ? 'good' : '' };
    if (r.phase === 'count') return { status: `Heat ${r.heat}: get ready`, detail: playing ? hint : `${score} · first to ${r.goal}`, tone: playing ? 'mine' : '' };
    if (playing && r.alive[me]) return { status: r.wrap ? 'Stay off every trail' : 'Stay off the walls and every trail', detail: `${score} · first to ${r.goal}`, tone: 'mine', quiet: true };
    return { status: playing ? 'You crashed' : `Heat ${r.heat}`, detail: `${score} · first to ${r.goal}`, tone: '' };
  }
  const order = r.players.slice().sort((a, b) => (r.fin[a] === undefined ? Infinity : r.fin[a]) - (r.fin[b] === undefined ? Infinity : r.fin[b]));
  const times = order.map(p => `${who(p)} ${r.fin[p] === undefined ? (r.over ? 'did not finish' : 'still running') : secs(r.fin[p])}`).join(' · ');
  if (r.over) return overSt(r, times, 'race', 'Race again');
  const hint = coarse() ? 'Jump the hurdles and spikes, duck under the barriers. Hold Sprint while your energy lasts. ⚡ throws a trap at the runner ahead.' : '↑ jump · ↓ duck · → sprint · E throws a trap once you hold a ⚡';
  if (r.phase === 'count') return { status: 'Get ready…', detail: playing ? hint : '', tone: playing ? 'mine' : '' };
  if (playing && r.fin[me] !== undefined) return { status: `You finished in ${secs(r.fin[me])}`, detail: times, tone: 'good' };
  if (r.dl) return { status: `${listNames(order.filter(p => r.fin[p] !== undefined))} finished: ${dlLeft(r)} seconds left`, detail: times, tone: playing ? 'mine' : '' };
  return { status: playing ? 'Race to the finish' : 'Race in progress', detail: playing ? hint : '', tone: playing ? 'mine' : '', quiet: playing };
}
function liveSub(r, s) {
  if (r.kind === 'circuit') return ctSub(r, s);
  if (r.kind === 'obby') return obSub(r, s);
  if (r.kind === 'trail') return `${r.pts[s.id]} of ${r.goal}` + (r.phase !== 'count' && !r.over && !r.alive[s.id] ? ' · out' : '');
  return r.fin[s.id] !== undefined ? secs(r.fin[s.id]) : r.over ? 'did not finish' : r.phase === 'run' ? 'racing' : 'ready';
}

/* controls */
{
  const keys = { ArrowRight: 0, d: 0, ArrowDown: 1, s: 1, ArrowLeft: 2, a: 2, ArrowUp: 3, w: 3 };
  const typing = e => !!(e.target.closest && e.target.closest('input, textarea, dialog'));
  let keyDown = false, ptrDown = false, btnDown = false, keyRun = false, btnRun = false;
  const setDown = () => { if (RC) { RC.down = keyDown || ptrDown || btnDown; RC.sprint = keyRun || btnRun; } };
  addEventListener('keydown', e => {
    const r = S && S.r;
    if (!isLive(r) || r.over || e.metaKey || e.ctrlKey || e.altKey || typing(e)) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (r.kind === 'circuit' || r.kind === 'obby') return;
    if (r.kind === 'trail') { if (keys[k] !== undefined) { e.preventDefault(); trTurn(keys[k]); } return; }
    if (k === 'ArrowUp' || k === 'w' || k === ' ') { e.preventDefault(); if (!e.repeat) rcJump(); }
    else if (k === 'ArrowDown' || k === 's') { e.preventDefault(); keyDown = true; setDown(); }
    else if (k === 'ArrowRight' || k === 'd') { e.preventDefault(); keyRun = true; setDown(); }
    else if (k === 'e' || k === 'f' || k === 'Shift') { e.preventDefault(); if (!e.repeat) rcThrow(); }
  });
  addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (k === 'ArrowDown' || k === 's') { keyDown = false; setDown(); } else if (k === 'ArrowRight' || k === 'd') { keyRun = false; setDown(); } });
  addEventListener('blur', () => { keyDown = ptrDown = btnDown = keyRun = btnRun = false; setDown(); });

  const cv = $('livePanel');
  let P = null;
  cv.addEventListener('pointerdown', e => {
    const r = S && S.r;
    if (!isLive(r) || (e.pointerType === 'mouse' && e.button !== 0) || e.target.closest('button') || r.kind === 'circuit' || r.kind === 'obby') return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    const box = cv.getBoundingClientRect(), left = e.clientX < box.left + box.width / 2;
    P = { x: e.clientX, y: e.clientY, moved: false, left };
    if (r.kind === 'race') { if (left) { ptrDown = true; setDown(); } else rcJump(); }
  });
  cv.addEventListener('pointermove', e => {
    const r = S && S.r;
    if (!P || !isLive(r) || r.kind !== 'trail') return;
    const dx = e.clientX - P.x, dy = e.clientY - P.y;
    if (Math.hypot(dx, dy) < 16) return;
    trTurn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3);
    P.x = e.clientX; P.y = e.clientY; P.moved = true;   // keep going from here, so one drag can make two turns
  });
  const up = e => {
    const r = S && S.r;
    if (e.target.closest('button')) return;
    if (P && isLive(r) && r.kind === 'trail' && !P.moved && TR) { const base = TR.q.length ? TR.q[TR.q.length - 1] : TR.dir; trTurn((base + (P.left ? 3 : 1)) % 4); }
    P = null; ptrDown = false; setDown();
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', e => { if (e.target.closest('button')) return; P = null; ptrDown = false; setDown(); });

  const hold = (id, on, off) => {
    const b = $(id);
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) {} b.classList.add('down'); on(); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => { b.classList.remove('down'); if (off) off(); });
    b.addEventListener('contextmenu', e => e.preventDefault());
  };
  hold('rcJump', rcJump);
  hold('rcDuck', () => { btnDown = true; setDown(); }, () => { btnDown = false; setDown(); });
  hold('rcRun', () => { btnRun = true; setDown(); }, () => { btnRun = false; setDown(); });
  hold('rcThrow', rcThrow);
  $('liveExit').addEventListener('click', () => $('homeBtn').click());
}
