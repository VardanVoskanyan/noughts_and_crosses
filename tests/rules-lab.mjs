// Games in test (lab-*.js). For each: a full table plays itself by the game's own rules until it ends or clearly moves on, with nothing going wrong in the page;
// then one player against Milo on a phone upright, a phone sideways and a computer, tapping what is on screen, with the screen checked before and after.
import { launch, pageAudit, pageSetup } from './lib.mjs';
const b = await launch(), out = [], errs = [];
const say = (ok, text, why) => out.push(text + (ok ? '' : ` FAIL${why ? ': ' + why : ''}`));
const only = (process.env.ONLY || '').split(',').filter(Boolean);
{
  const page = await b.newPage({ viewport: { width: 1000, height: 700 } });
  page.on('pageerror', e => errs.push(String(e)));
  await page.goto(process.argv[2]); await page.waitForFunction(() => typeof LAB !== 'undefined' && typeof startRound === 'function');
  const games = (await page.evaluate(() => Object.keys(LAB).map(g => ({ g, max: GAMES[g].max, modes: (GAMES[g].modes || []).map(m => m.id), bot: !!LAB[g].bot, label: GAMES[g].label })))).filter(x => !only.length || only.includes(x.g));
  say(games.length > 0, `${games.length} games in test are registered`);
  for (const G of games) {
    say(await page.evaluate(g => !!GAMES[g].help && GAMES[g].help.length > 80 && !!GAMES[g].blurb && !!ICONS[g] && GAME_META[g].groups.every(x => ['board', 'cards', 'guess', 'action'].includes(x)), G.g), `${G.label}: has rules text, a tile and a category`);
    for (const n of [...new Set([2, G.max])]) for (const mode of (G.modes.length ? G.modes : [null])) {
      const where = `${G.label}${mode ? ' / ' + mode : ''}, ${n} players`;
      const okStart = await page.evaluate(pageSetup, [G.g, n, mode]).catch(() => false);
      if (!okStart) { say(false, `${where}: starts`); continue; }
      // every player who may act does what the game's own bot would do in their seat
      const res = await page.evaluate(async () => {
        const r0 = S.r, def = LAB[r0.game], t0 = Date.now(), snap = () => JSON.stringify(S.r);
        let moves = 0, refused = 0, changes = 0, last = snap(), leak = false;
        const hidden = () => !S.r.show && !S.r.over && !!labHost && Object.keys(labHost.secret).some(k => k !== 'at' && JSON.stringify(labHost.secret[k]).length > 3 && JSON.stringify(S.r).includes(`"${k}":${JSON.stringify(labHost.secret[k])}`));
        while (Date.now() - t0 < 30000 && S.r === r0 && !S.r.over) {
          for (const p of S.r.players) if (!S.r.over && labActive(S.r, p)) { const m = def.bot(S.r, { ...labApi(S.r), bot: p }); if (!m) continue; const before = snap(); hostOnData(p, { t: 'lab', d: m }); if (snap() === before) refused++; else moves++; }
          if (snap() !== last) { changes++; last = snap(); }
          if (hidden()) leak = true;
          await new Promise(f => setTimeout(f, 60));
        }
        const r = S.r, same = r === r0;
        return { same, over: r.over, winners: r.winners, moves, refused, changes, players: r.players, secs: Math.round((Date.now() - t0) / 1000),
                 leak };
      });
      say(res.same && res.moves > 0, `${where}: the table plays (${res.moves} moves in ${res.secs}s)`, res.same ? 'nobody could move' : 'the round was replaced while playing');
      say(res.refused <= res.moves * 0.5 + 2, `${where}: the game's own moves are accepted`, `${res.refused} refused`);
      say(res.over || res.changes > 3, `${where}: ${res.over ? 'reaches an end' : 'keeps moving on'}`, 'it stalled');
      if (res.over) say(res.winners.every(w => res.players.includes(w)), `${where}: the winners are players of the round`);
      say(!res.leak, `${where}: what the host keeps hidden is not sent to the players`);
      const st = await page.evaluate(() => { const s = statusOf(S.r); return s && typeof s.status === 'string' && s.status.length > 2 && !/undefined|NaN|null/.test(s.status + (s.detail || '')); });
      say(st, `${where}: the banner says something sensible at the end`);
    }
  }
  await page.close();

  // against Milo, by hand, on three screens
  for (const v of [{ name: 'phone upright', w: 390, h: 664, touch: true }, { name: 'phone sideways', w: 740, h: 360, touch: true }, { name: 'computer', w: 1280, h: 760, touch: false }]) {
    const ctx = await b.newContext({ viewport: { width: v.w, height: v.h }, hasTouch: v.touch, isMobile: v.touch, deviceScaleFactor: v.touch ? 2 : 1 }), p = await ctx.newPage();
    p.on('pageerror', e => errs.push(`${v.name}: ${e}`));
    await p.goto(process.argv[2]); await p.fill('#nameInput', 'Ann'); await p.click('#practiceBtn');
    await p.waitForFunction(() => typeof S !== 'undefined' && S && S.seats.length > 1); await p.waitForTimeout(400);
    for (const G of games.filter(x => x.bot)) {
      const where = `${G.label} on a ${v.name}`;
      await p.evaluate(g => { act({ t: 'pick', game: g }); }, G.g); await p.waitForTimeout(700);
      await p.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
      if (!await p.evaluate(g => !!S.r && S.r.game === g, G.g)) { say(false, `${where}: opens against Milo`); continue; }
      const a1 = [...new Set(await p.evaluate(pageAudit, v.touch))];
      say(!a1.length, `${where}: the opening screen is in order`, a1.join(' | '));
      let taps = 0;
      for (let k = 0; k < 14 && !(await p.evaluate(() => S.r.over)); k++) {
        if (await p.evaluate(() => isActive(S.r, me))) {
          const q = await p.evaluate(() => { const bs = [...document.querySelectorAll('#labPanel button')].filter(e => !e.disabled && e.getClientRects().length); if (!bs.length) { const cv = document.querySelector('#labPanel canvas'); if (!cv) return null; const c = cv.getBoundingClientRect(); return [c.left + c.width * (0.15 + Math.random() * 0.7), c.top + c.height * 0.8]; } const r = bs[Math.floor(Math.random() * bs.length)].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
          if (q) { if (v.touch) await p.touchscreen.tap(q[0], q[1]); else await p.mouse.click(q[0], q[1]); taps++; }
        }
        await p.waitForTimeout(330);
      }
      say(taps > 0, `${where}: there is something to tap (${taps} taps)`);
      const a2 = [...new Set(await p.evaluate(pageAudit, v.touch))];
      say(!a2.length, `${where}: the screen is in order after playing`, a2.join(' | '));
      await p.evaluate(() => document.getElementById('homeBtn').click()); await p.waitForTimeout(350);
      await p.evaluate(() => document.querySelectorAll('dialog[open] button').forEach(x => { if (/leave|yes|end/i.test(x.textContent)) x.click(); })); await p.waitForTimeout(250);
    }
    await ctx.close();
  }
}
await b.close();
for (const e of [...new Set(errs)]) out.push(`script error: ${e} FAIL`);
for (const l of out) console.log(l);
