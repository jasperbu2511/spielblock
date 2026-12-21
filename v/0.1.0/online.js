'use strict';
/* Online-Modus: mehrere Handys spielen zusammen. Der Host zeigt einen QR-Code,
   die anderen scannen ihn. Verbindung direkt zwischen den Geräten (PeerJS/WebRTC),
   der kostenlose PeerJS-Server vermittelt nur den Verbindungsaufbau. */

const NET_PREFIX = 'spielblock-v1-';
const peerOpts = () => Object.assign({ debug: 0 }, window.SPIELBLOCK_PEER || {}); // nur für lokale Tests überschreibbar
const net = { peer: null, conns: {}, role: null, code: null, onMsg: null, game: null };
const SLF_DEFAULT_CATS = ['Stadt', 'Land', 'Fluss', 'Name', 'Beruf', 'Tier'];
const SLF_LETTERS = 'ABCDEFGHIJKLMNOPRSTUVWZ';

function makeCode() { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 5 }, () => a[Math.random() * a.length | 0]).join(''); }
function myName() { return db.settings.myName || ''; }
function myId() { return net.role === 'host' ? 'host' : net.peer?.id; }
function netClose() {
  try { net.peer && net.peer.destroy(); } catch (e) { /* egal */ }
  Object.assign(net, { peer: null, conns: {}, role: null, code: null, onMsg: null, game: null });
}
function netReset() { netClose(); clearInterval(slfTick); slf = null; bs = null; }
function netAvailable() { return typeof Peer === 'function'; }
function netError(e) {
  const map = {
    'peer-unavailable': 'Spiel nicht gefunden. Stimmt der Code und ist der Host noch offen?',
    network: 'Keine Verbindung zum Vermittlungsserver. Bist du online?',
    'server-error': 'Vermittlungsserver nicht erreichbar. Bitte später nochmal versuchen.',
    'browser-incompatible': 'Dieser Browser unterstützt den Mehrspieler-Modus nicht.',
  };
  onlineMessage('⚠️ ' + (map[e.type] || 'Verbindungsfehler: ' + (e.message || e.type)));
}
function netHost(game, onMsg, onReady) {
  netClose(); net.role = 'host'; net.code = makeCode(); net.onMsg = onMsg; net.game = game;
  const peer = net.peer = new Peer(NET_PREFIX + net.code, peerOpts());
  peer.on('open', () => onReady());
  peer.on('connection', c => {
    c.on('open', () => { net.conns[c.peer] = c; c.send({ t: 'welcome', game }); });
    c.on('data', d => net.onMsg && net.onMsg(c.peer, d));
    c.on('close', () => { delete net.conns[c.peer]; net.onMsg && net.onMsg(c.peer, { t: 'leave' }); });
  });
  peer.on('error', e => {
    if (e.type === 'unavailable-id') return netHost(game, onMsg, onReady);
    if (e.type === 'peer-unavailable') return; // ein Gast ist weg
    netError(e);
  });
  peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) { /* egal */ } });
}
function netJoin(code, onMsg) {
  netClose(); net.role = 'guest'; net.code = code; net.onMsg = onMsg;
  const peer = net.peer = new Peer(peerOpts());
  peer.on('open', () => {
    const c = peer.connect(NET_PREFIX + code, { reliable: true });
    net.conns.host = c;
    c.on('data', d => net.onMsg && net.onMsg('host', d));
    c.on('close', () => net.onMsg && net.onMsg('host', { t: 'hostgone' }));
  });
  peer.on('error', netError);
}
function netSend(id, msg) { const c = net.conns[id]; if (c && c.open) c.send(msg); }
function netBroadcast(msg) { for (const c of Object.values(net.conns)) if (c.open) c.send(msg); }
function toHost(msg) { net.role === 'host' ? net.onMsg('host', msg) : netSend('host', msg); }

