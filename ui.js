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
function btn(cls, i, label, text) {
  const b = el('button', cls, text);
  b.type = 'button'; b.dataset.i = i;
  if (label) b.setAttribute('aria-label', label);
  return b;
}

function toast(text) {
  const p = el('p', '', text), box = $('toasts');
  box.append(p);
  while (box.children.length > 3) box.firstChild.remove();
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

let colourTheme = 'light', colourPalette = 'forest', typeStyle = 'rounded';
function applyAppearance() {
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
  if (!r || r.over || !r.players.includes(p) || isLive(r)) return false;
  if (r.kind === 'guess') return r.phase === 'setting' ? !r.ready[p] : r.phase === 'guessing' && !r.boards[p].done;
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
$('seats').addEventListener('click', e => { if (e.target.closest('.empty')) openInvite(); });

/* choosing a game and its mode */
let setupGame = null;
const lastMode = {}, lastGoal = {};
const goalFor = (g, m) => { const G = (modeOf(g, m) || {}).goal; return G ? (goalOk(G, lastGoal[g + m]) ? lastGoal[g + m] : G.def) : undefined; };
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
  $('goalPick').hidden = !GL;
  if (GL) {
    $('goalLabel').textContent = `${GL.label} (${GL.unit})`;
    const gi = $('goalInput'), own = !GL.values.includes(goal);
    gi.min = GL.min; gi.max = GL.max; gi.placeholder = `${GL.min}–${GL.max}`;
    gi.classList.toggle('on', own);
    if (document.activeElement !== gi) gi.value = own ? goal : '';
    paint($('goalBtns'), g + cur + goal, box => { for (const v of GL.values) { const b = el('button', v === goal ? 'on' : '', String(v)); b.type = 'button'; b.dataset.goal = v; b.setAttribute('aria-pressed', String(v === goal)); box.append(b); } });
  }
  $('setupHelp').textContent = helpOf(g, cur);
  $('startBtn').textContent = on.length < 2 ? 'Invite a friend' : 'Start';
}
function chooseGame(g) {
  if (!g || !GAMES[g] || !S) return;
  setupGame = g; renderSetup(); openDlg($('setup'));
}
$('gallery').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) chooseGame(b.dataset.game);
});
$('surpriseBtn').addEventListener('click', () => {
  if (!S) return;
  const pool = Object.keys(GAMES).filter(g => (!soloMode || SOLO_GAMES.includes(g)) && (homeFilter === 'all' || GAME_META[g].groups.includes(homeFilter)));
  chooseGame(pool[rnd(pool.length)]);
});
$('modes').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !setupGame) return;
  lastMode[setupGame] = b.dataset.mode;
  renderSetup();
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
  act({ t: 'pick', game: setupGame, mode: mid, goal: goalFor(setupGame, mid) });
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
  if (r.phase === 'guessing' && !r.boards[me].done) return 'guess';
  return null;
}
function showErr(text) {
  $('gErr').textContent = text;
  if (text) {
    const row = document.querySelector('#rows .grow.entry');
    if (row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }
  }
}
function typeChar(ch) {
  const r = S && S.r;
  if (!formMode() || entry.length >= r.len) return;
  if (!(r.game === 'word' ? /^[A-Z]$/ : r.game === 'code' ? /^[0-9]$/ : /^[0-9+\-*\/=]$/).test(ch)) return;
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
  const r = S.r, typed = entry.join('');
  if (entry.length !== r.len) return showErr(`Fill all ${r.len} boxes first.`);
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
  eq: '<path class="i-sa" d="M7 24h13M13.500 17.500v13"/><path class="i-sb" d="M28 20h13M28 28h13"/>',
  code: '<circle class="i-fh" cx="15" cy="24" r="10"/><circle class="i-fc" cx="33" cy="24" r="10"/><text class="i-ft" x="15" y="29" text-anchor="middle">2</text><text class="i-ft" x="33" y="29" text-anchor="middle">1</text>',
  trail: '<path class="i-sa" d="M6 38h14V22h10"/><circle class="i-fa" cx="30" cy="22" r="4.2"/><path class="i-sb" d="M30 10h12v22h-8"/><circle class="i-fb" cx="34" cy="32" r="4.2"/>',
  skyway: '<path class="i-fb" d="M4 34l10-5 10 5-10 5z"/><path class="i-fc" d="M22 24l9-4.500 9 4.500-9 4.500z"/><path class="i-fd" d="M30 13l7-3.500 7 3.500-7 3.500z"/><rect class="i-fa" x="10" y="17" width="8" height="11" rx="2"/><rect class="i-fi" x="11" y="10" width="6" height="6" rx="1.500"/>',
  circuit: '<path class="i-sg" d="M10 14h22a8 8 0 0 1 0 16h-6a4 4 0 0 0 0 8h12" fill="none"/><rect class="i-fa" x="6" y="9" width="14" height="9" rx="3"/><rect class="i-fc" x="26" y="33" width="14" height="9" rx="3"/>',
  race: '<path class="i-sg" d="M4 40h40"/><rect class="i-fa" x="8" y="20" width="12" height="15" rx="5"/><path class="i-sa" d="M11 35v4M17 35v4"/><path class="i-sb" d="M32 40V27M41 40V27M30 29h13"/><path class="i-fc" d="M30 5l-6 9h4l-2 8 8-10h-4z"/>',
  sea: '<path class="i-fa" d="M9 26h30l-5 9H14z"/><path class="i-si" d="M24 10v16"/><path class="i-fc" d="M26 11l9 11h-9z"/><path class="i-sb" d="M4 40c3-3 6-3 9 0s6 3 9 0 6-3 9 0 6 3 9 0"/>',
};

