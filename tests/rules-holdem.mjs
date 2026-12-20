import { launch } from './lib.mjs';
const b = await launch();
const errs = [];
const page = await b.newPage({ viewport: { width: 1100, height: 760 } });
page.on('pageerror', e => errs.push(String(e)));
await page.goto(process.argv[2]); await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
const out = await page.evaluate(async () => {
  const log = [];
  const C = t => t.split(' ').map(x => { const s = '♠♥♦♣shdc'.indexOf(x.slice(-1)) % 4, rk = x.slice(0, -1); return s * 13 + ['2','3','4','5','6','7','8','9','10','J','Q','K','A'].indexOf(rk); });
  const T = [['As Ks Qs Js 10s 2h 3d', 'a royal flush'], ['5h 4h 3h 2h Ah Kd Kc', 'a straight flush, five high'], ['9s 9h 9d 9c Kd 2c 3c', 'four nines'], ['Ks Kh Kd 2c 2d 2h 7s', 'a full house, kings over twos'],
    ['Ks Kh Kd 2c 2d 7h 7s', 'a full house, kings over sevens'], ['As 9s 7s 4s 2s Kh Kd', 'a flush, ace high'], ['As 2d 3c 4h 5s Kh Kd', 'a straight, five high'], ['10s Jd Qc Kh As 2h 2d', 'a straight, ace high'],
    ['6s 6d 6c Kh As 2h 3d', 'three sixes'], ['6s 6d 7c 7h As Ah 3d', 'two pair, aces and sevens'], ['6s 6d 7c 9h As Kh 3d', 'a pair of sixes'], ['2s 4d 7c 9h Js Kh 3d', 'king high']];
  let prev = Infinity, ok = true;
  for (const [h, name] of T) { const e = evalHand(C(h)); if (e.name !== name) { ok = false; log.push(`NAME ${h}: ${e.name} != ${name}`); } if (e.v >= prev && name !== 'a full house, kings over sevens' ) { /* ordered strong to weak, except the two full houses */ if (!(name === 'a straight, ace high')) { ok = false; log.push('ORDER ' + name); } } prev = e.v; }
  log.push('kickers: ' + (evalHand(C('As Kd 7c 7h 2s 3h 9d')).v > evalHand(C('As Qd 7c 7h 2s 3h 9d')).v) + ' split: ' + (evalHand(C('As Kd Qc Jh 10s 3h 3d')).v === evalHand(C('Ah Kc Qc Jh 10s 2h 2d')).v));
  log.push('hand names ok: ' + ok);

  // thousands of random hands with 2, 3 and 4 seats, random legal actions
  soloMode = false; clearTimeout(botTimer);
  for (const n of [2, 3, 4]) for (const mode of ['tourney', 'turbo', 'fixed']) {
    let games = 0, handsPlayed = 0, bad = '', showdowns = 0, splits = 0, maxHands = 0;
    for (let g = 0; g < 40 && !bad; g++) {
      initState(); S.seats = Array.from({ length: n }, (_, i) => ({ id: i, name: 'P' + i, on: true, c: i })); nextSeat = n; me = 0;
      startRound('holdem', null, mode, 6);
      const r = S.r, total = n * r.stack[0] + r.pot - 0; const sum0 = Object.values(r.stack).reduce((a, x) => a + x, 0) + r.pot;
      let steps = 0;
      while (!r.over && steps++ < 20000) {
        if (r.phase === 'show') { if (r.res.shown) showdowns++; handsPlayed++; hostPoker(r.players[0], { a: 'deal' }); }
        else {
          const p = r.turn, toCall = r.cur - r.bet[p], max = r.bet[p] + r.stack[p], x = Math.random(), before = JSON.stringify([r.turn, r.street, r.log.length]);
          if (!r.in.includes(p) || r.folded[p] || r.allin[p]) { bad = 'bad actor ' + p; break; }
          if (x < .12 && toCall > 0) hostPoker(p, { a: 'fold' });
          else if (x < .35 && pokerCanRaise(r, p)) { const min = Math.min(max, r.cur + r.minRaise); hostPoker(p, { a: 'raise', n: Math.random() < .2 ? max : Math.min(max, min + 5 * Math.floor(Math.random() * 20)) }); }
          else hostPoker(p, { a: toCall > 0 ? 'call' : 'check' });
          if (JSON.stringify([r.turn, r.street, r.log.length]) === before) { bad = 'action refused ' + JSON.stringify([p, toCall, max, r.cur, r.minRaise]); break; }
        }
        const sum = Object.values(r.stack).reduce((a, x) => a + x, 0) + (r.phase === 'bet' ? r.pot : 0);
        if (sum !== sum0) { bad = `chips ${sum} != ${sum0} at hand ${r.handNo} ${r.phase}`; break; }
        if (Object.values(r.stack).some(x => x < 0 || !Number.isInteger(x))) { bad = 'negative stack'; break; }
      }
      if (!r.over && !bad) bad = 'never ended';
      if (r.over && mode === 'fixed' && r.handNo > 6) bad = 'played past the limit';
      maxHands = Math.max(maxHands, r.handNo); games++;
    }
    log.push(`${n} seats ${mode}: ${games} games, ${handsPlayed} hands, ${showdowns} showdowns, longest ${maxHands} hands ${bad ? 'FAIL ' + bad : 'ok'}`);
  }
  // rejected moves
  initState(); S.seats = [0, 1, 2].map(i => ({ id: i, name: 'P' + i, on: true, c: i })); nextSeat = 3; me = 0; startRound('holdem', null, 'tourney');
  const r = S.r, p = r.turn, snap = JSON.stringify(r);
  hostPoker(ringAfter(r, p)[0], { a: 'call' }); hostPoker(p, { a: 'check' }); hostPoker(p, { a: 'raise', n: 30 }); hostPoker(p, { a: 'raise', n: 99999 }); hostPoker(p, { a: 'raise', n: 40.5 }); hostPoker(p, { a: 'deal' });
  log.push('illegal moves ignored: ' + (JSON.stringify(r) === snap) + ` (btn ${r.btn} sb ${r.sbP} bb ${r.bbP} first ${p})`);
  // side pots: short stack all in wins only what it matched
  r.stack = { 0: 100, 1: 1000, 2: 1000 }; r.handNo = 0; dealPoker(r);
  hands.h[0] = C('As Ah'); hands.h[1] = C('Ks Kh'); hands.h[2] = C('7c 2d'); hands.deck = C('3s 3h 8d 9c Jd 4c 5h 6s 10d Qc').concat(hands.deck.filter(c => !C('As Ah Ks Kh 7c 2d 3s 3h 8d 9c Jd').includes(c)).slice(0, 10)).reverse();
  hands.deck = C('Jd 9c 8d 3h 3s');   // popped from the end: 3s 3h 8d, 9c, Jd
  let guard = 0;
  while (r.phase === 'bet' && guard++ < 50) { const q = r.turn, max = r.bet[q] + r.stack[q]; if (q === 0) hostPoker(q, { a: 'raise', n: max }) || 0; else if (q === 1) { if (r.cur - r.bet[q] > 0) hostPoker(q, { a: 'call' }); else if (r.street === 1 && pokerCanRaise(r, q)) hostPoker(q, { a: 'raise', n: Math.min(max, 300) }); else hostPoker(q, { a: 'check' }); } else { if (r.street === 0) hostPoker(q, { a: r.cur - r.bet[q] > 0 ? 'call' : 'check' }); else hostPoker(q, { a: r.cur - r.bet[q] > 0 ? 'fold' : 'check' }); } }
  log.push('side pot: stacks ' + JSON.stringify(r.stack) + ' net ' + JSON.stringify(r.res.net) + ' board ' + r.board.length + ' | ' + JSON.stringify(r.res.names));
  return log;
});
console.log(out.join('\n')); console.log('errors', errs);
await b.close();
