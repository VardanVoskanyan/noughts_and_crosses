/* Noughts & more, game in test: Tap rush. Nine pads. One lights up for everybody at the same moment: the first to tap it scores. Tap too early and you sit that one out. */
'use strict';
labGame((() => {
  let UI = null;
  function arm(r, api) {
    const n = ++r.n;
    r.phase = 'wait'; r.lit = -1; r.hit = null; r.out = Object.fromEntries(r.players.map(p => [p, false]));
    api.after(1300 + api.rnd(2400), a => {
      if (r.n !== n || r.phase !== 'wait') return;
      r.phase = 'lit'; r.lit = a.rnd(9); a.secret.at = Date.now();
      a.after(2600, b => { if (r.n === n && r.phase === 'lit') { r.phase = 'hit'; r.hit = { by: null }; b.after(1000, c => arm(r, c)); } });
    });
  }
  return {
    id: 'taprush', label: 'Tap rush', cat: 'Action', max: 4, hue: 'var(--hit)', time: '1–3 min', botDelay: 560,
    blurb: 'A pad lights up. Be the first to tap it.',
    help: 'Nine pads, all dark. After a pause of unknown length one of them lights up, for every player at the same moment. The first to tap the lit pad scores a point. Tap any pad before the light comes on, or tap the wrong pad, and you sit out until the next light. The first player to 7 points wins.',
    icon: '<rect class="i-sg" x="8" y="8" width="32" height="32" rx="6"/><circle class="i-fd" cx="24" cy="24" r="7"/><path class="i-sa" d="M24 11v3M24 34v3M11 24h3M34 24h3"/>',
    scene: [0, 1, 2, 3, 4, 5, 6, 7, 8].map(k => `<rect ${k === 4 ? 'class="a-pop" style="--d:.3s" fill="var(--hit)"' : 'fill="var(--pv-ink)" opacity=".14"'} x="${33 + (k % 3) * 19}" y="${13 + Math.floor(k / 3) * 19}" width="16" height="16" rx="4"/>`).join(''),
    fresh: ({ players }) => ({ turn: -1, goal: 7, pts: Object.fromEntries(players.map(p => [p, 0])), n: 0, phase: 'wait', lit: -1, out: {}, hit: null }),
    begin: (r, api) => arm(r, api),
    active: (r, p) => (r.phase === 'lit' || (r.phase === 'wait' && p !== BOT_ID)) && !r.out[p],
    move(r, sid, d, api) {
      if (!Number.isInteger(d.i) || d.i < 0 || d.i > 8) return false;
      if (r.phase === 'wait' || d.i !== r.lit) { r.out[sid] = true; return; }
      r.pts[sid]++; r.hit = { by: sid, ms: Date.now() - api.secret.at }; r.phase = 'hit';
      if (r.pts[sid] >= r.goal) return api.finish([sid]);
      api.after(1200, a => arm(r, a));
    },
    bot: r => (r.phase === 'lit' ? { i: r.lit } : null),
    started: r => r.n > 1 || r.phase !== 'wait',
    score: (r, id) => ({ v: r.pts[id], unit: `of ${r.goal} points`, short: `of ${r.goal}` }),
    sub: (r, id) => (r.over ? '' : r.out[id] ? 'sitting out' : ''),
    status(r, ui) {
      if (r.over) return ui.over(r.players.map(p => `${ui.who(p)} ${r.pts[p]}`).join(' · '), 'game', 'Play again');
      if (r.phase === 'hit') return r.hit.by === null ? { status: 'Nobody got it', detail: 'Next light coming…', tone: '' } : { status: `${ui.who(r.hit.by)} got it`, detail: `In ${(r.hit.ms / 1000).toFixed(2)} seconds.`, tone: r.hit.by === ui.me ? 'good' : '' };
      if (ui.playing && r.out[ui.me]) return { status: r.phase === 'wait' ? 'Too early!' : 'Wrong pad!', detail: 'You sit out until the next light.', tone: 'bad' };
      return r.phase === 'lit' ? { status: 'Tap it!', detail: '', tone: 'mine' } : { status: 'Wait for the light…', detail: 'Tap the pad that lights up. Tapping early means sitting out.', tone: '' };
    },
    render(r, box, ui) {
      UI = ui;
      ui.paint(box, 'shell', b => {
        const g = ui.el('div', 'tr-grid');
        for (let i = 0; i < 9; i++) { const p = ui.el('button', '', ''); p.type = 'button'; p.dataset.i = i; p.setAttribute('aria-label', `Pad ${i + 1}`); g.append(p); }
        let at = 0;
        const tap = e => { const t = e.target.closest('button'); if (!t || !UI.can) return; if (e.type === 'click' && Date.now() - at < 700) return; if (e.type === 'pointerdown') at = Date.now(); UI.act({ i: +t.dataset.i }); };
        g.addEventListener('pointerdown', tap); g.addEventListener('click', tap);
        b.append(g);
      });
      const g = box.querySelector('.tr-grid');
      g.className = 'tr-grid' + (ui.playing && r.out[ui.me] && r.phase !== 'hit' ? ' out' : '');
      [...g.children].forEach((p, i) => { const cls = i === r.lit ? (r.phase === 'hit' ? 'done' : 'lit') : ''; if (p.className !== cls) p.className = cls; p.style.setProperty('--pc', r.hit && r.hit.by !== null ? ui.col(r.hit.by) : 'var(--hit)'); });
    },
    css: `
      .tr-grid { --s: min(calc((100cqw - 32px) / 3), calc((100cqh - 32px) / 3), 170px); display: grid; grid-template-columns: repeat(3, var(--s)); grid-auto-rows: var(--s); gap: 12px; flex: none; touch-action: manipulation; }
      .tr-grid button { padding: 0; border-radius: 22%; border: 2px solid var(--line); background: color-mix(in srgb, var(--ink) 7%, var(--solid, #fff)); box-shadow: inset 0 -5px 0 rgba(15, 20, 40, .08); transition: transform .08s ease, background-color .08s linear; }
      .tr-grid button:active { transform: scale(.95); }
      .tr-grid button.lit { background: var(--hit); border-color: transparent; box-shadow: 0 0 0 6px color-mix(in srgb, var(--hit) 30%, transparent), 0 10px 26px color-mix(in srgb, var(--hit) 45%, transparent); }
      .tr-grid button.done { background: var(--pc); border-color: transparent; opacity: .75; }
      .tr-grid.out { opacity: .45; }
      @media (orientation: landscape) and (max-height: 540px) { .tr-grid { --s: min(calc((100cqw - 60px) / 5), calc((100cqh - 14px) / 2)); grid-template-columns: repeat(5, var(--s)); gap: 10px; } }`,
  };
})());
