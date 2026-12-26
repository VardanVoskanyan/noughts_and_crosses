/* Noughts & more, game in test: Echo. Four pads play a sequence that grows by one each round. Everyone repeats it on their own screen.
   One wrong tap and you are out; the last player still in wins. */
'use strict';
labGame((() => {
  let UI = null, R = null, playing = '', timers = [];
  const alive = r => r.players.filter(p => !r.out[p]);
  function round(r, api) {
    const n = ++r.n;
    r.seq.push(api.rnd(4)); r.phase = 'show'; r.pos = Object.fromEntries(r.players.map(p => [p, 0]));
    api.after(900 + r.seq.length * 620, a => {
      if (r.n !== n) return;
      r.phase = 'go';
      a.after(4000 + r.seq.length * 1300, b => { if (r.n !== n || r.phase !== 'go') return; for (const p of alive(r)) if (r.pos[p] < r.seq.length) r.out[p] = n; settle(r, b); });
    });
  }
  function settle(r, api) {
    const left = alive(r);
    if (left.some(p => r.pos[p] < r.seq.length)) return;
    if (!left.length) return api.finish(r.players.filter(p => r.out[p] === r.n));      // everybody still in fell in the same round: they share it
    if (left.length === 1 && r.players.length > 1) return api.finish(left);
    r.phase = 'pause'; for (const p of left) r.best[p] = r.seq.length;
    const n = r.n; api.after(900, a => { if (r.n === n) round(r, a); });
  }
  function flash(i, ms) { const b = document.querySelector(`.ec-grid button[data-i="${i}"]`); if (!b) return; b.classList.add('on'); if (UI) UI.beep && 0; setTimeout(() => b.classList.remove('on'), ms); }
  function playSeq(r) {
    for (const t of timers) clearTimeout(t);
    timers = r.seq.map((c, k) => setTimeout(() => flash(c, 380), 500 + k * 620));
  }
  return {
    id: 'echo', label: 'Echo', cat: 'Action', max: 4, hue: 'var(--p3)', time: '2–5 min', botDelay: 520,
    blurb: 'Watch the pads, repeat the sequence. It grows every round.',
    help: 'Four coloured pads light up in a sequence. When it has finished, everyone repeats it on their own screen by tapping the pads in the same order. Each round the same sequence comes back one step longer. Tap a wrong pad, or run out of time, and you are out. The last player still in wins; if the last players all go out in the same round, they share the win.',
    icon: '<rect class="i-fa" x="8" y="8" width="15" height="15" rx="4"/><rect class="i-fb" x="25" y="8" width="15" height="15" rx="4"/><rect class="i-fc" x="8" y="25" width="15" height="15" rx="4"/><rect class="i-fd" x="25" y="25" width="15" height="15" rx="4"/>',
    scene: [0, 1, 2, 3].map(k => `<rect class="a-pop" x="${40 + (k % 2) * 21}" y="${19 + Math.floor(k / 2) * 21}" width="19" height="19" rx="5" fill="var(--p${k})" style="--d:${k * 0.22}s"/>`).join(''),
    fresh: ({ players }) => ({ turn: -1, n: 0, seq: [], phase: 'show', pos: {}, out: Object.fromEntries(players.map(p => [p, 0])), best: Object.fromEntries(players.map(p => [p, 0])) }),
    begin: (r, api) => round(r, api),
    active: (r, p) => r.phase === 'go' && !r.out[p] && r.pos[p] < r.seq.length,
    move(r, sid, d, api) {
      if (!Number.isInteger(d.i) || d.i < 0 || d.i > 3) return false;
      if (d.i === r.seq[r.pos[sid]]) r.pos[sid]++; else r.out[sid] = r.n;
      settle(r, api);
    },
    bot(r, api) { const right = r.seq[r.pos[api.bot]]; return { i: r.seq.length > 4 && api.rnd(100) < 3 + r.seq.length ? (right + 1 + api.rnd(3)) % 4 : right }; },
    started: r => r.n > 1 || r.phase !== 'show',
    score: (r, id) => ({ v: r.best[id], unit: 'steps' }),
    sub: (r, id) => (r.over ? '' : r.out[id] ? 'out' : r.phase === 'go' ? `${r.pos[id]} of ${r.seq.length}` : ''),
    status(r, ui) {
      if (r.over) return ui.over(`The sequence reached ${r.seq.length} steps.`, 'game', 'Play again');
      if (ui.playing && r.out[ui.me]) return { status: 'You are out', detail: 'Watching the others finish.', tone: 'bad' };
      if (r.phase === 'show') return { status: 'Watch…', detail: `${r.seq.length} ${r.seq.length === 1 ? 'step' : 'steps'} this round.`, tone: '' };
      if (r.phase === 'pause') return { status: 'Right! One more step…', detail: '', tone: 'good' };
      return ui.can ? { status: 'Your turn: repeat it', detail: `${r.pos[ui.me]} of ${r.seq.length} done.`, tone: 'mine' } : { status: 'Waiting for the others', detail: '', tone: '' };
    },
    render(r, box, ui) {
      UI = ui; R = r;
      ui.paint(box, 'shell', b => {
        const g = ui.el('div', 'ec-grid');
        for (let i = 0; i < 4; i++) { const p = ui.el('button', '', ''); p.type = 'button'; p.dataset.i = i; p.style.setProperty('--c', `var(--p${i})`); p.setAttribute('aria-label', `Pad ${i + 1}`); g.append(p); }
        g.addEventListener('click', e => { const t = e.target.closest('button'); if (t && UI.can) { flash(+t.dataset.i, 180); UI.act({ i: +t.dataset.i }); } });
        b.append(g);
      });
      const g = box.querySelector('.ec-grid'), key = `${r.turnId}:${r.n}`;
      g.className = 'ec-grid' + (r.phase === 'go' && ui.can ? ' go' : '') + (ui.playing && r.out[ui.me] ? ' out' : '');
      if (r.phase === 'show' && playing !== key && !r.over) { playing = key; playSeq(r); }
    },
    css: `
      .ec-grid { --s: min(calc((100cqw - 30px) / 2), calc((100cqh - 30px) / 2), 230px); display: grid; grid-template-columns: repeat(2, var(--s)); grid-auto-rows: var(--s); gap: 14px; flex: none; touch-action: manipulation; }
      .ec-grid button { padding: 0; border: 0; border-radius: 22%; background: var(--c); opacity: .38; transition: opacity .12s linear, transform .1s ease; box-shadow: inset 0 -6px 0 rgba(0, 0, 0, .16); }
      .ec-grid.go button { opacity: .7; }
      .ec-grid button.on { opacity: 1; transform: scale(1.05); box-shadow: 0 0 0 6px color-mix(in srgb, var(--c) 35%, transparent), 0 12px 28px color-mix(in srgb, var(--c) 50%, transparent); }
      .ec-grid.out { filter: grayscale(.8); }
      @media (orientation: landscape) and (max-height: 540px) { .ec-grid { --s: min(calc((100cqw - 60px) / 4), calc(100cqh - 12px)); grid-template-columns: repeat(4, var(--s)); } }`,
  };
})());
