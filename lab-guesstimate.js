/* Noughts & more, game in test: Guesstimate. A question with a number for an answer. Everybody types a guess in secret; the closest scores. */
'use strict';
labGame((() => {
  const Q = [['How many keys does a standard piano have?', 88], ['How many bones are in an adult human body?', 206], ['How high is Mount Everest, in metres?', 8849], ['In which year did people first walk on the Moon?', 1969],
    ['How many minutes are there in a day?', 1440], ['How many seconds are there in an hour?', 3600], ['How many chemical elements are in the periodic table?', 118], ['At how many degrees Fahrenheit does water boil?', 212],
    ['How many kilometres long is a marathon (rounded)?', 42], ['How fast is light, in kilometres per second?', 299792], ['How fast is sound in air, in metres per second?', 343], ['In which year did the Berlin Wall fall?', 1989],
    ['In which year did the Titanic sink?', 1912], ['In which year did Columbus first cross the Atlantic?', 1492], ['How many member states does the United Nations have?', 193], ['How many teeth does an adult have, wisdom teeth included?', 32],
    ['How wide is the Earth at the equator, in kilometres?', 12756], ['How far away is the Moon on average, in kilometres?', 384400], ['How long is the equator, in kilometres?', 40075], ['How many hours are there in a week?', 168],
    ['How many tiles are in a double-six set of dominoes?', 28], ['How many spots are there on one die?', 21], ['How tall is the Eiffel Tower, in metres?', 330], ['In which year was the first powered aeroplane flight?', 1903],
    ['In which year did the French Revolution begin?', 1789], ['In which year were the first modern Olympic Games held?', 1896], ['How many points are there on a full-size Go board?', 361], ['How many chromosomes does a human cell have?', 46],
    ['What is the atomic number of gold?', 79], ['How many seconds does sunlight take to reach the Earth?', 499], ['How many Earth days is a year on Mars?', 687], ['What is 2 to the power of 16?', 65536],
    ['How many minutes are there in a week?', 10080], ['How many seconds are there in a day?', 86400], ['How many sonnets did Shakespeare publish?', 154], ['How high is Kilimanjaro, in metres?', 5895],
    ['How many squares of any size are on a chessboard?', 204], ['How many strings does a concert harp have?', 47], ['How many days are there from 1 January to 31 October in a normal year?', 304], ['What is 17 times 23?', 391]];
  const fmt = n => String(n).replace(/\B(?=(\d{3})+$)/g, ' ');
  let typed = '', typedFor = -1, sent = '', UI = null, R = null;
  function ask(r, api) {
    const S = api.secret, n = ++r.n;
    S.a = Q[S.order[(n - 1) % Q.length]][1]; S.g = {};
    r.q = Q[S.order[(n - 1) % Q.length]][0]; r.phase = 'ask'; r.show = null; r.in = Object.fromEntries(r.players.map(p => [p, false]));
    api.after(30000, a => { if (r.n === n && r.phase === 'ask') reveal(r, a); });
  }
  function reveal(r, api) {
    const S = api.secret, who = r.players.filter(p => r.in[p]), best = Math.min(...who.map(p => Math.abs(S.g[p] - S.a))), win = who.filter(p => Math.abs(S.g[p] - S.a) === best);
    for (const p of win) r.pts[p] += best === 0 ? 2 : 1;
    r.show = { a: S.a, g: { ...S.g }, win }; r.phase = 'show';
    const top = Math.max(...r.players.map(p => r.pts[p]));
    if (top >= r.goal) return api.finish(r.players.filter(p => r.pts[p] === top));
    api.after(5000, a => ask(r, a));
  }
  const send = () => { if (typed && UI && UI.can) { const v = +typed; typed = ''; sent = typedFor; draw(); UI.act({ v }); } };
  const key = k => { if (!UI || !UI.can) return; if (k === 'ok') return send(); typed = k === 'del' ? typed.slice(0, -1) : typed.length < 7 ? (typed === '0' ? '' : typed) + k : typed; draw(); };
  const draw = () => { const e = document.querySelector('.gs-entry'); if (e && R) { e.textContent = R.phase !== 'ask' ? '' : !UI.playing ? 'Watching' : R.in[UI.me] || sent === typedFor ? 'Guess sent ✓' : typed ? fmt(typed) : 'Your guess'; e.classList.toggle('dim', !typed || R.in[UI.me]); const ok = document.querySelector('.gs-pad button.go'); if (ok) ok.disabled = !UI.can || !typed; } };
  addEventListener('keydown', e => { const p = document.getElementById('labPanel'); if (!p || p.hidden || p.dataset.game !== 'guesstimate' || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return; const k = /^[0-9]$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'del' : e.key === 'Enter' ? 'ok' : null; if (k) { e.preventDefault(); key(k); } });
  return {
    id: 'guesstimate', label: 'Guesstimate', cat: 'Guessing', max: 4, hue: 'var(--p2)', time: '3–6 min', botDelay: 3200,
    blurb: 'How many? How far? Which year? The closest guess scores.',
    help: 'A question appears whose answer is a number. Everyone types a guess in secret; nobody sees the others\' guesses until all are in, or 30 seconds have passed. The closest guess scores a point, and a guess that is exactly right scores two. If two players are equally close, both score. The first player to 5 points wins.',
    icon: '<circle class="i-sa" cx="24" cy="24" r="15"/><path class="i-sb" d="M19.500 19.500a4.500 4.500 0 1 1 6.500 4c-1.400.800-2 1.700-2 3.500"/><circle class="i-fd" cx="24" cy="32.500" r="1.800"/>',
    scene: `<text class="a-pop" x="60" y="38" text-anchor="middle" font-size="26" font-weight="800" fill="var(--p2)" style="--d:0s">≈ 88</text><text class="a-pop" x="38" y="62" text-anchor="middle" font-size="13" font-weight="700" fill="var(--p0)" style="--d:.2s">85</text><text class="a-pop" x="82" y="62" text-anchor="middle" font-size="13" font-weight="700" fill="var(--p1)" style="--d:.35s">120</text>`,
    fresh({ players, shuffled, secret }) { secret.order = shuffled(Q.map((_, i) => i)); return { turn: -1, goal: 5, pts: Object.fromEntries(players.map(p => [p, 0])), n: 0, q: '', phase: 'ask', in: {}, show: null }; },
    begin: (r, api) => ask(r, api),
    active: (r, p) => r.phase === 'ask' && !r.in[p],
    move(r, sid, d, api) {
      if (!Number.isInteger(d.v) || d.v < 0 || d.v > 9999999) return false;
      api.secret.g[sid] = d.v; r.in[sid] = true;
      if (r.players.every(p => r.in[p])) reveal(r, api);
    },
    bot(r, api) { const a = api.secret.a, year = a > 1400 && a < 2030; return { v: Math.max(0, Math.round(year ? a + (api.rnd(61) - 30) : a * (0.65 + api.rnd(80) / 100))) }; },
    started: r => r.n > 1 || r.phase === 'show',
    score: (r, id) => ({ v: r.pts[id], unit: `of ${r.goal} points`, short: `of ${r.goal}` }),
    sub: (r, id) => (r.over ? '' : r.phase === 'ask' ? (r.in[id] ? 'guess is in' : 'thinking') : r.show && r.show.g[id] !== undefined ? `guessed ${fmt(r.show.g[id])}` : 'no guess'),
    status(r, ui) {
      if (r.over) return ui.over(r.players.map(p => `${ui.who(p)} ${r.pts[p]}`).join(' · '), 'game', 'Play again');
      if (r.phase === 'show') return { status: `The answer is ${fmt(r.show.a)}`, detail: r.show.win.length ? `Closest: ${ui.listNames(r.show.win)}.` : 'Nobody guessed.', tone: r.show.win.includes(ui.me) ? 'good' : '' };
      return ui.can ? { status: 'Type your best guess', detail: 'The closest guess scores. Exactly right scores two.', tone: 'mine' } : { status: 'Waiting for the other guesses', detail: 'All guesses are shown together.', tone: '' };
    },
    render(r, box, ui) {
      UI = ui; R = r;
      if (typedFor !== r.turnId + ':' + r.n) { typed = ''; typedFor = r.turnId + ':' + r.n; }
      ui.paint(box, 'shell', b => {
        const cardE = ui.el('div', 'gs-card'), pad = ui.el('div', 'gs-pad');
        cardE.append(ui.el('small', 'gs-no'), ui.el('p', 'gs-q'), ui.el('div', 'gs-res'));
        for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok']) { const e = ui.el('button', k === 'ok' ? 'go' : '', k === 'del' ? '⌫' : k === 'ok' ? 'OK' : k); e.type = 'button'; e.dataset.k = k; if (k === 'del') e.setAttribute('aria-label', 'Delete'); pad.append(e); }
        pad.addEventListener('click', e => { const t = e.target.closest('button'); if (t && !t.disabled) key(t.dataset.k); });
        b.append(cardE, ui.el('div', 'gs-entry'), pad);
      });
      box.querySelector('.gs-no').textContent = `Question ${r.n}`;
      box.querySelector('.gs-q').textContent = r.q;
      ui.paint(box.querySelector('.gs-res'), `${r.turnId}:${r.n}:${r.phase}`, res => {
        if (r.phase !== 'show') return;
        res.append(ui.el('b', 'gs-ans', fmt(r.show.a)));
        const row = ui.el('div', 'gs-row');
        for (const p of r.players) { const c = ui.el('span', r.show.win.includes(p) ? 'win' : ''); c.style.setProperty('--pc', ui.col(p)); c.append(ui.el('i', '', ui.who(p)), ui.el('b', '', r.show.g[p] === undefined ? '–' : fmt(r.show.g[p]))); row.append(c); }
        res.append(row);
      });
      box.classList.toggle('show', r.phase === 'show');
      for (const b of box.querySelectorAll('.gs-pad button')) b.disabled = !ui.can;
      draw();
    },
    css: `
      #labPanel.g-guesstimate { gap: clamp(8px, 2cqh, 16px); }
      .gs-card { width: min(100%, 560px); padding: clamp(12px, 3cqh, 24px) 18px; border-radius: 22px; background: var(--card); border: 1px solid var(--line); box-shadow: var(--shadow); text-align: center; display: flex; flex-direction: column; gap: 6px; flex: none; }
      .gs-no { font-weight: 800; letter-spacing: .08em; text-transform: uppercase; font-size: .72rem; color: var(--muted); }
      .gs-q { margin: 0; font-size: clamp(1.1rem, 5.2cqw, 1.7rem); font-weight: 800; line-height: 1.2; color: var(--ink); text-wrap: balance; }
      .gs-ans { display: block; line-height: 1.1; font-size: clamp(1.6rem, 8cqw, 3rem); color: var(--accent); animation: gsPop .4s ease; }
      @keyframes gsPop { from { transform: scale(.6); opacity: 0; } }
      .gs-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
      .gs-row span { display: inline-flex; flex-direction: column; min-width: 76px; padding: 6px 12px; border-radius: 14px; border: 2px solid color-mix(in srgb, var(--pc) 35%, transparent); }
      .gs-row span.win { background: color-mix(in srgb, var(--pc) 16%, transparent); border-color: var(--pc); }
      .gs-row i { font-style: normal; font-size: .78rem; font-weight: 700; color: var(--muted); } .gs-row b { font-size: 1.1rem; color: var(--ink); }
      .gs-entry { min-width: 200px; height: 54px; line-height: 34px; box-sizing: border-box; white-space: nowrap; padding: 8px 20px; border-radius: 16px; border: 2px solid var(--accent); background: var(--solid, #fff); color: var(--ink); font-size: 1.6rem; font-weight: 800; text-align: center; flex: none; }
      .gs-entry.dim { color: var(--muted); font-size: 1.1rem; line-height: 34px; border-color: var(--line); }
      #labPanel.g-guesstimate.show .gs-entry { display: none; }
      .gs-pad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; width: min(100%, 340px); flex: none; }
      .gs-pad button { height: clamp(48px, 9.5cqh, 62px); border-radius: 16px; font-size: 1.3rem; font-weight: 800; padding: 0; }
      .gs-pad button.go { background: var(--accent); color: var(--on-accent, #fff); border-color: transparent; }
      .gs-pad button:disabled { opacity: .4; }
      @media (orientation: landscape) and (max-height: 540px) { #labPanel.g-guesstimate { flex-direction: row; flex-wrap: wrap; align-content: center; gap: 8px 14px; } .gs-card { width: 38%; padding: 8px 10px; } .gs-q { font-size: 1.05rem; } .gs-entry { order: 3; min-height: 44px; font-size: 1.2rem; } .gs-pad { width: 56%; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 5px; } .gs-pad button { height: 44px; } .gs-ans { font-size: 1.5rem; } #labPanel.g-guesstimate.show .gs-pad { display: none; } #labPanel.g-guesstimate.show .gs-card { width: 90%; } }`,
  };
})());
