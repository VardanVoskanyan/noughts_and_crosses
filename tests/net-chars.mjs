// Characters: each player picks one on the landing page, both screens show both, a change in the room reaches the other
// screen, the choice is remembered after a reload, and every character draws in the Obstacle race and in Skyway.   node net-chars.mjs <url>
import { chromium } from 'playwright';
const url = process.argv[2], fails = [];
const say = (ok, what, more) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${more ? ' (' + more + ')' : ''}`); if (!ok) fails.push(what); };
const b = await chromium.launch({ channel: 'chrome' });
const mk = async (name, ch, u, vp, touch) => {
  const ctx = await b.newContext({ viewport: vp, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 }), page = await ctx.newPage(); page.who = name;
  page.on('pageerror', e => fails.push(`${name}: script error: ${e}`));
  await page.goto(u); await page.fill('#nameInput', name);
  await page.click('#charBtn'); await page.waitForTimeout(250);
  const n = await page.evaluate(() => [...document.querySelectorAll('#charDlg button[data-ch]')].filter(e => e.getClientRects().length).length);
  const fit = await page.evaluate(() => { const r = document.getElementById('charDlg').getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && document.getElementById('charDlg').scrollHeight <= document.getElementById('charDlg').clientHeight + 1; });
  say(n >= 12, `${name}: the picker offers at least twelve characters`, `${n}`);
  say(fit, `${name}: the picker fits the screen without scrolling`);
  await page.click(`#charDlg button[data-ch=${ch}]`); await page.waitForTimeout(150);
  say(await page.evaluate(() => !document.getElementById('charDlg').open), `${name}: choosing a character closes the picker`);
  await page.click('#enterBtn'); return page;
};
const A = await mk('Ann', 'fox', url, { width: 1280, height: 760 }, false);
await A.waitForFunction(() => typeof S !== 'undefined' && S, null, { timeout: 30000 });
const B = await mk('Bo', 'panda', await A.evaluate(() => location.href), { width: 390, height: 664 }, true);
let ok = false; for (let i = 0; i < 80 && !ok; i++) { await B.waitForTimeout(500); ok = await B.evaluate(() => typeof S !== 'undefined' && !!S && me !== null && !document.getElementById('app').hidden); }
if (!ok) { console.log('FAIL the guest never joined the room'); await b.close(); process.exit(1); }
await A.waitForTimeout(800);
const seen = p => p.evaluate(() => S.seats.map(s => s.name + ':' + s.ch).join(' '));
const cards = p => p.evaluate(() => [...document.querySelectorAll('.seat[data-seat] .av')].map(e => e.dataset.ch + (e.style.backgroundImage.startsWith('url("data:image/png') ? '' : '?')).join(' '));
say(await seen(A) === 'Ann:fox Bo:panda', 'the host sees both characters', await seen(A));
say(await seen(B) === 'Ann:fox Bo:panda', 'the guest sees both characters', await seen(B));
say(await cards(A) === 'fox panda' && await cards(B) === 'fox panda', 'both seat cards show the faces on both screens', `${await cards(A)} / ${await cards(B)}`);
// a change in the room
await B.tap('.seat.me .av'); await B.waitForTimeout(250); await B.tap('#charDlg button[data-ch=frog]'); await A.waitForTimeout(1200);
say(await seen(A) === 'Ann:fox Bo:frog' && await cards(A) === 'fox frog', 'a change made in the room reaches the other screen', await seen(A));
await A.click('.seat.me .av'); await A.waitForTimeout(250); await A.click('#charDlg button[data-ch=mia]'); await A.waitForTimeout(1200);
say(await seen(B) === 'Ann:mia Bo:frog', "the host's change reaches the guest", await seen(B));
await A.click('.seat:not(.me) .av').catch(() => {}); await A.waitForTimeout(200);
say(await A.evaluate(() => !(document.getElementById('charDlg') || {}).open), "someone else's card does not open the picker");
// remembered after a reload
await B.reload(); await B.waitForTimeout(600);
say(await B.evaluate(() => myChar) === 'frog', 'the choice is remembered after a reload');
// every character draws, in the race and in Skyway
const drawn = await A.evaluate(() => {
  const out = [];
  for (const c of CHARS) {
    const cv = document.createElement('canvas'); cv.width = 120; cv.height = 160; const g = cv.getContext('2d');
    try { rcRunner(g, 50, 140, 2, 0, '#2f6fed', false, false, 1, 1, '', 0, false, false, false, c); } catch (e) { out.push(c.id + ': ' + e.message); continue; }
    const d = g.getImageData(0, 0, 120, 160).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
    if (n < 600) out.push(c.id + ': only ' + n + ' pixels drawn');
    if (!chPic(c.id).startsWith('data:image/png')) out.push(c.id + ': no face picture');
  }
  return out;
});
say(!drawn.length, 'every character draws as a runner and as a face', drawn.join('; '));
await A.evaluate(() => { startRound('skyway', null, null); push(); }); await A.waitForTimeout(4500);
const sky = await A.evaluate(async () => { const bad = []; const s = seatOf(me), keep = s.ch; for (const c of CHARS) { s.ch = c.id; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const gl = document.querySelector('#live').getContext('webgl2') || document.querySelector('#live').getContext('webgl'); if (gl && gl.getError()) bad.push(c.id); } s.ch = keep; return bad; });
say(!sky.length, 'every character draws in Skyway without a graphics error', sky.join(' '));
await b.close();
console.log(fails.length ? `chars: ${fails.length} problems` : 'chars: ok');
process.exit(fails.length ? 1 : 0);
