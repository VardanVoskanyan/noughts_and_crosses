// Two real devices in one room (a desktop host, a phone guest) playing a digit duel: the turn rules, digit by digit
// with real taps on the on-screen keys.   node net-secrets.mjs <url> <outDir>
import fs from 'node:fs';
import { chromium } from 'playwright';
import { pageAudit } from './lib.mjs';
const url = process.argv[2], out = (process.argv[3] || '').replace(/\/?$/, '/'), fails = [], notes = [];
if (out !== '/') fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
const mk = async (name, u, vp, touch) => { const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 }), page = await ctx.newPage(); page.touchy = touch; page.who = name; page.on('pageerror', e => fails.push(`${name}: script error: ${e}`)); await page.goto(u); await page.fill('#nameInput', name); await page.click('#enterBtn'); return page; };
const A = await mk('Ann', url, { width: 1440, height: 800 }, false);
await A.waitForFunction(() => typeof S !== 'undefined' && S, null, { timeout: 30000 });
const B = await mk('Bo', await A.evaluate(() => location.href), { width: 390, height: 664 }, true);
let ok = false; for (let i = 0; i < 80 && !ok; i++) { await B.waitForTimeout(500); ok = await B.evaluate(() => typeof S !== 'undefined' && !!S && me !== null && !document.getElementById('app').hidden); }
if (!ok) { console.log('FAIL the guest never joined the room'); await b.close(); process.exit(1); }
const shot = (p, n) => out !== '/' ? p.screenshot({ path: `${out}${p.who}-${n}.png` }) : null;
const tapAt = (p, x, y) => p.touchy ? p.touchscreen.tap(x, y) : p.mouse.click(x, y);
const tap = async (p, sel) => { const q = await p.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => x.getClientRects().length && !x.disabled); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel); if (!q) return false; await tapAt(p, q[0], q[1]); return true; };
const start = async g => { await A.evaluate(g => { startRound(g, null, null); push(); }, g); await A.waitForTimeout(1600); for (const p of [A, B]) { if (await p.evaluate(g => !S.r || S.r.game !== g, g)) fails.push(`${p.who}: ${g} did not open`); await p.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; }); } };
const type = async (p, g, s) => {
  for (const ch of s) {
    const q = await p.evaluate(ch => { const e = [...document.querySelectorAll('#keys button')].find(x => (x.dataset.k || x.textContent.trim()).toUpperCase() === ch && x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width, r.height]; }, ch);
    if (!q) { fails.push(`${p.who} ${g}: no key for ${ch}`); return; }
    if (p.touchy && Math.min(q[2], q[3]) < 30) fails.push(`${p.who} ${g}: the ${ch} key is ${Math.round(q[2])}x${Math.round(q[3])}px: too small for a finger`);
    await tapAt(p, q[0], q[1]); await p.waitForTimeout(50);
  }
  await p.waitForTimeout(120);
  if (!await tap(p, '#keys button.go')) fails.push(`${p.who} ${g}: no button to confirm`);
};
const play = async (g, sa, sb, rounds) => {
  await start(g); await shot(A, g + '-pick'); await shot(B, g + '-pick');
  for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} ${g} choosing a secret: ${f}`);
  await type(A, g, sa); await type(B, g, sb);
  const began = await A.waitForFunction(() => S.r.phase === 'guessing', null, { timeout: 9000 }).then(() => true, () => false);
  if (!began) { fails.push(`${g}: guessing did not start after both locked a secret in ("${await A.evaluate(() => document.getElementById('status').textContent.slice(0, 90))}")`); return; }
  for (const [k, [ga, gb]] of rounds.entries()) {
    for (const [p, gu] of [[A, ga], [B, gb]]) {
      if (await p.evaluate(() => S.r.over || (S.r.boards[me] && S.r.boards[me].done))) continue;
      const n = await p.evaluate(() => S.r.boards[me].guesses.length);
      const t0 = Date.now(); await type(p, g, gu);
      const seen = await p.waitForFunction(n => S.r.boards[me].guesses.length > n, n, { timeout: 4000 }).then(() => true, () => false);
      if (!seen) fails.push(`${p.who} ${g}: guess ${k + 1} (${gu}) was not taken: "${await p.evaluate(() => document.getElementById('status').textContent.slice(0, 90))}"`);
      else notes.push(`${g}: ${p.who}'s guess ${k + 1} showed ${Date.now() - t0}ms after the first key`);
    }
    if (k === 0) { const lit = await B.evaluate(() => { const ks = [...document.querySelectorAll('#keys button')].filter(e => !e.className || e.className === 'alt'), bg = e => getComputedStyle(e).backgroundColor + getComputedStyle(e).filter, m = {}; for (const e of ks) m[bg(e)] = (m[bg(e)] || 0) + 1; const odd = ks.filter(e => m[bg(e)] === 1 && ks.length > 3); return odd.map(e => e.textContent.trim()).join(' '); }); if (lit) fails.push(`Bo ${g}: the key ${lit} still looks lit after the tap`); }
    if (k === 0) { await A.waitForTimeout(500); await shot(A, g + '-mid'); await shot(B, g + '-mid'); for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} ${g} after a guess: ${f}`); }
  }
  await A.waitForTimeout(900);
  if (!await A.evaluate(() => S.r.over)) fails.push(`${g}: both players found the secret but the round did not end`);
  await shot(A, g + '-end'); await shot(B, g + '-end');
  for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} ${g} at the end: ${f}`);
};

