'use strict';
/* A second road for the game's messages. Normally two browsers talk directly; some pairs of networks (mobile data, strict
   routers) never allow that. Then the messages go through a public message relay instead: slower, but it works from
   anywhere a web page loads. Everything sent this way is encrypted with a key made from the room code, and the relay
   only ever sees a scrambled room name. The host listens on every relay; a guest uses the first one that answers. */

const RELAYS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const RELAY_ON = !!(window.WebSocket && window.crypto && crypto.subtle);
const rEnc = new TextEncoder(), rDec = new TextDecoder();
let relayHosting = null;     // host: { code, socks, guests } while a room is open

/* ---------- the wire: just enough MQTT to subscribe and publish ---------- */
function mqttOpen(url, topics, onMsg, onUp, onDown) {
  const str = s => { const b = rEnc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
  const pkt = (head, body) => { const l = []; let n = body.length; do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; l.push(d); } while (n); const o = new Uint8Array(1 + l.length + body.length); o[0] = head; o.set(l, 1); o.set(body, 1 + l.length); return o; };
  const sock = { up: false, dead: false };
  let ws, buf = new Uint8Array(0), ping = 0;
  const down = () => { if (sock.dead) return; sock.dead = true; sock.up = false; clearInterval(ping); try { ws.close(); } catch (e) {} onDown(); };
  try { ws = new WebSocket(url, 'mqtt'); } catch (e) { setTimeout(down, 0); return sock; }
  ws.binaryType = 'arraybuffer';
  const slow = setTimeout(() => { if (!sock.up) down(); }, 7000);
  ws.onopen = () => ws.send(pkt(0x10, new Uint8Array([...str('MQTT'), 4, 2, 0, 40, ...str('nm' + Math.random().toString(36).slice(2, 12))])));
  ws.onerror = down; ws.onclose = down;
  ws.onmessage = e => {
    const add = new Uint8Array(e.data), all = new Uint8Array(buf.length + add.length);
    all.set(buf); all.set(add, buf.length); buf = all;
    for (;;) {                                   // a packet can arrive in pieces, or several at once
      if (buf.length < 2) return;
      let len = 0, mul = 1, i = 1, more = true;
      while (more) { if (i >= buf.length) return; if (i > 4) return down(); len += (buf[i] & 127) * mul; mul *= 128; more = (buf[i++] & 128) !== 0; }
      if (buf.length < i + len) return;
      const type = buf[0] >> 4, body = buf.subarray(i, i + len);
      buf = buf.slice(i + len);
      if (type === 2) {                          // connected: ask for our topics
        if (body[1] !== 0) return down();
        const subs = []; for (const t of topics) subs.push(...str(t), 0);
        ws.send(pkt(0x82, new Uint8Array([0, 1, ...subs])));
      } else if (type === 9) {                   // subscribed: ready
        clearTimeout(slow); sock.up = true;
        ping = setInterval(() => { try { ws.send(new Uint8Array([0xC0, 0])); } catch (e) {} }, 20000);
        onUp();
      } else if (type === 3) {
        const tl = (body[0] << 8) | body[1];
        onMsg(rDec.decode(body.subarray(2, 2 + tl)), body.slice(2 + tl));
      }
    }
  };
  sock.pub = (topic, bytes) => { if (!sock.up) return; const t = str(topic), b = new Uint8Array(t.length + bytes.length); b.set(t); b.set(bytes, t.length); try { ws.send(pkt(0x30, b)); } catch (e) {} };
  sock.close = () => { if (sock.dead) return; sock.dead = true; sock.up = false; clearInterval(ping); clearTimeout(slow); try { ws.close(); } catch (e) {} };
  return sock;
}

