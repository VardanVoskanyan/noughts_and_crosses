'use strict';
/* Room state and the referee. The host's browser owns the state `S`; everyone else mirrors it. */

/* ---------- constants ---------- */
const MAX_TRIES = 6, EQ_LEN = 8, WORD_MIN = 4, WORD_MAX = 8, NAME_MAX = 20, CHAT_MAX = 300, CHAT_KEEP = 100, HISTORY_KEEP = 60, MAX_SEATS = 4;
const PEER_PREFIX = 'xo-room-';
const VERSION = 17;      // the same number as ?v= in index.html: players on different versions cannot share a room
const MARKS = ['✕', '○', '△', '□'];
const SEA_N = 10, SHIPS = [5, 4, 3, 3, 2], FLEET_CELLS = 17;
const PAIRS_SHOW_MS = 1400, GROW_START = 21, GROW_PAD = 5, GROW_MAX = 61;
const PAIR_FACES = ['🍎', '🚀', '🌙', '⭐', '🎈', '🐟', '🌵', '🎲', '🔑', '🍄', '🎧', '⚓', '🍋', '🦋', '🎁'];

// max: how many can play one round. With more people in the room, the others watch and the seats rotate.
const GAMES = {
  ttt:   { label: 'Noughts & crosses', kind: 'board', max: 2, hue: 'var(--p0)', blurb: 'Three in a line on a 3 by 3 board.',
           help: 'Take turns placing your mark. The first to get three in a line (across, down or diagonal) wins the round. The starter alternates each round.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: '3 by 3, three in a line.' },
             { id: 'nested', label: 'Nested', blurb: 'Nine boards in one. Your move decides where the other player goes next.', kind: 'nest',
               help: 'The big board is made of nine small boards. Your mark\'s position inside a small board decides which small board the other player must play in next: play in the top-right square and they go to the top-right board. If that board is already decided, they may play anywhere. Win a small board with three in a line; win the round with three small boards in a line. If nobody manages that, whoever won more small boards wins.' },
             { id: 'fade', label: 'Vanishing', blurb: 'Three marks each. Place a fourth and your oldest disappears.',
               help: 'Classic rules on a 3 by 3 board, but each player can only have three marks down. When you place a fourth, your oldest mark disappears (it is shown faded when it is next to go). There are no draws: play until someone gets three in a line.' },
             { id: 'big', label: 'Big', blurb: '5 by 5, four in a line.',
               help: 'Take turns placing your mark on a 5 by 5 board. The first to get four in a line (across, down or diagonal) wins the round.' },
           ] },
  five:  { label: 'Five in a row', kind: 'board', max: 4, hue: 'var(--p1)', blurb: 'Line up five on a big 15 by 15 board.',
           help: 'Take turns placing your mark on the 15 by 15 board. The first to get five in a line (across, down or diagonal) wins the round. With three or four players, everyone blocks everyone.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: '15 by 15 board.' },
             { id: 'large', label: 'Large', blurb: '23 by 23: more room for long plans.',
               help: 'Take turns placing your mark on a 23 by 23 board. The first to get five in a line (across, down or diagonal) wins the round. On a small screen you can scroll around the board.' },
             { id: 'points', label: 'Keep going', blurb: 'Open board. A five scores a point and play carries on to the number of lines you choose.', open: true,
               goal: { label: 'Play to', unit: 'lines', values: [1, 3, 5, 10], def: 3, min: 1, max: 50 },
               help: 'Nobody wins on the first five. Every line of five (across, down or diagonal) scores a point and play carries on until someone reaches the number of lines you chose. Making a scored line longer does not score again, but its marks can be part of a new line in another direction. The board is open: it grows whenever play gets near an edge. Drag or scroll to move around, and use the buttons in the corner to zoom or jump to the last move.' },
             { id: 'endless', label: 'Endless', blurb: 'Open board that grows whenever play gets near an edge. First five wins.', open: true,
               help: 'The board is open: whenever a mark is placed near an edge it grows on every side, so you can never be cornered. The first to get five in a line wins. Drag or scroll to move around, and use the buttons in the corner to zoom or jump to the last move.' },
           ] },
  four:  { label: 'Four in a row', kind: 'board', max: 4, hue: 'var(--accent)', blurb: 'Drop discs, connect four.',
           help: 'Take turns dropping a disc into a column; it falls to the lowest free space. The first to get four in a line (across, down or diagonal) wins the round. With three or four players the board is 9 by 7.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: 'Four in a line.' },
             { id: 'wide', label: 'Long line', blurb: '10 by 8 board, five in a line.',
               help: 'Take turns dropping a disc into a column of the 10 by 8 board; it falls to the lowest free space. The first to get five in a line (across, down or diagonal) wins the round.' },
           ] },
  rev:   { label: 'Reversi', kind: 'rev', max: 2, unit: 'discs', hue: 'var(--hit)', blurb: 'Trap discs to flip them.',
           help: 'Take turns placing a disc on the 8 by 8 board. A move must trap one or more straight lines of the other player\'s discs between the new disc and another of yours; the trapped discs become yours. Legal squares are marked. If you have no legal move, your turn is skipped. When neither player can move, whoever has more discs wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: '8 by 8 board.' }, { id: 'small', label: 'Quick', blurb: '6 by 6 board, a faster game.' }] },
  dots:  { label: 'Dots & boxes', kind: 'dots', max: 4, unit: 'boxes', hue: 'var(--p2)', blurb: 'Close boxes one line at a time.',
           help: 'Take turns drawing one line between two neighbouring dots. If your line closes the fourth side of a box, the box is yours and you draw again. When every box is taken, whoever has most wins. With three or four players the grid is larger.',
           modes: [{ id: 'classic', label: 'Classic', blurb: '25 boxes, or 36 with three or four players.' }, { id: 'small', label: 'Small', blurb: '16 boxes, over in a few minutes.' }, { id: 'large', label: 'Large', blurb: '64 boxes, long chains and big swings.' }] },
  pairs: { label: 'Memory pairs', kind: 'pairs', max: 4, unit: 'pairs', hue: 'var(--p3)', blurb: 'Find matching cards.',
           help: 'Cards lie face down, hiding pairs of pictures. On your turn, turn over two cards. If they match you keep the pair and go again; if not, they are turned back and the turn passes. When every pair is found, whoever has most pairs wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: '10 pairs, or 12 with three or four players.' }, { id: 'small', label: 'Small', blurb: '6 pairs.' }, { id: 'large', label: 'Large', blurb: '15 pairs.' }] },
  dice:  { label: 'Dice race', kind: 'dice', max: 4, hue: 'var(--p0)', blurb: 'Roll on or bank? Push your luck.',
           help: 'On your turn, roll the die as often as you like. Each roll adds to this turn\'s points, but a 1 wipes them out and ends your turn. Bank to keep the points and pass the die. The first to reach the target with banked points wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: 'First to 50.' }, { id: 'sprint', label: 'Sprint', blurb: 'First to 30.' }, { id: 'long', label: 'Marathon', blurb: 'First to 100.' }] },
  word:  { label: 'Word guess', kind: 'guess', max: 4, hue: 'var(--hit)', blurb: 'Crack a secret word in 6 tries.',
           help: 'Everyone picks a secret English word of the same length at the same time. After a countdown each player tries to guess the secret of the next player in 6 tries, and every guess must be a real word. After each guess the letters are coloured: green is the right place, amber is in the word but elsewhere, grey is not in the word. Fewest tries wins; with the same number of tries, whoever finished first wins.' },
  eq:    { label: 'Equation guess', kind: 'guess', max: 4, hue: 'var(--p1)', blurb: 'Same idea, with sums.',
           help: 'Everyone picks a secret equation of exactly 8 characters at the same time, such as 12+35=47. It must be true. After a countdown each player tries to guess the next player\'s equation in 6 tries, and every guess must also be a true equation. Colours work as in word guess. Fewest tries wins; with the same number of tries, whoever finished first wins.' },
  code:  { label: 'Bulls & cows', kind: 'guess', max: 4, tries: 10, hue: 'var(--p2)', blurb: 'Break a 4-digit code.',
           help: 'Everyone picks a secret code of 4 different digits at the same time. After a countdown each player tries to crack the next player\'s code in 10 tries. After each guess you see two numbers: green is how many digits are right and in the right place (bulls), amber is how many are right but in the wrong place (cows). Fewest tries wins; with the same number of tries, whoever finished first wins.' },
  sea:   { label: 'Sea battle', kind: 'sea', max: 2, hue: 'var(--accent)', blurb: 'Hide a fleet, sink theirs.',
           help: 'You each place 5 ships (5, 4, 3, 3 and 2 squares) on your own 10 by 10 grid; ships cannot overlap. Then you take turns firing at the other grid. A hit gives you another shot, a miss passes the turn. The first to sink all 5 ships wins.',
           modes: [{ id: 'classic', label: 'Classic', blurb: 'A hit gives you another shot.' },
                   { id: 'single', label: 'One shot each', blurb: 'Turns alternate, hit or miss.',
                     help: 'You each place 5 ships (5, 4, 3, 3 and 2 squares) on your own 10 by 10 grid; ships cannot overlap. Then you take turns firing one shot at the other grid, hit or miss. The first to sink all 5 ships wins.' }] },
  trail: { label: 'Light trails', kind: 'trail', max: 4, hue: 'var(--p1)', blurb: 'Steer, leave a wall of light behind you, outlast the rest.',
           help: 'Everyone moves at once and never stops. You leave a trail behind you, and touching any trail (yours included) or a wall puts you out of the heat. The last one still moving scores a point; if everyone crashes, whoever lasted longest scores. Heats follow one another until someone reaches the number of points you chose. Steer with the arrow keys or WASD. On a phone, swipe in the direction you want to go, or tap the left or right side of the arena to turn that way.',
           modes: [
             { id: 'classic', label: 'Classic', blurb: 'A walled arena.', goal: { label: 'Play to', unit: 'points', values: [3, 5, 10], def: 5, min: 1, max: 50 } },
             { id: 'wrap', label: 'No walls', blurb: 'Leave by one edge and come back on the opposite one.', goal: { label: 'Play to', unit: 'points', values: [3, 5, 10], def: 5, min: 1, max: 50 },
               help: 'Everyone moves at once and never stops. You leave a trail behind you, and touching any trail (yours included) puts you out of the heat. There are no walls: leave by one edge and you come back on the opposite one. The last one still moving scores a point; heats follow one another until someone reaches the number of points you chose. Steer with the arrow keys or WASD. On a phone, swipe in the direction you want to go, or tap the left or right side of the arena to turn that way.' },
           ] },
  race:  { label: 'Obstacle race', kind: 'race', max: 4, hue: 'var(--p2)', blurb: 'Jump, duck and throw traps on the way to the line.',
           help: 'Everyone runs the same course at the same time, and you see the others as faded runners on your own screen. Jump over hurdles and spikes, and duck under hanging barriers: hitting one slows you right down for a moment. Holding duck in the air brings you down faster. Collect ⚡ on the way (you can hold three) and throw one to drop a surprise obstacle in front of the runner just ahead of you, or the one right behind if you lead. Fastest time wins; once the first runner finishes, the rest have 15 seconds. Keys: ↑, W or Space to jump, ↓ or S to duck, E to throw. On a phone use the buttons, or tap the right side of the course to jump and hold the left side to duck.',
           modes: [{ id: 'classic', label: 'Classic', blurb: 'About 40 seconds.' }, { id: 'sprint', label: 'Sprint', blurb: 'About 20 seconds.' }, { id: 'long', label: 'Marathon', blurb: 'About a minute, and it keeps getting faster.' }] },
};
const tries = game => GAMES[game].tries || MAX_TRIES;
const modeOf = (game, id) => (GAMES[game].modes || []).find(m => m.id === id) || (GAMES[game].modes || [])[0] || null;
const goalOk = (G, v) => Number.isInteger(v) && v >= G.min && v <= G.max;
const kindOf = (game, id) => (modeOf(game, id) || {}).kind || GAMES[game].kind;
const helpOf = (game, id) => (modeOf(game, id) || {}).help || GAMES[game].help;

const $ = id => document.getElementById(id);
const chars = s => [...s];
const disp = c => (c === '*' ? '×' : c === '/' ? '÷' : c);
const dispText = s => chars(s).map(disp).join('');
const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const countOf = (a, v) => a.filter(x => x === v).length;
const fill = (players, make) => Object.fromEntries(players.map(p => [p, make(p)]));

/* ---------- rules that need no state ---------- */
// Discs that a move on square i would turn over; empty if the move is not legal.
function revFlips(cells, i, p) {
  if (cells[i] !== -1) return [];
  const REV_N = Math.round(Math.sqrt(cells.length)), r0 = Math.floor(i / REV_N), c0 = i % REV_N, out = [];
  const on = (r, c) => r >= 0 && r < REV_N && c >= 0 && c < REV_N;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1], [0, -1], [-1, 0], [-1, -1], [-1, 1]]) {
    const run = [];
    let r = r0 + dr, c = c0 + dc;
    while (on(r, c) && cells[r * REV_N + c] !== -1 && cells[r * REV_N + c] !== p) { run.push(r * REV_N + c); r += dr; c += dc; }
    if (run.length && on(r, c) && cells[r * REV_N + c] === p) out.push(...run);
  }
  return out;
}
const revMoves = (cells, p) => cells.map((_, i) => i).filter(i => revFlips(cells, i, p).length);

