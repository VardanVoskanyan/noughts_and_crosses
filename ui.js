'use strict';
/* Everything the player sees and taps. Anything that came over the network goes into the page as text, never as markup. */

/* ---------- helpers ---------- */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
const nameOf = id => (seatOf(id) ? seatOf(id).name : 'Player');
const who = id => (id === me ? 'You' : nameOf(id));
const cOf = id => (seatOf(id) ? 'c' + seatOf(id).c : '');
const own = id => (id === -1 || id === undefined ? '' : 'own ' + cOf(id));
const listNames = ids => { const n = ids.map(nameOf); return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0] || ''; };
// Rebuild a part of the page only when its look changes, so a tap is never lost mid-update.
function paint(box, sig, build) {
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  box.textContent = '';
  build(box);
}
// Marks are drawn, not typed: each one is a few strokes that ink themselves in when the piece lands.
const MARK_PATHS = ['<path pathLength="1" d="M27 27 73 73"/><path pathLength="1" d="M73 27 27 73"/>', '<circle pathLength="1" cx="50" cy="50" r="26" transform="rotate(-90 50 50)"/>',
  '<path pathLength="1" d="M50 24 78 72H22Z"/>', '<rect pathLength="1" x="26" y="26" width="48" height="48" rx="7"/>'];
function markSvg(k) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('class', 'mk'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = MARK_PATHS[k];
  return s;
}
function setMark(b, text) {
  const k = MARKS.indexOf(text), cur = b.dataset.m || '';
  if (k < 0) { if (cur) delete b.dataset.m; if (cur || b.textContent !== text) b.textContent = text; return; }
  if (cur !== String(k)) { b.dataset.m = k; b.replaceChildren(markSvg(k)); }
}
function btn(cls, i, label, text) {
  const b = el('button', cls);
  setMark(b, text || '');
  b.type = 'button'; b.dataset.i = i;
  if (label) b.setAttribute('aria-label', label);
  return b;
}

function toast(text) {
  const p = el('p', '', text), box = $('toasts');
  box.append(p);
  while (box.children.length > 1) box.firstChild.remove();   // one line at a time, so it never piles up over the game
  setTimeout(() => p.classList.add('out'), 2800);
  setTimeout(() => p.remove(), 3300);
}

/* sound and celebration */
let soundOn = true, actx = null;
function beep(freqs, dur = 0.1) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    freqs.forEach((f, k) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + k * dur;
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.07, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.6);
      o.connect(g); g.connect(actx.destination);
      o.start(t); o.stop(t + dur * 1.7);
    });
  } catch (e) {}
}
$('soundBtn').addEventListener('click', () => {
  soundOn = !soundOn;
  $('soundBtn').setAttribute('aria-pressed', String(soundOn));
  $('soundBtn').setAttribute('aria-label', soundOn ? 'Sound on' : 'Sound off');
  if (soundOn) beep([660, 880]);
});

let colourTheme = 'light', colourPalette = 'cobalt', typeStyle = 'sleek';
try { const k = JSON.parse(localStorage.getItem('nm-look') || 'null'); if (k && typeof k === 'object') { if (['light', 'dark'].includes(k.t)) colourTheme = k.t; if (/^[a-z]{2,12}$/.test(k.p) && document.querySelector(`#paletteChoices button[data-palette="${k.p}"]`)) colourPalette = k.p; if (/^[a-z]{2,12}$/.test(k.f) && document.querySelector(`#fontChoices button[data-font="${k.f}"]`)) typeStyle = k.f; } } catch (e) { /* no saved look: keep the defaults */ }
function applyAppearance() {
  try { localStorage.setItem('nm-look', JSON.stringify({ t: colourTheme, p: colourPalette, f: typeStyle })); } catch (e) { /* private window: the look simply is not remembered */ }
  document.documentElement.dataset.theme = colourTheme;
  document.documentElement.dataset.palette = colourPalette;
  document.documentElement.dataset.font = typeStyle;
  $('themeBtn').setAttribute('aria-label', 'Appearance');
  $('themeBtn').title = 'Appearance';
  if (typeof liveCols === 'function') { liveCols(); if (typeof TR !== 'undefined' && TR) TR.dirty = true; }
}
function renderAppearance() {
  for (const b of document.querySelectorAll('#paletteChoices button')) { const on = b.dataset.palette === colourPalette; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  for (const b of document.querySelectorAll('#modeChoices button')) { const on = b.dataset.mode === colourTheme; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
  for (const b of document.querySelectorAll('#fontChoices button')) { const on = b.dataset.font === typeStyle; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
}
applyAppearance();
$('themeBtn').addEventListener('click', () => { renderAppearance(); if (!$('themeDlg').open) $('themeDlg').showModal(); });
$('paletteChoices').addEventListener('click', e => { const b = e.target.closest('button[data-palette]'); if (!b) return; colourPalette = b.dataset.palette; applyAppearance(); renderAppearance(); });
$('modeChoices').addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (!b) return; colourTheme = b.dataset.mode; applyAppearance(); renderAppearance(); });
$('fontChoices').addEventListener('click', e => { const b = e.target.closest('button[data-font]'); if (!b) return; typeStyle = b.dataset.font; applyAppearance(); renderAppearance(); });

function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = $('confetti'), ctx = cv.getContext('2d'), W = cv.width = innerWidth, H = cv.height = innerHeight;
  const cols = ['#ed5c47', '#149b83', '#f6bc3f', '#356bd8', '#fff5dd'];
  const bits = Array.from({ length: 130 }, () => ({ x: W / 2 + (Math.random() - 0.5) * W * 0.3, y: H * 0.35, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 15 - 4,
    s: 5 + Math.random() * 6, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4, c: cols[Math.floor(Math.random() * cols.length)] }));
  const t0 = performance.now();
  (function frame(t) {
    const age = t - t0;
    ctx.clearRect(0, 0, W, H);
    if (age > 2600) return;
    ctx.globalAlpha = Math.max(0, 1 - age / 2600);
    for (const b of bits) {
      b.vy += 0.42; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.a += b.va;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * 0.66); ctx.restore();
    }
    requestAnimationFrame(frame);
  })(t0);
}

/* ---------- what is expected of whom ---------- */
function isActive(r, p) {
  if (r && r.kind === 'lab') return labActive(r, p);
  if (r && r.kind === 'quiz') return !r.over && !!r.q && r.players.includes(p);
  if (!r || r.over || !r.players.includes(p) || isLive(r)) return false;
  if (r.kind === 'guess') return r.phase === 'setting' ? !r.ready[p] : r.phase === 'guessing' && !r.boards[p].done && (r.game !== 'duel' || r.turn === p);
  if (r.kind === 'sea' && r.phase === 'placing') return !r.ready[p];
  if (r.kind === 'holdem') return r.phase === 'bet' && r.turn === p;
  if (r.kind === 'liars') return r.phase === 'bid' && r.turn === p;
  return r.turn === p;
}
const canPlay = r => !!r && !r.over && inRound(me) && !awayIn(r).length;

function roundInProgress() {
  const r = S && S.r;
  if (!r || r.over) return false;
  switch (r.kind) {
    case 'board': return r.cells.some(c => c !== -1);
    case 'rev': case 'nest': return r.last >= 0;
    case 'dots': return !!r.last;
    case 'pairs': return r.open.length > 0 || r.owner.some(o => o !== -1);
    case 'dice': return r.rolls > 0;
    case 'quiz': return r.n > 1 || r.players.some(p => r.pts[p] > 0);
    case 'lab': return LAB[r.game].started ? !!LAB[r.game].started(r) : !!r.moved;
    case 'gridlock': return r.last >= 0;
    case 'liars': return r.handNo > 1 || r.log.length > 0 || r.phase !== 'bid';
    case 'sets': return r.log.some(e => e.q !== 'draw' && e.q !== 'set');
    case 'holdem': return r.handNo > 1 || r.log.length > 2 || r.phase !== 'bet';
    case 'trail': return r.phase !== 'count' || r.heat > 1;
    case 'race': case 'circuit': case 'obby': return r.phase !== 'count';
    case 'guess': return r.phase === 'countdown' || r.phase === 'guessing';
    default: return r.phase === 'firing';
  }
}

/* ---------- actions ---------- */
const openDlg = d => { if (!d.open) d.showModal(); };
const closeDlg = d => { if (d.open) d.close(); };
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });   // backdrop or a close button
}
function openInvite() { closeDlg($('setup')); openDlg($('share')); }
$('inviteBtn').addEventListener('click', openInvite);
$('seats').addEventListener('click', e => { if (e.target.closest('.empty')) openInvite(); else if (e.target.closest('.seat.me .av')) openChars(); });
/* ---------- characters ---------- */
const USES_CHAR = ['race', 'obby'];
let charTold = false;
function paintMyChar() { const u = `url("${chPic(myChar)}")`; $('charBtn').style.backgroundImage = u; $('charSet').querySelector('i').style.backgroundImage = u; $('charSet').querySelector('b').textContent = charBy(myChar).name; }
function openChars() {
  let d = $('charDlg');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'charDlg';
    const grid = el('div', 'chars');
    d.append(el('h2', '', 'Pick your character'), el('p', '', 'This is you on your card, in the Obstacle race and in Skyway.'), grid);
    for (const c of CHARS) { const b = el('button', ''), i = new Image(); b.type = 'button'; b.dataset.ch = c.id; i.src = chPic(c.id); i.alt = ''; b.append(i, el('span', '', c.name)); grid.append(b); }
    grid.addEventListener('click', e => {
      const b = e.target.closest('button[data-ch]'); if (!b) return;
      setMyChar(b.dataset.ch); paintMyChar(); d.close();
      if (S && me !== null && seatOf(me) && seatOf(me).ch !== myChar) act({ t: 'char', ch: myChar });
    });
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    document.body.append(d);
  }
  for (const b of d.querySelectorAll('button[data-ch]')) b.classList.toggle('on', b.dataset.ch === myChar);
  d.showModal();
}
paintMyChar();
$('charBtn').addEventListener('click', openChars);
$('charSet').addEventListener('click', openChars);

/* while a game is on, the room's buttons live in the game's own bar and the site header steps aside: one bar, then the players, then the board */
function dock(playing) {
  const tools = $('tools'), want = playing ? document.querySelector('#play .stagehead') : document.querySelector('header');
  if (tools.parentNode !== want) want.append(tools);
  const seats = $('seats');
  if (playing) { if (seats.parentNode !== $('play')) want.after(seats); } else if (seats.parentNode !== $('app')) $('app').prepend(seats);
  document.body.classList.toggle('playing', playing);
  if (!playing) delete document.body.dataset.kind;
}

/* choosing a game and its mode */
let setupGame = null;
const lastMode = {}, lastGoal = {};
const goalFor = (g, m) => { const G = (modeOf(g, m) || {}).goal; return G ? (goalOk(G, lastGoal[g + m]) ? lastGoal[g + m] : G.def) : undefined; };
let backOff = false;      // take-backs are allowed unless switched off before the game starts
const canBack = (g, mode) => UNDO_KINDS.includes((modeOf(g, mode) || {}).kind || GAMES[g].kind) || !!(LAB[g] && LAB[g].back);
function renderSetup() {
  const g = setupGame, G = GAMES[g];
  if (!g || !S) return;
  const on = S.seats.filter(s => s.on), modes = G.modes || [], cur = (modeOf(g, lastMode[g]) || {}).id || null;
  $('setupTitle').textContent = G.label;
  $('setupIcon').style.setProperty('--tc', G.hue);
  paint($('setupIcon'), g, box => box.append(iconOf(g)));
  $('setupWho').textContent = on.length < 2 ? 'Needs at least two players. Invite a friend to start.'
    : on.length > G.max ? `${G.max} play at a time, ${on.length - G.max} ${on.length - G.max === 1 ? 'watches' : 'watch'}. Seats rotate every round.`
    : `${listNames(on.map(x => x.id))} play.`;
  const meta = GAME_META[g], facts = $('setupFacts');
  facts.textContent = '';
  facts.append(el('span', '', G.max === 2 ? '2 players' : '2–4 players'), el('span', '', meta.time), el('span', '', meta.vibe));
  $('modes').hidden = !modes.length;
  paint($('modes'), g + ':' + cur, box => {
    for (const m of modes) {
      const b = el('button', 'mode' + (m.id === cur ? ' on' : ''));
      b.type = 'button'; b.dataset.mode = m.id;
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(m.id === cur));
      b.append(el('b', '', m.label), el('small', '', m.blurb));
      box.append(b);
    }
  });
  const GL = (modeOf(g, cur) || {}).goal, goal = goalFor(g, cur);
  $('backPick').hidden = !canBack(g, cur);
  $('charPick').hidden = !USES_CHAR.includes(G.kind); paintMyChar();
  for (const b of $('backBtns').children) { const on = (b.dataset.back === 'off') === backOff; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
  $('goalPick').hidden = !GL;
  if (GL) {
    $('goalLabel').textContent = `${GL.label} (${GL.unit})`;
    const gi = $('goalInput'), own = !GL.values.includes(goal);
    gi.min = GL.min; gi.max = GL.max; gi.placeholder = `${GL.min}–${GL.max}`;
    gi.classList.toggle('on', own);
    if (document.activeElement !== gi) gi.value = own ? goal : '';
    paint($('goalBtns'), g + cur + goal, box => { for (const v of GL.values) { const b = el('button', v === goal ? 'on' : '', String(v)); b.type = 'button'; b.dataset.goal = v; b.setAttribute('aria-pressed', String(v === goal)); box.append(b); } });
  }
  $('startBtn').textContent = on.length < 2 ? 'Invite a friend' : 'Start';
}
function chooseGame(g) {
  if (!g || !GAMES[g] || !S) return;
  if (soloMode && !SOLO_GAMES.includes(g)) return toast(`${GAMES[g].label} needs another person: Milo cannot play it. Open a room and invite a friend.`);
  setupGame = g; renderSetup(); openDlg($('setup'));
}
$('gallery').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) chooseGame(b.dataset.game);
});
$('surpriseBtn').addEventListener('click', () => {
  if (!S) return;
  const pool = Object.keys(GAMES).filter(g => !GAMES[g].hidden && (!soloMode || SOLO_GAMES.includes(g)) && (homeFilter === 'all' || GAME_META[g].groups.includes(homeFilter)));
  chooseGame(pool[rnd(pool.length)]);
});
$('modes').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !setupGame) return;
  lastMode[setupGame] = b.dataset.mode;
  renderSetup();
});
$('backBtns').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  backOff = b.dataset.back === 'off'; renderSetup();
});
$('goalBtns').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !setupGame) return;
  lastGoal[setupGame + (modeOf(setupGame, lastMode[setupGame]) || {}).id] = Number(b.dataset.goal);
  renderSetup();
});
$('goalInput').addEventListener('input', e => {
  const m = setupGame && (modeOf(setupGame, lastMode[setupGame]) || {});
  let v = Number(e.target.value);
  if (!m || !m.goal || !Number.isInteger(v) || v < m.goal.min) return;   // not a usable number yet: keep the last choice
  if (v > m.goal.max) e.target.value = v = m.goal.max;
  lastGoal[setupGame + m.id] = v;
  renderSetup();
});
$('goalInput').addEventListener('blur', renderSetup);
$('startBtn').addEventListener('click', () => {
  if (!S || !setupGame) return;
  if (S.seats.filter(s => s.on).length < 2) return openInvite();
  closeDlg($('setup'));
  const mid = (modeOf(setupGame, lastMode[setupGame]) || {}).id;
  act({ t: 'pick', game: setupGame, mode: mid, goal: goalFor(setupGame, mid), noBack: canBack(setupGame, mid) && backOff });
});
$('setup').querySelector('[data-help]').addEventListener('click', e => {
  e.stopPropagation();
  if (!setupGame) return;
  const m = modeOf(setupGame, lastMode[setupGame]);
  $('helpTitle').textContent = GAMES[setupGame].label + (m && m.id !== 'classic' ? ' · ' + m.label : '');
  $('helpText').textContent = helpOf(setupGame, m && m.id);
  openDlg($('helpDlg'));
});
$('helpBtn').addEventListener('click', () => {
  const r = S && S.r;
  if (!r) return;
  const m = modeOf(r.game, r.mode);
  $('helpTitle').textContent = GAMES[r.game].label + (m && m.id !== 'classic' ? ' · ' + m.label : '');
  $('helpText').textContent = helpOf(r.game, r.mode);
  openDlg($('helpDlg'));
});

/* chat and scores slide up from the bottom on small screens */
let unread = 0;
function setSide(tab) {
  document.body.classList.toggle('side-open', !!tab);
  $('scrim').hidden = !tab;
  if (tab) { $('side').dataset.tab = tab; for (const b of document.querySelectorAll('#sideHead [data-tab]')) b.classList.toggle('on', b.dataset.tab === tab); }
  if (tab === 'chat') { unread = 0; $('chatBadge').hidden = true; $('chatLog').scrollTop = $('chatLog').scrollHeight; }
}
const sideIsDrawer = () => getComputedStyle($('sideHead')).display !== 'none';
$('chatBtn').addEventListener('click', () => setSide('chat'));
$('scoresBtn').addEventListener('click', () => setSide('scores'));
$('sideClose').addEventListener('click', () => setSide(null));
$('scrim').addEventListener('click', () => setSide(null));
$('sideHead').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) setSide(b.dataset.tab); });
$('homeBtn').addEventListener('click', () => {
  if (!S || (roundInProgress() && !confirm('Leave this game? The current round will be dropped. Scores are kept.'))) return;
  act({ t: 'home' });
});
$('nextBtn').addEventListener('click', () => act({ t: 'next' }));
$('undoBtn').addEventListener('click', () => act({ t: 'undo' }));
let backSeen = '', ptsSeen = '';
$('restartBtn').addEventListener('click', () => {
  if (!S || (roundInProgress() && !confirm('Start over? The current round will be dropped. Scores are kept.'))) return;
  act({ t: 'restart' });
});

$('board').addEventListener('click', e => {
  const b = e.target.closest('button'), r = S && S.r;
  if (!b || !canPlay(r) || r.kind !== 'board' || r.turn !== me) return;
  const i = Number(b.dataset.i);
  if (r.cells[r.gravity ? i % r.cols : i] !== -1) return;   // column full, or cell taken
  act({ t: 'play', i });
});

