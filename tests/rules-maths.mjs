// Maths sprint: the questions are sound at every level, and a round plays as described: the first right answer scores, a wrong one locks you out for a moment,
// an unanswered question times out with no point, and the first to the target wins. Played through the on-screen number pad.
import { launch, pageAudit } from './lib.mjs';
const b = await launch(), out = [], errs = [];
const say = (ok, text, why) => out.push(text + (ok ? '' : ` FAIL${why ? ': ' + why : ''}`));
const sleep = ms => new Promise(r => setTimeout(r, ms));
{
  const page = await b.newPage({ viewport: { width: 1000, height: 700 } });
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(process.argv[2]); await page.waitForFunction(() => typeof mathsQ === 'function');
  const rep = await page.evaluate(() => {
    let s = 12345; const R = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296, res = {};
    const plain = q => q.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
    for (const L of MATHS_LEVELS) {
      const kinds = new Set(), bad = []; let longest = 0, checked = 0;
      for (let i = 0; i < 3000; i++) {
        const q = mathsQ(L, R); kinds.add(q.k); longest = Math.max(longest, q.q.length);
        if (!Number.isInteger(q.a) || Object.is(q.a, -0)) bad.push(`${q.q} → ${q.a}`);
        if (/null|NaN|undefined|Infinity|\d-\d|[+−] −| - /.test(q.q)) bad.push(`badly written: ${q.q}`);
        if (/^[\d\s+*/()×÷−-]+$/.test(q.q)) { checked++; if (Function(`return ${plain(q.q)}`)() !== q.a) bad.push(`${q.q} is not ${q.a}`); }   // plain sums are worked out a second way
        const m = /^(\d+)x \+ (\d+) = (\d+),  x = \?$/.exec(q.q); if (m) { checked++; if (m[1] * q.a + +m[2] !== +m[3]) bad.push(`${q.q} is not ${q.a}`); }
        const d = /^det \[\[(.+), (.+)\], \[(.+), (.+)\]\]$/.exec(q.q); if (d) { checked++; const v = d.slice(1).map(x => Number(x.replace('−', '-'))); if (v[0] * v[3] - v[1] * v[2] !== q.a) bad.push(`${q.q} is not ${q.a}`); }
        const g = /^gcd\((\d+), (\d+)\)$/.exec(q.q); if (g) { checked++; if (+g[1] % q.a || +g[2] % q.a) bad.push(`${q.q} is not ${q.a}`); }
        const lg = /^(\d+)ˣ = (\d+),  x = \?$/.exec(q.q); if (lg) { checked++; if (lg[1] ** q.a !== +lg[2]) bad.push(`${q.q} is not ${q.a}`); }
        const rt = /^√(\d+)$/.exec(q.q); if (rt) { checked++; if (q.a * q.a !== +rt[1]) bad.push(`${q.q} is not ${q.a}`); }
      }
      res[L] = { kinds: kinds.size, bad: [...new Set(bad)].slice(0, 4), longest, checked };
    }
    return res;
  });
  for (const L in rep) { const r = rep[L]; say(!r.bad.length && r.kinds >= 9 && r.longest <= 44, `${L}: 3,000 questions, ${r.kinds} kinds, whole-number answers, longest ${r.longest} characters, ${r.checked} answers worked out a second way`, r.bad.join(' | ') || `kinds ${r.kinds}, longest ${r.longest}`); }
  await page.close();
}
for (const [vn, w, h, touch] of [['phone upright', 390, 664, true], ['phone sideways', 740, 360, true], ['computer', 1280, 760, false]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }), page = await ctx.newPage();
  page.on('pageerror', e => errs.push(`${vn}: ${e}`));
  await page.goto(process.argv[2]); await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
  await page.waitForFunction(() => typeof S !== 'undefined' && S);
  const shelf = await page.evaluate(() => { const t = [...document.querySelectorAll('#gallery button')].find(b => /Maths sprint/.test(b.textContent)); return !!t && !t.classList.contains('friend'); });
  say(shelf, `${vn}: Maths sprint is on the shelf and can be played against Milo`);
  await page.evaluate(() => chooseGame('maths')); await sleep(400);
  const modes = await page.evaluate(() => [...document.querySelectorAll('#setup button')].map(b => b.textContent).join(' '));
  say(/Grades 4–5/.test(modes) && /University/.test(modes), `${vn}: the levels are offered before the game starts`);
  await page.evaluate(() => document.querySelector('#setup').close());
  await page.evaluate(() => act({ t: 'pick', game: 'maths', mode: 'g67', goal: 2 })); await sleep(700);
  await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; clearTimeout(quizBotT); });       // Milo is kept quiet so the test decides who answers
  const audit = async what => { const f = [...new Set(await page.evaluate(pageAudit, touch))]; say(!f.length, `${vn}: the screen is in order ${what}`, f.join(' | ')); };
  await audit('with a question up');
  const press = async keys => { for (const k of keys) { await page.click(`#qzPad button[data-k="${k}"]`); await sleep(40); } };
  const keysFor = n => [...String(Math.abs(n)), ...(n < 0 ? ['-'] : []), 'ok'];
  const q1 = await page.evaluate(() => ({ text: S.r.q.text, shown: document.getElementById('qzText').textContent, a: quiz.a, leak: JSON.stringify(S).includes('"a":' + quiz.a + ',"lock"') }));
  say(q1.shown === q1.text && !q1.leak, `${vn}: the question is shown and its answer is not in what is sent to the players`);
  await press(keysFor(q1.a + 1)); await sleep(250);
  const wrong = await page.evaluate(() => ({ pts: S.r.pts[me], n: S.r.n, entry: document.getElementById('qzEntry').textContent, off: [...document.querySelectorAll('#qzPad button')].every(b => b.disabled) }));
  say(wrong.pts === 0 && wrong.n === 1 && /Wrong/.test(wrong.entry) && wrong.off, `${vn}: a wrong answer scores nothing and rests the pad`, JSON.stringify(wrong));
  await audit('after a wrong answer');
  await page.evaluate(() => { quizKey('1'); quizKey('ok'); document.querySelector('#qzPad button[data-k="1"]').click(); });
  say(await page.evaluate(() => S.r.pts[me] === 0 && S.r.n === 1), `${vn}: nothing can be entered while locked out`);
  await sleep(2700);
  await press(keysFor(q1.a)); await sleep(300);
  const right = await page.evaluate(() => ({ pts: S.r.pts[me], q: !!S.r.q, st: document.getElementById('status').textContent, card: document.getElementById('qzText').textContent }));
  say(right.pts === 1 && !right.q && /You got it/.test(right.st) && right.card.includes(String(Math.abs(q1.a))), `${vn}: the right answer scores and is shown to everyone`, JSON.stringify(right));
  await audit('while the answer is shown');
  await sleep(2700);
  const q2 = await page.evaluate(() => ({ n: S.r.n, a: quiz.a, typed: document.getElementById('qzEntry').textContent })); await page.evaluate(() => clearTimeout(quizBotT));
  say(q2.n === 2 && q2.typed === '?', `${vn}: the next question follows by itself with an empty answer box`, JSON.stringify(q2));
  await page.evaluate(() => quizEnd(S.r, null)); await sleep(250);
  const out2 = await page.evaluate(() => ({ pts: S.r.pts[me], st: document.getElementById('status').textContent }));
  say(out2.pts === 1 && /Time is up/.test(out2.st), `${vn}: a question nobody answers in time gives no point and shows the answer`, JSON.stringify(out2));
  await sleep(2700); await page.evaluate(() => clearTimeout(quizBotT));
  await page.evaluate(() => quizEnd(S.r, BOT_ID)); await sleep(2700); await page.evaluate(() => clearTimeout(quizBotT));
  say(await page.evaluate(() => S.r.pts[BOT_ID] === 1 && !S.r.over), `${vn}: Milo scores when he answers first`);
  const q4 = await page.evaluate(() => quiz.a);
  if (touch) await press(keysFor(q4)); else { for (const k of keysFor(q4)) await page.keyboard.press(k === 'ok' ? 'Enter' : k === '-' ? '-' : k); }
  await sleep(400);
  const end = await page.evaluate(() => ({ over: S.r.over, win: S.r.winners, pts: S.r.pts[me], next: !document.getElementById('nextBtn').hidden }));
  say(end.over && end.win[0] === 0 && end.pts === 2 && end.next, `${vn}: the first to the target wins the match${touch ? '' : ' (answered on the keyboard)'}`, JSON.stringify(end));
  await audit('at the end');
  await ctx.close();
}
for (const l of out) console.log(l);
for (const e of [...new Set(errs)]) console.log('FAIL script error: ' + e);
console.log(`${out.length} lines of checks`);
await b.close();
process.exit(out.some(l => /FAIL/.test(l)) || errs.length ? 1 : 0);
