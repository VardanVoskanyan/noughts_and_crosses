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
    if (to === BOT_ID) { if (RC && RC.bot) RC.bot.mul = 0.35; } else if (to === me) rcTrap(msg); else sendTo(to, msg);
  } else if (d.a === 'fin') {
    if (r.fin[sid] !== undefined || !Number.isFinite(d.ms) || d.ms < r.len * (r.wild ? 1.8 : 2.5)) return;   // faster than the top speed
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
function rcCourse(seed, len, wild) {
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
  const ledges = [], extras = [];
  if (wild) {
    const Q = rcRng(seed ^ 0x2545f491);
    let i = 1, shields = 0;
    while (i < obs.length - 1) {
      const gapBefore = obs[i].x - (obs[i - 1].x + obs[i - 1].w);
      if (gapBefore >= 290 && Q() < 0.6) {         // a spring, and a road in the air over the next few things
        let j = i;
        const x0 = obs[i].x - 70;
        while (j < obs.length - 1 && obs[j].type !== 'b' && (obs[j].x + obs[j].w + 50 - x0 < 460 || obs[j + 1].x - (obs[j].x + obs[j].w + 50) < 240)) j++;
        const x1 = obs[j].x + obs[j].w + 50;
        if (obs[j].type !== 'b' && j < obs.length - 1 && !obs.slice(i, j + 1).some(o => o.type === 'b') && x1 - x0 < 1500) {
          ledges.push({ x: x0, w: x1 - x0, y: 120 });
          extras.push({ t: 'spring', x: x0 - 104, y: 0 });
          for (let gx = x0 + 150; gx < x1 - 40; gx += 105) extras.push({ t: 'gem', x: gx, y: 148 });
          i = j + 2; continue;
        }
      }
      const a = obs[i - 1].x + obs[i - 1].w, mid = (a + obs[i].x) / 2, roll = Q();
      if (gapBefore > 230 && roll < 0.2) extras.push({ t: 'ring', x: mid, y: 74 });
      else if (gapBefore > 230 && roll < 0.27 && shields < 3) { extras.push({ t: 'shield', x: mid, y: 20 }); shields++; }
      i++;
    }
    extras.sort((p, q) => p.x - q.x);
  }
  return { obs, bolts, ledges, extras };
}
function rcReset(r, fresh) {
  const now = performance.now(), c = rcCourse(r.seed, r.len, r.wild);
  RC = { key: liveKey(r), t0: fresh ? now + COUNT_MS : now - 1e5, said: 4, me: r.players.indexOf(me), ctl: false, obs: c.obs, items: c.bolts, ledges: c.ledges, ex: c.extras, floor: 0, gems: 0, shield: false, burst: 0, theme: (r.seed >>> 0) % 3,
         x: 0, y: 0, vy: 0, v: 0, mul: 1, inv: 0, duck: false, down: false, jumpBuf: 0, bolts: 0, en: 1, rest: 0, tired: false, sprint: false, fast: false, steps: 0, done: false, coast: 1, fin: 0,
         last: 0, acc: 0, sent: 0, thrown: 0, shake: 0, warn: null, note: null, gh: {}, shown: -1 };
  RC.ctl = fresh && RC.me >= 0;
  const bi = r.players.indexOf(BOT_ID);
  if (fresh && isHost && soloMode && bi >= 0) RC.bot = { pi: bi, x: 0, mul: 1, next: 0, steps: 0, v: 0, pace: 1 + (r.seed % 5) * 0.012 };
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
  c.dash = Math.max(0, (c.dash || 0) - dt);
  c.fast = (c.sprint || c.dash > 0) && !c.done && !c.tired && c.en > 0;                 // sprinting spends energy; it comes back slowly, and an empty bar must refill a quarter first
  if (c.fast) { c.en = Math.max(0, c.en - dt / 2); c.rest = 0.6; if (c.en <= 0) c.tired = true; }
  else { c.rest = Math.max(0, c.rest - dt); if (c.rest <= 0) c.en = Math.min(1, c.en + dt / 7); if (c.tired && c.en >= 0.25) c.tired = false; }
  c.burst = Math.max(0, c.burst - dt);
  c.v = (235 + 105 * Math.min(1, c.x / r.len)) * c.mul * (c.fast ? 1.45 : 1) * (c.burst > 0 ? 1.3 : 1) * (c.done ? c.coast : 1);
  c.x += c.v * dt;
  const led = c.ledges.find(l => c.x >= l.x && c.x <= l.x + l.w), floor = led && c.y >= led.y - 8 ? led.y : 0;   // the high road is a floor only from above
  c.floor = floor;
  if (c.y < floor) c.y = floor;
  if (c.jumpBuf > 0) { c.jumpBuf -= dt; if (c.y <= floor && !c.done) { c.vy = 640; c.y = floor + 0.01; c.jumpBuf = 0; beep([520], 0.04); } }
  if (c.y > floor) { c.vy -= (c.down ? 5600 : 2200) * dt; c.y += c.vy * dt; if (c.y <= floor) { c.y = floor; c.vy = 0; } }   // holding duck in the air drops you fast
  if (led && floor === 0 && c.vy > 0 && c.y + 46 > led.y - 12) c.vy = 0;                                         // head against the underside
  c.duck = c.down && c.y <= floor;
  if (c.done) return;
  const H = c.duck ? 24 : 46;
  for (const o of c.obs) {
    if (o.x > c.x + 12) break;
    if (o.hit || o.x + o.w < c.x - 11) continue;
    if (!(o.type === 'b' ? c.y + H > 30 : c.y < (o.type === 'w' ? 14 : 34))) continue;
    o.hit = true;
    if (c.inv > 0) continue;
    if (c.shield) { c.shield = false; c.inv = 0.6; o.broke = true; beep([523, 392], 0.06); continue; }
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
  for (const e of c.ex) {
    if (e.x > c.x + 24) break;
    if (e.got || e.x < c.x - 24) continue;
    if (e.t === 'spring') { if (c.y <= 0.5 && Math.abs(e.x - c.x) < 16) { e.got = performance.now(); c.vy = 880; c.y = 0.02; beep([330, 660, 990], 0.05); } continue; }
    if (e.y + 16 < c.y || e.y - 16 > c.y + H) continue;
    e.got = performance.now();
    if (e.t === 'gem') { c.gems++; beep([1319, 1760], 0.04); }
    else if (e.t === 'ring') { c.burst = 1.5; beep([784, 988, 1319], 0.05); c.note = { text: 'Speed ring!', t: performance.now(), col: LC.near }; }
    else if (e.t === 'shield') { c.shield = true; beep([523, 784], 0.07); c.note = { text: 'Shield: the next knock is free', t: performance.now(), col: LC.accent }; }
  }
  if (c.x >= r.len) { c.done = true; c.fin = Math.max(1000, Math.round(c.steps * dt * 1000) - c.gems * 300); beep([659, 784, 1047], 0.09); rcEmit({ t: 'lv', a: 'fin', ms: c.fin }); }
}
function rcTick(r, now) {
  const c = RC;
  if (!c.ctl || now < c.t0) { c.last = Math.max(now, c.t0); return; }
  if (!c.last || c.last < c.t0) c.last = c.t0;
  let acc = c.acc + Math.min(30, (now - c.last) / 1000);
  c.last = now;
  while (acc >= RC_DT) {
    rcStep(r); acc -= RC_DT;
    const b = c.bot;                              // Milo: the same pace rules, and he clips something now and then
    if (b && r.fin[BOT_ID] === undefined) {
      b.steps++; b.mul = Math.min(1, b.mul + 0.45 * RC_DT);
      b.v = (235 + 105 * Math.min(1, b.x / r.len)) * b.mul * b.pace; b.x += b.v * RC_DT;
      while (b.next < c.obs.length && c.obs[b.next].x < b.x) { if (Math.random() < 0.15) b.mul = 0.35; b.next++; }
      if (b.x >= r.len) { r.fin[BOT_ID] = Math.round(b.steps * RC_DT * 1000); push(); raceCheckEnd(r); }
    }
  }
  c.acc = acc;
  if (c.bot) {
    const b = c.bot, o = c.obs.find(o => o.x + o.w > b.x - 50), d = o ? Math.abs(o.x + o.w / 2 - b.x) : 999;
    c.gh[b.pi] = { x: r.fin[BOT_ID] !== undefined ? r.len + 40 : b.x, y: o && o.type !== 'b' && d < 62 ? 66 * (1 - (d / 62) ** 2) : 0, f: (o && o.type === 'b' && d < 44 ? 1 : 0) | (b.mul < 0.6 ? 2 : 0), t: now, v: 0 };
  }
  if (now - c.sent > RC_SEND) { c.sent = now; rcEmit({ t: 'lv', a: 'pos', x: Math.round(c.x), y: Math.round(c.y), f: (c.duck ? 1 : 0) | (c.inv > 0.4 ? 2 : 0) | (c.y > 0 && c.y <= c.floor ? 4 : 0) }); }
}

// A runner with a head, a body, arms and legs that bend at the knee and the elbow. x, gy: where the feet are on the ground line.
function rcRunner(ctx, x, gy, s, yU, col, duck, hurt, phase, alpha, tag, tagUp, air, shield, fast, ch) {
  if (air === undefined) air = yU > 0;
  const C = ch || CHARS[0], skin = C.skin, leg = C.animal ? C.skin : '#2b3050', shoe = C.animal ? (C.top === 'robot' ? '#7d8798' : C.muzzle) : '#ffffff';
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, gy - yU * s); ctx.scale(s, s);
  if (hurt) ctx.rotate(-0.3);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const hip = duck ? [-4, -9] : [0, -23], sh = duck ? [9, -15] : [air ? 4 : 3 + (fast ? 3 : 0), -40], head = duck ? [17, -19] : [sh[0] + 2, sh[1] - 9];
  const limb = (from, a1, l1, a2, l2, w, c1, c2, endC) => {             // two bones from a joint: angles from straight down, forward is positive
    const k = [from[0] + Math.sin(a1) * l1, from[1] + Math.cos(a1) * l1], e = [k[0] + Math.sin(a2) * l2, k[1] + Math.cos(a2) * l2];
    ctx.strokeStyle = c1; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(k[0], k[1]); ctx.stroke();
    ctx.strokeStyle = c2; ctx.lineWidth = w * 0.86; ctx.beginPath(); ctx.moveTo(k[0], k[1]); ctx.lineTo(e[0], e[1]); ctx.stroke();
    if (endC) { ctx.fillStyle = endC; ctx.beginPath(); ctx.ellipse(e[0] + 1.6, e[1], w * 0.62, w * 0.44, 0, 0, 7); ctx.fill(); }
  };
  const legAt = k => { const a = Math.sin(phase + k * Math.PI); if (duck) return [1.35 + k * 0.12, 1.5 + k * 0.1]; if (air) return k ? [-0.55, -1.5] : [0.95, -0.25]; return [a * 0.85, a * 0.85 - (0.25 + Math.max(0, -a) * 1.25)]; };
  const armAt = k => { const a = -Math.sin(phase + k * Math.PI); if (duck) return [-1.9, -1.5]; if (air) return k ? [2.4, 2.9] : [-2.2, -2.7]; return [a * 0.95, a * 0.95 + 1.15]; };
  const shade = c => c, back = 0.72;
  { const [a1, a2] = armAt(1); ctx.globalAlpha = alpha * back; limb(sh, a1, 8, a2, 8, 4.4, col, skin); ctx.globalAlpha = alpha; }
  { const [a1, a2] = legAt(1); ctx.globalAlpha = alpha * back; limb(hip, a1, duck ? 9 : 11.5, a2, duck ? 9 : 11.5, 5.6, leg, leg, shoe); ctx.globalAlpha = alpha; }
  if (C.tail) { const w = Math.sin(phase * 0.5) * 3; ctx.strokeStyle = C.skin; ctx.lineWidth = C.top === 'fox' ? 6.5 : 3.6; ctx.beginPath(); ctx.moveTo(hip[0] - 3, hip[1]); ctx.quadraticCurveTo(hip[0] - 13, hip[1] + 2, hip[0] - 17, hip[1] - 9 + w); ctx.stroke(); if (C.top === 'fox') { ctx.strokeStyle = C.muzzle; ctx.lineWidth = 4.6; ctx.beginPath(); ctx.moveTo(hip[0] - 16.6, hip[1] - 7 + w); ctx.lineTo(hip[0] - 17, hip[1] - 9.5 + w); ctx.stroke(); } }
  ctx.strokeStyle = col; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(hip[0], hip[1]); ctx.lineTo(sh[0], sh[1]); ctx.stroke();            // body
  ctx.strokeStyle = leg; ctx.lineWidth = 10; ctx.beginPath(); ctx.moveTo(hip[0], hip[1]); ctx.lineTo(hip[0] + (sh[0] - hip[0]) * 0.12, hip[1] + (sh[1] - hip[1]) * 0.12); ctx.stroke();
  { const [a1, a2] = legAt(0); limb(hip, a1, duck ? 9 : 11.5, a2, duck ? 9 : 11.5, 5.8, leg, leg, shoe); }
  chHead(ctx, C, head[0], head[1], 7.4, 1, hurt, col);                                                                                  // head
  { const [a1, a2] = armAt(0); limb(sh, a1, 8, a2, 8, 4.6, col, skin); }
  if (shield) { ctx.strokeStyle = 'rgba(120,200,255,.9)'; ctx.fillStyle = 'rgba(120,200,255,.16)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(2, duck ? -12 : -26, duck ? 26 : 22, duck ? 18 : 32, 0, 0, 7); ctx.fill(); ctx.stroke(); }
  ctx.restore();
  if (tag) liveText(ctx, tag, x, gy - yU * s - ((duck ? 24 : 54) + 12 + (tagUp || 0)) * s, Math.max(10, 12 * s), col, Math.min(1, alpha + 0.3));
}
const RC_THEMES = [
  { sky: ['#5fb0ee', '#d6efff'], sun: '#fff6c8', far: '#9fb9dc', mid: '#86c172', near: '#58a155', grass: '#6dbb4c', dirt: '#8d6543', dark: '#6f4d31', tree: '#3f8a47', trunk: '#6b4a30', cloud: 'rgba(255,255,255,.9)', star: 0 },
  { sky: ['#e9774f', '#ffd9a0'], sun: '#fff0c0', far: '#c88672', mid: '#dba266', near: '#bd7b44', grass: '#e0bb72', dirt: '#b98952', dark: '#946638', tree: '#5d8a48', trunk: '#7a5232', cloud: 'rgba(255,225,200,.85)', star: 0 },
  { sky: ['#141b45', '#48589a'], sun: '#eef2ff', far: '#33407a', mid: '#6b7fb6', near: '#93a8d6', grass: '#eaf2fc', dirt: '#8091b8', dark: '#5f6f98', tree: '#2f5a62', trunk: '#4c4458', cloud: 'rgba(150,165,215,.6)', star: 1 }];
function rcBolt(ctx, x, y, s, col) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.fillStyle = col; ctx.globalAlpha *= 0.22; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill(); ctx.globalAlpha /= 0.22;
  ctx.beginPath(); ctx.moveTo(3, -11); ctx.lineTo(-6, 1.5); ctx.lineTo(-1, 1.5); ctx.lineTo(-3, 11); ctx.lineTo(6, -2.5); ctx.lineTo(1, -2.5); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function rcDraw(r, ctx, W, H, now) {
  const tall = LV.over && W < H, VW = tall ? 370 : RC_VW, c = RC, s = W / VW, xr = c.x + (c.ctl && !c.done ? c.v * (c.acc || 0) : 0), gy = Math.round(LV.over ? Math.max(H * 0.6, Math.min(H * 0.8, H - 124)) : H * 0.8), gold = LC.near;
  const gx = g => g.x + g.v * Math.min(now - g.t, 250) / 1000;
  const lead = Math.max(0, ...Object.values(c.gh).map(gx)), focus = c.me >= 0 ? xr : lead, cam = focus - VW * (tall ? 0.15 : 0.22);
  const sx = wx => (wx - cam) * s;
  ctx.save();
  if (c.shake > 0) ctx.translate((Math.random() - 0.5) * 10 * c.shake / 0.3, (Math.random() - 0.5) * 8 * c.shake / 0.3);

  const TH = RC_THEMES[c.theme || 0], hsh = k => { const v = Math.sin(k * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const sky = ctx.createLinearGradient(0, 0, 0, gy);
  sky.addColorStop(0, TH.sky[0]); sky.addColorStop(1, TH.sky[1]);
  ctx.fillStyle = sky; ctx.fillRect(-12, -12, W + 24, H + 24);
  if (TH.star) { ctx.fillStyle = '#fff'; for (let k = 0; k < 60; k++) { ctx.globalAlpha = 0.3 + 0.6 * Math.abs(Math.sin(now / 900 + k)); ctx.fillRect(hsh(k) * W, hsh(k + 99) * gy * 0.7, 1.6, 1.6); } ctx.globalAlpha = 1; }
  { const sxx = W * 0.78 - (cam * 0.01 * s) % (W * 0.2), syy = gy * 0.26, rad = Math.max(16, W * 0.045);                      // sun or moon, with a glow
    const g = ctx.createRadialGradient(sxx, syy, rad * 0.4, sxx, syy, rad * 4); g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(sxx - rad * 4, syy - rad * 4, rad * 8, rad * 8); ctx.fillStyle = TH.sun; ctx.beginPath(); ctx.arc(sxx, syy, rad, 0, 7); ctx.fill(); }
  ctx.fillStyle = TH.cloud;                                              // clouds drift by slowly
  for (let k = Math.floor(cam * 0.06 / 260) - 1; k * 260 < cam * 0.06 + RC_VW + 260; k++) {
    const px = (k * 260 + hsh(k) * 120 - cam * 0.06) * s, py = gy * (0.1 + hsh(k + 7) * 0.3), q = (18 + hsh(k + 3) * 16) * s;
    for (const [ox, oy, rx, ry] of [[0, 0, 2.1, 0.62], [0.9, -0.42, 1.1, 0.62], [-0.8, -0.26, 0.9, 0.5]]) { ctx.beginPath(); ctx.ellipse(px + q * ox, py + q * oy, q * rx, q * ry, 0, 0, 7); ctx.fill(); }
  }
  ctx.fillStyle = TH.far; ctx.beginPath(); ctx.moveTo(-12, gy);         // far mountains, with snow on the tops
  for (let px = -12; px <= W + 12; px += 8) { const wx = px / s + cam * 0.1; ctx.lineTo(px, gy - (0.2 + 0.2 * Math.abs(Math.sin(wx * 0.0052)) + 0.1 * Math.abs(Math.sin(wx * 0.013 + 1))) * gy * 0.8); }
  ctx.lineTo(W + 12, gy); ctx.fill();
  ctx.fillStyle = TH.mid; ctx.globalAlpha = 0.95; ctx.beginPath(); ctx.moveTo(-12, gy);   // rolling hills
  for (let px = -12; px <= W + 12; px += 10) { const wx = px / s + cam * 0.28; ctx.lineTo(px, gy - (0.16 + (Math.sin(wx * 0.009) + Math.sin(wx * 0.023 + 1.7) * 0.5) * 0.07) * gy); }
  ctx.lineTo(W + 12, gy); ctx.fill(); ctx.globalAlpha = 1;
  ctx.globalAlpha = 0.42;
  for (let k = Math.floor(cam * 0.45 / 150) - 1; k * 150 < cam * 0.45 + RC_VW + 150; k++) {                                   // trees on the near slope
    if (hsh(k + 40) < 0.35) continue;
    const px = (k * 150 + hsh(k) * 90 - cam * 0.45) * s, q = (0.75 + hsh(k + 5) * 0.6) * s, base = gy + 2;
    ctx.fillStyle = TH.trunk; ctx.fillRect(px - 3 * q, base - 34 * q, 6 * q, 34 * q);
    ctx.fillStyle = TH.tree;
    if (c.theme === 2 || hsh(k + 9) < 0.4) { for (let j = 0; j < 3; j++) { ctx.beginPath(); ctx.moveTo(px - (24 - j * 5) * q, base - (22 + j * 18) * q); ctx.lineTo(px, base - (56 + j * 18) * q); ctx.lineTo(px + (24 - j * 5) * q, base - (22 + j * 18) * q); ctx.fill(); } if (c.theme === 2) { ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.moveTo(px - 8 * q, base - 80 * q); ctx.lineTo(px, base - 92 * q); ctx.lineTo(px + 8 * q, base - 80 * q); ctx.fill(); } }
    else { ctx.beginPath(); ctx.arc(px, base - 52 * q, 22 * q, 0, 7); ctx.arc(px - 15 * q, base - 40 * q, 15 * q, 0, 7); ctx.arc(px + 16 * q, base - 42 * q, 16 * q, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.arc(px - 6 * q, base - 60 * q, 11 * q, 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = TH.near; ctx.beginPath(); ctx.moveTo(-12, gy + 2);   // bushes right behind the track
  for (let px = -12; px <= W + 12; px += 6) { const wx = px / s + cam * 0.7; ctx.lineTo(px, gy - (6 + Math.abs(Math.sin(wx * 0.045)) * 9 + Math.abs(Math.sin(wx * 0.11 + 2)) * 4) * s); }
  ctx.lineTo(W + 12, gy + 2); ctx.fill();
  ctx.fillStyle = TH.dirt; ctx.fillRect(-12, gy, W + 24, H - gy + 12);   // the ground: turf over earth
  ctx.fillStyle = TH.dark;
  for (let k = Math.floor(cam / 46) - 1; k * 46 < cam + RC_VW + 46; k++) { const px = sx(k * 46 + hsh(k) * 30), py = gy + (14 + hsh(k + 11) * Math.max(10, H - gy - 30)) * 1; ctx.beginPath(); ctx.ellipse(px, py, (5 + hsh(k + 2) * 9) * s, (2.5 + hsh(k + 4) * 3) * s, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = TH.grass; ctx.fillRect(-12, gy - 1, W + 24, 9 * s);
  ctx.beginPath(); for (let k = Math.floor(cam / 13) - 1; k * 13 < cam + RC_VW + 13; k++) { const px = sx(k * 13), d = (4 + hsh(k) * 5) * s; ctx.moveTo(px, gy + 8 * s); ctx.lineTo(px + 6.5 * s, gy + 8 * s + d); ctx.lineTo(px + 13 * s, gy + 8 * s); } ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(-12, gy - 1, W + 24, 2 * s);
  for (let wx = Math.max(1000, Math.ceil(cam / 1000) * 1000); wx < Math.min(r.len, cam + RC_VW + 50); wx += 1000) liveText(ctx, `${(r.len - wx) / 1000 | 0 || ''}${r.len - wx >= 1000 ? ' k left' : ''}`, sx(wx), LV.over ? gy + 15 : gy + Math.min(H - gy - 12, (H - gy) * 0.55), Math.max(10, 12 * s), '#ffffff', 0.9);   // on a phone: clear of the buttons

  const fx = sx(r.len);                          // the finish
  if (fx < W + 40) {
    ctx.fillStyle = LC.ink; ctx.fillRect(fx - 2 * s, gy - 150 * s, 4 * s, 150 * s);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) { ctx.fillStyle = (i + j) % 2 ? LC.ink : LC.solid; ctx.fillRect(fx + 2 * s + i * 11 * s, gy - 150 * s + j * 11 * s, 11 * s, 11 * s); }
  }
  if (sx(0) > -40) { ctx.fillStyle = LC.muted; ctx.fillRect(sx(0) + 14 * s, gy, 3 * s, H - gy); }

  for (const l of c.ledges) {                                           // the high road: turf on a slab of rock, hanging in the air
    const x = sx(l.x), w = l.w * s, y = gy - l.y * s;
    if (x > W + 20 || x + w < -20) continue;
    ctx.fillStyle = 'rgba(0,0,0,.1)'; ctx.fillRect(x + 8 * s, gy - 2 * s, w - 16 * s, 3 * s);
    ctx.fillStyle = TH.dark; ctx.beginPath(); ctx.moveTo(x, y + 4 * s);
    for (let px = 0; px <= w; px += 22 * s) ctx.lineTo(x + px, y + (13 + Math.abs(Math.sin((l.x + px / s) * 0.05)) * 12) * s * Math.min(1, px / (30 * s), (w - px) / (30 * s)) + 4 * s);
    ctx.lineTo(x + w, y + 4 * s); ctx.fill();
    ctx.fillStyle = TH.dirt; rr(ctx, x, y, w, 10 * s, 4 * s); ctx.fill();
    ctx.fillStyle = TH.grass; rr(ctx, x - 2 * s, y - 2 * s, w + 4 * s, 7 * s, 3.5 * s); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(x, y - 2 * s, w, 1.6 * s);
  }
  for (const e of c.ex) {
    const x = sx(e.x), y = gy - e.y * s;
    if (x > W + 30) break;
    if (x < -30) continue;
    if (e.t === 'spring') {
      const sq = e.got ? Math.max(0, 1 - (now - e.got) / 260) : 0, hgt = (16 - 8 * sq) * s;
      ctx.strokeStyle = '#5b6070'; ctx.lineWidth = 2.4 * s; ctx.beginPath(); for (let k = 0; k <= 4; k++) { const yy = gy - hgt * k / 4; ctx.lineTo(x + (k % 2 ? 7 : -7) * s, yy); } ctx.stroke();
      ctx.fillStyle = '#e0483f'; rr(ctx, x - 15 * s, gy - hgt - 6 * s, 30 * s, 7 * s, 3.5 * s); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(x - 11 * s, gy - hgt - 5 * s, 22 * s, 1.6 * s);
      if (!e.got) { ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.55 + 0.4 * Math.sin(now / 200); ctx.beginPath(); ctx.moveTo(x, gy - 44 * s); ctx.lineTo(x - 7 * s, gy - 34 * s); ctx.lineTo(x + 7 * s, gy - 34 * s); ctx.fill(); ctx.globalAlpha = 1; }
      continue;
    }
    if (e.got) continue;
    const bob = Math.sin(now / 240 + e.x) * 2.5 * s;
    if (e.t === 'gem') { ctx.fillStyle = '#46cdf0'; ctx.beginPath(); ctx.moveTo(x, y - 10 * s + bob); ctx.lineTo(x + 7 * s, y + bob); ctx.lineTo(x, y + 10 * s + bob); ctx.lineTo(x - 7 * s, y + bob); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.moveTo(x, y - 10 * s + bob); ctx.lineTo(x + 7 * s, y + bob); ctx.lineTo(x, y - 1 * s + bob); ctx.fill(); }
    else if (e.t === 'ring') { ctx.strokeStyle = 'rgba(255,214,90,.35)'; ctx.lineWidth = 9 * s; ctx.beginPath(); ctx.ellipse(x, y - 22 * s, 11 * s, 26 * s, 0, 0, 7); ctx.stroke(); ctx.strokeStyle = '#ffc531'; ctx.lineWidth = 4 * s; ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.8)'; ctx.lineWidth = 1.4 * s; ctx.beginPath(); ctx.ellipse(x, y - 22 * s, 11 * s, 26 * s, 0, 3.6, 5.2); ctx.stroke(); }
    else if (e.t === 'shield') { ctx.fillStyle = 'rgba(120,200,255,.3)'; ctx.strokeStyle = 'rgba(120,200,255,.95)'; ctx.lineWidth = 2.2 * s; ctx.beginPath(); ctx.arc(x, y + bob, 12 * s, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = k * 0.6283 - 1.5708, q = (k % 2 ? 3 : 7) * s; ctx.lineTo(x + Math.cos(a) * q, y + bob + Math.sin(a) * q); } ctx.fill(); }
  }
  for (const o of c.obs) {
    const x = sx(o.x), w = o.w * s;
    if (x > W + 20) break;
    if (x + w < -20) continue;
    const mine = o.by !== undefined, pc = mine ? pcol(o.by) : null;
    ctx.globalAlpha = o.hit ? 0.35 : 1;
    const OUT = '#221424';
    if (!o.hit) { const g2 = ctx.createRadialGradient(x + w / 2, gy, 0, x + w / 2, gy, w * 0.9 + 26 * s); g2.addColorStop(0, 'rgba(255,96,60,.5)'); g2.addColorStop(1, 'rgba(255,96,60,0)'); ctx.fillStyle = g2; ctx.fillRect(x - 30 * s - w * 0.4, gy - 34 * s, w * 1.8 + 60 * s, 40 * s); }
    if (o.type === 'b') {                        // a rock hanging down on chains: only a gap at the bottom
      const bot = gy - 30 * s;
      ctx.strokeStyle = '#4b4f5c'; ctx.lineWidth = 2 * s; ctx.setLineDash([4 * s, 3 * s]); ctx.beginPath(); ctx.moveTo(x + w * 0.25, -20); ctx.lineTo(x + w * 0.25, bot - 60 * s); ctx.moveTo(x + w * 0.75, -20); ctx.lineTo(x + w * 0.75, bot - 60 * s); ctx.stroke(); ctx.setLineDash([]);
      const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#8b90a0'); g.addColorStop(1, '#5d6272');
      ctx.fillStyle = pc || g; rr(ctx, x, bot - 78 * s, w, 78 * s, 9 * s); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 2.4 * s; ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,.16)'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.ellipse(x + w * (0.25 + 0.5 * hsh(o.x + k)), bot - (12 + k * 17) * s, w * 0.16, 3 * s, 0, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#f2c230'; ctx.fillRect(x, bot - 9 * s, w, 5 * s); ctx.fillStyle = '#2a2c38'; for (let px = 0; px < w - 3 * s; px += 12 * s) { ctx.beginPath(); ctx.moveTo(x + px, bot - 4 * s); ctx.lineTo(x + px + 5 * s, bot - 9 * s); ctx.lineTo(x + px + 10 * s, bot - 9 * s); ctx.lineTo(x + px + 5 * s, bot - 4 * s); ctx.fill(); }
    } else if (o.type === 'w') {                 // thorns (ice at night)
      ctx.fillStyle = pc || '#e8452f';                                  // spikes: red in every setting, so they never melt into the ground
      ctx.beginPath(); ctx.moveTo(x, gy);
      for (let k = 0; k < 5; k++) { ctx.lineTo(x + (k + 0.5) * w / 5, gy - (17 + (k % 2) * 5) * s); ctx.lineTo(x + (k + 1) * w / 5, gy); }
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 2 * s; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); for (let k = 0; k < 5; k++) { ctx.moveTo(x + (k + 0.5) * w / 5, gy - (17 + (k % 2) * 5) * s); ctx.lineTo(x + (k + 0.7) * w / 5, gy - 5 * s); ctx.lineTo(x + (k + 0.5) * w / 5, gy - 5 * s); } ctx.fill();
    } else {                                     // a stack of crates
      for (let k = 0; k < 2; k++) {
        const y0 = gy - (17 + k * 17) * s;
        ctx.fillStyle = pc || (k ? '#e0a04c' : '#c98838'); rr(ctx, x - (k ? 0 : 1) * s, y0, w + (k ? 0 : 2) * s, 17 * s + 1, 2.5 * s); ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 2.2 * s; ctx.stroke();
        ctx.strokeStyle = 'rgba(60,35,10,.55)'; ctx.lineWidth = 1.6 * s; ctx.strokeRect(x + 1.5 * s, y0 + 1.5 * s, w - 3 * s, 14 * s); ctx.beginPath(); ctx.moveTo(x + 2 * s, y0 + 2 * s); ctx.lineTo(x + w - 2 * s, y0 + 15 * s); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    if (mine && !o.hit) rcBolt(ctx, x + w / 2, gy - (o.type === 'b' ? 12 : 52) * s, s * 0.8, pc);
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
    if (x > -40 && x < W + 40) rcRunner(ctx, x, gy - lane * 5 * s, s * (1 - lane * 0.05), g.y, pcol(pi), !!(g.f & 1), !!(g.f & 2), gx(g) / 9, c.me >= 0 ? 0.6 : 1, nameOf(p), (lane - 1) * 13, g.y > 0 && !(g.f & 4), false, false, charBy((seatOf(p) || {}).ch));
  });
  if (c.me >= 0 && c.fast) { ctx.strokeStyle = pcol(c.me); ctx.lineWidth = 2.5 * s; ctx.lineCap = 'round'; for (let k = 0; k < 3; k++) { const y = gy - (12 + k * 13) * s - c.y * s, x = sx(xr) - (20 + (k * 7 + now / 30) % 14) * s; ctx.globalAlpha = 0.5 - k * 0.1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 16 * s, y); ctx.stroke(); } ctx.globalAlpha = 1; }
  if (c.me >= 0 && c.fast) { ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2 * s; ctx.lineCap = 'round'; for (let k = 0; k < 7; k++) { const y = gy - (20 + hsh(k * 3.1) * 150) * s, x = W - ((now * (0.9 + hsh(k) * 0.6) + k * 97) % (W + 120)); ctx.globalAlpha = 0.25 + hsh(k + 7) * 0.3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (40 + hsh(k + 2) * 50) * s, y); ctx.stroke(); } ctx.globalAlpha = 1; }
  if (c.me >= 0) rcRunner(ctx, sx(xr), gy, s, c.y, pcol(c.me), c.duck, c.inv > 0.4, c.x / 9, c.inv > 0 && Math.floor(now / 70) % 2 ? 0.55 : 1, '', 0, c.y > c.floor, c.shield, c.burst > 0 || c.fast, charBy((seatOf(me) || {}).ch));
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
    if (r.wild) liveText(ctx, `◆ ${c.gems}${c.shield ? ' · shield' : ''}`, 26 + LV.inset, 70, 13, LC.ink, 1, 'left');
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
  const dpr = Math.min(window.devicePixelRatio || 1, coarse() ? 1.5 : 2);      // on a phone a lighter picture: smooth beats razor sharp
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
  return 'over';   // the side-on race keeps its shape: on a tall screen its buttons go below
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
    if (P && isLive(r) && r.kind === 'race') { const sy = e.clientY - P.y; if (sy < -24 && P.sw !== 1) { P.sw = 1; ptrDown = false; setDown(); rcJump(); } else if (sy > 24 && P.sw !== 2) { P.sw = 2; ptrDown = true; setDown(); } return; }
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
  hold('rcRun', () => { btnRun = true; setDown(); if (RC && RC.ctl && !RC.tired && RC.en > 0.1) { RC.dash = 0.9; beep([523, 784], 0.04); } }, () => { btnRun = false; setDown(); });
  hold('rcThrow', rcThrow);
  $('liveExit').addEventListener('click', () => $('homeBtn').click());
}
