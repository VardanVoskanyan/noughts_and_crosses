/* Noughts & more, game in test: Higher or lower. A card is up. Say whether the next one is higher or lower: each right call adds a point to your run.
   Bank the run to keep it, or push on and risk losing it. */
'use strict';
labGame((() => {
  let UI = null;
  const rk = c => c % 13, su = c => Math.floor(c / 13);
  function draw(S, api, keep) { if (!S.deck.length) S.deck = api.shuffled(Array.from({ length: 52 }, (_, i) => i).filter(c => c !== keep)); return S.deck.pop(); }
  return {
    id: 'hilo', label: 'Higher or lower', cat: 'Guessing', max: 4, hue: 'var(--p3)', time: '3–6 min', botDelay: 1300,
    blurb: 'Call the next card. Bank your run or push your luck.',
    help: 'One card is face up. On your turn say whether the next card will be higher or lower (ace is the highest, two the lowest). If you are right, your run grows by one point and you choose again: call the next card, or bank your run to add it to your score and pass the turn. If you are wrong, the run is lost and the turn passes. A card of the same rank counts as right. The first player to bank 12 points wins.',
    icon: '<rect class="i-fd" x="15" y="9" width="18" height="26" rx="4"/><path class="i-sa" d="M8 20l4-5 4 5M32 28l4 5 4-5"/>',
    scene: `<rect class="a-pop" x="48" y="16" width="24" height="34" rx="5" fill="#fff" stroke="var(--pv-ink)" stroke-opacity=".3" style="--d:0s"/><text x="60" y="39" text-anchor="middle" font-size="15" font-weight="800" fill="var(--p3)">7</text><path class="a-pop" d="M84 40l7-9 7 9z" fill="var(--p2)" style="--d:.2s"/><path class="a-pop" d="M22 30l7 9 7-9z" fill="var(--p0)" style="--d:.35s"/>`,
    fresh({ players, shuffled, secret }) { secret.deck = shuffled(Array.from({ length: 52 }, (_, i) => i)); return { turn: players[0], goal: 12, pts: Object.fromEntries(players.map(p => [p, 0])), card: secret.deck.pop(), run: 0, last: null, seen: [] }; },
    move(r, sid, d, api) {
      if (d.a === 'bank') {
        if (!r.run) return false;
        r.pts[sid] += r.run; r.last = { by: sid, bank: r.run }; r.run = 0;
        if (r.pts[sid] >= r.goal) return api.finish([sid]);
        r.turn = api.next(sid); return;
      }
      if (d.a !== 'hi' && d.a !== 'lo') return false;
      const was = r.card, c = draw(api.secret, api, was), ok = rk(c) === rk(was) || (rk(c) > rk(was)) === (d.a === 'hi');
      r.seen = r.seen.concat(was).slice(-6); r.card = c;
      r.last = { by: sid, call: d.a, ok, lost: ok ? 0 : r.run };
      if (ok) r.run++; else { r.run = 0; r.turn = api.next(sid); }
    },
    bot(r, api) {                                 // calls the likelier side; banks once the run is worth keeping or the card sits in the risky middle
      const k = rk(r.card), odds = Math.max(k, 12 - k) / 12, need = r.goal - r.pts[api.bot];
      if (r.run && (r.run >= need || r.run >= 4 || (r.run >= 2 && odds < 0.72))) return { a: 'bank' };
      return { a: k < 6 || (k === 6 && api.rnd(2)) ? 'hi' : 'lo' };
    },
    started: r => !!r.last,
    score: (r, id) => ({ v: r.pts[id], unit: `of ${r.goal} banked`, short: `of ${r.goal}` }),
    sub: (r, id, ui) => (r.over ? '' : r.turn === id ? (r.run ? `run of ${r.run}` : id === ui.me ? 'your turn' : 'calling') : ''),
    status(r, ui) {
      const l = r.last;
      if (r.over) return ui.over(r.players.map(p => `${ui.who(p)} ${r.pts[p]}`).join(' · '), 'game', 'Play again');
      const said = !l ? 'Ace is high. The same rank counts as right.' : l.bank ? `${ui.who(l.by)} banked ${l.bank}.` : `${ui.who(l.by)} called ${l.call === 'hi' ? 'higher' : 'lower'}: ${l.ok ? 'right' : `wrong${l.lost ? `, ${l.lost} lost` : ''}`}.`;
      return r.turn === ui.me ? { status: r.run ? `Run of ${r.run}: bank it or call again` : 'Your turn: higher or lower?', detail: said, tone: 'mine' } : { status: `${ui.nameOf(r.turn)}'s turn${r.run ? `: run of ${r.run}` : ''}`, detail: said, tone: '' };
    },
    render(r, box, ui) {
      UI = ui;
      ui.paint(box, 'shell', b => {
        const keys = ui.el('div', 'hl-keys');
        for (const [a, t] of [['lo', '▼ Lower'], ['bank', 'Bank'], ['hi', '▲ Higher']]) { const k = ui.el('button', 'hl-' + a, t); k.type = 'button'; k.dataset.a = a; keys.append(k); }
        keys.addEventListener('click', e => { const t = e.target.closest('button'); if (t && !t.disabled) UI.act({ a: t.dataset.a }); });
        b.append(ui.el('div', 'hl-seen'), ui.el('div', 'hl-card'), ui.el('div', 'hl-run'), keys);
      });
      ui.paint(box.querySelector('.hl-card'), `${r.turnId}:${r.card}:${r.seen.length}:${r.last ? r.last.ok : ''}`, c => { c.className = 'hl-card' + ([1, 2].includes(su(r.card)) ? ' red' : '') + (r.last && r.last.call ? (r.last.ok ? ' ok' : ' no') : ''); c.append(ui.el('b', '', RANKS[rk(r.card)]), ui.el('i', '', SUITS[su(r.card)])); c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; });   // each new card drops in again
      ui.paint(box.querySelector('.hl-seen'), `${r.turnId}:${r.seen.join(',')}`, s => { for (const c of r.seen) { const e = ui.el('span', [1, 2].includes(su(c)) ? 'red' : '', RANKS[rk(c)] + SUITS[su(c)]); s.append(e); } });
      const run = box.querySelector('.hl-run'); run.textContent = r.over ? '' : r.run ? `${r.run} on the line` : 'Nothing on the line yet'; run.classList.toggle('hot', r.run > 0);
      const [lo, bank, hi] = box.querySelectorAll('.hl-keys button');
      lo.disabled = hi.disabled = !ui.can; bank.disabled = !ui.can || !r.run; bank.textContent = r.run ? `Bank ${r.run}` : 'Bank';
    },
    css: `
      #labPanel.g-hilo { gap: clamp(8px, 2.4cqh, 18px); }
      .hl-seen { display: flex; justify-content: center; gap: 6px; width: 100%; height: 30px; overflow: hidden; flex: none; }
      .hl-seen span { padding: 4px 8px; border-radius: 8px; background: var(--solid, #fff); border: 1px solid var(--line); font-weight: 800; font-size: .85rem; color: #1c2233; opacity: .7; } .hl-seen span.red { color: #d2402f; }
      .hl-card { --w: clamp(84px, min(34cqw, 30cqh), 170px); width: var(--w); height: calc(var(--w) * 1.4); border-radius: calc(var(--w) * .12); background: #fff; color: #1c2233; border: 1px solid rgba(20, 30, 60, .16); box-shadow: 0 12px 30px rgba(15, 20, 40, .2); display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: calc(var(--w) * .42); line-height: 1.05; flex: none; animation: hlIn .32s ease; }
      .hl-card.red { color: #d2402f; } .hl-card i { font-style: normal; }
      .hl-card.ok { box-shadow: 0 0 0 4px var(--good, #1f9d6b), 0 12px 30px rgba(15, 20, 40, .2); } .hl-card.no { box-shadow: 0 0 0 4px var(--bad, #d2402f), 0 12px 30px rgba(15, 20, 40, .2); }
      @keyframes hlIn { from { transform: translateY(-14px) rotate(-4deg); opacity: 0; } }
      .hl-run { font-weight: 800; color: var(--muted); width: 100%; text-align: center; height: 1.8rem; line-height: 1.8rem; flex: none; white-space: nowrap; } .hl-run.hot { color: var(--accent); font-size: 1.15rem; }
      .hl-keys { display: grid; grid-template-columns: 1fr .8fr 1fr; gap: 8px; width: min(100%, 520px); flex: none; }
      .hl-keys button { height: clamp(54px, 12cqh, 72px); padding: 0 4px; border-radius: 16px; font-weight: 800; font-size: 1.05rem; }
      .hl-keys .hl-hi, .hl-keys .hl-lo { background: var(--accent); color: var(--on-accent, #fff); border-color: transparent; }
      .hl-keys button:disabled { opacity: .4; }
      @media (orientation: landscape) and (max-height: 540px) { #labPanel.g-hilo { flex-direction: row; flex-wrap: wrap; align-content: center; gap: 6px 14px; } .hl-seen { display: none; } .hl-card { --w: min(24cqh, 64px); flex-direction: row; gap: 4px; height: calc(var(--w) * 1.1); width: calc(var(--w) * 1.6); } .hl-keys { width: 100%; } .hl-keys button { height: 46px; } }`,
  };
})());
