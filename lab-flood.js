/* Noughts & more, game in test: Colour flood. Everyone starts in a corner of a field of coloured tiles. On your turn you pick a colour:
   your territory turns that colour and swallows every tile of that colour it touches. Most tiles when the field is full wins. */
'use strict';
labGame((() => {
  const COLS = ['#e2533a', '#f0ad2b', '#3fae78', '#2f86de', '#8a5cd8', '#e56aa5'], NAMES = ['Red', 'Amber', 'Green', 'Blue', 'Violet', 'Pink'];
  const sizeOf = (mode, n) => (mode === 'small' ? 9 : mode === 'large' ? 15 : n > 2 ? 14 : 12);
  const corners = (N, n) => [0, N * N - 1, N - 1, N * (N - 1)].slice(0, n);
  const near = (i, N) => { const x = i % N, out = []; if (x) out.push(i - 1); if (x < N - 1) out.push(i + 1); if (i >= N) out.push(i - N); if (i < N * N - N) out.push(i + N); return out; };
  // The tiles player `p` would own after choosing colour `c`: the territory grows through every tile of that colour it can reach.
  const grow = (cells, owner, N, p, c) => {
    const got = [], seen = new Set(), todo = [];
    owner.forEach((o, i) => { if (o === p) { seen.add(i); todo.push(i); } });
    while (todo.length) for (const j of near(todo.pop(), N)) if (!seen.has(j) && owner[j] === -1 && cells[j] === c) { seen.add(j); got.push(j); todo.push(j); }
    return got;
  };
  const count = (r, p) => r.owner.filter(o => o === p).length;
  const allowed = (r, p) => COLS.map((_, c) => c).filter(c => !r.players.some(q => r.cur[q] === c));   // not your own colour, and not a colour somebody else is wearing
  const take = (r, p, c) => { for (const j of grow(r.cells, r.owner, r.n, p, c)) r.owner[j] = p; r.cur[p] = c; r.owner.forEach((o, i) => { if (o === p) r.cells[i] = c; }); };
  const stuck = r => r.owner.every(o => o !== -1) || r.players.every(p => COLS.every((_, c) => !grow(r.cells, r.owner, r.n, p, c).length));

  return {
    id: 'flood', label: 'Colour flood', cat: 'Board', max: 4, hue: 'var(--p1)', time: '3–8 min',
    blurb: 'Pick a colour, swallow the tiles around you, own the most.',
    help: 'Everyone starts in a corner of a field of coloured tiles. On your turn pick one of the six colours: all of your territory turns that colour and takes in every tile of that colour it touches, and whatever those touch in turn. You may not pick the colour you already are, or a colour another player is wearing right now, so a good pick also takes a colour away from the next player. When no tile is left to take, whoever owns the most tiles wins. With two players the game also ends as soon as one of you owns more than half the field.',
    modes: [{ id: 'classic', label: 'Classic', blurb: 'A 12 by 12 field, or 14 by 14 with three or four players.' }, { id: 'small', label: 'Small', blurb: 'A quick 9 by 9 field.' }, { id: 'large', label: 'Large', blurb: 'A 15 by 15 field: room for long plans.' }],
    icon: '<rect class="i-fa" x="8" y="8" width="15" height="15" rx="3"/><rect class="i-fb" x="25" y="8" width="15" height="15" rx="3"/><rect class="i-fc" x="8" y="25" width="15" height="15" rx="3"/><rect class="i-fd" x="25" y="25" width="15" height="15" rx="3"/>',
    scene: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(k => `<rect class="a-pop" x="${30 + (k % 5) * 12.5}" y="${20 + Math.floor(k / 5) * 12.5}" width="11" height="11" rx="2.5" fill="${COLS[[0, 0, 3, 1, 4, 0, 2, 3, 3, 5, 2, 2, 1, 5, 5][k]]}" style="--d:${(k % 5 + Math.floor(k / 5)) * 0.08}s"/>`).join(''),

    fresh({ players, mode, rnd }) {
      const N = sizeOf(mode, players.length), start = corners(N, players.length), cells = Array.from({ length: N * N }, () => rnd(6)), owner = Array(N * N).fill(-1), cur = {};
      players.forEach((p, k) => { cells[start[k]] = k; for (const j of near(start[k], N)) if (cells[j] === k) cells[j] = (k + 3) % 6; owner[start[k]] = p; cur[p] = k; });   // each starts alone, in a colour of its own
      return { n: N, cells, owner, cur, last: null, moves: 0 };
    },
    move(r, sid, d, api) {
      const c = d.c;
      if (!Number.isInteger(c) || !allowed(r, sid).includes(c)) return false;
      const before = count(r, sid);
      take(r, sid, c); r.moves++;
      r.last = { by: sid, c, got: count(r, sid) - before };
      const total = r.n * r.n, top = Math.max(...r.players.map(p => count(r, p)));
      if (stuck(r) || (r.players.length === 2 && top > total / 2)) return api.finish(r.players.filter(p => count(r, p) === top));
      r.turn = api.next();
    },
    bot(r, api) {                                  // Milo takes the colour that gains most, counting what it leaves him for his next turn
      const me = api.bot, opts = allowed(r, me);
      let best = opts[0], top = -1;
      for (const c of opts) {
        const cells = r.cells.slice(), owner = r.owner.slice(), g1 = grow(cells, owner, r.n, me, c);
        for (const j of g1) owner[j] = me;
        owner.forEach((o, i) => { if (o === me) cells[i] = c; });
        const next = Math.max(0, ...COLS.map((_, c2) => (c2 === c ? 0 : grow(cells, owner, r.n, me, c2).length)));
        const deny = Math.max(0, ...r.players.filter(p => p !== me).map(p => grow(r.cells, r.owner, r.n, p, c).length));
        const v = g1.length * 2 + next + deny * 0.6 + api.rnd(10) / 100;
        if (v > top) { top = v; best = c; }
      }
      return { c: best };
    },
    started: r => r.moves > 0,
    score: (r, id) => ({ v: count(r, id), unit: 'tiles' }),
    sub: (r, id, ui) => (r.over ? '' : r.turn === id ? (id === ui.me ? 'your turn' : 'choosing') : NAMES[r.cur[id]].toLowerCase()),
    status(r, ui) {
      const score = r.players.map(p => `${ui.who(p)} ${count(r, p)}`).join(' · '), l = r.last;
      if (r.over) return ui.over(score + ' tiles', 'game', 'Play again');
      const said = l ? `${ui.who(l.by)} took ${NAMES[l.c].toLowerCase()}: +${l.got}.` : 'Your territory takes every tile of that colour it touches.';
      return r.turn === ui.me ? { status: 'Your turn: pick a colour', detail: said, tone: 'mine' } : { status: `${ui.nameOf(r.turn)} is choosing a colour`, detail: said, tone: '' };
    },
    render(r, box, ui) {
      const N = r.n, ok = ui.can ? allowed(r, ui.me) : [];
      ui.paint(box, 'shell', b => { b.append(ui.el('div', 'fl-grid'), ui.el('div', 'fl-keys')); });
      const grid = box.querySelector('.fl-grid'), keys = box.querySelector('.fl-keys');
      grid.style.setProperty('--n', N);
      ui.paint(grid, `${r.turnId}:${N}`, g => { for (let i = 0; i < N * N; i++) g.append(ui.el('i')); });
      const fresh = r.last ? new Set(r.owner.map((o, i) => (o === r.last.by ? i : -1)).filter(i => i >= 0)) : new Set();
      [...grid.children].forEach((e, i) => {
        const o = r.owner[i], cls = (o === -1 ? '' : 'own') + (o !== -1 && o === r.turn && !r.over ? ' turn' : '') + (r.last && o === r.last.by && e.dataset.o !== String(o) && e.dataset.o !== undefined ? ' new' : '');
        e.style.background = COLS[r.cells[i]];
        e.style.setProperty('--pc', o === -1 ? 'transparent' : ui.col(o));
        if (e.className !== cls) e.className = cls;
        e.dataset.o = o;
      });
      ui.paint(keys, 'keys', k => { COLS.forEach((c, i) => { const b = ui.el('button', '', ''); b.type = 'button'; b.dataset.c = i; b.style.setProperty('--c', c); b.setAttribute('aria-label', NAMES[i]); b.append(ui.el('span', '', '')); k.append(b); }); k.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) ui.act({ c: +b.dataset.c }); }); });
      [...keys.children].forEach((b, i) => {
        b.disabled = !ok.includes(i);
        const gain = ui.can && ok.includes(i) ? grow(r.cells, r.owner, N, ui.me, i).length : 0, worn = r.players.find(p => r.cur[p] === i);
        b.className = worn !== undefined ? 'worn' : '';
        b.style.setProperty('--pc', worn !== undefined ? ui.col(worn) : 'transparent');
        b.firstChild.textContent = ui.can && ok.includes(i) ? `+${gain}` : '';
        b.title = worn !== undefined ? `${ui.who(worn)} ${worn === ui.me ? 'are' : 'is'} ${NAMES[i].toLowerCase()} now` : NAMES[i];
      });
    },
    css: `
      #labPanel.g-flood { gap: clamp(8px, 2cqh, 16px); }
      .fl-grid { --s: min(calc((100cqw - 8px) / var(--n)), calc((100cqh - 96px) / var(--n)), 46px); display: grid; grid-template-columns: repeat(var(--n), var(--s)); grid-auto-rows: var(--s); border-radius: 14px; overflow: hidden; box-shadow: 0 0 0 4px var(--solid), 0 10px 30px rgba(15, 20, 40, .16); flex: none; }
      .fl-grid i { position: relative; transition: background-color .28s ease; }
      .fl-grid i.own::after { content: ""; position: absolute; inset: 31%; border-radius: 50%; background: var(--pc); box-shadow: 0 0 0 2px rgba(255, 255, 255, .85); }
      .fl-grid i.own.turn::after { inset: 24%; }
      .fl-grid i.new { animation: flNew .45s ease; }
      @keyframes flNew { 0% { filter: brightness(1.7); transform: scale(.82); } 100% { filter: none; transform: none; } }
      .fl-keys { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: clamp(6px, 1.6cqw, 12px); width: min(100%, 560px); flex: none; }
      .fl-keys button { position: relative; height: clamp(52px, 11cqh, 68px); padding: 0; border-radius: 16px; background: var(--c); border: 0; box-shadow: inset 0 -4px 0 rgba(0, 0, 0, .18), 0 4px 12px rgba(15, 20, 40, .14); color: #fff; font-weight: 800; font-size: 1rem; text-shadow: 0 1px 2px rgba(0, 0, 0, .45); transition: transform .12s ease, opacity .2s ease; }
      .fl-keys button:active { transform: translateY(2px) scale(.97); }
      .fl-keys button:disabled { opacity: .3; box-shadow: none; }
      .fl-keys button.worn { opacity: .55; }
      .fl-keys button.worn::after { content: ""; position: absolute; left: 50%; top: 50%; width: 16px; height: 16px; margin: -8px; border-radius: 50%; background: var(--pc); box-shadow: 0 0 0 2px #fff; }
      @media (orientation: landscape) and (max-height: 540px) {
        #labPanel.g-flood { flex-direction: row; }
        .fl-grid { --s: min(calc((100cqw - 150px) / var(--n)), calc((100cqh - 8px) / var(--n))); }
        .fl-keys { grid-template-columns: repeat(2, 56px); width: auto; }
        .fl-keys button { height: min(56px, calc((100cqh - 24px) / 3)); }
      }`,
  };
})());
