/* Noughts & more, game in test: Spread. Pieces on a 7 by 7 board. A piece copies itself to a square next door, or jumps two squares away;
   every enemy piece touching the square it lands on changes sides. Most pieces when nobody can move wins. */
'use strict';
labGame((() => {
  const N = 7;
  let UI = null, R = null, sel = -1, selFor = '';
  const xy = i => [i % N, Math.floor(i / N)], dist = (a, b) => { const [ax, ay] = xy(a), [bx, by] = xy(b); return Math.max(Math.abs(ax - bx), Math.abs(ay - by)); };
  const around = (i, d) => { const [x, y] = xy(i), out = []; for (let dy = -d; dy <= d; dy++) for (let dx = -d; dx <= d; dx++) { const nx = x + dx, ny = y + dy; if ((dx || dy) && nx >= 0 && ny >= 0 && nx < N && ny < N) out.push(ny * N + nx); } return out; };
  const targets = (cells, f) => around(f, 2).filter(t => cells[t] === -1);
  const movesOf = (cells, p) => { const out = []; cells.forEach((o, f) => { if (o === p) for (const t of targets(cells, f)) out.push([f, t]); }); return out; };
  const apply = (cells, p, f, t) => { const b = cells.slice(); if (dist(f, t) === 2) b[f] = -1; b[t] = p; for (const j of around(t, 1)) if (b[j] !== -1 && b[j] !== p) b[j] = p; return b; };
  const count = (cells, p) => cells.filter(o => o === p).length;
  function advance(r, api, from) {               // the next player who can move; if nobody can, the game is over
    let p = from;
    for (let k = 0; k < r.players.length; k++) { p = api.next(p); if (movesOf(r.cells, p).length) { r.turn = p; return; } }
    const top = Math.max(...r.players.map(q => count(r.cells, q)));
    api.finish(r.players.filter(q => count(r.cells, q) === top));
  }
  return {
    id: 'spread', label: 'Spread', cat: 'Board', max: 4, hue: 'var(--p0)', time: '4–10 min', botDelay: 1000,
    blurb: 'Copy or jump, and turn every piece you touch.',
    help: 'Tap one of your pieces, then an empty square. A square right next to the piece (diagonals count) gets a copy of it: you gain a piece. A square two away is a jump: the piece moves there and leaves its old square empty. Either way, every enemy piece touching the square you land on becomes yours. A player who cannot move is skipped. When nobody can move, the player with the most pieces wins.',
    icon: '<rect class="i-sg" x="8" y="8" width="32" height="32" rx="6"/><circle class="i-fa" cx="17" cy="17" r="5"/><circle class="i-fa" cx="27" cy="21" r="5"/><circle class="i-fb" cx="31" cy="31" r="5"/><path class="i-sa" d="M20 18.500l3 1.200"/>',
    scene: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [2, 1, 1], [3, 2, 1], [2, 2, 0], [3, 1, 1]].map(([x, y, c], k) => `<circle class="a-pop" cx="${39 + x * 14}" cy="${26 + y * 14}" r="5.500" fill="var(--p${c})" style="--d:${k * 0.09}s"/>`).join(''),
    fresh({ players }) {
      const cells = Array(N * N).fill(-1), c = [0, N * N - 1, N - 1, N * (N - 1)];
      if (players.length === 2) { cells[c[0]] = cells[c[1]] = players[0]; cells[c[2]] = cells[c[3]] = players[1]; } else players.forEach((p, k) => { cells[c[k]] = p; });
      return { turn: players[0], cells, last: null };
    },
    move(r, sid, d, api) {
      const { f, t } = d;
      if (!Number.isInteger(f) || !Number.isInteger(t) || r.cells[f] !== sid || r.cells[t] !== -1 || t < 0 || t >= N * N || dist(f, t) > 2 || dist(f, t) < 1) return false;
      const before = count(r.cells, sid);
      r.cells = apply(r.cells, sid, f, t);
      r.last = { by: sid, f, t, jump: dist(f, t) === 2, got: count(r.cells, sid) - before };
      advance(r, api, sid);
    },
    bot(r, api) {
      const me = api.bot, foes = r.players.filter(p => p !== me);
      let best = null, top = -999;
      for (const [f, t] of movesOf(r.cells, me)) {
        const b = apply(r.cells, me, f, t);
        let reply = 0;
        for (const q of foes) for (const [f2, t2] of movesOf(b, q)) { const g = count(apply(b, q, f2, t2), q) - count(b, q); if (g > reply) reply = g; }
        const v = (count(b, me) - count(r.cells, me)) * 2 - reply * 1.5 + api.rnd(10) / 100;
        if (v > top) { top = v; best = { f, t }; }
      }
      return best;
    },
    started: r => !!r.last,
    score: (r, id) => ({ v: count(r.cells, id), unit: 'pieces' }),
    status(r, ui) {
      const l = r.last, score = r.players.map(p => `${ui.who(p)} ${count(r.cells, p)}`).join(' · ');
      if (r.over) return ui.over(score, 'game', 'Play again');
      const said = l ? `${ui.who(l.by)} ${l.jump ? 'jumped' : 'copied'}: ${l.got >= 0 ? '+' : ''}${l.got}.` : 'Next door makes a copy. Two away is a jump.';
      return r.turn === ui.me ? { status: sel >= 0 ? 'Now tap an empty square' : 'Your turn: tap one of your pieces', detail: said, tone: 'mine' } : { status: `${ui.nameOf(r.turn)}'s turn`, detail: said, tone: '' };
    },
    render(r, box, ui) {
      UI = ui; R = r;
      const key = `${r.turnId}:${r.cells.join('')}:${r.turn}`;
      if (selFor !== key) { sel = -1; selFor = key; }
      if (ui.can && sel < 0) { const mine = r.cells.map((o, i) => (o === ui.me && targets(r.cells, i).length ? i : -1)).filter(i => i >= 0); if (mine.length === 1) sel = mine[0]; }
      ui.paint(box, 'shell', b => {
        const g = ui.el('div', 'sp-grid');
        for (let i = 0; i < N * N; i++) { const c = ui.el('button', '', ''); c.type = 'button'; c.dataset.i = i; c.append(ui.el('i')); g.append(c); }
        g.addEventListener('click', e => {
          const t = e.target.closest('button'); if (!t || !UI.can) return;
          const i = +t.dataset.i;
          if (R.cells[i] === UI.me) { sel = sel === i ? -1 : i; return draw(); }
          if (sel >= 0 && R.cells[i] === -1 && dist(sel, i) <= 2) { const f = sel; sel = -1; UI.act({ f, t: i }); }
        });
        b.append(g);
      });
      draw();
      function draw() {
        const g = box.querySelector('.sp-grid'), r2 = R, can = UI.can;
        [...g.children].forEach((c, i) => {
          const o = r2.cells[i], d = sel >= 0 && o === -1 ? dist(sel, i) : 9;
          const cls = (o !== -1 ? 'on' : '') + (i === sel ? ' sel' : '') + (can && d === 1 ? ' near' : can && d === 2 ? ' far' : '') + (r2.last && r2.last.t === i ? ' last' : '') + (can && o === UI.me && targets(r2.cells, i).length ? ' mine' : '');
          if (c.className !== cls) c.className = cls;
          c.style.setProperty('--pc', o === -1 ? 'transparent' : UI.col(o));
          c.setAttribute('aria-label', o === -1 ? 'Empty square' : `${UI.who(o)} piece`);
        });
      }
    },
    css: `
      .sp-grid { --s: min(calc((100cqw - 12px) / 7), calc((100cqh - 12px) / 7), 78px); display: grid; grid-template-columns: repeat(7, var(--s)); grid-auto-rows: var(--s); border-radius: 16px; overflow: hidden; background: var(--solid, #fff); box-shadow: 0 0 0 1px var(--line), var(--shadow); flex: none; }
      .sp-grid button { position: relative; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ink) 9%, transparent); min-height: 0; }
      .sp-grid button i { position: absolute; inset: 14%; border-radius: 50%; background: var(--pc); transform: scale(0); transition: transform .22s cubic-bezier(.3, 1.5, .5, 1), background-color .25s ease; }
      .sp-grid button.on i { transform: scale(1); box-shadow: inset 0 -4px 0 rgba(0, 0, 0, .16); }
      .sp-grid button.mine i { box-shadow: inset 0 -4px 0 rgba(0, 0, 0, .16), 0 0 0 2px var(--solid, #fff), 0 0 0 4px color-mix(in srgb, var(--pc) 50%, transparent); }
      .sp-grid button.sel i { transform: scale(1.12); box-shadow: 0 0 0 3px var(--solid, #fff), 0 0 0 6px var(--pc); }
      .sp-grid button.near { background: color-mix(in srgb, var(--accent) 26%, transparent); }
      .sp-grid button.far { background: color-mix(in srgb, var(--accent) 10%, transparent); }
      .sp-grid button.near::after, .sp-grid button.far::after { content: ""; position: absolute; inset: 40%; border-radius: 50%; background: var(--accent); opacity: .7; }
      .sp-grid button.far::after { inset: 44%; opacity: .4; }
      .sp-grid button.last { box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--pc) 55%, transparent); }`,
  };
})());