$('nest').addEventListener('click', e => {
  const b = e.target.closest('button'), r = S && S.r;
  if (!b || !canPlay(r) || r.kind !== 'nest' || r.turn !== me) return;
  const i = Number(b.dataset.i), z = Math.floor(i / 9);
  if (r.cells[i] !== -1 || r.won[z] !== -1 || (r.zone !== -1 && r.zone !== z)) return;
  act({ t: 'play', i });
});

$('tgrid').addEventListener('click', e => {
  const b = e.target.closest('button'), r = S && S.r;
  if (!b || !canPlay(r) || r.turn !== me) return;
  const i = Number(b.dataset.i), k = b.dataset.k;
  if (r.kind === 'rev' ? !revFlips(r.cells, i, me).length
    : r.kind === 'dots' ? !(k === 'h' || k === 'v') || r[k][i] !== -1
    : r.kind === 'gridlock' ? !b.classList.contains('hint')
    : r.hold || r.faces[i] !== -1) return;
  act({ t: 'play', i, k });
});

$('rollBtn').addEventListener('click', () => act({ t: 'play', a: 'roll' }));
$('bankBtn').addEventListener('click', () => act({ t: 'play', a: 'bank' }));

/* hold'em: fold, check, call, or choose a size and raise */
let pkAmt = { k: '', n: 0 };
const pkLimits = r => { const max = r.bet[me] + r.stack[me]; return { max, min: Math.min(max, r.cur + r.minRaise), toCall: Math.min(r.cur - r.bet[me], r.stack[me]) }; };
function pkSet(r, n) {
  const L = pkLimits(r);
  n = Math.max(L.min, Math.min(L.max, Math.round(n)));
  if (L.max - n < 5) n = L.max;
  pkAmt.n = n;
  const sl = $('pkSlide'), go = $('pkGo');
  if (sl) sl.value = n;
  if (go) go.textContent = n === L.max ? `All in ${n}` : r.cur ? `Raise to ${n}` : `Bet ${n}`;
}
$('pokerPanel').addEventListener('click', e => {
  const b = e.target.closest('button'), r = S && S.r;
  if (!b || !r || r.kind !== 'holdem' || !canPlay(r)) return;
  const a = b.dataset.a;
  if (a === 'deal') { if (r.phase === 'show') act({ t: 'play', a }); return; }
  if (r.phase !== 'bet' || r.turn !== me) return;
  if (b.dataset.pre) { const L = pkLimits(r), f = b.dataset.pre; pkSet(r, f === 'min' ? L.min : f === 'max' ? L.max : r.cur + Math.round((r.pot + L.toCall) * Number(f) / 5) * 5); }
  else if (a === 'raise') act({ t: 'play', a, n: pkAmt.n });
  else if (a) act({ t: 'play', a });
});
$('pokerPanel').addEventListener('input', e => { const r = S && S.r; if (e.target.id === 'pkSlide' && r && r.kind === 'holdem' && r.turn === me) pkSet(r, Number(e.target.value)); });

/* Liar's Count: choose a count and a rank, then bid; or call, or pass */
let lrPick = { key: '', n: 1, k: 0 };
$('liarsPanel').addEventListener('click', e => {
  const b = e.target.closest('button'), r = S && S.r;
  if (!b || !r || r.kind !== 'liars' || !canPlay(r)) return;
  const a = b.dataset.a;
  if (a === 'deal') { if (r.phase === 'show') act({ t: 'play', a }); return; }
  if (r.phase !== 'bid' || r.turn !== me) return;
  if (b.dataset.step) { lrPick.n = Math.max(1, Math.min(r.cards, lrPick.n + Number(b.dataset.step))); return renderLiars(r, true); }
  if (b.dataset.k) { lrPick.k = Number(b.dataset.k); return renderLiars(r, true); }
  if (a === 'bid') act({ t: 'play', a, n: lrPick.n, k: lrPick.k });
  else if (a === 'call' || a === 'pass') act({ t: 'play', a });
});

/* Four of a Kind: pick who and which rank, then how many, then which suits */
let stPick = { key: '', to: null, k: null, s: [] };
$('setsPanel').addEventListener('click', e => {
  const b = e.target.closest('button'), r = S && S.r;
  if (!b || !r || r.kind !== 'sets' || !canPlay(r) || r.turn !== me) return;
  const d = b.dataset;
  if (d.to) stPick.to = Number(d.to);
  else if (d.k) stPick.k = Number(d.k);
  else if (d.suit) { const x = Number(d.suit), at = stPick.s.indexOf(x); if (at >= 0) stPick.s.splice(at, 1); else if (r.ask && stPick.s.length < r.ask.n) stPick.s.push(x); }
  else if (d.a === 'ask') { if (stPick.to !== null && stPick.k !== null) act({ t: 'play', a: 'ask', to: stPick.to, k: stPick.k }); return; }
  else if (d.n) { act({ t: 'play', a: 'num', n: Number(d.n) }); return; }
  else if (d.a === 'suits') { act({ t: 'play', a: 'suits', s: stPick.s.slice() }); return; }
  else return;
  renderSets(r, true);
});

/* typing a secret or a guess */
function formMode() {
  const r = S && S.r;
  if (!r || r.kind !== 'guess' || !canPlay(r)) return null;
  if (r.phase === 'setting' && !r.ready[me]) return 'secret';
  if (r.phase === 'guessing' && !r.boards[me].done && (r.game !== 'duel' || r.turn === me)) return 'guess';
  return null;
}
// a digit duel only asks for the places not yet uncovered
const entryMax = r => (r.game === 'duel' && r.phase === 'guessing' && r.boards[me] ? r.boards[me].found.filter(c => !c).length : r.len);
function showErr(text) {
  $('gErr').textContent = text;
  if (text) {
    const row = document.querySelector('#rows .grow.entry');
    if (row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }
  }
}
function typeChar(ch) {
  const r = S && S.r;
  if (!formMode() || entry.length >= entryMax(r)) return;
  if (!(r.game === 'word' ? /^[A-Z]$/ : r.game === 'code' || r.game === 'duel' ? /^[0-9]$/ : /^[0-9+\-*\/=]$/).test(ch)) return;
  entry.push(ch);
  $('gErr').textContent = '';
  renderGuess(r);
}
function backspace() {
  if (!formMode() || !entry.length) return;
  entry.pop();
  $('gErr').textContent = '';
  renderGuess(S.r);
}
function submitEntry() {
  const mode = formMode();
  if (!mode) return;
  const r = S.r, max = entryMax(r);
  if (entry.length !== max) return showErr(max === r.len ? `Fill all ${r.len} boxes first.` : 'Fill the empty boxes first.');
  let k = 0; const typed = r.game === 'duel' && mode === 'guess' ? r.boards[me].found.map(c => c || entry[k++]).join('') : entry.join('');
  const res = checkEntry(r.game, typed);
  if (res.error) return showErr(res.error);
  if (mode === 'secret') {
    mySecret = { turnId: r.turnId, text: res.text };
    entry = [];
    act({ t: 'secretReady', len: chars(res.text).length });
  } else {
    if (isHost ? pending[me] : waiting) return;
    entry = [];
    act({ t: 'guess', text: res.text });
  }
  if (S.r === r) renderGuess(r);
}
$('lenBtns').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b && S && S.r && S.r.kind === 'guess') act({ t: 'setLen', len: Number(b.dataset.len) });
});
$('keys').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const k = b.dataset.k;
  if (k === 'enter') submitEntry(); else if (k === 'back') backspace(); else typeChar(k);
});
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !formMode()) return;
  if (e.target.closest && e.target.closest('input, textarea, summary, header, #banner, dialog, #seats, .stagehead')) return;
  let k = e.key;
  if (k === 'Enter') { e.preventDefault(); return submitEntry(); }
  if (k === 'Backspace') { e.preventDefault(); return backspace(); }
  if (k.length !== 1) return;
  if (S.r.game === 'eq') k = { x: '*', X: '*', '×': '*', '÷': '/', '−': '-' }[k] || k;
  else k = k.toUpperCase();
  e.preventDefault();
  typeChar(k);
});

$('chatForm').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text || !S) return;
  $('chatInput').value = '';
  if (isHost) hostChat(me, text); else send({ t: 'chat', text });
});

/* sea battle: placing and firing */
const seaEditing = () => { const r = S && S.r; return !!(r && r.kind === 'sea' && r.phase === 'placing' && canPlay(r) && !r.ready[me] && myFleet()); };
const fleetPlaced = () => fleet.ships.every(s => s.on !== false);
const clampShip = s => { if (s.h) s.c = Math.min(s.c, SEA_N - s.len); else s.r = Math.min(s.r, SEA_N - s.len); return s; };
// Where the selected ship would go if dropped on square i.
const shipAt = (s, i) => clampShip({ ...s, r: Math.floor(i / SEA_N), c: i % SEA_N, on: true });
function turnShip(k) {
  const ships = fleet.ships, s = ships[k];
  if (s.on === false) { s.h = !s.h; return ''; }
  const turned = clampShip({ ...s, h: !s.h });
  if (!shipFits(ships, k, turned)) return 'No room to turn it there. Move it first.';
  ships[k] = turned;
  return '';
}
const redrawSea = () => { render(); };

$('seaOwn').addEventListener('click', e => {
  const cell = e.target.closest('button');
  if (!cell || !seaEditing()) return;
  const i = Number(cell.dataset.i), ships = fleet.ships, at = ships.findIndex(s => shipCells(s).includes(i));
  let err = '';
  if (at >= 0 && at !== fleet.sel) fleet.sel = at;                 // pick up another ship
  else if (at >= 0) err = turnShip(at);                            // tap the selected ship again: turn it
  else if (fleet.sel !== null) {                                   // drop the selected ship here
    const moved = shipAt(ships[fleet.sel], i);
    if (shipFits(ships, fleet.sel, moved)) {
      const fresh = ships[fleet.sel].on === false;
      ships[fleet.sel] = moved;
      const next = ships.findIndex(s => s.on === false);
      if (fresh && next >= 0) fleet.sel = next;                    // carry on with the next ship in the tray
    } else err = 'It would overlap another ship there.';
  } else err = 'Pick a ship first.';
  $('seaErr').textContent = err;
  redrawSea();
});
// On a desktop, show where the selected ship would land.
const clearPreview = () => { for (const b of document.querySelectorAll('#seaOwn .pre')) b.classList.remove('pre', 'bad'); };
$('seaOwn').addEventListener('pointermove', e => {
  const cell = e.target.closest('button');
  clearPreview();
  if (!cell || e.pointerType !== 'mouse' || !seaEditing() || fleet.sel === null) return;
  const i = Number(cell.dataset.i), ships = fleet.ships;
  if (ships.some(s => shipCells(s).includes(i))) return;
  const moved = shipAt(ships[fleet.sel], i), ok = shipFits(ships, fleet.sel, moved);
  for (const c of shipCells(moved)) $('seaOwn').children[c].classList.add('pre', ...(ok ? [] : ['bad']));
});
$('seaOwn').addEventListener('pointerleave', clearPreview);
$('seaTray').addEventListener('click', e => {
  const chip = e.target.closest('button');
  if (!chip || !seaEditing()) return;
  fleet.sel = Number(chip.dataset.k);
  $('seaErr').textContent = '';
  redrawSea();
});
$('turnBtn').addEventListener('click', () => {
  if (!seaEditing()) return;
  $('seaErr').textContent = fleet.sel === null ? 'Pick a ship first.' : turnShip(fleet.sel);
  redrawSea();
});
$('clearBtn').addEventListener('click', () => {
  if (!seaEditing()) return;
  fleet.ships = SHIPS.map(len => ({ len, r: 0, c: 0, h: true, on: false })); fleet.sel = 0; $('seaErr').textContent = '';
  redrawSea();
});
$('shuffleBtn').addEventListener('click', () => {
  if (!seaEditing()) return;
  fleet.ships = randomFleet(); fleet.sel = null; $('seaErr').textContent = '';
  redrawSea();
});
$('readyBtn').addEventListener('click', () => {
  if (!seaEditing()) return;
  if (!fleetPlaced()) { $('seaErr').textContent = 'Place all 5 ships first.'; return; }
  act({ t: 'seaReady' });
});
$('seaTarget').addEventListener('click', e => {
  const cell = e.target.closest('button'), r = S && S.r;
  if (!cell || !canPlay(r) || r.kind !== 'sea' || r.phase !== 'firing' || r.turn !== me) return;
  const i = Number(cell.dataset.i);
  if (r.shots[me].some(x => x.i === i) || (isHost && pendingShot)) return;
  act({ t: 'shot', i });
});

/* ---------- the room ---------- */
const ICONS = {
  ttt: '<path class="i-sg" d="M18 6v36M30 6v36M6 18h36M6 30h36"/><path class="i-sa" d="M8 8l6 6m0-6-6 6M34 34l6 6m0-6-6 6"/><circle class="i-sb" cx="24" cy="24" r="3.6"/>',
  five: '<path class="i-sg" d="M6 16h36M6 32h36M16 6v36M32 6v36"/><circle class="i-fa" cx="8" cy="40" r="3.8"/><circle class="i-fa" cx="16" cy="32" r="3.8"/><circle class="i-fa" cx="24" cy="24" r="3.8"/><circle class="i-fa" cx="32" cy="16" r="3.8"/><circle class="i-fa" cx="40" cy="8" r="3.8"/><circle class="i-fb" cx="24" cy="8" r="3.8"/><circle class="i-fb" cx="40" cy="24" r="3.8"/>',
  four: '<rect class="i-fg" x="4" y="8" width="40" height="32" rx="8"/><circle class="i-fa" cx="13" cy="31" r="4.6"/><circle class="i-fb" cx="24" cy="31" r="4.6"/><circle class="i-fa" cx="35" cy="31" r="4.6"/><circle class="i-fa" cx="24" cy="18" r="4.6"/><circle class="i-fb" cx="35" cy="18" r="4.6"/>',
  rev: '<circle class="i-fb" cx="17" cy="24" r="12"/><circle class="i-fa" cx="31" cy="24" r="12"/>',
  dots: '<rect class="i-fc" x="10" y="10" width="12" height="12" rx="2" opacity=".55"/><path class="i-sa" d="M8 8h16M8 8v16"/><path class="i-sb" d="M8 24h16M24 8v16M24 24h16"/><g class="i-fi"><circle cx="8" cy="8" r="2.8"/><circle cx="24" cy="8" r="2.8"/><circle cx="40" cy="8" r="2.8"/><circle cx="8" cy="24" r="2.8"/><circle cx="24" cy="24" r="2.8"/><circle cx="40" cy="24" r="2.8"/><circle cx="8" cy="40" r="2.8"/><circle cx="24" cy="40" r="2.8"/><circle cx="40" cy="40" r="2.8"/></g>',
  pairs: '<rect class="i-fd" x="5" y="10" width="20" height="28" rx="5" transform="rotate(-9 15 24)"/><rect class="i-fg" x="23" y="10" width="20" height="28" rx="5" transform="rotate(9 33 24)"/><circle class="i-fc" cx="33" cy="24" r="5"/>',
  dice: '<rect class="i-fi" x="8" y="8" width="32" height="32" rx="9"/><g class="i-fx"><circle cx="16" cy="16" r="3"/><circle cx="32" cy="16" r="3"/><circle cx="24" cy="24" r="3"/><circle cx="16" cy="32" r="3"/><circle cx="32" cy="32" r="3"/></g>',
  gridlock: '<path class="i-sg" d="M8 8h32v32H8zM8 19h32M8 30h32M19 8v32M30 8v32"/><circle class="i-fd" cx="13.5" cy="13.5" r="4"/><circle class="i-fb" cx="35.5" cy="35.5" r="4"/><path class="i-sa" d="M21 25l4-4m-4 0 4 4M28 36l4-4m-4 0 4 4"/>',
  holdem: '<rect class="i-fg" x="6" y="11" width="19" height="27" rx="4" transform="rotate(-12 15 24)"/><rect class="i-fi" x="22" y="10" width="19" height="27" rx="4" transform="rotate(10 32 24)"/><path class="i-fa" d="M31.500 17.500c-2.400-3-7 .200-4.300 3.900l4.300 4.800 4.300-4.800c2.700-3.700-1.900-6.900-4.300-3.900z" transform="rotate(10 32 24)"/><circle class="i-fc" cx="13" cy="37" r="5"/><circle class="i-fd" cx="13" cy="37" r="2"/>',
  liars: '<rect class="i-fg" x="5" y="13" width="17" height="24" rx="4" transform="rotate(-10 13 25)"/><rect class="i-fi" x="16" y="11" width="17" height="24" rx="4"/><rect class="i-fd" x="27" y="13" width="17" height="24" rx="4" transform="rotate(10 35 25)"/><text class="i-ft" x="24.500" y="28" text-anchor="middle">?</text>',
  sets: '<rect class="i-fa" x="4" y="14" width="13" height="20" rx="3"/><rect class="i-fb" x="13" y="14" width="13" height="20" rx="3"/><rect class="i-fc" x="22" y="14" width="13" height="20" rx="3"/><rect class="i-fd" x="31" y="14" width="13" height="20" rx="3"/>',
  word: '<rect class="i-fh" x="3" y="16" width="13" height="16" rx="4"/><rect class="i-fc" x="17.5" y="16" width="13" height="16" rx="4"/><rect class="i-fg" x="32" y="16" width="13" height="16" rx="4"/>',
  maths: '<path class="i-sa" d="M9 17l10 10M19 17 9 27"/><path class="i-sb" d="M28 20h13M28 28h13"/>',
  eq: '<path class="i-sa" d="M7 24h13M13.500 17.500v13"/><path class="i-sb" d="M28 20h13M28 28h13"/>',
  duel: '<rect class="i-fh" x="4" y="13" width="12" height="22" rx="3"/><rect class="i-fc" x="18" y="13" width="12" height="22" rx="3"/><rect class="i-fh" x="32" y="13" width="12" height="22" rx="3"/><text class="i-ft" x="10" y="29" text-anchor="middle">4</text><text class="i-ft" x="24" y="29" text-anchor="middle">?</text><text class="i-ft" x="38" y="29" text-anchor="middle">4</text>',
  code: '<circle class="i-fh" cx="15" cy="24" r="10"/><circle class="i-fc" cx="33" cy="24" r="10"/><text class="i-ft" x="15" y="29" text-anchor="middle">2</text><text class="i-ft" x="33" y="29" text-anchor="middle">1</text>',
  trail: '<path class="i-sa" d="M6 38h14V22h10"/><circle class="i-fa" cx="30" cy="22" r="4.2"/><path class="i-sb" d="M30 10h12v22h-8"/><circle class="i-fb" cx="34" cy="32" r="4.2"/>',
  skyway: '<path class="i-fb" d="M4 34l10-5 10 5-10 5z"/><path class="i-fc" d="M22 24l9-4.500 9 4.500-9 4.500z"/><path class="i-fd" d="M30 13l7-3.500 7 3.500-7 3.500z"/><rect class="i-fa" x="10" y="17" width="8" height="11" rx="2"/><rect class="i-fi" x="11" y="10" width="6" height="6" rx="1.500"/>',
  circuit: '<path class="i-sg" d="M10 14h22a8 8 0 0 1 0 16h-6a4 4 0 0 0 0 8h12" fill="none"/><rect class="i-fa" x="6" y="9" width="14" height="9" rx="3"/><rect class="i-fc" x="26" y="33" width="14" height="9" rx="3"/>',
  race: '<path class="i-sg" d="M4 40h40"/><rect class="i-fa" x="8" y="20" width="12" height="15" rx="5"/><path class="i-sa" d="M11 35v4M17 35v4"/><path class="i-sb" d="M32 40V27M41 40V27M30 29h13"/><path class="i-fc" d="M30 5l-6 9h4l-2 8 8-10h-4z"/>',
  sea: '<path class="i-fa" d="M9 26h30l-5 9H14z"/><path class="i-si" d="M24 10v16"/><path class="i-fc" d="M26 11l9 11h-9z"/><path class="i-sb" d="M4 40c3-3 6-3 9 0s6 3 9 0 6-3 9 0 6 3 9 0"/>',
};