/* ---------- the lock: only people with the room code can read or write ---------- */
async function relayKeys(code) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', rEnc.encode(s)));
  const key = await crypto.subtle.importKey('raw', await h('nm-key:' + code), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { key, base: 'nm1/' + [...(await h('nm-room:' + code))].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('') };
}
async function relaySeal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, rEnc.encode(JSON.stringify(obj))));
  const o = new Uint8Array(12 + ct.length); o.set(iv); o.set(ct, 12); return o;
}
async function relayOpen(key, bytes) {
  try { return JSON.parse(rDec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, key, bytes.subarray(12)))); }
  catch (e) { return null; }
}
// Sealing takes a moment, so each side keeps a queue: messages leave and arrive in the order they were made.
function relayQueue() { let q = Promise.resolve(); return job => { q = q.then(job).catch(() => {}); }; }
// What the rest of the game sees: the same shape as a direct connection.
function relayConn(sendObj, onClose) {
  const on = {}, c = { open: true, relay: true,
    on(ev, fn) { on[ev] = fn; },
    send(obj) { if (c.open) sendObj(obj); },
    close() { if (!c.open) return; c.open = false; onClose(); },
    _emit(ev, d) { if (on[ev]) on[ev](d); } };
  return c;
}

/* ---------- host ---------- */
async function relayHost(code, accept) {
  relayStop();
  if (!RELAY_ON) return;
  const room = relayHosting = { code, socks: [], guests: new Map(), stop: false };
  let k; try { k = await relayKeys(code); } catch (e) { return; }
  if (relayHosting !== room) return;
  const listen = url => {
    if (room.stop) return;
    const inbox = relayQueue();
    const sock = mqttOpen(url, [k.base + '/h'], (topic, bytes) => inbox(async () => {
      const m = await relayOpen(k.key, bytes);
      if (!m || typeof m.g !== 'string' || m.g.length > 24 || room.stop) return;
      let g = room.guests.get(m.g);
      if (!g) {
        if (!m.d || m.d.t !== 'hello') return;   // only a greeting opens a seat
        const outbox = relayQueue();
        g = { sock, c: null };
        g.c = relayConn(obj => outbox(async () => { const b = await relaySeal(k.key, { d: obj }); g.sock.pub(k.base + '/g/' + m.g, b); }), () => room.guests.delete(m.g));
        room.guests.set(m.g, g);
        accept(g.c);
      }
      g.sock = sock;                             // answer on whichever relay the guest is using now
      if (m.bye) { g.c._emit('close'); return; }
      if (m.d) g.c._emit('data', m.d);
    }), () => {}, () => { room.socks = room.socks.filter(s => s !== sock); if (!room.stop) setTimeout(() => listen(url), 3000); });
    room.socks.push(sock);
  };
  RELAYS.forEach(listen);
}
function relayStop() {
  const room = relayHosting; relayHosting = null;
  if (!room) return;
  room.stop = true;
  for (const s of room.socks) s.close();
}

/* ---------- guest ---------- */
// Tries each relay in turn; `hello` is sent on it and the first one where the host answers wins.
// Calls done(conn) with a connection, or done(null) if no relay reached the host.
function relayJoin(code, hello, onData, done) {
  if (!RELAY_ON) return done(null), () => {};
  let stop = false, cur = null;
  const gid = [...crypto.getRandomValues(new Uint8Array(9))].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
  (async () => {
    let k; try { k = await relayKeys(code); } catch (e) { return done(null); }
    const attempt = i => {
      if (stop) return;
      if (i >= RELAYS.length) return done(null);
      let won = false, over = false, wait = 0;
      const outbox = relayQueue(), inbox = relayQueue();
      const next = () => { if (over || won) return; over = true; clearTimeout(wait); sock.close(); attempt(i + 1); };
      const c = relayConn(obj => outbox(async () => sock.pub(k.base + '/h', await relaySeal(k.key, { g: gid, d: obj }))), () => { outbox(async () => { sock.pub(k.base + '/h', await relaySeal(k.key, { g: gid, bye: 1 })); setTimeout(() => sock.close(), 300); }); });
      const sock = cur = mqttOpen(url(i), [k.base + '/g/' + gid], (topic, bytes) => inbox(async () => {
        const m = await relayOpen(k.key, bytes);
        if (!m || !m.d || stop || !c.open) return;
        if (!won) { won = true; clearTimeout(wait); done(c); }
        onData(c, m.d);
      }), () => { c.send(hello); wait = setTimeout(next, 3500); }, () => { if (won) { if (c.open) { c.open = false; c._emit('close'); } } else next(); });
    };
    const url = i => RELAYS[i];
    attempt(0);
  })();
  return () => { stop = true; if (cur) cur.close(); };
}
