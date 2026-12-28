/* Noughts & more, game in test: Sowing. The old pit-and-seeds game: lift the seeds from one of your pits and sow them one by one around the board.
   pits: 0-5 are the first player's, 6 their store, 7-12 the second player's, 13 their store. */
'use strict';
labGame((() => {
  let UI = null;
  const side = (r, p) => r.players.indexOf(p), store = s => (s ? 13 : 6), mineOf = s => [0, 1, 2, 3, 4, 5].map(k => k + s * 7);
  // Sows pit k (0-5) of side s on a copy of the pits. Returns the new pits and whether the same side moves again.
  function sow(pits, s, k) {
    const b = pits.slice(), skip = store(1 - s);
    let i = k + s * 7, n = b[i];
    b[i] = 0;
    while (n) { i = (i + 1) % 14; if (i === skip) continue; b[i]++; n--; }
    const again = i === store(s), own = mineOf(s).includes(i), opp = 12 - i;
    let took = 0;
    if (own && b[i] === 1 && b[opp] > 0) { took = b[opp] + 1; b[store(s)] += took; b[i] = 0; b[opp] = 0; }
    const empty = [0, 1].find(q => mineOf(q).every(j => b[j] === 0));
    if (empty !== undefined) for (const q of [0, 1]) for (const j of mineOf(q)) { b[store(q)] += b[j]; b[j] = 0; }
    return { b, again, took, end: empty !== undefined, at: i };
  }
  const moves = (b, s) => [0, 1, 2, 3, 4, 5].filter(k => b[k + s * 7] > 0);
  function value(b, s, depth) {                  // how good the position is for side s, with s to move
    const ms = moves(b, s);
    if (!depth || !ms.length) return b[store(s)] - b[store(1 - s)];
    let best = -99;
    for (const k of ms) { const m = sow(b, s, k), v = m.end ? m.b[store(s)] - m.b[store(1 - s)] : m.again ? value(m.b, s, depth - 1) : -value(m.b, 1 - s, depth - 1); if (v > best) best = v; }
    return best;
  }
  return {
    id: 'sowing', label: 'Sowing', cat: 'Board', max: 2, hue: 'var(--p2)', time: '4–10 min', botDelay: 1000,
    blurb: 'Sow seeds around the board and fill your store.',
    help: 'Each player has six pits with four seeds in each, and a store. On your turn pick one of your pits: its seeds are sown one by one into the pits that follow, your own store included, the other player\'s store skipped. If the last seed lands in your store, you move again. If it lands in an empty pit of your own and the pit opposite has seeds, you capture those and your last seed into your store. When one side has no seeds left, each player adds the seeds on their own side to their store. The fuller store wins.',
    icon: '<rect class="i-sg" x="6" y="12" width="36" height="24" rx="12"/><circle class="i-fa" cx="17" cy="20" r="3"/><circle class="i-fb" cx="24" cy="20" r="3"/><circle class="i-fd" cx="31" cy="20" r="3"/><circle class="i-fc" cx="17" cy="29" r="3"/><circle class="i-fa" cx="24" cy="29" r="3"/><circle class="i-fb" cx="31" cy="29" r="3"/>',
    scene: `<rect x="20" y="22" width="80" height="36" rx="18" fill="var(--pv-ink)" opacity=".12"/>` + [0, 1, 2, 3, 4, 5, 6, 7].map(k => `<circle class="a-pop" cx="${36 + (k % 4) * 16}" cy="${k < 4 ? 33 : 47}" r="5" fill="var(--p${k % 3 === 0 ? 0 : k % 3 === 1 ? 1 : 2})" style="--d:${k * 0.07}s"/>`).join(''),
    fresh: ({ players }) => ({ turn: players[0], pits: [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0], last: null }),
    move(r, sid, d, api) {
      const s = side(r, sid);
      if (!Number.isInteger(d.k) || d.k < 0 || d.k > 5 || !r.pits[d.k + s * 7]) return false;
      const m = sow(r.pits, s, d.k);
      r.pits = m.b; r.last = { by: sid, k: d.k, again: m.again && !m.end, took: m.took, at: m.at };
      if (m.end) { const a = m.b[6], b = m.b[13]; return api.finish(a === b ? [] : [r.players[a > b ? 0 : 1]]); }
      if (!m.again) r.turn = api.next(sid);
    },
    bot(r, api) {
      const s = side(r, api.bot);
      let best = null, top = -999;
      for (const k of moves(r.pits, s)) { const m = sow(r.pits, s, k), v = (m.end ? m.b[store(s)] - m.b[store(1 - s)] : m.again ? value(m.b, s, 3) : -value(m.b, 1 - s, 3)) + api.rnd(10) / 100; if (v > top) { top = v; best = k; } }
      return best === null ? null : { k: best };
    },
    started: r => !!r.last,
    score: (r, id) => ({ v: r.pits[store(side(r, id))], unit: 'seeds' }),
    status(r, ui) {
      const l = r.last;
      if (r.over) return ui.over(`${ui.who(r.players[0])} ${r.pits[6]} · ${ui.who(r.players[1])} ${r.pits[13]}`, 'game', 'Play again');
      const said = !l ? 'End in your store to move again.' : `${ui.who(l.by)} sowed${l.took ? ` and captured ${l.took}` : ''}${l.again ? ' and moved again' : ''}.`;
      return r.turn === ui.me ? { status: l && l.again && l.by === ui.me ? 'Last seed in your store: move again' : 'Your turn: pick a pit', detail: said, tone: 'mine' } : { status: `${ui.nameOf(r.turn)}'s turn`, detail: said, tone: '' };
    },
    render(r, box, ui) {
      UI = ui;
      const meS = Math.max(0, side(r, ui.me)), opS = 1 - meS;
      ui.paint(box, 'shell', b => {
        const g = ui.el('div', 'sw-board');
        for (const who of ['op', 'me']) for (let k = 0; k < 6; k++) { const p = ui.el('button', 'sw-pit ' + who); p.type = 'button'; p.dataset.k = k; p.style.setProperty('--k', k); p.append(ui.el('b')); g.append(p); }
        const a = ui.el('div', 'sw-store op'), c = ui.el('div', 'sw-store me'); a.append(ui.el('b'), ui.el('small')); c.append(ui.el('b'), ui.el('small'));
        g.append(a, c);
        g.addEventListener('click', e => { const t = e.target.closest('button.me'); if (t && !t.disabled) UI.act({ k: +t.dataset.k }); });
        b.append(g);
      });
      const g = box.querySelector('.sw-board');
      g.style.setProperty('--mc', ui.col(r.players[meS])); g.style.setProperty('--oc', ui.col(r.players[opS]));
      for (const p of g.querySelectorAll('.sw-pit')) {
        const mine = p.classList.contains('me'), i = +p.dataset.k + (mine ? meS : opS) * 7, n = r.pits[i];
        p.disabled = !mine || !ui.can || !n;
        p.firstChild.textContent = n;
        p.classList.toggle('none', !n); p.classList.toggle('hot', !!r.last && r.last.at === i);
        p.setAttribute('aria-label', `${mine ? 'Your' : 'Their'} pit ${+p.dataset.k + 1}: ${n} seeds`);
      }
      for (const [cls, s] of [['me', meS], ['op', opS]]) { const e = g.querySelector('.sw-store.' + cls); e.firstChild.textContent = r.pits[store(s)]; e.lastChild.textContent = ui.who(r.players[s]); e.classList.toggle('hot', !!r.last && r.last.at === store(s)); }
    },
    css: `
      .sw-board { --u: min(calc((100cqw - 6px) / 8.82), calc((100cqh - 24px) / 2.4), 96px); display: grid; grid-template-columns: repeat(8, var(--u)); grid-template-rows: repeat(2, var(--u)); gap: calc(var(--u) * .08); padding: calc(var(--u) * .12); border-radius: calc(var(--u) * .7); background: color-mix(in srgb, var(--ink) 9%, var(--solid, #fff)); box-shadow: var(--shadow); flex: none; }
      .sw-pit { padding: 0; border-radius: 50%; border: 3px solid transparent; background: var(--solid, #fff); box-shadow: inset 0 4px 10px rgba(15, 20, 40, .14); color: var(--ink); font-size: calc(var(--u) * .4); font-weight: 800; transition: transform .12s ease, border-color .2s ease; }
      .sw-pit.me { grid-row: 2; grid-column: calc(var(--k) + 2); border-color: color-mix(in srgb, var(--mc) 45%, transparent); }
      .sw-pit.op { grid-row: 1; grid-column: calc(7 - var(--k)); border-color: color-mix(in srgb, var(--oc) 45%, transparent); }
      .sw-pit.me:not(:disabled) { border-color: var(--mc); box-shadow: 0 0 0 3px color-mix(in srgb, var(--mc) 28%, transparent), inset 0 4px 10px rgba(15, 20, 40, .1); }
      .sw-pit.me:not(:disabled):active { transform: scale(.93); }
      .sw-pit:disabled { opacity: 1; } .sw-pit.none b { opacity: .3; }
      .sw-pit.hot, .sw-store.hot { animation: swHot .5s ease; }
      @keyframes swHot { 0% { filter: brightness(1.5); } }
      .sw-store { grid-row: 1 / 3; border-radius: calc(var(--u) * .5); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; color: #fff; min-width: 0; }
      .sw-store b { font-size: calc(var(--u) * .5); } .sw-store small { font-size: .76rem; font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 0 3px; }
      .sw-store.me { grid-column: 8; background: var(--mc); } .sw-store.op { grid-column: 1; background: var(--oc); }
      @container (max-width: 560px) and (min-height: 420px) {
        .sw-board { --u: min(calc((100cqw - 24px) / 2.7), calc((100cqh - 40px) / 9), 84px); grid-template-columns: repeat(2, min(calc(var(--u) * 1.9), calc((100cqw - 40px) / 2))); grid-template-rows: repeat(8, var(--u)); border-radius: calc(var(--u) * .6); }
        .sw-pit { border-radius: 40%; }
        .sw-pit.me { grid-column: 2; grid-row: calc(var(--k) + 2); } .sw-pit.op { grid-column: 1; grid-row: calc(7 - var(--k)); }
        .sw-store.me, .sw-store.op { grid-column: 1 / 3; flex-direction: row; gap: 10px; } .sw-store.me { grid-row: 8; } .sw-store.op { grid-row: 1; }
      }`,
  };
})());