const GAME_META = {
  holdem: { groups: ['cards'], time: '15–40 min', vibe: 'Deep' },
  liars: { groups: ['cards'], time: '10–20 min', vibe: 'New' },
  sets: { groups: ['cards'], time: '10–25 min', vibe: 'New' },
  ttt: { groups: ['board'], time: '2–8 min', vibe: 'Classic' },
  five: { groups: ['board'], time: '10–25 min', vibe: 'Deep' },
  four: { groups: ['board'], time: '5–12 min', vibe: 'Tactical' },
  rev: { groups: ['board'], time: '10–20 min', vibe: 'Tactical' },
  dots: { groups: ['board'], time: '8–20 min', vibe: 'Sneaky' },
  pairs: { groups: ['board'], time: '5–10 min', vibe: 'Memory' },
  dice: { groups: ['cards'], time: '3–10 min', vibe: 'Lucky' },
  gridlock: { groups: ['board'], time: '4–12 min', vibe: 'Tactical' },
  word: { groups: ['guess'], time: '5–12 min', vibe: 'Words' },
  eq: { groups: ['guess'], time: '5–12 min', vibe: 'Numbers' },
  maths: { groups: ['guess'], time: '2–6 min', vibe: 'Quick' },
  code: { groups: ['guess'], time: '4–10 min', vibe: 'Logic' },
  duel: { groups: ['guess'], time: '3–8 min', vibe: 'Deduction' },
  sea: { groups: ['board'], time: '15–30 min', vibe: 'Hidden' },
  trail: { groups: ['action'], time: '3–8 min', vibe: 'Live' },
  circuit: { groups: ['action'], time: '3–8 min', vibe: 'New' },
  skyway: { groups: ['action'], time: '3–10 min', vibe: '3D' },
  race: { groups: ['action'], time: '2–5 min', vibe: 'Live' },
};
const FILTERS = [['all', 'All'], ['board', 'Board'], ['cards', 'Cards'], ['guess', 'Guessing'], ['action', 'Action']];
const inFilter = (g, id) => !GAMES[g].hidden && (id === 'all' || GAME_META[g].groups.includes(id));
const FEATURED = 'holdem';
let homeFilter = 'all', homeQuery = '';

function iconOf(g) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[g];                      // fixed drawings from this file
  return svg;
}
function renderHome(on) {
  $('homeNote').textContent = soloMode ? 'Practice against Milo' : on < 2 ? 'Invite a friend to start' : `${on} players here`;
  paint($('gameFilters'), homeFilter + soloMode, box => {
    for (const [id, label] of FILTERS) {
      const b = el('button', id === homeFilter ? 'on' : '');
      b.type = 'button'; b.dataset.filter = id; b.setAttribute('aria-pressed', String(id === homeFilter));
      b.append(el('span', '', label), el('i', '', String(Object.keys(GAMES).filter(g => inFilter(g, id)).length))); box.append(b);
    }
  });
  const q = homeQuery.trim().toLowerCase();
  const needsFriend = g => soloMode && !SOLO_GAMES.includes(g);        // Milo cannot play these: shown, but marked
  const shown = Object.keys(GAMES).filter(g => (q ? !GAMES[g].hidden : inFilter(g, homeFilter))
    && (!q || `${GAMES[g].label} ${GAMES[g].blurb} ${GAME_META[g].vibe} ${GAME_META[g].groups.join(' ')}`.toLowerCase().includes(q)));
  if (homeFilter === 'all' && !q) shown.sort((a, b) => (a === FEATURED ? -1 : b === FEATURED ? 1 : 0));
  shown.sort((a, b) => needsFriend(a) - needsFriend(b));
  $('gallery').style.setProperty('--n', shown.length);
  $('gallery').classList.toggle('many', shown.length > 15);
  $('gameCount').textContent = `${shown.length} ${shown.length === 1 ? 'game' : 'games'}`;
  $('galleryEmpty').hidden = shown.length > 0;
  $('galleryEmpty').textContent = q ? `No games match “${homeQuery.trim()}”.` : 'No games in this group yet.';
  paint($('gallery'), `${on}:${homeFilter}:${q}:${soloMode}`, box => {
    shown.forEach((g, k) => {
      const G = GAMES[g], b = el('button', 'tile-g'), n = (G.modes || []).length;
      b.type = 'button'; b.dataset.game = g;
      b.style.setProperty('--tc', G.hue);
      b.style.animationDelay = Math.min(k, 8) * 14 + 'ms';
      b.title = needsFriend(g) ? `${G.blurb} Needs a friend: Milo cannot play it.` : G.blurb;
      if (needsFriend(g)) b.classList.add('friend'); else if (G.test) b.classList.add('test'); else if (GAME_META[g].vibe === 'New') b.classList.add('new');
      if (g === FEATURED && homeFilter === 'all' && !q) b.classList.add('featured');
      const note = on > G.max ? `${G.max} play, ${on - G.max} watch` : G.max === 2 ? '2 players' : '2–4 players';
      const foot = el('span', 'tags');
      foot.append(el('em', '', note));
      foot.append(el('em', 'm', GAME_META[g].time));
      if (n > 1) foot.append(el('em', 'm', `${n} modes`));
      b.append(labScene(g) || (typeof PV === 'function' && PV(g)) || iconOf(g), el('b', '', G.label), el('small', '', needsFriend(g) ? 'Needs a friend: Milo cannot play it.' : G.blurb), foot);
      box.append(b);
    });
  });
  if ($('setup').open) renderSetup();
}

$('gameFilters').addEventListener('click', e => {
  const b = e.target.closest('button[data-filter]');
  if (!b || b.dataset.filter === homeFilter || !S) return;
  homeFilter = b.dataset.filter; renderHome(S.seats.filter(s => s.on).length);
});
$('gameSearch').addEventListener('input', e => {
  homeQuery = e.target.value; if (S) renderHome(S.seats.filter(s => s.on).length);
});

function seatSub(r, s) {
  if (!s.on) return 'away';
  if (!r) return s.id === me ? 'you' : 'here';
  if (!r.players.includes(s.id)) return 'watching';
  const turn = isActive(r, s.id) ? (s.id === me ? 'your turn' : 'their turn') : '';
  const join = (a, b) => [a, b].filter(Boolean).join(' · ');
  switch (r.kind) {
    case 'trail': case 'race': case 'circuit': case 'obby': return liveSub(r, s);
    case 'board': return join(r.gravity ? '' : MARKS[r.players.indexOf(s.id)], turn);
    case 'rev': case 'dots': case 'pairs': return turn || 'waiting';
    case 'dice': return turn || 'waiting';
    case 'lab': return LAB[r.game].sub ? LAB[r.game].sub(r, s.id, labUi(r)) : turn || (r.over ? '' : 'waiting');
    case 'quiz': return r.over ? '' : r.last && !r.q && r.last.by === s.id ? 'got it!' : r.q && r.miss && r.miss.by === s.id ? 'wrong answer' : s.id === me ? 'you' : 'thinking';
    case 'gridlock': return join(r.out[s.id] ? 'trapped' : 'still moving', turn);
    case 'liars': return r.chips[s.id] > 0 || r.in.includes(s.id) ? (turn || 'in the round') : 'out of chips';
    case 'sets': return join(`${r.count[s.id]} ${r.count[s.id] === 1 ? 'card' : 'cards'}`, turn);
    case 'holdem': return r.stack[s.id] > 0 || r.in.includes(s.id) ? (turn || (r.folded[s.id] ? 'folded' : 'in the hand')) : 'out of chips';
    case 'nest': return join(MARKS[r.players.indexOf(s.id)], turn);
    case 'guess': {
      const b = r.boards[s.id];
      if (r.phase === 'setting') return r.ready[s.id] ? 'ready' : 'picking…';
      if (r.phase === 'countdown') return 'ready';
      if (r.game === 'duel') return `${b.found.filter(c => c).length} of ${r.len} found`;
      return b.done ? (b.solved ? `solved in ${b.guesses.length}` : 'out of tries') : `try ${b.guesses.length + 1} of ${tries(r.game)}`;
    }
    default: return r.phase === 'placing' ? (r.ready[s.id] ? 'ready' : 'placing…') : `sunk ${r.sunk[s.id].length} of ${SHIPS.length}`;
  }
}
const winsOf = id => Object.keys(GAMES).reduce((n, g) => n + (S.scores[g].w[id] || 0), 0);

// The number that matters right now for one player, and what it counts. In games with no running score inside a round
// it is the rounds of this game they have won so far.
function seatScore(r, s) {
  if (!r) return { v: winsOf(s.id), unit: 'wins' };
  if (!r.players.includes(s.id)) return null;
  const id = s.id, won = { v: (S.scores[r.game].w[id] || 0), unit: 'rounds won', short: 'won' };
  switch (r.kind) {
    case 'board': return r.pts ? { v: r.pts[id], unit: `of ${r.goal} lines`, short: `of ${r.goal}` } : won;
    case 'rev': case 'dots': case 'pairs': return { v: tally(r, id), unit: GAMES[r.game].unit };
    case 'dice': return { v: r.score[id], unit: `of ${r.target}` };
    case 'quiz': return { v: r.pts[id], unit: `of ${r.goal} points`, short: `of ${r.goal}` };
    case 'lab': return (LAB[r.game].score && LAB[r.game].score(r, id)) || won;
    case 'liars': return { v: r.chips[id], unit: 'chips' };
    case 'holdem': return { v: r.stack[id], unit: 'chips' };
    case 'sets': return { v: r.pts[id], unit: `of ${r.goal} sets`, short: `of ${r.goal}` };
    case 'nest': return { v: countOf(r.won, id), unit: 'boards' };
    case 'trail': return { v: r.pts[id], unit: `of ${r.goal} heats`, short: `of ${r.goal}` };
    case 'sea': return r.phase === 'placing' ? won : { v: r.sunk[id].length, unit: `of ${SHIPS.length} sunk`, short: 'sunk' };
    default: return won;
  }
}

// Seat cards are updated in place, never rebuilt: a change of turn glides, and a score that changes gives a little kick.
function renderSeats() {
  const r = S.r, box = $('seats'), have = new Map([...box.querySelectorAll('.seat[data-seat]')].map(e => [Number(e.dataset.seat), e]));
  for (const [id, e] of have) if (!S.seats.some(s => s.id === id)) e.remove();
  let prev = null;
  for (const s of S.seats) {
    let d = have.get(s.id);
    const fresh = !d;
    if (fresh) {
      d = el('div', 'seat'); d.dataset.seat = s.id;
      const w = el('div', 'who'), t = el('div', 'tally');
      w.append(el('b'), el('span'));
      { const sm = el('small'); sm.append(el('span', 'long'), el('span', 'short')); t.append(el('b', 'score'), sm); }
      d.append(el('span', 'av'), w, t);
    }
    const active = isActive(r, s.id) && s.on, won = !!r && r.over && r.winners.includes(s.id), sc = seatScore(r, s);
    d.className = `seat c${s.c}${active ? ' active' : ''}${s.on ? '' : ' off'}${won ? ' won' : ''}${s.id === me ? ' me' : ''}${fresh ? ' fresh' : ''}`;
    const set = (e, text) => { if (e.textContent !== text) e.textContent = text; };
    { const av = d.querySelector('.av'), id = cleanChar(s.ch); if (av.dataset.ch !== id) { av.dataset.ch = id; av.textContent = ''; av.style.backgroundImage = `url("${chPic(id)}")`; } av.title = s.id === me ? 'Change your character' : ''; }
    set(d.querySelector('.who b'), s.name);
    d.querySelector('.who').dataset.mark = r && r.players.includes(s.id) && (r.kind === 'nest' || (r.kind === 'board' && !r.gravity)) ? MARKS[r.players.indexOf(s.id)] : '';
    const sub = seatSub(r, s);
    set(d.querySelector('.who span'), (s.id === me && sub !== 'you' ? `you · ${sub}` : sub).replace(/(\s*·\s*)+$/, '').replace(/^(\s*·\s*)+/, ''));
    const num = d.querySelector('.score'), text = sc ? String(sc.v) : '';
    if (num.textContent !== text) { const had = num.textContent !== ''; num.textContent = text; if (had && !fresh) { num.classList.remove('bump'); void num.offsetWidth; num.classList.add('bump'); } }
    set(d.querySelector('.tally .long'), sc ? sc.unit : ''); set(d.querySelector('.tally .short'), sc ? sc.short || sc.unit : '');
    d.querySelector('.tally').hidden = !sc;
    if (d.previousElementSibling !== prev || d.parentNode !== box) { if (prev) prev.after(d); else box.prepend(d); }
    prev = d;
  }
  let inv = box.querySelector('button.seat.empty');
  const wantInv = !soloMode && S.seats.length < MAX_SEATS;
  if (wantInv && !inv) { inv = el('button', 'seat empty', '+ Invite'); inv.type = 'button'; }
  if (inv) { if (wantInv) box.append(inv); else inv.remove(); }
}

// Tell the room when someone arrives or leaves.
let seenSeats = null;
function notifySeats() {
  const now = new Map(S.seats.map(s => [s.id, s]));
  if (seenSeats) {
    for (const [id, s] of now) { const old = seenSeats.get(id); if (id !== me && s.on && (!old || !old.on)) { closeDlg($('share')); toast(`${s.name} ${old ? 'is back' : 'joined'}`); beep([523, 784]); } }
    for (const [id, old] of seenSeats) { const s = now.get(id); if (id !== me && old.on && (!s || !s.on)) toast(`${old.name} left`); }
  }
  seenSeats = new Map(S.seats.map(s => [s.id, { on: s.on, name: s.name }]));
}

function renderSheet() {
  const head = $('sheetHead'), body = $('sheetBody'), foot = $('sheetFoot');
  const played = Object.keys(GAMES).filter(g => S.scores[g].d > 0 || Object.values(S.scores[g].w).some(n => n > 0));
  $('sheetEmpty').hidden = played.length > 0;
  { const key = S.r ? S.r.turnId : 'home';      // nothing to show yet: the space goes to the games. The panel comes back between rounds, never under a board in play
    if (!played.length) { document.body.classList.add('noscore'); renderSheet.key = key; }
    else if (key !== renderSheet.key) { document.body.classList.remove('noscore'); renderSheet.key = key; } }
  $('sheetWrap').hidden = !played.length;
  head.textContent = ''; body.textContent = ''; foot.textContent = '';
  head.append(el('th', '', 'Game'));
  for (const s of S.seats) head.append(el('th', 'own c' + s.c, s.name));
  head.append(el('th', '', 'Draws'));
  let draws = 0;
  for (const g of played) {
    const sc = S.scores[g], tr = el('tr', g === S.game ? 'now' : '');
    tr.append(el('td', '', GAMES[g].label));
    for (const s of S.seats) tr.append(el('td', '', String(sc.w[s.id] || 0)));
    tr.append(el('td', '', String(sc.d)));
    draws += sc.d;
    body.append(tr);
  }
  foot.append(el('td', '', 'Total'));
  for (const s of S.seats) foot.append(el('td', '', String(winsOf(s.id))));
  foot.append(el('td', '', String(draws)));

  const list = $('history');
  list.textContent = '';
  S.history.forEach((h, i) => {
    if (!h || !Object.hasOwn(GAMES, h.game) || !Array.isArray(h.w)) return;
    const li = el('li'), w = h.w.filter(x => x && typeof x.name === 'string');
    const res = !w.length ? el('span', '', 'draw') : el('b', w.length === 1 ? cOf(w[0].id) : '', w.map(x => cleanName(x.name, 'Player')).join(' & ') + ' won');
    li.append(el('span', '', `${i + 1}. ${GAMES[h.game].label}`), res);
    list.prepend(li);
  });
  while (list.children.length > 6) list.lastChild.remove();
}

function setConn(text, cls) { $('conn').textContent = text; $('conn').className = 'pill ' + (cls || ''); }
function showApp() { $('lobby').hidden = true; $('app').hidden = false; document.body.classList.add('in-room'); document.body.classList.toggle('solo', soloMode); renderChat(); loadWords(); if (isHost && !soloMode) openInvite(); }

function render() {
  if (!S) return;
  const r = S.r, on = S.seats.filter(s => s.on).length;
  const online = isHost ? on > 1 : !!link;
  setConn(soloMode ? 'Solo · Milo' : isHost && on < 2 ? 'Waiting for friends' : online ? `${on} players` : 'Reconnecting…', soloMode || online ? 'ok' : 'warn');
  $('inviteBtn').hidden = soloMode;
  $('chatBtn').hidden = soloMode;
  $('soundBtn').hidden = $('scoresBtn').hidden = false;
  notifySeats();
  if (S.game === 'word') loadWords();
  renderSeats();
  renderSheet();
  $('home').hidden = !!r;
  $('play').hidden = !r;
  if (!r) $('intro').hidden = true;
  dock(!!r);
  if (r) renderRound(r); else { liveStop(); document.body.classList.remove('quizon', 'labon'); renderHome(on); }
  effects(r);
}

