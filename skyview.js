/* Noughts & more: Skyway's picture. The course, the physics and the controls live in skyway.js; this file only draws.
   It is drawn with three.js (three-sky.js, MIT licence, fetched the first time Skyway is opened), in rounded shapes and flat colours. */
'use strict';
const SKY3 = { state: 0, R: null, scene: null, cam: null, C: null, theme: -1, world: null, dyn: [], figs: {}, mats: {}, last: 0, slow: 0, ema: 16, warm: 0, shadows: true, pr: 0 };
function sky3Load() {
  if (SKY3.state) return SKY3.state;
  SKY3.state = 1;
  const s = document.createElement('script'); s.src = 'three-sky.js?v=' + VERSION;
  s.onload = () => { SKY3.state = typeof T3 === 'undefined' ? -1 : 2; }; s.onerror = () => { SKY3.state = -1; };
  document.head.append(s);
  return 1;
}
const SK_TH = [
  { top: 0x3f97f2, hor: 0xd9effd, fog: 0xd3ebfb, sun: 0xfff0d2, sunI: 2.7, sky: 0xcfe6ff, gnd: 0xd9cdbb, hemi: 1.35, dir: [0.5, 0.74, 0.46], cloud: 0xffffff, sea: 0xf3faff, grass: 0x6fd060, grass2: 0x58b84e, earth: 0xc58a58, earth2: 0x9c6a44, leaf: [0x46b060, 0x5cc46a, 0x3a9a58], stone: 0xfff3dd, star: 0, glow: 0.0 },
  { top: 0x6f63d2, hor: 0xffc7a3, fog: 0xf9c6b2, sun: 0xffc48c, sunI: 2.5, sky: 0xdcc6ff, gnd: 0xd9a99a, hemi: 1.25, dir: [-0.82, 0.4, 0.41], cloud: 0xffe6d9, sea: 0xfbd9d2, grass: 0x9ad06a, grass2: 0x7fb85a, earth: 0xc0785a, earth2: 0x955a48, leaf: [0xf0954a, 0xe8b04e, 0xd97a48], stone: 0xfff0e0, star: 0.25, glow: 0.5 },
  { top: 0x141c52, hor: 0x4a5fb4, fog: 0x4155a4, sun: 0xd6e0ff, sunI: 2.1, sky: 0xa9b8ff, gnd: 0x5a5f9a, hemi: 1.9, dir: [0.38, 0.62, 0.68], cloud: 0x7083c8, sea: 0x3a4c92, grass: 0x62d0a6, grass2: 0x48b090, earth: 0x8a76aa, earth2: 0x655588, leaf: [0x35988c, 0x46b0a0, 0x2a7f7a], stone: 0xcfd6f2, star: 1, glow: 1 }];
// the rim colour of each kind of stretch (the top is a dark inset panel)
const SK_RIM = { movers: 0xf7c548, lift: 0xb68cf5, spinner: 0xf38b5a, lava: 0x8fa0c0, rings: 0x3cc7b6, wheel: 0xdba266, fork: 0x6fcf8f, '': 0xf7c548 };

function sky3Init() {
  const cv = $('gl'), R = new T3.WebGLRenderer({ canvas: cv, antialias: true, alpha: false, powerPreference: 'high-performance' });
  R.toneMapping = T3.NeutralToneMapping; R.toneMappingExposure = 1.05;
  R.shadowMap.enabled = true; R.shadowMap.type = T3.PCFShadowMap;
  SKY3.R = R; SKY3.cam = new T3.PerspectiveCamera(2 * 0.52 * 180 / Math.PI, 1, 0.3, 420);
  SKY3.geo = {
    ball: new T3.SphereGeometry(1, 18, 12), blob3: new T3.IcosahedronGeometry(1, 3), ballLo: new T3.SphereGeometry(1, 10, 6), blob: new T3.IcosahedronGeometry(1, 2), rock: new T3.IcosahedronGeometry(1, 1), cyl: new T3.CylinderGeometry(1, 1, 1, 20), cone: new T3.ConeGeometry(1, 1, 16), tuft: new T3.ConeGeometry(0.5, 1, 5),
    gem: new T3.OctahedronGeometry(1, 0), disc: new T3.CircleGeometry(1, 28), cap: new T3.SphereGeometry(1, 28, 12, 0, 6.2832, 0, 1.5708), peak: new T3.ConeGeometry(1, 1, 7), torus: new T3.TorusGeometry(1, 0.11, 12, 36), box: new T3.BoxGeometry(1, 1, 1),
  };
  const g = document.createElement('canvas'); g.width = g.height = 64; const x = g.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  SKY3.glowTex = new T3.CanvasTexture(g);
}
const sk3Mat = (hex, o) => { const k = hex + ':' + (o ? JSON.stringify(o) : ''); return SKY3.mats[k] || (SKY3.mats[k] = new T3.MeshStandardMaterial(Object.assign({ color: hex, roughness: 0.85, metalness: 0 }, o || {}))); };
const sk3RB = (w, h, d, r) => { const k = 'rb' + [w, h, d, r].map(v => v.toFixed(2)).join('_'); return SKY3.geo[k] || (SKY3.geo[k] = new T3.RoundedBoxGeometry(w, h, d, 2, Math.max(0.02, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01)))); };
function sk3Mesh(geo, mat, x, y, z, sx, sy, sz, sh) { const m = new T3.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); if (sx !== undefined) m.scale.set(sx, sy === undefined ? sx : sy, sz === undefined ? sx : sz); m.castShadow = sh !== false; m.receiveShadow = sh !== false; return m; }
const sk3Shade = (hex, k) => { const c = new T3.Color(hex); c.multiplyScalar(k); return c.getHex(); };
const sk3Glow = (hex, size, op) => { const s = new T3.Sprite(new T3.SpriteMaterial({ map: SKY3.glowTex, color: hex, transparent: true, opacity: op, depthWrite: false, blending: T3.AdditiveBlending, fog: false })); s.scale.set(size, size, 1); return s; };