// Dots and boxes with n boxes a side: h[r * n + c] is the line above box (r, c), v[r * (n + 1) + c] the line to its left.
function dotsBoxes(n, k, i) {                    // the one or two boxes a line borders
  const out = [];
  if (k === 'h') { const r = Math.floor(i / n), c = i % n; if (r > 0) out.push((r - 1) * n + c); if (r < n) out.push(r * n + c); }
  else { const r = Math.floor(i / (n + 1)), c = i % (n + 1); if (c > 0) out.push(r * n + c - 1); if (c < n) out.push(r * n + c); }
  return out;
}
function boxFull(t, b) {
  const n = t.n, r = Math.floor(b / n), c = b % n;
  return t.h[r * n + c] !== -1 && t.h[(r + 1) * n + c] !== -1 && t.v[r * (n + 1) + c] !== -1 && t.v[r * (n + 1) + c + 1] !== -1;
}
function shuffledPairs(count) {
  const a = Array.from({ length: count }, (_, i) => i >> 1);
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// A ship with on === false is still in the tray, not on the grid.
const shipCells = s => (s.on === false ? [] : Array.from({ length: s.len }, (_, k) => (s.h ? s.r * SEA_N + s.c + k : (s.r + k) * SEA_N + s.c)));
const fleetCells = ships => ships.flatMap(shipCells);
function shipFits(ships, skip, s) {
  if (s.r < 0 || s.c < 0 || (s.h ? s.c + s.len : s.c + 1) > SEA_N || (s.h ? s.r + 1 : s.r + s.len) > SEA_N) return false;
  const taken = new Set(ships.flatMap((o, k) => (k === skip ? [] : shipCells(o))));
  return shipCells({ ...s, on: true }).every(c => !taken.has(c));
}
function randomFleet() {
  const ships = [];
  for (const len of SHIPS) for (;;) {
    const h = rnd(2) === 0, s = { len, h, r: rnd(h ? SEA_N : SEA_N - len + 1), c: rnd(h ? SEA_N - len + 1 : SEA_N) };
    if (shipFits(ships, -1, s)) { ships.push(s); break; }
  }
  return ships;
}
function resolveShot(ships, shotSet, i) {
  const ship = ships.find(s => shipCells(s).includes(i));
  if (!ship) return { hit: false, sunk: null };
  const cells = shipCells(ship);
  return { hit: true, sunk: cells.every(c => shotSet.has(c)) ? cells : null };
}
const validCells = (a, min, max) => Array.isArray(a) && a.length >= min && a.length <= max
  && a.every(c => Number.isInteger(c) && c >= 0 && c < SEA_N * SEA_N) && new Set(a).size === a.length;

/* ---------- session state ---------- */
let code = null;        // room code from the URL hash
let myName = 'Player';
let me = null;          // my seat id
let isHost = false;
let S = null;           // { seats, game, r (the round), scores, rounds, history }
let mySecret = null;    // { turnId, text }: stays in this browser until the round ends
let fleet = null;       // { turnId, ships, sel }: stays in this browser during a battle
let undo = null;        // host only: { turnId, by, snap }, the round as it was before the last move
const UNDO_KINDS = ['board', 'nest', 'rev', 'dots'];   // games with nothing hidden and no luck
let deck = null;        // host only: where the memory cards are; only turned-over cards are sent
let entry = [];         // characters typed for the current secret or guess
let chatLog = [];
let turnSeq = 0, nextSeat = 0, wordLen = 5;   // host only
let pending = {};       // host only: seat -> guess waiting to be marked by the secret's owner
let pendingShot = null; // host only: { p, i } waiting for the fleet's owner
let versionTold = false;
let waiting = false, waitTimer = 0;           // guest only: a request is on its way to the host

const seatOf = id => (S && S.seats.find(s => s.id === id)) || null;
const isOn = id => { const s = seatOf(id); return !!s && s.on; };
const inRound = id => !!(S && S.r && S.r.players.includes(id));
const nextP = (r, id) => r.players[(r.players.indexOf(id) + 1) % r.players.length];
const prevP = (r, id) => r.players[(r.players.indexOf(id) + r.players.length - 1) % r.players.length];
const awayIn = r => r.players.filter(p => !isOn(p));
const myFleet = () => (fleet && S && S.r && S.r.kind === 'sea' && fleet.turnId === S.r.turnId ? fleet : null);
const mySecretFor = r => (mySecret && mySecret.turnId === r.turnId ? mySecret.text : '');
// What each player has so far in reversi (discs), dots and boxes (boxes) or memory pairs (pairs).
const tally = (r, p) => (r.kind === 'rev' ? countOf(r.cells, p) : r.kind === 'dots' ? countOf(r.boxes, p) : countOf(r.owner, p) / 2);

function initState() {
  const scores = {}, rounds = {};
  for (const g in GAMES) { scores[g] = { w: {}, d: 0 }; rounds[g] = 0; }
  nextSeat = 0;
  S = { seats: [{ id: nextSeat++, name: myName, on: true, c: 0 }], game: null, r: null, scores, rounds, history: [] };
  me = 0;
}

function freshRound(game, players, mode, goal) {
  const n = players.length, kind = kindOf(game, mode);
  const base = { game, mode, kind, players, turnId: ++turnSeq, turn: players[0], over: false, winners: [] };
  switch (kind) {
    case 'board': {
      const [cols, rows, need] = game === 'ttt' ? (mode === 'big' ? [5, 5, 4] : [3, 3, 3])
        : game === 'five' ? (mode === 'large' ? [23, 23, 5] : (modeOf(game, mode) || {}).open ? [GROW_START, GROW_START, 5] : [15, 15, 5])
        : mode === 'wide' ? [10, 8, 5] : n > 2 ? [9, 7, 4] : [7, 6, 4];
      const r = { ...base, cols, rows, need, gravity: game === 'four', cells: Array(cols * rows).fill(-1), line: [], last: -1 };
      if (mode === 'fade') r.queue = fill(players, () => []);     // each player's marks, oldest first
      if ((modeOf(game, mode) || {}).open) r.grow = true;
      if (mode === 'points') { r.pts = fill(players, () => 0); r.used = Array(cols * rows).fill(0); r.goal = goal; }
      return r;
    }
    case 'nest':
      return { ...base, cells: Array(81).fill(-1), won: Array(9).fill(-1), zone: -1, line: [], last: -1 };
    case 'rev': {
      const N = mode === 'small' ? 6 : 8, a = N / 2 - 1, b = N / 2, cells = Array(N * N).fill(-1);
      cells[a * N + a] = cells[b * N + b] = players[1]; cells[a * N + b] = cells[b * N + a] = players[0];
      return { ...base, n: N, cells, last: -1, flipped: [], passed: false };
    }
    case 'dots': {
      const N = mode === 'small' ? 4 : mode === 'large' ? 8 : n > 2 ? 6 : 5;
      return { ...base, n: N, h: Array(N * (N + 1)).fill(-1), v: Array(N * (N + 1)).fill(-1), boxes: Array(N * N).fill(-1), last: null };
    }
    case 'pairs': {
      const count = mode === 'small' ? 12 : mode === 'large' ? 30 : n > 2 ? 24 : 20;
      deck = { turnId: base.turnId, cards: shuffledPairs(count) };
      return { ...base, cols: count === 12 ? 4 : count === 20 ? 5 : 6, faces: Array(count).fill(-1), owner: Array(count).fill(-1), open: [], hold: false };
    }
    case 'dice':
      return { ...base, target: mode === 'sprint' ? 30 : mode === 'long' ? 100 : 50, score: fill(players, () => 0), pot: 0, die: 0, rolls: 0, note: null };
    case 'trail':
      return { ...base, n: TR_N, wrap: mode === 'wrap', goal, pts: fill(players, () => 0), heat: 1, phase: 'count', alive: fill(players, p => isOn(p)), dead: {}, hw: null };
    case 'race':
      return { ...base, seed: rnd(2 ** 31), len: mode === 'sprint' ? 6000 : mode === 'long' ? 18000 : 11000, phase: 'count', fin: {}, dl: false };
    case 'guess':
      return { ...base, phase: 'setting', len: game === 'eq' ? EQ_LEN : game === 'code' ? 4 : wordLen, ready: fill(players, () => false), count: 0,
               boards: fill(players, () => ({ guesses: [], done: false, solved: false, secret: '' })), finished: [] };
    default:
      return { ...base, again: mode !== 'single', phase: 'placing', ready: fill(players, () => false), shots: fill(players, () => []), sunk: fill(players, () => []),
               last: null, fleets: fill(players, () => null) };
  }
}

// Starts a round. Without `keep`, the seats that play and the one that starts rotate from round to round.
function startRound(game, keep, mode, goal) {
  let players = keep;
  mode = (modeOf(game, mode) || {}).id || null;
  const G = (modeOf(game, mode) || {}).goal;
  goal = G ? (goalOk(G, goal) ? goal : G.def) : null;
  if (!players) {
    const on = S.seats.filter(s => s.on).map(s => s.id);
    if (on.length < 2) return false;
    const n = Math.min(GAMES[game].max, on.length), k = S.rounds[game]++;
    players = Array.from({ length: n }, (_, i) => on[(k + i) % on.length]);
  }
  S.game = game; pending = {}; pendingShot = null;
  S.r = freshRound(game, players.slice(), mode, goal);
  if (isLive(S.r)) hostLiveStart(S.r);
  return true;
}

// Ends the round. Everyone tied, or nobody winning, is a draw; otherwise each winner scores.
function finish(winners) {
  const r = S.r, draw = !winners.length || (winners.length === r.players.length && r.players.length > 1);
  r.over = true;
  r.winners = draw ? [] : winners.slice();
  const sc = S.scores[r.game];
  if (draw) sc.d++; else for (const w of r.winners) sc.w[w] = (sc.w[w] || 0) + 1;
  S.history.push({ game: r.game, w: r.winners.map(id => ({ id, name: seatOf(id) ? seatOf(id).name : 'Player' })) });
  if (S.history.length > HISTORY_KEEP) S.history.shift();
}
const finishByTally = r => { const top = Math.max(...r.players.map(p => tally(r, p))); finish(r.players.filter(p => tally(r, p) === top)); };

/* ---------- host: the referee ---------- */
function push() {
  render();
  for (const [sid] of conns) sendTo(sid, { t: 'state', v: VERSION, s: S, you: sid });
}

// Turn-based games: one move by seat `sid`.
// Open boards: when a mark lands near an edge, add room on every side so a line can always run on.
function growBoard(r, at) {
  const n = r.cols, row = Math.floor(at / n), col = at % n, pad = GROW_PAD;
  if (!r.grow || n >= GROW_MAX || (row >= pad && col >= pad && row < n - pad && col < n - pad)) return;
  const cols = n + 2 * pad, map = k => (Math.floor(k / n) + pad) * cols + k % n + pad, cells = Array(cols * cols).fill(-1);
  r.cells.forEach((c, k) => { if (c !== -1) cells[map(k)] = c; });
  if (r.used) { const used = Array(cols * cols).fill(0); r.used.forEach((u, k) => { if (u) used[map(k)] = u; }); r.used = used; }
  r.line = r.line.map(map); r.last = map(at);
  r.cells = cells; r.cols = r.rows = cols;
}

function hostPlay(sid, d) {
  const r = S.r;
  if (!r || r.over || r.turn !== sid || awayIn(r).length || r.kind === 'guess' || r.kind === 'sea' || isLive(r) || !d) return;
  const i = d.i, int = n => Number.isInteger(i) && i >= 0 && i < n, nxt = nextP(r, sid);
  const snap = UNDO_KINDS.includes(r.kind) ? JSON.stringify(r) : null;
  switch (r.kind) {
    case 'board': {
      if (!int(r.cells.length)) return;
      let at = i;
      if (r.gravity) {                           // the disc falls to the lowest free cell of its column
        at = -1;
        for (let row = r.rows - 1; row >= 0; row--) if (r.cells[row * r.cols + i % r.cols] === -1) { at = row * r.cols + i % r.cols; break; }
        if (at < 0) return;
      } else if (r.cells[at] !== -1) return;
      r.cells[at] = sid; r.last = at;
      if (r.queue) { const q = r.queue[sid]; q.push(at); if (q.length > 3) r.cells[q.shift()] = -1; }   // vanishing: the oldest mark goes
      if (r.pts) {                               // keep going: count every new line, end when the marks run out
        [[0, 1], [1, 0], [1, 1], [1, -1]].forEach(([dr, dc], k) => {
          const run = [at], r0 = Math.floor(at / r.cols), c0 = at % r.cols;
          for (const sg of [1, -1]) {
            let y = r0 + dr * sg, x = c0 + dc * sg;
            while (y >= 0 && y < r.rows && x >= 0 && x < r.cols && r.cells[y * r.cols + x] === sid && !(r.used[y * r.cols + x] & 1 << k)) { run.push(y * r.cols + x); y += dr * sg; x += dc * sg; }
          }
          if (run.length >= r.need) { r.pts[sid]++; for (const c of run) { r.used[c] |= 1 << k; if (!r.line.includes(c)) r.line.push(c); } }
        });
        if (r.pts[sid] >= r.goal || r.cells.every(c => c !== -1)) { const top = Math.max(...r.players.map(p => r.pts[p])); finish(top ? r.players.filter(p => r.pts[p] === top) : []); }
        else { r.turn = nxt; growBoard(r, at); }
        break;
      }
      const line = findLine(r.cells, r.cols, r.rows, r.need, at);
      if (line) { r.line = line; finish([sid]); }
      else if (r.cells.every(c => c !== -1)) finish([]);
      else {
        r.turn = nxt; growBoard(r, at);
      }
      break;
    }
    case 'nest': {                                // i = small board * 9 + square inside it
      if (!int(81) || r.cells[i] !== -1) return;
      const b = Math.floor(i / 9), c = i % 9;
      if (r.won[b] !== -1 || (r.zone !== -1 && r.zone !== b)) return;
      r.cells[i] = sid; r.last = i;
      const sub = r.cells.slice(b * 9, b * 9 + 9);
      if (findLine(sub, 3, 3, 3, c)) r.won[b] = sid; else if (sub.every(x => x !== -1)) r.won[b] = -2;   // -2: nobody's
      const line = r.won[b] === sid ? findLine(r.won, 3, 3, 3, b) : null;
      if (line) { r.line = line; r.zone = -1; finish([sid]); }
      else if (r.won.every(w => w !== -1)) { const top = Math.max(...r.players.map(p => countOf(r.won, p))); r.zone = -1; finish(r.players.filter(p => countOf(r.won, p) === top)); }
      else { r.zone = r.won[c] === -1 ? c : -1; r.turn = nxt; }
      break;
    }
    case 'rev': {
      if (!int(r.cells.length)) return;
      const flips = revFlips(r.cells, i, sid);
      if (!flips.length) return;
      r.cells[i] = sid;
      for (const f of flips) r.cells[f] = sid;
      r.last = i; r.flipped = flips; r.passed = false;
      if (revMoves(r.cells, nxt).length) r.turn = nxt;
      else if (revMoves(r.cells, sid).length) r.passed = true;   // the other player has no move: go again
      else finishByTally(r);
      break;
    }
    case 'dots': {
      const k = d.k === 'h' || d.k === 'v' ? d.k : null;
      if (!k || !int(r.h.length) || r[k][i] !== -1) return;
      r[k][i] = sid; r.last = { k, i };
      let got = 0;
      for (const b of dotsBoxes(r.n, k, i)) if (r.boxes[b] === -1 && boxFull(r, b)) { r.boxes[b] = sid; got++; }
      if (r.boxes.every(b => b !== -1)) finishByTally(r);
      else if (!got) r.turn = nxt;
      break;
    }
    case 'pairs': {
      if (!int(r.faces.length) || r.hold || r.faces[i] !== -1 || !deck || deck.turnId !== r.turnId) return;
      r.faces[i] = deck.cards[i]; r.open.push(i);
      if (r.open.length === 2) {
        const [a, b] = r.open;
        if (r.faces[a] === r.faces[b]) {
          r.owner[a] = r.owner[b] = sid; r.open = [];
          if (r.owner.every(o => o !== -1)) finishByTally(r);
        } else {                                 // show both for a moment, then turn them back
          r.hold = true;
          setTimeout(() => {
            if (S.r !== r || !r.hold) return;
            for (const c of r.open) r.faces[c] = -1;
            r.open = []; r.hold = false; r.turn = nxt;
            push();
          }, PAIRS_SHOW_MS);
        }
      }
      break;
    }
    case 'dice': {
      if (d.a === 'roll') {
        const die = 1 + rnd(6);
        r.die = die; r.rolls++;
        if (die === 1) { r.note = { by: sid, lost: r.pot }; r.pot = 0; r.turn = nxt; }
        else { r.pot += die; r.note = null; }
      } else if (d.a === 'bank' && r.pot > 0) {
        r.score[sid] += r.pot; r.note = { by: sid, banked: r.pot }; r.pot = 0;
        if (r.score[sid] >= r.target) finish([sid]); else r.turn = nxt;
      } else return;
      break;
    }
  }
  if (snap && !r.over) { undo = { turnId: r.turnId, by: sid, snap }; r.undo = sid; } else { undo = null; r.undo = null; }
  push();
}

/* guessing games: every player sets a secret, then guesses the secret of the next player in the ring */
function hostSetLen(len) {
  const r = S.r;
  if (!r || r.game !== 'word' || r.phase !== 'setting' || r.players.some(p => r.ready[p])) return;
  if (!Number.isInteger(len) || len < WORD_MIN || len > WORD_MAX) return;
  r.len = wordLen = len;
  push();
}
function hostSecretReady(sid, len) {
  const r = S.r;
  if (!r || r.kind !== 'guess' || r.phase !== 'setting' || !r.players.includes(sid) || r.ready[sid] || len !== r.len || awayIn(r).length) return;
  r.ready[sid] = true;
  if (r.players.every(p => r.ready[p])) {
    r.phase = 'countdown'; r.count = 3;
    const tick = () => {
      if (S.r !== r || r.phase !== 'countdown') return;
      if (--r.count <= 0) r.phase = 'guessing'; else setTimeout(tick, 1000);
      push();
    };
    setTimeout(tick, 1000);
  }
  push();
}
function hostGuess(sid, raw) {
  const r = S.r;
  if (!r || r.kind !== 'guess' || r.phase !== 'guessing' || !r.players.includes(sid) || r.boards[sid].done || pending[sid] || awayIn(r).length) return;
  const text = normSecret(r.game, raw);
  if (!text || chars(text).length !== r.len || (r.game === 'word' && !wordKnown(text))) return;
  const owner = nextP(r, sid);
  if (owner === me) {
    const secret = mySecretFor(r);
    if (!secret) return;
    applyMarks(sid, text, marksFor(r.game, secret, text), secret);
  } else {
    pending[sid] = text;
    sendTo(owner, { t: 'mark', p: sid, text, turnId: r.turnId });
    setTimeout(() => { if (S.r === r && pending[sid] === text) { delete pending[sid]; render(); } }, 6000);
  }
}
function hostMarks(from, d) {
  const r = S.r, p = d.p;
  if (!r || r.kind !== 'guess' || r.phase !== 'guessing' || !r.players.includes(p) || nextP(r, p) !== from) return;
  if (!pending[p] || d.text !== pending[p] || !validMarks(r.game, d.marks, r.len)) return;
  const text = pending[p];
  delete pending[p];
  applyMarks(p, text, d.marks.slice(), d.secret);
}
function applyMarks(p, text, marks, secret) {
  const r = S.r, b = r.boards[p], T = tries(r.game);
  b.guesses.push({ text, marks });
  const solved = isSolved(r.game, marks);
  if (solved || b.guesses.length >= T) {
    b.done = true; b.solved = solved;
    b.secret = solved ? text : normSecret(r.game, secret) || '?';
    r.finished.push(p);
  }
  if (r.players.every(q => r.boards[q].done)) {  // fewest tries wins; a tie goes to whoever finished first
    const solvers = r.finished.filter(q => r.boards[q].solved);
    const best = Math.min(...solvers.map(q => r.boards[q].guesses.length));
    r.phase = 'over';
    finish(solvers.length ? [solvers.find(q => r.boards[q].guesses.length === best)] : []);
  }
  push();
}

/* sea battle: each fleet stays in its owner's browser, which reports hit, miss or sunk */
function hostSeaReady(sid) {
  const r = S.r;
  if (!r || r.kind !== 'sea' || r.phase !== 'placing' || !r.players.includes(sid) || r.ready[sid] || awayIn(r).length) return;
  r.ready[sid] = true;
  if (r.players.every(p => r.ready[p])) r.phase = 'firing';
  push();
}
function hostShot(sid, i) {
  const r = S.r;
  if (!r || r.kind !== 'sea' || r.phase !== 'firing' || r.over || r.turn !== sid || pendingShot || awayIn(r).length) return;
  if (!Number.isInteger(i) || i < 0 || i >= SEA_N * SEA_N || r.shots[sid].some(x => x.i === i)) return;
  const owner = nextP(r, sid);
  if (owner === me) {
    const f = myFleet();
    if (!f) return;
    applyShot(sid, i, resolveShot(f.ships, new Set(r.shots[sid].map(x => x.i)).add(i), i));
  } else {
    const shot = pendingShot = { p: sid, i };
    sendTo(owner, { t: 'shot', i, turnId: r.turnId });
    setTimeout(() => { if (pendingShot === shot) { pendingShot = null; render(); } }, 6000);
  }
}
function hostShotResult(from, d) {
  const r = S.r, s = pendingShot;
  if (!r || r.kind !== 'sea' || r.phase !== 'firing' || !s || d.i !== s.i || nextP(r, s.p) !== from) return;
  pendingShot = null;
  const hit = d.hit === true;
  applyShot(s.p, s.i, { hit, sunk: hit && validCells(d.sunk, 2, 5) && d.sunk.includes(s.i) ? d.sunk.slice() : null });
}
function applyShot(p, i, res) {
  const r = S.r;
  r.shots[p].push({ i, hit: res.hit });
  if (res.sunk) r.sunk[p].push(res.sunk);
  r.last = { by: p, i, hit: res.hit, sunk: !!res.sunk };
  if (r.shots[p].filter(x => x.hit).length >= FLEET_CELLS) {
    r.phase = 'over';
    const f = myFleet();
    if (f && r.players.includes(me)) r.fleets[me] = fleetCells(f.ships);
    finish([p]);
  } else if (!res.hit || !r.again) r.turn = nextP(r, p);
  push();
}
function hostFleet(from, d) {                    // after the battle everyone shows where their ships were
  const r = S.r;
  if (!r || r.kind !== 'sea' || !r.over || !r.players.includes(from) || r.fleets[from] || !validCells(d.cells, FLEET_CELLS, FLEET_CELLS)) return;
  r.fleets[from] = d.cells.slice();
  push();
}

const chatTimes = {};
function hostChat(from, raw) {
  const s = seatOf(from);
  if (!s || typeof raw !== 'string') return;
  const text = raw.slice(0, CHAT_MAX * 2).replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
  if (!text) return;
  if (from !== me) {                             // at most 8 messages in 5 seconds from each player
    const now = Date.now(), t = (chatTimes[from] || []).filter(x => now - x < 5000);
    chatTimes[from] = t;
    if (t.length >= 8) return;
    t.push(now);
  }
  const item = { from, name: s.name, c: s.c, text };
  chatLog.push(item);
  if (chatLog.length > CHAT_KEEP) chatLog.shift();
  renderChat(item);
  broadcast({ t: 'chat', item });
}

// A new connection asks for a seat. Returns the seat id, or null if the room is full.
function hostHello(c, d) {
  const name = cleanName(d.name, 'Friend'), now = Date.now();
  // someone coming back (same name, and their old connection is gone or silent) gets their seat and scores back
  let s = S.seats.find(x => x.id !== me && x.name === name && (!x.on || now - ((conns.get(x.id) || {}).seen || 0) > 2500));
  if (!s) {
    if (S.seats.length >= MAX_SEATS) {
      const gone = S.seats.find(x => !x.on && !inRound(x.id));
      if (!gone) return null;
      S.seats.splice(S.seats.indexOf(gone), 1);
    }
    const used = new Set(S.seats.map(x => x.c));
    s = { id: nextSeat++, name, on: false, c: [0, 1, 2, 3].find(k => !used.has(k)) };
    S.seats.push(s);
  }
  const old = conns.get(s.id);
  conns.set(s.id, { c, seen: now });
  if (old && old.c !== c) { try { old.c.close(); } catch (e) {} }
  s.on = true;
  const r = S.r;                                 // a returning player has lost the secret or the fleet it held
  if (r && !r.over && r.players.includes(s.id) && ((r.kind === 'guess' && (r.phase !== 'setting' || r.ready[s.id])) || (r.kind === 'sea' && (r.phase !== 'placing' || r.ready[s.id])))) startRound(r.game, r.players, r.mode, r.goal);
  dealIn();
  sendTo(s.id, { t: 'chatHistory', items: chatLog });
  push();
  liveSync(s.id);
  return s.id;
}

// Everyone who could play this round: its players, then anyone else present, up to the game's limit.
const widened = r => r.players.concat(S.seats.filter(s => s.on && !r.players.includes(s.id)).map(s => s.id)).slice(0, GAMES[r.game].max);
// If someone arrives before a round has really begun and there is room, deal them in.
function dealIn() {
  const r = S.r;
  if (!r || r.over || roundInProgress() || r.players.some(p => r.ready && r.ready[p])) return;
  const all = widened(r);
  if (all.length > r.players.length) startRound(r.game, all, r.mode, r.goal);
}

function hostSeatLeft(sid) {
  const s = seatOf(sid);
  if (s) s.on = false;
  delete pending[sid];
  if (pendingShot && S.r && (pendingShot.p === sid || nextP(S.r, pendingShot.p) === sid)) pendingShot = null;
  push();
  liveSeatLeft();
}

// Every action, from the host's own taps as well as from the other players, comes through here.
function hostOnData(sid, d) {
  if (!d || typeof d !== 'object' || typeof d.t !== 'string' || !seatOf(sid)) return;
  const r = S.r;
  switch (d.t) {
    case 'pick': if (Object.hasOwn(GAMES, d.game) && startRound(d.game, null, d.mode, d.goal)) push(); break;
    case 'home': if (S.game) { S.game = null; S.r = null; pending = {}; pendingShot = null; push(); } break;
    case 'next': if (r && r.over && startRound(r.game, null, r.mode, r.goal)) push(); break;
    case 'restart': if (r && !r.over) { startRound(r.game, widened(r), r.mode, r.goal); push(); } break;
    case 'play': hostPlay(sid, d); break;
    case 'undo':                                 // take back your last move, until the next move is made
      if (r && !r.over && undo && undo.turnId === r.turnId && undo.by === sid && r.undo === sid) {
        const n = (r.back ? r.back.n : 0) + 1;
        S.r = JSON.parse(undo.snap); S.r.undo = null; S.r.back = { by: sid, n };
        undo = null; push();
      }
      break;
    case 'setLen': hostSetLen(d.len); break;
    case 'secretReady': hostSecretReady(sid, d.len); break;
    case 'guess': hostGuess(sid, d.text); break;
    case 'marks': hostMarks(sid, d); break;
    case 'seaReady': hostSeaReady(sid); break;
    case 'shot': hostShot(sid, d.i); break;
    case 'shotResult': hostShotResult(sid, d); break;
    case 'fleet': hostFleet(sid, d); break;
    case 'chat': hostChat(sid, d.text); break;
    case 'lv': hostLive(sid, d); break;
  }
}

/* ---------- everyone else: mirror the host ---------- */
// Light shape check. Whatever is in the state only ever reaches the page as text, never as markup.
function saneState(s, you) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.seats) || !s.seats.length || s.seats.length > MAX_SEATS) return null;
  for (const x of s.seats) {
    if (!x || !Number.isInteger(x.id) || ![0, 1, 2, 3].includes(x.c)) return null;
    x.name = cleanName(x.name, 'Player'); x.on = x.on === true;
  }
  if (!s.seats.some(x => x.id === you)) return null;
  if (s.game !== null && !Object.hasOwn(GAMES, s.game)) return null;
  if (!s.scores || typeof s.scores !== 'object' || !Array.isArray(s.history)) return null;
  for (const g in GAMES) if (!s.scores[g] || typeof s.scores[g].w !== 'object' || !s.scores[g].w) return null;
  if (s.game) {
    const r = s.r;
    if (!r || r.game !== s.game || r.kind !== kindOf(s.game, r.mode) || !Array.isArray(r.players) || !Array.isArray(r.winners)) return null;
  } else s.r = null;
  return s;
}
const validChat = x => x && typeof x === 'object' && Number.isInteger(x.from) && typeof x.text === 'string' && x.text.length <= CHAT_MAX && [0, 1, 2, 3].includes(x.c);
const cleanChat = x => ({ from: x.from, name: cleanName(x.name, 'Player'), c: x.c, text: x.text });