let fxKey = '';
function effects(r) {
  const mine = !!r && isActive(r, me) && !awayIn(r).length;
  document.title = (mine ? '● Your turn · ' : '') + 'Noughts & more';
  const key = r ? `${r.turnId}:${r.over}:${mine}` : '';
  if (key === fxKey) return;
  const prev = fxKey;
  fxKey = key;
  if (!r) return;
  if (r.over) {
    if (prev.startsWith(`${r.turnId}:true`) || !prev) return;
    if (r.winners.includes(me)) { confetti(); beep([523, 659, 784, 1047]); }
    else if (inRound(me)) beep(r.winners.length ? [392, 330] : [440, 440]);
  } else if (mine) beep([660, 880]);
}

/* ---------- the end of a round: the result, and what next ---------- */
let endSeen = '', endTimer = 0;
function endCard(r, st) {
  let card = $('endCard');
  if (!card) {
    card = el('div', ''); card.id = 'endCard'; card.hidden = true;
    const again = el('button', 'go'), other = el('button', 'ghost', 'Other games'), look = el('button', 'look', 'See the table');
    again.type = other.type = look.type = 'button'; again.dataset.k = 'again';
    const back = el('button', 'look', '↶ Take that move back'); back.type = 'button'; back.dataset.k = 'back'; back.addEventListener('click', () => act({ t: 'undo' }));
    card.append(el('b', ''), el('span', ''), el('div', 'row'), back, look); card.querySelector('.row').append(again, other);
    again.addEventListener('click', () => act({ t: 'next' }));
    other.addEventListener('click', () => $('homeBtn').click());
    look.addEventListener('click', () => { card.hidden = true; });
    $('arena').append(card);
  }
  const key = r && r.over ? `${r.game}:${r.turnId}` : '';
  if (!key) { endSeen = ''; clearTimeout(endTimer); card.hidden = true; return; }
  card.className = st.tone || '';
  card.querySelector('b').textContent = st.status; card.querySelector('span').textContent = st.detail || '';
  const again = card.querySelector('[data-k=again]'); again.hidden = !st.next; again.textContent = st.next || '';
  card.querySelector('[data-k=back]').hidden = r.noBack || !(Array.isArray(r.undo) && r.undo.includes(me)) || !inRound(me);
  if (key === endSeen) return;
  endSeen = key; clearTimeout(endTimer);
  endTimer = setTimeout(() => { if (S && S.r === r && r.over) card.hidden = false; }, 900);      // the last move gets its moment first
}

/* ---------- one round ---------- */
const overSt = (r, detail, noun, next) => {
  const w = r.winners;
  return { status: !w.length ? `The ${noun} is a draw` : w.includes(me) ? `You won the ${noun}!` : `${listNames(w)} won the ${noun}`,
           tone: !w.length ? 'draw' : w.includes(me) ? 'good' : inRound(me) ? 'bad' : 'draw', detail, next };
};
const turnSt = (r, mine, mineDetail, theirDetail) => (r.turn === me
  ? { status: mine, detail: mineDetail, tone: 'mine' }
  : { status: `${nameOf(r.turn)}'s turn`, detail: inRound(me) ? theirDetail || 'Waiting for their move…' : theirDetail || '', tone: '' });
const tallyLine = r => r.players.map(p => `${who(p)} ${tally(r, p)}`).join(' · ') + ' ' + GAMES[r.game].unit;

function statusOf(r) {
  switch (r.kind) {
    case 'board':
      if (r.over) return overSt(r, r.pts ? r.players.map(p => `${who(p)} ${r.pts[p]}`).join(' · ') + ' lines' : '', 'round', 'Play again');
      if (r.pts) return turnSt(r, `Your turn: place your ${MARKS[r.players.indexOf(me)]}`, `Every five scores a point. First to ${r.goal} lines wins.`, `First to ${r.goal} lines wins.`);
      return turnSt(r, r.gravity ? 'Your turn: drop a disc into a column' : `Your turn: place your ${MARKS[r.players.indexOf(me)]}`, r.queue && r.queue[me].length === 3 ? 'Your faded mark disappears when you play.' : '');
    case 'nest': {
      if (r.over) return overSt(r, r.players.map(p => `${who(p)} ${countOf(r.won, p)}`).join(' · ') + ' boards', 'round', 'Play again');
      return turnSt(r, r.zone === -1 ? 'Your turn: play in any open board' : 'Your turn: play in the lit board', 'Where you play inside it decides the board they get next.');
    }
    case 'rev': {
      if (r.over) return overSt(r, tallyLine(r), 'round', 'Play again');
      const st = turnSt(r, 'Your turn: place a disc', 'Tap a marked square to trap their discs between yours.');
      if (r.passed) { const o = nextP(r, r.turn); st.detail = `${o === me ? 'You have' : nameOf(o) + ' has'} no legal move, so ${r.turn === me ? 'you go' : nameOf(r.turn) + ' goes'} again.`; }
      return st;
    }
    case 'dots':
      if (r.over) return overSt(r, tallyLine(r), 'round', 'Play again');
      return turnSt(r, 'Your turn: draw a line', 'Close a box to claim it and draw again.');
    case 'pairs': {
      if (r.over) return overSt(r, tallyLine(r), 'round', 'Play again');
      if (r.hold) { const n = nextP(r, r.turn); return { status: 'No match', detail: `Remember them. ${n === me ? 'You go' : nameOf(n) + ' goes'} next.`, tone: '' }; }
      return turnSt(r, r.open.length ? 'Your turn: turn over a second card' : 'Your turn: turn over a card', 'Find a pair to keep it and go again.',
        r.open.length ? 'They turned over one card…' : 'Watch which cards they turn over.');
    }
    case 'lab': return LAB[r.game].status(r, labUi(r));
    case 'quiz': {
      const score = r.players.map(p => `${who(p)} ${r.pts[p]}`).join(' · '), playing = inRound(me);
      if (r.over) return overSt(r, score + ' points', 'match', 'Play again');
      if (!r.q) return r.last ? { status: r.last.by === null ? `Time is up: the answer was ${mathsNum(r.last.a)}` : `${who(r.last.by)} got it: ${mathsNum(r.last.a)}`, detail: `${score} · first to ${r.goal}`, tone: r.last.by === me ? 'good' : '' } : { status: 'Get ready…', detail: '', tone: '' };
      const locked = playing && !!r.q && quizLock > Date.now();
      return { status: locked ? 'Not that. Try again in a moment' : playing ? `Question ${r.n}: what is the answer?` : `Question ${r.n}`, detail: `The first right answer scores · ${score} · first to ${r.goal}`, tone: locked ? '' : playing ? 'mine' : '' };
    }
    case 'dice': {
      if (r.over) return overSt(r, r.players.map(p => `${who(p)} ${r.score[p]}`).join(' · ') + ' points', 'race', 'Play again');
      const n = r.note, said = !n ? '' : n.lost !== undefined ? (n.lost ? `${who(n.by)} rolled a 1 and lost ${n.lost} points.` : `${who(n.by)} rolled a 1: turn over.`) : `${who(n.by)} banked ${n.banked} points.`;
      return turnSt(r, 'Your turn: roll or bank', r.pot ? `${r.pot} points at risk. Roll again, or bank them.` : said || 'Roll the die to start your turn.',
        r.pot ? `${nameOf(r.turn)} has ${r.pot} points at risk.` : said || `${nameOf(r.turn)} is about to roll.`);
    }
    case 'gridlock': {
      const trapped = r.players.filter(p => r.out[p]).map(who);
      if (r.over) return overSt(r, 'The board closed in until only one player had an escape.', 'round', 'Play again');
      return turnSt(r, 'Your turn: move to a glowing square', 'Your old tile burns out. Keep a way out.',
        (trapped.length ? `${trapped.join(', ')} ${trapped.length === 1 ? 'is' : 'are'} trapped. ` : '') + 'Watch the exits around you.');
    }
    case 'holdem': return pokerStatus(r);
    case 'liars': return liarsStatus(r);
    case 'sets': return setsStatus(r);
    case 'guess': return guessStatus(r);
    case 'trail': case 'race': case 'circuit': case 'obby': return liveStatus(r);
    default: return seaStatus(r);
  }
}

const signed = n => (n > 0 ? '+' + n : n < 0 ? '−' + -n : '0');
const listWho = ids => { const n = ids.map(who); return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0] || ''; };
const pkSay = e => (e.a === 'sb' ? `posts the small blind, ${e.n}` : e.a === 'bb' ? `posts the big blind, ${e.n}` : e.a === 'fold' ? 'folds' : e.a === 'check' ? 'checks'
  : e.a === 'call' ? `calls ${e.n}` : e.a === 'bet' ? `bets ${e.n}` : `raises to ${e.n}`) + (e.all ? ' and is all in' : '');
function pokerStatus(r) {
  const playing = inRound(me);
  if (r.phase === 'show') {
    const res = r.res, w = r.players.filter(p => res.net[p] > 0);
    const line = !res.shown ? `${w[0] === me ? 'You take' : nameOf(w[0]) + ' takes'} the pot: everyone else folded`
      : w.map(p => `${p === me ? 'You win' : nameOf(p) + ' wins'} ${res.net[p]} with ${res.names[p]}`).join(' · ') || 'The pot is split';
    if (r.over) return overSt(r, `${line}. Final chips: ${r.players.map(p => `${who(p)} ${r.stack[p]}`).join(' · ')}.`, 'game', 'Play again');
    const d = playing ? res.net[me] : 0, bust = r.in.filter(p => r.stack[p] === 0), up = r.every && r.handNo % r.every === 0 && r.lvl < BLINDS.length - 1 ? BLINDS[r.lvl + 1] : null;
    return { status: line, tone: d > 0 ? 'good' : d < 0 ? 'bad' : '',
      detail: [bust.length ? `${listWho(bust)} ${bust.length === 1 && bust[0] !== me ? 'is' : 'are'} out of chips.` : '', up ? `Blinds go up to ${up[0]} and ${up[1]} next hand.` : ''].filter(Boolean).join(' ') };
  }
  const p = r.turn, toCall = Math.min(r.cur - r.bet[p], r.stack[p]), last = r.log[r.log.length - 1], said = last && last.p !== me ? `${nameOf(last.p)} ${pkSay(last)}. ` : '';
  if (p === me) return { status: toCall > 0 ? `Your turn: ${toCall} to call` : 'Your turn: check or bet', tone: 'mine',
    detail: toCall > 0 ? `Pot ${r.pot}: a call pays off if you win more than ${Math.round(toCall / (r.pot + toCall) * 100)}% of the time.` : said + `The pot is ${r.pot}.` };
  return { status: `${nameOf(p)} is thinking…`, detail: said + `The pot is ${r.pot}.`, tone: '' };
}

const rankWord = (k, n) => (n === 1 ? RANK_NAMES[k] : plural(k));
const bidText = b => `${b.n} ${rankWord(b.k, b.n)}`;
function liarsStatus(r) {
  if (r.phase === 'show') {
    const res = r.res, b = r.bid, W = res.winner === me ? 'You take' : `${nameOf(res.winner)} takes`;
    const line = !res.shown ? `Everyone passed. ${W} the pot of ${res.pot}`
      : `${res.caller === me ? 'You' : nameOf(res.caller)} called: there ${res.count === 1 ? 'is' : 'are'} ${res.count} ${rankWord(b.k, res.count)}, so the bid of ${b.n} ${res.ok ? 'was true' : 'was a bluff'}`;
    const pay = res.shown ? `${res.loser === me ? 'You pay' : nameOf(res.loser) + ' pays'} ${res.pay}${res.pot ? ` and ${W.toLowerCase()} the pot of ${res.pot}` : ''}.` : '';
    if (r.over) return overSt(r, `${line}. ${pay} Final chips: ${r.players.map(p => `${who(p)} ${r.chips[p]}`).join(' · ')}.`, 'game', 'Play again');
    const out = r.in.filter(p => r.chips[p] === 0);
    return { status: line, detail: [pay, out.length ? `${listWho(out)} ${out.length === 1 && out[0] !== me ? 'is' : 'are'} out of chips.` : ''].filter(Boolean).join(' '), tone: res.winner === me ? 'good' : res.loser === me ? 'bad' : '' };
  }
  const b = r.bid, p = r.turn;
  if (p === me) return b ? { status: 'Your turn: raise, call or pass', tone: 'mine', detail: `${nameOf(b.p)} says there are at least ${bidText(b)} among the ${r.cards} cards. A wrong call costs you ${b.n}; passing costs 1.` }
    : { status: 'Your turn: open the bidding', tone: 'mine', detail: `Say how many cards of one rank the ${r.cards} cards in play hold together.${r.wild ? ' Twos count as any rank.' : ''}` };
  return { status: `${nameOf(p)} is thinking…`, detail: b ? `${b.p === me ? 'You say' : nameOf(b.p) + ' says'} at least ${bidText(b)}.` : 'No bid yet.', tone: '' };
}
const suitList = sv => sv.map(x => SUITS[x]).join(' ');
function setsLine(e) {
  const A = nameOf(e.p), B = e.to === undefined ? '' : nameOf(e.to);
  return e.q === 'any' ? `${A} asks ${B} for ${plural(e.k)}: ${e.yes ? 'yes' : 'none'}`
    : e.q === 'num' ? `${A} says ${B} has ${e.n}: ${e.yes ? 'right' : 'wrong'}`
    : e.q === 'suits' ? `${A} names ${suitList(e.s)}: ${e.yes ? `right, and takes ${e.s.length === 1 ? 'the card' : `${e.s.length} cards`}` : 'wrong'}`
    : e.q === 'set' ? `${A} completes four ${plural(e.k)}` : `${A} draws a card`;
}
function setsStatus(r) {
  const score = r.players.map(p => `${who(p)} ${r.pts[p]}`).join(' · ') + ` · first to ${r.goal} sets`;
  if (r.over) return overSt(r, score, 'game', 'Play again');
  const a = r.ask, p = r.turn;
  if (p !== me) return { status: a ? `${nameOf(p)} is questioning ${a.to === me ? 'you' : nameOf(a.to)} about ${plural(a.k)}` : `${nameOf(p)} is choosing who to ask`, detail: `First to ${r.goal} sets.`, tone: '' };
  if (!a) return { status: 'Your turn: ask for a rank you hold', tone: 'mine', detail: 'Three right answers in a row win the cards.' };
  if (a.stage === 2) return { status: `${nameOf(a.to)} has ${plural(a.k)}. How many?`, tone: 'mine', detail: 'A wrong number ends your turn.' };
  return { status: `Right, ${a.n}. Which ${a.n === 1 ? 'suit' : 'suits'}?`, tone: 'mine', detail: `Name the ${a.n === 1 ? 'suit' : `${a.n} suits`} of ${nameOf(a.to)}'s ${rankWord(a.k, a.n)} to take ${a.n === 1 ? 'it' : 'them'}.` };
}

function guessStatus(r) {
  const thing = { word: 'word', eq: 'equation', code: 'code', duel: 'number' }[r.game], T = tries(r.game), playing = inRound(me);
  const tgt = playing ? nextP(r, me) : null, from = playing ? prevP(r, me) : null;
  if (r.phase === 'setting') {
    const left = r.players.filter(p => !r.ready[p]), done = r.players.filter(p => r.ready[p] && p !== me);
    if (playing && !r.ready[me]) return { status: `Pick a secret ${thing} for ${nameOf(from)}`, tone: 'mine',
      detail: (r.game === 'word' ? `A real English word of ${r.len} letters.` : r.game === 'duel' ? `Any ${r.len} digits. They may repeat, like ${'4414414'.slice(0, r.len)}.` : r.game === 'code' ? 'Four different digits, like 4071.' : 'A true equation of exactly 8 characters, like 12+35=47.')
        + (done.length ? ` ${listNames(done)} ${done.length > 1 ? 'are' : 'is'} ready.` : ' Everyone picks at the same time.') };
    return { status: `Waiting for ${listNames(left)} to pick`, detail: playing ? `Your secret is ${dispText(mySecretFor(r))}.` : '', tone: '' };
  }
  if (r.phase === 'countdown') return { status: 'Get ready…', tone: '', detail: playing ? `Guess ${nameOf(tgt)}'s ${thing} before ${r.players.length > 2 ? 'the others finish' : nameOf(from) + ' guesses yours'}.` : '' };
  if (r.game === 'duel' && r.phase !== 'countdown') {
    const s = r.said, n = k => `${k} new digit${k === 1 ? '' : 's'}`, prog = r.players.filter(p => p !== me).map(p => `${nameOf(p)} has ${r.boards[p].found.filter(c => c).length} of ${r.len}`).join(' · ');
    if (r.phase === 'over') { const w = r.winners[0]; return overSt(r, `${who(w)} uncovered ${nameOf(nextP(r, w))}'s number ${r.boards[w].secret} in ${r.boards[w].n} guesses`, 'match', 'New match'); }
    if (r.turn === me && playing) return { status: s && s.p === me && s.fresh ? `${n(s.fresh)} in ${s.text}! Guess again` : `Your turn: guess ${nameOf(tgt)}'s number`, tone: 'mine', detail: (s && s.p !== me && !s.fresh ? `${nameOf(s.p)} found nothing new with ${s.text}. ` : '') + 'Uncover a new digit to keep the turn.' };
    return { status: `${nameOf(r.turn)} is guessing ${r.players.length > 2 ? nameOf(nextP(r, r.turn)) + "'s" : playing ? 'your' : nameOf(nextP(r, r.turn)) + "'s"} number`, tone: '',
      detail: (s && s.p === me && !s.fresh ? `Nothing new in ${s.text}: the turn passed. ` : s && s.p !== me && s.fresh ? `${nameOf(s.p)} found ${n(s.fresh)} with ${s.text}. ` : '') + prog + '.' };
  }
  if (r.phase === 'guessing') {
    const others = r.players.filter(p => p !== me).map(p => { const b = r.boards[p]; return b.done ? `${nameOf(p)} ${b.solved ? 'solved in ' + b.guesses.length : 'ran out of tries'}` : `${nameOf(p)} is on try ${b.guesses.length + 1} of ${T}`; }).join(' · ');
    if (!playing) return { status: 'Everyone is guessing', detail: others, tone: '' };
    const b = r.boards[me];
    if (!b.done) return { status: `Guess ${nameOf(tgt)}'s ${thing}: try ${b.guesses.length + 1} of ${T}`, tone: 'mine', detail: others + '.' };
    return { status: b.solved ? `Solved in ${b.guesses.length}! Waiting for the rest` : `Out of tries: it was ${dispText(b.secret)}`, detail: others + '.', tone: '' };
  }
  const line = p => { const b = r.boards[p]; return `${who(p)} ${b.solved ? `solved ${dispText(b.secret)} in ${b.guesses.length}` : `did not solve ${dispText(b.secret)}`}`; };
  const w = r.winners[0], tied = w !== undefined && r.players.some(p => p !== w && r.boards[p].solved && r.boards[p].guesses.length === r.boards[w].guesses.length);
  return overSt(r, r.players.map(line).join(' · ') + (tied ? ' · same tries, so the faster player wins' : ''), 'match', 'New match');
}

