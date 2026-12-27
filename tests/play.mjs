// Every game, on every screen size: nothing to scroll, the game, score and turn always clear, and moves that feel right.
import { webkit, firefox } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { launch, VIEWS, pageSetup, pageAudit, pageDialogAudit, pageFeelArm, pageFeelRead, ROOT } from './lib.mjs';

export async function run(base, { only, shots, views } = {}) {
  const fails = [], notes = [], add = (where, list) => { for (const x of list) fails.push(`${where}: ${x}`); };
  const shotDir = path.join(ROOT, 'tests', 'shots'); if (shots) fs.mkdirSync(shotDir, { recursive: true });
  const b = await launch(), engine = b.engine;
  let checked = 0;
  for (const v of VIEWS) {
    if (views && !views.includes(v.name)) continue;
    const ctx = await b.newContext({ viewport: { width: v.width, height: v.height }, hasTouch: v.touch, deviceScaleFactor: 1 }), page = await ctx.newPage(), errs = [];
    page.on('pageerror', e => errs.push(String(e)));
    const t0 = Date.now();
    await page.goto(base, { waitUntil: 'load' });
    const loadMs = Date.now() - t0;
    if (loadMs > 2500) fails.push(`${v.name} lobby: took ${loadMs}ms to load`);

    // the lobby itself
    const lobby = await page.evaluate(() => { const de = document.scrollingElement, b = document.getElementById('enterBtn').getBoundingClientRect(), i = document.getElementById('nameInput').getBoundingClientRect(); return { tall: de.scrollHeight - innerHeight, wide: de.scrollWidth - innerWidth, btn: b.bottom <= innerHeight && b.height >= 40, input: i.height >= 40 && i.bottom <= innerHeight }; });
    if (lobby.wide > 1) fails.push(`${v.name} lobby: scrolls sideways by ${lobby.wide}px`);
    if (!lobby.btn || !lobby.input) fails.push(`${v.name} lobby: the name field and the button to start are not both on the first screen`);
    if (shots) await page.screenshot({ path: path.join(shotDir, `${v.name}-lobby.png`) });

    await page.fill('#nameInput', 'Ann'); await page.click('#practiceBtn');
    const home = await page.evaluate(() => { const de = document.scrollingElement, cards = [...document.querySelectorAll('#gallery button')]; return { wide: de.scrollWidth - innerWidth, seen: cards.filter(c => { const b = c.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }).length, small: cards.filter(c => { const b = c.getBoundingClientRect(); return b.height < 44 || b.width < 44; }).length, n: cards.length }; });
    if (home.wide > 1) fails.push(`${v.name} game shelf: scrolls sideways by ${home.wide}px`);
    { const cut = await page.evaluate(() => [...document.querySelectorAll('#gallery .tile-g small')].filter(e => e.getClientRects().length && e.scrollHeight > e.clientHeight + 1).map(e => e.textContent.slice(0, 24))); if (cut.length) fails.push(`${v.name} game shelf: ${cut.length} descriptions are cut off ("${cut[0]}…")`); }
    if (home.seen < home.n) fails.push(`${v.name} game shelf: only ${home.seen} of ${home.n} games fit on the first screen`);
    // category tabs: each one lists its games, all on screen, names whole; against Milo the friend-only games are listed but do not start
    for (const tab of ['board', 'cards', 'guess', 'action', 'all']) {
      await page.evaluate(t => document.querySelector(`#gameFilters button[data-filter="${t}"]`).click(), tab); await page.waitForTimeout(350);
      const t = await page.evaluate(tab => { const cards = [...document.querySelectorAll('#gallery button')], want = Object.keys(GAMES).filter(g => !GAMES[g].hidden && (tab === 'all' || GAME_META[g].groups.includes(tab))).length, bar = document.getElementById('gameFilters'); return { n: cards.length, want, off: cards.filter(c => { const b = c.getBoundingClientRect(); return b.top < 0 || b.bottom > innerHeight || b.height < 44 || b.width < 44; }).length, cut: cards.filter(c => { const e = c.querySelector('b'); return e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().bottom > c.getBoundingClientRect().bottom || e.getBoundingClientRect().top < c.querySelector('svg').getBoundingClientRect().bottom - 2; }).length, tall: Math.max(...cards.map(c => c.getBoundingClientRect().height)), tabs: [...bar.children].filter(b => { const s = b.querySelector('span'); return s.scrollWidth > s.clientWidth + 1 || b.getBoundingClientRect().height < 36; }).length, on: bar.querySelectorAll('button.on').length }; }, tab);
      if (t.n !== t.want) fails.push(`${v.name} ${tab} tab: shows ${t.n} games, expected ${t.want}`);
      if (t.off) fails.push(`${v.name} ${tab} tab: ${t.off} games are off screen or too small to tap`);
      if (t.cut) fails.push(`${v.name} ${tab} tab: ${t.cut} game names are cut off or sit over the icon`);
      if (t.tall > 260) fails.push(`${v.name} ${tab} tab: tiles are stretched to ${Math.round(t.tall)}px tall`);
      if (t.tabs) fails.push(`${v.name} ${tab} tab: ${t.tabs} tab labels are cut off or too small`);
      if (t.on !== 1) fails.push(`${v.name} ${tab} tab: ${t.on} tabs look selected`);
      if (shots) await page.screenshot({ path: path.join(shotDir, `${v.name}-tab-${tab}.png`) });
    }
    { const r = await page.evaluate(async () => { const b = document.querySelector('#gallery button.friend'); if (!b) return 'none'; b.click(); await new Promise(r => setTimeout(r, 300)); return (S.game || document.getElementById('setup').open) ? 'opened' : 'ok'; }); if (r !== 'ok') fails.push(`${v.name} game shelf: ${r === 'none' ? 'the games Milo cannot play are not listed' : 'a game Milo cannot play opened against Milo'}`); }
    // a full room sees every game, not only the ones Milo can play
    const all = await page.evaluate(async () => { soloMode = false; document.body.classList.remove('solo'); render(); await new Promise(r => setTimeout(r, 400)); await Promise.race([Promise.all(document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('#gallery')).map(a => a.finished.catch(() => 0))), new Promise(r => setTimeout(r, 1500))]); const cards = [...document.querySelectorAll('#gallery button')]; const r = { n: cards.length, seen: cards.filter(c => { const b = c.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && b.height >= 44 && b.width >= 44; }).length, cut: cards.filter(c => { const t = c.querySelector('b'); return t && (t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().bottom > c.getBoundingClientRect().bottom); }).length, scroll: document.getElementById('home').scrollHeight - document.getElementById('home').clientHeight }; soloMode = true; document.body.classList.add('solo'); render(); return r; });
    if (all.seen < all.n) fails.push(`${v.name} full game list: only ${all.seen} of ${all.n} games fit on the first screen at a tappable size`);
    if (all.cut) fails.push(`${v.name} full game list: ${all.cut} game names are cut off`);
    if (all.scroll > 1) fails.push(`${v.name} full game list: scrolls by ${all.scroll}px`);
    if (shots) await page.screenshot({ path: path.join(shotDir, `${v.name}-shelf-solo.png`) });
    if (home.small) fails.push(`${v.name} game shelf: ${home.small} game cards are too small to tap`);
    if (shots) await page.screenshot({ path: path.join(shotDir, `${v.name}-shelf.png`) });

    for (const id of ['themeDlg', 'share']) {
      await page.evaluate(id => { if (id === 'themeDlg') renderAppearance(); document.getElementById(id).showModal(); }, id);
      await page.waitForTimeout(330);
      for (const p of await page.evaluate(pageDialogAudit, v.touch)) fails.push(`${v.name} ${id}: ${p}`);
      await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
    }
    const games = await page.evaluate(() => Object.keys(GAMES).map(g => ({ g, max: GAMES[g].max || 2, solo: SOLO_GAMES.includes(g) && !GAMES[g].canvas, live: LIVE_KINDS.includes(GAMES[g].kind), modes: (GAMES[g].modes || []).map(m => m.id) })));
    for (const G of games) {
      if (only && !only.includes(G.g)) continue;
      // 0) the setup dialog of every mode, and the rules, must fit the screen with nothing to scroll
      for (const mode of (G.modes.length ? G.modes : [null])) {
        await page.evaluate(([g, m]) => { document.querySelectorAll('dialog[open]').forEach(d => d.close()); S.r = null; render(); if (m) lastMode[g] = m; const was = soloMode; if (!SOLO_GAMES.includes(g)) soloMode = false; chooseGame(g); soloMode = was; }, [G.g, mode]);
        await page.waitForTimeout(330);
        for (const p of await page.evaluate(pageDialogAudit, v.touch)) fails.push(`${v.name} ${G.g}${mode ? '/' + mode : ''} setup: ${p}`);
        checked++;
        if (shots && mode === (G.modes[0] || null) && ['five', 'holdem', 'ttt'].includes(G.g)) await page.screenshot({ path: path.join(shotDir, `${v.name}-${G.g}-setup.png`) });
        await page.evaluate(() => { const h = document.querySelector('#setup [data-help]'); if (h) h.click(); });
        await page.waitForTimeout(300);
        if (await page.evaluate(() => !!document.querySelector('#helpDlg[open]'))) for (const p of await page.evaluate(pageDialogAudit, v.touch)) fails.push(`${v.name} ${G.g}${mode ? '/' + mode : ''} rules: ${p}`);
        await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach(d => d.close()));
      }
      // a) the opening position of every mode, with two players and with a full table
      for (const n of [...new Set([2, G.max])]) for (const mode of (G.modes.length ? G.modes : [null])) {
        const where = `${v.name} ${G.g}${mode ? '/' + mode : ''} ${n}p`;
        const ok = await page.evaluate(pageSetup, [G.g, n, mode]).catch(e => { fails.push(`${where}: could not start (${e.message.split('\n')[0]})`); return false; });
        if (!ok) continue;
        await page.waitForTimeout(G.live ? 350 : 240);
        add(where, await page.evaluate(pageAudit, v.touch)); checked++;
        if (shots && n === G.max && mode === (G.modes[0] || null)) await page.screenshot({ path: path.join(shotDir, `${v.name}-${G.g}.png`) });
      }
      // b) a real game against Milo, tapping like a player would: checked after every move, and the first moves timed
      if (G.solo && !G.live) {
        const where = `${v.name} ${G.g} solo`;
        await page.evaluate(g => { soloMode = true; clearTimeout(botTimer); isHost = true; initState(); S.seats.push({ id: BOT_ID, name: 'Milo', on: true, c: 1, bot: true }); document.body.classList.add('solo'); startRound(g, null, null); push(); }, G.g);
        await page.waitForTimeout(150);
        let moved = 0;
        for (let k = 0; k < 14; k++) {
          const st = await page.evaluate(() => ({ over: S.r.over, mine: isActive(S.r, me) || (S.r.kind === 'liars' && S.r.phase === 'show') || (S.r.kind === 'holdem' && S.r.phase !== 'bet') }));
          if (st.over) break;
          if (!st.mine) { await page.waitForTimeout(250); continue; }
          const target = await page.evaluate(() => { const bs = [...document.querySelectorAll('#arena button')].filter(e => !e.disabled && !e.closest('[hidden]') && e.getBoundingClientRect().width > 0 && (q => { const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !!t && (t === e || e.contains(t)); })(e.getBoundingClientRect()) && !/fold|call the|^call$/i.test(e.textContent.trim())); const pick = bs.find(e => e.matches('#setsPanel .pkActs > button, #setsPanel .pkBtns button:not(.on)')) || bs.find(e => e.matches('.hint, .free, .aim')) || bs.find(e => e.matches('#tgrid.pairs button:not(.up):not(.done), #setsPanel .lrRanks button:not(.on)')) || bs.find(e => e.matches('#board button, #nest button, #tgrid button') && !e.textContent.trim() && !e.className.match(/\bp\d|taken|done|own|burned/)) || bs[bs.length - 1]; if (!pick) return null; const r = pick.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: (pick.id || pick.className || pick.textContent).toString().slice(0, 30) }; });
          if (!target) { await page.waitForTimeout(250); continue; }
          const timed = moved < 3;
          if (timed) await page.evaluate(pageFeelArm);
          await page.mouse.click(target.x, target.y);
          moved++;
          if (timed) { await page.waitForTimeout(2700); add(`${where} move ${moved} (${target.label})`, await page.evaluate(pageFeelRead)); }
          else await page.waitForTimeout(G.g === 'five' ? 480 : 160);   // five in a row: let the camera come to rest first
          add(`${where} after move ${moved}`, await page.evaluate(pageAudit, v.touch)); checked++;
        }
        if (!moved) fails.push(`${where}: found nothing to tap`);
        if (shots) await page.screenshot({ path: path.join(shotDir, `${v.name}-${G.g}-solo.png`) });
      }
      // b2) the open board, played for real: the camera must keep the game in view with nobody scrolling
      if (G.g === 'five') {
        await page.evaluate(pageSetup, ['five', 2, 'points']);
        await page.waitForTimeout(250);
        const spread = [[0,0],[0,1],[1,0],[1,1],[2,0],[-1,0],[3,0],[2,2],[-2,2],[5,1],[4,-3],[-3,-2],[6,3],[-5,4],[7,-4],[-6,-5],[8,5],[9,6],[-8,7],[10,-7]];
        for (const [k, [x, y]] of spread.entries()) {
          await page.evaluate(([x, y]) => { const r = S.r, n = r.cols; if (!window.__o || window.__o.id !== r.turnId) window.__o = { id: r.turnId, n, mid: Math.floor(n / 2) }; const off = (n - window.__o.n) / 2, keep = me; me = r.turn; act({ t: 'play', i: (window.__o.mid + off + y) * n + window.__o.mid + off + x }); me = keep; render(); }, [x, y]);
          await page.waitForTimeout(430);
          add(`${v.name} five/points played, move ${k + 1}`, await page.evaluate(pageAudit, v.touch)); checked++;
        }
        if (shots) await page.screenshot({ path: path.join(shotDir, `${v.name}-five-open.png`) });
      }
      // b3) handling the big boards with a real mouse and real fingers: a press places, a drag moves, and neither is mistaken for the other
      if (G.g === 'five') for (const mode of ['points', 'large', null]) {
        const where = `${v.name} five/${mode || 'classic'} handling`, bad = s => fails.push(`${where}: ${s}`);
        await page.evaluate(pageSetup, ['five', 2, mode]);
        await page.waitForTimeout(450);
        await page.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
        const look = () => page.evaluate(() => { const a = document.getElementById('arena').getBoundingClientRect(), b = document.getElementById('board').getBoundingClientRect(), r = S.r; return { pan: document.getElementById('arena').classList.contains('pan'), a: { x: a.left, y: a.top, w: a.width, h: a.height }, b: { x: b.left, y: b.top, w: b.width, h: b.height }, cell: b.width / r.cols, n: r.cols, mine: r.cells.filter(c => c !== -1).length, turn: r.turn }; });
        const free = () => page.evaluate(() => { const A = document.getElementById('arena').getBoundingClientRect(), cx = A.left + A.width / 2, cy = A.top + A.height / 2; let best = null; for (const b of document.querySelectorAll('#board button')) { if (S.r.cells[b.dataset.i] !== -1) continue; const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2; if (q.left < A.left || q.right > A.right || q.top < A.top || q.bottom > A.bottom) continue; const d = Math.hypot(x - cx, y - cy); if (!best || d < best.d) best = { d, x, y, i: Number(b.dataset.i) }; } return best; });
        const myTurn = () => page.evaluate(() => { me = S.r.turn; render(); });
        let L = await look();
        if (L.cell < 33.5) bad(`squares are ${Math.round(L.cell)}px wide: too small to hit comfortably`);
        // a press that wobbles a few pixels still places the mark, at once
        await myTurn();
        let f = await free();
        if (!f) bad('no free square on screen');
        else if (v.touch) await page.touchscreen.tap(f.x, f.y);
        else { await page.mouse.move(f.x - 2, f.y - 1); await page.mouse.down(); await page.mouse.move(f.x + 2, f.y + 2); await page.mouse.up(); }
        await page.waitForTimeout(120);
        if (f && await page.evaluate(i => S.r.cells[i] === -1, f.i)) bad('a press on a free square did not place a mark');
        if (f) { const q = await page.evaluate(i => { const b = document.querySelector(`#board button[data-i="${i}"]`); return !!b.querySelector('svg, .mk') || b.textContent.trim().length > 0; }, f.i); if (!q) bad('the mark is not drawn 120ms after the press'); }
        await page.waitForTimeout(400);
        L = await look();
        if (!L.pan) { add(where, await page.evaluate(pageAudit, v.touch)); checked++; continue; }   // the whole board is on screen: nothing to move
        const roomX = Math.max(0, L.b.w - L.a.w), roomY = Math.max(0, L.b.h - L.a.h);
        if (roomX < 30 && roomY < 30) bad('the board is shown through a window but there is nowhere to move it');
        // a drag moves the board with the pointer, step for step, and places nothing
        await myTurn();
        const sx = L.a.x + L.a.w * 0.6, sy = L.a.y + L.a.h * 0.6, before = L;
        const moves = [[-30, -24], [-60, -48], [-90, -72]];
        const follow = async (dx, dy, label) => { const n = await look(), wantX = Math.max(before.a.x + before.a.w - before.b.w - before.b.x, Math.min(before.a.x - before.b.x, dx)), wantY = Math.max(before.a.y + before.a.h - before.b.h - before.b.y, Math.min(before.a.y - before.b.y, dy)); const ex = roomX > 1 ? wantX : 0, ey = roomY > 1 ? wantY : 0; if (Math.abs(n.b.x - before.b.x - ex) > 2.5 || Math.abs(n.b.y - before.b.y - ey) > 2.5) bad(`${label}: after moving ${dx},${dy} the board moved ${Math.round(n.b.x - before.b.x)},${Math.round(n.b.y - before.b.y)} (should be ${Math.round(ex)},${Math.round(ey)})`); return n; };
        if (v.touch) {
          const fire = (type, x, y, id = 1) => page.evaluate(([type, x, y, id]) => { const t = type === 'pointerdown' ? document.elementFromPoint(x, y) : window; t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1 })); }, [type, x, y, id]);
          await fire('pointerdown', sx, sy); await fire('pointermove', sx - 14, sy - 14);
          for (const [dx, dy] of moves) { await fire('pointermove', sx - 14 + dx, sy - 14 + dy); await follow(dx, dy, 'finger drag'); }
          await fire('pointerup', sx - 104, sy - 86);
          await page.waitForTimeout(700);
          if ((await look()).mine !== before.mine) bad('dragging the board with a finger placed a mark');
          // pinch: the squares grow, and the square between the fingers stays there
          const p0 = await look(), mx = p0.a.x + p0.a.w / 2, my = p0.a.y + p0.a.h / 2;
          const under = () => page.evaluate(([x, y]) => { const b = document.getElementById('board').getBoundingClientRect(); return [(x - b.left) / (b.width / S.r.cols), (y - b.top) / (b.height / S.r.rows)]; }, [mx, my]);
          const u0 = await under();
          await fire('pointerdown', mx - 40, my, 1); await fire('pointerdown', mx + 40, my, 2);
          await fire('pointermove', mx - 50, my, 1); await fire('pointermove', mx + 50, my, 2);
          const p1 = await look(), u1 = await under();
          if (Math.abs(p1.cell / p0.cell - 1.25) > 0.04) bad(`pinching fingers 25% apart changed the squares from ${p0.cell.toFixed(1)} to ${p1.cell.toFixed(1)}px`);
          if (Math.hypot(u1[0] - u0[0], u1[1] - u0[1]) > 0.12) bad('the board slides away from between the fingers while pinching');
          await fire('pointerup', mx - 50, my, 1); await fire('pointerup', mx + 50, my, 2);
          await page.waitForTimeout(300);
          const p2 = await look();
          if (Math.abs(p2.cell - p1.cell) > 1) bad('the zoom jumps when the fingers lift');
          if (p2.mine !== before.mine) bad('pinching placed a mark');
        } else {
          await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx - 10, sy - 10);
          for (const [dx, dy] of moves) { await page.mouse.move(sx - 10 + dx, sy - 10 + dy); await follow(dx, dy, 'mouse drag'); }
          await page.mouse.up();
          await page.waitForTimeout(700);
          if ((await look()).mine !== before.mine) bad('dragging the board with the mouse placed a mark');
          // the wheel slides the board; Ctrl and the wheel zoom on the pointer
          const w0 = await look(); await page.mouse.wheel(0, -60); await page.waitForTimeout(60); const w1 = await look();
          const wy = Math.min(60, w0.a.y - w0.b.y);
          if (roomY > 1 && Math.abs(w1.b.y - w0.b.y - wy) > 2.5) bad(`scrolling 60px moved the board ${Math.round(w1.b.y - w0.b.y)}px`);
          const cx = w1.a.x + w1.a.w * 0.4, cy = w1.a.y + w1.a.h * 0.4;
          const under = () => page.evaluate(([x, y]) => { const b = document.getElementById('board').getBoundingClientRect(); return [(x - b.left) / (b.width / S.r.cols), (y - b.top) / (b.height / S.r.rows)]; }, [cx, cy]);
          await page.mouse.move(cx, cy); const u0 = await under();
          await page.keyboard.down('Control'); await page.mouse.wheel(0, -20); await page.keyboard.up('Control'); await page.waitForTimeout(40);
          const z1 = await look(), u1 = await under();
          if (z1.cell <= w1.cell * 1.05) bad(`Ctrl and the wheel did not zoom in (${w1.cell.toFixed(1)} to ${z1.cell.toFixed(1)}px)`);
          if (Math.hypot(u1[0] - u0[0], u1[1] - u0[1]) > 0.12) bad('zooming does not stay on the pointer');
          await page.waitForTimeout(400);
          if (Math.abs((await look()).cell - z1.cell) > 1) bad('the zoom jumps after it settles');
        }
        // straight after moving the board, a press still places a mark
        await myTurn(); f = await free();
        if (f) { const c0 = (await look()).mine; if (v.touch) await page.touchscreen.tap(f.x, f.y); else await page.mouse.click(f.x, f.y); await page.waitForTimeout(150); if ((await look()).mine !== c0 + 1) bad('after moving the board, a press no longer places a mark'); }   // counted, because an open board renumbers its squares when it grows
        await page.waitForTimeout(450);
        // a mark in the middle of the screen must not make the board shift under the player
        await myTurn(); f = await free();
        if (f) { const s0 = await look(); if (v.touch) await page.touchscreen.tap(f.x, f.y); else await page.mouse.click(f.x, f.y); await page.waitForTimeout(500); const s1 = await look(); if (s1.n === s0.n && (Math.abs(s1.b.x - s0.b.x) > 1 || Math.abs(s1.b.y - s0.b.y) > 1)) bad(`placing a mark in the middle of the screen shifted the board by ${Math.round(s1.b.x - s0.b.x)},${Math.round(s1.b.y - s0.b.y)}px`); }
        // the other player's mark, played out of sight, is brought into view
        const far = await page.evaluate(() => { const A = document.getElementById('arena').getBoundingClientRect(); let pick = -1; for (const b of document.querySelectorAll('#board button')) { const q = b.getBoundingClientRect(); if (S.r.cells[b.dataset.i] === -1 && (q.right < A.left - 40 || q.bottom < A.top - 40 || q.left > A.right + 40 || q.top > A.bottom + 40)) { pick = Number(b.dataset.i); break; } } if (pick < 0) return false; const keep = me; me = S.r.turn; act({ t: 'play', i: pick }); me = keep; render(); return true; });
        if (far) { await page.waitForTimeout(500); const seen = await page.evaluate(() => { const A = document.getElementById('arena').getBoundingClientRect(), l = document.querySelector('#board button.last'); if (!l) return false; const q = l.getBoundingClientRect(); return q.left >= A.left - 1 && q.top >= A.top - 1 && q.right <= A.right + 1 && q.bottom <= A.bottom + 1; }); if (!seen) bad('a mark played out of sight was not brought into view'); }
        // the buttons in the corner
        const z0 = await look(); await page.click('#zoomOut'); await page.waitForTimeout(520); const z2 = await look();
        if (z2.cell >= z0.cell - 1) bad('the zoom-out button did nothing');
        await page.click('#zoomIn'); await page.waitForTimeout(520);
        await page.click('#findLast'); await page.waitForTimeout(450);   // the way back to the play
        if (await page.evaluate(() => S.r.last >= 0 && cam.own)) bad('the button that goes to the last move does not hand the board back to the camera');
        add(where, await page.evaluate(pageAudit, v.touch)); checked++;
        if (shots) await page.screenshot({ path: path.join(shotDir, `${v.name}-five-${mode || 'classic'}-handled.png`) });
      }
      // c) the real-time games: frames while racing
      if (G.live) {
        const where = `${v.name} ${G.g} running`;
        await page.evaluate(pageSetup, [G.g, 2, null]);
        await page.waitForTimeout(3400);
        const fr = await page.evaluate(() => new Promise(res => { const g = []; let last = 0; const tick = t => { if (last) g.push(t - last); last = t; if (g.length < 120) requestAnimationFrame(tick); else { g.sort((a, b) => a - b); res({ p95: g[Math.floor(g.length * 0.95)], long: g.filter(x => x > 60).length }); } }; requestAnimationFrame(tick); }));
        if (fr.p95 > 34) fails.push(`${where}: choppy, 1 frame in 20 takes over ${Math.round(fr.p95)}ms`);
        if (fr.long > 2) fails.push(`${where}: ${fr.long} dropped frames in two seconds`);
        add(where, await page.evaluate(pageAudit, v.touch)); checked++;
        if (shots) await page.screenshot({ path: path.join(shotDir, `${v.name}-${G.g}-run.png`) });
      }
    }
    for (const e of [...new Set(errs)]) fails.push(`${v.name}: script error: ${e}`);
    await ctx.close();
  }
  await b.close();
  notes.push(`${checked} screens checked in ${engine}`);
  return { fails, notes };
}
