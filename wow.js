'use strict';
/* The game shelf comes alive: every tile carries a small scene of its game that plays itself, tiles lean toward the pointer,
   and one tile at a time acts out a few moves while the shelf is idle. Fixed drawings only; nothing here comes from the network. */
const PV = (() => {
  const d = t => ` style="--d:${t}s"`;
  const X = (x, y, s, t, c = 'var(--p0)') => `<path class="a-draw" pathLength="1" d="M${x - s} ${y - s}L${x + s} ${y + s}M${x + s} ${y - s}L${x - s} ${y + s}" stroke="${c}"${d(t)}/>`;
  const O = (x, y, r, t, c = 'var(--p1)') => `<circle class="a-draw" pathLength="1" cx="${x}" cy="${y}" r="${r}" stroke="${c}"${d(t)}/>`;
  const L = (x1, y1, x2, y2, t, c = 'var(--p0)', w = 3) => `<path class="a-draw" pathLength="1" d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="${w}"${d(t)}/>`;
  const G = (x1, y1, x2, y2) => `<path class="g" d="M${x1} ${y1}L${x2} ${y2}"/>`;
  const D = (x, y, r, c, t, cls = 'a-pop') => `<circle class="${cls}" cx="${x}" cy="${y}" r="${r}" fill="${c}"${t === null ? '' : d(t)}/>`;
  const R = (x, y, w, h, c, t, cls = 'a-pop', rx = 3, extra = '') => `<rect class="${cls}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${c}"${extra}${t === null ? '' : d(t)}/>`;
  const T = (x, y, s, c, t, size = 11, cls = 'a-pop') => `<text class="${cls}" x="${x}" y="${y}" font-size="${size}" fill="${c}" text-anchor="middle"${t === null ? '' : d(t)}>${s}</text>`;
  const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const tiles = (chars, cols, x0, w, gap, y = 30, h = 20) => chars.map((ch, i) => R(x0 + i * (w + gap), y, w, h, cols[i], 0.16 * i, 'a-flip', 4) + T(x0 + i * (w + gap) + w / 2, y + h / 2 + 4.2, ch, '#fff', 0.16 * i + 0.1, 12)).join('');
  const card = (x, y, t, s, c, rot = 0) => `<g transform="rotate(${rot} ${x + 6} ${y + 9})">` + R(x, y, 12, 18, 'var(--pv-card)', t, 'a-deal', 2.5, ' stroke="var(--pv-line)" stroke-width=".6"') + (s ? T(x + 6, y + 12.5, s, c, t + 0.12, 8.5) : '') + '</g>';
  const P = 'var(--p0)', Q = 'var(--p1)', U = 'var(--p2)', V = 'var(--p3)', INK = 'var(--pv-ink)', TXT = 'var(--ink)';
  const S = {
    ttt: G(50, 10, 50, 70) + G(70, 10, 70, 70) + G(30, 30, 90, 30) + G(30, 50, 90, 50)
      + X(40, 20, 6, 0) + O(60, 40, 6.5, 0.25) + X(80, 20, 6, 0.5) + O(40, 60, 6.5, 0.75) + X(60, 20, 6, 1) + L(32, 20, 88, 20, 1.35, P, 3),
    five: seq(7, i => G(24 + i * 12, 6, 24 + i * 12, 74)) + seq(7, i => G(18, 10 + i * 10, 102, 10 + i * 10))
      + [[60, 40, P], [60, 50, Q], [48, 50, P], [48, 40, Q], [72, 30, P], [72, 40, Q], [36, 60, P], [84, 30, Q], [84, 20, P]].map(([x, y, c], i) => D(x, y, 4.2, c, i * 0.15)).join('') + L(32, 63.3, 88, 16.7, 1.5, P, 2.6),
    four: R(27, 7, 66, 66, 'var(--pv-board)', null, '', 8) + seq(25, k => D(36 + (k % 5) * 12, 16 + Math.floor(k / 5) * 12, 4.4, 'var(--pv-hole)', null, ''))
      + [[2, 4, P], [3, 4, V], [2, 3, P], [3, 3, V], [2, 2, P], [1, 4, V], [2, 1, P]].map(([c, r, col], i) => D(36 + c * 12, 16 + r * 12, 4.4, col, i * 0.2, 'a-drop')).join(''),
    rev: R(33, 13, 54, 54, 'var(--pv-felt)', null, '', 6) + seq(3, i => G(46.5 + i * 13.5, 13, 46.5 + i * 13.5, 67) + G(33, 26.5 + i * 13.5, 87, 26.5 + i * 13.5))
      + [[1, 1, INK], [2, 2, INK], [1, 2, '#fff'], [2, 1, '#fff']].map(([c, r, col]) => D(39.75 + c * 13.5, 19.75 + r * 13.5, 4.8, col, null, '')).join('')
      + D(39.75, 33.25, 4.8, '#fff', 0.1) + D(53.25, 33.25, 4.8, '#fff', 0.4, 'a-flip') + D(80.25, 46.75, 4.8, INK, 0.9) + D(66.75, 46.75, 4.8, INK, 1.2, 'a-flip'),
    dots: L(36, 20, 52, 20, 0, P) + L(52, 20, 52, 40, 0.2, Q) + L(36, 20, 36, 40, 0.4, P) + L(36, 40, 52, 40, 0.6, Q) + R(38.5, 22.5, 11, 15, Q, 0.85, 'a-pop soft')
      + L(52, 20, 68, 20, 1.05, P) + L(68, 20, 68, 40, 1.25, Q) + L(52, 40, 68, 40, 1.45, P) + R(54.5, 22.5, 11, 15, P, 1.7, 'a-pop soft')
      + seq(12, k => D(36 + (k % 4) * 16, 20 + Math.floor(k / 4) * 20, 2.6, TXT, null, '')),
    pairs: seq(6, k => R(29 + (k % 3) * 22, 11 + Math.floor(k / 3) * 31, 18, 26, 'var(--pv-back)', null, '', 4))
      + R(29, 11, 18, 26, 'var(--pv-card)', 0.2, 'a-flip', 4) + T(38, 28.5, '★', V, 0.32, 13) + R(73, 42, 18, 26, 'var(--pv-card)', 0.8, 'a-flip', 4) + T(82, 59.5, '★', V, 0.92, 13),
    dice: `<g class="a-roll"${d(0)}>` + R(30, 26, 28, 28, 'var(--pv-card)', null, '', 6, ' stroke="var(--pv-line)" stroke-width=".8"') + [[37, 33], [51, 33], [44, 40], [37, 47], [51, 47]].map(([x, y]) => D(x, y, 2.4, INK, null, '')).join('') + '</g>'
      + `<g class="a-roll"${d(0.15)}>` + R(62, 26, 28, 28, 'var(--pv-card)', null, '', 6, ' stroke="var(--pv-line)" stroke-width=".8"') + [[69, 33], [76, 40], [83, 47]].map(([x, y]) => D(x, y, 2.4, INK, null, '')).join('') + '</g>'
      + T(60, 70, '+8', V, 0.95, 12),
    gridlock: seq(25, k => R(35.5 + (k % 5) * 10, 15.5 + Math.floor(k / 5) * 10, 9, 9, 'var(--pv-tile)', null, '', 2))
      + [[1, 1], [2, 1], [2, 2], [3, 2], [3, 3]].map(([c, r], i) => R(35.5 + c * 10, 15.5 + r * 10, 9, 9, 'var(--pv-burn)', 0.2 + i * 0.25, 'a-pop', 2)).join('') + D(80, 60, 3.6, P, 1.4) + D(40, 20, 3.6, Q, null, ''),
    holdem: `<ellipse cx="60" cy="42" rx="50" ry="29" fill="var(--pv-felt)"/>` + ['♠', '♥', '♦', '♣', '♥'].map((s, i) => card(27 + i * 14, 30, i * 0.16, s, i % 2 ? Q : INK)).join('') + D(53, 62, 3.4, V, 1) + D(60, 62, 3.4, P, 1.1) + D(67, 62, 3.4, Q, 1.2),
    liars: card(40, 34, null, '?', 'var(--muted)', -14) + card(54, 31, null, '?', 'var(--muted)', 0) + card(68, 34, null, '?', 'var(--muted)', 14)
      + R(64, 8, 40, 17, 'var(--pv-card)', 0.2, 'a-pop', 8, ' stroke="var(--pv-line)" stroke-width=".6"') + T(84, 20.5, '3 × K', INK, 0.3, 9) + R(14, 12, 34, 17, Q, 1, 'a-pop', 8) + T(31, 24.5, 'Liar!', '#fff', 1.1, 9),
    sets: [['♠', INK, -24], ['♥', Q, -8], ['♦', Q, 8], ['♣', INK, 24]].map(([s, c, rot], i) => `<g transform="rotate(${rot} 60 96)">` + R(51, 18, 18, 27, 'var(--pv-card)', i * 0.2, 'a-deal', 3, ' stroke="var(--pv-line)" stroke-width=".6"') + T(60, 30, 'K', c, i * 0.2 + 0.1, 9) + T(60, 40.5, s, c, i * 0.2 + 0.1, 9) + '</g>').join(''),
    word: tiles(['C', 'R', 'A', 'N', 'E'], ['var(--hit)', 'var(--miss)', 'var(--near)', 'var(--hit)', 'var(--hit)'], 15, 16, 2.5),
    maths: tiles(['7', '×', '8'], ['var(--hit)', 'var(--miss)', 'var(--hit)'], 22, 18, 3, 22, 22) + T(89, 38, '=', 'var(--pv-ink)', 0.5, 15) + R(40, 50, 40, 18, 'var(--near)', 0.75, 'a-pop', 6) + T(60, 63.5, '56', '#fff', 0.9, 12),
    eq: tiles(['2', '+', '3', '=', '5'], ['var(--near)', 'var(--hit)', 'var(--miss)', 'var(--hit)', 'var(--hit)'], 15, 16, 2.5),
    code: ['4', '0', '7', '1'].map((ch, i) => R(14 + i * 15, 30, 13, 20, 'var(--pv-card)', i * 0.12, 'a-pop', 4, ' stroke="var(--pv-line)" stroke-width=".8"') + T(20.5 + i * 15, 44.2, ch, INK, i * 0.12, 11)).join('')
      + D(86, 40, 7, 'var(--hit)', 0.8) + T(86, 44, '2', '#fff', 0.85, 10) + D(103, 40, 7, 'var(--near)', 1.05) + T(103, 44, '1', '#fff', 1.1, 10),
    duel: seq(4, i => R(23 + i * 19, 28, 16, 22, 'none', null, 'q', 4) + T(31 + i * 19, 43.5, '?', 'var(--muted)', null, 11, 'qm'))
      + [[1, '2', 0.3], [3, '4', 0.55], [0, '1', 1.2]].map(([i, ch, t]) => R(23 + i * 19, 28, 16, 22, 'var(--hit)', t, 'a-flip', 4) + T(31 + i * 19, 43.5, ch, '#fff', t + 0.1, 12)).join(''),
    sea: R(22, 8, 76, 64, 'var(--pv-sea)', null, '', 8) + seq(5, i => G(34.7 + i * 12.7, 8, 34.7 + i * 12.7, 72) + (i < 4 ? G(22, 20.8 + i * 12.8, 98, 20.8 + i * 12.8) : ''))
      + R(46, 42, 40, 9, 'var(--pv-ship)', null, '', 4.5) + D(30, 26, 2.6, '#fff', 0.15) + D(90, 62, 2.6, '#fff', 0.45) + D(54, 46.5, 3.4, 'var(--warn)', 0.8) + D(66, 46.5, 3.4, 'var(--warn)', 1.1) + D(78, 46.5, 3.4, 'var(--warn)', 1.4),
    trail: `<path class="a-draw slow" pathLength="1" d="M16 62H46V32H78V14" stroke="${P}" stroke-width="3.4"${d(0)}/><path class="a-draw slow" pathLength="1" d="M104 18H72V50H42V68" stroke="${Q}" stroke-width="3.4"${d(0.15)}/>` + D(78, 14, 3.6, P, 1.5) + D(42, 68, 3.6, Q, 1.65),
    circuit: `<path d="M36 16H84A24 24 0 0 1 84 64H36A24 24 0 0 1 36 16Z" fill="none" stroke="var(--pv-road)" stroke-width="11"/><path d="M36 16H84A24 24 0 0 1 84 64H36A24 24 0 0 1 36 16Z" fill="none" stroke="var(--pv-card)" stroke-width=".8" stroke-dasharray="3 4" opacity=".7"/>`
      + `<path class="a-lap" pathLength="1" d="M36 16H84A24 24 0 0 1 84 64H36A24 24 0 0 1 36 16Z" stroke="${Q}" stroke-width="6" stroke-dasharray=".05 .95" style="--o:.86;--d:0s"/><path class="a-lap" pathLength="1" d="M36 16H84A24 24 0 0 1 84 64H36A24 24 0 0 1 36 16Z" stroke="${P}" stroke-width="6" stroke-dasharray=".05 .95" style="--o:.74;--d:.12s"/>`,
    skyway: R(14, 58, 28, 7, V, null, '', 3.5) + R(46, 44, 28, 7, P, null, '', 3.5) + R(80, 30, 26, 7, U, null, '', 3.5)
      + `<g class="a-hop"${d(0.1)}>` + R(24.5, 46, 7, 12, TXT, null, '', 3) + D(28, 41.5, 4, TXT, null, '') + '</g>' + T(93, 23, '★', V, 1.5, 11),
    race: G(10, 62, 110, 62) + R(46, 52, 3.5, 10, V, null, '', 1) + R(78, 52, 3.5, 10, V, null, '', 1) + `<g class="a-run"${d(0.1)}>` + R(16.5, 46, 7, 12, P, null, '', 3) + D(20, 41.5, 4, P, null, '') + '</g>' + T(102, 50, '⚑', Q, 1.6, 13),
  };
  return g => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 120 80'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'pv');
    svg.innerHTML = S[g] || '';
    return S[g] ? svg : null;
  };
})();