function seaStatus(r) {
  const playing = inRound(me), opp = playing ? nextP(r, me) : null;
  if (r.over) return overSt(r, `${who(r.winners[0])} sank all ${SHIPS.length} ships in ${r.shots[r.winners[0]].length} shots.`, 'battle', 'New battle');
  if (r.phase === 'placing') {
    if (!playing) return { status: 'They are placing their fleets', detail: '', tone: '' };
    if (!r.ready[me]) return { status: 'Place your fleet', tone: 'mine', detail: 'Keep the random layout, shuffle it, or clear the grid and place each ship yourself.' + (r.ready[opp] ? ` ${nameOf(opp)} is ready.` : '') };
    return { status: `Waiting for ${nameOf(opp)} to place their fleet`, detail: 'Your fleet is locked in.', tone: '' };
  }
  const l = r.last;
  if (!playing) return { status: `${nameOf(r.turn)} is aiming…`, detail: !l ? '' : `${nameOf(l.by)} ${l.sunk ? 'sank a ship' : l.hit ? 'scored a hit' : 'missed'}.`, tone: '' };
  const what = !l ? '' : l.by === me ? (l.sunk ? 'You sank a ship!' : l.hit ? 'Hit!' : 'You missed.')
    : l.sunk ? `${nameOf(opp)} sank one of your ships.` : l.hit ? `${nameOf(opp)} hit one of your ships.` : `${nameOf(opp)} missed.`;
  if (r.turn === me) return { status: l && l.by === me && l.hit && r.again ? `${what} Fire again` : `Your turn: fire at ${nameOf(opp)}'s waters`, tone: 'mine', detail: l && l.by !== me ? what : r.again ? 'Tap a square to fire. A hit gives you another shot.' : 'Tap a square to fire.' };
  return { status: `${nameOf(opp)} is aiming…`, detail: what, tone: l && l.by === me && l.hit ? 'good' : '' };
}

/* a new round opens with a card that says what the game is and what to do: it never blocks a tap and leaves by itself */
let introSeen = null, introTimer = 0;
function showIntro(r, md) {
  const box = $('intro'), G = GAMES[r.game], special = md && md.id !== 'classic' && md.blurb && md.blurb !== G.blurb;
  box.querySelector('b').textContent = G.label + (md && md.id !== 'classic' ? ' · ' + md.label : '');
  box.querySelector('span').textContent = special ? `${G.blurb} ${md.blurb}` : G.blurb;
  box.querySelector('em').textContent = !inRound(me) ? 'You are watching this round' : isActive(r, me) ? 'You start' : r.turn !== undefined && r.turn !== null && r.players.includes(r.turn) ? `${nameOf(r.turn)} starts` : '';
  box.hidden = false; box.classList.remove('out');
  clearTimeout(introTimer);
  introTimer = setTimeout(hideIntro, 3000);
}
function hideIntro() { const box = $('intro'); if (box.hidden) return; box.classList.add('out'); clearTimeout(introTimer); introTimer = setTimeout(() => { box.hidden = true; }, 260); }
document.addEventListener('pointerdown', () => { if (!$('intro').hidden && !$('intro').classList.contains('out')) hideIntro(); }, true);
document.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && e.target.closest('#arena button:not(:disabled)') && navigator.vibrate) navigator.vibrate(8); }, true);
function renderRound(r) {
  const away = awayIn(r), playing = inRound(me), can = canPlay(r), watchers = S.seats.filter(s => s.on && !r.players.includes(s.id)).length;
  const md = modeOf(r.game, r.mode);
  paint($('gameTitle'), r.game + ':' + (md ? md.id : ''), h => { h.append(el('span', '', GAMES[r.game].label)); if (md && md.id !== 'classic') h.append(el('small', '', md.label)); });
  $('gameMeta').textContent = r.players.map(nameOf).join(r.players.length === 2 ? ' vs ' : ' · ') + (watchers ? ` · ${watchers} watching` : '');
  $('arena').dataset.kind = document.body.dataset.kind = r.kind;
  if (introSeen !== r.turnId) { introSeen = r.turnId; if (!r.over && !LIVE_KINDS.includes(r.kind)) showIntro(r, md); }
  $('arena').classList.toggle('pan', isPan(r));
  if (!isPan(r)) { $('board').style.transform = ''; $('board').style.transition = ''; panSeen.id = null; }
  $('panBar').hidden = !isPan(r);
  if (r.pts) {                                 // a line was scored: say so
    const tot = r.players.reduce((n, p) => n + r.pts[p], 0), key = `${r.turnId}:${tot}`;
    if (r.kind === 'board' && ptsSeen.startsWith(r.turnId + ':') && key !== ptsSeen && tot > Number(ptsSeen.split(':')[1]) && !r.over) { const by = prevP(r, r.turn); toast(`${by === me ? 'You' : nameOf(by)} scored a line: ${r.pts[by]} of ${r.goal}`); beep(by === me ? [659, 880, 1047] : [440, 392]); }
    ptsSeen = key;
  }
  $('board').hidden = r.kind !== 'board';
  $('nest').hidden = r.kind !== 'nest';
  $('tgrid').hidden = !['rev', 'dots', 'pairs', 'gridlock'].includes(r.kind);
  $('dicePanel').hidden = r.kind !== 'dice';
  $('quizPanel').hidden = r.kind !== 'quiz';
  $('labPanel').hidden = r.kind !== 'lab';
  document.body.classList.toggle('quizon', r.kind === 'quiz' && !r.over);
  document.body.classList.toggle('labon', r.kind === 'lab' && !r.over);
  $('pokerPanel').hidden = r.kind !== 'holdem';
  $('liarsPanel').hidden = r.kind !== 'liars';
  $('setsPanel').hidden = r.kind !== 'sets';
  $('guessPanel').hidden = r.kind !== 'guess';
  $('seaPanel').hidden = r.kind !== 'sea';
  if (!isLive(r)) liveStop();

  let st = statusOf(r);
  if (isLive(r)) { /* nobody is waited for: a real-time game carries on */ }
  else if (!r.over && away.length) st = { status: `Waiting for ${listNames(away)} to come back`, detail: 'The round carries on when they reopen the link. You can also go back to the games.', tone: '' };
  else if (!r.over && !playing) st.detail = [st.detail, r.players.length < GAMES[r.game].max ? 'You joined mid-round, so you are watching. You play from the next round.' : 'You are watching this round.'].filter(Boolean).join(' ');
  else if (r.over && !playing && S.seats.filter(s => s.on).length > GAMES[r.game].max) st.detail = [st.detail, 'Seats rotate in the next round.'].filter(Boolean).join(' ');

  if (r.kind === 'board') renderBoard(r, can);
  else if (r.kind === 'nest') renderNest(r, can);
  else if (r.kind === 'dice') renderDice(r, can);
  else if (r.kind === 'quiz') renderQuiz(r);
  else if (r.kind === 'lab') renderLab(r);
  else if (r.kind === 'holdem') renderPoker(r, can);
  else if (r.kind === 'liars') renderLiars(r, can);
  else if (r.kind === 'sets') renderSets(r, can);
  else if (r.kind === 'guess') renderGuess(r);
  else if (r.kind === 'sea') renderSea(r, can);
  else if (isLive(r)) liveRender(r);
  else renderTable(r, can);

  $('banner').className = st.tone || '';
  $('status').textContent = st.status;
  $('detail').textContent = st.detail || '';
  $('detail').hidden = !st.detail;
  $('undoBtn').hidden = r.noBack || !(Array.isArray(r.undo) && r.undo.includes(me)) || !playing;
  const bk = r.back ? `${r.turnId}:${r.back.n}` : '';
  if (bk && bk !== backSeen && r.back.by !== me) toast(`${nameOf(r.back.by)} took back a move`);
  backSeen = bk;
  $('nextBtn').hidden = !st.next;
  $('nextBtn').textContent = st.next || '';
  endCard(r, st);
  if (!charTold && USES_CHAR.includes(r.kind) && !r.over && playing) { charTold = true; toast('Tap your picture at the top to change your character'); }
  $('restartBtn').hidden = r.over;
}

/* a board is looked at through a moving window when it is open, or when its squares would be too small to hit */
function isPan(r) {
  if (r.kind !== 'board' || r.gravity || r.cols <= 10) return false;
  const a = $('arena'), fit = Math.min(a.clientWidth / r.cols, a.clientHeight / r.rows);
  return !!r.grow || (fit ? fit < CELL_MIN : r.cols > 15);
}
let cellPx = 30, panSeen = { id: null, cols: 0, last: -1 };
function boardCell(r, c, i, win, going) {
  return [own(c) + (win.has(i) ? ' win' : '') + (r.used && r.used[i] ? [0, 1, 2, 3].filter(k => r.used[i] & 1 << k).map(k => ' u' + k).join('') : '') + (i === r.last ? ' last' : '') + (going.has(i) ? ' going' : ''),
    `Row ${Math.floor(i / r.cols) + 1}, column ${i % r.cols + 1}, ${c === -1 ? 'empty' : nameOf(c)}`, r.gravity || c === -1 ? '' : MARKS[r.players.indexOf(c)]];
}
function renderBoard(r, can) {
  const board = $('board'), live = can && r.turn === me, dim = !r.over && awayIn(r).length > 0, pan = isPan(r);
  board.style.setProperty('--n', r.cols);
  board.style.setProperty('--ar', r.cols / r.rows);
  board.style.setProperty('--cell', cellPx + 'px');
  const going = new Set(r.queue && !r.over ? r.players.filter(p => r.queue[p].length === 3).map(p => r.queue[p][0]) : []);
  const sig = JSON.stringify([r.turnId, r.cells, r.line, r.used, r.last, live, dim, pan, S.seats.map(s => s.c)]), shape = `${r.turnId}:${r.cols}:${r.rows}`;
  if (board.dataset.sig !== sig) {
    board.dataset.sig = sig;
    board.className = (r.cols > 10 ? 'big' : '') + (pan ? ' pan' : '') + (r.gravity ? ' drop' : '') + (r.used ? ' pts' : '') + (live ? ' myturn' : '') + (dim ? ' dim' : '');
    const win = new Set(r.line), kids = board.children;
    if (board.dataset.shape === shape && kids.length === r.cells.length) {       // same board: only touch what changed
      r.cells.forEach((c, i) => {
        const [cls, label, txt] = boardCell(r, c, i, win, going), b = kids[i];
        if (b.className !== cls) { b.className = cls; b.setAttribute('aria-label', label); }
        if (r.gravity && i === r.last) b.style.setProperty('--fall', Math.floor(i / r.cols) + 1);
        setMark(b, txt);
      });
    } else {
      board.dataset.shape = shape;
      const frag = document.createDocumentFragment();
      r.cells.forEach((c, i) => { const [cls, label, txt] = boardCell(r, c, i, win, going); frag.append(btn(cls, i, label, txt)); });
      board.textContent = ''; board.append(frag);
    }
  }
  r.line.forEach((i, k) => { if (board.children[i]) board.children[i].style.setProperty('--k', k); });
  if (r.last >= 0 && r.last !== lastTick && r.cells[r.last] === me) { beep([740], 0.04); }
  lastTick = r.last;
  if (pan) keepView(r);
}
let lastTick = -1;

/* four in a row: show where the disc would land in the column under the pointer */
function aimAt(col) {
  const board = $('board'), r = S && S.r, old = board.querySelector('.aim');
  let at = -1;
  if (col >= 0 && r && r.kind === 'board' && r.gravity && !r.over && r.turn === me && canPlay(r)) for (let row = r.rows - 1; row >= 0; row--) if (r.cells[row * r.cols + col] === -1) { at = row * r.cols + col; break; }
  const b = at >= 0 ? board.children[at] : null;
  if (old && old !== b) old.classList.remove('aim', 'c0', 'c1', 'c2', 'c3');
  if (b) b.classList.add('aim', cOf(me));
}
$('board').addEventListener('pointerover', e => { const b = e.target.closest('button'), r = S && S.r; if (b && r && r.gravity && e.pointerType === 'mouse') aimAt(Number(b.dataset.i) % r.cols); });
$('board').addEventListener('pointerleave', () => aimAt(-1));

/* The camera. A board too big to show whole at a comfortable size is looked at through a window: drag it (mouse or finger),
   flick it, pinch or Ctrl-scroll to zoom, scroll to slide. Left alone it only moves to keep the newest mark in view. */
