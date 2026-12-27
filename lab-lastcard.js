/* Noughts & more, game in test: Last card. Get rid of your cards by matching the suit or the rank on the pile. Twos, aces and jacks bend the rules. */
'use strict';
labGame((() => {
  const rk = c => c % 13, su = c => Math.floor(c / 13), RED = [1, 2], TWO = 0, JACK = 9, ACE = 12;
  const fits = (r, c) => rk(c) === JACK || su(c) === r.suit || rk(c) === rk(r.top);
  const name = c => `${RANKS[rk(c)]}${SUITS[su(c)]}`;
  function draw(r, S, p, n, api) {
    let got = 0;
    for (let k = 0; k < n; k++) {
      if (!S.deck.length) { S.deck = api.shuffled(S.used); S.used = []; }
      if (!S.deck.length) break;
      S.hands[p].push(S.deck.pop()); got++;
    }
    r.count[p] = S.hands[p].length; r.pile = S.deck.length;
    return got;
  }
  const card = (ui, c, tag = 'span') => { const e = ui.el(tag, 'lc-card' + (RED.includes(su(c)) ? ' red' : '')); e.append(ui.el('b', '', RANKS[rk(c)]), ui.el('i', '', SUITS[su(c)])); return e; };
  return {
    id: 'lastcard', label: 'Last card', cat: 'Cards', max: 4, hue: 'var(--p3)', time: '3–8 min', botDelay: 1100,
    blurb: 'Match the suit or the rank. First to play a last card wins.',
    help: 'Everyone gets a hand of cards (seven with two players, five with more). On your turn play one card that matches the suit or the rank of the card on the pile. A jack goes on anything. A two makes the next player take two cards and miss their turn. An ace makes the next player miss their turn. If you cannot or do not want to play, take a card from the stack: if it fits you may play it at once, otherwise your turn is over. The first player with no cards left wins.',
    icon: '<rect class="i-fa" x="9" y="12" width="20" height="28" rx="4" transform="rotate(-10 19 26)"/><rect class="i-fd" x="20" y="9" width="20" height="28" rx="4" transform="rotate(8 30 23)"/>',
    scene: `<rect class="a-pop" x="34" y="18" width="30" height="44" rx="6" fill="var(--p0)" transform="rotate(-9 49 40)" style="--d:0s"/><rect class="a-pop" x="56" y="16" width="30" height="44" rx="6" fill="var(--p3)" transform="rotate(7 71 38)" style="--d:.18s"/>`,
    fresh({ players, shuffled, secret }) {
      const deck = shuffled(Array.from({ length: 52 }, (_, i) => i));
      secret.hands = Object.fromEntries(players.map(p => [p, deck.splice(0, players.length === 2 ? 7 : 5)]));
      let at = deck.findIndex(c => ![TWO, JACK, ACE].includes(rk(c)));
      const top = deck.splice(at, 1)[0];
      secret.deck = deck; secret.used = [];
      return { turn: players[0], top, suit: su(top), count: Object.fromEntries(players.map(p => [p, secret.hands[p].length])), pile: deck.length, drew: false, last: null };
    },
    priv: (r, sid, S) => ({ cards: S.hands[sid].slice() }),
    move(r, sid, d, api) {
      const S = api.secret, hand = S.hands[sid], nxt = api.next(sid);
      if (d.a === 'play') {
        const k = hand.indexOf(d.c);
        if (k < 0 || !fits(r, d.c)) return false;
        hand.splice(k, 1); S.used.push(r.top); r.top = d.c; r.suit = su(d.c); r.count[sid] = hand.length; r.drew = false;
        r.last = { by: sid, c: d.c, fx: rk(d.c) === TWO ? 'two' : rk(d.c) === ACE ? 'ace' : '', on: nxt };
        if (!hand.length) return api.finish([sid]);
        if (rk(d.c) === TWO) draw(r, S, nxt, 2, api);
        r.turn = [TWO, ACE].includes(rk(d.c)) ? api.next(nxt) : nxt;
      } else if (d.a === 'draw') {
        if (r.drew) return false;
        const got = draw(r, S, sid, 1, api), c = hand[hand.length - 1];
        r.last = { by: sid, drew: got };
        if (got && fits(r, c)) r.drew = true; else { r.drew = false; r.turn = nxt; }
      } else if (d.a === 'pass') {
        if (!r.drew) return false;
        r.drew = false; r.turn = nxt; r.last = { by: sid, pass: true };
      } else return false;
    },
    bot(r, api) {
      const ok = api.secret.hands[api.bot].filter(c => fits(r, c));
      if (!ok.length) return r.drew ? { a: 'pass' } : { a: 'draw' };
      const worth = c => (rk(c) === TWO ? 3 : rk(c) === ACE ? 2 : rk(c) === JACK ? 0 : 1);
      return { a: 'play', c: ok.sort((a, b) => worth(b) - worth(a))[0] };
    },
    started: r => !!r.last,
    score: (r, id) => ({ v: r.count[id], unit: r.count[id] === 1 ? 'card' : 'cards' }),
    sub: (r, id, ui) => (r.over ? '' : r.turn === id ? (id === ui.me ? 'your turn' : 'playing') : r.count[id] === 1 ? 'last card!' : ''),
    status(r, ui) {
      const l = r.last;
      if (r.over) return ui.over('Out of cards first.', 'game', 'Play again');
      const said = !l ? 'Jacks go on anything.' : l.c !== undefined ? `${ui.who(l.by)} played ${name(l.c)}${l.fx === 'two' ? `: ${ui.who(l.on)} takes 2` : l.fx === 'ace' ? `: ${ui.who(l.on)} skipped` : ''}.` : l.pass ? `${ui.who(l.by)} passed.` : `${ui.who(l.by)} took a card.`;
      return r.turn === ui.me ? { status: r.drew ? 'Play the card you took, or pass' : 'Your turn: play a card or take one', detail: said, tone: 'mine' } : { status: `${ui.nameOf(r.turn)}'s turn`, detail: said, tone: '' };
    },
    render(r, box, ui) {
      const mine = (ui.mine && ui.mine.cards) || [];
      ui.paint(box, 'shell', b => {
        const mid = ui.el('div', 'lc-mid'), hand = ui.el('div', 'lc-hand');
        b.append(mid, hand);
        for (const part of [mid, hand]) part.addEventListener('click', e => { const t = e.target.closest('button'); if (!t || t.disabled) return; ui2.act(t.dataset.a === 'play' ? { a: 'play', c: +t.dataset.c } : { a: t.dataset.a }); });
      });
      ui2 = ui;
      const mid = box.querySelector('.lc-mid'), hand = box.querySelector('.lc-hand');
      ui.paint(mid, `${r.turnId}:${r.top}:${r.pile}:${r.drew}:${ui.can}`, m => {
        const st = ui.el('button', 'lc-stack', ''); st.type = 'button'; st.dataset.a = 'draw'; st.disabled = !ui.can || r.drew; st.append(ui.el('b', '', String(r.pile)), ui.el('small', '', 'Take one'));
        const top = card(ui, r.top); top.classList.add('top');
        m.append(st, top);
        if (ui.can && r.drew) { const p = ui.el('button', 'lc-pass', 'Pass'); p.type = 'button'; p.dataset.a = 'pass'; m.append(p); }
      });
      ui.paint(hand, `${r.turnId}:${mine.join(',')}:${r.top}:${ui.can}:${r.drew}`, h => {
        const sorted = mine.slice().sort((a, b) => su(a) - su(b) || rk(a) - rk(b)), fresh = mine[mine.length - 1];
        h.style.setProperty('--k', Math.max(sorted.length, 5));
        for (const c of sorted) { const b = card(ui, c, 'button'); b.type = 'button'; b.dataset.a = 'play'; b.dataset.c = c; b.disabled = !ui.can || !fits(r, c) || (r.drew && c !== fresh); b.setAttribute('aria-label', name(c)); h.append(b); }
        if (!ui.playing) h.append(ui.el('small', '', 'You are watching this game.'));
      });
    },
    css: `
      #labPanel.g-lastcard { display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); justify-items: stretch; gap: 10px; padding-top: 6px; }
      .lc-card { --w: clamp(42px, 13cqw, 72px); width: var(--w); height: calc(var(--w) * 1.4); padding: 0; display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 0; border-radius: 12px; background: #fff; color: #1c2233; border: 1px solid rgba(20, 30, 60, .16); box-shadow: 0 4px 12px rgba(15, 20, 40, .14); font-size: calc(var(--w) * .36); line-height: 1.05; flex: none; transition: transform .14s ease, opacity .2s ease; }
      .lc-card.red { color: #d2402f; }
      .lc-card i { font-style: normal; font-size: 1.15em; }
      button.lc-card:not(:disabled) { box-shadow: 0 0 0 3px var(--accent), 0 8px 18px rgba(15, 20, 40, .2); transform: translateY(-6px); }
      button.lc-card:not(:disabled):active { transform: translateY(-2px) scale(.97); }
      button.lc-card:disabled { opacity: .55; }
      .lc-mid { display: flex; align-items: center; justify-content: center; gap: clamp(12px, 4cqw, 28px); flex: none; min-width: 0; }
      .lc-mid .top { --w: clamp(64px, 20cqw, 96px); }
      .lc-stack { width: clamp(64px, 20cqw, 96px); height: calc(clamp(64px, 20cqw, 96px) * 1.4); border-radius: 12px; border: 0; padding: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; color: #fff; background: repeating-linear-gradient(45deg, var(--accent), var(--accent) 8px, var(--accent2, var(--accent)) 8px, var(--accent2, var(--accent)) 16px); box-shadow: 0 6px 0 rgba(15, 20, 40, .2), 0 10px 22px rgba(15, 20, 40, .18); }
      .lc-stack b { font-size: 1.5rem; } .lc-stack small { font-weight: 700; font-size: .78rem; }
      .lc-stack:disabled { opacity: .6; }
      .lc-pass { min-height: 54px; padding: 0 22px; border-radius: 16px; font-weight: 800; }
      .lc-hand { display: flex; flex-wrap: wrap; justify-content: center; align-content: center; gap: 10px 6px; width: 100%; height: 100%; min-height: 0; padding: 8px 4px 2px; }
      .lc-hand .lc-card { --w: clamp(40px, min(calc((100cqw - 60px) / 8), 15cqh), 72px); }
      @media (orientation: landscape) and (max-height: 540px) { #labPanel.g-lastcard { grid-template: minmax(0, 1fr) / auto minmax(0, 1fr); align-items: center; padding-top: 0; } .lc-mid { flex-direction: column; gap: 8px; } .lc-mid .top, .lc-stack { --w: max(46px, 26cqh); width: max(46px, 26cqh); height: max(62px, 36cqh); } .lc-hand { width: auto; flex: 1; max-height: 100cqh; } .lc-hand .lc-card { --w: clamp(40px, 22cqh, 64px); } }`,
  };
  var ui2;
})());