/* ---------- a runner: one rounded body, limbs that hang from it, a face, and whatever the chosen character wears on top ---------- */
function sk3Figure(C, colHex) {
  const G = SKY3.geo, root = new T3.Group(), body = new T3.Group(), T = C.top, skin = sk3Mat(C.skin, { roughness: 0.7 }), shirt = sk3Mat(colHex, { roughness: 0.6 }), dark = sk3Mat(sk3Shade(colHex, 0.55), { roughness: 0.7 }), hair = sk3Mat(C.hair, { roughness: 0.8 }),
    mz = sk3Mat(C.muzzle || '#ffffff', { roughness: 0.7 }), er = sk3Mat(C.ear || C.skin, { roughness: 0.7 }), white = sk3Mat(0xffffff, { roughness: 0.5 }), ink = sk3Mat(0x1a1c30, { roughness: 0.4 }), limbSkin = C.animal ? skin : skin, legMat = C.animal ? sk3Mat(sk3Shade(C.skin, 0.82), { roughness: 0.7 }) : dark, shoe = C.animal ? mz : white;
  const add = (p, geo, mat, x, y, z, sx, sy, sz) => { const m = sk3Mesh(geo, mat, x, y, z, sx, sy, sz); p.add(m); return m; };
  root.add(body);
  // torso: a soft bean in the player's colour, a darker seat below it
  add(body, G.ball, shirt, 0, 0.66, 0, 0.33, 0.36, 0.29);
  add(body, G.ball, dark, 0, 0.47, 0, 0.3, 0.2, 0.27);
  if (!C.animal) add(body, G.ball, dark, 0, 0.7, -0.22, 0.2, 0.24, 0.13);                 // a little pack
  const limbs = {};
  for (const sd of [-1, 1]) {
    const hip = new T3.Group(); hip.position.set(sd * 0.14, 0.42, 0); body.add(hip);
    add(hip, G.ball, legMat, 0, -0.14, 0, 0.115, 0.2, 0.12); add(hip, G.ball, shoe, 0, -0.33, 0.05, 0.125, 0.09, 0.19);
    const sh = new T3.Group(); sh.position.set(sd * 0.31, 0.82, 0); body.add(sh);
    add(sh, G.ball, shirt, 0, -0.03, 0, 0.11, 0.12, 0.11); add(sh, G.ball, shirt, sd * 0.03, -0.17, 0, 0.085, 0.17, 0.085); add(sh, G.ball, limbSkin, sd * 0.04, -0.34, 0, 0.085, 0.085, 0.085);
    limbs[sd] = { hip, sh };
  }
  // head: sits into the shoulders, so there is no neck to come apart
  const head = new T3.Group(); head.position.set(0, 1.2, 0.02); body.add(head);
  if (T === 'robot') head.add(sk3Mesh(sk3RB(0.62, 0.52, 0.54, 0.14), skin, 0, 0, 0)); else add(head, G.ball, skin, 0, 0, 0, 0.36, 0.34, 0.34);
  let ey = 0.02, ex = 0.13, ez = 0.31, eyeMat = ink;
  if (!C.animal) {
    add(head, G.cap, hair, 0, 0.03, -0.02, 0.385, 0.36, 0.37);
    if (T === 'pony') { add(head, G.ball, sk3Mat(0xff6f91), 0, 0.12, -0.36, 0.08); add(head, G.ball, hair, 0, -0.1, -0.44, 0.11, 0.26, 0.11); }
    else if (T === 'long') add(head, G.ball, hair, 0, -0.16, -0.14, 0.37, 0.36, 0.24);
    else if (T === 'puffs') for (const sd of [-1, 1]) add(head, G.ball, hair, sd * 0.27, 0.3, -0.03, 0.17);
    else if (T === 'cap') { add(head, G.cap, shirt, 0, 0.06, 0, 0.395, 0.37, 0.385); head.add(sk3Mesh(sk3RB(0.4, 0.06, 0.3, 0.03), shirt, 0, 0.1, 0.4)); }
    add(head, G.ball, sk3Mat(0xf08a8a, { roughness: 0.9 }), -0.2, -0.09, 0.27, 0.06, 0.04, 0.03); add(head, G.ball, sk3Mat(0xf08a8a, { roughness: 0.9 }), 0.2, -0.09, 0.27, 0.06, 0.04, 0.03);
  } else if (T === 'fox' || T === 'cat') {
    for (const sd of [-1, 1]) { const e = add(head, G.cone, skin, sd * 0.2, 0.36, -0.02, 0.13, T === 'fox' ? 0.3 : 0.22, 0.09); e.rotation.z = -sd * 0.2; add(head, G.cone, er, sd * 0.2, 0.34, 0.02, 0.07, T === 'fox' ? 0.2 : 0.14, 0.05).rotation.z = -sd * 0.2; }
    add(head, G.ball, mz, 0, -0.1, 0.27, 0.17, 0.12, 0.13); add(head, G.ball, ink, 0, -0.06, 0.39, 0.045, 0.035, 0.03);
    const tail = new T3.Group(); tail.position.set(0, 0.5, -0.24); body.add(tail); add(tail, G.ball, skin, 0, 0.06, -0.2, T === 'fox' ? 0.14 : 0.07, T === 'fox' ? 0.14 : 0.07, 0.26); add(tail, G.ball, T === 'fox' ? mz : skin, 0, 0.12, -0.42, T === 'fox' ? 0.11 : 0.065, T === 'fox' ? 0.11 : 0.065, 0.1); limbs.tail = tail;
  } else if (T === 'bear') {
    for (const sd of [-1, 1]) { add(head, G.ball, er, sd * 0.26, 0.28, -0.02, 0.12, 0.12, 0.07); add(head, G.ball, er, sd * 0.13, 0.03, 0.27, 0.09, 0.11, 0.06); }
    add(head, G.ball, mz, 0, -0.1, 0.28, 0.13, 0.1, 0.1); add(head, G.ball, ink, 0, -0.07, 0.37, 0.045, 0.035, 0.03); eyeMat = white; ez = 0.325;
  } else if (T === 'rabbit') {
    for (const sd of [-1, 1]) { const e = add(head, G.ball, skin, sd * 0.13, 0.52, -0.03, 0.085, 0.27, 0.06); e.rotation.z = -sd * 0.12; add(head, G.ball, er, sd * 0.13, 0.52, 0.0, 0.045, 0.2, 0.04).rotation.z = -sd * 0.12; }
    add(head, G.ball, mz, 0, -0.1, 0.28, 0.13, 0.1, 0.1); add(head, G.ball, sk3Mat(0xf2a7b4), 0, -0.06, 0.37, 0.04, 0.03, 0.03); add(body, G.ball, mz, 0, 0.5, -0.27, 0.12);
  } else if (T === 'frog') {
    for (const sd of [-1, 1]) { add(head, G.ball, skin, sd * 0.17, 0.27, 0.08, 0.14); add(head, G.ball, white, sd * 0.17, 0.29, 0.14, 0.1); }
    add(head, G.ball, mz, 0, -0.14, 0.2, 0.26, 0.12, 0.16); ex = 0.17; ey = 0.3; ez = 0.225;
  } else if (T === 'robot') {
    add(head, G.cyl, sk3Mat(0x7d8798), 0, 0.33, 0, 0.025, 0.16, 0.025); add(head, G.ball, sk3Mat(C.ear, { emissive: C.ear, emissiveIntensity: 1.5 }), 0, 0.44, 0, 0.06);
    head.add(sk3Mesh(sk3RB(0.48, 0.28, 0.06, 0.03), mz, 0, 0, 0.26)); eyeMat = sk3Mat(C.ear, { emissive: C.ear, emissiveIntensity: 1.6 }); ez = 0.29; ex = 0.11;
  }
  const eyes = [];
  for (const sd of [-1, 1]) { const e = add(head, G.ball, eyeMat, sd * ex, ey, ez, 0.05, 0.066, 0.035); eyes.push(e); if (eyeMat === ink) add(head, G.ball, white, sd * ex + 0.015, ey + 0.022, ez + 0.03, 0.016); }
  const wings = new T3.Group(); wings.visible = false; body.add(wings);
  for (const sd of [-1, 1]) { const w = add(wings, G.ball, sk3Mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.4 }), sd * 0.34, 0.86, -0.24, 0.3, 0.13, 0.05); w.rotation.y = -sd * 0.5; w.userData.sd = sd; }
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  root.userData = { body, head, limbs, eyes, wings, run: 0, amp: 0, sq: 1, y: 0, vy: 0, key: C.id + ':' + colHex };
  return root;
}
function sk3Pose(f, a, dt, opt) {
  const u = f.userData, dr = a.run - u.run, moving = Math.abs(dr) > 0.0006 * Math.max(1, dt * 60) ? 1 : 0, vy = dt > 0 ? (a.y - u.y) / dt : 0, air = opt && opt.air !== undefined ? opt.air : Math.abs(vy) > 1.2;
  u.run = a.run; u.y = a.y;
  u.amp += (moving - u.amp) * Math.min(1, dt * 10);
  const ph = a.run * 2.3, sw = Math.sin(ph) * 0.95 * u.amp;
  f.position.set(a.x, a.y - OB_HH, a.z); f.rotation.y = a.yaw;
  // squash on landing, stretch while rising or falling
  const want = air ? 1 + Math.max(-0.1, Math.min(0.14, Math.abs(vy) * 0.012)) : 1; if (u.wasAir && !air) u.sq = 0.8; u.wasAir = air;
  u.sq += (want - u.sq) * Math.min(1, dt * 12);
  u.body.scale.set(1 / Math.sqrt(u.sq), u.sq, 1 / Math.sqrt(u.sq));
  u.body.position.y = Math.abs(Math.cos(ph)) * 0.05 * u.amp; u.body.rotation.x = 0.16 * u.amp + (air ? Math.max(-0.25, Math.min(0.25, -vy * 0.015)) : 0);
  for (const sd of [-1, 1]) { const L = u.limbs[sd]; L.hip.rotation.x = air ? (sd > 0 ? -0.6 : 0.35) : -sw * sd; L.sh.rotation.x = air ? -2.4 + Math.sin(ph * 0.5 + sd) * 0.2 : sw * sd * 0.9; L.sh.rotation.z = sd * (air ? 0.5 : 0.12); }
  if (u.limbs.tail) u.limbs.tail.rotation.y = Math.sin(ph * 0.5 + (opt ? opt.T : 0) * 3) * 0.35;
  u.head.rotation.x = -0.08 * u.amp; const bl = opt && (opt.T * 0.37 + a.x * 0.01) % 1 > 0.965; for (const e of u.eyes) e.scale.y = bl ? 0.012 : 0.066;
  u.wings.visible = !!(opt && opt.wing); if (u.wings.visible) for (const w of u.wings.children) w.rotation.z = w.userData.sd * (0.3 + 0.4 * Math.sin((opt.T || 0) * 22));
}