const GAME_META = {
  holdem: { groups: ['main', 'cards'], time: '15–40 min', vibe: 'Deep' },
  liars: { groups: ['main', 'cards'], time: '10–20 min', vibe: 'New' },
  sets: { groups: ['main', 'cards'], time: '10–25 min', vibe: 'New' },
  ttt: { groups: ['classics'], time: '2–8 min', vibe: 'Classic' },
  five: { groups: ['main'], time: '10–25 min', vibe: 'Deep' },
  four: { groups: ['classics'], time: '5–12 min', vibe: 'Tactical' },
  rev: { groups: ['main'], time: '10–20 min', vibe: 'Tactical' },
  dots: { groups: ['classics'], time: '8–20 min', vibe: 'Sneaky' },
  pairs: { groups: ['classics'], time: '5–10 min', vibe: 'Memory' },
  dice: { groups: ['classics'], time: '3–10 min', vibe: 'Lucky' },
  gridlock: { groups: ['main'], time: '4–12 min', vibe: 'Tactical' },
  word: { groups: ['puzzle'], time: '5–12 min', vibe: 'Words' },
  eq: { groups: ['puzzle'], time: '5–12 min', vibe: 'Numbers' },
  code: { groups: ['puzzle'], time: '4–10 min', vibe: 'Logic' },
  sea: { groups: ['main'], time: '15–30 min', vibe: 'Hidden' },
  trail: { groups: ['arcade'], time: '3–8 min', vibe: 'Live' },
  circuit: { groups: ['main', 'arcade'], time: '3–8 min', vibe: 'New' },
  skyway: { groups: ['main', 'arcade'], time: '3–10 min', vibe: '3D' },
  race: { groups: ['arcade'], time: '2–5 min', vibe: 'Live' },
};
const FILTERS = [['all', 'All games'], ['main', 'Main table'], ['classics', 'Quick classics'], ['puzzle', 'Puzzles'], ['arcade', 'Arcade']];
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
  paint($('gameFilters'), homeFilter, box => {
    for (const [id, label] of FILTERS) {
      const b = el('button', id === homeFilter ? 'on' : '', label);
      b.type = 'button'; b.dataset.filter = id; b.setAttribute('aria-pressed', String(id === homeFilter)); box.append(b);
    }
  });
  const q = homeQuery.trim().toLowerCase();
  const shown = Object.keys(GAMES).filter(g => (!soloMode || SOLO_GAMES.includes(g)) && (homeFilter === 'all' || GAME_META[g].groups.includes(homeFilter))
    && (!q || `${GAMES[g].label} ${GAMES[g].blurb} ${GAME_META[g].vibe} ${GAME_META[g].groups.join(' ')}`.toLowerCase().includes(q)));
  if (homeFilter === 'all' && !q) shown.sort((a, b) => (a === FEATURED ? -1 : b === FEATURED ? 1 : 0));
  $('gameCount').textContent = `${shown.length} ${shown.length === 1 ? 'game' : 'games'}`;
  $('galleryEmpty').hidden = shown.length > 0;
  $('galleryEmpty').textContent = q ? `No games match “${homeQuery.trim()}”.` : 'No games in this group yet.';
  paint($('gallery'), `${on}:${homeFilter}:${q}`, box => {
    shown.forEach((g, k) => {
      const G = GAMES[g], b = el('button', 'tile-g'), n = (G.modes || []).length;
      b.type = 'button'; b.dataset.game = g;
      b.style.setProperty('--tc', G.hue);
      b.style.animationDelay = k * 30 + 'ms';
      if (GAME_META[g].vibe === 'New') b.classList.add('new');
      if (g === FEATURED && homeFilter === 'all' && !q) b.classList.add('featured');
      const note = on > G.max ? `${G.max} play, ${on - G.max} watch` : G.max === 2 ? '2 players' : '2–4 players';
      const foot = el('span', 'tags');
      foot.append(el('em', '', note));
      foot.append(el('em', 'm', GAME_META[g].time));
      if (n > 1) foot.append(el('em', 'm', `${n} modes`));
      b.append(iconOf(g), el('b', '', G.label), el('small', '', G.blurb), foot);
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
    case 'board': return join(r.gravity ? '' : MARKS[r.players.indexOf(s.id)] + (r.pts ? ` ${r.pts[s.id]} of ${r.goal}` : ''), turn);
    case 'rev': case 'dots': case 'pairs': { const n = tally(r, s.id), u = GAMES[r.game].unit; return join(`${n} ${n === 1 ? u.replace(/e?s$/, '') : u}`, turn); }
    case 'dice': return join(`${r.score[s.id]} of ${r.target}`, turn);
    case 'gridlock': return join(r.out[s.id] ? 'trapped' : 'still moving', turn);
    case 'liars': return join(r.chips[s.id] > 0 || r.in.includes(s.id) ? `${r.chips[s.id]} chips` : 'out of chips', turn);
    case 'sets': return join(`${r.pts[s.id]} of ${r.goal} sets · ${r.count[s.id]} cards`, turn);
    case 'holdem': return join(r.stack[s.id] > 0 || r.in.includes(s.id) ? `${r.stack[s.id]} chips` : 'out of chips', turn);
    case 'nest': { const n = countOf(r.won, s.id); return join(`${MARKS[r.players.indexOf(s.id)]} ${n} ${n === 1 ? 'board' : 'boards'}`, turn); }
    case 'guess': {
      const b = r.boards[s.id];
      if (r.phase === 'setting') return r.ready[s.id] ? 'ready' : 'picking…';
      if (r.phase === 'countdown') return 'ready';
      return b.done ? (b.solved ? `solved in ${b.guesses.length}` : 'out of tries') : `try ${b.guesses.length + 1} of ${tries(r.game)}`;
    }
    default: return r.phase === 'placing' ? (r.ready[s.id] ? 'ready' : 'placing…') : `sunk ${r.sunk[s.id].length} of ${SHIPS.length}`;
  }
}
const winsOf = id => Object.keys(GAMES).reduce((n, g) => n + (S.scores[g].w[id] || 0), 0);

function renderSeats() {
  const r = S.r, box = $('seats');
  const data = S.seats.map(s => [s.id, s.name, s.c, s.on, winsOf(s.id), seatSub(r, s), isActive(r, s.id) && s.on, !!r && r.over && r.winners.includes(s.id)]);
  paint(box, JSON.stringify([data, me]), () => {
    for (const [id, name, c, on, wins, sub, active, won] of data) {
      const d = el('div', `seat c${c}${active ? ' active' : ''}${on ? '' : ' off'}${won ? ' won' : ''}${id === me ? ' me' : ''}`);
      const w = el('div', 'who');
      w.append(el('b', '', name + (id === me ? ' (you)' : '')), el('span', '', sub));
      d.append(el('span', 'av', chars(name)[0].toUpperCase()), w, el('span', 'n', String(wins)));
      d.dataset.seat = id;
      box.append(d);
    }
    if (!soloMode && S.seats.length < MAX_SEATS) { const b = el('button', 'seat empty', '+ Invite'); b.type = 'button'; box.append(b); }
  });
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
  if (r) renderRound(r); else { liveStop(); renderHome(on); }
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
    case 'dice': {
      if (r.over) return overSt(r, r.players.map(p => `${who(p)} ${r.score[p]}`).join(' · ') + ' points', 'race', 'Play again');
      const n = r.note, said = !n ? '' : n.lost !== undefined ? `${who(n.by)} rolled a 1 and lost ${n.lost} points.` : `${who(n.by)} banked ${n.banked} points.`;
      return turnSt(r, 'Your turn: roll or bank', r.pot ? `${r.pot} points at risk. Roll again, or bank them.` : said || 'Roll the die to start your turn.',
        r.pot ? `${nameOf(r.turn)} has ${r.pot} points at risk.` : said || `${nameOf(r.turn)} is about to roll.`);
    }
    case 'gridlock': {
      const trapped = r.players.filter(p => r.out[p]).map(who);
      if (r.over) return overSt(r, 'The board closed in until only one player had an escape.', 'round', 'Play again');
      return turnSt(r, 'Your turn: move to a glowing square', 'The tile you leave will burn out. Keep an escape route open.',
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
    detail: said + (toCall > 0 ? `Pot ${r.pot}: a call pays off if you win more than ${Math.round(toCall / (r.pot + toCall) * 100)}% of the time.` : `The pot is ${r.pot}.`) };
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
  const a = r.ask, p = r.turn, last = r.log.filter(e => e.q !== 'draw').pop(), said = last ? setsLine(last) + '. ' : '';
  if (p !== me) return { status: a ? `${nameOf(p)} is questioning ${a.to === me ? 'you' : nameOf(a.to)} about ${plural(a.k)}` : `${nameOf(p)} is choosing who to ask`, detail: said + score, tone: '' };
  if (!a) return { status: 'Your turn: ask someone for a rank you hold', tone: 'mine', detail: said + 'Three right answers in a row and the cards are yours.' };
  if (a.stage === 2) return { status: `${nameOf(a.to)} has ${plural(a.k)}. How many?`, tone: 'mine', detail: 'A wrong number ends your turn.' };
  return { status: `Right, ${a.n}. Which ${a.n === 1 ? 'suit' : 'suits'}?`, tone: 'mine', detail: `Name the ${a.n === 1 ? 'suit' : `${a.n} suits`} of ${nameOf(a.to)}'s ${rankWord(a.k, a.n)} to take ${a.n === 1 ? 'it' : 'them'}.` };
}

function guessStatus(r) {
  const thing = { word: 'word', eq: 'equation', code: 'code' }[r.game], T = tries(r.game), playing = inRound(me);
  const tgt = playing ? nextP(r, me) : null, from = playing ? prevP(r, me) : null;
  if (r.phase === 'setting') {
    const left = r.players.filter(p => !r.ready[p]), done = r.players.filter(p => r.ready[p] && p !== me);
    if (playing && !r.ready[me]) return { status: `Pick a secret ${thing} for ${nameOf(from)}`, tone: 'mine',
      detail: (r.game === 'word' ? `A real English word of ${r.len} letters.` : r.game === 'code' ? 'Four different digits, like 4071.' : 'A true equation of exactly 8 characters, like 12+35=47.')
        + (done.length ? ` ${listNames(done)} ${done.length > 1 ? 'are' : 'is'} ready.` : ' Everyone picks at the same time.') };
    return { status: `Waiting for ${listNames(left)} to pick`, detail: playing ? `Your secret is ${dispText(mySecretFor(r))}.` : '', tone: '' };
  }
  if (r.phase === 'countdown') return { status: 'Get ready…', tone: '', detail: playing ? `Guess ${nameOf(tgt)}'s ${thing} before ${r.players.length > 2 ? 'the others finish' : nameOf(from) + ' guesses yours'}.` : '' };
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

function renderRound(r) {
  const away = awayIn(r), playing = inRound(me), can = canPlay(r), watchers = S.seats.filter(s => s.on && !r.players.includes(s.id)).length;
  const md = modeOf(r.game, r.mode);
  $('gameTitle').textContent = GAMES[r.game].label + (md && md.id !== 'classic' ? ' · ' + md.label : '');
  $('gameMeta').textContent = r.players.map(nameOf).join(r.players.length === 2 ? ' vs ' : ' · ') + (watchers ? ` · ${watchers} watching` : '');
  $('arena').dataset.kind = r.kind;
  $('arena').classList.toggle('pan', isPan(r));
  $('panBar').hidden = !isPan(r);
  if (r.pts) {                                 // a line was scored: say so
    const tot = r.players.reduce((n, p) => n + r.pts[p], 0), key = `${r.turnId}:${tot}`;
    if (ptsSeen.startsWith(r.turnId + ':') && key !== ptsSeen && tot > Number(ptsSeen.split(':')[1]) && !r.over) { const by = prevP(r, r.turn); toast(`${by === me ? 'You' : nameOf(by)} scored a line: ${r.pts[by]} of ${r.goal}`); beep(by === me ? [659, 880, 1047] : [440, 392]); }
    ptsSeen = key;
  }
  $('board').hidden = r.kind !== 'board';
  $('nest').hidden = r.kind !== 'nest';
  $('tgrid').hidden = !['rev', 'dots', 'pairs', 'gridlock'].includes(r.kind);
  $('dicePanel').hidden = r.kind !== 'dice';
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
  $('undoBtn').hidden = r.over || r.undo !== me || !playing;
  const bk = r.back ? `${r.turnId}:${r.back.n}` : '';
  if (bk && bk !== backSeen && r.back.by !== me) toast(`${nameOf(r.back.by)} took back a move`);
  backSeen = bk;
  $('nextBtn').hidden = !st.next;
  $('nextBtn').textContent = st.next || '';
  $('restartBtn').hidden = r.over;
}

const isPan = r => r.kind === 'board' && (!!r.grow || r.cols > 15);
let cellPx = 30, panSeen = { id: null, cols: 0, last: -1 };
function boardCell(r, c, i, win, going) {
  return [own(c) + (win.has(i) ? ' win' : '') + (i === r.last ? ' last' : '') + (going.has(i) ? ' going' : ''),
    `Row ${Math.floor(i / r.cols) + 1}, column ${i % r.cols + 1}, ${c === -1 ? 'empty' : nameOf(c)}`, r.gravity || c === -1 ? '' : MARKS[r.players.indexOf(c)]];
}
function renderBoard(r, can) {
  const board = $('board'), live = can && r.turn === me, dim = !r.over && awayIn(r).length > 0, pan = isPan(r);
  board.style.setProperty('--n', r.cols);
  board.style.setProperty('--ar', r.cols / r.rows);
  board.style.setProperty('--cell', cellPx + 'px');
  const going = new Set(r.queue && !r.over ? r.players.filter(p => r.queue[p].length === 3).map(p => r.queue[p][0]) : []);
  const sig = JSON.stringify([r.turnId, r.cells, r.line, r.last, live, dim, S.seats.map(s => s.c)]), shape = `${r.turnId}:${r.cols}:${r.rows}`;
  if (board.dataset.sig !== sig) {
    board.dataset.sig = sig;
    board.className = (r.cols > 10 ? 'big' : '') + (pan ? ' pan' : '') + (r.gravity ? ' drop' : '') + (live ? ' myturn' : '') + (dim ? ' dim' : '');
    const win = new Set(r.line), kids = board.children;
    if (board.dataset.shape === shape && kids.length === r.cells.length) {       // same board: only touch what changed
      r.cells.forEach((c, i) => {
        const [cls, label, txt] = boardCell(r, c, i, win, going), b = kids[i];
        if (b.className !== cls) { b.className = cls; b.setAttribute('aria-label', label); }
        if (r.gravity && i === r.last) b.style.setProperty('--fall', Math.floor(i / r.cols) + 1);
        if (b.textContent !== txt) b.textContent = txt;
      });
    } else {
      board.dataset.shape = shape;
      const frag = document.createDocumentFragment();
      r.cells.forEach((c, i) => { const [cls, label, txt] = boardCell(r, c, i, win, going); frag.append(btn(cls, i, label, txt)); });
      board.textContent = ''; board.append(frag);
    }
  }
  if (pan) keepView(r);
}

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

/* open boards: keep the view steady when the board grows, and bring a move you cannot see into view */
function cellBox(i, n) { const s = $('board').clientWidth / n, b = $('board'); return { x: b.offsetLeft + (i % n) * s, y: b.offsetTop + Math.floor(i / n) * s, s }; }
function showCell(i, n, smooth) {
  const a = $('arena'), c = cellBox(i, n);
  a.scrollTo({ left: c.x + c.s / 2 - a.clientWidth / 2, top: c.y + c.s / 2 - a.clientHeight / 2, behavior: smooth ? 'smooth' : 'auto' });
}
function keepView(r) {
  const a = $('arena'), n = r.cols, id = r.turnId;
  if (panSeen.id !== id) showCell(r.last >= 0 ? r.last : Math.floor(n * n / 2), n, false);
  else {
    if (panSeen.cols !== n) { const d = (n - panSeen.cols) / 2 * ($('board').clientWidth / n); a.scrollLeft += d; a.scrollTop += d; }
    if (r.last >= 0 && r.last !== panSeen.last) {
      const c = cellBox(r.last, n), m = c.s * 1.5;
      if (c.x < a.scrollLeft + m || c.y < a.scrollTop + m || c.x + c.s > a.scrollLeft + a.clientWidth - m || c.y + c.s > a.scrollTop + a.clientHeight - m) showCell(r.last, n, true);
    }
  }
  panSeen = { id, cols: n, last: r.last };
}
function zoomBy(step) {
  const r = S && S.r, a = $('arena');
  if (!r || !isPan(r)) return;
  const old = $('board').clientWidth / r.cols, next = Math.max(18, Math.min(52, cellPx + step));
  if (next === cellPx) return;
  const b = $('board'), fx = (a.scrollLeft + a.clientWidth / 2 - b.offsetLeft) / old, fy = (a.scrollTop + a.clientHeight / 2 - b.offsetTop) / old;   // the cell at the centre stays there
  cellPx = next;
  b.style.setProperty('--cell', cellPx + 'px');
  a.scrollLeft = b.offsetLeft + fx * cellPx - a.clientWidth / 2; a.scrollTop = b.offsetTop + fy * cellPx - a.clientHeight / 2;
}
$('zoomIn').addEventListener('click', () => zoomBy(6));
$('zoomOut').addEventListener('click', () => zoomBy(-6));
$('findLast').addEventListener('click', () => { const r = S && S.r; if (r && isPan(r)) showCell(r.last >= 0 ? r.last : Math.floor(r.cells.length / 2), r.cols, true); });
$('arena').addEventListener('wheel', e => { if ((e.ctrlKey || e.metaKey) && S && S.r && isPan(S.r)) { e.preventDefault(); zoomBy(e.deltaY < 0 ? 3 : -3); } }, { passive: false });
{ // drag with the mouse to move around; a drag never places a mark
  const a = $('arena');
  let drag = null;
  a.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0 && a.classList.contains('pan')) drag = { x: e.clientX, y: e.clientY, l: a.scrollLeft, t: a.scrollTop, moved: false }; });
  addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true; a.classList.add('dragging');
    a.scrollLeft = drag.l - dx; a.scrollTop = drag.t - dy;
  });
  addEventListener('pointerup', () => {
    if (drag && drag.moved) { const stop = e => { e.stopPropagation(); e.preventDefault(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, { capture: true }), 0); }
    drag = null; a.classList.remove('dragging');
  });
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
function renderDice(r, can) {
  const die = $('die'), mine = can && r.turn === me;
  paint(die, `${r.turnId}:${r.rolls}:${r.die}`, () => {
    const on = new Set(PIPS[r.die] || []);
    for (let k = 0; k < 9; k++) die.append(el('i', on.has(k) ? 'on' : ''));
    die.className = (r.die === 1 ? 'one' : '');
    die.setAttribute('aria-label', r.die ? `The die shows ${r.die}` : 'The die has not been rolled');
    if (r.rolls) { void die.offsetWidth; die.classList.add('rolling'); }
  });
  $('pot').textContent = String(r.pot);
  $('diceBtns').hidden = !inRound(me) || r.over;
  $('rollBtn').disabled = !mine;
  $('bankBtn').disabled = !mine || r.pot === 0;
  $('bankBtn').textContent = r.pot && mine ? `Bank ${r.pot}` : 'Bank';
  paint($('race'), JSON.stringify([r.score, r.pot, r.turn, r.over, S.seats]), box => {
    for (const p of r.players) {
      const lane = el('div', 'lane ' + cOf(p)), bar = el('div', 'bar'), done = el('i'), risk = el('u');
      const pct = v => Math.min(100, v / r.target * 100);
      done.style.width = pct(r.score[p]) + '%';
      risk.style.left = pct(r.score[p]) + '%';
      risk.style.width = (p === r.turn && !r.over ? Math.min(100 - pct(r.score[p]), pct(r.pot)) : 0) + '%';
      bar.append(done, risk);
      lane.append(el('span', '', nameOf(p)), bar, el('b', '', String(r.score[p])));
      box.append(lane);
    }
  });
}

