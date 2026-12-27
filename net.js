'use strict';
/* Connections. The first to open the link hosts the room; up to three others connect to the host directly. */

let peer = null;          // PeerJS Peer
let link = null;          // everyone but the host: the one connection to the host
const conns = new Map();  // host only: seat id -> { c: DataConnection, seen: time of the last message }
let lastSeen = 0;
let attempts = 0;
let hadSession = false;   // has been in a session with a host
let gotFull = false;
let idFails = 0;
let probed = false;       // already fell back to joining after a failed attempt to host
let linkFails = 0;        // times the room was found but the direct link to its host would not open
let created = false;      // this page made the room's code (or hosted it before a reload), so it is the one to host it
let hostProbe = false;    // an invited player found no reachable host and is checking whether the room is free to open
const hostedKey = () => 'nm-hosted-' + code;
let relayCancel = null;   // a guest's attempt to reach the host through a relay
const FORCE_RELAY = /[?&]relay=1/.test(location.search);   // for testing: skip the direct link
let beat = Date.now();    // when the heartbeat last ran: a long gap means the page was asleep
const SILENT_MS = 12000;  // no word for this long and the other side is taken to be gone
// How two browsers find a path to each other. STUN servers only tell a browser its public address, which is enough
// when a direct path exists. PeerJS's own free relay (TURN) servers were shut down, so they are no longer listed.
// To let players connect across networks that block direct links, add a relay here, for example:
//   { urls: 'turn:your.relay.example:3478', username: '...', credential: '...' }
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const NO_LINK = 'The room was found, but your device and the host\'s could not reach each other. Some networks block the direct link this game uses: mobile data, office or guest Wi-Fi, a VPN or a private relay. Try this: get both devices on the same Wi-Fi, or have one of you switch between Wi-Fi and mobile data, or turn off the VPN. Then try again.';

function send(obj) { if (link && link.open) { try { link.send(obj); } catch (e) {} } }
function sendTo(sid, obj) { const k = conns.get(sid); if (k && k.c.open) { try { k.c.send(obj); } catch (e) {} } }
function broadcast(obj) { for (const [sid] of conns) sendTo(sid, obj); }

function dropPeer() {
  const p = peer, c = link, all = [...conns.values()];
  peer = null; link = null; conns.clear();
  relayStop(); if (relayCancel) { relayCancel(); relayCancel = null; }
  for (const k of all) { try { k.c.close(); } catch (e) {} }
  if (c) { try { c.close(); } catch (e) {} }
  if (p) { try { p.destroy(); } catch (e) {} }
}

function joinRoom() { attempts = 0; linkFails = 0; probed = false; hostProbe = false; me = null; isHost = false; S = null; seenSeats = null; $('app').hidden = true; if (created) tryHost(); else tryGuest(); }

function brokerFail(e) {
  dropPeer();
  setConn('Disconnected', 'warn');
  if (e && e.type === 'browser-incompatible') return notice('This browser does not support the connection this game needs.');
  notice('Could not reach the matchmaking server. Check your internet connection.', 'Try again', joinRoom);
}

// First to arrive registers the room's ID and hosts. If the ID is taken, join the host that has it.
function tryHost() {
  dropPeer();
  setConn('Connecting…');
  const p = peer = new Peer(PEER_PREFIX + code, { config: ICE });
  const slow = setTimeout(() => { if (p === peer && !(isHost && S) && !p.open) brokerFail(); }, 15000);   // the matchmaking server never answered
  p.on('open', () => {
    if (p !== peer) return;
    clearTimeout(slow);
    idFails = 0;
    if (isHost && S) return render();            // reconnected to the broker
    try { sessionStorage.setItem(hostedKey(), '1'); } catch (e) {}
    isHost = true; hadSession = false; mySecret = null; fleet = null; chatLog = []; entry = [];
    initState();
    hideNotice(); showApp(); render();
    relayHost(code, c => { if (p === peer && isHost) hostAccept(c); });   // also reachable by players who cannot link directly
  });
  p.on('connection', c => { if (p === peer) hostAccept(c); });
  p.on('disconnected', () => {
    setTimeout(() => { if (p === peer && !p.destroyed && p.disconnected) p.reconnect(); }, 2000);
  });
  p.on('error', e => {
    if (p !== peer) return;
    clearTimeout(slow);
    const established = isHost && S;
    if (e.type === 'unavailable-id') {
      if (!established && hostProbe) { dropPeer(); setConn('Could not connect', 'warn'); return notice(NO_LINK, 'Try again', joinRoom); }   // there is a host, we just cannot reach it
      if (!established) return tryGuest();
      if (++idFails > 5 && !conns.size) {        // someone else now holds the room
        dropPeer();
        notice('Your connection dropped and the room was restarted without you.', 'Rejoin', joinRoom);
      }
    } else if (!established) {
      // Firefox reports a taken ID as a plain network error, so check for a host before giving up.
      if (!probed && e.type !== 'browser-incompatible') { probed = true; tryGuest(); }
      else brokerFail(e);
    }
  });
}