// Bo holds 1234 and Ann guesses it; Ann holds 7777.
const st = p => p.evaluate(() => ({ turn: S.r.turn, me, found: S.r.boards[me].found.join('-'), tried: S.r.boards[me].tried.join('-'), over: S.r.over, win: S.r.winners, status: document.getElementById('status').textContent, boxes: [...document.querySelectorAll('#rows .grow.entry .tile:not(.lock)')].length, known: [...document.querySelectorAll('#rows .grow.known .tile')].map(e => e.textContent).join('') }));
await A.evaluate(() => { act({ t: 'pick', game: 'duel', mode: 'classic', goal: 4 }); }); await A.waitForTimeout(1600);
for (const p of [A, B]) { if (await p.evaluate(() => !S.r || S.r.game !== 'duel' || S.r.len !== 4)) fails.push(`${p.who}: the digit duel did not open with 4 digits`); await p.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; }); }
await shot(B, 'duel-pick'); for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} duel choosing: ${f}`);
await type(A, 'duel', '7777'); await type(B, 'duel', '1234');
if (!await A.waitForFunction(() => S.r.phase === 'guessing', null, { timeout: 9000 }).then(() => true, () => false)) fails.push('duel: guessing did not start (a number with repeated digits must be allowed)');
const first = await A.evaluate(() => S.r.turn === me);
if (!first) { await type(B, 'duel', '0000'); await B.waitForTimeout(900); }      // Bo finds nothing in 7777: the turn passes to Ann
let a = await st(A);
if (a.turn !== a.me) fails.push(`duel: it should be Ann's turn ("${a.status}")`);
await type(A, 'duel', '4214'); await A.waitForTimeout(900); a = await st(A);
notes.push(`after 4214 on 1234: known ${a.known}, tried ${a.tried}, status "${a.status}"`);
if (a.found !== '-2--4') fails.push(`duel: 4214 against 1234 should uncover 2 and 4, got "${a.found}"`);
if (a.turn !== a.me) fails.push('duel: a guess that uncovered new digits must keep the turn');
if (a.known !== '?2?4') fails.push(`duel: the screen should show ?2?4, it shows "${a.known}"`);
if (a.boxes !== 2) fails.push(`duel: only the 2 open places should be asked for, ${a.boxes} are`);
await shot(A, 'duel-hit'); await shot(B, 'duel-hit'); for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} duel after a hit: ${f}`);
await type(A, 'duel', '35'); await A.waitForTimeout(900); a = await st(A);          // 3254: 2 and 4 were already known
notes.push(`after 3254: status "${a.status}"`);
if (a.found !== '-2--4') fails.push(`duel: 3254 should uncover nothing new, got "${a.found}"`);
if (a.turn === a.me) fails.push('duel: a guess with nothing new must pass the turn');
if (!/3/.test(a.tried.split('-')[0]) || !/4/.test(a.tried.split('-')[0])) fails.push(`duel: the digits tried in the first place should be remembered, got "${a.tried}"`);
await shot(A, 'duel-miss'); await shot(B, 'duel-miss'); for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} duel after a miss: ${f}`);
const n0 = await A.evaluate(() => S.r.boards[me].n); await A.evaluate(() => act({ t: 'guess', text: '1234' })); await A.waitForTimeout(500);
if (await A.evaluate(() => S.r.boards[me].n) !== n0) fails.push('duel: a guess out of turn was accepted');
await type(B, 'duel', '7777'); await B.waitForTimeout(1200);
const e = await st(B);
if (!e.over || e.win[0] !== e.me) fails.push(`duel: uncovering the whole number should win ("${e.status}")`);
await shot(A, 'duel-end'); await shot(B, 'duel-end'); for (const x of [A, B]) for (const f of await x.evaluate(pageAudit, x.touchy)) fails.push(`${x.who} duel at the end: ${f}`);
await b.close();
for (const n of notes) console.log('NOTE ' + n);
for (const f of fails) console.log('FAIL ' + f);
console.log(fails.length ? `net-digits: ${fails.length} problems` : 'net-digits: ok');
process.exit(fails.length ? 1 : 0);
