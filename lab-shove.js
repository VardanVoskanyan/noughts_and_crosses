/* Noughts & more, game in test: Shove. Five in a row on a board that never holds still: every move takes a tile from the edge
   and pushes it back in from another side, sliding a whole row or column along by one.
   cells: 25 numbers, row by row; -1 is a blank tile, 0 and 1 are the two players (in seat order). */
'use strict';
labGame((() => {
  let UI = null, R = null, BOX = null, sel = -1, selFor = '', shown = -1;
  const EDGE = [...Array(25).keys()].filter(i => { const r = i / 5 | 0, c = i % 5; return r === 0 || r === 4 || c === 0 || c === 4; });
  const LINES = (() => { const L = [], F = [0, 1, 2, 3, 4]; for (const k of F) { L.push(F.map(j => k * 5 + j)); L.push(F.map(j => j * 5 + k)); } L.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]); return L; })();
  const side = (r, p) => r.players.indexOf(p);
  // where a tile taken from i may be pushed back in: the far ends of its own row and column
  const DEST = [...Array(25).keys()].map(i => { const r = i / 5 | 0, c = i % 5; return [r * 5, r * 5 + 4, c, 20 + c].filter((j, k, a) => j !== i && a.indexOf(j) === k); });
  const stepOf = (f, t) => ((f / 5 | 0) === (t / 5 | 0) ? Math.sign(t - f) : Math.sign(t - f) * 5);
  function push(cells, f, t, s) { const b = cells.slice(), st = stepOf(f, t); for (let k = f; k !== t; k += st) b[k] = b[k + st]; b[t] = s; return b; }
  function lines(b) { const out = [null, null]; for (const L of LINES) { const v = b[L[0]]; if (v >= 0 && L.every(i => b[i] === v) && !out[v]) out[v] = L; } return out; }
  const W = [0, 1, 4, 12, 40, 0];
  function weigh(b, s) { let v = 0; for (const L of LINES) { let a = 0, o = 0; for (const i of L) { if (b[i] === s) a++; else if (b[i] === 1 - s) o++; } v += W[a] - W[o] * 1.1; } return v; }
  const undoes = (r, f, t, s) => !!r.prev && push(r.cells, f, t, s).join() === r.prev;
  function movesOf(b, s) { const m = []; for (const i of EDGE) if (b[i] === -1 || b[i] === s) for (const t of DEST[i]) m.push(i * 25 + t); return m; }
  let until = 0, nodes = 0;
  function search(b, s, depth, alpha, beta) {      // how good the position is for side s, who is to move
    if ((++nodes & 511) === 0 && Date.now() > until) throw 0;
    if (!depth) return weigh(b, s);
    let best = -1e9;
    for (const m of movesOf(b, s)) {
      const nb = push(b, m / 25 | 0, m % 25, s), w = lines(nb);
      const v = w[1 - s] ? -900 - depth : w[s] ? 900 + depth : -search(nb, 1 - s, depth - 1, -beta, -alpha);
      if (v > best) { best = v; if (v > alpha) { alpha = v; if (alpha >= beta) break; } }
    }
    return best;
  }
  const ARROW = (f, t) => { const st = stepOf(f, t); return st === 1 ? '←' : st === -1 ? '→' : st === 5 ? '↑' : '↓'; };
  function draw() {
    const r = R, ui = UI, g = BOX.querySelector('.sh-board'); if (!g) return;
    const s = side(r, ui.me), can = ui.can && s >= 0, aims = sel >= 0 ? DEST[sel].filter(t => !undoes(r, sel, t, s)) : [], path = [];
    if (r.last) for (let k = r.last.f, st = stepOf(r.last.f, r.last.t); ; k += st) { path.push(k); if (k === r.last.t) break; }
    g.style.setProperty('--lc', r.last ? ui.col(r.last.by) : 'transparent');
    g.style.setProperty('--c0', ui.col(r.players[0])); g.style.setProperty('--c1', ui.col(r.players[1]));
    g.classList.toggle('picking', can && sel < 0); g.classList.toggle('aiming', can && sel >= 0);
    [...g.children].forEach((e, i) => {
      const v = r.cells[i], take = can && EDGE.includes(i) && (v === -1 || v === s), aim = can && aims.includes(i);
      e.className = 'sh-cell' + (v >= 0 ? ' p' + v : '') + (take ? ' take' : '') + (i === sel ? ' sel' : '') + (aim ? ' aim' : '') + (r.win && r.win.includes(i) ? ' win' : '') + (r.also && r.also.includes(i) ? ' also' : '') + (r.last && r.last.t === i ? ' new' : '') + (r.last && r.last.f === i && sel < 0 ? ' from' : '') + (path.includes(i) && sel < 0 ? ' path' : '');
      e.disabled = !(take || aim);
      e.firstChild.textContent = aim ? ARROW(sel, i) : v === 0 ? '✕' : v === 1 ? '○' : '';
      e.setAttribute('aria-label', `row ${(i / 5 | 0) + 1}, column ${i % 5 + 1}: ${v < 0 ? 'blank' : ui.who(r.players[v])}${aim ? ', push in here' : take ? ', can be taken' : ''}`);
    });
    if (r.last && shown !== r.n && !(shown > r.n)) {      // (not after a take-back: nothing was pushed then)                 // the row that was pushed slides over by one, and the tile drops in at its end
      const st = stepOf(r.last.f, r.last.t), kids = g.children;
      for (let k = r.last.f; k !== r.last.t; k += st) { const e = kids[k]; e.style.setProperty('--sx', Math.abs(st) === 1 ? st : 0); e.style.setProperty('--sy', Math.abs(st) === 5 ? st / 5 : 0); e.classList.remove('slide'); void e.offsetWidth; e.classList.add('slide'); }
      const e = kids[r.last.t]; e.classList.remove('drop'); void e.offsetWidth; e.classList.add('drop');
    }
    shown = r.n;
    BOX.querySelector('.sh-tip').textContent = r.over || !can ? '' : sel >= 0 ? 'Now tap an arrow to push it in there.' : 'Tap a glowing tile on the edge to pick it up.';
  }
  return {
    id: 'shove', label: 'Shove', cat: 'Board', max: 2, back: true, hue: 'var(--p1)', time: '3–8 min', botDelay: 700,
    blurb: 'Five in a row on a board that slides. Take a tile from the edge, shove it back in.',
    help: 'The board is five by five tiles, all blank to begin with. On your turn take one tile from the outer edge: a blank one, or one that already shows your mark. Then push it back in, now showing your mark, at the far end of the same row or the same column. The whole line slides along by one to make room. You may never take a tile that shows the other player\'s mark, and a tile cannot go back where it came from. The first to have five of their marks in a line (across, down or corner to corner) wins. Careful: if your push completes a line for the other player, they win, even if it completes one for you as well. One more rule: your push may not simply put the whole board back exactly as it was before the other player\'s last move. Remember that a push moves every tile in that line, yours included, so marks do change places. The last move stays marked on the board: dashes ring the place the tile was taken from, and a solid ring shows where it went in. A move can be taken back unless that was switched off when the game was set up. After 150 moves without a winner the game is a draw.',
    icon: '<rect class="i-sg" x="8" y="8" width="32" height="32" rx="6"/><rect class="i-fa" x="12" y="20" width="7" height="7" rx="2"/><rect class="i-fb" x="20.500" y="20" width="7" height="7" rx="2"/><rect class="i-fa" x="29" y="20" width="7" height="7" rx="2"/><path class="i-sa" d="M2 23.500h7M6 20.500l3 3-3 3"/>',
    scene: [0, 1, 2, 3, 4].map(c => [0, 1, 2].map(r => `<rect class="${r === 1 ? 'a-pop' : ''}" x="${28 + c * 13}" y="${20 + r * 13}" width="11" height="11" rx="3" fill="${r === 1 ? (c % 2 ? 'var(--p1)' : 'var(--p0)') : 'var(--pv-ink)'}" opacity="${r === 1 ? 1 : 0.14}" style="--d:${c * 0.08}s"/>`).join('')).join('') + '<path d="M12 38.500h11M19 34.500l4 4-4 4" fill="none" stroke="var(--pv-ink)" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/>',
    fresh: ({ players }) => ({ turn: players[0], cells: Array(25).fill(-1), last: null, n: 0, win: null, also: null, own: false, prev: '' }),
    move(r, sid, d, api) {
      const s = side(r, sid);
      if (s < 0 || !Number.isInteger(d.f) || !Number.isInteger(d.t) || !EDGE.includes(d.f) || !(r.cells[d.f] === -1 || r.cells[d.f] === s) || !DEST[d.f].includes(d.t) || undoes(r, d.f, d.t, s)) return false;
      r.prev = r.cells.join(); r.cells = push(r.cells, d.f, d.t, s); r.last = { by: sid, f: d.f, t: d.t }; r.n++;
      const w = lines(r.cells);
      if (w[1 - s]) { r.win = w[1 - s]; r.also = w[s] || null; r.own = true; return api.finish([r.players[1 - s]]); }
      if (w[s]) { r.win = w[s]; return api.finish([sid]); }
      if (r.n >= 150) return api.finish([]);
      r.turn = api.next(sid);
    },
    bot(r, api) {
      const s = side(r, api.bot), ms = movesOf(r.cells, s).filter(m => !undoes(r, m / 25 | 0, m % 25, s));
      if (!ms.length) return null;
      let pick = ms[api.rnd(ms.length)];
      until = Date.now() + 200; nodes = 0;
      try {
        for (let depth = 1; depth <= 6; depth++) {
          let best = -1e9, at = pick;
          for (const m of ms) { const nb = push(r.cells, m / 25 | 0, m % 25, s), w = lines(nb), v = (w[1 - s] ? -900 - depth : w[s] ? 900 + depth : -search(nb, 1 - s, depth - 1, -1e9, 1e9)) + api.rnd(100) / 400; if (v > best) { best = v; at = m; } }
          pick = at; if (best > 800) break;
        }
      } catch (e) {}
      return { f: pick / 25 | 0, t: pick % 25 };
    },
    started: r => r.n > 0,
    status(r, ui) {
      if (r.over) { const by = r.last ? ui.who(r.last.by) : '', ot = r.last ? ui.who(r.players[1 - side(r, r.last.by)]) : '', your = by === 'You' ? 'Your' : by + "'s";
        return ui.over(!r.win ? 'No one made a line in 150 moves.' : r.own ? (r.also ? `${your} push made a line for both players, and then the other player wins: ${ot === 'You' ? 'you' : ot}.` : `${your} push slid ${ot === 'You' ? 'your' : ot + "'s"} tiles into a line of five.`) : 'Five in a line.', 'game', 'Play again'); }
      const l = r.last, st = l ? stepOf(l.f, l.t) : 0, said = l ? `${ui.who(l.by)} took the tile ringed with dashes and pushed it in from the ${st === 1 ? 'right' : st === -1 ? 'left' : st === 5 ? 'bottom' : 'top'}: that ${Math.abs(st) === 1 ? 'row' : 'column'} slid along by one.` : 'Blank tiles and your own can be taken. Five of your marks in a line wins.';
      return r.turn === ui.me ? { status: 'Your turn: take a tile from the edge', detail: said, tone: 'mine' } : { status: `${ui.nameOf(r.turn)}'s turn`, detail: said, tone: '' };
    },
    render(r, box, ui) {
      UI = ui; R = r; BOX = box;
      const key = r.n + ':' + r.turn + ':' + (r.over ? 1 : 0);
      if (selFor !== key) { sel = -1; selFor = key; }
      ui.paint(box, 'shell', b => {
        shown = -1;
        const g = ui.el('div', 'sh-board');
        for (let i = 0; i < 25; i++) { const c = ui.el('button', 'sh-cell'); c.type = 'button'; c.dataset.i = i; c.append(ui.el('span', 'sh-t')); g.append(c); }
        g.addEventListener('click', e => {
          const c = e.target.closest('.sh-cell'); if (!c || c.disabled || !UI.can) return;
          const i = +c.dataset.i;
          if (sel >= 0 && DEST[sel].includes(i) && !undoes(R, sel, i, side(R, UI.me))) { const f = sel; sel = -1; UI.beep([330, 440], 0.05); UI.act({ f, t: i }); return; }
          sel = sel === i ? -1 : i; UI.beep([sel >= 0 ? 520 : 392], 0.03); draw();
        });
        b.append(g, ui.el('p', 'sh-tip'));
      });
      draw();
    },
    css: `
      #labPanel.g-shove { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; container-type: size; width: 100%; height: 100%; }
      .sh-board { --u: min(calc((100cqw - 20px) / 5.5), calc((100cqh - 54px) / 5.5), 96px); display: grid; grid-template-columns: repeat(5, var(--u)); grid-template-rows: repeat(5, var(--u)); gap: calc(var(--u) * .08); padding: calc(var(--u) * .14); border-radius: calc(var(--u) * .3); background: color-mix(in srgb, var(--ink) 9%, var(--solid, #fff)); box-shadow: inset 0 2px 10px rgba(15, 20, 40, .12), 0 10px 30px rgba(15, 20, 40, .12); flex: none; overflow: hidden; }
      .sh-cell { padding: 0; min-width: 0; border-radius: calc(var(--u) * .2); border: 0; background: var(--solid, #fff); color: #fff; box-shadow: 0 2px 0 rgba(15, 20, 40, .14), inset 0 -3px 0 rgba(15, 20, 40, .06); font-size: calc(var(--u) * .5); font-weight: 900; line-height: 1; display: grid; place-items: center; transition: transform .14s ease, box-shadow .2s ease, background .2s ease; }
      .sh-cell:disabled { opacity: 1; cursor: default; }
      .sh-cell.p0 { background: var(--c0); } .sh-cell.p1 { background: var(--c1); }
      .sh-board.picking .sh-cell.take { box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 60%, transparent), 0 2px 0 rgba(15, 20, 40, .14); cursor: pointer; }
      .sh-board.aiming .sh-cell:not(.sel):not(.aim) { filter: saturate(.7) brightness(.96); }
      .sh-cell.sel { transform: scale(1.1) translateY(-4%); box-shadow: 0 10px 22px rgba(15, 20, 40, .3), 0 0 0 3px var(--accent); z-index: 2; }
      .sh-cell.aim { background: color-mix(in srgb, var(--accent) 22%, var(--solid, #fff)); color: var(--accent); box-shadow: 0 0 0 3px var(--accent); cursor: pointer; animation: shAim 1s ease-in-out infinite; }
      .sh-cell.aim.p0, .sh-cell.aim.p1 { color: #fff; background: color-mix(in srgb, var(--accent) 45%, var(--c0)); } .sh-cell.aim.p1 { background: color-mix(in srgb, var(--accent) 45%, var(--c1)); }
      .sh-cell.path { box-shadow: 0 0 0 2px color-mix(in srgb, var(--lc) 45%, transparent), 0 2px 0 rgba(15, 20, 40, .14); } .sh-cell.from { outline: 3px dashed var(--lc); outline-offset: -3px; } .sh-board .sh-cell.new:not(.sel):not(.aim) { box-shadow: 0 0 0 4px var(--lc), 0 2px 0 rgba(15, 20, 40, .14); }
      .sh-cell.also { box-shadow: 0 0 0 4px color-mix(in srgb, var(--ink) 45%, transparent); }
      .sh-cell.win { animation: shWin .7s ease 2; box-shadow: 0 0 0 4px var(--good, #1f9d6b); }
      .sh-cell.slide { animation: shSlide .5s cubic-bezier(.3, .7, .3, 1); } .sh-cell.drop { animation: shDrop .55s cubic-bezier(.2, .9, .3, 1.3); }
      @keyframes shSlide { from { transform: translate(calc(var(--sx) * 108%), calc(var(--sy) * 108%)); } }
      @keyframes shDrop { from { transform: scale(.4); opacity: 0; } }
      @keyframes shAim { 50% { box-shadow: 0 0 0 6px color-mix(in srgb, var(--accent) 35%, transparent); } }
      @keyframes shWin { 50% { transform: scale(1.12); } }
      .sh-tip { margin: 0; height: 1.3em; line-height: 1.3; font-size: .9rem; font-weight: 700; color: var(--muted); text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; width: 100%; flex: none; }
      @media (prefers-reduced-motion: reduce) { .sh-cell.slide, .sh-cell.drop, .sh-cell.aim, .sh-cell.win { animation: none; } }`,
  };
})());