const ZMIN = 22, ZMAX = 64, CELL_MIN = 34;
let cam = null, camDrag = null, camGlide = 0, camSettle = 0;   // cam: the square at the centre (x, y), pixels per square (z), own: the player moved it
const clampZ = z => Math.max(ZMIN, Math.min(ZMAX, z));
function startCell() { const a = $('arena'); return Math.max(36, Math.min(46, Math.floor(Math.min(a.clientWidth, a.clientHeight) / 11))); }
function placeCam(anim) {
  const r = S && S.r, a = $('arena'), b = $('board');
  if (!r || !cam) return;
  const W = a.clientWidth, H = a.clientHeight, hw = W / 2 / cam.z, hh = H / 2 / cam.z;
  cam.x = r.cols <= 2 * hw ? r.cols / 2 : Math.min(r.cols - hw, Math.max(hw, cam.x));
  cam.y = r.rows <= 2 * hh ? r.rows / 2 : Math.min(r.rows - hh, Math.max(hh, cam.y));
  const k = cam.z / cellPx, tx = W / 2 - cam.x * cam.z, ty = H / 2 - cam.y * cam.z;
  b.style.transition = anim ? '' : 'none';
  b.style.transform = k === 1 ? `translate(${Math.round(tx)}px, ${Math.round(ty)}px)` : `translate(${tx.toFixed(2)}px, ${ty.toFixed(2)}px) scale(${k.toFixed(4)})`;
}
function commitZoom() {                       // after a zoom the squares are laid out again at their true size, so marks stay sharp
  clearTimeout(camSettle);
  if (!cam || cam.z === cellPx) return;
  cellPx = Math.round(cam.z); cam.z = cellPx;
  $('board').style.setProperty('--cell', cellPx + 'px');
  placeCam(false);
}
function zoomAt(z, p, anim) {                 // the square under p stays under p
  const a = $('arena'), W = a.clientWidth, H = a.clientHeight;
  z = clampZ(z);
  if (!cam || z === cam.z) return;
  const u = cam.x + (p.x - W / 2) / cam.z, v = cam.y + (p.y - H / 2) / cam.z;
  cam.z = z; cam.x = u - (p.x - W / 2) / z; cam.y = v - (p.y - H / 2) / z; cam.own = true;
  placeCam(anim);
  clearTimeout(camSettle); camSettle = setTimeout(commitZoom, anim ? 380 : 200);
}
function stonesBox(r) {
  let x0 = r.cols, y0 = r.rows, x1 = -1, y1 = -1;
  r.cells.forEach((c, i) => { if (c !== -1) { const x = i % r.cols, y = Math.floor(i / r.cols); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } });
  return x1 < 0 ? null : [x0, y0, x1 + 1, y1 + 1];
}
function bringIn(r) {                         // slide just far enough to show the play; never further
  const a = $('arena'), vw = a.clientWidth / cam.z, vh = a.clientHeight / cam.z, n = r.cols, box = stonesBox(r);
  if (!box) return;
  const lx = r.last >= 0 ? r.last % n : (box[0] + box[2]) / 2 - 0.5, ly = r.last >= 0 ? Math.floor(r.last / n) : (box[1] + box[3]) / 2 - 0.5;
  const m = r.last >= 0 && r.cells[r.last] === me ? 1 : 2;       // room kept round the newest mark
  let need = [lx - Math.min(m, (vw - 1) / 2), ly - Math.min(m, (vh - 1) / 2), lx + 1 + Math.min(m, (vw - 1) / 2), ly + 1 + Math.min(m, (vh - 1) / 2)];
  if (!cam.own && box[2] - box[0] <= vw && box[3] - box[1] <= vh) {   // everything fits: keep everything on screen
    const mx = Math.min(1, (vw - (box[2] - box[0])) / 2), my = Math.min(1, (vh - (box[3] - box[1])) / 2);
    need = [box[0] - mx, box[1] - my, box[2] + mx, box[3] + my];
  }
  if (need[0] < cam.x - vw / 2) cam.x = need[0] + vw / 2; else if (need[2] > cam.x + vw / 2) cam.x = need[2] - vw / 2;
  if (need[1] < cam.y - vh / 2) cam.y = need[1] + vh / 2; else if (need[3] > cam.y + vh / 2) cam.y = need[3] - vh / 2;
}
function keepView(r) {
  const a = $('arena'), b = $('board'), n = r.cols;
  if (!a.clientWidth || !a.clientHeight) return;
  if (panSeen.id !== r.turnId || !cam) {      // a new game: start close, on the play
    cancelAnimationFrame(camGlide); clearTimeout(camSettle);
    cellPx = startCell(); cam = { x: n / 2, y: r.rows / 2, z: cellPx, own: false };
    b.style.setProperty('--cell', cellPx + 'px');
    const box = stonesBox(r); if (box) { cam.x = (box[0] + box[2]) / 2; cam.y = (box[1] + box[3]) / 2; }
    bringIn(r); placeCam(false);
  } else {
    if (panSeen.cols !== n) { const d = (n - panSeen.cols) / 2; cam.x += d; cam.y += d; placeCam(false); void b.offsetWidth; }   // the board grew: the marks stay where they were
    if (r.last !== panSeen.last && !camDrag) { cancelAnimationFrame(camGlide); bringIn(r); }
    placeCam(!camDrag);
  }
  panSeen = { id: r.turnId, cols: n, last: r.last };
}
$('zoomIn').addEventListener('click', () => { const a = $('arena'); if (cam) zoomAt(cam.z * 1.25, { x: a.clientWidth / 2, y: a.clientHeight / 2 }, true); });
$('zoomOut').addEventListener('click', () => { const a = $('arena'); if (cam) zoomAt(cam.z / 1.25, { x: a.clientWidth / 2, y: a.clientHeight / 2 }, true); });
$('findLast').addEventListener('click', () => {
  const r = S && S.r; if (!r || !cam || !isPan(r)) return;
  cancelAnimationFrame(camGlide);
  cam.own = false; cam.x = (r.last >= 0 ? r.last % r.cols : r.cols / 2 - 0.5) + 0.5; cam.y = (r.last >= 0 ? Math.floor(r.last / r.cols) : r.rows / 2 - 0.5) + 0.5;
  bringIn(r); placeCam(true);
});
addEventListener('resize', () => { if (S && S.r && S.r.kind === 'board' && !$('play').hidden) render(); });
{ // moving the board by hand
  const a = $('arena'), pts = new Map();
  let eat = false, eatT = 0;
  const live = () => a.classList.contains('pan') && cam && S && S.r;
  const at = e => { const q = a.getBoundingClientRect(); return { x: e.clientX - q.left - a.clientLeft, y: e.clientY - q.top - a.clientTop }; };
  const hold = (id, p) => { camDrag = { id, sx: p.x, sy: p.y, cx: cam.x, cy: cam.y, moved: camDrag ? camDrag.moved : false, slack: camDrag ? camDrag.slack : 8, trail: [], pinch: null }; };
  a.addEventListener('pointerdown', e => {
    if (!live() || (e.pointerType === 'mouse' && e.button !== 0)) return;
    cancelAnimationFrame(camGlide); eat = false;
    const p = at(e); pts.set(e.pointerId, p);
    if (pts.size === 1) { camDrag = null; hold(e.pointerId, p); camDrag.slack = e.pointerType === 'mouse' ? 8 : 12; }
    else if (pts.size === 2 && camDrag) {
      const [p1, p2] = [...pts.values()], mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      camDrag.moved = true; a.classList.add('dragging'); clearTimeout(camSettle);
      camDrag.pinch = { d: Math.max(20, Math.hypot(p1.x - p2.x, p1.y - p2.y)), z: cam.z, u: cam.x + (mx - a.clientWidth / 2) / cam.z, v: cam.y + (my - a.clientHeight / 2) / cam.z };
    }
  });
  addEventListener('pointermove', e => {
    if (!camDrag || !pts.has(e.pointerId)) return;
    const p = at(e), d = camDrag; pts.set(e.pointerId, p);
    if (d.pinch) {
      if (pts.size < 2) return;
      const [p1, p2] = [...pts.values()], mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      cam.z = clampZ(d.pinch.z * Math.hypot(p1.x - p2.x, p1.y - p2.y) / d.pinch.d);
      cam.x = d.pinch.u - (mx - a.clientWidth / 2) / cam.z; cam.y = d.pinch.v - (my - a.clientHeight / 2) / cam.z; cam.own = true;
      placeCam(false); return;
    }
    if (e.pointerId !== d.id) return;
    if (!d.moved) {                           // a press that wobbles a little is still a press
      if (Math.hypot(p.x - d.sx, p.y - d.sy) < d.slack) return;
      d.moved = true; d.sx = p.x; d.sy = p.y; a.classList.add('dragging');
      try { a.setPointerCapture(e.pointerId); } catch (_) {}
      return;
    }
    cam.x = d.cx - (p.x - d.sx) / cam.z; cam.y = d.cy - (p.y - d.sy) / cam.z; cam.own = true;
    placeCam(false);
    d.trail.push({ t: e.timeStamp, x: p.x, y: p.y }); if (d.trail.length > 6) d.trail.shift();
  });
  const up = e => {
    if (!pts.delete(e.pointerId) || !camDrag) return;
    const d = camDrag;
    if (d.pinch) {
      if (pts.size >= 2) return;
      commitZoom();
      if (pts.size === 1) { const [[id, p]] = [...pts]; hold(id, p); return; }   // one finger stays down: carry on dragging
      d.trail = [];
    }
    if (pts.size) return;
    camDrag = null; a.classList.remove('dragging');
    if (!d.moved) return;
    eat = true; clearTimeout(eatT); eatT = setTimeout(() => { eat = false; }, 80);
    const t = d.trail.filter(q => e.timeStamp - q.t < 90);
    if (e.type !== 'pointerup' || t.length < 2) return;
    const dt = t[t.length - 1].t - t[0].t || 1;
    let vx = (t[t.length - 1].x - t[0].x) / dt, vy = (t[t.length - 1].y - t[0].y) / dt, last = performance.now();
    if (Math.hypot(vx, vy) < 0.25) return;
    const step = now => {                     // a flick carries on and slows down
      const ms = Math.min(40, now - last), was = [cam.x, cam.y]; last = now;
      cam.x -= vx * ms / cam.z; cam.y -= vy * ms / cam.z; placeCam(false);
      const f = Math.exp(-ms / 280); vx *= f; vy *= f;
      if (Math.hypot(vx, vy) > 0.03 && (cam.x !== was[0] || cam.y !== was[1])) camGlide = requestAnimationFrame(step);
    };
    camGlide = requestAnimationFrame(step);
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  a.addEventListener('click', e => { if (eat) { eat = false; e.stopPropagation(); e.preventDefault(); } }, true);   // letting go after a drag never places a mark
  a.addEventListener('wheel', e => {
    if (!live()) return;
    e.preventDefault(); cancelAnimationFrame(camGlide);
    const k = e.deltaMode === 1 ? 18 : 1;
    if (e.ctrlKey || e.metaKey) { zoomAt(cam.z * Math.exp(-e.deltaY * k * 0.01), at(e), false); return; }
    let dx = e.deltaX * k, dy = e.deltaY * k; if (e.shiftKey && !dx) { dx = dy; dy = 0; }
    cam.x += dx / cam.z; cam.y += dy / cam.z; cam.own = true; placeCam(false);
  }, { passive: false });
  a.addEventListener('gesturestart', e => { if (live()) e.preventDefault(); });   // Safari: the page itself must not zoom
}

// Nested noughts and crosses: nine small boards inside a big one.
function renderNest(r, can) {
  const box = $('nest'), live = can && r.turn === me, dim = !r.over && awayIn(r).length > 0;
  paint(box, JSON.stringify([r.turnId, r.cells, r.won, r.zone, r.line, r.last, live, dim, S.seats.map(s => s.c)]), () => {
    box.className = (live ? 'live' : '') + (dim ? ' dim' : '');
    const win = new Set(r.line);
    for (let z = 0; z < 9; z++) {
      const w = r.won[z], open = !r.over && w === -1 && (r.zone === -1 || r.zone === z);
      const zone = el('div', 'zone' + (open ? ' open' : '') + (w !== -1 ? ' done ' + own(w === -2 ? -1 : w) : '') + (win.has(z) ? ' win' : ''));
      for (let c = 0; c < 9; c++) {
        const i = z * 9 + c, o = r.cells[i];
        zone.append(btn(own(o) + (i === r.last ? ' last' : ''), i, `Board ${z + 1}, square ${c + 1}, ${o === -1 ? 'empty' : nameOf(o)}`, o === -1 ? '' : MARKS[r.players.indexOf(o)]));
      }
      if (w !== -1) zone.append(el('span', 'big', w === -2 ? '–' : MARKS[r.players.indexOf(w)]));
      box.append(zone);
    }
  });
}

// Reversi, dots and boxes, memory pairs, and Gridlock.
function renderTable(r, can) {
  const box = $('tgrid'), live = can && r.turn === me && !r.hold, dim = !r.over && awayIn(r).length > 0;
  box.style.setProperty('--n', r.kind === 'pairs' ? r.cols : r.n);
  box.style.setProperty('--ar', r.kind === 'pairs' ? r.cols * 4 / (r.faces.length / r.cols * 5) : 1);
  paint(box, JSON.stringify([r, live, dim, S.seats]), () => {
    box.className = r.kind + (live ? ' live' : '') + (dim ? ' dim' : '');
    if (r.kind === 'gridlock') {
      const at = r.pos[me], y = at === undefined ? -10 : Math.floor(at / r.n), x = at === undefined ? -10 : at % r.n;
      r.cells.forEach((c, i) => {
        const yy = Math.floor(i / r.n), xx = i % r.n, hint = live && c === -1 && Math.max(Math.abs(yy - y), Math.abs(xx - x)) === 1;
        const cls = c === -2 ? 'burned' : c === -1 ? (hint ? 'hint' : '') : `runner ${own(c)}`;
        const label = c === -2 ? 'burned tile' : c === -1 ? (hint ? 'move here' : 'empty tile') : `${nameOf(c)}${r.out[c] ? ', trapped' : ''}`;
        box.append(btn(cls + (i === r.last ? ' last' : '') + (i === r.moved ? ' moved' : ''), i,
          `Row ${yy + 1}, column ${xx + 1}, ${label}`, c >= 0 ? MARKS[r.players.indexOf(c)] : ''));
      });
    } else if (r.kind === 'rev') {
      const flipped = new Set(r.flipped), hints = new Set(live ? revMoves(r.cells, me) : []);
      r.cells.forEach((c, i) => box.append(btn(own(c) + (i === r.last ? ' last' : '') + (flipped.has(i) ? ' flip' : '') + (hints.has(i) ? ' hint' : ''), i,
        `Row ${Math.floor(i / r.n) + 1}, column ${i % r.n + 1}, ${c !== -1 ? nameOf(c) : hints.has(i) ? 'you can move here' : 'empty'}`)));
    } else if (r.kind === 'dots') {
      const n = r.n;
      const line = (k, i) => { const o = r[k][i], b = btn(`${k} ${o === -1 ? 'free' : own(o)}` + (r.last && r.last.k === k && r.last.i === i ? ' last' : ''), i, `${k === 'h' ? 'Across' : 'Down'} line ${i + 1}, ${o === -1 ? 'free' : nameOf(o)}`); b.dataset.k = k; return b; };
      for (let y = 0; y <= 2 * n; y++) for (let x = 0; x <= 2 * n; x++) {
        const R = y >> 1, C = x >> 1;
        if (y % 2 === 0 && x % 2 === 0) box.append(el('i'));
        else if (y % 2 === 0) box.append(line('h', R * n + C));
        else if (x % 2 === 0) box.append(line('v', R * (n + 1) + C));
        else { const o = r.boxes[R * n + C]; box.append(el('div', own(o), o === -1 ? '' : chars(nameOf(o))[0].toUpperCase())); }
      }
    } else {
      r.faces.forEach((f, i) => box.append(btn(f === -1 ? 'down' : 'up ' + own(r.owner[i]) + (r.hold && r.open.includes(i) ? ' miss' : ''), i,
        `Card ${i + 1}, ${f === -1 ? 'face down' : PAIR_FACES[f] + (r.owner[i] !== -1 ? ', found by ' + nameOf(r.owner[i]) : '')}`, f === -1 ? '' : PAIR_FACES[f])));
    }
  });
}

const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
let diceWas = { id: '', score: '' }, diceSpin = 0;
/* ---------- games in test: the page side of the plug-in ---------- */
// A game in test registers itself with one call. See lab-flood.js for a complete one.
function labGame(def) {
  LAB[def.id] = def;
  GAMES[def.id] = { label: def.label, kind: 'lab', max: def.max || 2, hue: def.hue || 'var(--p0)', blurb: def.blurb, help: def.help, modes: def.modes || [], test: true, canvas: !!def.canvas };
  GAME_META[def.id] = { groups: [{ Board: 'board', Cards: 'cards', Guessing: 'guess', Action: 'action' }[def.cat] || 'board'], time: def.time || '', vibe: 'In test' };
  ICONS[def.id] = def.icon || '<path class="i-sa" d="M19 8h10M21 8v12L11 37a3 3 0 0 0 2.600 4.500h20.800A3 3 0 0 0 37 37L27 20V8"/><circle class="i-fb" cx="21" cy="33" r="3"/>';
  if (def.bot && !SOLO_GAMES.includes(def.id)) SOLO_GAMES.push(def.id);
  if (def.css) { const st = document.createElement('style'); st.textContent = def.css; document.head.append(st); }
}
function labScene(g) {
  const def = LAB[g];
  if (!def || !def.scene) return null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 120 80'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'pv');
  svg.innerHTML = def.scene;                     // a fixed drawing from the game's own file
  return svg;
}
function labUi(r) {
  return { me, mine: labMine, playing: inRound(me), can: !r.over && labActive(r, me), el, paint, who, nameOf, listNames, beep, toast, coarse: matchMedia('(pointer: coarse)').matches,
           col: id => { const s = seatOf(id); return `var(--p${s ? s.c : 0})`; }, cls: id => cOf(id), seats: S.seats,
           over: (detail, noun, next) => overSt(r, detail, noun || 'game', next || 'Play again'),
           act: d => { if (isHost) hostOnData(me, { t: 'lab', d }); else send({ t: 'lab', d }); } };
}
function renderLab(r) {
  const box = $('labPanel'), def = LAB[r.game];
  if (box.dataset.game !== r.game) { box.replaceChildren(); for (const k of Object.keys(box.dataset)) delete box.dataset[k]; box.dataset.game = r.game; box.className = 'g-' + r.game; }
  try { def.render(r, box, labUi(r)); } catch (e) { console.error(e); }
}

/* ---------- Maths sprint ---------- */
let quizTyped = '', quizN = '', quizLock = 0, quizMissK = '', quizLockT = 0;
const mathsNum = n => (n < 0 ? '−' + -n : String(n));
function quizKey(k) {
  const r = S && S.r;
  if (!r || r.kind !== 'quiz' || r.over || !r.q || !inRound(me) || quizLock > Date.now()) return;
  if (k === 'ok') { if (/\d/.test(quizTyped)) { act({ t: 'quiz', n: r.n, v: Number(quizTyped) }); } else return; }
  else if (k === 'del') quizTyped = quizTyped.slice(0, -1);
  else if (k === '-') quizTyped = quizTyped.startsWith('-') ? quizTyped.slice(1) : '-' + quizTyped;
  else if (/^\d$/.test(k) && quizTyped.replace('-', '').length < 6) quizTyped += k;
  else return;
  beep([k === 'ok' ? 520 : 440], 0.03);
  renderQuiz(r);
}
function renderQuiz(r) {
  const playing = inRound(me) && !r.over, key = `${r.turnId}:${r.n}`;
  if (quizN !== key) { quizN = key; quizTyped = ''; quizLock = 0; }
  if (r.miss && r.miss.by === me && `${key}:${r.miss.k}` !== quizMissK) {       // my answer was wrong: the pad rests for a moment
    quizMissK = `${key}:${r.miss.k}`; quizTyped = ''; quizLock = Date.now() + 2500; beep([200, 150], 0.1);
    clearTimeout(quizLockT); quizLockT = setTimeout(() => { if (S && S.r && S.r.kind === 'quiz') render(); }, 2550);
  }
  const locked = !!r.q && quizLock > Date.now(), shown = r.q ? r.q.text : r.last ? r.last.text : '', asks = /= \?$/.test(shown);
  $('qzNo').textContent = r.over ? 'Final question' : r.q ? `Question ${r.n}` : r.last ? (r.last.by === null ? 'Nobody got it' : `${who(r.last.by)} got it`) : '';
  paint($('qzText'), `${key}:${r.q ? 'q' : 'a'}:${shown}`, box => {
    box.className = shown.length > 30 ? 'long' : shown.length > 18 ? 'mid' : '';
    box.append(el('span', '', !r.q && asks ? shown.replace(/\?$/, '') : shown));
    if (!r.q && r.last) box.append(el('b', r.last.by === me ? 'mine' : '', (asks ? '' : ' = ') + mathsNum(r.last.a)));
  });
  const bar = $('qzTime');
  if (bar.dataset.k !== (r.q ? key : '')) { bar.dataset.k = r.q ? key : ''; bar.className = ''; void bar.offsetWidth; if (r.q) { bar.style.setProperty('--secs', r.q.secs + 's'); bar.className = 'run'; } }
  const entry = $('qzEntry');
  entry.hidden = $('qzPad').hidden = !playing;
  entry.className = locked ? 'locked' : r.q ? '' : 'rest';
  entry.textContent = locked ? 'Wrong: wait…' : !r.q ? '' : quizTyped ? mathsNum(Number(quizTyped.replace('-', '') || 0) * (quizTyped.startsWith('-') ? -1 : 1)).replace(/^−0$/, '−') : '?';
  if (quizTyped === '-') entry.textContent = '−';
  paint($('qzPad'), 'pad', box => {
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '-', '0', 'del']) { const b = el('button', k === '-' || k === 'del' ? 'alt' : 'alt num', k === '-' ? '+/−' : k === 'del' ? '⌫' : k); b.type = 'button'; b.dataset.k = k; if (k === 'del') b.setAttribute('aria-label', 'Delete'); if (k === '-') b.setAttribute('aria-label', 'Plus or minus'); box.append(b); }
    const ok = el('button', 'ok', 'Answer'); ok.type = 'button'; ok.dataset.k = 'ok'; box.append(ok);
  });
  for (const b of $('qzPad').children) b.disabled = !r.q || locked || (b.dataset.k === 'ok' && !/\d/.test(quizTyped));
}
$('qzPad').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) quizKey(b.dataset.k); });
addEventListener('keydown', e => {
  const r = S && S.r;
  if (!r || r.kind !== 'quiz' || e.metaKey || e.ctrlKey || e.altKey || (e.target.closest && e.target.closest('input, textarea, dialog'))) return;
  const k = e.key === 'Enter' ? 'ok' : e.key === 'Backspace' ? 'del' : e.key === '-' || e.key === '−' ? '-' : /^\d$/.test(e.key) ? e.key : '';
  if (k) { e.preventDefault(); quizKey(k); }
});

