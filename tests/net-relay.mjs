import { firefox } from 'playwright';
const base = process.argv[2] || process.argv[2];
const b = await firefox.launch({ firefoxUserPrefs: { 'media.peerconnection.ice.obfuscate_host_addresses': false, 'media.peerconnection.ice.loopback': true } });
const errs = [], mk = async (name, u) => { const ctx = await b.newContext(), page = await ctx.newPage(); page.on('pageerror', e => errs.push(name + ' ' + e)); await page.goto(u); await page.fill('#nameInput', name); await page.click('#enterBtn'); return page; };
const A = await mk('Ann', base);
await A.waitForFunction(() => typeof S !== 'undefined' && S, null, { timeout: 30000 });
const link = await A.evaluate(() => location.href), t0 = Date.now();
const B = await mk('Bo', link.replace('#', '?relay=1#'));
let ok = false; for (let i = 0; i < 80 && !ok; i++) { await B.waitForTimeout(250); ok = await B.evaluate(() => typeof S !== 'undefined' && !!S && me !== null && !document.getElementById('app').hidden); }
console.log(ok ? `joined through the relay in ${Date.now() - t0} ms; link.relay=${await B.evaluate(() => !!(link && link.relay))}` : 'FAIL NOT joined: ' + await B.evaluate(() => document.getElementById('conn').textContent));
if (ok) {
  await A.click('#gallery button[data-game="ttt"]'); await A.click('#startBtn');
  await B.waitForFunction(() => S.r && S.r.game === 'ttt', null, { timeout: 8000 }).then(() => console.log('guest sees the game'), () => console.log('guest never saw the game'));
  // each plays in turn; time how long a guest's move takes to show on the guest's own screen (it goes to the host and back)
  const times = [];
  for (let k = 0; k < 6; k++) {
    const turnA = await A.evaluate(() => S.r.turn === me), P = turnA ? A : B, before = await B.evaluate(() => JSON.stringify(S.r));
    const idx = await P.evaluate(() => [...document.querySelectorAll('#board button')].findIndex(e => !e.disabled && !e.textContent.trim() && !e.classList.contains('own')));
    const t = Date.now(); await P.locator('#board button').nth(idx).click();
    await B.waitForFunction(x => JSON.stringify(S.r) !== x, before, { timeout: 8000 }).catch(() => console.log('move never arrived'));
    if (!turnA) times.push(Date.now() - t);
    if (await A.evaluate(() => S.r.over)) break;
  }
  console.log('guest move round trips (ms):', times.join(', '));
  await B.waitForTimeout(15000);
  console.log('after 15 s idle: guest', await B.evaluate(() => document.getElementById('conn').textContent + ' open=' + !!(link && link.open)), '| host seats', await A.evaluate(() => S.seats.map(x => x.name + ':' + x.on).join(',')));
  await B.close(); await A.waitForTimeout(1500); console.log('guest closed tab → host seats', await A.evaluate(() => S.seats.map(x => x.name + ':' + x.on).join(',')));
}
console.log('errors', errs); await b.close();