/* hold'em */
const cap = t => t[0].toUpperCase() + t.slice(1);
const STREETS = ['Pre-flop', 'Flop', 'Turn', 'River'];
let pkSeen = { k: '', n: 0 };   // how many shared cards were already on the table, so only new ones are dealt in
// A row of n cards: faces where known, empty places on the board (cards is an array), backs for a hidden hand (cards is null).
function cardRow(cards, n, cls, fresh = 99, mark = null) {
  const row = el('div', 'cards' + (cls ? ' ' + cls : ''));
  for (let k = 0; k < n; k++) {
    const c = cards ? cards[k] : undefined;
    if (c === undefined) { row.append(el('span', 'pcard ' + (cards ? 'slot' : 'back'))); continue; }
    const su = Math.floor(c / 13), card = el('span', 'pcard' + (su === 1 || su === 2 ? ' red' : '') + (k >= fresh ? ' new' : '') + (mark && mark(c) ? ' hit' : ''));
    card.append(el('b', '', RANKS[c % 13]), el('i', '', SUITS[su]));
    card.setAttribute('aria-label', `${RANKS[c % 13]} of ${['spades', 'hearts', 'diamonds', 'clubs'][su]}`);
    row.append(card);
  }
  return row;
}
function renderPoker(r, can) {
  const box = $('pokerPanel'), playing = inRound(me), mine = playing ? myCards(r) : null, myTurn = can && r.phase === 'bet' && r.turn === me, res = r.res;
  const key = `${handKey(r)}:${r.street}:${r.cur}:${r.turn}`;
  if (pkAmt.k !== key) pkAmt = { k: key, n: myTurn ? pkLimits(r).min : 0 };
  paint(box, JSON.stringify([r, mine, myTurn, can, S.seats, me]), () => {
    // the table: stacks, bets, the dealer button and what each player last did
    const seats = el('div', 'pkSeats' + (myTurn ? ' acting' : ''));
    for (const p of r.players) {
      const dealt = r.in.includes(p), last = r.log.filter(e => e.p === p && e.st === r.street).pop(), net = res ? res.net[p] : 0;
      const did = !last ? '' : last.a === 'sb' || last.a === 'bb' ? 'blind' : last.a === 'check' ? 'check' : last.a === 'call' ? 'call' : last.a === 'bet' ? 'bet' : last.a === 'raise' ? 'raise' : '';
      const tag = !dealt ? 'out' : r.folded[p] ? 'folded' : res ? (net > 0 ? `+${net}` : res.shown ? res.kinds[p] : '') : r.allin[p] ? 'all in' : r.turn === p ? 'to act' : did;
      const d = el('div', `pkSeat ${cOf(p)}` + (r.turn === p && !res ? ' turn' : '') + (!dealt || r.folded[p] ? ' dim' : '') + (net > 0 ? ' won' : ''));
      const nm = el('span', 'nm', who(p));
      if (p === r.btn) { const k = el('i', 'dl', 'D'); k.title = 'Dealer button'; nm.append(k); }
      d.append(nm, el('b', '', String(r.stack[p])), el('em', '', tag));
      if (r.bet[p] > 0 && !res) d.append(el('u', '', String(r.bet[p])));
      if (p !== me && dealt && !r.folded[p]) d.append(cardRow(res && res.shown ? res.shown[p] : null, 2, 'mini'));
      seats.append(d);
    }
    box.append(seats);

    // the shared cards and the pot, with my own two cards beside them
    const centre = el('div', 'pkCentre'), table = el('div', 'pkTable');
    table.append(el('p', 'pkInfo', `Hand ${r.handNo}${r.limit ? ' of ' + r.limit : ''} · Blinds ${r.sb}/${r.bb} · ${res ? (res.shown ? 'Showdown' : 'Hand over') : STREETS[r.street]}`),
      cardRow(r.board, 5, 'board', pkSeen.k === handKey(r) ? pkSeen.n : 0), el('p', 'pkPot', `Pot ${r.pot}`));
    pkSeen = { k: handKey(r), n: r.board.length };
    if (playing && r.in.includes(me)) {
      const own = el('div', 'pkMine' + (r.folded[me] ? ' dim' : ''));
      own.append(el('p', 'pkInfo', 'Your cards'), cardRow(mine || null, 2), el('p', 'pkHave', mine && r.board.length >= 3 ? cap(evalHand(mine.concat(r.board)).name) : r.folded[me] ? 'Folded' : ''));
      centre.append(own);
    }
    centre.append(table);
    box.append(centre);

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
    if (acts.children.length) box.append(acts);

    const said = r.log.slice(-4).map(e => `${nameOf(e.p)} ${pkSay(e)}`);
    if (said.length) box.append(el('p', 'pkLog', said.join(' · ')));
  });
}

