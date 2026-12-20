import { firefox } from 'playwright';
const url = process.argv[2], secs = Number(process.argv[3] || 10);
const b = await firefox.launch({ firefoxUserPrefs: { 'media.peerconnection.ice.obfuscate_host_addresses': false, 'media.peerconnection.ice.loopback': true } });
const logs = [], t00 = Date.now(), T = () => ((Date.now() - t00) / 1000).toFixed(1);
const mk = async (name, u) => {
  const ctx = await b.newContext(), page = await ctx.newPage();
  page.on('pageerror', e => logs.push(T() + ' ' + name + ' PAGEERROR ' + e));
  page.on('console', m => { const x = m.text(); if (x.startsWith('CONN')) logs.push(T() + ' ' + name + ' ' + x); else if (m.type() === 'error') logs.push(T() + ' ' + name + ' err ' + x.slice(0, 160)); });
  await page.addInitScript(() => { addEventListener('DOMContentLoaded', () => { const c = document.getElementById('conn'), n = document.getElementById('notice'); new MutationObserver(() => console.log('CONN ' + c.textContent)).observe(c, { childList: true, characterData: true, subtree: true }); new MutationObserver(() => { if (!n.hidden) console.log('CONN notice: ' + n.textContent.slice(0, 120)); }).observe(n, { attributes: true }); }); });
  await page.goto(u); await page.fill('#nameInput', name); await page.click('#enterBtn');
  return page;
};
const A = await mk('Ann', url);
await A.waitForFunction(() => typeof S !== 'undefined' && S, null, { timeout: 30000 }).catch(() => logs.push('host never opened'));
logs.push(T() + ' host ready');
const B = await mk('Bo', await A.evaluate(() => location.href));
let ok = false; for (let i = 0; i < 60 && !ok; i++) { await B.waitForTimeout(500); ok = await B.evaluate(() => typeof S !== 'undefined' && !!S && me !== null && !document.getElementById('app').hidden); }
logs.push(T() + (ok ? ' guest joined' : ' guest NOT joined FAIL'));
if (ok) {
  await A.click('#gallery button[data-game="ttt"]').catch(e => logs.push('no ttt ' + e.message.slice(0, 80))); await A.click('#startBtn').catch(e => logs.push('no start ' + e.message.slice(0, 80)));
  await B.waitForTimeout(1500); logs.push(T() + ' guest sees game: ' + await B.evaluate(() => S.r && S.r.game));
  for (let i = 0; i < secs; i += 5) { await B.waitForTimeout(5000); const s = await B.evaluate(() => [document.getElementById('conn').textContent, !!(link && link.open), Date.now() - lastSeen].join('|')), h = await A.evaluate(() => S.seats.map(x => x.name + ':' + x.on).join(',') + '|' + conns.size); if (i % 20 === 0) logs.push(T() + ' guest ' + s + ' host ' + h); }
}
{
  // the host's page goes quiet for 20 s (as a dozing phone would), then comes back
  await A.evaluate(() => { beat = Date.now() - 20000; for (const [, k] of conns) k.seen = Date.now() - 20000; });
  await B.waitForTimeout(4000); logs.push(T() + ' after host doze: host ' + await A.evaluate(() => S.seats.map(x => x.name + ':' + x.on).join(',') + '|' + conns.size));
  // the guest reloads and rejoins by the invite link
  await B.reload(); await B.fill('#nameInput', 'Bo'); await B.click('#enterBtn'); const t1 = Date.now();
  let k = false; for (let i = 0; i < 60 && !k; i++) { await B.waitForTimeout(250); k = await B.evaluate(() => typeof S !== 'undefined' && !!S && me !== null && !isHost && !document.getElementById('app').hidden); }
  logs.push(T() + ' guest rejoin ' + (k ? 'ok in ' + (Date.now() - t1) + ' ms, game ' + await B.evaluate(() => S.r && S.r.game) : 'FAILED') + ' host ' + await A.evaluate(() => S.seats.map(x => x.name + ':' + x.on).join(',')));
  // the host reloads: it should get its room back and the guest should find it again
  await A.reload(); await A.fill('#nameInput', 'Ann'); await A.click('#enterBtn'); const t2 = Date.now();
  let h = false; for (let i = 0; i < 80 && !h; i++) { await A.waitForTimeout(250); h = await A.evaluate(() => typeof S !== 'undefined' && !!S && isHost && !document.getElementById('app').hidden); }
  logs.push(T() + ' host back ' + (h ? 'in ' + (Date.now() - t2) + ' ms' : 'FAILED: ' + await A.evaluate(() => document.getElementById('conn').textContent + ' host=' + isHost)));
  await B.waitForTimeout(12000); logs.push(T() + ' guest after host reload: ' + await B.evaluate(() => document.getElementById('conn').textContent + ' / ' + (document.getElementById('notice').hidden ? 'no notice' : document.getElementById('notice').textContent.slice(0, 90))) + ' host seats ' + await A.evaluate(() => S && S.seats.map(x => x.name + ':' + x.on).join(',')));
}
console.log(logs.join('\n')); await b.close();
