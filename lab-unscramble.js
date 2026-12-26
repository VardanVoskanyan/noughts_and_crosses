/* Noughts & more, game in test: Unscramble. The letters of a word, shuffled. Tap them back into order: the first player to make the word scores. */
'use strict';
labGame((() => {
  const LIST = ('planet garden bridge silver window forest castle rocket pencil island market candle button dragon friend guitar hammer jungle kitten ladder magnet orange pirate rabbit spider ticket violin winter yellow anchor basket camera desert engine flower giraffe harbour journey kitchen lantern monster picture rainbow sandwich teacher umbrella village whistle balloon captain diamond feather holiday library morning octopus penguin quarter shelter thunder blanket chimney dolphin elephant fountain mountain notebook painting question triangle apple beach chair dance eagle flame grape house juice lemon music night ocean piano queen river snake table tiger water zebra bread cloud dream field ghost heart light mouse plant robot smile storm train wheel').split(' ');
  const sortKey = w => w.split('').sort().join('');
  let UI = null, R = null, pick = [], pickFor = '', lockUntil = 0;
  function ask(r, api) {
    const S = api.secret, n = ++r.n, w = LIST[S.order[(n - 1) % LIST.length]];
    let mix = w;
    for (let k = 0; k < 20 && mix === w; k++) mix = api.shuffled(w.split('')).join('');
    S.word = w; r.letters = mix.toUpperCase(); r.phase = 'ask'; r.show = null;
    api.after(45000, a => { if (r.n === n && r.phase === 'ask') end(r, a, null); });
  }
  function end(r, api, by) {
    r.show = { by, word: api.secret.word.toUpperCase() }; r.phase = 'show';
    if (by !== null && ++r.pts[by] >= r.goal) return api.finish([by]);
    api.after(2600, a => ask(r, a));
  }
  const built = () => pick.map(i => R.letters[i]).join('');
  function tapTile(i) {
    if (!UI || !UI.can || Date.now() < lockUntil || pick.includes(i)) return;
    pick.push(i);
    if (pick.length === R.letters.length) { UI.act({ w: built().toLowerCase() }); lockUntil = Date.now() + 900; setTimeout(() => { if (R && R.phase === 'ask') { pick = []; paintTiles(true); } }, 900); }
    paintTiles();
  }
  function paintTiles(clear) {
    const box = document.getElementById('labPanel'), slots = box.querySelector('.us-slots'), tiles = box.querySelector('.us-tiles');
    if (!slots || !R) return;
    const shown = R.phase === 'show' ? R.show.word : built(), full = R.phase === 'ask' && pick.length === R.letters.length;
    [...slots.children].forEach((e, k) => { e.textContent = shown[k] || ''; e.className = shown[k] ? 'on' : ''; });
    slots.className = 'us-slots' + (R.phase === 'show' ? ' done' : full ? ' wrong' : '');
    [...tiles.children].forEach((b, i) => { b.disabled = !UI.can || pick.includes(i) || R.phase !== 'ask'; b.classList.toggle('used', pick.includes(i) || R.phase !== 'ask'); });
    if (clear) slots.className = 'us-slots';
    const undo = box.querySelector('.us-undo'); if (undo) undo.disabled = !UI.can || !pick.length || R.phase !== 'ask';
  }
  addEventListener('keydown', e => {
    const p = document.getElementById('labPanel');
    if (!p || p.hidden || p.dataset.game !== 'unscramble' || !R || R.phase !== 'ask' || e.ctrlKey || e.metaKey || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'Backspace') { e.preventDefault(); if (Date.now() >= lockUntil) { pick.pop(); paintTiles(); } return; }
    const ch = e.key.length === 1 ? e.key.toUpperCase() : '', i = ch ? [...R.letters].findIndex((c, k) => c === ch && !pick.includes(k)) : -1;
    if (i >= 0) { e.preventDefault(); tapTile(i); }
  });
  return {
    id: 'unscramble', label: 'Unscramble', cat: 'Guessing', max: 4, hue: 'var(--p1)', time: '2–5 min', botDelay: 11000,
    blurb: 'Shuffled letters. Be the first to put the word back together.',
    help: 'The letters of an everyday English word appear in the wrong order, for everyone at once. Tap the letters in the right order, or type them. When you have placed the last letter your word is checked: if it is right you score a point, if not the letters jump back and you try again. Tap a placed letter, or press backspace, to take it back. The first player to 5 points wins. If nobody finds the word in 45 seconds it is shown and the next one comes.',
    icon: '<rect class="i-fa" x="6" y="16" width="11" height="14" rx="3" transform="rotate(-8 11 23)"/><rect class="i-fb" x="19" y="18" width="11" height="14" rx="3" transform="rotate(6 24 25)"/><rect class="i-fd" x="32" y="15" width="11" height="14" rx="3" transform="rotate(-5 37 22)"/>',
    scene: ['T', 'A', 'N', 'P', 'L', 'E'].map((c, k) => `<g class="a-pop" style="--d:${k * 0.08}s"><rect x="${15 + k * 15.500}" y="${28 + (k % 2) * 5}" width="13" height="16" rx="3.500" fill="var(--p${k % 4})"/><text x="${21.500 + k * 15.500}" y="${40 + (k % 2) * 5}" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${c}</text></g>`).join(''),
    fresh({ players, shuffled, secret }) { secret.order = shuffled(LIST.map((_, i) => i)); return { turn: -1, goal: 5, pts: Object.fromEntries(players.map(p => [p, 0])), n: 0, letters: '', phase: 'ask', show: null }; },
    begin: (r, api) => ask(r, api),
    active: r => r.phase === 'ask',
    move(r, sid, d, api) {
      const w = typeof d.w === 'string' ? d.w.toLowerCase() : '';
      if (w !== api.secret.word && !(sortKey(w) === sortKey(api.secret.word) && typeof WORDS !== 'undefined' && WORDS && WORDS.has(w))) return false;
      api.secret.word = w; end(r, api, sid);
    },
    bot: (r, api) => ({ w: api.secret.word }),
    started: r => r.n > 1 || r.phase === 'show',
    score: (r, id) => ({ v: r.pts[id], unit: `of ${r.goal} points`, short: `of ${r.goal}` }),
    sub: () => '',
    status(r, ui) {
      if (r.over) return ui.over(r.players.map(p => `${ui.who(p)} ${r.pts[p]}`).join(' · '), 'game', 'Play again');
      if (r.phase === 'show') return r.show.by === null ? { status: `It was ${r.show.word}`, detail: 'Nobody found it in time.', tone: '' } : { status: `${ui.who(r.show.by)} found ${r.show.word}`, detail: 'Next word coming…', tone: r.show.by === ui.me ? 'good' : '' };
      return ui.playing ? { status: 'Unscramble the word', detail: 'Tap the letters in order, or type them.', tone: 'mine' } : { status: 'Who finds the word first?', detail: '', tone: '' };
    },
    render(r, box, ui) {
      UI = ui; R = r;
      const key = `${r.turnId}:${r.n}`;
      if (pickFor !== key) { pick = []; pickFor = key; lockUntil = 0; }
      if (typeof loadWords === 'function') loadWords();
      ui.paint(box, 'shell', b => {
        const slots = ui.el('div', 'us-slots'), tiles = ui.el('div', 'us-tiles'), undo = ui.el('button', 'us-undo', '⌫ Take back'); undo.type = 'button';
        slots.addEventListener('click', () => { if (R.phase === 'ask' && Date.now() >= lockUntil) { pick.pop(); paintTiles(); } });
        tiles.addEventListener('click', e => { const t = e.target.closest('button'); if (t && !t.disabled) tapTile(+t.dataset.i); });
        undo.addEventListener('click', () => { if (R.phase === 'ask' && Date.now() >= lockUntil) { pick.pop(); paintTiles(); } });
        b.append(ui.el('small', 'us-no'), slots, tiles, undo);
      });
      box.querySelector('.us-no').textContent = `Word ${r.n}`;
      ui.paint(box.querySelector('.us-slots'), key, s => { for (let k = 0; k < r.letters.length; k++) s.append(ui.el('span')); });
      ui.paint(box.querySelector('.us-tiles'), key, t => { t.style.setProperty('--n', r.letters.length); [...r.letters].forEach((c, i) => { const b = ui.el('button', '', c); b.type = 'button'; b.dataset.i = i; t.append(b); }); });
      box.style.setProperty('--n', r.letters.length);
      paintTiles();
    },
    css: `
      #labPanel.g-unscramble { gap: clamp(10px, 3cqh, 22px); --w: min(calc((100cqw - 16px - (var(--n) - 1) * 6px) / var(--n)), 64px, 18cqh); }
      .us-no { font-weight: 800; letter-spacing: .08em; text-transform: uppercase; font-size: .72rem; color: var(--muted); }
      .us-slots, .us-tiles { display: flex; gap: 6px; flex: none; }
      .us-slots span { width: var(--w); height: calc(var(--w) * 1.15); border-radius: 12px; border: 2px dashed var(--line); display: flex; align-items: center; justify-content: center; font-size: calc(var(--w) * .5); font-weight: 800; color: var(--ink); }
      .us-slots span.on { border-style: solid; border-color: var(--accent); background: var(--solid, #fff); animation: usIn .16s ease; }
      @keyframes usIn { from { transform: scale(.7); } }
      .us-slots.wrong { animation: usNo .35s ease; } .us-slots.wrong span.on { border-color: var(--bad, #d2402f); }
      .us-slots.done span.on { background: var(--accent); color: var(--on-accent, #fff); }
      @keyframes usNo { 25% { transform: translateX(-8px); } 75% { transform: translateX(8px); } }
      .us-tiles button { width: var(--w); height: max(44px, calc(var(--w) * 1.15)); padding: 0; border-radius: 12px; font-size: calc(var(--w) * .5); font-weight: 800; background: var(--solid, #fff); color: var(--ink); border: 1px solid var(--line); box-shadow: 0 5px 0 color-mix(in srgb, var(--ink) 14%, transparent); transition: transform .1s ease, opacity .15s ease; }
      .us-tiles button:not(:disabled):active { transform: translateY(3px); } .us-tiles button.used { opacity: .18; box-shadow: none; }
      @media (orientation: landscape) and (max-height: 540px) { #labPanel.g-unscramble { --w: min(calc((100cqw - 16px - (var(--n) - 1) * 6px) / var(--n)), 54px); gap: 8px; } .us-no, .us-undo { display: none; } .us-slots span { height: 40px; } .us-tiles button { height: 44px; } }
      .us-undo { min-height: 46px; padding: 0 18px; border-radius: 14px; font-weight: 800; } .us-undo:disabled { opacity: .4; }`,
  };
})());