/* ---------- the world for one course: built once, then only the moving things are touched ---------- */
function sky3Build(C) {
  const S3 = SKY3, G = S3.geo, TH = SK_TH[C.theme || 0];
  if (S3.world) { S3.scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.userData.baked || o.userData.own) o.geometry.dispose(); if (o.isSprite || o.userData.ownMat) o.material.dispose(); }); }
  for (const k of Object.keys(S3.geo)) if (k.startsWith('rb')) { S3.geo[k].dispose(); delete S3.geo[k]; }
  for (const k of Object.keys(S3.mats)) { S3.mats[k].dispose(); delete S3.mats[k]; }
  const scene = S3.scene = new T3.Scene(), world = S3.world = new T3.Group(); scene.add(world);
  S3.C = C; S3.theme = C.theme || 0; S3.dyn = []; S3.figs = {}; S3.checks = []; S3.ghosts = []; S3.scenery = []; S3.items = []; S3.spins = []; S3.swings = []; S3.wheels = []; S3.pads = [];
  scene.fog = new T3.Fog(TH.fog, 46, 185); scene.background = new T3.Color(TH.fog);
  const hemi = new T3.HemisphereLight(TH.sky, TH.gnd, TH.hemi), sun = new T3.DirectionalLight(TH.sun, TH.sunI); scene.add(hemi, sun, sun.target);
  sun.castShadow = true; const sz = coarse() ? 1024 : 2048; sun.shadow.mapSize.set(sz, sz); const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 220; sc.updateProjectionMatrix(); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.07; sun.shadow.radius = 2.5;
  S3.sun = sun;
  // the sky: a soft dome, a sun or a moon, stars when it is dark
  const dome = new T3.Mesh(new T3.SphereGeometry(400, 24, 14), new T3.ShaderMaterial({ side: T3.BackSide, depthWrite: false, fog: false, uniforms: { top: { value: new T3.Color(TH.top) }, hor: { value: new T3.Color(TH.hor) }, low: { value: new T3.Color(TH.fog) } },
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top, hor, low; varying vec3 vP; void main() { float h = normalize(vP).y; vec3 c = h > 0.0 ? mix(hor, top, pow(h, 0.55)) : mix(hor, low, min(1.0, -h * 6.0)); gl_FragColor = vec4(c, 1.0); \n#include <colorspace_fragment>\n }' }));
  dome.renderOrder = -10; dome.frustumCulled = false; scene.add(dome); S3.dome = dome;
  const sunBall = new T3.Group(); sunBall.add(new T3.Mesh(G.ball, new T3.MeshBasicMaterial({ color: TH.star > 0.5 ? 0xf2f5ff : 0xfffbe8, fog: false })), sk3Glow(TH.sun, 5, TH.star > 0.5 ? 0.3 : 0.45)); sunBall.children[0].scale.setScalar(TH.star > 0.5 ? 0.85 : 1); sunBall.scale.setScalar(16); scene.add(sunBall); S3.sunBall = sunBall;
  if (TH.star > 0) { const n = 500, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = obH(i, 1) * 6.2832, e = Math.asin(0.08 + obH(i, 2) * 0.9); p[i * 3] = Math.cos(a) * Math.cos(e) * 380; p[i * 3 + 1] = Math.sin(e) * 380; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 380; }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(p, 3)); const st = new T3.Points(g, new T3.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: TH.star, fog: false, depthWrite: false })); st.frustumCulled = false; scene.add(st); S3.stars = st; } else S3.stars = null;
  // a sea of cloud far below, and cloud banks out to the sides: never over the route
  { const cl = new T3.MeshLambertMaterial({ color: TH.cloud, emissive: TH.cloud, emissiveIntensity: TH.star > 0.5 ? 0.25 : 0.42 }), puffs = [], m = new T3.Matrix4(), y0 = C.minY - 4;
    const puff = (x, y, z, w) => { puffs.push([x, y, z, w, w * 0.42, w * 0.7], [x + w * 0.72, y - w * 0.06, z + w * 0.2, w * 0.66, w * 0.3, w * 0.5], [x - w * 0.74, y - w * 0.08, z - w * 0.15, w * 0.6, w * 0.28, w * 0.46], [x + w * 0.1, y + w * 0.2, z, w * 0.5, w * 0.3, w * 0.42]); };
    for (let z = -60; z < C.zEnd + 200; z += 26) for (let x = -130; x <= 130; x += 52) puff(x + (obH(x, z) - 0.5) * 40, y0 - 6 - obH(z, x) * 16, z + (obH(x + 9, z) - 0.5) * 20, 9 + obH(x, z + 5) * 9);
    for (const k of C.clouds) { const sd = k.x < 0 ? -1 : 1; puff(sd * (48 + Math.abs(k.x) * 1.6), k.y + 4 + obH(k.z, 3) * 14, k.z, k.w * 0.9); }
    const pm = new T3.InstancedMesh(G.blob3, cl, puffs.length); puffs.forEach((q, i) => { m.makeScale(q[3], q[4], q[5]); m.setPosition(q[0], q[1], q[2]); pm.setMatrixAt(i, m); }); pm.frustumCulled = false; world.add(pm); }
  // ---- pieces ----
  const grp = (x, y, z) => { const g = new T3.Group(); g.position.set(x, y, z); world.add(g); return g; };
  const earth = sk3Mat(TH.earth), earth2 = sk3Mat(TH.earth2), grass = sk3Mat(TH.grass), panel = sk3Mat(0x474c6b, { roughness: 0.7 }), wood = sk3Mat(0xd9a066), wood2 = sk3Mat(0xc48a52), woodD = sk3Mat(0x9a6a3c), iron = sk3Mat(0x626a88, { roughness: 0.5, metalness: 0.2 }), stone = sk3Mat(TH.stone), stoneD = sk3Mat(sk3Shade(TH.stone, 0.72)),
    lava = sk3Mat(0xff5a3c, { emissive: 0xff3b12, emissiveIntensity: 1.1, roughness: 0.5 }), cyan = sk3Mat(0x7ff3ff, { emissive: 0x39d8ff, emissiveIntensity: 1.6 }), lampM = sk3Mat(0xffe2a0, { emissive: 0xffc050, emissiveIntensity: 1.2 + TH.glow });
  S3.lava = lava; S3.cyan = cyan;
  const tufts = [], stems = [], heads = [[], [], [], []], rocks = [];
  const island = (g, w, d, big, h) => {                                // a grassy top over rounded earth, tapering below
    h = h || 1; const t = h / 2;
    g.add(sk3Mesh(sk3RB(w, h, d, 0.32), earth, 0, -0.03, 0)); g.add(sk3Mesh(sk3RB(w + 0.2, 0.34, d + 0.2, 0.16), grass, 0, t - 0.17, 0));
    if (big) { g.add(sk3Mesh(sk3RB(w * 0.74, 0.9, d * 0.74, 0.34), earth2, 0, -t - 0.3, 0)); g.add(sk3Mesh(sk3RB(w * 0.44, 0.8, d * 0.44, 0.3), sk3Mat(sk3Shade(TH.earth2, 0.82)), 0, -t - 1, 0)); }
  };
  const deco = (b, top, seed) => {                                     // tufts, flowers and stones on a grassy top, kept small and off the middle
    const n = Math.min(8, Math.round(b.w * b.d * 0.4));
    for (let k = 0; k < n; k++) { const ox = (obH(seed, k) - 0.5) * (b.w - 0.7), oz = (obH(seed + 31, k) - 0.5) * (b.d - 0.7), x = b.x + ox, z = b.z + oz, kind = obH(seed + 7, k);
      if (Math.hypot(ox, oz) < 0.6) continue;
      if (kind < 0.55) for (let j = 0; j < 3; j++) tufts.push([x + (j - 1) * 0.1, top + 0.13, z + (j % 2) * 0.09, 0.2, 0.26 + j * 0.05, (j - 1) * 0.25]);
      else if (kind < 0.85) { stems.push([x, top + 0.13, z]); heads[k % 4].push([x, top + 0.3, z]); }
      else rocks.push([x, top + 0.05, z, 0.18 + obH(seed, k + 9) * 0.16]); }
  };
  const tree = (g, x, y, z, k, n) => { g.add(sk3Mesh(G.cyl, woodD, x, y + 0.55 * k, z, 0.13 * k, 1.1 * k, 0.13 * k)); const L = TH.leaf; g.add(sk3Mesh(G.blob, sk3Mat(L[0]), x, y + 1.55 * k, z, 0.85 * k, 0.8 * k, 0.85 * k)); g.add(sk3Mesh(G.blob, sk3Mat(L[1]), x + 0.42 * k * Math.cos(n), y + 2.05 * k, z + 0.42 * k * Math.sin(n), 0.58 * k)); g.add(sk3Mesh(G.blob, sk3Mat(L[2]), x - 0.48 * k * Math.cos(n), y + 1.3 * k, z - 0.4 * k * Math.sin(n), 0.55 * k)); };
  const lamp = (g, x, y, z) => { g.add(sk3Mesh(G.cyl, iron, x, y + 0.7, z, 0.05, 1.4, 0.05)); g.add(sk3Mesh(G.ball, lampM, x, y + 1.52, z, 0.17, 0.2, 0.17, false)); if (TH.glow > 0) { const s = sk3Glow(0xffc060, 2.6, 0.45 * TH.glow); s.position.set(x, y + 1.52, z); g.add(s); } };
  for (const b of C.boxes) {
    const g = grp(b.x, b.y, b.z), top = b.h / 2, big = b.w > 2 && b.d > 2, rec = { b, g };
    if (b.mv || b.type === 'vanish' || b.type === 'ghost') { S3.dyn.push(rec); g.userData.dyn = 1; }
    if (b.type === 'lava') { g.add(sk3Mesh(sk3RB(b.w, b.h, b.d, 0.14), lava, 0, 0, 0, undefined, undefined, undefined, false)); continue; }
    if (b.type === 'ghost') { rec.mat = new T3.MeshStandardMaterial({ color: 0xc9b3ff, emissive: 0x7b55e6, emissiveIntensity: 0.5, transparent: true, opacity: 0.15, roughness: 0.3 }); const m = new T3.Mesh(sk3RB(b.w, b.h, b.d, 0.16), rec.mat); g.add(m); continue; }
    if (b.type === 'vanish') { g.add(sk3Mesh(sk3RB(b.w, 0.3, b.d, 0.13), sk3Mat(0xffd76a, { roughness: 0.6 }), 0, 0.1, 0)); g.add(sk3Mesh(sk3RB(b.w - 0.5, 0.06, b.d - 0.5, 0.03), sk3Mat(0xfff0b8), 0, 0.235, 0)); continue; }
    if (b.type === 'bounce') {                                         // a toadstool
      const r = b.w * 0.56, cap = new T3.Group(); cap.userData.dyn = 1; cap.position.y = top - r * 0.6; g.add(sk3Mesh(G.cyl, sk3Mat(0xfff1dc), 0, -0.25, 0, b.w * 0.2, 1.1, b.w * 0.2)); g.add(cap);
      cap.add(sk3Mesh(G.cap, sk3Mat(0xf2545b, { roughness: 0.55 }), 0, 0, 0, r, r * 0.6, r)); const under = sk3Mesh(G.disc, sk3Mat(0xffe9cf), 0, 0, 0, r * 0.97); under.rotation.x = 1.5708; cap.add(under);
      for (let k = 0; k < 6; k++) { const a = k * 1.047 + 0.4, e = k % 2 ? 0.55 : 0.95, d = sk3Mesh(G.ball, sk3Mat(0xffffff), Math.cos(a) * Math.sin(e) * r * 0.97, Math.cos(e) * r * 0.6 * 0.97, Math.sin(a) * Math.sin(e) * r * 0.97, 0.19, 0.1, 0.19, false); cap.add(d); }
      rec.cap = cap; S3.pads.push(rec); continue;
    }
    if (b.type === 'boost') {                                          // a launch pad: a lit plate and arrows that run forwards
      g.add(sk3Mesh(sk3RB(b.w, b.h, b.d, 0.3), sk3Mat(SK_RIM.rings), 0, 0, 0)); g.add(sk3Mesh(sk3RB(b.w - 0.5, 0.12, b.d - 0.5, 0.05), panel, 0, top - 0.04, 0)); g.add(sk3Mesh(sk3RB(b.w * 0.7, 0.7, b.d * 0.7, 0.3), sk3Mat(sk3Shade(SK_RIM.rings, 0.7)), 0, -top - 0.3, 0));
      rec.bars = []; for (let k = 0; k < 3; k++) { const m = new T3.MeshStandardMaterial({ color: 0x9ff6ff, emissive: 0x39d8ff, emissiveIntensity: 1 }), q = new T3.Group(); q.position.set(0, top + 0.035, -0.75 + k * 0.75); for (const sd of [-1, 1]) { const bar = new T3.Mesh(sk3RB(0.95, 0.06, 0.2, 0.03), m); bar.position.x = sd * 0.36; bar.rotation.y = sd * 0.6; q.add(bar); } g.add(q); rec.bars.push(m); }
      rec.arrows = []; for (let k = 0; k < 3; k++) { const a = sk3Mesh(G.cone, cyan, 0, 0, 0, 0.3, 0.55, 0.3, false); a.rotation.x = 0.95; a.userData.dyn = 1; g.add(a); rec.arrows.push(a); }
      S3.pads.push(rec); continue;
    }
    if (b.type === 'check' || b.type === 'finish') {
      const fin = b.type === 'finish', base = fin ? sk3Mat(0xffcf4a, { roughness: 0.5, metalness: 0.2 }) : stone;
      g.add(sk3Mesh(sk3RB(b.w, b.h, b.d, 0.34), base, 0, 0, 0)); g.add(sk3Mesh(sk3RB(b.w * 0.74, 0.9, b.d * 0.74, 0.34), fin ? sk3Mat(0xd9a43a) : stoneD, 0, -top - 0.4, 0)); g.add(sk3Mesh(sk3RB(b.w * 0.44, 0.8, b.d * 0.44, 0.3), fin ? sk3Mat(0xb8862e) : sk3Mat(sk3Shade(TH.stone, 0.56)), 0, -top - 1.1, 0));
      rec.ring = new T3.MeshStandardMaterial({ color: 0xb9c3dd, roughness: 0.6 }); g.add(sk3Mesh(G.cyl, rec.ring, 0, top + 0.03, 0, 1.3, 0.06, 1.3)); g.add(sk3Mesh(G.cyl, base, 0, top + 0.04, 0, 0.95, 0.07, 0.95));
      g.add(sk3Mesh(G.cyl, iron, -b.w / 2 + 0.45, top + 1.5, 0, 0.055, 3, 0.055)); g.add(sk3Mesh(G.ball, sk3Mat(0xffd24a, { metalness: 0.4, roughness: 0.4 }), -b.w / 2 + 0.45, top + 3.05, 0, 0.11));
      rec.flagM = new T3.MeshStandardMaterial({ color: 0xf25c5c, roughness: 0.7, side: T3.DoubleSide }); const fl = new T3.Group(); fl.userData.dyn = 1; fl.position.set(-b.w / 2 + 0.5, top + 2.6, 0); const cloth = new T3.Mesh(sk3RB(1.05, 0.66, 0.05, 0.02), rec.flagM); cloth.position.x = 0.55; cloth.castShadow = true; fl.add(cloth); g.add(fl); rec.flag = fl;
      lamp(g, b.w / 2 - 0.4, top, b.d / 2 - 0.4); lamp(g, b.w / 2 - 0.4, top, -b.d / 2 + 0.4);
      if (fin) { const gold = sk3Mat(0xffd65a, { metalness: 0.5, roughness: 0.35 }); for (const sd of [-1, 1]) { g.add(sk3Mesh(G.cyl, gold, sd * (b.w / 2 - 0.5), top + 2, 0, 0.22, 4, 0.22)); g.add(sk3Mesh(G.ball, gold, sd * (b.w / 2 - 0.5), top + 4.15, 0, 0.36)); } g.add(sk3Mesh(sk3RB(b.w - 0.6, 0.4, 0.4, 0.18), gold, 0, top + 3.75, 0));
        rec.star = sk3Mesh(G.gem, sk3Mat(0xffe680, { emissive: 0xffc23a, emissiveIntensity: 1.2, metalness: 0.3, roughness: 0.3 }), 0, top + 4.9, 0, 0.5, 0.75, 0.5, false); rec.star.userData.dyn = 1; g.add(rec.star); const s = sk3Glow(0xffd060, 6, 0.5); s.position.set(0, top + 4.9, 0); g.add(s); }
      rec.k = C.checks.indexOf(b.i); S3.checks.push(rec); continue;
    }
    const kind = b.kind || '';
    if (kind === 'hops' || kind === 'climb' || kind === 'secret' || kind === 'shrooms') { island(g, b.w, b.d, big && !b.mv, b.h); deco(b, b.y + top, b.i); if (kind === 'secret') tree(g, -1.6, top - 0.05, -1.5, 0.95, b.z); }
    else if (kind === 'beams' || kind === 'pendulum') {                 // a boardwalk
      const n = Math.max(2, Math.round(b.d / 0.85)), pd = b.d / n;
      for (let k = 0; k < n; k++) g.add(sk3Mesh(sk3RB(b.w, 0.26, pd - 0.07, 0.07), k % 2 ? wood : wood2, 0, top - 0.13, -b.d / 2 + pd * (k + 0.5)));
      for (const sd of [-1, 1]) { g.add(sk3Mesh(sk3RB(0.22, 0.3, b.d, 0.09), woodD, sd * (b.w / 2 - 0.24), top - 0.4, 0)); for (const e of [-1, 1]) g.add(sk3Mesh(G.cyl, woodD, sd * (b.w / 2 - 0.1), top - 0.35, e * (b.d / 2 - 0.3), 0.1, 1.3, 0.1)); }
    } else {                                                             // a rimmed slab with a dark inset top
      const rim = sk3Mat(SK_RIM[kind] || SK_RIM['']);
      g.add(sk3Mesh(sk3RB(b.w, b.h, b.d, 0.26), rim, 0, 0, 0)); if (b.w > 1.3 && b.d > 1.3) g.add(sk3Mesh(sk3RB(b.w - 0.5, 0.12, b.d - 0.5, 0.05), panel, 0, top - 0.045, 0));
      if (b.mv) { g.add(sk3Mesh(G.cyl, cyan, 0, -top - 0.06, 0, Math.min(b.w, b.d) * 0.3, 0.08, Math.min(b.w, b.d) * 0.3, false)); const s = sk3Glow(0x50e0ff, Math.min(b.w, b.d) * 1.5, 0.4); s.position.y = -top - 0.5; g.add(s); }
      else if (big) g.add(sk3Mesh(sk3RB(b.w * 0.7, 0.7, b.d * 0.7, 0.3), sk3Mat(sk3Shade(SK_RIM[kind] || SK_RIM[''], 0.68)), 0, -top - 0.3, 0));
    }
  }
  for (const s of C.spins) { const g = grp(s.x, s.y, s.z); g.add(sk3Mesh(G.cyl, iron, 0, 0, 0, 0.42, 0.95, 0.42)); g.add(sk3Mesh(G.ball, sk3Mat(0xffb04a, { emissive: 0xff7a2a, emissiveIntensity: 1 }), 0, 0.6, 0, 0.2, 0.2, 0.2, false)); const arm = new T3.Group(); arm.userData.dyn = 1; g.add(arm);
    for (let k = 0; k < (s.two ? 2 : 1); k++) { const bar = sk3Mesh(sk3RB(s.len, 0.42, 0.42, 0.2), lava, 0, 0, 0); bar.rotation.y = -k * 1.5708; arm.add(bar); } S3.spins.push({ s, arm }); }
  for (const s of C.swings) { const g = grp(s.x, s.y, s.z); g.add(sk3Mesh(sk3RB(3.4, 0.5, 0.7, 0.2), iron, 0, 0.2, 0)); g.add(sk3Mesh(G.cyl, cyan, 0, -0.1, 0, 0.25, 0.1, 0.25, false)); const sg = sk3Glow(0x50e0ff, 3, 0.4); sg.position.y = 0.9; g.add(sg);
    const arm = new T3.Group(); arm.userData.dyn = 1; g.add(arm); arm.add(sk3Mesh(G.cyl, iron, 0, -(s.len - 0.6) / 2, 0, 0.06, s.len - 0.6, 0.06)); arm.add(sk3Mesh(G.ball, sk3Mat(0x5a6282, { roughness: 0.4, metalness: 0.2 }), 0, -s.len, 0, 0.75)); const band = sk3Mesh(G.cyl, lava, 0, -s.len, 0, 0.77, 0.3, 0.77, false); band.rotation.x = 1.5708; arm.add(band);
    for (let k = 0; k < 6; k++) { const a = k * 1.047, sp = sk3Mesh(G.cone, sk3Mat(0xcfd4e6, { metalness: 0.5, roughness: 0.3 }), Math.cos(a) * 0.9, -s.len + Math.sin(a) * 0.9, 0, 0.16, 0.4, 0.16); sp.rotation.z = a - 1.5708; arm.add(sp); } S3.swings.push({ s, arm }); }
  for (const w of C.wheels) { const g = grp(w.x, w.y, w.z); g.add(sk3Mesh(G.cyl, iron, 0, -1.6, 0, 0.5, 2.2, 0.5)); g.add(sk3Mesh(sk3RB(1.6, 0.9, 1.6, 0.4), sk3Mat(0x3d4258), 0, -3, 0)); const arm = new T3.Group(); arm.userData.dyn = 1; arm.position.y = -0.7; g.add(arm); for (let k = 0; k < 2; k++) { const sp = sk3Mesh(sk3RB(w.r * 2, 0.2, 0.36, 0.09), woodD, 0, 0, 0); sp.rotation.y = -k * 1.5708; arm.add(sp); } S3.wheels.push({ w, arm }); }
  for (const it of C.items) { const g = grp(it.x, it.y, it.z), rec = { it, g }; g.userData.dyn = 1;
    if (it.type === 'gem') { g.add(sk3Mesh(G.gem, sk3Mat(0x5fe6ff, { emissive: 0x1fb8ff, emissiveIntensity: 0.7, roughness: 0.2, metalness: 0.2 }), 0, 0, 0, 0.26, 0.4, 0.26, false)); const s = sk3Glow(0x60e8ff, 1.5, 0.35); g.add(s); }
    else if (it.type === 'feather') { const f = sk3Mesh(G.ball, sk3Mat(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.8 }), 0, 0, 0, 0.12, 0.42, 0.04, false); f.rotation.z = 0.5; g.add(f); g.add(sk3Glow(0xffffd0, 2, 0.5)); }
    else if (it.type === 'portal') { const ring = sk3Mesh(G.torus, sk3Mat(0xb08cff, { emissive: 0x8a5cff, emissiveIntensity: 1.4 }), 0, 0, 0, 1.15, 1.3, 1.15, false); ring.rotation.y = 1.5708; g.add(ring); const inner = new T3.Mesh(G.disc, new T3.MeshBasicMaterial({ color: 0xcdb6ff, transparent: true, opacity: 0.5, side: T3.DoubleSide, depthWrite: false })); inner.rotation.y = 1.5708; inner.scale.set(1.08, 1.22, 1); g.add(inner); rec.inner = inner; g.add(sk3Glow(0x9a6cff, 4.5, 0.5)); }
    S3.items.push(rec); }
  // ---- scenery, all of it well off the route ----
  for (const s of C.isles) { const sd = s.x < 0 ? -1 : 1, x = sd * (Math.max(20, Math.abs(s.x) + 5) + s.w / 2), g = grp(x, s.y, s.z); island(g, s.w, s.d, true); g.add(sk3Mesh(G.rock, sk3Mat(0xb9bccb), s.w * 0.28, 0.6, -s.d * 0.26, 0.4, 0.28, 0.36)); s.trees.forEach(([tx, tz, k], n) => tree(g, tx, 0.45, tz, k * 1.2, n * 2.1 + s.z)); }
  for (const s of C.far) { const g = grp(s.x * 1.25, s.y, s.z), w = s.w; g.add(sk3Mesh(sk3RB(w, 3, w * 0.8, 1.3), grass, 0, 0, 0, undefined, undefined, undefined, false)); g.add(sk3Mesh(sk3RB(w * 0.92, 5, w * 0.72, 2), earth, 0, -2.6, 0, undefined, undefined, undefined, false)); g.add(sk3Mesh(sk3RB(w * 0.6, 6, w * 0.46, 2), earth2, 0, -6.5, 0, undefined, undefined, undefined, false));
    const rockM = new T3.MeshStandardMaterial({ color: TH.star > 0.5 ? 0x6a7098 : 0x9aa0b8, flatShading: true, roughness: 0.95 }), snow = new T3.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.8 });
    for (const [px, pz, k] of s.peaks) { const h = w * 0.62 * k, r = w * 0.2 * k; g.add(sk3Mesh(G.peak, rockM, px * w, 1.4 + h / 2, pz * w, r, h, r, false)); g.add(sk3Mesh(G.peak, snow, px * w, 1.4 + h * 0.86, pz * w, r * 0.3, h * 0.3, r * 0.3, false)); }
    for (const [tx, tz, k] of s.trees) { g.add(sk3Mesh(G.blob, sk3Mat(TH.leaf[0]), tx * w, 1.5 + 1.6 * k, tz * w, 1.1 * k, 1.5 * k, 1.1 * k, false)); } }
  for (const q of C.balloons) { const sd = q.x < 0 ? -1 : 1, g = grp(sd * (Math.abs(q.x) + 16), q.y + 4, q.z), BC = [0xf2545b, 0xffbf3a, 0x4a9df2, 0x9a6cf2, 0x3fc48e][q.c];
    g.add(sk3Mesh(G.ball, sk3Mat(BC, { roughness: 0.5 }), 0, 0, 0, 1.7, 1.95, 1.7, false)); g.add(sk3Mesh(G.ball, sk3Mat(0xfff6e6, { roughness: 0.5 }), 0, 0.02, 0, 1.73, 0.55, 1.73, false)); const sk = sk3Mesh(G.cone, sk3Mat(sk3Shade(BC, 0.8)), 0, -2.1, 0, 1.15, 1.7, 1.15, false); sk.rotation.x = Math.PI; g.add(sk); g.add(sk3Mesh(sk3RB(0.7, 0.55, 0.7, 0.15), wood, 0, -3.4, 0, undefined, undefined, undefined, false)); g.userData.dyn = 1; S3.scenery.push({ g, x: g.position.x, z: q.z, r: 4, bob: q.y + 4 }); }
  // ---- everything small that repeats is drawn in one go ----
  const inst = (geo, mat, list, f) => { if (!list.length) return; const im = new T3.InstancedMesh(geo, mat, list.length), m = new T3.Matrix4(), e = new T3.Euler(), qn = new T3.Quaternion(), p = new T3.Vector3(), s = new T3.Vector3(); list.forEach((q, i) => { f(q, p, s, e); qn.setFromEuler(e); m.compose(p, qn, s); im.setMatrixAt(i, m); }); im.receiveShadow = true; world.add(im); };
  inst(G.tuft, sk3Mat(TH.grass2), tufts, (q, p, s, e) => { p.set(q[0], q[1], q[2]); s.set(q[3], q[4], q[3]); e.set(0, 0, q[5]); });
  inst(G.cyl, sk3Mat(TH.grass2), stems, (q, p, s, e) => { p.set(q[0], q[1], q[2]); s.set(0.02, 0.28, 0.02); e.set(0, 0, 0); });
  [0xff6f91, 0xffd24a, 0xffffff, 0xb48cf2].forEach((c, i) => inst(G.ballLo, sk3Mat(c, { roughness: 0.6 }), heads[i], (q, p, s, e) => { p.set(q[0], q[1], q[2]); s.set(0.11, 0.07, 0.11); e.set(0, 0, 0); }));
  inst(G.rock, sk3Mat(0xb9bccb), rocks, (q, p, s, e) => { p.set(q[0], q[1], q[2]); s.set(q[3] * 1.3, q[3], q[3] * 1.1); e.set(0, q[3] * 20, 0); });
  { world.updateMatrixWorld(true); const cached = new Set(Object.values(S3.mats)), bins = new Map(), gone = [];
    world.traverse(o => { if (!o.isMesh || o.isInstancedMesh || !cached.has(o.material)) return; for (let q = o; q && q !== world; q = q.parent) if (q.userData.dyn) return;
      const key = o.material.uuid + (o.castShadow ? 's' : 'n') + Math.floor(o.getWorldPosition(new T3.Vector3()).z / 36), g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()); g.applyMatrix4(o.matrixWorld); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      if (!bins.has(key)) bins.set(key, { mat: o.material, sh: o.castShadow, list: [] }); bins.get(key).list.push(g); gone.push(o); });
    for (const o of gone) o.parent.remove(o);
    for (const q of bins.values()) { const m = new T3.Mesh(T3.mergeGeometries(q.list), q.mat); m.castShadow = q.sh; m.receiveShadow = q.sh; m.userData.baked = 1; world.add(m); for (const g of q.list) g.dispose(); } }
  // ---- the helpers that follow the runners ----
  S3.blobs = []; for (let k = 0; k < 4; k++) { const m = new T3.Mesh(G.disc, new T3.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.rotation.x = -1.5708; m.visible = false; scene.add(m); S3.blobs.push(m); }
  S3.fxMesh = new T3.InstancedMesh(G.ballLo, new T3.MeshBasicMaterial({ color: 0xffffff, fog: false }), 240); S3.fxMesh.count = 0; S3.fxMesh.frustumCulled = false; S3.fxMesh.instanceMatrix.setUsage(T3.DynamicDrawUsage); scene.add(S3.fxMesh);
  { const n = 36, g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(new Float32Array(n * 3), 3)); S3.motes = new T3.Points(g, new T3.PointsMaterial({ color: TH.star > 0.5 ? 0xe6ff8a : 0xffffff, size: TH.star > 0.5 ? 0.16 : 0.09, transparent: true, opacity: TH.star > 0.5 ? 0.95 : 0.55, depthWrite: false, map: SKY3.glowTex, blending: T3.AdditiveBlending })); S3.motes.frustumCulled = false; scene.add(S3.motes); }
  S3.ema = 16; S3.warm = 0;
}

