/* Noughts & more, game in test: Lane dash. Every player drives their own copy of the same road, side by side.
   Three lanes: dodge what is in the way, drive over the arrows for a burst of speed. Each browser drives its own car
   and reports how far it has got; the host keeps the finishing times. */
'use strict';
labGame((() => {
  const LEN = 1800, VMAX = 66, ACC = 36, DT = 1 / 120, VIEW = 80, topAt = d => 46 + 20 * Math.max(0, Math.min(1, d / LEN)), WAIT = 3200, DNF = 20000;
  const tracks = {};
  // The road: a row of three cells every so often. 1 is something to dodge, 2 is a speed pad. Never all three blocked.
  function track(seed) {
    if (tracks[seed]) return tracks[seed];
    let s = seed >>> 0;
    const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const rows = [];
    let z = 56, free = 1;
    while (z < LEN - 40) {
      const f = z / LEN, cells = [0, 0, 0];
      if (rnd() < 0.2 + 0.45 * f) { const keep = Math.max(0, Math.min(2, free + (rnd() < 0.5 ? -1 : 1) * (rnd() < 0.8 ? 1 : 0))); for (let k = 0; k < 3; k++) if (k !== keep) cells[k] = 1; free = keep; }
      else { const b = Math.floor(rnd() * 3); cells[b] = 1; if (b === free) free = b === 1 ? (rnd() < 0.5 ? 0 : 2) : 1; }
      if (rnd() < 0.3) { const open = [0, 1, 2].filter(k => !cells[k]); cells[open[Math.floor(rnd() * open.length)]] = 2; }
      rows.push({ z, cells, kind: Math.floor(rnd() * 3) });
      z += 52 - 12 * f + rnd() * 10;
    }
    return tracks[seed] = rows;
  }
  const rowAfter = (rows, d) => { let lo = 0, hi = rows.length; while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m].z <= d) lo = m + 1; else hi = m; } return lo; };

  /* ---------- this browser's own car ---------- */
  let R = null, UI = null, L = null, cvs = null, raf = 0, seen = {};
  function reset(r, ui) {
    const mine = r.pos[ui.me], back = ui.playing && mine && mine.d > 5;      // back after a reload: carry on from where the host last saw this car
    L = { seed: r.seed, rows: track(r.seed), t0: performance.now() + (back ? 0 : WAIT), said: 4, d: back ? mine.d : 0, v: back ? mine.v : 0, lane: back ? mine.l : 1, x: back ? mine.l : 1,
          steps: back ? Math.round((mine.t || 0) / 1000 / DT) : 0, acc: 0, last: 0, hitT: 0, boostT: 0, gone: {}, done: false, sent: 0, flash: 0 };
    seen = {};
  }
  let lay = null, drag = null;                                 // where my own road is on the screen; the thumb that is down
  function laneTo(k) { if (!L || !R || R.over || !UI.playing || L.done || performance.now() < L.t0) return; k = Math.max(0, Math.min(2, k)); if (k !== L.lane) { UI.beep([k < L.lane ? 440 : 494], 0.03); L.lane = k; } }
  function press(x) {
    if (!lay || !L) return;
    const rx = lay.x + lay.w * 0.13, rw = lay.w * 0.74;
    const carX = rx + rw * (L.lane + 0.5) / 3, dead = rw / 6;      // left of my car: one lane left; right of it: one lane right
    if (x < carX - dead) steer(-1); else if (x > carX + dead) steer(1);
  }
  function steer(dir) {
    if (!L || !R || R.over || !UI.playing || L.done || performance.now() < L.t0) return;
    const to = Math.max(0, Math.min(2, L.lane + dir));
    if (to !== L.lane) { L.lane = to; UI.beep([dir < 0 ? 440 : 494], 0.03); }
  }
  function step() {
    const t = L.steps * DT;
    L.steps++;
    const top = topAt(L.d) * (L.boostT > t ? 1.4 : 1);
    if (L.v < top) L.v = Math.min(top, L.v + ACC * (L.boostT > t ? 2.2 : 1) * DT); else L.v -= (L.v - top) * 2 * DT;
    const from = L.d;
    L.d += L.v * DT;
    L.x += Math.max(-16 * DT, Math.min(16 * DT, L.lane - L.x));
    for (let i = rowAfter(L.rows, from); i < L.rows.length && L.rows[i].z <= L.d; i++) {
      const c = L.rows[i].cells[L.lane];
      if (c === 1 && L.hitT <= t) { L.v *= 0.3; L.hitT = t + 0.7; L.gone[i + ':' + L.lane] = performance.now(); L.flash = performance.now(); UI.beep([180, 130], 0.09); }
      else if (c === 2) { L.boostT = t + 1.6; L.gone[i + ':' + L.lane] = performance.now(); UI.beep([659, 880], 0.06); }
    }
    if (L.d >= LEN && !L.done) { L.done = true; L.fin = Math.round(L.steps * DT * 1000); UI.beep([659, 784, 1047], 0.09); UI.act({ fin: L.fin }); }
  }
  function tick(now) {
    const r = R;
    if (!L || L.seed !== r.seed) reset(r, UI);
    if (!UI.playing || r.over) return;
    if (now < L.t0) { const n = Math.ceil((L.t0 - now) / 1000); if (n < L.said && n <= 3) { L.said = n; UI.beep([440], 0.07); } L.last = L.t0; return; }
    if (L.said > 0) { L.said = 0; UI.beep([880], 0.14); }
    if (!L.last || L.last < L.t0) L.last = L.t0;
    L.acc += Math.min(0.1, (now - L.last) / 1000); L.last = now;
    while (L.acc >= DT) { L.acc -= DT; if (!L.done) step(); else L.v = Math.max(0, L.v - 26 * DT), L.d += L.v * DT; }
    if (!L.done && now - L.sent > 200) { L.sent = now; UI.act({ d: Math.round(L.d), l: L.lane, v: Math.round(L.v), t: Math.round(L.steps * DT * 1000) }); }
  }

  /* ---------- drawing ---------- */
  const cols = {};
  const colOf = id => { const v = UI.col(id), m = /--[\w-]+/.exec(v); if (!m) return '#4466cc'; return cols[m[0]] || (cols[m[0]] = getComputedStyle(cvs).getPropertyValue(m[0]).trim() || '#4466cc'); };
  const rrect = (g, x, y, w, h, q) => { g.beginPath(); g.moveTo(x + q, y); g.arcTo(x + w, y, x + w, y + h, q); g.arcTo(x + w, y + h, x, y + h, q); g.arcTo(x, y + h, x, y, q); g.arcTo(x, y, x + w, y, q); g.closePath(); };
  function car(g, x, y, u, col, hit, boost, now) {
    g.save(); g.translate(x, y);
    if (hit) { g.rotate(Math.sin(now / 40) * 0.18); g.globalAlpha = 0.55 + 0.45 * Math.sin(now / 30) ** 2; }
    if (boost) { g.fillStyle = '#ffb02e'; g.beginPath(); g.moveTo(-u * 0.22, u * 0.95); g.lineTo(0, u * (1.5 + Math.random() * 0.4)); g.lineTo(u * 0.22, u * 0.95); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,.22)'; rrect(g, -u * 0.46, -u * 0.9, u, u * 2, u * 0.24); g.fill();
    g.fillStyle = '#1b1d2e'; for (const [wx, wy] of [[-0.62, -0.62], [0.42, -0.62], [-0.62, 0.38], [0.42, 0.38]]) g.fillRect(wx * u, wy * u, u * 0.2, u * 0.4);
    g.fillStyle = col; rrect(g, -u * 0.5, -u, u, u * 2, u * 0.26); g.fill(); g.strokeStyle = '#1b1d2e'; g.lineWidth = Math.max(1, u * 0.07); g.stroke();
    g.fillStyle = '#1b1d2e'; rrect(g, -u * 0.36, -u * 0.5, u * 0.72, u * 0.5, u * 0.1); g.fill(); rrect(g, -u * 0.32, u * 0.42, u * 0.64, u * 0.24, u * 0.08); g.fill();
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(-u * 0.4, -u * 0.96, u * 0.2, u * 0.1); g.fillRect(u * 0.2, -u * 0.96, u * 0.2, u * 0.1);
    g.restore();
  }
  function thing(g, x, y, u, kind) {
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(x + u * 0.1, y + u * 0.3, u * 0.62, u * 0.3, 0, 0, 7); g.fill();
    if (kind === 0) {                              // cone
      g.fillStyle = '#f0f0f2'; rrect(g, x - u * 0.6, y + u * 0.2, u * 1.2, u * 0.26, u * 0.08); g.fill();
      g.fillStyle = '#f07a2b'; g.beginPath(); g.moveTo(x - u * 0.44, y + u * 0.24); g.lineTo(x, y - u * 0.75); g.lineTo(x + u * 0.44, y + u * 0.24); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x - u * 0.27, y - u * 0.12); g.lineTo(x - u * 0.17, y - u * 0.36); g.lineTo(x + u * 0.17, y - u * 0.36); g.lineTo(x + u * 0.27, y - u * 0.12); g.fill();
    } else if (kind === 1) {                       // barrier
      g.fillStyle = '#fff'; rrect(g, x - u * 0.85, y - u * 0.3, u * 1.7, u * 0.56, u * 0.1); g.fill();
      g.fillStyle = '#d9473c'; for (let k = 0; k < 3; k++) g.fillRect(x - u * 0.72 + k * u * 0.56, y - u * 0.3, u * 0.28, u * 0.56);
      g.strokeStyle = '#1b1d2e'; g.lineWidth = Math.max(1, u * 0.06); rrect(g, x - u * 0.85, y - u * 0.3, u * 1.7, u * 0.56, u * 0.1); g.stroke();
    } else {                                       // tyres
      for (const [ox, oy] of [[-0.42, 0.1], [0.42, 0.1], [0, -0.3]]) { g.fillStyle = '#23252f'; g.beginPath(); g.arc(x + ox * u, y + oy * u, u * 0.42, 0, 7); g.fill(); g.fillStyle = '#5a5e6c'; g.beginPath(); g.arc(x + ox * u, y + oy * u, u * 0.18, 0, 7); g.fill(); }
    }
  }
  function strip(g, x0, w, H, p, mine, now) {
    const r = R, view = mine && UI.playing ? { d: L.d + (L.done ? 0 : L.v * L.acc), x: L.x, v: L.v } : other(p, now), d = view.d, ppm = H / VIEW, carY = H * 0.78, col = colOf(p);
    const rx = x0 + w * 0.13, rw = w * 0.74, lw = rw / 3, u = Math.min(lw * 0.36, H * 0.045), Y = z => carY - (z - d) * ppm, t = L ? L.steps * DT : 0;
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip();
    g.fillStyle = '#9bcb7c'; g.fillRect(x0, 0, w, H);
    for (let k = Math.floor((d - 12) / 9); k * 9 < d + VIEW; k++) {                                         // the verge going by: stripes and bushes
      const y = Y(k * 9);
      if (k % 2) { g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x0, y - 9 * ppm, w, 9 * ppm); }
      const h = Math.abs(Math.sin(k * 12.9898 + r.seed % 97) * 43758.5453) % 1;
      if (h < 0.55) { const bx = h < 0.275 ? x0 + w * 0.06 : x0 + w * 0.94, q = Math.max(4, w * 0.045) * (0.8 + h); g.fillStyle = 'rgba(0,0,0,.14)'; g.beginPath(); g.arc(bx + 2, y + 3, q, 0, 7); g.fill(); g.fillStyle = h < 0.2 ? '#5a9f4a' : '#3f8f4c'; g.beginPath(); g.arc(bx, y, q, 0, 7); g.fill(); }
    }
    g.fillStyle = '#f4f4f6'; g.fillRect(rx - 4, 0, rw + 8, H);
    g.fillStyle = '#d9473c'; for (let k = Math.floor((d - 12) / 3); k * 3 < d + VIEW; k += 2) { const y = Y(k * 3); g.fillRect(rx - 4, y - 3 * ppm, 4, 3 * ppm); g.fillRect(rx + rw, y - 3 * ppm, 4, 3 * ppm); }
    g.fillStyle = '#484c55'; g.fillRect(rx, 0, rw, H);
    g.fillStyle = 'rgba(255,255,255,.5)'; for (let k = Math.floor((d - 12) / 6); k * 6 < d + VIEW; k++) { const y = Y(k * 6); g.fillRect(rx + lw - 1.5, y - 2.6 * ppm, 3, 2.6 * ppm); g.fillRect(rx + 2 * lw - 1.5, y - 2.6 * ppm, 3, 2.6 * ppm); }
    if (LEN < d + VIEW) { const y = Y(LEN), q = lw / 4; for (let k = 0; k < 12; k++) for (let j = 0; j < 2; j++) { g.fillStyle = (k + j) % 2 ? '#fff' : '#16182c'; g.fillRect(rx + k * q, y - (j + 1) * q, q, q); } }
    const rows = L.rows;
    for (let i = rowAfter(rows, d - 14); i < rows.length && rows[i].z < d + VIEW; i++) {
      const row = rows[i], y = Y(row.z);
      for (let k = 0; k < 3; k++) {
        const c = row.cells[k], x = rx + lw * (k + 0.5), gone = mine ? L.gone[i + ':' + k] : 0;
        if (c === 2 && !gone) { g.fillStyle = '#35c2a0'; rrect(g, x - lw * 0.36, y - u * 0.9, lw * 0.72, u * 1.8, u * 0.2); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, u * 0.16); g.lineJoin = 'round'; for (const o of [-0.3, 0.3]) { g.beginPath(); g.moveTo(x - u * 0.4, y + (o + 0.2) * u); g.lineTo(x, y + (o - 0.2) * u); g.lineTo(x + u * 0.4, y + (o + 0.2) * u); g.stroke(); } }
        else if (c === 1) { if (gone) { const a = (now - gone) / 500; if (a < 1) { g.save(); g.globalAlpha = 1 - a; g.translate(x + (k - 1 || 1) * a * lw, y - a * u * 2); g.rotate(a * 5); thing(g, 0, 0, u, row.kind); g.restore(); } } else thing(g, x, y, u, row.kind); }
      }
    }
    const boost = mine && UI.playing ? L.boostT > t : view.v > topAt(view.d) * 1.1, hit = mine && UI.playing ? L.hitT > t : false;
    if (boost) { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 2; for (let k = 0; k < 7; k++) { const lx = rx + ((k * 0.37 + 0.11) % 1) * rw, ly = ((now * 0.9 + k * 131) % H); g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx, ly + H * 0.08); g.stroke(); } }
    car(g, rx + lw * (view.x + 0.5), carY, u, col, hit, boost, now);
    // the label: who, where in the race, how far
    const fin = r.fin[p], place = 1 + r.players.filter(q => q !== p && (r.fin[q] !== undefined ? fin === undefined || r.fin[q] < fin : fin === undefined && dOf(q, now) > d)).length, fs = Math.max(11, Math.min(15, w * 0.085));
    g.fillStyle = 'rgba(255,255,255,.9)'; rrect(g, x0 + 5, 5, w - 10, fs * 2.5, 9); g.fill();
    g.fillStyle = col; rrect(g, x0 + 5, 5, 5, fs * 2.5, 2.5); g.fill();
    g.fillStyle = '#16182c'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `800 ${fs}px ${getComputedStyle(cvs).fontFamily}`;
    let name = mine ? 'You' : UI.nameOf(p); while (name.length > 3 && g.measureText(name).width > w - 26 - fs * 2) name = name.slice(0, -2) + '…';
    g.fillText(name, x0 + 16, 5 + fs * 0.78); g.textAlign = 'right'; g.fillText(['1st', '2nd', '3rd', '4th'][place - 1], x0 + w - 11, 5 + fs * 0.78);
    g.fillStyle = 'rgba(22,24,44,.14)'; rrect(g, x0 + 16, 5 + fs * 1.6, w - 27, fs * 0.42, fs * 0.21); g.fill();
    g.fillStyle = col; rrect(g, x0 + 16, 5 + fs * 1.6, Math.max(fs * 0.42, (w - 27) * Math.min(1, d / LEN)), fs * 0.42, fs * 0.21); g.fill();
    if (fin !== undefined) { g.textAlign = 'center'; g.font = `800 ${Math.max(14, w * 0.12)}px ${getComputedStyle(cvs).fontFamily}`; g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText((fin / 1000).toFixed(1) + ' s', x0 + w / 2, H * 0.4); g.fillStyle = '#16182c'; g.fillText((fin / 1000).toFixed(1) + ' s', x0 + w / 2, H * 0.4); }
    if (mine && L.flash && now - L.flash < 220) { g.fillStyle = `rgba(217,71,60,${0.3 * (1 - (now - L.flash) / 220)})`; g.fillRect(x0, 0, w, H); }
    g.restore();
  }
  // Where another player's car is drawn: from its last report, rolled forward a little at the speed it reported.
  function other(p, now) {
    const q = R.pos[p] || { d: 0, l: 1, v: 0 };
    let s = seen[p];
    if (!s || s.d !== q.d || s.l !== q.l) s = seen[p] = { d: q.d, l: q.l, v: q.v, at: now, show: s ? s.show : q.d, x: s ? s.x : q.l };
    const want = R.fin[p] !== undefined ? LEN + 6 : q.d + q.v * Math.min(0.6, (now - s.at) / 1000);
    s.show += (want - s.show) * 0.15; s.x += Math.max(-0.15, Math.min(0.15, q.l - s.x));
    return { d: s.show, x: s.x, v: q.v };
  }
  const dOf = (p, now) => (p === UI.me && UI.playing ? L.d : seen[p] ? seen[p].show : (R.pos[p] || { d: 0 }).d);
  function draw(now) {
    const cv = cvs, dpr = Math.min(2, devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext('2d'), r = R;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const order = r.players.slice().sort((a, b) => (b === UI.me) - (a === UI.me)), n = order.length, gap = 6, big = W < 560 && n > 1 && UI.playing;
    const w = big ? (W - gap * (n - 1)) * (n === 2 ? 0.66 : 0.52) : Math.min((W - gap * (n - 1)) / n, H * 0.62), wo = big ? (W - gap * (n - 1) - w) / (n - 1) : w, left = big ? 0 : (W - (w * n + gap * (n - 1))) / 2;
    lay = { x: left, w }; { const tag = Math.round(left + w * 0.13) + ',' + Math.round(w * 0.74); if (cv.dataset.road !== tag) cv.dataset.road = tag; }   // where my road is, for the tests too
    g.clearRect(0, 0, W, H);
    order.forEach((p, k) => { const x = k ? left + w + gap + (k - 1) * (wo + gap) : left, ww = k ? wo : w; g.save(); rrect(g, x, 0, ww, H, 14); g.clip(); strip(g, x, ww, H, p, p === UI.me, now); g.restore(); });
    if (UI.playing && !r.over && now < L.t0) {
      const k = Math.ceil((L.t0 - now) / 1000), txt = k > 3 ? 'Get ready' : String(k), fs = k > 3 ? Math.max(20, w * 0.13) : Math.max(54, w * 0.4);
      g.font = `800 ${fs}px ${getComputedStyle(cv).fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.92)'; g.strokeText(txt, left + w / 2, H * 0.42); g.fillStyle = '#16182c'; g.fillText(txt, left + w / 2, H * 0.42);
    }
    if (UI.playing && !r.over && !L.done && UI.coarse) {                                                    // where the thumbs go: there for the whole race
      g.globalAlpha = L.d < 90 ? 0.6 : 0.34; g.fillStyle = '#fff';
      for (const s of [-1, 1]) { const x = left + w / 2 + s * w * 0.3, y = H * 0.93, q = Math.max(13, w * 0.07); g.beginPath(); g.moveTo(x + s * q, y); g.lineTo(x - s * q * 0.6, y - q); g.lineTo(x - s * q * 0.6, y + q); g.fill(); }
      g.globalAlpha = 1;
    }
  }
  function frame(now) {
    if (!cvs || !cvs.isConnected || !R) { raf = 0; return; }
    try { tick(now); draw(now); } catch (e) { console.error(e); }
    raf = requestAnimationFrame(frame);
  }
  addEventListener('keydown', e => {
    if (!cvs || !cvs.isConnected || !R || R.over || e.metaKey || e.ctrlKey || e.altKey || (e.target.closest && e.target.closest('input, textarea, dialog'))) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, dir = k === 'ArrowLeft' || k === 'a' ? -1 : k === 'ArrowRight' || k === 'd' ? 1 : 0;
    if (dir) { e.preventDefault(); steer(dir); }
  });

  /* ---------- the host ---------- */
  function close(r, api) {
    const done = r.players.filter(p => r.fin[p] !== undefined);
    if (!done.length) return;
    const best = Math.min(...done.map(p => r.fin[p]));
    api.finish(done.filter(p => r.fin[p] === best));
  }
  const mark = r => { r.pct = Object.fromEntries(r.players.map(p => [p, Math.round(100 * Math.min(1, ((r.pos[p] || { d: 0 }).d) / LEN))])); };   // what the seat cards show: refreshed only when everyone is told
  function home(r, sid, ms, api) {
    r.fin[sid] = ms; r.pos[sid] = { ...(r.pos[sid] || {}), d: LEN, v: 0 }; mark(r);
    if (r.players.every(p => r.fin[p] !== undefined)) return close(r, api);
    if (!r.dl) { r.dl = true; api.after(DNF, a => close(r, a)); }
  }
  return {
    id: 'lanes', label: 'Lane dash', cat: 'Action', max: 4, hue: 'var(--p2)', time: '1 min', botDelay: 260, canvas: true,
    blurb: 'Your own road, next to everyone else\'s. Dodge, hit the speed pads, get there first.',
    help: 'Every player drives the same road, each on their own copy, shown side by side so you can see who is ahead. The road has three lanes. Tap left or right of your car, or swipe left and right anywhere (or press ← and →). Cones, barriers and tyres knock your speed right down, so steer round them. Green arrow pads give a burst of speed. The car drives itself: all you do is pick the lane. First to the chequered line wins; once the first car is home the rest have 20 seconds.',
    icon: '<rect class="i-sg" x="10" y="6" width="28" height="36" rx="4"/><path class="i-sa" d="M19.500 8v6M19.500 20v6M19.500 32v6M28.500 8v6M28.500 20v6M28.500 32v6"/><rect class="i-fd" x="21" y="26" width="6" height="11" rx="2"/><path class="i-fb" d="M14 12l2.500 5h-5z"/>',
    scene: [0, 1].map(k => `<g transform="translate(${28 + k * 36} 6)"><rect width="28" height="68" rx="4" fill="var(--pv-ink)" opacity=".16"/><path d="M9.500 4v60M18.500 4v60" stroke="var(--pv-ink)" stroke-opacity=".3" stroke-width="1.200" stroke-dasharray="5 5"/><path d="M${k ? 21 : 3} 22l3 6h-6z" fill="var(--hit)"/><rect class="a-bob" style="--d:${k * 0.4}s" x="${k ? 11 : 20}" y="${k ? 44 : 34}" width="6" height="11" rx="2" fill="var(--p${k ? 1 : 0})"/></g>`).join(''),
    fresh: ({ players }) => ({ turn: -1, seed: 0, pos: Object.fromEntries(players.map(p => [p, { d: 0, l: 1, v: 0, t: 0 }])), fin: {}, dl: false, pct: Object.fromEntries(players.map(p => [p, 0])) }),
    begin(r, api) {
      r.seed = 1 + api.rnd(2e9); api.secret.t0 = Date.now() + WAIT; api.secret.bot = {};
      const beat = a => { mark(r); if (!r.over) a.after(300, beat); };                     // keeps every screen up to date with where the cars are
      api.after(300, beat);
    },
    active: (r, p) => r.fin[p] === undefined,
    move(r, sid, d, api) {
      if (Number.isFinite(d.fin)) { if (d.fin < LEN / (VMAX * 1.4) * 1000) return false; return home(r, sid, Math.round(d.fin), api); }
      if (!Number.isFinite(d.d) || ![0, 1, 2].includes(d.l)) return false;
      r.pos[sid] = { d: Math.max(0, Math.min(LEN, Math.round(d.d))), l: d.l, v: Math.max(0, Math.min(100, Math.round(d.v) || 0)), t: Math.max(0, Math.round(d.t) || 0) };
      return false;                                                               // no need to tell everyone at once: the beat does
    },
    bot(r, api) {                                                                 // Milo drives on the host and reports like any other car; it clips something now and then
      const sid = api.bot, now = Date.now(), t0 = api.secret.t0 || (api.secret.t0 = now), all = api.secret.bot || (api.secret.bot = {}), B = all[sid] || (all[sid] = { at: t0, d: 0, v: 0, slow: 0 });
      if (now <= B.at) return null;
      const dt = Math.min(1, (now - B.at) / 1000), rows = track(r.seed), from = B.d;
      B.at = now; B.slow = Math.max(0, B.slow - dt);
      B.v = Math.min(topAt(B.d) * 0.98 * (B.slow > 0 ? 0.45 : 1), B.v + ACC * dt); B.d += B.v * dt;
      for (let i = rowAfter(rows, from); i < rows.length && rows[i].z <= B.d; i++) if (api.rnd(100) < 9) { B.slow = 0.9; B.v *= 0.4; }
      if (B.d >= LEN) return { fin: Math.max(Math.ceil(LEN / (VMAX * 1.4) * 1000), now - t0) };
      const nx = rows[rowAfter(rows, B.d)], cur = (r.pos[sid] || { l: 1 }).l, lane = !nx ? cur : nx.cells[cur] !== 1 ? cur : [1, 0, 2].find(k => nx.cells[k] !== 1);
      return { d: B.d, l: lane, v: B.v, t: now - t0 };
    },
    started: r => Object.values(r.pos).some(q => q.d > 0),
    score: (r, id) => ({ v: (r.pct && r.pct[id]) || 0, unit: '% of the road', short: '%' }),
    sub: (r, id) => (r.fin[id] !== undefined ? (r.fin[id] / 1000).toFixed(1) + ' s' : r.over ? 'did not finish' : ''),
    status(r, ui) {
      const order = r.players.slice().sort((a, b) => (r.fin[a] === undefined ? Infinity : r.fin[a]) - (r.fin[b] === undefined ? Infinity : r.fin[b]));
      const times = order.map(p => `${ui.who(p)} ${r.fin[p] === undefined ? (r.over ? 'did not finish' : 'still driving') : (r.fin[p] / 1000).toFixed(1) + ' s'}`).join(' · ');
      if (r.over) return ui.over(times, 'race', 'Race again');
      if (ui.playing && r.fin[ui.me] !== undefined) return { status: `You are home in ${(r.fin[ui.me] / 1000).toFixed(1)} s`, detail: times, tone: 'good' };
      if (r.dl) return { status: `${ui.listNames(order.filter(p => r.fin[p] !== undefined))} got home. Keep going!`, detail: times, tone: ui.playing ? 'mine' : '' };
      return { status: ui.playing ? 'Pick your lane' : 'Race in progress', detail: ui.playing ? (ui.coarse ? 'Tap left or right of your car, or swipe.' : '← and → change lane. Green pads are speed.') : times, tone: ui.playing ? 'mine' : '' };
    },
    render(r, box, ui) {
      R = r; UI = ui;
      ui.paint(box, 'shell', b => {
        const cv = ui.el('canvas', 'ld-cv');
        cv.setAttribute('aria-label', 'Lane dash: the roads');
        cv.addEventListener('pointerdown', e => { e.preventDefault(); const q = cv.getBoundingClientRect(); drag = { id: e.pointerId, x: e.clientX, moved: false }; try { cv.setPointerCapture(e.pointerId); } catch (x) {} if (e.pointerType === 'mouse') { press(e.clientX - q.left); drag.moved = true; } });
        cv.addEventListener('pointermove', e => { if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x; if (Math.abs(dx) >= 26) { steer(dx < 0 ? -1 : 1); drag.x = e.clientX; drag.moved = true; } });
        cv.addEventListener('pointerup', e => { if (!drag || drag.id !== e.pointerId) return; const q = cv.getBoundingClientRect(); if (!drag.moved) press(e.clientX - q.left); drag = null; });
        cv.addEventListener('pointercancel', () => { drag = null; });
        cv.addEventListener('contextmenu', e => e.preventDefault());
        b.append(cv);
      });
      cvs = box.querySelector('.ld-cv');
      if (!L || L.seed !== r.seed) reset(r, ui);
      if (!raf) raf = requestAnimationFrame(frame);
    },
    css: `
      .g-lanes { align-self: stretch; }
      .ld-cv { display: block; width: min(100cqw, 860px); height: min(100cqh, 760px); flex: none; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; border-radius: 14px; cursor: pointer; }`,
  };
})());
