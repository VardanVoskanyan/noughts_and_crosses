// Shared by every suite: a tiny static server for the site, and the checks that run inside the page.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// WebKit is the first choice. If this machine's WebKit cannot click a button on a blank page (seen when the display is asleep), use Firefox.
export async function launch() {
  const { webkit, firefox } = await import('playwright');
  if (process.env.ENGINE === 'chrome') { const { chromium } = await import('playwright'); const c = await chromium.launch({ channel: 'chrome' }); c.engine = 'chrome'; return c; }   // ENGINE=chrome: the installed Chrome
  let b = await webkit.launch();
  const t = await b.newPage(); await t.setContent('<button id="x" style="margin:120px" onclick="document.title=1">x</button>');
  const ok = await t.click('#x', { timeout: 3000 }).then(() => true, () => false); await t.close();
  if (ok) { b.engine = 'webkit'; return b; }
  await b.close(); b = await firefox.launch(); b.engine = 'firefox (WebKit could not click on this machine just now)'; return b;
}

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.png': 'image/png', '.svg': 'image/svg+xml' };
export function serve() {
  return new Promise(res => {
    const sizes = {};
    const srv = http.createServer((q, s) => {
      let p = decodeURIComponent(q.url.split('?')[0].split('#')[0]); if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || p.startsWith('/tests/') || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
      let b = fs.readFileSync(f); sizes[p] = b.length;
      // the tests are silent: the page's sound engine is switched off before any script runs
      if (p.endsWith('/index.html')) b = Buffer.from(String(b).replace('<head>', '<head><script>window.AudioContext = window.webkitAudioContext = undefined;</script>'));
      s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); s.end(b);
    }).listen(0, '127.0.0.1', () => res({ url: `http://127.0.0.1:${srv.address().port}/`, sizes, close: () => srv.close() }));
  });
}

export const VIEWS = [
  { name: 'desktop', width: 1440, height: 900, touch: false },
  { name: 'laptop', width: 1280, height: 720, touch: false },
  { name: 'tablet', width: 820, height: 1100, touch: true },
  { name: 'phone', width: 390, height: 664, touch: true },      // an iPhone with the browser's bars showing
  { name: 'small', width: 360, height: 600, touch: true },
  { name: 'window', width: 1000, height: 640, touch: false },   // a casual, not-maximised browser window
  { name: 'halfmac', width: 735, height: 800, touch: false },   // a browser snapped to half a laptop screen
];

// Runs in the page. Sets up a room with n seats on this browser, playing `game`.
export function pageSetup([game, n, mode]) {
  soloMode = false; clearTimeout(botTimer); isHost = true;
  initState();
  S.seats = Array.from({ length: n }, (_, i) => ({ id: i, name: ['Ann', 'Bartholomew', 'Cy', 'Dee'][i], on: true, c: i }));
  nextSeat = n; me = 0;
  document.body.classList.remove('solo');
  startRound(game, null, mode);
  render();
  return !!S.r;
}