function guestOnData(d) {
  if (!d || typeof d !== 'object' || typeof d.t !== 'string') return;
  const r = S && S.r;
  switch (d.t) {
    case 'state': {
      if (d.v !== VERSION) {                     // one of us has an older copy of the page: say so instead of waiting forever
        if (!versionTold) { versionTold = true; setConn('Different versions', 'warn'); $('app').hidden = true;
          notice((d.v > VERSION ? 'The game was updated and this page is an older copy.' : 'The game was updated, and the player who opened this room still has the older copy: ask them to reload their page too.') + ' Reload to get the new version.', 'Reload', () => location.reload()); }
        return;
      }
      const s = saneState(d.s, d.you);
      if (!s) return;
      const first = me === null;
      S = s; me = d.you; hadSession = true; attempts = 0; setWaiting(false);
      if (first) { hideNotice(); showApp(); }
      render();
      const g = S.r;                             // after a battle, show the others where my ships were
      if (g && g.kind === 'sea' && g.over && g.players.includes(me) && !g.fleets[me] && myFleet()) send({ t: 'fleet', cells: fleetCells(fleet.ships) });
      break;
    }
    case 'mark': {                               // someone is guessing the secret held here
      if (!r || r.kind !== 'guess' || r.phase !== 'guessing' || d.turnId !== r.turnId || nextP(r, d.p) !== me) return;
      const secret = mySecretFor(r), text = normSecret(r.game, d.text);
      if (!secret || !text || chars(text).length !== chars(secret).length) return;
      const marks = marksFor(r.game, secret, text);
      const end = isSolved(r.game, marks) || r.boards[d.p].guesses.length + 1 >= tries(r.game);
      send({ t: 'marks', p: d.p, text, marks, secret: end ? secret : undefined });
      break;
    }
    case 'shot': {                               // someone fires at the fleet held here
      const f = myFleet();
      if (!f || r.phase !== 'firing' || d.turnId !== r.turnId || !Number.isInteger(d.i) || d.i < 0 || d.i >= SEA_N * SEA_N) return;
      const res = resolveShot(f.ships, new Set(r.shots[prevP(r, me)].map(x => x.i)).add(d.i), d.i);
      send({ t: 'shotResult', i: d.i, hit: res.hit, sunk: res.sunk });
      break;
    }
    case 'lv': case 'lvDead': case 'lvSync': liveOnData(d); break;
    case 'chat':
      if (!validChat(d.item)) return;
      chatLog.push(cleanChat(d.item));
      if (chatLog.length > CHAT_KEEP) chatLog.shift();
      renderChat(chatLog[chatLog.length - 1]);
      break;
    case 'chatHistory':
      if (!Array.isArray(d.items)) return;
      chatLog = d.items.filter(validChat).slice(-CHAT_KEEP).map(cleanChat);
      renderChat();
      break;
    case 'full':
      gotFull = true;
      notice('This room already has four players.', 'Try again', () => { gotFull = false; joinRoom(); });
      break;
  }
}

function setWaiting(on) {
  waiting = on;
  clearTimeout(waitTimer);
  if (on) waitTimer = setTimeout(() => { waiting = false; }, 4000);
}

// An action by this player: the host applies it, everyone else asks the host.
function act(msg) {
  if (!S) return;
  if (isHost) hostOnData(me, msg);
  else if (!waiting) { setWaiting(true); send(msg); }
}
