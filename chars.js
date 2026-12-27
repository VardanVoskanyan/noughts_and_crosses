/* Characters: who you are on your seat card and in the running games. Drawn here, no picture files. */
const CHARS = [
  { id: 'leo', name: 'Leo', skin: '#f1c7a0', hair: '#3a2a22', top: 'short' },
  { id: 'mia', name: 'Mia', skin: '#f3cba8', hair: '#7a4428', top: 'pony' },
  { id: 'sam', name: 'Sam', skin: '#8d5a3c', hair: '#1c1614', top: 'short' },
  { id: 'zoe', name: 'Zoe', skin: '#9a6644', hair: '#1c1614', top: 'puffs' },
  { id: 'ava', name: 'Ava', skin: '#f6d5b6', hair: '#e0b040', top: 'long' },
  { id: 'kai', name: 'Kai', skin: '#d9a57c', hair: '#b8472c', top: 'cap' },
  { id: 'fox', name: 'Fox', skin: '#e8842c', hair: '#e8842c', top: 'fox', muzzle: '#fff4e4', ear: '#3a2a22', animal: 1, tail: 1 },
  { id: 'cat', name: 'Cat', skin: '#8c90a2', hair: '#8c90a2', top: 'cat', muzzle: '#f3f3f6', ear: '#f2a7b4', animal: 1, tail: 1 },
  { id: 'panda', name: 'Panda', skin: '#f7f7f7', hair: '#f7f7f7', top: 'bear', muzzle: '#ffffff', ear: '#22232e', animal: 1 },
  { id: 'bunny', name: 'Bunny', skin: '#efe4dc', hair: '#efe4dc', top: 'rabbit', muzzle: '#ffffff', ear: '#f2a7b4', animal: 1 },
  { id: 'frog', name: 'Frog', skin: '#5fb84a', hair: '#5fb84a', top: 'frog', muzzle: '#c4eaa4', ear: '#5fb84a', animal: 1 },
  { id: 'robot', name: 'Robot', skin: '#b9c2d0', hair: '#b9c2d0', top: 'robot', muzzle: '#1d2233', ear: '#5ff0ff', animal: 1 }];
const cleanChar = x => (CHARS.some(c => c.id === x) ? x : CHARS[0].id);
const charBy = id => CHARS.find(c => c.id === id) || CHARS[0];
let myChar = CHARS[Math.floor(Math.random() * CHARS.length)].id;
try { const k = localStorage.getItem('nm-char'); if (k) myChar = cleanChar(k); } catch (e) { /* private window: the choice is simply not remembered */ }
function setMyChar(id) { myChar = cleanChar(id); try { localStorage.setItem('nm-char', myChar); } catch (e) {} }