// Runs in the page. Everything a player would notice as wrong on this screen, as a list of plain sentences.
export function pageAudit(touch) {
  const P = [], r = S.r, vw = innerWidth, vh = innerHeight, de = document.scrollingElement, $ = id => document.getElementById(id);
  const vis = e => { if (!e || e.closest('[hidden]')) return false; const b = e.getBoundingClientRect(), cs = getComputedStyle(e); return b.width > 0.5 && b.height > 0.5 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05; };
  const inView = e => { const b = e.getBoundingClientRect(); return b.top >= -1 && b.left >= -1 && b.bottom <= vh + 1 && b.right <= vw + 1; };
  const name = e => e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '') + (e.parentElement && e.parentElement.id ? ' in #' + e.parentElement.id : '');
  const once = new Set(), say = s => { if (!once.has(s)) { once.add(s); P.push(s); } };
  const strip = vis($('seats')) ? $('seats') : [...document.querySelectorAll('#play .felt .opps')].find(vis);   // where the players are shown: seat cards, or the pods round a card table

  // 1. nothing to scroll
  if (de.scrollHeight > vh + 1) say(`the page scrolls: it is ${de.scrollHeight - vh}px taller than the screen`);
  if (de.scrollWidth > vw + 1) say(`the page scrolls sideways by ${de.scrollWidth - vw}px`);
  const pan = $('arena').classList.contains('pan');                    // an open board that is dragged around on purpose
  { const e = $('board'); if (vis(e) && e.classList.contains('big')) {   // a big board needs lines you can actually see between its squares
      const sq = e.querySelector('button:not(.own)');
      if (sq) { const q = getComputedStyle(sq), lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        const a = lum(q.borderRightColor), b = lum(q.backgroundColor), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (parseFloat(q.borderRightWidth) < 1 || parseFloat(q.borderBottomWidth) < 1) say('the big board has no whole-pixel lines between its squares');
        else if (ratio < 1.45) say(`the lines between the squares are too faint to see (contrast ${ratio.toFixed(2)})`); } } }
  { const bd = $('board'); if (vis(bd)) {   // a square someone has taken must look taken: a mark in it, or a colour an empty square does not have
      const free = bd.querySelector('button:not(.own):not(.aim)'), fb = free ? getComputedStyle(free).backgroundColor + getComputedStyle(free).backgroundImage : '';
      for (const o of bd.querySelectorAll('button.own')) { if (o.querySelector('svg') || o.textContent.trim()) continue; const q = getComputedStyle(o); if (free && q.backgroundColor + q.backgroundImage === fb) { say('a taken square looks exactly like an empty one: the piece is invisible'); break; } } } }
  for (const e of document.querySelectorAll('#seats .who span')) if (/^\s*·|·\s*$/.test(e.textContent)) say(`a player card ends in a stray dot ("${e.textContent}")`);
  for (const e of [$('arena'), ...$('play').querySelectorAll('*'), ...$('seats').querySelectorAll('*')]) {
    if (!vis(e) || (pan && e.closest('#board'))) continue;
    const cs = getComputedStyle(e), sc = /(auto|scroll)/;
    if (e.id === 'arena' && e.classList.contains('pan')) {   // an open board frames the play by itself: nobody should have to scroll to see the game
      const A = e.getBoundingClientRect(), stones = [...document.querySelectorAll('#board button.own')].map(x => x.getBoundingClientRect());
      const out = stones.filter(q => q.left < A.left - 1 || q.top < A.top - 1 || q.right > A.right + 1 || q.bottom > A.bottom + 1).length;
      const span = (k, kk) => stones.length ? Math.max(...stones.map(q => q[kk])) - Math.min(...stones.map(q => q[k])) : 0;
      const own = typeof cam !== 'undefined' && cam && cam.own;   // the player moved the board: where it sits is their choice
      if (!own && out && span('left', 'right') <= e.clientWidth && span('top', 'bottom') <= e.clientHeight) say(`${out} pieces are off screen although all the play would fit: the board is not framing the game`);
      const last = document.querySelector('#board button.last');
      if (last && !own) { const q = last.getBoundingClientRect(); if (q.left < A.left - 1 || q.top < A.top - 1 || q.right > A.right + 1 || q.bottom > A.bottom + 1) say('the latest move is off screen'); }
      if (cs.scrollbarWidth !== 'none') say('the open board shows scroll bars');
      const cell = document.querySelector('#board button'); if (cell && cell.getBoundingClientRect().width < 33.5) say(`squares on the open board are ${Math.round(cell.getBoundingClientRect().width)}px: too small to hit`);
      continue; }
    if ((sc.test(cs.overflowY) || e.id === 'arena') && e.scrollHeight > e.clientHeight + 2) say(`${name(e)} has ${e.scrollHeight - e.clientHeight}px hidden below: needs scrolling`);
    if ((sc.test(cs.overflowX) || e.id === 'arena') && e.scrollWidth > e.clientWidth + 2) say(`${name(e)} has ${e.scrollWidth - e.clientWidth}px hidden to the side: needs scrolling`);
  }

  // 2. always clear what is being played, whose turn it is and what the score is
  // an action game on a touch screen puts the status line away while the race is on (it is drawn in the picture), and a phone held sideways shows nothing but the game
  const lp = document.body.classList.contains('liveplay'), lf = document.body.classList.contains('livefull');
  if (lp) {
    const cv = $('live'), c = cv.getBoundingClientRect(), bs = [...document.querySelectorAll('#livePanel button')].filter(vis);
    if (!vis(cv)) say('the game picture is not visible');
    else if (r.kind === 'trail' ? Math.min(c.width, c.height) < Math.min(innerWidth, innerHeight) * (lf ? 0.95 : 0.5) : c.width * c.height < innerWidth * innerHeight * (lf ? 0.8 : 0.3)) say(`the game picture is small: ${Math.round(c.width)}×${Math.round(c.height)}px of a ${innerWidth}×${innerHeight}px screen`);
    for (const b of bs) { const q = b.getBoundingClientRect(), small = b.id === 'liveExit' ? 44 : 54; if (q.width < small || q.height < small) say(`the ${b.textContent.trim() || b.getAttribute('aria-label')} control is small for a thumb: ${Math.round(q.width)}×${Math.round(q.height)}px`); if (!inView(b)) say(`the ${b.textContent.trim() || b.getAttribute('aria-label')} control is partly off the screen`); }
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const x = bs[i].getBoundingClientRect(), y = bs[j].getBoundingClientRect(); if (x.left < y.right - 1 && x.right > y.left + 1 && x.top < y.bottom - 1 && x.bottom > y.top + 1) say('two controls overlap'); }
    if (lf && !vis($('liveExit'))) say('there is no way back to the games');
  }
  for (const [id, e] of [['gameTitle', $('gameTitle')], ['status', $('status')], ['the players', strip]]) { if (lf || (lp && id === 'status')) continue; if (!e || !vis(e)) say(`${id} is not visible`); else if (!inView(e)) say(`${id} is partly off the screen`); }
  // nothing may be cut off by its own box, or sit on top of something else at a card table
  for (const e of $('play').querySelectorAll('.felt, .felt .mid, .pkActs, #dicePanel, #race')) {
    if (!vis(e)) continue;
    if (e.scrollHeight > e.clientHeight + 3) say(`${name(e)} is ${e.scrollHeight - e.clientHeight}px too short for what is in it: something is cut off or overlaps`);
    if (e.scrollWidth > e.clientWidth + 3) say(`${name(e)} is ${e.scrollWidth - e.clientWidth}px too narrow for what is in it`);
  }
  { const felt = [...document.querySelectorAll('#play .felt')].find(vis); if (felt) { const F = felt.getBoundingClientRect(), parts = [...felt.querySelectorAll('.pod, .pcard, .pkPot, .lrBid, .lrRow, .stLog li, .chip, .pkInfo')].filter(vis);
    for (const p of parts) { const q = p.getBoundingClientRect(); if (q.left < F.left - 1 || q.right > F.right + 1 || q.top < F.top - 1 || q.bottom > F.bottom + 1) say(`${name(p)} hangs off the card table`); }
    for (const pod of felt.querySelectorAll('.pod')) for (const k of pod.children) { if (!vis(k) || k.classList.contains('chip')) continue; const a = pod.getBoundingClientRect(), q = k.getBoundingClientRect(); if (q.bottom > a.bottom + 1 || q.right > a.right + 1 || q.top < a.top - 1) say(`${name(k)} does not fit inside its player's card`); }
    const solid = [...felt.querySelectorAll('.pod, .cards.board, .cards.hole, .pkPot, .lrBid, .lrShow, .stLog, .chip, .pkInfo, .cards.groups')].filter(vis);
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) { const a = solid[i], b = solid[j]; if (a.contains(b) || b.contains(a)) continue; const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); if (x.left < y.right - 2 && x.right > y.left + 2 && x.top < y.bottom - 2 && x.bottom > y.top + 2) say(`${name(a)} and ${name(b)} overlap on the card table`); }
    for (const c of felt.querySelectorAll('.pcard:not(.back):not(.slot)')) { if (!vis(c)) continue; const t = c.querySelector('b'); if (t) { const fg = getComputedStyle(t).color.match(/[\d.]+/g).map(Number); if (fg[0] > 200 && fg[1] > 200 && fg[2] > 200) say('a card face is printed white on white'); } }
  } }
  if (!$('gameTitle').textContent.trim()) say('no game name shown');
  // notices and the opening card may never sit on the players, the turn line or run off the screen
  const hit = (a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.width && y.width && x.left < y.right - 1 && x.right > y.left + 1 && x.top < y.bottom - 1 && x.bottom > y.top + 1; };
  const zone = id => (id === 'seats' ? strip : $(id));
  for (const t of document.querySelectorAll('#toasts p')) for (const id of ['seats', 'banner']) if (zone(id) && hit(t, zone(id))) say(`a notice ("${t.textContent.slice(0, 18)}") covers the ${id === 'seats' ? 'players' : 'turn line'}`);
  const intro = $('intro');
  if (intro && vis(intro)) {
    if (!inView(intro)) say('the opening card runs off the screen');
    for (const id of ['seats', 'banner']) if (zone(id) && hit(intro, zone(id))) say(`the opening card covers the ${id === 'seats' ? 'players' : 'turn line'}`);
    if (intro.querySelector('span').textContent.trim().length < 12) say('the opening card does not say what the game is');
    if (getComputedStyle(intro).pointerEvents !== 'none') say('the opening card blocks taps');
  }
  for (const e of document.querySelectorAll('#gameTitle span')) if (e.scrollWidth > e.clientWidth + 1) say(`the game name is cut off ("${e.textContent}")`);
  const bn = $('banner'); if (bn.scrollHeight > bn.clientHeight + 1 || [...bn.children].some(e => vis(e) && (e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().bottom > bn.getBoundingClientRect().bottom + 0.5))) say('the status text does not fit its strip: part of it is cut off');
  if (!$('status').textContent.trim()) say('no status line');
  if (document.body.classList.contains('in-room') && parseFloat(getComputedStyle(document.body).minHeight) > 0) say('the page may be taller than the visible screen: on a phone with its address bar showing, the bottom of the game is cut off');
  if (typeof seatScore !== 'function') say('seat cards have no live score for the game being played');
  for (const id of r.players) {
    if (lf) break;
    const s = seatOf(id), card = [...document.querySelectorAll(`.seat[data-seat="${id}"], .pod[data-seat="${id}"]`)].find(vis), pod = !!card && card.classList.contains('pod');
    if (!card || !vis(card)) { say(`no seat card for ${s.name}`); continue; }
    if (!inView(card)) say(`${s.name}'s seat card is partly off the screen`);
    const nm = card.querySelector('.who b, .nm > span'); if (nm && nm.scrollWidth > nm.clientWidth + 1 && nm.clientWidth < (pod ? 56 : 34)) say(`${s.name}'s name is cut down to nothing`);
    if (pod && id === me && !/^You/.test(nm.textContent)) say('my own place at the table is not marked as mine');
    if (typeof seatScore !== 'function') continue;
    const want = seatScore(r, s), e = card.querySelector('.score');
    if (!want) continue;
    if (!e || !vis(e)) { say(`${s.name}'s score is not shown`); continue; }
    if (e.textContent.trim() !== String(want.v)) say(`${s.name}'s score reads "${e.textContent.trim()}" but should be "${want.v}"`);
    if (parseFloat(getComputedStyle(e).fontSize) < 17) say('the score is printed too small to read at a glance');
    if (want.unit && !pod && !card.textContent.includes(want.unit)) say(`the score has no label saying it is "${want.unit}"`);
  }
  if (!r.over) {
    const act = r.players.filter(p => isActive(r, p) && seatOf(p).on).sort(), marked = [...document.querySelectorAll('.seat.active, .pod.active')].filter(vis).map(e => Number(e.dataset.seat)).sort();
    if (JSON.stringify(act) !== JSON.stringify(marked)) say(`the seat cards mark ${JSON.stringify(marked)} as to play, but it is ${JSON.stringify(act)}`);
  }

  // 3. readable and tappable
  const lum = c => { const m = c.match(/[\d.]+/g).map(Number), f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return { l: 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), a: m[3] === undefined ? 1 : m[3], rgb: m }; };
  const bgOf = e => { let rgb = null; const stack = []; for (let x = e; x; x = x.parentElement) { const c = lum(getComputedStyle(x).backgroundColor); if (c.a > 0.02) stack.push(c); if (c.a > 0.97) break; } let out = [255, 255, 255]; const body = lum(getComputedStyle(document.body).backgroundColor); if (!stack.length || stack[stack.length - 1].a <= 0.97) stack.push(body); for (let i = stack.length - 1; i >= 0; i--) { const c = stack[i]; out = out.map((v, k) => c.rgb[k] * c.a + v * (1 - c.a)); } return lum(`rgb(${out.join(',')})`).l; };
  for (const e of [$('status'), $('detail'), $('gameTitle'), ...document.querySelectorAll('.seat .who b, .seat .who span, .seat .score, .pod .nm > span, .pod .score, .pod .tag, .felt .pkInfo, .felt .lrBid, .felt .lrBy, .felt .stLog li, .pkLog')]) {
    if (!vis(e) || !e.textContent.trim()) continue;
    const cs = getComputedStyle(e), fg = lum(cs.color), bg = bgOf(e), ratio = (Math.max(fg.l, bg) + 0.05) / (Math.min(fg.l, bg) + 0.05), px = parseFloat(cs.fontSize), need = px >= 18 || (px >= 14 && Number(cs.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < need) say(`${name(e)} is hard to read: contrast ${ratio.toFixed(1)} (needs ${need})`);
  }
  for (const e of document.querySelectorAll('#play *, #seats *')) {
    if (!vis(e) || !inView(e)) continue;
    if ([...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1) && parseFloat(getComputedStyle(e).fontSize) < 11) say(`tiny text (${parseFloat(getComputedStyle(e).fontSize).toFixed(1)}px) in ${name(e)}`);
  }
  if (touch) for (const e of $('play').querySelectorAll('button')) {
    if (getComputedStyle(e).pointerEvents === 'none') continue;   // shown, not tappable
    if (!vis(e) || e.disabled) continue;
    const b = e.getBoundingClientRect(), cell = !!e.closest('#board, #nest, #tgrid, .sea, #keys, #seaTray'), min = e.closest('#board:not(.drop)') && !e.classList.contains('own') ? 34 : cell ? 24 : 38;   // a square you aim at needs more room than one in a column you drop into
    if (Math.min(b.width, b.height) < min - 0.5) say(`${name(e)} is too small to tap reliably: ${Math.round(b.width)}×${Math.round(b.height)}px (needs ${min})`);
  }
  // nothing a player reads or taps may sit on top of anything else they read or tap
  {
    const root = $('app'), skip = '[hidden], dialog, #toast, #confetti, #intro, #endCard, #notice, #panBar, svg, canvas, .sr, [aria-hidden="true"]';   // #panBar: the zoom buttons float over a big board on purpose
    const solid = cs => { const m = cs.backgroundColor.match(/[\d.]+/g) || []; return (m.length < 4 || Number(m[3]) > 0.05) && cs.backgroundColor !== 'transparent' || parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none' || cs.backgroundImage !== 'none'; };
    const items = [];
    for (const e of root.querySelectorAll('*')) {
      if (e.closest(skip) || !vis(e)) continue;
      const cs = getComputedStyle(e); if (cs.pointerEvents === 'none' && !e.textContent.trim()) continue;
      const own = [...e.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
      const tap = e.matches('button, input, select, a[href]');
      if (!tap && !own.length) continue;
      let q; const box = tap || solid(cs);
      if (box) q = e.getBoundingClientRect();
      else { const g = document.createRange(); g.setStart(own[0], 0); g.setEnd(own[own.length - 1], own[own.length - 1].textContent.length); q = g.getBoundingClientRect(); }
      if (q.width < 3 || q.height < 3 || q.bottom < 0 || q.top > vh || q.right < 0 || q.left > vw) continue;
      if (e.getAnimations && e.getAnimations().some(x => x.playState === 'running')) continue;   // mid-bounce is not where it rests
      // what is clipped away by a scrolling or hiding ancestor is not on screen
      let L = q.left, T = q.top, Rr = q.right, Bb = q.bottom;
      if (!box && cs.display !== 'inline') { const eb = e.getBoundingClientRect(); T = Math.max(T, eb.top); Bb = Math.min(Bb, eb.bottom); }   // a font's own headroom above and below a line is not ink
      for (let p = box ? e.parentElement : e; p && p !== document.body; p = p.parentElement) { const pc = getComputedStyle(p); if (pc.overflow !== 'visible' || pc.overflowX !== 'visible') { const b = p.getBoundingClientRect(); L = Math.max(L, b.left); T = Math.max(T, b.top); Rr = Math.min(Rr, b.right); Bb = Math.min(Bb, b.bottom); } }
      if (Rr - L < 3 || Bb - T < 3) continue;
      items.push({ e, L, T, R: Rr, B: Bb, box, bare: tap && !e.textContent.trim() });
    }
    let n = 0;
    for (let i = 0; i < items.length && n < 4; i++) for (let j = i + 1; j < items.length && n < 4; j++) {
      const a = items[i], b = items[j];
      if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
      const w = Math.min(a.R, b.R) - Math.max(a.L, b.L), h = Math.min(a.B, b.B) - Math.max(a.T, b.T);
      if (w < 4 || h < 4) continue;
      if (!a.box && !b.box && h < 0.45 * Math.min(a.B - a.T, b.B - b.T)) continue;                 // two lines of plain text whose line boxes touch: the ink does not
      if (a.bare && b.bare && a.e.parentElement === b.e.parentElement) continue;                   // cells and lines of one board: their touch areas meet on purpose
      if (a.e.parentElement === b.e.parentElement && a.e.className === b.e.className && a.e.matches('.pcard, .lc-card, .card, [class*="card"]')) continue;   // a hand of cards is fanned on purpose
      const badge = x => { const c = getComputedStyle(x.e); return c.position === 'absolute' && (x.R - x.L) * (x.B - x.T) < 1600; };                          // a small count or tick pinned to a corner
      if (badge(a) || badge(b)) continue;
      n++; say(`${name(a.e)} ("${a.e.textContent.trim().slice(0, 14)}") and ${name(b.e)} ("${b.e.textContent.trim().slice(0, 14)}") overlap by ${Math.round(w)}×${Math.round(h)}px`);
    }
  }
  return P;
}

// Runs in the page before a tap. Records what a hand would feel: how fast the screen answers, whether anything
// moves into place or just snaps, whether the layout jumps, and whether frames are dropped.
export function pageFeelArm() {
  const F = window.__F = { t0: 0, t1: 0, gaps: [], anim: 0, rects: [] };
  const key = () => ['seats', 'banner', 'arena'].map(id => document.getElementById(id)).concat((p => p ? [p, ...[...p.children].filter(e => e.className && !e.hidden && !/^(BUTTON|CANVAS)$/.test(e.tagName)).slice(0, 8)] : [])([...document.getElementById('arena').children].find(e => !e.hidden))).map(e => { if (!e || (e.getAnimations && e.getAnimations().some(x => x.playState === 'running'))) return null; const b = e.getBoundingClientRect();   /* a piece still dropping in is motion, not a layout jump */ return [e.id || e.className, Math.round(b.left * 2) / 2, Math.round(b.top * 2) / 2, Math.round(b.width * 2) / 2, Math.round(b.height * 2) / 2]; });
  F.rects.push(key());
  addEventListener('pointerdown', () => { F.t0 = performance.now(); setTimeout(() => F.rects.push(key()), 80); setTimeout(() => F.rects.push(key()), 600); setTimeout(() => F.rects.push(key()), 2400); }, { capture: true, once: true });
  const mo = new MutationObserver(() => { if (F.t0 && !F.t1) F.t1 = performance.now(); });
  mo.observe(document.getElementById('app'), { subtree: true, childList: true, attributes: true, characterData: true });
  let last = 0; const tick = t => { if (F.t0) { if (last) F.gaps.push(t - last); last = t; } if (F.gaps.length < 150) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const poll = setInterval(() => { if (!F.t0) return; const n = document.getAnimations().filter(a => a.playState === 'running' && a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#play, #seats') && !(a.effect.getComputedTiming().iterations === Infinity)).length; F.anim = Math.max(F.anim, n); if (performance.now() - F.t0 > 2600) { clearInterval(poll); mo.disconnect(); } }, 25);
}
export function pageFeelRead() {
  const F = window.__F, P = [], g = F.gaps.slice().sort((a, b) => a - b);
  if (!F.t0) return ['the tap never reached the page'];
  if (!F.t1) P.push('nothing on screen changed after the tap');
  else if (F.t1 - F.t0 > 50) P.push(`the screen took ${Math.round(F.t1 - F.t0)}ms to answer the tap (limit 50)`);
  if (F.t1 && !F.anim) P.push('the move just snaps in: nothing animates');
  const a = F.rects[0];
  const cam = document.getElementById('arena').classList.contains('pan');   // a board behind a moving window is moved by the camera on purpose; b3 in play.mjs checks that it only moves when it should
  F.rects.slice(1).forEach((b, i) => a.forEach(x => { const y = x && b.find(z => z && z[0] === x[0]); if (x && y && !(cam && x[0] === 'board') && a.filter(z => z && z[0] === x[0]).length === 1 && b.filter(z => z && z[0] === x[0]).length === 1 && (Math.abs(x[1] - y[1]) > 1 || Math.abs(x[2] - y[2]) > 1 || Math.abs(x[3] - y[3]) > 1 || Math.abs(x[4] - y[4]) > 1)) P.push(`the layout jumps: ${x[0]} moved or resized by ${[y[1] - x[1], y[2] - x[2], y[3] - x[3], y[4] - x[4]].map(v => Math.round(v)).join('/')}px ${['right after the tap', 'half a second later', 'when the reply came'][i]}`); }));
  if (g.length > 30) { const p95 = g[Math.floor(g.length * 0.95)], long = g.filter(v => v > 60).length; if (p95 > 34) P.push(`choppy: 1 frame in 20 takes over ${Math.round(p95)}ms`); if (long > 2) P.push(`${long} frames were dropped after the tap`); }
  return [...new Set(P)];
}

// Runs in the page. A dialog must be usable as it opens: wholly on screen, nothing to scroll, every button reachable.
export function pageDialogAudit(touch) {
  const d = document.querySelector('dialog[open]'), out = [];
  if (!d) return ['no dialog opened'];
  const vw = innerWidth, vh = innerHeight, r = d.getBoundingClientRect();
  if (r.top < 0 || r.left < 0 || r.bottom > vh + 0.5 || r.right > vw + 0.5) out.push('the dialog runs off the screen');
  if (d.scrollHeight > d.clientHeight + 1) out.push(`the dialog needs scrolling (${d.scrollHeight - d.clientHeight}px hidden)`);
  for (const e of d.querySelectorAll('*')) {
    const cs = getComputedStyle(e);
    if (cs.display === 'none' || e.closest('[hidden]')) continue;
    if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(cs.overflowY)) out.push(`a part inside the dialog scrolls (${e.id || e.className})`);
    if (e.matches('button, input')) {
      const b = e.getBoundingClientRect();
      if (!b.width) continue;
      if (b.bottom > r.bottom + 0.5 || b.top < r.top - 0.5 || b.bottom > vh || b.right > r.right + 0.5) out.push(`"${(e.textContent || e.id).trim().slice(0, 20)}" is cut off`);
      if (touch && e.matches('button') && Math.min(b.width, b.height) < 38) out.push(`"${(e.textContent || e.id).trim().slice(0, 20)}" is too small to tap (${Math.round(b.width)}×${Math.round(b.height)})`);
    }
    if (e.matches('b, small, h2, p, span') && e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && cs.overflow !== 'visible') out.push(`text is cut: "${e.textContent.trim().slice(0, 24)}"`);
  }
  return [...new Set(out)];
}
