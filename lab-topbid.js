/* Noughts & more, game in test: Top bid. Everyone holds the cards 1 to 9. A prize card is turned up; everyone bids one card in secret.
   The highest bid that nobody else matched takes the prize. Every card can be used once. */
'use strict';
labGame((() => {
  let UI = null;
  const N = 9;
  function next(r, api) {
    const S = api.secret;
    if (!S.prizes.length) { const top = Math.max(...r.players.map(p => r.pts[p])); return api.finish(r.players.filter(p => r.pts[p] === top)); }
    r.prize = S.prizes.pop(); r.left = S.prizes.length; r.phase = 'bid'; r.show = null; S.bids = {}; r.in = Object.fromEntries(r.players.map(p => [p, false]));
  }
  function reveal(r, api) {
    const S = api.secret, bids = { ...S.bids }, uniq = r.players.filter(p => r.players.every(q => q === p || bids[q] !== bids[p])), win = uniq.sort((a, b) => bids[b] - bids[a])[0];
    for (const p of r.players) r.hand[p] = r.hand[p].filter(c => c !== bids[p]);
    const worth = r.prize + r.pot;
    if (win !== undefined) { r.pts[win] += worth; r.pot = 0; } else r.pot = worth;
    r.show = { bids, win: win === undefined ? null : win, worth }; r.phase = 'show';
    api.after(3200, a => next(r, a));
  }
  return {
    id: 'topbid', label: 'Top bid', cat: 'Cards', max: 4, hue: 'var(--p0)', time: '3–5 min', botDelay: 1800,
    blurb: 'Nine cards, nine prizes. Outbid the table without wasting your best.',
    help: 'Everyone holds the same nine cards, numbered 1 to 9. Nine prize cards, also 1 to 9, are turned up one at a time. For each prize everyone secretly picks one of their cards as a bid, and the bids are shown together. The highest bid wins the prize and scores its number, but bids that are equal cancel each other out: if the top bids tie, the next highest bid that stands alone wins. If every bid is matched, the prize stays and is added to the next one. Every card can be used only once, and you can always see which cards the others have left. Most points after nine prizes wins.',
    icon: '<rect class="i-fd" x="16" y="7" width="16" height="22" rx="4"/><path class="i-sa" d="M10 41V33M24 41V35M38 41V33"/><circle class="i-fa" cx="10" cy="31" r="2.500"/><circle class="i-fb" cx="38" cy="31" r="2.500"/>',
    scene: `<rect class="a-pop" x="47" y="10" width="26" height="36" rx="6" fill="var(--p3)" style="--d:0s"/><text x="60" y="35" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">7</text><rect class="a-pop" x="28" y="52" width="18" height="22" rx="4" fill="var(--p0)" style="--d:.2s"/><rect class="a-pop" x="51" y="52" width="18" height="22" rx="4" fill="var(--p1)" style="--d:.3s"/><rect class="a-pop" x="74" y="52" width="18" height="22" rx="4" fill="var(--p2)" style="--d:.4s"/>`,
    fresh({ players, shuffled, secret }) {
      secret.prizes = shuffled(Array.from({ length: N }, (_, i) => i + 1)); secret.bids = {};
      const r = { turn: -1, players, pts: Object.fromEntries(players.map(p => [p, 0])), hand: Object.fromEntries(players.map(p => [p, Array.from({ length: N }, (_, i) => i + 1)])), pot: 0, prize: 0, left: N, phase: 'bid', in: {}, show: null };
      r.prize = secret.prizes.pop(); r.left = secret.prizes.length; r.in = Object.fromEntries(players.map(p => [p, false]));
      delete r.players;
      return r;
    },
    active: (r, p) => r.phase === 'bid' && !r.in[p],
    move(r, sid, d, api) {
      if (!r.hand[sid].includes(d.c)) return false;
      api.secret.bids[sid] = d.c; r.in[sid] = true;
      if (r.players.every(p => r.in[p])) reveal(r, api);
    },
    bot(r, api) {                                 // bids near the prize's worth, a little higher when a pot has built up, with some noise so he cannot be read
      const h = r.hand[api.bot], want = r.prize + Math.min(3, r.pot / 3) + (api.rnd(5) - 2);
      return { c: h.slice().sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0] };
    },
    priv: (r, sid, S) => (S.bids[sid] ? { bid: S.bids[sid] } : null),
    started: r => r.left < N - 1 || r.phase === 'show' || r.players.some(p => r.in[p]),
    score: (r, id) => ({ v: r.pts[id], unit: 'points' }),
    sub: (r, id) => (r.over ? '' : r.phase === 'bid' ? (r.in[id] ? 'bid is in' : 'choosing') : r.show ? `bid ${r.show.bids[id]}` : ''),
    status(r, ui) {
      if (r.over) return ui.over(r.players.map(p => `${ui.who(p)} ${r.pts[p]}`).join(' · '), 'game', 'Play again');
      if (r.phase === 'show') return r.show.win === null ? { status: 'All bids cancelled out', detail: `The ${r.show.worth} points stay for the next prize.`, tone: '' } : { status: `${ui.who(r.show.win)} took ${r.show.worth} ${r.show.worth === 1 ? 'point' : 'points'}`, detail: 'Equal bids cancel each other out.', tone: r.show.win === ui.me ? 'good' : '' };
      const worth = r.pot ? `Worth ${r.prize + r.pot}: the ${r.prize} plus ${r.pot} carried over.` : `The prize is worth ${r.prize}.`;
      return ui.can ? { status: 'Pick a card to bid', detail: `${worth} The highest bid nobody matches wins it.`, tone: 'mine' } : { status: 'Waiting for the other bids', detail: worth, tone: '' };
    },
    render(r, box, ui) {
      UI = ui;
      ui.paint(box, 'shell', b => {
        const hand = ui.el('div', 'tb-hand');
        hand.addEventListener('click', e => { const t = e.target.closest('button'); if (t && !t.disabled) UI.act({ c: +t.dataset.c }); });
        b.append(ui.el('div', 'tb-top'), ui.el('div', 'tb-bids'), hand);
      });
      ui.paint(box.querySelector('.tb-top'), `${r.turnId}:${r.prize}:${r.pot}:${r.left}:${r.phase}`, t => {
        const c = ui.el('div', 'tb-prize'); c.append(ui.el('small', '', 'Prize'), ui.el('b', '', String(r.prize)));
        const info = ui.el('div', 'tb-info'); info.append(ui.el('b', '', r.pot && r.phase === 'bid' ? `+ ${r.pot} carried over` : ''), ui.el('small', '', r.left ? `${r.left} more ${r.left === 1 ? 'prize' : 'prizes'} to come` : 'The last prize'));
        t.append(c, info);
      });
      ui.paint(box.querySelector('.tb-bids'), `${r.turnId}:${r.left}:${r.phase}:${r.players.map(p => +r.in[p]).join('')}:${ui.mine ? ui.mine.bid : 0}`, row => {
        for (const p of r.players) {
          const cell = ui.el('div', 'tb-seat' + (r.show && r.show.win === p ? ' win' : '')), bid = r.show ? r.show.bids[p] : p === ui.me && ui.mine ? ui.mine.bid : null;
          cell.style.setProperty('--pc', ui.col(p));
          const cardE = ui.el('span', 'tb-card' + (bid ? ' up' : r.in[p] ? ' down' : ' none'), bid ? String(bid) : r.in[p] ? '?' : '');
          const left = ui.el('small', '', r.hand[p].filter(c => c !== bid || r.show).join(' '));
          cell.append(ui.el('i', '', ui.who(p)), cardE, left); row.append(cell);
        }
      });
      const mine = ui.playing ? r.hand[ui.me] : [];
      ui.paint(box.querySelector('.tb-hand'), `${r.turnId}:${mine.join('')}:${ui.can}:${ui.playing}`, h => {
        for (const c of mine) { const b = ui.el('button', '', String(c)); b.type = 'button'; b.dataset.c = c; b.disabled = !ui.can; b.setAttribute('aria-label', `Bid ${c}`); h.append(b); }
        if (!ui.playing) h.append(ui.el('small', '', 'You are watching this game.'));
      });
    },
    css: `
      #labPanel.g-topbid { justify-content: space-evenly; gap: 8px; }
      .tb-top { display: flex; align-items: center; gap: 16px; flex: none; }
      .tb-prize { width: clamp(72px, 18cqh, 110px); aspect-ratio: 5 / 7; border-radius: 16px; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #fff; background: linear-gradient(150deg, var(--accent), var(--accent2, var(--accent))); box-shadow: 0 10px 24px rgba(15, 20, 40, .22); }
      .tb-prize small { font-weight: 800; font-size: .76rem; letter-spacing: .1em; text-transform: uppercase; opacity: .85; } .tb-prize b { font-size: clamp(2rem, 9cqh, 3.2rem); line-height: 1; }
      .tb-info { display: flex; flex-direction: column; gap: 2px; } .tb-info b { color: var(--accent); font-size: 1rem; min-height: 1.2em; } .tb-info small { color: var(--muted); font-weight: 700; }
      .tb-bids { display: flex; justify-content: center; gap: clamp(6px, 2cqw, 14px); width: 100%; flex: none; }
      .tb-seat { flex: 1 1 0; max-width: 150px; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 4px; border-radius: 14px; border: 2px solid color-mix(in srgb, var(--pc) 30%, transparent); }
      .tb-seat.win { background: color-mix(in srgb, var(--pc) 16%, transparent); border-color: var(--pc); }
      .tb-seat i { font-style: normal; font-weight: 800; font-size: .8rem; color: var(--ink); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .tb-seat small { font-size: .76rem; font-weight: 700; color: var(--muted); letter-spacing: .04em; text-align: center; }
      .tb-card { width: 40px; height: 54px; border-radius: 9px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 1.4rem; }
      .tb-card.none { border: 2px dashed var(--line); } .tb-card.down { background: var(--pc); color: #fff; } .tb-card.up { background: #fff; color: #1c2233; border: 2px solid var(--pc); animation: tbUp .3s ease; }
      @keyframes tbUp { from { transform: rotateY(90deg); } }
      .tb-hand { display: grid; grid-template-columns: repeat(9, minmax(0, 1fr)); gap: 6px; width: min(100%, 640px); flex: none; }
      .tb-hand small { grid-column: 1 / -1; text-align: center; color: var(--muted); }
      .tb-hand button { height: clamp(52px, 12cqh, 76px); padding: 0; border-radius: 12px; background: #fff; color: #1c2233; border: 1px solid rgba(20, 30, 60, .18); box-shadow: 0 4px 10px rgba(15, 20, 40, .12); font-size: 1.4rem; font-weight: 800; transition: transform .12s ease; }
      .tb-hand button:not(:disabled):active { transform: translateY(2px) scale(.96); } .tb-hand button:disabled { opacity: .5; }
      @container (max-width: 520px) { .tb-hand { grid-template-columns: repeat(5, minmax(0, 1fr)); } .tb-hand button { height: clamp(46px, 9cqh, 60px); } }
      @media (orientation: landscape) and (max-height: 540px) { #labPanel.g-topbid { flex-direction: row; flex-wrap: wrap; align-content: space-evenly; gap: 6px 12px; } .tb-top { flex-direction: column; gap: 2px; } .tb-prize { width: 54px; border-radius: 10px; } .tb-prize small { display: none; } .tb-prize b { font-size: 1.6rem; } .tb-info small { display: none; } .tb-info b { font-size: .8rem; min-height: 0; } .tb-prize { width: 42px; } .tb-bids { width: auto; flex: 1; } .tb-seat { padding: 3px; } .tb-card { width: 28px; height: 32px; font-size: 1rem; } .tb-seat { flex-direction: row; justify-content: center; gap: 6px; padding: 2px 4px; max-width: none; } .tb-hand { width: 100%; } .tb-hand button { height: 40px; } }`,
  };
})());
