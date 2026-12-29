// The move that ends a game can be taken back by whoever made it, and the result is struck from the scores.
// Played in Shove from a position where one push completes a line for both players (so the other player wins).
import { launch } from './lib.mjs';
const b = await launch(), p = await b.newPage({ viewport: { width: 390, height: 664 }, hasTouch: true }), errs = [], out = [];
const say = (ok, text, why) => out.push(text + (ok ? '' : ` FAIL${why ? ': ' + why : ''}`));
p.on('pageerror', e => errs.push(String(e)));
await p.goto(process.argv[2]); await p.fill('#nameInput', 'Ann'); await p.click('#practiceBtn'); await p.waitForFunction(() => typeof S !== 'undefined' && S);
await p.evaluate(() => { startRound('shove'); push(); }); await p.waitForTimeout(1800); await p.evaluate(() => { const i = document.getElementById('intro'); if (i) i.hidden = true; });
await p.evaluate(() => { const B = s => [...s].map(c => (c === 'X' ? 0 : c === 'O' ? 1 : -1)); S.r.cells = B('OXOXO' + '_OXOO' + 'OX_XX' + 'XOXXX' + 'OXOOO'); S.r.n = 20; S.r.turn = me; S.r.prev = ''; push(); });
const sc = () => p.evaluate(() => JSON.stringify(S.scores.shove)), s0 = await sc(), c0 = await p.evaluate(() => S.r.cells.join());
await p.locator('.sh-cell').nth(21).click(); await p.locator('.sh-cell').nth(1).click(); await p.waitForTimeout(1500);
say(await p.evaluate(() => S.r.over && S.r.winners[0] === BOT_ID), 'a push that makes a line for both players ends the game with the other player winning');
say(/both players/.test(await p.locator('#detail').innerText()), 'the banner says why the game ended', await p.locator('#detail').innerText());
say((await sc()) !== s0, 'the win is on the score table');
say(await p.locator('#endCard [data-k=back]').isVisible(), 'the end card offers to take the move back');
await p.locator('#endCard [data-k=back]').click(); await p.waitForTimeout(600);
say(await p.evaluate(() => !S.r.over && S.r.turn === me), 'after taking it back the game is on again and it is my turn');
say((await p.evaluate(() => S.r.cells.join())) === c0, 'the board is as it was before the move');
say((await sc()) === s0 && await p.evaluate(() => S.history.length === 0), 'the result is struck from the scores and the history', await sc());
say(await p.locator('#endCard').isHidden(), 'the end card is gone');
await p.locator('.sh-cell').nth(5).click(); await p.locator('.sh-cell.aim').first().click();
say(await p.waitForFunction(() => S.r.n >= 22 || S.r.over, null, { timeout: 8000 }).then(() => true, () => false), 'play carries on: my next move is answered');
say(!errs.length, 'nothing went wrong in the page', errs.join(' | '));
console.log(out.join('\n')); await b.close();