function hostAccept(c) {
  let sid = null;
  const gone = () => {
    try { c.close(); } catch (e) {}
    const k = sid === null ? null : conns.get(sid);
    if (!k || k.c !== c) return;                 // already replaced by a newer connection for that seat
    conns.delete(sid);
    hostSeatLeft(sid);
  };
  c.on('data', d => {
    if (!d || typeof d !== 'object' || !isHost || !S) return;
    if (sid === null) {
      if (d.t !== 'hello') return;
      sid = hostHello(c, d);
      if (sid === null) {                        // four seats taken
        try { c.send({ t: 'full' }); } catch (e) {}
        setTimeout(() => { try { c.close(); } catch (e) {} }, 800);
      }
      return;
    }
    const k = conns.get(sid);
    if (!k || k.c !== c) return;
    k.seen = Date.now();
    if (d.t !== 'ping') hostOnData(sid, d);
  });
  c.on('close', gone);
  c.on('error', gone);
  c._gone = gone;
}

function tryGuest() {
  dropPeer();
  setConn(hadSession ? 'Reconnecting…' : 'Connecting…', hadSession ? 'warn' : '');
  const p = peer = new Peer({ config: ICE });
  let opened = false, found = false;
  // No direct link: go through a relay. Only if that fails too is the host really out of reach.
  const viaRelay = otherwise => {
    if (p !== peer || opened) return;
    setConn(hadSession ? 'Reconnecting…' : 'Finding another route…', hadSession ? 'warn' : '');
    if (relayCancel) relayCancel();
    relayCancel = relayJoin(code, { t: 'hello', name: myName, ch: myChar }, (c, d) => { if (c === link) { lastSeen = Date.now(); guestOnData(d); } }, c => {
      if (p !== peer || opened) { if (c) c.close(); return; }
      if (!c) return otherwise();
      opened = true; linkFails = 0;
      link = c; lastSeen = Date.now();
      c.on('close', () => linkDropped(c));
    });
  };
  if (FORCE_RELAY) { setTimeout(() => viaRelay(() => guestRetry()), 0); return; }
  const timer = setTimeout(() => viaRelay(() => {
    if (p !== peer || opened) return;
    if (!found || hadSession) return guestRetry();
    if (++linkFails < 2) return tryGuest();      // the host is there but the link will not open: one more go, then say why
    if (!created && !hostProbe) { hostProbe = true; return tryHost(); }   // or nobody is hosting any more: then open the room
    dropPeer(); setConn('Could not connect', 'warn');
    notice(NO_LINK, 'Try again', joinRoom);
  }), 7000);
  p.on('open', () => {
    if (p !== peer) return;
    found = true;
    setConn(hadSession ? 'Reconnecting…' : linkFails ? 'Still connecting to the host…' : 'Connecting to the host…', hadSession ? 'warn' : '');
    const c = p.connect(PEER_PREFIX + code, { reliable: true, serialization: 'json' });
    c.on('open', () => {
      if (p !== peer) return;
      if (opened) { try { c.close(); } catch (e) {} return; }   // already through on a relay
      opened = true; clearTimeout(timer); linkFails = 0;
      link = c; lastSeen = Date.now();
      send({ t: 'hello', name: myName, ch: myChar });
    });
    c.on('data', d => { if (c === link) { lastSeen = Date.now(); guestOnData(d); } });
    c.on('close', () => linkDropped(c));
    c.on('error', () => linkDropped(c));
  });
  p.on('error', e => {
    if (p !== peer || opened) return;
    clearTimeout(timer);
    found = false;
    const after = () => { if (e.type === 'peer-unavailable') guestRetry(); else brokerFail(e); };
    if (e.type === 'peer-unavailable' && attempts > 0) after(); else viaRelay(after);   // the host may still be listening on a relay
  });
}