/* ---------- gemeinsame Bausteine ---------- */
function joinUrl(code) { return location.href.split('#')[0] + '#/join/' + code; }
function qrSvg(text) {
  try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); }
  catch (e) { return ''; }
}
function onlineShell(title, body) {
  const tpl = { 'Stadt Land Fluss': 'slf-online', 'Schiffe versenken': 'schiffe' }[title];
  $app.innerHTML = `<header class="topbar"><button class="icon-btn" data-act="online-leave" aria-label="Verlassen">←</button><h1>${esc(title)}</h1>${tpl ? `<button class="icon-btn" data-act="info" data-tpl="${tpl}" aria-label="Spielinfo">ⓘ</button>` : ''}</header>
    <main class="online">${body}</main><div id="online-fab"></div>`;
}
function onlineMessage(msg) {
  const el = document.getElementById('online-msg');
  if (el) { el.textContent = msg; el.hidden = false; } else toast(msg);
}
function lobbyBox() {
  if (!net.code) return '<div class="qr-box"><div class="empty">Verbinde mit dem Server…</div></div>';
  return `<div class="qr-box">
      <div class="qr">${qrSvg(joinUrl(net.code))}</div>
      <div><div class="sub">Mit der Handy-Kamera scannen oder in Spielblock „Beitreten“ tippen und den Code eingeben:</div>
      <div class="code">${net.code}</div></div>
    </div>`;
}
function nameField() {
  return `<div class="field"><label>Dein Name</label><input class="text-in" id="my-name" maxlength="20" value="${esc(myName())}" placeholder="Name"></div>`;
}
function readMyName() {
  const el = document.getElementById('my-name');
  if (el) { db.settings.myName = el.value.trim(); save(); }
  return myName();
}
function rosterId(name) {
  let p = db.players.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!p) { p = { id: uid(), name, color: COLORS[db.players.length % COLORS.length], photo: null }; db.players.push(p); }
  return p.id;
}
function saveOnlineGame(tplId, names, rows) {
  const g = createGame(tplId, getTpl(tplId).name, {}, names.map(rosterId));
  g.rounds = rows; g.finished = true; touch(g);
}

/* ---------- Routing (von app.js aufgerufen) ---------- */
function onlineRoute(h) {
  if (h[0] === 'online') {
    if (!netAvailable()) { onlineShell('Mehrspieler', '<div class="empty">Der Mehrspieler-Modus konnte nicht geladen werden.</div>'); return true; }
    if (h[1] === 'schiffe') bsHostStart(); else slfHostStart();
    setWake(true); return true;
  }
  if (h[0] === 'join') { joinScreen((h[1] || '').toUpperCase()); setWake(true); return true; }
  if (net.role) netReset();
  return false;
}
function joinSheet() {
  openSheet(`<h3>Einem Spiel beitreten</h3><p class="hint">Code vom Host-Handy eingeben (5 Zeichen).</p>
    <div class="field"><input class="text-in big-in" id="join-code" maxlength="5" autocapitalize="characters" autocomplete="off" placeholder="ABCDE"></div>
    <div class="sheet-actions"><button class="btn primary" data-j="go">Weiter</button></div>`);
  const i = document.getElementById('join-code'); setTimeout(() => i.focus(), 60);
  const goJoin = () => { const c = i.value.trim().toUpperCase(); if (c.length === 5) go('join/' + c); else toast('Der Code hat 5 Zeichen'); };
  i.addEventListener('keydown', e => { if (e.key === 'Enter') goJoin(); });
  $sheet.onclick = e => { if (e.target.closest('[data-j]')) goJoin(); };
}
function joinScreen(code) {
  netReset();
  onlineShell('Beitreten', `
    <p class="footnote">Spiel-Code: <b>${esc(code)}</b></p>
    ${nameField()}
    <div id="online-msg" class="online-msg" hidden></div>
    <button class="btn primary block" data-act="online-join" data-code="${esc(code)}">Beitreten</button>`);
}
function guestConnect(code) {
  const name = readMyName(); if (!name) return toast('Bitte gib deinen Namen ein');
  if (!netAvailable()) return toast('Mehrspieler-Modus nicht verfügbar');
  onlineMessage('Verbinde…');
  netJoin(code, (from, d) => {
    if (d.t === 'welcome') {
      if (d.game === 'schiffe') { bsInit('guest'); netSend('host', { t: 'join', name }); }
      else { slf = { guest: true }; netSend('host', { t: 'join', name }); }
    } else if (d.t === 'full') { onlineMessage('Das Spiel ist schon voll.'); }
    else if (d.t === 'hostgone') { onlineMessage('Die Verbindung zum Host ist abgebrochen.'); toast('Verbindung zum Host verloren'); }
    else if (bs) bsOnMsg(d);
    else if (slf) slfGuestMsg(d);
  });
}