const bySuitRank = (a, b) => b % 13 - a % 13 || a - b;
function renderLiars(r, can) {
  const box = $('liarsPanel'), playing = inRound(me), mine = playing ? myCards(r) : null, myTurn = can && r.phase === 'bid' && r.turn === me, res = r.res, b = r.bid;
  const key = `${handKey(r)}:${b ? b.n + '-' + b.k : ''}:${r.turn}`;
  if (lrPick.key !== key) {                      // start from the smallest bid that beats the one on the table
    const lo = r.wild ? 1 : 0, m = !b ? { n: 1, k: lo } : b.k < 12 ? { n: b.n, k: b.k + 1 } : { n: Math.min(r.cards, b.n + 1), k: lo };
    lrPick = { key, n: m.n, k: m.k };
  }
  paint(box, JSON.stringify([r, mine, myTurn, can, lrPick, S.seats, me]), () => {
    const seats = el('div', 'pkSeats');
    for (const p of r.players) {
      const dealt = r.in.includes(p), last = r.log.filter(e => e.p === p).pop();
      const tag = !dealt ? 'out' : res ? (res.winner === p ? `+${(res.pay || 0) + res.pot}` : res.loser === p ? `−${res.pay}` : '') : r.turn === p ? 'to act' : !last ? '' : last.a === 'bid' ? `bid ${last.n} × ${RANKS[last.k]}` : last.a === 'pass' ? 'passed' : '';
      const d = el('div', `pkSeat ${cOf(p)}` + (r.turn === p && !res ? ' turn' : '') + (!dealt ? ' dim' : '') + (res && res.winner === p ? ' won' : ''));
      d.append(el('span', 'nm', who(p)), el('b', '', String(r.chips[p])), el('em', '', tag));
      seats.append(d);
    }
    box.append(seats);

    const table = el('div', 'pkTable lrTable');
    table.append(el('p', 'pkInfo', `Round ${r.handNo} · ${r.cards} cards in play${r.wild ? ' · twos wild' : ''}${r.pot ? ` · pot ${r.pot}` : ''}`));
    if (b) table.append(el('p', 'lrBid', `At least ${bidText(b)}`), el('p', 'lrBy', `${b.p === me ? 'you say' : nameOf(b.p) + ' says'}`));
    else table.append(el('p', 'lrBid none', 'No bid yet'));
    if (res && res.shown) {                      // a call: every hand face up, the counted cards lit
      const all = el('div', 'lrShow');
      for (const p of r.in) { const row = el('div', 'lrRow ' + cOf(p)); row.append(el('span', '', who(p)), cardRow(res.shown[p].slice().sort(bySuitRank), 5, 'mini', 99, c => liarsHit(r, c, b.k))); all.append(row); }
      table.append(all, el('p', 'pkPot', `${res.count} ${rankWord(b.k, res.count)} · ${res.ok ? 'true' : 'bluff'}`));
    }
    box.append(table);

    if (mine && !(res && res.shown)) { const own = el('div', 'lrMine'); own.append(el('p', 'pkInfo', 'Your cards'), cardRow(mine.slice().sort(bySuitRank), mine.length, '', 99, b ? c => liarsHit(r, c, b.k) : null)); box.append(own); }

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
    if (acts.children.length) box.append(acts);
    const said = r.log.slice(-5).map(e => `${nameOf(e.p)} ${e.a === 'bid' ? 'bids ' + bidText(e) : e.a === 'pass' ? 'passes' : 'calls'}`);
    if (said.length) box.append(el('p', 'pkLog', said.join(' · ')));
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
function renderSets(r, can) {
  const box = $('setsPanel'), playing = inRound(me), mine = playing ? myCards(r) : null, myTurn = can && r.turn === me && !!mine, a = r.ask;
  const key = `${handKey(r)}:${r.turn}:${a ? a.stage : 0}`, foes = r.players.filter(p => p !== me && r.count[p] > 0);
  if (stPick.key !== key) stPick = { key, to: foes.includes(stPick.to) ? stPick.to : foes.length === 1 ? foes[0] : null, k: null, s: [] };
  paint(box, JSON.stringify([r, mine, myTurn, can, stPick, S.seats, me]), () => {
    const seats = el('div', 'pkSeats');
    for (const p of r.players) {
      const d = el('div', `pkSeat ${cOf(p)}` + (r.turn === p && !r.over ? ' turn' : '') + (r.over && r.winners.includes(p) ? ' won' : ''));
      d.append(el('span', 'nm', who(p)), el('b', '', '★'.repeat(r.pts[p]) || '–'), el('em', '', `${r.count[p]} ${r.count[p] === 1 ? 'card' : 'cards'}${a && a.to === p ? ' · asked' : ''}`));
      seats.append(d);
    }
    box.append(seats);

    const table = el('div', 'pkTable stTable');                // everything said so far: the whole game is in here
    table.append(el('p', 'pkInfo', `First to ${r.goal} sets · ${r.stock} in the stock`));
    const said = el('ol', 'stLog');
    for (const e of r.log.slice(-7)) said.append(el('li', (e.q === 'set' ? 'set ' : e.q === 'draw' ? 'draw ' : e.yes ? 'yes ' : 'no ') + cOf(e.p), setsLine(e)));
    if (!said.children.length) said.append(el('li', 'draw', 'Nobody has asked anything yet.'));
    table.append(said);
    box.append(table);

    if (mine) { const own = el('div', 'lrMine'); own.append(el('p', 'pkInfo', 'Your cards'), handGroups(mine, a && r.turn === me ? a.k : stPick.k)); box.append(own); }

    const acts = el('div', 'pkActs');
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
    if (acts.children.length) box.append(acts);
  });
}

const KEY_ROWS = {
  word: ['QWERTYUIOP', 'ASDFGHJKL', '>ZXCVBNM<'],
  eq: ['1234567890', '+-*/=', '><'],
  code: ['12345', '67890', '><'],
};
let lastFormKey = '';
function renderGuess(r) {
  const mode = formMode(), rows = $('rows'), isCode = r.game === 'code', T = tries(r.game), playing = inRound(me);
  const key = mode + ':' + r.turnId;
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
  if (entry.length > r.len) entry.length = r.len;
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
  $('guessPanel').style.setProperty('--rows', playing && r.phase !== 'setting' ? Math.max(isCode ? r.boards[me].guesses.length + 1 : T, 1) : 1);
  rows.textContent = '';
  let label = '';
  if (r.phase === 'countdown') rows.append(el('div', 'count', String(r.count)));
  else if (playing && r.phase === 'setting') {
    label = 'Your secret';
    const mine = r.ready[me] ? mySecretFor(r) : '';
    rows.append(mode === 'secret' ? entryRow() : mine ? tileRow(plain(mine), null) : blankRow());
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

  // everyone else's progress: colours or counts only
  const opps = $('opps'), showOpp = r.phase === 'guessing' || r.phase === 'over';
  opps.textContent = '';
  let any = !!mb && mb.guesses.length > 0;
  if (showOpp) for (const p of r.players) {
    if (p === me) continue;
    const ob = r.boards[p], t = nextP(r, p), box = el('div', 'opp ' + cOf(p));
    box.append(el('p', 'lbl', r.players.length === 2 && playing ? `${nameOf(p)}'s guesses` : `${nameOf(p)} → ${t === me ? 'you' : nameOf(t)}`));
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
  $('legend').hidden = isCode || !any;
  $('legendCode').hidden = !isCode || !any;

  // on-screen keys, coloured by what the guesses have shown so far
  const best = {};
  if (mode === 'guess' && !isCode) for (const gu of mb.guesses) chars(gu.text).forEach((ch, i) => { best[ch] = Math.max(best[ch] ?? -1, gu.marks[i]); });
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