/* ---------- one frame ---------- */
function sky3Frame(o) {
  const st = sky3Load(); if (st !== 2) return st < 0 ? 'off' : 'loading';
  const S3 = SKY3; if (!S3.R) { try { sky3Init(); } catch (e) { console.error(e); S3.state = -1; return 'off'; } }
  const { c, C, r, now, W, H, eye, at, ghosts, t } = o, T = now / 1000, TH = SK_TH[C.theme || 0];
  if (S3.C !== C || S3.theme !== (C.theme || 0)) sky3Build(C);
  const dt = Math.min(0.05, Math.max(0, (now - (S3.last || now)) / 1000)); S3.last = now;
  // a phone that cannot keep up gives up shadows first, then a little sharpness; a computer always draws at full sharpness
  if (dt > 0) { if (S3.warm < 150) S3.warm++; else { S3.ema += (dt * 1000 - S3.ema) * 0.06; if (S3.ema > 26 && coarse()) { if (S3.shadows) { S3.shadows = false; } else if (S3.slow < 1) S3.slow++; S3.ema = 17; S3.warm = 60; } } }
  const pr = LV.dpr * (S3.slow ? 0.75 : 1); if (S3.pr !== pr) { S3.R.setPixelRatio(pr); S3.pr = pr; S3.w = 0; }
  if (S3.w !== W || S3.h !== H) { S3.R.setSize(W, H, false); S3.w = W; S3.h = H; S3.cam.aspect = W / H; S3.cam.updateProjectionMatrix(); }
  if (S3.sun.castShadow !== S3.shadows) { S3.sun.castShadow = S3.shadows; }
  const cam = S3.cam, fov = 59.6 + (c.p && c.p.dead <= 0 && ((c.p.dsh || 0) > 0 || (c.p.fling || 0) > 0) ? 9 : 0); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 9); cam.updateProjectionMatrix(); }
  cam.position.set(eye[0], eye[1], eye[2]); cam.lookAt(at[0], at[1], at[2]);
  S3.dome.position.copy(cam.position); if (S3.stars) S3.stars.position.copy(cam.position);
  S3.sunBall.position.set(eye[0] + TH.dir[0] * 330, eye[1] + TH.dir[1] * 330, eye[2] + TH.dir[2] * 330);
  { const fx = at[0] - eye[0], fz = at[2] - eye[2], fl = Math.hypot(fx, fz) || 1, tx = at[0] + fx / fl * 14, tz = at[2] + fz / fl * 14, q = 60 / S3.sun.shadow.mapSize.x * 4, sx = Math.round(tx / q) * q, sy = Math.round(at[1] / q) * q, sz2 = Math.round(tz / q) * q;
    S3.sun.target.position.set(sx, sy, sz2); S3.sun.position.set(sx + TH.dir[0] * 90, sy + TH.dir[1] * 90, sz2 + TH.dir[2] * 90); }
  S3.lava.emissiveIntensity = 0.9 + 0.35 * Math.sin(T * 4);
  for (const d of S3.dyn) { const b = d.b; d.g.position.set(b.x, b.y, b.z);
    if (b.type === 'vanish') { const k = b.gone < 0 ? 1 : t < b.gone + 0.45 ? 1 - (t - b.gone) / 0.45 : t > b.gone + 2.8 ? Math.min(1, (t - b.gone - 2.8) / 0.4) : 0; d.g.visible = k > 0.01; d.g.scale.setScalar(Math.max(0.01, k)); if (b.gone >= 0 && t < b.gone + 0.45) d.g.position.y = b.y - (1 - k) * 0.4; }
    else if (b.type === 'ghost') { const me3 = c.p || c.cam, dist = Math.hypot(b.x - me3.x, b.z - me3.z), a = Math.max(0, Math.min(1, 1 - (dist - 4.5) / 4)); d.mat.opacity = 0.1 + 0.08 * Math.sin(T * 3 + b.x) + 0.72 * a; } }
  for (const d of S3.checks) { const got = c.p && d.k <= c.p.cp, fin = d.b.type === 'finish'; d.ring.color.setHex(fin ? 0xffe08a : got ? 0x55d98a : 0xb9c3dd); d.flagM.color.setHex(fin ? 0x2a2d45 : got ? 0x45c97a : 0xf25c5c); d.flag.rotation.y = Math.sin(T * 3.2 + d.b.z) * 0.28 - 0.1; if (d.star) { d.star.rotation.y = T * 1.6; d.star.position.y = d.b.h / 2 + 4.9 + Math.sin(T * 2) * 0.15; } }
  for (const d of S3.pads) { if (d.bars) { d.bars.forEach((m, k) => { m.emissiveIntensity = 0.5 + 1.6 * Math.max(0, Math.sin(T * 7 - k * 1.2)); }); d.arrows.forEach((a, k) => { const f = (T * 1.3 + k / 3) % 1; a.position.set(0, d.b.h / 2 + 0.6 + f * 2.2, 0.6 + f * 3.4); a.scale.setScalar(0.3 * (1 - f * 0.6)); a.scale.y = 0.55 * (1 - f * 0.6); }); }
    if (d.cap) { const near = c.p && Math.hypot(c.p.x - d.b.x, c.p.z - d.b.z) < 1.9 && c.p.vy > 12; d.sq = near ? 0.6 : (d.sq || 1) + (1 - (d.sq || 1)) * Math.min(1, dt * 9); d.cap.scale.set(1 + (1 - d.sq) * 0.5, d.sq, 1 + (1 - d.sq) * 0.5); } }
  for (const d of S3.spins) d.arm.rotation.y = -(t * 6.2832 / d.s.per + d.s.ph);
  for (const d of S3.swings) d.arm.rotation.z = d.s.amp * Math.sin(t * 6.2832 / d.s.per + d.s.ph);
  for (const d of S3.wheels) d.arm.rotation.y = -(t * 6.2832 / d.w.per + d.w.ph);
  for (const d of S3.items) { const it = d.it; d.g.visible = !(it.got && it.type !== 'portal'); if (!d.g.visible) continue; d.g.position.y = it.y + Math.sin(T * 2.2 + it.x + it.z) * 0.14; if (it.type === 'portal') { d.inner.material.opacity = 0.4 + 0.15 * Math.sin(T * 3); d.inner.rotation.x = T * 0.8; } else d.g.rotation.y = T * 2 + it.z; }
  // scenery never stands between the camera and the runner
  for (const d of S3.scenery) { d.g.visible = Math.hypot(d.x - eye[0], d.z - eye[2]) > d.r + 6; if (d.bob !== undefined) d.g.position.y = d.bob + Math.sin(T * 0.5 + d.z) * 0.7; }
  // the runners
  const seen = {}, show = (pi, a, opt) => { const ch = charBy((seatOf(S.r.players[pi]) || {}).ch), col = pcol(pi), key = ch.id + ':' + col; let f = S3.figs[pi]; if (!f || f.userData.key !== key) { if (f) S3.scene.remove(f); f = S3.figs[pi] = sk3Figure(ch, col); S3.scene.add(f); } f.visible = true; seen[pi] = 1; sk3Pose(f, a, dt, opt); };
  for (const g of ghosts) show(g.pi, g.at, { T });
  if (c.p && c.p.dead <= 0) show(c.me, c.p, { T, air: c.p.ground < 0, wing: (c.p.wing || 0) > t });
  for (const k of Object.keys(S3.figs)) if (!seen[k]) S3.figs[k].visible = false;
  let bi = 0;
  for (const a of [c.p && c.p.dead <= 0 ? c.p : null, ...ghosts.map(g => g.at)]) {       // a round shadow straight below: the way to judge a landing
    if (!a || bi >= S3.blobs.length) continue; let top = -1e9;
    for (const b of C.boxes) if (obSolid(b, t) && Math.abs(a.x - b.x) < b.w / 2 + 0.2 && Math.abs(a.z - b.z) < b.d / 2 + 0.2 && b.y + b.h / 2 <= a.y - OB_HH + 0.3) top = Math.max(top, b.y + b.h / 2);
    const m = S3.blobs[bi++]; m.visible = top > -1e8; if (m.visible) { const k = Math.max(0.35, 1 - (a.y - OB_HH - top) / 9); m.position.set(a.x, top + 0.04, a.z); m.scale.setScalar(0.42 * k); m.material.opacity = 0.14 + 0.16 * k; }
  }
  for (; bi < S3.blobs.length; bi++) S3.blobs[bi].visible = false;
  // sparks and dust
  { const F = c.fx || (c.fx = []), im = S3.fxMesh, m = new T3.Matrix4(), col = new T3.Color(); let n = 0;
    if (c.done && Math.random() < 0.14) { const b = C.boxes[C.checks[C.checks.length - 1]]; obFx(b.x + (Math.random() - 0.5) * 8, b.y + 5 + Math.random() * 4, b.z + (Math.random() - 0.5) * 4, 16, [[1, 0.45, 0.5], [1, 0.85, 0.3], [0.4, 0.85, 1], [0.75, 0.55, 1]][Math.floor(Math.random() * 4)], 5, 3, 1.1, 0.22); }
    for (let k = F.length - 1; k >= 0; k--) { const e = F[k]; e.t += dt; if (e.t >= e.life) { F.splice(k, 1); continue; } e.vy -= 9 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; if (n >= 240) continue; const q = e.size * 0.5 * (1 - e.t / e.life); m.makeScale(q, q, q); m.setPosition(e.x, e.y, e.z); im.setMatrixAt(n, m); col.setRGB(e.col[0], e.col[1], e.col[2]); im.setColorAt(n, col); n++; }
    im.count = n; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  { const p = S3.motes.geometry.attributes.position, wrap = (v, m) => v - Math.floor(v / m) * m; for (let k = 0; k < p.count; k++) p.setXYZ(k, at[0] + wrap(obH(k, 1) * 44 - at[0], 44) - 22 + Math.sin(T * 0.4 + k) * 0.8, at[1] + obH(k, 2) * 9 - 2 + Math.sin(T * 0.6 + k) * 0.8, at[2] + wrap(obH(k, 3) * 56 - at[2], 56) - 16); p.needsUpdate = true; }
  S3.R.render(S3.scene, cam);
  return 'ok';
}