function renderDice(r, can) {
  const die = $('die'), mine = can && r.turn === me;
  paint(die, `${r.turnId}:${r.rolls}:${r.die}`, () => {
    for (let k = 0; k < 9; k++) die.append(el('i'));
    const show = n => { const on = new Set(PIPS[n] || []); [...die.children].forEach((p, k) => p.classList.toggle('on', on.has(k))); };
    die.setAttribute('aria-label', r.die ? `The die shows ${r.die}` : 'The die has not been rolled');
    clearInterval(diceSpin);
    const rolled = r.rolls && diceWas.id === r.turnId;
    die.className = '';
    if (!rolled) { show(r.die); die.classList.toggle('one', r.die === 1); }
    else {                                   // a real throw: the faces spin past, then it lands
      let n = 0; void die.offsetWidth; die.classList.add('rolling'); beep([300, 420, 340, 460, 380], 0.05);
      show(1 + Math.floor(Math.random() * 6));
      diceSpin = setInterval(() => {
        if (++n < 5) return show(1 + (n * 5 + r.rolls) % 6);
        clearInterval(diceSpin); show(r.die);
        if (r.die === 1) { die.classList.add('one', 'bust'); beep([196, 147], 0.12); if (navigator.vibrate) navigator.vibrate(60); } else beep([880], 0.05);
      }, 70);
    }
  });
  const pot = $('pot'), txt = String(r.pot);
  if (pot.textContent !== txt) { const up = Number(txt) > Number(pot.textContent); pot.textContent = txt; pot.classList.remove('bump', 'drop'); void pot.offsetWidth; if (diceWas.id === r.turnId) pot.classList.add(up ? 'bump' : 'drop'); }
  const sc = JSON.stringify(r.score);
  if (diceWas.id === r.turnId && diceWas.score !== sc) beep([784, 1047], 0.07);
  diceWas = { id: r.turnId, score: sc };
  $('diceBtns').hidden = !inRound(me) || r.over;
  $('rollBtn').disabled = !mine;
  $('bankBtn').disabled = !mine || r.pot === 0;
  $('bankBtn').textContent = r.pot && mine ? `Bank ${r.pot}` : 'Bank';
  paint($('race'), JSON.stringify([r.players, S.seats.map(s => s.name)]), box => {
    for (const p of r.players) {
      const lane = el('div', 'lane ' + cOf(p)), bar = el('div', 'bar');
      lane.dataset.p = p; bar.append(el('i'), el('u'));
      lane.append(el('span', '', who(p)), bar, el('b', '', ''));
      box.append(lane);
    }
  });
  const pct = v => Math.min(100, v / r.target * 100);           // the lanes are moved, never rebuilt, so the bars glide
  for (const lane of $('race').children) {
    const p = Number(lane.dataset.p), done = lane.querySelector('i'), risk = lane.querySelector('u'), num = lane.querySelector('b');
    done.style.width = pct(r.score[p]) + '%';
    risk.style.left = pct(r.score[p]) + '%';
    risk.style.width = (p === r.turn && !r.over ? Math.min(100 - pct(r.score[p]), pct(r.pot)) : 0) + '%';
    if (num.textContent !== String(r.score[p])) num.textContent = String(r.score[p]);
    lane.classList.toggle('turn', p === r.turn && !r.over);
  }
}

/* hold'em */
const cap = t => t[0].toUpperCase() + t.slice(1);
const STREETS = ['Pre-flop', 'Flop', 'Turn', 'River'];
let pkSeen = { k: '', n: 0 };   // how many shared cards were already on the table, so only new ones are dealt in
let pkWas = { k: '', log: 0, pot: 0 };   // what the last drawing of the table showed, so only what is new moves and sounds
// A row of n cards: faces where known, empty places on the board (cards is an array), backs for a hidden hand (cards is null).
function cardRow(cards, n, cls, fresh = 99, mark = null) {
  const row = el('div', 'cards' + (cls ? ' ' + cls : ''));
  for (let k = 0; k < n; k++) {
    const c = cards ? cards[k] : undefined;
    if (c === undefined) { const x = el('span', 'pcard ' + (cards ? 'slot' : 'back') + (!cards && k >= fresh ? ' new' : '')); x.style.setProperty('--k', Math.max(0, k - fresh)); row.append(x); continue; }
    const su = Math.floor(c / 13), card = el('span', 'pcard' + (su === 1 || su === 2 ? ' red' : '') + (k >= fresh ? ' new' : '') + (mark && mark(c) ? ' hit' : ''));
    card.style.setProperty('--k', Math.max(0, k - fresh));
    card.append(el('b', '', RANKS[c % 13]), el('i', '', SUITS[su]));
    card.setAttribute('aria-label', `${RANKS[c % 13]} of ${['spades', 'hearts', 'diamonds', 'clubs'][su]}`);
    row.append(card);
  }
  return row;
}
// One player at a card table: name, chips, what they just did, and the chips they have pushed forward.
function podOf(p, o) {
  const d = el('div', `pod ${cOf(p)}` + (o.active ? ' active' : '') + (o.dim ? ' dim' : '') + (o.won ? ' won' : '') + (o.acted ? ' acted' : '') + (p === me ? ' me' : '') + (seatOf(p) && !seatOf(p).on ? ' off' : ''));
  d.dataset.seat = p;
  const nm = el('span', 'nm'); nm.append(el('span', '', who(p)));
  if (o.dealer) { const k = el('i', 'dl', 'D'); k.title = 'Dealer button'; nm.append(k); }
  d.append(nm, el('b', 'score', String(o.score)), el('em', 'tag', seatOf(p) && !seatOf(p).on ? 'away' : o.tag || ''));
  if (o.bet) d.append(el('u', 'chip', String(o.bet)));
  return d;
}
function renderPoker(r, can) {
  const box = $('pokerPanel'), playing = inRound(me), mine = playing ? myCards(r) : null, myTurn = can && r.phase === 'bet' && r.turn === me, res = r.res;
  const key = `${handKey(r)}:${r.street}:${r.cur}:${r.turn}`;
  if (pkAmt.k !== key) pkAmt = { k: key, n: myTurn ? pkLimits(r).min : 0 };
  paint(box, JSON.stringify([r, mine, myTurn, can, S.seats, me]), () => {
    const hk = handKey(r), same = pkWas.k === hk, fresh = same ? r.log.slice(pkWas.log) : [], acted = new Set(fresh.map(e => e.p));
    const newBoard = pkSeen.k === hk ? pkSeen.n : 0, dealtNow = !same && !res;
    const pod = p => {
      const dealt = r.in.includes(p), last = r.log.filter(e => e.p === p && e.st === r.street).pop(), net = res ? res.net[p] : 0;
      const did = !last ? '' : last.a === 'sb' || last.a === 'bb' ? 'blind' : ['check', 'call', 'bet', 'raise'].includes(last.a) ? last.a : '';
      const made = p === me && mine && r.board.length >= 3 ? evalHand(mine.concat(r.board)).name : '';
      const tag = !dealt ? 'out' : r.folded[p] ? 'folded' : res ? (net > 0 ? `+${net}` : res.shown ? res.kinds[p] : '') : r.allin[p] ? 'all in' : made || (r.turn === p ? (p === me ? 'your turn' : 'thinking') : did);
      return podOf(p, { active: isActive(r, p) && seatOf(p) && seatOf(p).on, dim: !dealt || r.folded[p], won: net > 0, acted: acted.has(p), dealer: p === r.btn, score: r.stack[p], tag, bet: !res && r.bet[p] > 0 ? r.bet[p] : 0 });
    };
    // the table: the others along the far edge, the shared cards and the pot in the middle, my own hand nearest me
    const at = r.players.indexOf(me), felt = el('div', 'felt'), opps = el('div', 'opps');
    for (const p of (at < 0 ? r.players : [...r.players.slice(at + 1), ...r.players.slice(0, at)])) {
      const d = pod(p), dealt = r.in.includes(p), cr = cardRow(res && res.shown && dealt && !r.folded[p] ? res.shown[p] : null, 2, 'mini', res && res.shown && same ? 0 : dealtNow ? 0 : 99);
      if (!dealt || r.folded[p]) cr.classList.add('gone');
      d.append(cr); opps.append(d);
    }
    opps.dataset.n = opps.children.length;
    const mid = el('div', 'mid'), pot = el('p', 'pkPot' + (same && r.pot !== pkWas.pot ? ' bump' : ''));
    pot.append(el('i'), el('span', '', `Pot ${r.pot}`));
    mid.append(el('p', 'pkInfo', `Hand ${r.handNo}${r.limit ? ' of ' + r.limit : ''} · Blinds ${r.sb}/${r.bb} · ${res ? (res.shown ? 'Showdown' : 'Hand over') : STREETS[r.street]}`), cardRow(r.board, 5, 'board', newBoard), pot);
    felt.append(opps, mid);
    if (at >= 0) {
      const own = el('div', 'mine'), d = pod(me), dealt = r.in.includes(me);
      if (dealt) own.append(cardRow(mine || null, 2, 'hole' + (r.folded[me] ? ' gone' : ''), mine && pkWas.mine !== hk && !res ? 0 : 99));
      own.append(d);
      felt.append(own);
    }
    box.append(felt);
    if (same) {                       // what just happened is heard as well as seen
      const e = fresh[fresh.length - 1];
      if (r.board.length > newBoard) beep([880, 990], 0.035);
      else if (e) beep(e.a === 'fold' ? [196] : e.a === 'check' ? [330, 330] : [1245, 1480], 0.04);
    } else if (dealtNow) beep([880, 990, 1100], 0.03);
    pkSeen = { k: hk, n: r.board.length };
    pkWas = { k: hk, log: r.log.length, pot: r.pot, mine: mine ? hk : pkWas.mine };

    const acts = el('div', 'pkActs');
    const B = (cls, a, text) => { const b = el('button', cls, text); b.type = 'button'; b.dataset.a = a; return b; };
    if (myTurn) {
      const L = pkLimits(r), may = pokerCanRaise(r, me), row = el('div', 'pkBtns');
      if (may && L.max > L.min) {
        const size = el('div', 'pkSize'), sl = el('input');
        for (const [f, label] of [['min', 'Min'], ['0.5', '½ pot'], ['1', 'Pot'], ['max', 'All in']]) { const b = el('button', '', label); b.type = 'button'; b.dataset.pre = f; size.append(b); }
        sl.type = 'range'; sl.id = 'pkSlide'; sl.min = L.min; sl.max = L.min + Math.ceil((L.max - L.min) / 5) * 5; sl.step = 5; sl.value = pkAmt.n;
        sl.setAttribute('aria-label', 'Size of your bet or raise');
        size.append(sl);
        acts.append(size);
      }
      if (L.toCall > 0) row.append(B('ghost', 'fold', 'Fold'));
      row.append(L.toCall > 0 ? B('alt', 'call', L.toCall >= r.stack[me] ? `All in ${L.toCall}` : `Call ${L.toCall}`) : B('alt', 'check', 'Check'));
      if (may) { const go = B('', 'raise', pkAmt.n === L.max ? `All in ${pkAmt.n}` : r.cur ? `Raise to ${pkAmt.n}` : `Bet ${pkAmt.n}`); go.id = 'pkGo'; row.append(go); }
      acts.append(row);
    } else if (res && !r.over && playing) { const b = B('', 'deal', 'Deal the next hand'); b.disabled = !can; acts.append(b); }
    else acts.append(el('p', 'pkLog', r.log.slice(-3).map(e => `${who(e.p)} ${e.p === me ? pkSay(e).replace(/^(\w+?)s\b/, '$1').replace('and is all', 'and are all') : pkSay(e)}`).join(' · ')));
    box.append(acts);
  });
}

const bySuitRank = (a, b) => b % 13 - a % 13 || a - b;
let lrWas = { k: '', log: 0 };
function renderLiars(r, can) {
  const box = $('liarsPanel'), playing = inRound(me), mine = playing ? myCards(r) : null, myTurn = can && r.phase === 'bid' && r.turn === me, res = r.res, b = r.bid;
  const key = `${handKey(r)}:${b ? b.n + '-' + b.k : ''}:${r.turn}`;
  if (lrPick.key !== key) {                      // start from the smallest bid that beats the one on the table
    const lo = r.wild ? 1 : 0, m = !b ? { n: 1, k: lo } : b.k < 12 ? { n: b.n, k: b.k + 1 } : { n: Math.min(r.cards, b.n + 1), k: lo };
    lrPick = { key, n: m.n, k: m.k };
  }
  paint(box, JSON.stringify([r, mine, myTurn, can, lrPick, S.seats, me]), () => {
    const hk = handKey(r), same = lrWas.k === hk, news = same ? r.log.slice(lrWas.log) : [], said = news[news.length - 1];
    const pod = p => {
      const dealt = r.in.includes(p), last = r.log.filter(e => e.p === p).pop();
      const tag = !dealt ? 'out' : res ? (res.winner === p ? `+${(res.pay || 0) + res.pot}` : res.loser === p ? `−${res.pay}` : '') : r.turn === p ? (p === me ? 'your turn' : 'thinking') : !last ? '' : last.a === 'bid' ? `bid ${last.n} × ${RANKS[last.k]}` : last.a === 'pass' ? 'passed' : '';
      return podOf(p, { active: isActive(r, p) && seatOf(p) && seatOf(p).on, dim: !dealt, won: !!res && res.winner === p, acted: !!said && said.p === p, score: r.chips[p], tag });
    };
    const shown = !!(res && res.shown), at = shown ? -1 : r.players.indexOf(me), felt = el('div', 'felt lr' + (shown ? ' show' : '')), opps = el('div', 'opps');
    const dealMine = !!mine && lrWas.mine !== hk && !res;
    for (const p of (at < 0 ? r.players : [...r.players.slice(at + 1), ...r.players.slice(0, at)])) opps.append(pod(p));
    opps.dataset.n = opps.children.length;
    const mid = el('div', 'mid');
    if (!shown) mid.append(el('p', 'pkInfo', `Round ${r.handNo} · ${r.cards} cards in play${r.wild ? ' · twos wild' : ''}${r.pot ? ` · pot ${r.pot}` : ''}`));
    if (shown) mid.append(el('p', 'pkInfo', `The bid was at least ${bidText(b)}`));
    else if (b) mid.append(el('p', 'lrBid' + (said && said.a === 'bid' ? ' new' : ''), `At least ${bidText(b)}`), el('p', 'lrBy', `${b.p === me ? 'you say' : nameOf(b.p) + ' says'}`));
    else mid.append(el('p', 'lrBid none', 'No bid yet'));
    if (res && res.shown) {                      // a call: every hand face up, the counted cards lit
      const all = el('div', 'lrShow');
      for (const p of r.in) { const row = el('div', 'lrRow ' + cOf(p)); row.append(el('span', '', who(p)), cardRow(res.shown[p].slice().sort(bySuitRank), 5, 'mini', same ? 0 : 99, c => liarsHit(r, c, b.k))); all.append(row); }
      mid.append(all, el('p', 'pkPot', `${res.count} ${rankWord(b.k, res.count)} · ${res.ok ? 'true' : 'bluff'}`));
    }
    felt.append(opps, mid);
    if (at >= 0) {
      const own = el('div', 'mine');
      if (mine) own.append(cardRow(mine.slice().sort(bySuitRank), mine.length, 'hole', dealMine ? 0 : 99, b ? c => liarsHit(r, c, b.k) : null));
      own.append(pod(me)); felt.append(own);
    }
    box.append(felt);
    if (said) beep(said.a === 'bid' ? [660, 880] : said.a === 'pass' ? [330] : [523, 392, 523], 0.05); else if (dealMine) beep([880, 990, 1100], 0.03);
    lrWas = { k: hk, log: r.log.length, mine: mine ? hk : lrWas.mine };

    const acts = el('div', 'pkActs');
    const B = (cls, a, text) => { const x = el('button', cls, text); x.type = 'button'; x.dataset.a = a; return x; };
    if (myTurn) {
      const pickRow = el('div', 'lrPick'), step = el('div', 'lrStep'), ranks = el('div', 'lrRanks all');
      const minus = el('button', '', '−'), plus = el('button', '', '+');
      minus.type = plus.type = 'button'; minus.dataset.step = -1; plus.dataset.step = 1; minus.setAttribute('aria-label', 'One fewer'); plus.setAttribute('aria-label', 'One more');
      step.append(minus, el('b', '', String(lrPick.n)), plus);
      for (let k = 0; k < 13; k++) { const x = el('button', k === lrPick.k ? 'on' : '', RANKS[k]); x.type = 'button'; x.dataset.k = k; x.disabled = r.wild && k === 0; x.setAttribute('aria-label', plural(k)); x.setAttribute('aria-pressed', String(k === lrPick.k)); ranks.append(x); }
      pickRow.append(step, ranks);
      const row = el('div', 'pkBtns');
      if (b) { row.append(B('ghost', 'call', 'Call')); const ps = B('alt', 'pass', 'Pass −1'); ps.disabled = r.chips[me] < 2; row.append(ps); }
      const go = B('', 'bid', `Bid ${lrPick.n} ${rankWord(lrPick.k, lrPick.n)}`); go.disabled = !liarsOk(r, lrPick.n, lrPick.k);
      row.append(go);
      acts.append(pickRow, row);
    } else if (res && !r.over && playing) { const x = B('', 'deal', 'Deal the next round'); x.disabled = !can; acts.append(x); }
    else acts.append(el('p', 'pkLog', r.log.slice(-3).map(e => `${who(e.p)} ${e.p === me ? (e.a === 'bid' ? 'bid ' + bidText(e) : e.a === 'pass' ? 'pass' : 'call') : e.a === 'bid' ? 'bids ' + bidText(e) : e.a === 'pass' ? 'passes' : 'calls'}`).join(' · ')));
    box.append(acts);
  });
}