// A head, centred on (x, y) with radius r. side 0 looks at you, 1 looks to the right. col is the player's colour (for a cap).
function chHead(ctx, C, x, y, r, side, hurt, col) {
  const f = (side || 0) * 0.34, b = -f * 1.1, dk = '#16182c', T = C.top;
  ctx.save(); ctx.translate(x, y); ctx.scale(r, r); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const disc = (cx, cy, rx, ry, c, rot) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry || rx, rot || 0, 0, 7); ctx.fill(); };
  const tri = (p, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[4], p[5]); ctx.closePath(); ctx.fill(); };
  // behind the head
  if (T === 'pony') { disc(b - 0.98, 0.12, 0.34, 0.72, C.hair, 0.42); disc(b - 0.86, -0.5, 0.2, 0.2, '#ff6f91'); }
  else if (T === 'long') disc(b * 0.7, 0.3, 1.1, 1.2, C.hair);
  else if (T === 'puffs') for (const s of [-1, 1]) disc(s * 0.84 + b * 0.4, -0.78, 0.5, 0.5, C.hair);
  else if (T === 'fox' || T === 'cat') for (const s of [-1, 1]) { const o = b * 0.4, h = T === 'fox' ? 1.62 : 1.42; tri([s * 0.98 + o, -0.3, s * 0.74 + o, -h, s * 0.08 + o, -0.84], C.skin); tri([s * 0.8 + o, -0.6, s * 0.7 + o, -h + 0.3, s * 0.36 + o, -0.84], C.ear); }
  else if (T === 'bear') for (const s of [-1, 1]) disc(s * 0.78 + b * 0.4, -0.8, 0.4, 0.4, C.ear);
  else if (T === 'rabbit') for (const s of [-1, 1]) { disc(s * 0.4 + b * 0.5, -1.5, 0.27, 0.82, C.skin, s * 0.14); disc(s * 0.4 + b * 0.5, -1.46, 0.13, 0.6, C.ear, s * 0.14); }
  else if (T === 'frog') for (const s of [-1, 1]) disc(s * 0.52 + f * 0.6, -0.8, 0.42, 0.42, C.skin);
  else if (T === 'robot') { ctx.strokeStyle = '#7d8798'; ctx.lineWidth = 0.12; ctx.beginPath(); ctx.moveTo(0, -0.9); ctx.lineTo(0, -1.4); ctx.stroke(); disc(0, -1.5, 0.17, 0.17, C.ear); }
  // the head itself
  if (T === 'robot') { ctx.fillStyle = C.skin; ctx.beginPath(); ctx.roundRect(-1, -0.92, 2, 1.84, 0.4); ctx.fill(); for (const s of [-1, 1]) disc(s * 1.02, 0, 0.14, 0.3, '#7d8798'); }
  else disc(0, T === 'frog' ? 0.06 : 0, 1, T === 'frog' ? 0.9 : 1, C.skin);
  // markings
  if (T === 'fox') { tri([f - 0.98, 0.05, f * 1.4, 1.02, f * 1.2, 0.02], C.muzzle); tri([f + 0.98, 0.05, f * 1.4, 1.02, f * 1.2, 0.02], C.muzzle); }
  else if (T === 'cat') disc(f * 1.2, 0.46, 0.5, 0.36, C.muzzle);
  else if (T === 'bear') { for (const s of [-1, 1]) disc(f + s * 0.38, -0.02, 0.25, 0.33, C.ear, -s * 0.35); disc(f * 1.2, 0.5, 0.36, 0.27, C.muzzle); }
  else if (T === 'rabbit') disc(f * 1.2, 0.46, 0.44, 0.33, C.muzzle);
  else if (T === 'frog') disc(f * 0.8, 0.52, 0.72, 0.36, C.muzzle);
  else if (T === 'robot') { ctx.fillStyle = C.muzzle; ctx.beginPath(); ctx.roundRect(-0.74 + f * 0.5, -0.52, 1.48, 1.04, 0.26); ctx.fill(); }
  // hair over the forehead
  if (!C.animal) {
    const hat = T === 'cap';
    ctx.fillStyle = C.hair; ctx.beginPath(); ctx.arc(0, 0, 1.05, Math.PI * 0.94, Math.PI * 2.04); ctx.bezierCurveTo(0.72 + f, hat ? -0.2 : -0.52, -0.15 + f, hat ? -0.2 : -0.22, -1.03, hat ? 0.1 : 0.2); ctx.fill();
    if (hat) { ctx.fillStyle = col || '#e2483d'; ctx.beginPath(); ctx.arc(0, -0.22, 1.08, Math.PI, Math.PI * 2); ctx.closePath(); ctx.fill(); disc(0.42 + f * 1.5, -0.24, 0.82, 0.15, col || '#e2483d'); disc(0, -1.26, 0.12, 0.08, '#ffffff'); }
  }
  // eyes, nose, mouth
  const ey = (hurt ? 0.16 : 0.06) + (T === 'frog' ? 0 : 0), er = 0.125;
  if (T === 'frog') for (const s of [-1, 1]) { disc(s * 0.52 + f * 0.6, -0.8, 0.27, 0.27, '#ffffff'); disc(s * 0.52 + f * 0.95, -0.78, 0.13, 0.15, dk); }
  else if (T === 'robot') for (const s of [-1, 1]) disc(f * 0.8 + s * 0.36, -0.1, 0.17, hurt ? 0.06 : 0.17, C.ear);
  else for (const s of [-1, 1]) { disc(f + s * 0.38, ey, er, er * 1.25, dk); disc(f + s * 0.38 + 0.04, ey - 0.05, 0.04, 0.04, '#ffffff'); }
  ctx.strokeStyle = T === 'robot' ? C.ear : dk; ctx.lineWidth = 0.075;
  if (T === 'fox' || T === 'bear') disc(f * 1.4, T === 'fox' ? 0.46 : 0.42, 0.13, 0.1, dk);
  else if (T === 'cat' || T === 'rabbit') tri([f * 1.2 - 0.1, 0.34, f * 1.2 + 0.1, 0.34, f * 1.2, 0.46], '#e8798d');
  if (T === 'cat') { ctx.lineWidth = 0.04; for (const s of [-1, 1]) for (const k of [0, 1]) { ctx.beginPath(); ctx.moveTo(f * 1.2 + s * 0.3, 0.46 + k * 0.1); ctx.lineTo(f * 1.2 + s * 0.95, 0.38 + k * 0.24); ctx.stroke(); } ctx.lineWidth = 0.075; }
  ctx.beginPath();
  if (T === 'frog') ctx.arc(f * 0.8, 0.2, 0.62, Math.PI * 0.2, Math.PI * 0.8);
  else if (T === 'robot') { ctx.moveTo(f * 0.8 - 0.26, 0.3); ctx.lineTo(f * 0.8 + 0.26, 0.3); }
  else if (C.animal) ctx.arc(f * 1.3, 0.52, 0.16, Math.PI * 0.1, Math.PI * 0.9);
  else ctx.arc(f * 1.1, 0.36, 0.26, Math.PI * 0.16, Math.PI * 0.84);
  ctx.stroke();
  if (!C.animal) for (const s of [-1, 1]) disc(f + s * 0.6, 0.4, 0.17, 0.1, 'rgba(236,104,96,.3)');
  ctx.restore();
}
// A small picture of a face for seat cards and the picker
const chPics = {};
function chPic(id) {
  if (chPics[id]) return chPics[id];
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  chHead(cv.getContext('2d'), charBy(id), 64, 76, 40, 0, false);
  return chPics[id] = cv.toDataURL();
}