// The host ID can linger at the broker after a host leaves, so alternate a few times.
function guestRetry() {
  attempts++;
  if (hadSession) {
    if (attempts <= 20) return setTimeout(tryGuest, 2000);   // a host's phone can doze for a minute and come back
    dropPeer();
    setConn('Disconnected', 'warn');
    notice('The host left, so this session and its scores are over.', 'Start a new session', () => { hadSession = false; joinRoom(); });
  } else if (attempts <= 2) setTimeout(tryGuest, 1500);          // the host may only be away for a moment: look again before opening a new room
  else if (attempts <= 6) { probed = false; setTimeout(tryHost, 1500); }
  else { dropPeer(); setConn('Disconnected', 'warn'); notice('Could not connect to the room.', 'Try again', joinRoom); }
}

function linkDropped(c) {
  if (c !== link) return;
  link = null;
  try { c.close(); } catch (e) {}
  if (!gotFull) { attempts = 0; render(); setTimeout(tryGuest, 800); }
}

// Heartbeat: a closed tab does not always report itself.
setInterval(() => {
  const now = Date.now(), slept = now - beat > 6000;
  beat = now;
  if (slept) {                                   // this page was asleep (screen off, another app): the silence was ours, not theirs
    for (const [, k] of conns) k.seen = now;
    lastSeen = now;
    wake();
  }
  if (isHost) {
    for (const [, k] of [...conns]) {
      if (k.c.open) { try { k.c.send({ t: 'ping' }); } catch (e) {} }
      if (now - k.seen > SILENT_MS && k.c._gone) k.c._gone();
    }
  } else if (link && link.open) {
    send({ t: 'ping' });
    if (now - lastSeen > SILENT_MS) linkDropped(link);
  }
}, 2000);

// Back from the background or from a lost network: mend what broke straight away instead of waiting for a timeout.
function wake() {
  if (soloMode || !code || !$('lobby').hidden) return;
  if (isHost) { if (peer && !peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch (e) {} } }
  else if (hadSession && !gotFull && !peer && !link) { attempts = 0; tryGuest(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
addEventListener('online', wake);

addEventListener('pagehide', () => dropPeer());
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

/* ---------- joining ---------- */
function readCode() {
  const m = /^#room=([A-Za-z0-9]{8,64})$/.exec(location.hash);
  return m ? m[1] : null;
}
function randomCode() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789A';   // 32 symbols
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => abc[b & 31]).join('');
}

code = readCode();
if (code) {
  try { created = sessionStorage.getItem(hostedKey()) === '1'; } catch (e) {}
  $('lobbyTitle').textContent = 'You are invited to play';
  $('lobbyText').textContent = 'Enter your name to join the room.';
  $('lobbySteps').hidden = true;
  $('enterBtn').textContent = 'Join the room';
  $('practiceBtn').hidden = true;             // an invited player is here to join, not to play alone
} else {
  $('lobbyText').textContent = location.hash.length > 1
    ? 'This link has no valid room code. You can create a new room instead.'
    : 'Nineteen games for two to four players, each on their own phone or computer.';
}

$('lobbyForm').addEventListener('submit', e => {
  e.preventDefault();
  if (typeof Peer === 'undefined') return notice('The connection library did not load. Check your internet connection and reload the page.', 'Reload', () => location.reload());
  myName = cleanName($('nameInput').value, 'Player');
  if (!code) {
    code = randomCode(); created = true;
    history.replaceState(null, '', '#room=' + code);
  }
  $('shareLink').value = location.href;
  $('lobby').hidden = true;
  joinRoom();
});

$('practiceBtn').addEventListener('click', () => {
  dropPeer();
  soloMode = true; isHost = true; code = null;
  myName = cleanName($('nameInput').value, 'Player');
  initState();
  S.seats.push({ id: BOT_ID, name: 'Milo', ch: 'robot', on: true, c: 1, bot: true });
  hideNotice(); showApp(); render();
});

addEventListener('hashchange', () => { if (readCode() !== code) location.reload(); });

$('copyBtn').addEventListener('click', async () => {
  const input = $('shareLink');
  try { await navigator.clipboard.writeText(input.value); }
  catch (e) { input.select(); document.execCommand('copy'); }
  $('copyBtn').textContent = 'Copied!';
  setTimeout(() => { $('copyBtn').textContent = 'Copy link'; }, 1500);
});
if (navigator.share) {
  $('shareBtn').hidden = false;
  $('shareBtn').addEventListener('click', () => {
    navigator.share({ title: 'Noughts & more', text: 'Join my game room', url: $('shareLink').value }).catch(() => {});
  });
}
$('nameInput').focus();
