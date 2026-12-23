'use strict';
/* Pure rules: names, lines on a board, word list, equations, codes and how guesses are marked. */

function cleanName(s, fallback) {
  s = typeof s === 'string' ? s.slice(0, 200).replace(/\s+/g, ' ').trim() : '';
  return chars(s).slice(0, NAME_MAX).join('') || fallback;
}

// Returns the winning cells through idx, or null.
function findLine(cells, cols, rows, need, idx) {
  const m = cells[idx], r0 = Math.floor(idx / cols), c0 = idx % cols;
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const line = [idx];
    for (const s of [1, -1]) {
      let r = r0 + dr * s, c = c0 + dc * s;
      while (r >= 0 && r < rows && c >= 0 && c < cols && cells[r * cols + c] === m) {
        line.push(r * cols + c); r += dr * s; c += dc * s;
      }
    }
    if (line.length >= need) return line;
  }
  return null;
}

/* word list: a public-domain English list, loaded on demand from words.txt */
let WORDS = null, wordsState = 'idle';
function loadWords() {
  if (wordsState === 'loading' || wordsState === 'ready') return;
  wordsState = 'loading';
  fetch('words.txt').then(r => { if (!r.ok) throw 0; return r.text(); })
    .then(t => { WORDS = new Set(t.split(/\s+/)); wordsState = 'ready'; if (S) render(); })
    .catch(() => { wordsState = 'failed'; if (S) render(); });
}

// Shape only: 4 to 8 letters A-Z, upper-cased. Returns null if invalid.
function normWord(s) {
  if (typeof s !== 'string' || s.length > 40) return null;
  s = s.trim().toUpperCase();
  return /^[A-Z]{4,8}$/.test(s) ? s : null;
}
// { text } for a real word, { error } otherwise.
function checkWord(s) {
  const w = normWord(s);
  if (!w) return { error: `Use ${WORD_MIN} to ${WORD_MAX} letters.` };
  if (wordsState === 'failed') { loadWords(); return { error: 'The word list did not load. Trying again…' }; }
  if (wordsState !== 'ready') return { error: 'The word list is still loading. Try again in a moment.' };
  return WORDS.has(w.toLowerCase()) ? { text: w } : { error: `${w} is not in the word list.` };
}

// Value of one side of an equation as a fraction { v: [n, d] }, or { error }.
function evalSide(s) {
  if (!/^\d+([+\-*\/]\d+)*$/.test(s)) return { error: 'Each side must be numbers joined by + − × ÷.' };
  const t = s.split(/([+\-*\/])/);
  for (let i = 0; i < t.length; i += 2) if (/^0\d/.test(t[i])) return { error: 'Numbers cannot start with an extra 0.' };
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };
  const fr = (n, d) => { const g = gcd(n, d); return [n / g, d / g]; };
  let sum = [0, 1], sign = 1, cur = [Number(t[0]), 1];
  const flush = () => { sum = fr(sum[0] * cur[1] + sign * cur[0] * sum[1], sum[1] * cur[1]); };
  for (let i = 1; i < t.length; i += 2) {
    const op = t[i], v = Number(t[i + 1]);
    if (op === '*') cur = fr(cur[0] * v, cur[1]);
    else if (op === '/') { if (v === 0) return { error: 'You cannot divide by zero.' }; cur = fr(cur[0], cur[1] * v); }
    else { flush(); sign = op === '+' ? 1 : -1; cur = [v, 1]; }
  }
  flush();
  return { v: sum };
}

// { text } for a true equation of exactly EQ_LEN characters, { error } otherwise.
function checkEq(s) {
  if (typeof s !== 'string' || s.length > 40) return { error: 'That is not an equation.' };
  s = s.replace(/\s+/g, '').replace(/[×xX]/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  if (!/^[0-9+\-*\/=]*$/.test(s)) return { error: 'Use only digits and + − × ÷ =.' };
  if (s.length !== EQ_LEN) return { error: `Use exactly ${EQ_LEN} characters. You have ${s.length}.` };
  const parts = s.split('=');
  if (parts.length !== 2) return { error: 'Use exactly one = sign.' };
  const a = evalSide(parts[0]), b = evalSide(parts[1]);
  if (a.error || b.error) return { error: a.error || b.error };
  if (a.v[0] * b.v[1] !== b.v[0] * a.v[1]) {
    const fmt = v => (v[1] === 1 ? String(v[0]) : `${v[0]}/${v[1]}`);
    return { error: `Not true: the left side is ${fmt(a.v)} and the right side is ${fmt(b.v)}.` };
  }
  return { text: s };
}
const normEq = s => checkEq(s).text || null;

// Bulls and cows: a code of 4 different digits. { text } or { error }.
function checkCode(s) {
  if (typeof s !== 'string' || !/^\d{4}$/.test(s)) return { error: 'Use exactly 4 digits.' };
  if (new Set(s).size !== 4) return { error: 'Each digit can be used only once.' };
  return { text: s };
}
// [bulls, cows]: right digit in the right place, right digit in the wrong place.
function markCode(secret, guess) {
  let bulls = 0, cows = 0;
  for (let i = 0; i < 4; i++) { if (guess[i] === secret[i]) bulls++; else if (secret.includes(guess[i])) cows++; }
  return [bulls, cows];
}

// Shape check used on anything that arrives over the network.
const normSecret = (game, s) => (game === 'word' ? normWord(s) : game === 'eq' ? normEq(s) : game === 'code' ? checkCode(s).text || null : game === 'duel' ? (/^[0-9]{2,8}$/.test(String(s)) ? String(s) : null) : null);
// Full check used on what this player types.
const checkEntry = (game, s) => (game === 'word' ? checkWord(s) : game === 'code' ? checkCode(s) : game === 'duel' ? (/^[0-9]{2,8}$/.test(s) ? { text: s } : { error: 'Digits only.' }) : checkEq(s));
const wordKnown = w => wordsState !== 'ready' || WORDS.has(w.toLowerCase());

// 2 = right place, 1 = wrong place, 0 = not in the secret.
function markGuess(secret, guess) {
  const s = chars(secret), g = chars(guess), marks = g.map(() => 0), left = {};
  g.forEach((c, i) => { if (c === s[i]) marks[i] = 2; else left[s[i]] = (left[s[i]] || 0) + 1; });
  g.forEach((c, i) => { if (marks[i] === 0 && left[c] > 0) { marks[i] = 1; left[c]--; } });
  return marks;
}

const marksFor = (game, secret, guess) => (game === 'code' ? markCode(secret, guess) : game === 'duel' ? chars(guess).map((c, i) => (c === secret[i] ? 2 : 0)) : markGuess(secret, guess));
const isSolved = (game, marks) => (game === 'code' ? marks[0] === 4 : game === 'duel' ? false : marks.every(x => x === 2));   // a digit duel ends when every place has been found, over several guesses
const validMarks = (game, m, len) => Array.isArray(m) && (game === 'code'
  ? m.length === 2 && m.every(x => Number.isInteger(x) && x >= 0) && m[0] + m[1] <= 4
  : m.length === len && m.every(x => x === 0 || x === 1 || x === 2));