(() => {
  const shelf = document.getElementById('gallery');
  if (!shelf) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // one tile at a time acts out its game while the shelf is on screen and nobody is pointing at a tile
  let held = null, last = null;
  const play = (t, ms) => { if (!t) return; t.classList.remove('live'); void t.offsetWidth; t.classList.add('live'); clearTimeout(t._pv); t._pv = setTimeout(() => t.classList.remove('live'), ms); };
  setInterval(() => {
    if (calm.matches || held || document.hidden || !shelf.getClientRects().length || document.querySelector('dialog[open]')) return;
    const all = [...shelf.querySelectorAll('.tile-g')].filter(t => t !== last);
    if (all.length) play(last = all[Math.floor(Math.random() * all.length)], 3200);
  }, 2600);
  if (!matchMedia('(hover: hover)').matches) return;
  let raf = 0, ev = null;
  shelf.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    ev = e;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const t = ev.target.closest && ev.target.closest('.tile-g');
      if (held && held !== t) { held.style.removeProperty('--rx'); held.style.removeProperty('--ry'); held.classList.remove('tilt'); }
      if (t && t !== held && !calm.matches) play(t, 3200);
      held = t || null;
      if (!t || calm.matches) return;
      const b = t.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width, y = (ev.clientY - b.top) / b.height;
      t.classList.add('tilt');
      t.style.setProperty('--ry', ((x - 0.5) * 10).toFixed(2) + 'deg'); t.style.setProperty('--rx', ((0.5 - y) * 10).toFixed(2) + 'deg');
      t.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); t.style.setProperty('--my', (y * 100).toFixed(1) + '%');
    });
  });
  shelf.addEventListener('pointerleave', () => { if (held) { held.style.removeProperty('--rx'); held.style.removeProperty('--ry'); held.classList.remove('tilt'); held = null; } });
})();
