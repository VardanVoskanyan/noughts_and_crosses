// Two real devices in one room (a desktop host, a phone guest) playing Maths sprint: both see the same question, the guest never receives the answer,
// the first right answer scores on both screens, a wrong one locks only that player out, and the first to the target wins.   node net-maths.mjs <url>
import { chromium } from 'playwright';
import { pageAudit } from './lib.mjs';
const url = process.argv[2], fails = [], notes = [];
const b = await chromium.launch({ channel: 'chrome' });
const mk = async (name, u, vp, touch) => { const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 }), page = await ctx.newPage(); page.touchy = touch; page.who = name; page.on('pageerror', e => fails.push(`${name}: script error: ${e}`)); await page.goto(u); await page.fill('#nameInput', name); await page.click('#enterBtn'); return page; };
const A = await mk('Ann', url, { width: 1440, height: 800 }, false);
await A.waitForFunction(() => typeof S !== 'undefined' && S, null, { timeout: 30000 });
const B = await mk('Bo', await A.evaluate(() => location.href), { width: 390, height: 664 }, true);
let ok = false; for (let i = 0; i < 80 && !ok; i++) { await B.waitForTimeout(500); ok = await B.evaluate(() => typeof S !== 'undefined' && !!S && me !== null && !document.getElementById('app').hidden); }
if (!ok) { console.log('FAIL the guest never joined the room'); await b.close(); process.exit(1); }
const want = (cond, text) => { if (!cond) fails.push(text); };
const audit = async when => { for (const x of [A, B]) for (const f of new Set(await x.evaluate(pageAudit, x.touchy))) fails.push(`${x.who} ${when}: ${f}`); };
const tapKey = async (p, k) => { const q = await p.evaluate(k => { const e = document.querySelector(`#qzPad button[data-k="${k}"]`); if (!e || e.disabled || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, k); if (!q) return false; if (p.touchy) await p.touchscreen.tap(q[0], q[1]); else await p.mouse.click(q[0], q[1]); await p.waitForTimeout(45); return true; };
const answer = async (p, n) => { for (const k of [...String(Math.abs(n)), ...(n < 0 ? ['-'] : []), 'ok']) if (!await tapKey(p, k)) return false; return true; };
const view = p => p.evaluate(() => ({ n: S.r.n, q: S.r.q && S.r.q.text, card: document.getElementById('qzText').textContent, st: document.getElementById('status').textContent, pts: S.r.pts, over: S.r.over, win: S.r.winners, knows: typeof quiz !== 'undefined' && !!quiz, entry: document.getElementById('qzEntry').textContent }));
const ids = await A.evaluate(() => S.seats.map(s => s.id)), [a, bo] = ids;

await A.evaluate(() => { startRound('maths', null, 'g45', 2); push(); }); await A.waitForTimeout(1500);
for (const p of [A, B]) await p.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
let va = await view(A), vb = await view(B), ans = await A.evaluate(() => quiz.a);
want(va.q && va.q === vb.q && vb.card === vb.q, `both players should see the same first question (host "${va.q}", guest "${vb.q}", guest's card "${vb.card}")`);
want(!vb.knows && !(await B.evaluate(a => JSON.stringify(S.r).includes(`"a":${a}`), ans)), 'the guest was sent the answer before the question was over');
await audit('with a question up');

want(await answer(B, ans + 1), 'the guest could not use the number pad'); await B.waitForTimeout(700);
va = await view(A); vb = await view(B);
want(/Wrong/.test(vb.entry) && vb.pts[bo] === 0 && va.pts[bo] === 0 && va.n === 1, `a wrong answer from the guest should lock the guest out and score nothing (guest's box "${vb.entry}")`);
want(!/Wrong/.test(va.entry), 'the host was locked out by the guest\'s wrong answer');
want(await A.evaluate(id => { const s = document.querySelector(`.seat[data-seat="${id}"]`); return !!s && /wrong answer/.test(s.textContent); }, bo), 'the host cannot see that the guest answered wrong');
await B.waitForTimeout(2600);
want(await answer(B, ans), 'the guest could not answer after the lock ran out'); await B.waitForTimeout(800);
va = await view(A); vb = await view(B);
want(va.pts[bo] === 1 && vb.pts[bo] === 1 && /Bo got it/.test(va.st) && /You got it/.test(vb.st), `the guest's right answer should score on both screens (host "${va.st}", guest "${vb.st}")`);
want(va.card.includes(String(Math.abs(ans))) && vb.card.includes(String(Math.abs(ans))), 'the answer should be shown to both once the question is over');
await audit('while the answer is shown');

await A.waitForTimeout(2600);
va = await view(A); vb = await view(B); ans = await A.evaluate(() => quiz.a);
want(va.n === 2 && vb.n === 2 && va.q === vb.q, `the second question should reach both (host ${va.n} "${va.q}", guest ${vb.n} "${vb.q}")`);
want(await answer(A, ans), 'the host could not answer'); await A.waitForTimeout(150);
await answer(B, ans); await B.waitForTimeout(700);                                 // too late: the point is gone
va = await view(A); vb = await view(B);
want(va.pts[a] === 1 && va.pts[bo] === 1 && vb.pts[a] === 1 && vb.pts[bo] === 1, `only the first right answer should score (host ${va.pts[a]}, guest ${va.pts[bo]})`);

await A.waitForTimeout(2700);
ans = await A.evaluate(() => quiz.a);
want(await answer(B, ans), 'the guest could not answer the third question'); await B.waitForTimeout(900);
va = await view(A); vb = await view(B);
want(va.over && vb.over && va.win[0] === bo && vb.win[0] === bo, `the first to two points should win on both screens (host over ${va.over}, guest over ${vb.over})`);
await audit('at the end');
await b.close();
for (const n of notes) console.log('NOTE ' + n);
for (const f of fails) console.log('FAIL ' + f);
console.log(fails.length ? `net-maths: ${fails.length} problems` : 'net-maths: ok');
process.exit(fails.length ? 1 : 0);
