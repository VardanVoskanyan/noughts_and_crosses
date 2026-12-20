import { launch } from './lib.mjs';
const b = await launch(), page = await b.newPage({ viewport: { width: 1100, height: 760 } }), errs = [];
page.on('pageerror', e => errs.push(String(e)));
await page.goto(process.argv[2]); await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
const out = await page.evaluate(() => {
  const log = []; soloMode = false; clearTimeout(botTimer);
  const seat = n => { initState(); S.seats = Array.from({ length: n }, (_, i) => ({ id: i, name: 'P' + i, on: true, c: i })); nextSeat = n; me = 0; };
  for (const n of [2, 3, 4]) for (const mode of ['classic', 'wild']) {
    let bad = '', rounds = 0, calls = 0, trueCalls = 0, passes = 0, max = 0;
    for (let g = 0; g < 60 && !bad; g++) {
      seat(n); startRound('liars', null, mode); const r = S.r; let steps = 0;
      while (!r.over && steps++ < 5000) {
        const sum = Object.values(r.chips).reduce((a, x) => a + x, 0) + r.pot;
        if (sum !== 12 * n) { bad = 'chips ' + sum; break; }
        if (r.phase === 'show') { rounds++; if (r.res.shown) { calls++; if (r.res.ok) trueCalls++; const real = r.in.reduce((t, p) => t + hands.h[p].filter(c => c % 13 === r.bid.k || (r.wild && c % 13 === 0)).length, 0); if (real !== r.res.count) bad = 'count'; } hostLiars(0, { a: 'deal' }); continue; }
        const p = r.turn, x = Math.random(), before = r.log.length, bd = r.bid;
        if (bd && x < .25) hostLiars(p, { a: 'call' });
        else if (bd && x < .4 && r.chips[p] > 1) { hostLiars(p, { a: 'pass' }); passes++; }
        else { const lo = r.wild ? 1 : 0, m = !bd ? { n: 1 + (Math.random() * 3 | 0), k: lo + (Math.random() * (13 - lo) | 0) } : bd.k < 12 && Math.random() < .6 ? { n: bd.n, k: bd.k + 1 + (Math.random() * (12 - bd.k) | 0) } : { n: bd.n + 1, k: lo + (Math.random() * (13 - lo) | 0) }; if (m.n > r.cards) hostLiars(p, { a: 'call' }); else hostLiars(p, { a: 'bid', n: m.n, k: m.k }); }
        if (r.log.length === before && r.phase === 'bid') { bad = 'refused ' + JSON.stringify([p, bd, r.chips]); break; }
      }
      if (!r.over && !bad) bad = 'never ended'; max = Math.max(max, r.handNo);
    }
    log.push(`liars ${n} ${mode}: ${rounds} rounds, ${calls} calls (${trueCalls} true), ${passes} passes, longest ${max} ${bad ? 'FAIL ' + bad : 'ok'}`);
  }
  // illegal liars moves
  seat(3); startRound('liars', null, 'wild'); let r = S.r; const p0 = r.turn, snap = () => JSON.stringify(r);
  let s0 = snap(); hostLiars(p0, { a: 'call' }); hostLiars(p0, { a: 'pass' }); hostLiars(p0, { a: 'bid', n: 2, k: 0 }); hostLiars(p0, { a: 'bid', n: 99, k: 5 }); hostLiars(ringAfter(r, p0)[0], { a: 'bid', n: 1, k: 3 });
  const ok1 = snap() === s0; hostLiars(p0, { a: 'bid', n: 3, k: 5 }); s0 = snap(); const p1 = r.turn; hostLiars(p1, { a: 'bid', n: 3, k: 5 }); hostLiars(p1, { a: 'bid', n: 2, k: 12 }); hostLiars(p0, { a: 'call' });
  log.push('liars illegal moves ignored: ' + (ok1 && snap() === s0) + ' | probability sanity P(1 of a rank among 15, holding one) = ' + liarsP(r, [5, 20, 30, 40, 50], 1, 5) + ', P(6 of a rank) = ' + liarsP({ cards: 15, wild: false }, [1, 2, 3, 4, 6], 6, 7));
  // everyone passes
  hostLiars(p1, { a: 'pass' }); hostLiars(r.turn, { a: 'pass' });
  log.push('all pass: ' + JSON.stringify(r.res) + ' chips ' + JSON.stringify(r.chips));

  for (const n of [2, 3, 4]) for (const mode of ['classic', 'full']) {
    let bad = '', asks = 0, takes = 0, sets = 0, maxSteps = 0;
    const size = mode === 'full' ? 52 : 36;
    for (let g = 0; g < 40 && !bad; g++) {
      seat(n); startRound('sets', null, mode, 3); const r = S.r; let steps = 0;
      while (!r.over && steps++ < 20000) {
        const all = Object.values(hands.h).flat().concat(hands.deck);
        if (all.length !== size || new Set(all).size !== size) { bad = 'cards ' + all.length; break; }
        if (r.players.some(p => r.count[p] !== hands.h[p].length) || r.stock !== hands.deck.length) { bad = 'counts out of step'; break; }
        const p = r.turn, mine = hands.h[p], a = r.ask, before = r.log.length, hv0 = r.hv, smart = Math.random() < .5;
        if (!mine.length) { bad = 'empty hand on turn'; break; }
        if (!a) { const foes = setsFoes(r, p); hostSets(p, { a: 'ask', to: foes[Math.random() * foes.length | 0], k: mine[Math.random() * mine.length | 0] % 13 }); asks++; }
        else if (a.stage === 2) { const have = hands.h[a.to].filter(c => c % 13 === a.k).length, max = 4 - mine.filter(c => c % 13 === a.k).length; hostSets(p, { a: 'num', n: smart ? have : 1 + (Math.random() * max | 0) }); }
        else { const free = [0, 1, 2, 3].filter(x => !mine.includes(x * 13 + a.k)), real = hands.h[a.to].filter(c => c % 13 === a.k).map(c => Math.floor(c / 13)); const before2 = r.pts[p]; hostSets(p, { a: 'suits', s: smart ? real : free.sort(() => Math.random() - .5).slice(0, a.n) }); const l = r.log.filter(e => e.q === 'suits').pop(); if (l && l.yes && l.p === p) takes++; }
        if (r.hv === hv0) { bad = 'refused ' + JSON.stringify([p, a, mine]); break; }
      }
      if (!r.over && !bad) bad = 'never ended'; sets += Object.values(r.pts).reduce((x, y) => x + y, 0); maxSteps = Math.max(maxSteps, steps);
      if (r.over && !r.winners.length && !bad) { /* draw is allowed */ }
    }
    log.push(`sets ${n} ${mode}: ${asks} asks, ${takes} takes, ${sets} sets, longest ${maxSteps} steps ${bad ? 'FAIL ' + bad : 'ok'}`);
  }
  seat(2); startRound('sets', null, 'classic', 3); r = S.r; const q = r.turn, o = nextP(r, q), s1 = JSON.stringify(r);
  const notHeld = [4, 5, 6, 7, 8, 9, 10, 11, 12].find(k => !hands.h[q].some(c => c % 13 === k));
  hostSets(o, { a: 'ask', to: q, k: hands.h[o][0] % 13 }); hostSets(q, { a: 'ask', to: q, k: hands.h[q][0] % 13 }); hostSets(q, { a: 'ask', to: o, k: notHeld }); hostSets(q, { a: 'num', n: 1 }); hostSets(q, { a: 'suits', s: [0] });
  log.push('sets illegal moves ignored: ' + (JSON.stringify(r) === s1) + ' | state has no hands: ' + !JSON.stringify(S).includes('"h":'));
  return log;
});
console.log(out.join('\n')); console.log('errors', errs); await b.close();