// A hand fanned out by rank, so a dozen cards still fit: cards of one rank overlap and show their corners.
function handGroups(cards, lit) {
  const row = el('div', 'cards groups');
  for (const k of [...new Set(cards.map(c => c % 13))].sort((x, y) => y - x)) {
    const g = cardRow(cards.filter(c => c % 13 === k).sort((x, y) => x - y), cards.filter(c => c % 13 === k).length, 'grp' + (k === lit ? ' lit' : ''));
    row.append(g);
  }
  return row;
}
let stWas = { k: '', log: 0 };
function renderSets(r, can) {
  const box = $('setsPanel'), playing = inRound(me), mine = playing ? myCards(r) : null, myTurn = can && r.turn === me && !!mine, a = r.ask;
  const key = `${handKey(r)}:${r.turn}:${a ? a.stage : 0}`, foes = r.players.filter(p => p !== me && r.count[p] > 0);
  if (stPick.key !== key) stPick = { key, to: foes.includes(stPick.to) ? stPick.to : foes.length === 1 ? foes[0] : null, k: null, s: [] };
  paint(box, JSON.stringify([r, mine, myTurn, can, stPick, S.seats, me]), () => {
    const hk = r.turnId, same = stWas.k === hk, news = same ? r.log.length - stWas.log : 0, said = news > 0 ? r.log[r.log.length - 1] : null;
    const felt = el('div', 'felt st'), opps = el('div', 'opps');
    for (const p of r.players) opps.append(podOf(p, { active: isActive(r, p) && seatOf(p) && seatOf(p).on, won: r.over && r.winners.includes(p), acted: !!said && said.p === p, score: r.pts[p],
      tag: `${r.count[p]} ${r.count[p] === 1 ? 'card' : 'cards'}${a && a.to === p ? ' · asked' : ''}` }));
    opps.dataset.n = opps.children.length;
    const mid = el('div', 'mid');                // everything said so far: the whole game is in here
    mid.append(el('p', 'pkInfo', `First to ${r.goal} sets · ${r.stock} in the stock`));
    const log = el('ol', 'stLog' + (said ? ' new' : ''));
    for (const e of r.log.slice(-7)) log.append(el('li', (e.q === 'set' ? 'set ' : e.q === 'draw' ? 'draw ' : e.yes ? 'yes ' : 'no ') + cOf(e.p), setsLine(e)));
    if (!log.children.length) log.append(el('li', 'draw', 'Nobody has asked anything yet.'));
    mid.append(log);
    felt.append(opps, mid);
    if (mine) { const own = el('div', 'mine'); own.append(handGroups(mine, a && r.turn === me ? a.k : stPick.k)); felt.append(own); }
    box.append(felt);
    if (said) beep(said.q === 'set' ? [659, 880, 1047] : said.q === 'draw' ? [330] : said.yes ? [660, 880] : [392, 330], 0.05);
    stWas = { k: hk, log: r.log.length };

    const acts = el('div', 'pkActs' + (r.players.length > 2 ? ' who' : ''));
    if (myTurn && !a) {
      if (foes.length > 1) { const who2 = el('div', 'stWho'); who2.append(el('span', '', 'Ask')); for (const p of foes) { const x = el('button', (p === stPick.to ? 'on ' : '') + cOf(p), nameOf(p)); x.type = 'button'; x.dataset.to = p; x.setAttribute('aria-pressed', String(p === stPick.to)); who2.append(x); } acts.append(who2); }
      const ranks = el('div', 'lrRanks');
      for (const k of [...new Set(mine.map(c => c % 13))].sort((x, y) => y - x)) { const x = el('button', k === stPick.k ? 'on' : '', RANKS[k]); x.type = 'button'; x.dataset.k = k; x.setAttribute('aria-label', plural(k)); x.setAttribute('aria-pressed', String(k === stPick.k)); ranks.append(x); }
      const go = el('button', '', stPick.to !== null && stPick.k !== null ? `Ask ${nameOf(stPick.to)} for ${plural(stPick.k)}` : 'Pick a rank to ask for');
      go.type = 'button'; go.dataset.a = 'ask'; go.disabled = stPick.to === null || stPick.k === null;
      acts.append(ranks, go);
    } else if (myTurn && a.stage === 2) {
      const row = el('div', 'pkBtns'), max = 4 - mine.filter(c => c % 13 === a.k).length;
      for (let n = 1; n <= max; n++) { const x = el('button', 'alt', String(n)); x.type = 'button'; x.dataset.n = n; row.append(x); }
      acts.append(row);
    } else if (myTurn) {
      const row = el('div', 'pkBtns stSuits');
      for (let x = 0; x < 4; x++) { const bt = el('button', (stPick.s.includes(x) ? 'on' : '') + (x === 1 || x === 2 ? ' red' : ''), SUITS[x]); bt.type = 'button'; bt.dataset.suit = x; bt.disabled = mine.includes(x * 13 + a.k); bt.setAttribute('aria-label', ['spades', 'hearts', 'diamonds', 'clubs'][x]); bt.setAttribute('aria-pressed', String(stPick.s.includes(x))); row.append(bt); }
      const go = el('button', '', stPick.s.length === a.n ? `Say ${suitList(stPick.s.slice().sort())}` : `Pick ${a.n - stPick.s.length} more`);
      go.type = 'button'; go.dataset.a = 'suits'; go.disabled = stPick.s.length !== a.n;
      acts.append(row, go);
    }
    else if (!r.over && r.turn !== me) acts.append(el('p', 'pkWait', `Waiting for ${nameOf(r.turn)}`));
    box.append(acts);
  });
}

const KEY_ROWS = {
  word: ['QWERTYUIOP', 'ASDFGHJKL', '>ZXCVBNM<'],
  eq: ['1234567890', '+-*/=', '><'],
  code: ['12345', '67890', '><'],
  duel: ['12345', '67890', '><'],
};
let lastFormKey = '';
function renderGuess(r) {
  const mode = formMode(), rows = $('rows'), isCode = r.game === 'code', isDuel = r.game === 'duel', T = tries(r.game), playing = inRound(me);
  const key = mode + ':' + r.turnId + (isDuel && r.said ? ':' + r.said.p + r.said.n : '');
  if (key !== lastFormKey) { lastFormKey = key; entry = []; $('gErr').textContent = ''; }

  const tileRow = (cs, marks, cls) => {
    const row = el('div', 'grow' + (cls ? ' ' + cls : ''));
    cs.forEach((ch, i) => row.append(el('span', 'tile' + (marks ? ' m' + marks[i] : ch.c ? ' filled' : '') + (ch.cls ? ' ' + ch.cls : ''), disp(ch.c || ''))));
    return row;
  };
  const plain = text => chars(text).map(c => ({ c }));
  const counts = (marks, small) => {            // bulls and cows: two numbers instead of coloured tiles
    const f = el('span', 'fb' + (small ? ' small' : ''));
    if (marks) f.append(el('i', 'pb', String(marks[0])), el('i', 'pc', String(marks[1])));
    return f;
  };
  const guessRow = gu => { if (!isCode) return tileRow(plain(gu.text), gu.marks); const row = tileRow(plain(gu.text), null); row.append(counts(gu.marks)); return row; };
  if (entry.length > entryMax(r)) entry.length = entryMax(r);
  const entryRow = () => { const row = tileRow(Array.from({ length: r.len }, (_, i) => ({ c: entry[i], cls: i === entry.length ? 'cur' : '' })), null, 'entry'); if (isCode && r.phase === 'guessing') row.append(counts(null)); return row; };
  const blankRow = () => tileRow(Array.from({ length: r.len }, () => ({})), null);

  // word length is agreed before anyone locks in
  const locked = r.players.some(p => r.ready[p]);
  $('lenPick').hidden = !(r.game === 'word' && r.phase === 'setting');
  paint($('lenBtns'), `${r.len}:${locked}:${playing}`, box => {
    for (let n = WORD_MIN; n <= WORD_MAX; n++) {
      const b = el('button', n === r.len ? 'on' : '', String(n));
      b.type = 'button'; b.dataset.len = n; b.disabled = locked || !playing;
      b.setAttribute('aria-label', `${n} letters`);
      box.append(b);
    }
  });
  $('lenNote').textContent = locked ? 'locked' : 'anyone playing can change it';

  const mb = playing ? r.boards[me] : null;
  $('myWrap').hidden = !playing && r.phase !== 'countdown';
  $('myWrap').style.setProperty('--len', r.len + (isCode && r.phase !== 'setting' ? 1.7 : 0));
  $('guessPanel').style.setProperty('--rows', isDuel && playing && r.phase !== 'setting' ? 3.4 : playing && r.phase !== 'setting' ? Math.max(isCode ? r.boards[me].guesses.length + 1 : T, 1) : 1);
  rows.textContent = '';
  let label = '';
  if (r.phase === 'countdown') rows.append(el('div', 'count', String(r.count)));
  else if (playing && r.phase === 'setting') {
    label = 'Your secret';
    const mine = r.ready[me] ? mySecretFor(r) : '';
    rows.append(mode === 'secret' ? entryRow() : mine ? tileRow(plain(mine), null) : blankRow());
  } else if (playing && isDuel) {               // the number so far, the digits already tried under each place, then the next guess
    label = `${nameOf(nextP(r, me))}'s number`;
    rows.append(tileRow(mb.found.map(c => ({ c: c || '?', cls: c ? 'm2' : 'unk' })), null, 'known'));
    const tr = el('div', 'grow tried'); mb.tried.forEach((t, i) => tr.append(el('span', 'tr', mb.found[i] ? '' : chars(t).join(' ')))); rows.append(tr);
    if (mode === 'guess') { let k = 0; rows.append(tileRow(mb.found.map(c => (c ? { c, cls: 'm2 lock' } : { c: entry[k], cls: k++ === entry.length ? 'cur' : '' })), null, 'entry')); }
  } else if (playing) {
    label = 'Your guesses';
    // bulls and cows has 10 tries, so only the rows in use are shown
    const total = r.phase !== 'guessing' ? mb.guesses.length : isCode ? mb.guesses.length + (mode === 'guess' ? 1 : 0) : T;
    for (let k = 0; k < total; k++) {
      const gu = mb.guesses[k];
      rows.append(gu ? guessRow(gu) : k === mb.guesses.length && mode === 'guess' ? entryRow() : blankRow());
    }
  }
  $('entryLabel').textContent = label;
  $('entryLabel').hidden = !label;
  $('boards').classList.toggle('stack', isDuel);

  // everyone else's progress: colours or counts only
  const opps = $('opps'), showOpp = r.phase === 'guessing' || r.phase === 'over';
  opps.textContent = '';
  let any = !!mb && mb.guesses.length > 0;
  if (showOpp) for (const p of r.players) {
    if (p === me) continue;
    const ob = r.boards[p], t = nextP(r, p), box = el('div', 'opp ' + cOf(p));
    box.append(el('p', 'lbl', r.players.length === 2 && playing ? nameOf(p) : `${nameOf(p)} → ${t === me ? 'you' : nameOf(t)}`));
    if (isDuel) {                                  // my own number, with the digits this player has uncovered so far
      const mine = t === me && playing ? chars(mySecretFor(r)) : [], row = el('div', mine.length ? 'drow' : 'mrow');
      if (mine.length) box.firstChild.textContent = r.players.length === 2 ? 'Your number' : `Yours · ${nameOf(p)}`;
      ob.found.forEach((c, i) => row.append(mine.length ? el('span', 'dt' + (c ? ' m2' : ''), mine[i]) : el('span', 'mt' + (c ? ' m2' : ''))));
      box.append(row); opps.append(box); continue;
    }
    for (let k = 0; k < (isCode ? ob.guesses.length : T); k++) {
      const gu = ob.guesses[k], row = el('div', 'mrow');
      if (isCode) row.append(el('span', 'mnum', `${k + 1}.`), counts(gu.marks, true));
      else for (let i = 0; i < r.len; i++) row.append(el('span', 'mt' + (gu ? ' m' + gu.marks[i] : '')));
      box.append(row);
    }
    if (isCode && !ob.guesses.length) box.append(el('div', 'mnum', 'no guesses yet'));
    any = any || ob.guesses.length > 0;
    opps.append(box);
  }
  $('legend').hidden = isCode || isDuel || !any;
  $('legendCode').hidden = !isCode || !any;

  // on-screen keys, coloured by what the guesses have shown so far
  const best = {};
  if (mode === 'guess' && !isCode && !isDuel) for (const gu of mb.guesses) chars(gu.text).forEach((ch, i) => { best[ch] = Math.max(best[ch] ?? -1, gu.marks[i]); });
  const keys = $('keys');
  keys.hidden = !mode;
  paint(keys, mode ? r.game + mode + JSON.stringify(best) : '', () => {
    if (mode) for (const line of KEY_ROWS[r.game]) {
      const row = el('div', 'krow');
      for (const k of line) {
        const special = k === '>' ? 'enter' : k === '<' ? 'back' : null;
        const b = el('button', special ? 'wide' + (special === 'enter' ? ' go' : '') : best[k] !== undefined ? 'm' + best[k] : '',
          special === 'enter' ? (mode === 'secret' ? 'Lock in' : 'Guess') : special === 'back' ? '⌫' : disp(k));
        b.type = 'button'; b.dataset.k = special || k;
        if (special === 'back') b.setAttribute('aria-label', 'Delete');
        row.append(b);
      }
      keys.append(row);
    }
  });
}

// A 10 by 10 grid of buttons.
function seaGrid(box, clsOf, active) {
  const cls = Array.from({ length: SEA_N * SEA_N }, (_, i) => clsOf(i).trim());
  box.classList.toggle('live', active);
  paint(box, cls.join(',') + active, () => {
    cls.forEach((c, i) => box.append(btn(c, i, `${String.fromCharCode(65 + i % SEA_N)}${Math.floor(i / SEA_N) + 1}${c ? ', ' + c.replace(/own|c\d|last|ghost|ship/g, '').trim() : ''}`)));
  });
}
// How the waters of `owner` look to someone who only knows the shots fired at them.
function seaTargetCls(r, owner, shooter) {
  const fired = new Map(r.shots[shooter].map(x => [x.i, x.hit])), sunk = new Set(r.sunk[shooter].flat());
  const shown = new Set(r.over && Array.isArray(r.fleets[owner]) ? r.fleets[owner] : []);
  return i => (fired.has(i) ? (fired.get(i) ? ' hit' : ' miss') : shown.has(i) ? ' ship ghost ' + cOf(owner) : '')
    + (sunk.has(i) ? ' sunk' : '') + (r.last && r.last.by === shooter && r.last.i === i ? ' last' : '');
}

function renderSea(r, can) {
  const playing = inRound(me), placing = r.phase === 'placing';
  $('seaWrap').classList.toggle('watch', !playing);
  if (!playing) {                                // watching: both grids as their attackers see them
    const [a, b] = r.players;
    $('seaA').hidden = $('seaB').hidden = placing;
    $('seaB').classList.remove('small');
    $('seaBtns').hidden = $('seaEdit').hidden = true;
    $('seaLegend').hidden = placing;
    $('seaErr').textContent = '';
    $('seaALabel').textContent = `${nameOf(b)}'s waters`;
    $('seaBLabel').textContent = `${nameOf(a)}'s waters`;
    if (!placing) { seaGrid($('seaTarget'), seaTargetCls(r, b, a), false); seaGrid($('seaOwn'), seaTargetCls(r, a, b), false); }
    return;
  }
  const opp = nextP(r, me);
  if (!fleet || fleet.turnId !== r.turnId) fleet = { turnId: r.turnId, ships: randomFleet(), sel: null };
  const editing = placing && !r.ready[me] && can;
  $('seaA').hidden = placing;
  $('seaB').hidden = false;
  $('seaB').classList.toggle('small', !placing);
  $('seaBtns').hidden = !editing;
  $('seaEdit').hidden = !editing;
  $('seaLegend').hidden = placing;
  if (editing) {
    paint($('seaTray'), JSON.stringify([fleet.ships.map(s => [s.on !== false, s.h]), fleet.sel, cOf(me)]), tray => {
      fleet.ships.forEach((s, k) => {
        const chip = el('button', 'chipShip ' + cOf(me) + (k === fleet.sel ? ' sel' : '') + (s.on === false ? '' : ' placed'));
        chip.type = 'button'; chip.dataset.k = k;
        chip.setAttribute('aria-label', `Ship of ${s.len} squares, ${s.on === false ? 'not placed' : 'placed'}`);
        for (let n = 0; n < s.len; n++) chip.append(el('i'));
        tray.append(chip);
      });
    });
    const sel = fleet.sel === null ? null : fleet.ships[fleet.sel], left = fleet.ships.filter(s => s.on === false).length;
    $('turnBtn').textContent = sel ? `Turn ship: now ${sel.h ? 'across' : 'down'}` : 'Turn ship';
    $('turnBtn').disabled = !sel;
    $('readyBtn').disabled = left > 0;
    $('trayNote').textContent = left ? `${left} ${left === 1 ? 'ship' : 'ships'} left to place: pick one, then tap a square.` : 'All ships placed. Tap a ship to move or turn it.';
  } else $('seaErr').textContent = '';
  $('seaALabel').textContent = `${nameOf(opp)}'s waters`;
  $('seaBLabel').textContent = 'Your fleet';

  const mine = new Map();
  fleet.ships.forEach((s, k) => shipCells(s).forEach(c => mine.set(c, k)));
  const incoming = new Map(r.shots[opp].map(x => [x.i, x.hit])), lost = new Set(r.sunk[opp].flat());
  seaGrid($('seaOwn'), i => (mine.has(i) ? ' ship ' + cOf(me) + (editing && mine.get(i) === fleet.sel ? ' sel' : '') : '')
    + (incoming.has(i) ? (incoming.get(i) ? ' hit' : ' miss') : '') + (lost.has(i) ? ' sunk' : '')
    + (r.last && r.last.by === opp && r.last.i === i ? ' last' : ''), editing);
  if (!placing) seaGrid($('seaTarget'), seaTargetCls(r, opp, me), can && r.phase === 'firing' && r.turn === me);
}

function renderChat(fresh) {
  const log = $('chatLog');
  log.textContent = '';
  if (!chatLog.length) log.append(el('p', 'empty', 'No messages yet.'));
  document.body.classList.toggle('nochat', !chatLog.length);
  for (const m of chatLog) {
    const p = el('p', 'c' + m.c + (m.from === me ? ' me' : ''));
    p.append(el('b', '', m.from === me ? 'You' : m.name), document.createTextNode(m.text));
    log.append(p);
  }
  log.scrollTop = log.scrollHeight;
  if (fresh && fresh.from !== me && sideIsDrawer() && !(document.body.classList.contains('side-open') && $('side').dataset.tab === 'chat')) {
    unread++;                                    // the chat is tucked away on a small screen
    $('chatBadge').textContent = String(unread); $('chatBadge').hidden = false;
    toast(`${fresh.name}: ${fresh.text}`);
  }
}

let noticeFn = null;
function notice(text, label, fn) {
  $('noticeText').textContent = text;
  $('noticeBtn').textContent = label || '';
  $('noticeBtn').hidden = !label;
  noticeFn = fn || null;
  $('notice').hidden = false;
}
function hideNotice() { $('notice').hidden = true; }
$('noticeBtn').addEventListener('click', () => { const fn = noticeFn; hideNotice(); if (fn) fn(); });