/* =================== Stadt Land Fluss =================== */
let slf = null, slfTick = null, slfDirty = 0;
let myAnswers = {};
let rendered = { phase: null, round: -1 };

function slfHostStart() {
  slf = {
    phase: 'lobby', round: 0, letter: '', used: [], cats: [...(db.settings.slfCats || SLF_DEFAULT_CATS)], dur: db.settings.slfDur || 90,
    players: [{ id: 'host', name: myName() || 'Host', on: true }], answers: {}, override: {}, totals: {}, history: [], left: 0, endsAt: 0, stoppedBy: '',
  };
  rendered = { phase: null, round: -1 };
  slfRender(true);
  netHost('slf', slfHostMsg, () => slfRender(true));
}
function slfPublic() {
  const s = { ...slf };
  s.left = s.phase === 'play' ? Math.max(0, s.endsAt - Date.now()) : 0;
  delete s.endsAt;
  s.review = slf.phase === 'review' || slf.phase === 'end' ? slfScore() : null;
  return s;
}
function slfSync() { netBroadcast({ t: 'state', s: slfPublic() }); slfRender(); }
function slfHostMsg(from, d) {
  if (d.t === 'join') {
    const ex = slf.players.find(p => p.name.toLowerCase() === d.name.toLowerCase() && !p.on);
    if (ex) { // Wiederverbinden: Antworten und Punkte bleiben
      const old = ex.id; ex.id = from; ex.on = true;
      for (const k of ['answers', 'totals', 'override']) if (slf[k][old]) { slf[k][from] = slf[k][old]; delete slf[k][old]; }
      slf.history.forEach(r => { if (old in r.pts) { r.pts[from] = r.pts[old]; delete r.pts[old]; } });
    } else if (!slf.players.some(p => p.id === from)) slf.players.push({ id: from, name: d.name, on: true });
    slfSync();
  } else if (d.t === 'leave') {
    const p = slf.players.find(x => x.id === from); if (p) p.on = false; slfSync();
  } else if (d.t === 'answers') {
    if (slf.phase === 'play' || slf.phase === 'collect') { slf.answers[from] = d.a; }
  } else if (d.t === 'stop') {
    slfStop(slf.players.find(x => x.id === from)?.name || '');
  }
}
function slfGuestMsg(d) {
  if (d.t !== 'state') return;
  const prev = slf;
  slf = d.s; slf.guest = true;
  slf.endsAt = Date.now() + (slf.left || 0);
  if (prev && prev.phase === 'play' && slf.phase === 'collect') netSend('host', { t: 'answers', a: myAnswers });
  slfRender();
}
function slfStartRound() {
  const free = [...SLF_LETTERS].filter(l => !slf.used.includes(l));
  const pool = free.length ? free : [...SLF_LETTERS];
  slf.letter = pool[Math.random() * pool.length | 0];
  slf.used.push(slf.letter); slf.round++; slf.phase = 'play'; slf.answers = {}; slf.override = {}; slf.stoppedBy = '';
  slf.endsAt = Date.now() + slf.dur * 1000;
  slfSync();
}
function slfStop(who) {
  if (slf.phase !== 'play') return;
  slf.phase = 'collect'; slf.stoppedBy = who;
  slf.answers.host = { ...myAnswers };
  slfSync(); beep(); vibrate([200, 80, 200]);
  setTimeout(() => { slf.phase = 'review'; slfSync(); }, 1800);
}
const slfNorm = s => (s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
function slfScore() {
  const res = {}; // res[pid] = { cells: [{text, pts, ok, auto}], sum }
  const L = slf.letter.toLowerCase();
  const ids = slf.players.map(p => p.id);
  for (const id of ids) res[id] = { cells: [], sum: 0 };
  slf.cats.forEach((_, ci) => {
    const info = ids.map(id => {
      const text = (slf.answers[id] || {})[ci] || '';
      const n = slfNorm(text);
      const auto = !!n && n[0] === L;
      const ov = slf.override[id]?.[ci];
      return { id, text, n, auto, ok: ov == null ? auto : ov };
    });
    const valid = info.filter(x => x.ok);
    for (const x of info) {
      let pts = 0;
      if (x.ok) pts = valid.length === 1 ? 20 : valid.filter(y => y.n === x.n).length > 1 ? 5 : 10;
      res[x.id].cells[ci] = { text: x.text, pts, ok: x.ok, auto: x.auto };
      res[x.id].sum += pts;
    }
  });
  return res;
}
function slfCommit() {
  const sc = slfScore(), pts = {};
  for (const p of slf.players) { pts[p.id] = sc[p.id]?.sum || 0; slf.totals[p.id] = (slf.totals[p.id] || 0) + pts[p.id]; }
  slf.history.push({ letter: slf.letter, pts });
}
function slfRender(force) {
  if (!slf || slf.guest === true && !slf.phase) {
    onlineShell('Stadt Land Fluss', '<div class="empty">Warte auf den Host…</div><div id="online-msg" class="online-msg" hidden></div>');
    return;
  }
  const host = !slf.guest, me = myId();
  // Während der Runde Eingabefelder nicht neu zeichnen
  if (!force && slf.phase === 'play' && rendered.phase === 'play' && rendered.round === slf.round) { slfStatus(); return; }
  rendered = { phase: slf.phase, round: slf.round };
  clearInterval(slfTick);
  const players = slf.players.map(p => `<span class="chip ${p.on ? '' : 'off'}">${p.id === me ? '⭐ ' : ''}${esc(p.name)}${slf.totals[p.id] != null ? ' · ' + slf.totals[p.id] : ''}</span>`).join('');
  let body = '', fab = '';
  if (slf.phase === 'lobby') {
    body = `${host ? lobbyBox() : '<div class="online-msg">✅ Verbunden. Warte, bis der Host die Runde startet.</div>'}
      <h2>Mitspielende (${slf.players.filter(p => p.on).length})</h2><div class="chips">${players}</div>
      ${host ? `${nameField()}
      <div class="field"><label>Kategorien (✕ entfernt)</label><div class="chips">${slf.cats.map((c, i) => `<span class="chip on">${esc(c)} <button data-act="slf-cat-rm" data-i="${i}" aria-label="Entfernen">✕</button></span>`).join('')}</div>
        <div class="player-row" style="margin-top:8px"><input class="text-in" id="slf-cat" placeholder="Kategorie hinzufügen…" maxlength="20"><button class="btn" data-act="slf-cat-add">＋</button></div></div>
      <div class="field"><label>Zeit pro Runde</label><div class="seg">${[60, 90, 120, 180].map(s => `<button class="${slf.dur === s ? 'on' : ''}" data-act="slf-dur" data-v="${s}">${fmtSec(s)}</button>`).join('')}</div></div>`
      : `<h2>Kategorien</h2><div class="chips">${slf.cats.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>`}
      ${slf.history.length ? slfTotalsTable() : ''}`;
    if (host) fab = `${slf.history.length ? '<button class="btn" data-act="slf-end">Beenden</button>' : ''}<button class="btn primary" data-act="slf-start">${slf.round ? 'Nächste Runde' : 'Runde starten'}</button>`;
  } else if (slf.phase === 'play') {
    if (!myAnswers._r || myAnswers._r !== slf.round) myAnswers = { _r: slf.round };
    body = `<div class="slf-head"><div class="slf-letter">${esc(slf.letter)}</div><div><div class="sub">Runde ${slf.round}</div><div class="slf-time" id="slf-time">${fmtSec(Math.max(0, (slf.endsAt - Date.now()) / 1000))}</div></div></div>
      ${slf.cats.map((c, i) => `<div class="field"><label>${esc(c)}</label><input class="text-in slf-in" data-ci="${i}" autocomplete="off" autocapitalize="words" value="${esc(myAnswers[i] || '')}" placeholder="${esc(slf.letter)}…"></div>`).join('')}`;
    fab = '<button class="btn primary stop-btn" data-act="slf-stop">✋ Stopp!</button>';
  } else if (slf.phase === 'collect') {
    body = `<div class="slf-head"><div class="slf-letter">${esc(slf.letter)}</div><div><b>Stopp${slf.stoppedBy ? ' von ' + esc(slf.stoppedBy) : ''}!</b><div class="sub">Antworten werden eingesammelt…</div></div></div>`;
  } else if (slf.phase === 'review' || slf.phase === 'end') {
    const sc = slf.review || slfScore();
    body = `${slf.phase === 'end' ? `<div class="winner-banner">🏆 Gewonnen: <b>${esc(slfWinners())}</b></div>` : `<div class="slf-head"><div class="slf-letter">${esc(slf.letter)}</div><div><b>Auswertung Runde ${slf.round}</b><div class="sub">${host ? 'Antwort antippen, um sie als richtig/falsch zu werten.' : 'Der Host prüft die Antworten.'}</div></div></div>`}
      ${slf.phase === 'review' ? slf.cats.map((c, ci) => `<h2>${esc(c)}</h2><div class="list">${slf.players.map(p => {
        const cell = sc[p.id]?.cells[ci] || { text: '', pts: 0, ok: false };
        return `<button class="ans ${cell.ok ? 'ok' : 'bad'}" ${host ? `data-act="slf-toggle" data-p="${esc(p.id)}" data-ci="${ci}"` : ''}><span class="who">${esc(p.name)}</span><span class="grow">${esc(cell.text) || '<i>–</i>'}</span><b>${cell.pts}</b></button>`;
      }).join('')}</div>`).join('') : ''}
      ${slf.phase === 'review' ? `<h2>Diese Runde</h2><div class="chips">${slf.players.map(p => `<span class="chip">${esc(p.name)}: ${sc[p.id]?.sum || 0}</span>`).join('')}</div>` : ''}
      ${slf.history.length ? slfTotalsTable() : ''}`;
    if (host && slf.phase === 'review') fab = '<button class="btn" data-act="slf-commit-end">Werten & beenden</button><button class="btn primary" data-act="slf-commit">Werten & weiter</button>';
    if (slf.phase === 'end') fab = `<button class="btn primary" data-act="online-leave">Fertig</button>`;
  }
  onlineShell('Stadt Land Fluss', `<div id="online-msg" class="online-msg" hidden></div>${body}`);
  document.getElementById('online-fab').innerHTML = fab ? `<div class="fab-bar">${fab}</div>` : '';
  if (slf.phase === 'play') {
    document.querySelectorAll('.slf-in').forEach(el => el.addEventListener('input', () => {
      myAnswers[el.dataset.ci] = el.value;
      if (!host) { clearTimeout(slfDirty); slfDirty = setTimeout(() => netSend('host', { t: 'answers', a: myAnswers }), 700); }
    }));
    slfTick = setInterval(() => {
      const left = Math.max(0, (slf.endsAt - Date.now()) / 1000);
      const t = document.getElementById('slf-time'); if (t) { t.textContent = fmtSec(left); t.classList.toggle('urgent', left <= 10); }
      if (left <= 0 && host) slfStop('Zeit');
    }, 250);
  }
  const ci = document.getElementById('slf-cat');
  if (ci) ci.addEventListener('keydown', e => { if (e.key === 'Enter') slfAddCat(); });
}
function slfStatus() { /* Spieler-Status ändert sich während der Runde nicht sichtbar */ }
function slfTotalsTable() {
  const ps = [...slf.players].sort((a, b) => (slf.totals[b.id] || 0) - (slf.totals[a.id] || 0));
  return `<h2>Gesamtstand</h2><div class="board-wrap"><table class="board"><thead><tr><th></th>${ps.map(p => `<th><span class="pname">${esc(p.name)}</span></th>`).join('')}</tr></thead><tbody>
    ${slf.history.map(r => `<tr><td class="rlabel">${esc(r.letter)}</td>${ps.map(p => `<td class="cell"><span class="locked">${r.pts[p.id] || 0}</span></td>`).join('')}</tr>`).join('')}
    <tr class="sum total"><td class="rlabel">Σ</td>${ps.map(p => `<td class="cell"><span class="locked big">${slf.totals[p.id] || 0}</span></td>`).join('')}</tr></tbody></table></div>`;
}
function slfWinners() {
  const max = Math.max(...slf.players.map(p => slf.totals[p.id] || 0));
  return slf.players.filter(p => (slf.totals[p.id] || 0) === max).map(p => p.name).join(' & ') + ` (${max})`;
}
function slfAddCat() {
  const i = document.getElementById('slf-cat'); const v = i.value.trim();
  if (v && !slf.cats.includes(v)) { readMyName(); slf.cats.push(v); db.settings.slfCats = slf.cats; save(); slfSync(); document.getElementById('slf-cat')?.focus(); }
}
function slfEnd() {
  slf.phase = 'end'; slfSync();
  slfSaveLocal();
}
function slfSaveLocal() {
  if (!slf.history.length || slf._saved) return;
  slf._saved = true;
  saveOnlineGame('slf', slf.players.map(p => p.name), slf.history.map(r => slf.players.map(p => r.pts[p.id] || 0)));
}

/* =================== Schiffe versenken =================== */
const BS_N = 10, BS_FLEET = [5, 4, 3, 3, 2];
let bs = null;
function bsInit(role) {
  bs = { role, phase: role === 'host' ? 'lobby' : 'wait', opp: null, ships: bsRandomFleet(), ready: false, oppReady: false,
    incoming: {}, shots: {}, turn: null, winner: null, sunkMine: 0, sunkTheirs: 0, lastShot: null };
  bsRender();
}
function bsHostStart() {
  bsInit('host');
  netHost('schiffe', (from, d) => bsOnMsg(d, from), () => bsRender());
}
function bsRandomFleet() {
  for (let tries = 0; tries < 500; tries++) {
    const occ = new Set(), ships = [];
    let ok = true;
    for (const len of BS_FLEET) {
      let placed = false;
      for (let k = 0; k < 200 && !placed; k++) {
        const hor = Math.random() < .5;
        const r = Math.random() * (hor ? BS_N : BS_N - len + 1) | 0, c = Math.random() * (hor ? BS_N - len + 1 : BS_N) | 0;
        const cells = Array.from({ length: len }, (_, i) => hor ? [r, c + i] : [r + i, c]);
        // Schiffe dürfen sich nicht berühren
        if (cells.some(([y, x]) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (occ.has((y + dy) + ',' + (x + dx))) return true; return false; })) continue;
        cells.forEach(([y, x]) => occ.add(y + ',' + x)); ships.push({ cells, hits: 0 }); placed = true;
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return ships;
  }
  return [];
}
function bsSend(msg) { if (bs.role === 'host') netBroadcast(msg); else netSend('host', msg); }
function bsOnMsg(d, from) {
  if (d.t === 'join') {
    if (bs.opp && bs.oppOn) return netSend(from, { t: 'full' });
    bs.opp = d.name; bs.oppOn = true; bs.phase = 'place';
    bsSend({ t: 'hello', name: myName() || 'Host' }); bsRender(); toast(`${d.name} ist beigetreten`);
  } else if (d.t === 'hello') { bs.opp = d.name; bs.phase = 'place'; bsRender(); }
  else if (d.t === 'leave') { bs.oppOn = false; onlineMessage('Dein Gegenüber hat die Verbindung verloren.'); }
  else if (d.t === 'ready') { bs.oppReady = true; bsMaybeStart(); bsRender(); }
  else if (d.t === 'go') { bs.phase = 'play'; bs.turn = d.first === 'guest' ? 'me' : 'opp'; bsRender(); }
  else if (d.t === 'shot') {
    const key = d.r + ',' + d.c;
    if (bs.incoming[key]) return;
    const ship = bs.ships.find(s => s.cells.some(([y, x]) => y === d.r && x === d.c));
    let res = 'miss', cells = null;
    if (ship) { ship.hits++; res = ship.hits === ship.cells.length ? 'sunk' : 'hit'; if (res === 'sunk') { cells = ship.cells; bs.sunkMine++; } }
    bs.incoming[key] = res === 'miss' ? 'miss' : 'hit';
    const over = bs.sunkMine === BS_FLEET.length;
    bs.turn = res === 'miss' ? 'me' : 'opp';
    if (over) { bs.winner = 'opp'; bs.phase = 'end'; bsSave(false); }
    bsSend({ t: 'res', r: d.r, c: d.c, res, cells, over });
    if (res !== 'miss') vibrate(60);
    bsRender();
  } else if (d.t === 'res') {
    const key = d.r + ',' + d.c;
    bs.shots[key] = d.res === 'miss' ? 'miss' : 'hit';
    if (d.cells) { d.cells.forEach(([y, x]) => (bs.shots[y + ',' + x] = 'sunk')); bs.sunkTheirs++; }
    bs.turn = d.res === 'miss' ? 'opp' : 'me';
    toast(d.res === 'miss' ? 'Wasser' : d.res === 'sunk' ? '💥 Versenkt!' : '🔥 Treffer! Nochmal');
    if (d.over) { bs.winner = 'me'; bs.phase = 'end'; bsSave(true); }
    bsRender();
  } else if (d.t === 'again') { bsReset(); }
}
function bsMaybeStart() {
  if (bs.role === 'host' && bs.ready && bs.oppReady && bs.phase === 'place') {
    const first = Math.random() < .5 ? 'host' : 'guest';
    bs.phase = 'play'; bs.turn = first === 'host' ? 'me' : 'opp';
    bsSend({ t: 'go', first }); bsRender();
    toast(first === 'host' ? 'Du fängst an!' : `${bs.opp} fängt an`);
  }
}
function bsReset() {
  Object.assign(bs, { phase: 'place', ships: bsRandomFleet(), ready: false, oppReady: false, incoming: {}, shots: {}, turn: null, winner: null, sunkMine: 0, sunkTheirs: 0 });
  bsRender();
}
function bsSave(won) { saveOnlineGame('schiffe', [myName() || 'Ich', bs.opp || 'Gegner'], [[won ? 1 : 0, won ? 0 : 1]]); }
function bsGrid(kind) {
  const mine = kind === 'mine';
  const shipAt = new Set(); bs.ships.forEach(s => s.cells.forEach(([y, x]) => shipAt.add(y + ',' + x)));
  let h = `<div class="bs-grid ${mine ? 'mine' : 'theirs'} ${!mine && bs.turn === 'me' && bs.phase === 'play' ? 'active' : ''}"><span></span>`;
  for (let c = 0; c < BS_N; c++) h += `<span class="lbl">${c + 1}</span>`;
  for (let r = 0; r < BS_N; r++) {
    h += `<span class="lbl">${'ABCDEFGHIJ'[r]}</span>`;
    for (let c = 0; c < BS_N; c++) {
      const k = r + ',' + c;
      if (mine) {
        const inc = bs.incoming[k];
        h += `<span class="cellb ${shipAt.has(k) ? 'ship' : ''} ${inc || ''}">${inc === 'hit' ? '✕' : inc === 'miss' ? '•' : ''}</span>`;
      } else {
        const s = bs.shots[k];
        h += s ? `<span class="cellb ${s}">${s === 'miss' ? '•' : '✕'}</span>` : `<button class="cellb" data-act="bs-shoot" data-r="${r}" data-c="${c}" aria-label="${'ABCDEFGHIJ'[r]}${c + 1}"></button>`;
      }
    }
  }
  return h + '</div>';
}
function bsRender() {
  if (!bs) return;
  let body = '', fab = '';
  if (bs.phase === 'lobby') {
    body = `${lobbyBox()}${nameField()}<p class="footnote">Schiffe versenken spielst du zu zweit. Sobald jemand beitritt, geht es los.</p>`;
  } else if (bs.phase === 'wait') {
    body = '<div class="online-msg">Verbinde mit dem Host…</div>';
  } else if (bs.phase === 'place') {
    body = `<div class="bs-status">Gegen <b>${esc(bs.opp || '?')}</b> · Flotte: ${BS_FLEET.join(', ')} Felder</div>
      ${bsGrid('mine')}
      <p class="footnote">${bs.ready ? (bs.oppReady ? 'Gleich geht es los…' : `Warte auf ${esc(bs.opp)}…`) : 'Gefällt dir die Aufstellung nicht? „Neu verteilen“ tippen.'}</p>`;
    fab = bs.ready ? '' : '<button class="btn" data-act="bs-shuffle">🔀 Neu verteilen</button><button class="btn primary" data-act="bs-ready">Bereit</button>';
  } else {
    const turnTxt = bs.phase === 'end' ? (bs.winner === 'me' ? '🏆 Du hast gewonnen!' : `${esc(bs.opp)} hat gewonnen`) : bs.turn === 'me' ? '🎯 Du bist dran: Feld beim Gegner antippen' : `⏳ ${esc(bs.opp)} zielt…`;
    body = `<div class="bs-status ${bs.turn === 'me' && bs.phase === 'play' ? 'me' : ''}">${turnTxt}</div>
      <h2>Gegner · ${bs.sunkTheirs}/${BS_FLEET.length} versenkt</h2>${bsGrid('theirs')}
      <h2>Deine Flotte · ${bs.sunkMine}/${BS_FLEET.length} verloren</h2>${bsGrid('mine')}`;
    if (bs.phase === 'end') fab = '<button class="btn" data-act="online-leave">Fertig</button><button class="btn primary" data-act="bs-again">🔁 Revanche</button>';
  }
  onlineShell('Schiffe versenken', `<div id="online-msg" class="online-msg" hidden></div>${body}`);
  document.getElementById('online-fab').innerHTML = fab ? `<div class="fab-bar">${fab}</div>` : '';
}

/* ---------- Klicks im Online-Modus ---------- */
$app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const d = b.dataset;
  switch (d.act) {
    case 'online-leave': netReset(); go('spiele'); break;
    case 'online-join': guestConnect(d.code); break;
    case 'slf-start': readMyName(); slf.players[0].name = myName() || 'Host'; slfStartRound(); break;
    case 'slf-stop': if (slf.guest) netSend('host', { t: 'answers', a: myAnswers }); toHost({ t: 'stop' }); break;
    case 'slf-cat-rm': if (slf.cats.length > 1) { slf.cats.splice(+d.i, 1); db.settings.slfCats = slf.cats; save(); slfSync(); } break;
    case 'slf-cat-add': slfAddCat(); break;
    case 'slf-dur': readMyName(); slf.dur = +d.v; db.settings.slfDur = slf.dur; save(); slfSync(); break;
    case 'slf-toggle': {
      const sc = slfScore(), cur = sc[d.p]?.cells[+d.ci]?.ok;
      slf.override[d.p] = slf.override[d.p] || {}; slf.override[d.p][+d.ci] = !cur; slfSync(); break;
    }
    case 'slf-commit': slfCommit(); slf.phase = 'lobby'; slfSync(); break;
    case 'slf-commit-end': slfCommit(); slfEnd(); break;
    case 'slf-end': slfEnd(); break;
    case 'bs-shuffle': bs.ships = bsRandomFleet(); bsRender(); break;
    case 'bs-ready': readMyName(); bs.ready = true; bsSend({ t: 'ready' }); bsMaybeStart(); bsRender(); break;
    case 'bs-shoot': if (bs.phase === 'play' && bs.turn === 'me') { bs.turn = 'wait'; bsSend({ t: 'shot', r: +d.r, c: +d.c }); bsRender(); } break;
    case 'bs-again': bsSend({ t: 'again' }); bsReset(); break;
  }
});
document.addEventListener('change', e => { if (e.target.id === 'my-name') { readMyName(); if (slf && !slf.guest && slf.players) { slf.players[0].name = myName() || 'Host'; slfSync(); } } });

// Direkt über einen Beitritts-Link geöffnet? Dann jetzt routen (app.js war früher geladen).
if (/^#\/(online|join)\//.test(location.hash)) route();
