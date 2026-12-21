'use strict';
/* Konto: Anmeldung, Sync über den eigenen PocketBase-Server, Freunde per Code, geteilte Spiele. */

// Adresse des Konto-Servers (Tunnel zum Heimserver). Leer = Konten ausgeschaltet, in ⚙️ änderbar.
const SYNC_DEFAULT_URL = '';
const ACC_KEY = 'spielblock.account';
let acc = Object.assign({ url: '', token: null, user: null, lastSync: 0, sharedSince: '', friends: [] },
  (() => { try { return JSON.parse(localStorage.getItem(ACC_KEY)); } catch (e) { return null; } })() || {});
const accSave = () => localStorage.setItem(ACC_KEY, JSON.stringify(acc));
// Zum Testen vor dem Release: App mit ?server=https://… öffnen
(() => { const s = new URLSearchParams(location.search).get('server'); if (s) { acc.url = s; accSave(); } })();
const serverUrl = () => (window.SPIELBLOCK_SERVER || acc.url || SYNC_DEFAULT_URL).trim().replace(/\/+$/, '');
const loggedIn = () => !!(acc.token && acc.user);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

async function api(path, { method = 'GET', body, auth = true } = {}) {
  if (!serverUrl()) throw new Error('Kein Konto-Server eingestellt');
  let res;
  try {
    res = await fetch(serverUrl() + path, {
      method, headers: { 'Content-Type': 'application/json', ...(auth && acc.token ? { Authorization: acc.token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) { throw new Error('Server nicht erreichbar'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && auth) { acc.token = null; accSave(); throw new Error('Bitte neu anmelden'); }
  if (!res.ok) {
    const field = data.data && Object.values(data.data)[0];
    throw new Error(field?.message || data.message || 'Fehler ' + res.status);
  }
  return data;
}

/* ---------- Anmelden ---------- */
async function accLogin(email, password) {
  const r = await api('/api/collections/users/auth-with-password', { method: 'POST', auth: false, body: { identity: email, password } });
  acc.token = r.token; acc.user = { id: r.record.id, name: r.record.name, email: r.record.email };
  const me = await api('/api/sb/me');
  acc.user.code = me.friend_code; acc.user.name = me.name || acc.user.name;
  acc.sharedSince = ''; accSave();
  // Erst vorhandene Daten vom Server holen, dann den eigenen Spieler suchen (sonst entsteht er doppelt)
  const remote = await api('/api/sb/data');
  if (remote.data) applyData(mergeDb(db, remote.data));
  linkSelf();
  await syncNow(true);
}
async function accRegister(name, email, password) {
  await api('/api/collections/users/records', { method: 'POST', auth: false, body: { name, email, password, passwordConfirm: password } });
  await accLogin(email, password);
}
function accLogout() {
  acc.token = null; acc.user = null; acc.friends = []; acc.lastSync = 0; acc.sharedSince = ''; accSave();
  toast('Abgemeldet. Deine Daten bleiben auf diesem Gerät.');
}
// Den Spieler „Ich“ mit dem Konto verbinden
function linkSelf() {
  let me = db.players.find(p => p.uid === acc.user.id) || getPlayer(db.settings.me);
  if (!me) me = db.players.find(p => !p.uid && p.name.toLowerCase() === (acc.user.name || '').toLowerCase());
  if (!me) { me = { id: uid(), name: acc.user.name || 'Ich', color: COLORS[0], photo: null }; db.players.push(me); }
  me.uid = acc.user.id; me.updated = Date.now(); db.settings.me = me.id;
  save();
}
// Mehrere Spieler mit demselben Konto (z. B. auf zwei Geräten verknüpft) zu einem zusammenlegen
function dedupeLinked() {
  const keep = {};
  let changed = false;
  for (const p of [...db.players].sort((a, b) => (a.id === db.settings.me ? -1 : b.id === db.settings.me ? 1 : 0))) {
    if (!p.uid) continue;
    if (!keep[p.uid]) { keep[p.uid] = p; continue; }
    const k = keep[p.uid];
    for (const g of db.games) for (const gp of g.players) if (gp.pid === p.id) gp.pid = k.id;
    for (const T of db.tournaments) T.pids = [...new Set(T.pids.map(x => (x === p.id ? k.id : x)))];
    if (db.settings.me === p.id) db.settings.me = k.id;
    db.players = db.players.filter(x => x !== p); markDeleted(p.id); changed = true;
  }
  return changed;
}
const mePlayer = () => db.players.find(p => loggedIn() && p.uid === acc.user.id) || getPlayer(db.settings.me);

/* ---------- Sync ---------- */
let syncing = false, syncTimer = null, applying = false;
function onDataSaved() { if (!applying && loggedIn()) { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(false), 4000); } }
const syncPayload = () => ({ games: db.games, players: db.players, custom: db.custom, favs: db.favs, tournaments: db.tournaments, deleted: db.deleted });
function applyData(next) {
  const before = JSON.stringify(syncPayload());
  applying = true;
  Object.assign(db, next); dedupeLinked(); save();
  applying = false;
  if (JSON.stringify(syncPayload()) !== before && $sheet.hidden && !document.activeElement?.matches('input,textarea')) {
    const y = window.scrollY; route(); window.scrollTo(0, y);
  }
}
function myStats() {
  const me = mePlayer(); if (!me) return null;
  const s = playerStats()[me.id]; if (!s) return null;
  const byGame = {};
  for (const [t, v] of Object.entries(s.byGame)) byGame[getTpl(t).name] = v;
  return { games: s.games, wins: s.wins, byGame };
}
async function syncNow(manual) {
  if (!loggedIn() || syncing) return;
  if (!navigator.onLine) { if (manual) toast('Keine Internetverbindung'); return; }
  syncing = true; updateSyncBadge();
  try {
    const remote = await api('/api/sb/data');
    if (remote.data) applyData(mergeDb(db, remote.data));
    await api('/api/sb/data', { method: 'PUT', body: { data: syncPayload() } });
    acc.friends = await api('/api/sb/friends');
    await shareFinished();
    await pullShared();
    const me = mePlayer();
    await api('/api/sb/profile', { method: 'POST', body: { stats: myStats(), color: me?.color || '', name: acc.user.name } });
    acc.lastSync = Date.now(); accSave();
    if (location.hash === '#/freunde' && $sheet.hidden) renderFriends();
    if (manual) toast('Synchronisiert ✓');
  } catch (e) {
    if (manual) toast(e.message);
  } finally { syncing = false; updateSyncBadge(); }
}
function updateSyncBadge() { const b = document.getElementById('sync-state'); if (b) b.textContent = syncText(); }
function syncText() {
  if (syncing) return 'Synchronisiere…';
  return acc.lastSync ? 'Zuletzt: ' + fmtDate(acc.lastSync) : 'Noch nicht synchronisiert';
}

/* ---------- Geteilte Spiele ---------- */
// Fertige eigene Spiele an verknüpfte Freunde schicken
async function shareFinished() {
  const friendIds = acc.friends.map(f => f.id);
  for (const g of db.games) {
    if (g.from || g.kind === 'list' || !isComplete(g) || (g.sharedAt || 0) >= (g.updated || 0)) continue;
    const players = g.players.map(p => ({ ...p, uid: getPlayer(p.pid)?.uid || null }));
    const parts = [...new Set(players.map(p => p.uid).filter(u => u && u !== acc.user.id && friendIds.includes(u)))];
    if (!parts.length) continue;
    const game = { ...g, players };
    delete game.tournament; delete game.sharedAt;
    await api('/api/sb/shared', { method: 'POST', body: { gid: g.id, game, participants: parts } });
    g.sharedAt = Date.now();
  }
  applying = true; save(); applying = false;
}
function localPidFor(p) {
  if (p.uid && p.uid === acc.user.id) return mePlayer().id;
  let r = p.uid && db.players.find(x => x.uid === p.uid);
  if (!r) {
    const f = acc.friends.find(x => x.id === p.uid);
    r = { id: uid(), name: p.name, color: p.color, photo: null, uid: f ? f.id : undefined, updated: Date.now() };
    db.players.push(r);
  }
  return r.id;
}
async function pullShared() {
  const list = await api('/api/sb/shared?since=' + encodeURIComponent(acc.sharedSince || ''));
  if (!list.length) return;
  for (const r of list) {
    const g = r.game; if (!g || !g.id) continue;
    if (db.deleted[g.id]) continue;
    const old = getGame(g.id);
    if (old && (old.updated || 0) >= (g.updated || 0)) continue;
    g.from = r.owner;
    g.players = g.players.map(p => ({ pid: localPidFor(p), name: p.name, color: p.color }));
    if (old) Object.assign(old, g); else db.games.push(g);
    acc.sharedSince = r.updated;
  }
  acc.sharedSince = list[list.length - 1].updated;
  applyData({});
  toast(`${list.length} ${list.length === 1 ? 'Spiel' : 'Spiele'} von Freunden im Verlauf`);
}

/* ---------- Freunde ---------- */
function accountRoute(h) {
  if (h[0] !== 'freunde') return false;
  setWake(false); renderFriends(); return true;
}
function headToHead(friendPid) {
  const me = mePlayer(); if (!me || !friendPid) return null;
  let games = 0, mine = 0, theirs = 0;
  for (const g of db.games) {
    if (!isComplete(g)) continue;
    const a = g.players.findIndex(p => p.pid === me.id), b = g.players.findIndex(p => p.pid === friendPid);
    if (a < 0 || b < 0) continue;
    games++; const { rank } = ranking(g);
    if (rank[a] < rank[b]) mine++; else if (rank[b] < rank[a]) theirs++;
  }
  return { games, mine, theirs };
}
function renderFriends() {
  const back = '<button class="icon-btn" data-act="tab" data-tab="spieler" aria-label="Zurück">←</button>';
  if (!loggedIn()) {
    $app.innerHTML = `<header class="topbar">${back}<h1>👥 Freunde</h1><span class="icon-btn"></span></header>
      <main><div class="empty">Für Freunde brauchst du ein Konto.</div><button class="btn primary block" data-acc="login">Anmelden oder Konto erstellen</button></main>`;
    return;
  }
  $app.innerHTML = `<header class="topbar">${back}<h1>👥 Freunde</h1><button class="icon-btn" data-acc="sync" aria-label="Synchronisieren">🔄</button></header>
  <main>
    <div class="card code-card"><div class="sub">Dein Freundescode</div><div class="code-big">${esc(acc.user.code || '…')}</div>
      <button class="btn small" data-acc="share-code">📤 Code teilen</button></div>
    <div class="player-row" style="margin-top:14px"><input class="text-in" id="friend-code" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Code eines Freundes">
      <button class="btn primary" data-acc="add">Hinzufügen</button></div>
    <h2>Deine Freunde</h2>
    <div class="list">${acc.friends.map(f => {
      const lp = db.players.find(p => p.uid === f.id), h = headToHead(lp?.id), st = f.stats || {};
      return `<button class="row-card" data-acc="friend" data-id="${f.id}">${avatar({ name: f.name, color: f.color || '#888', photo: lp?.photo }, 'lg')}
        <span class="grow"><div class="title">${esc(f.name || 'Ohne Namen')}</div>
          <div class="sub">${st.games != null ? `${plural(st.wins, 'Sieg', 'Siege')} · ${plural(st.games, 'Spiel', 'Spiele')}` : 'Noch keine Statistik'}</div>
          <div class="sub">${lp ? (h && h.games ? `Gegen dich: ${h.mine}:${h.theirs} in ${plural(h.games, 'Spiel', 'Spielen')}` : `Verknüpft mit „${esc(lp.name)}“`) : '⚠️ Noch mit keinem Spieler verknüpft'}</div></span><span>›</span></button>`;
    }).join('') || '<div class="empty">Noch keine Freunde. Tausche Codes aus, dann seht ihr eure Statistiken und gemeinsame Spiele landen bei beiden im Verlauf.</div>'}</div>
    <p class="footnote">${esc(syncText())}</p>
  </main>`;
  const i = document.getElementById('friend-code');
  i.addEventListener('keydown', e => { if (e.key === 'Enter') addFriend(i.value); });
}
async function addFriend(code) {
  code = (code || '').trim().toUpperCase();
  if (code.length !== 6) return toast('Der Code hat 6 Zeichen');
  try {
    const f = await api('/api/sb/friends', { method: 'POST', body: { code } });
    acc.friends = await api('/api/sb/friends'); accSave();
    renderFriends(); toast(`${f.name} ist jetzt dein Freund`);
    if (!db.players.some(p => p.uid === f.id)) linkSheet(f);
  } catch (e) { toast(e.message); }
}
function linkSheet(f) {
  const free = db.players.filter(p => !p.uid);
  openSheet(`<h3>${esc(f.name)} verknüpfen</h3>
    <p class="hint">Mit welchem Spieler auf diesem Gerät ist ${esc(f.name)} gemeint? Spiele mit diesem Spieler landen dann auch in ${esc(f.name)}s Verlauf.</p>
    <div class="chips">${free.map(p => `<button class="chip person" data-l="${p.id}">${avatar(p, 'xs')}${esc(p.name)}</button>`).join('')}</div>
    <div class="sheet-actions"><button class="btn" data-l="later">Später</button><button class="btn primary" data-l="new">Neu anlegen</button></div>`);
  $sheet.onclick = e => {
    const l = e.target.closest('[data-l]')?.dataset.l; if (!l) return;
    if (l === 'later') return closeSheet();
    let p = l === 'new' ? null : getPlayer(l);
    if (!p) { p = { id: uid(), name: f.name, color: f.color || COLORS[db.players.length % COLORS.length], photo: null }; db.players.push(p); }
    p.uid = f.id; p.updated = Date.now(); save(); closeSheet(); renderFriends(); toast(`Verknüpft mit „${p.name}“`);
  };
}
function friendSheet(id) {
  const f = acc.friends.find(x => x.id === id); if (!f) return;
  const lp = db.players.find(p => p.uid === f.id), st = f.stats || {};
  openSheet(`<h3>${esc(f.name)}</h3>
    ${st.games != null ? `<div class="stat-row"><div><b>${st.games}</b><small>Spiele</small></div><div><b>${st.wins}</b><small>Siege</small></div><div><b>${st.games ? Math.round(100 * st.wins / st.games) : 0} %</b><small>Siegquote</small></div></div>
      ${Object.entries(st.byGame || {}).map(([t, v]) => `<div class="sub-line">${esc(t)}: ${v.wins} von ${v.games} gewonnen</div>`).join('')}` : '<p class="hint">Noch keine Statistik geteilt.</p>'}
    <button class="menu-item" data-f="link">🔗 ${lp ? `Verknüpft mit „${esc(lp.name)}“ · ändern` : 'Mit Spieler verknüpfen'}</button>
    <button class="menu-item danger" data-f="remove">✕ Freund entfernen</button>`);
  $sheet.onclick = async e => {
    const a = e.target.closest('[data-f]')?.dataset.f; if (!a) return;
    if (a === 'link') { if (lp) { delete lp.uid; save(); } linkSheet(f); }
    if (a === 'remove') {
      try { await api('/api/sb/friends/' + f.id, { method: 'DELETE' }); } catch (err) { return toast(err.message); }
      acc.friends = acc.friends.filter(x => x.id !== f.id); accSave();
      if (lp) { delete lp.uid; save(); }
      closeSheet(); renderFriends();
    }
  };
}
async function shareCode() {
  const text = `Füge mich im Spielblock als Freund hinzu: ${acc.user.code}`;
  try { if (navigator.share) { await navigator.share({ text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(acc.user.code); toast('Code kopiert'); } catch (e) { toast(acc.user.code); }
}

/* ---------- Anmelde-Dialog und Einstellungen ---------- */
function loginSheet(mode = 'login') {
  openSheet(`<h3>${mode === 'login' ? 'Anmelden' : 'Konto erstellen'}</h3>
    <div class="seg" style="margin-bottom:12px"><button class="${mode === 'login' ? 'on' : ''}" data-a="m-login">Anmelden</button><button class="${mode === 'new' ? 'on' : ''}" data-a="m-new">Neues Konto</button></div>
    ${mode === 'new' ? `<div class="field"><label>Dein Name (sehen deine Freunde)</label><input class="text-in" id="a-name" maxlength="30" value="${esc(mePlayer()?.name || '')}"></div>` : ''}
    <div class="field"><label>E-Mail</label><input class="text-in" id="a-mail" type="email" autocomplete="email" inputmode="email"></div>
    <div class="field"><label>Passwort${mode === 'new' ? ' (mind. 8 Zeichen)' : ''}</label><input class="text-in" id="a-pw" type="password" autocomplete="${mode === 'new' ? 'new-password' : 'current-password'}"></div>
    <p class="hint">Deine Spiele, Spieler und Turniere werden auf dem Spielblock-Server gesichert und auf deinen Geräten abgeglichen. Anleitungsfotos bleiben nur auf dem Gerät.</p>
    <div class="sheet-actions"><button class="btn primary" data-a="go">${mode === 'login' ? 'Anmelden' : 'Konto erstellen'}</button></div>`);
  $sheet.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'm-login') return loginSheet('login');
    if (a === 'm-new') return loginSheet('new');
    const v = id => document.getElementById(id)?.value.trim() || '';
    const btn = e.target.closest('button'); btn.disabled = true; btn.textContent = 'Einen Moment…';
    try {
      if (mode === 'new') {
        if (!v('a-name')) throw new Error('Bitte einen Namen eingeben');
        await accRegister(v('a-name'), v('a-mail'), document.getElementById('a-pw').value);
      } else await accLogin(v('a-mail'), document.getElementById('a-pw').value);
      closeSheet(); toast(`Angemeldet als ${acc.user.name}`); route();
    } catch (err) { toast(err.message); loginSheet(mode); }
  };
}
// Abschnitt für das Einstellungs-Blatt (settings.js)
function accountSettingsHtml() {
  if (!serverUrl()) return ''; // Konten erst sichtbar, wenn ein Server eingestellt ist (ab Version 0.2)
  if (!loggedIn()) return `<h4>Konto</h4><p class="hint">Mit einem Konto bleiben deine Daten bei Gerätewechsel und Updates erhalten, und du kannst Freunde hinzufügen.</p>
    <button class="menu-item" data-acc="login">👤 Anmelden oder Konto erstellen</button>`;
  return `<h4>Konto</h4>
    <div class="sub-line">👤 <b>${esc(acc.user.name)}</b> · ${esc(acc.user.email || '')} · Code <b>${esc(acc.user.code || '')}</b></div>
    <button class="menu-item" data-acc="friends">👥 Freunde (${acc.friends.length})</button>
    <button class="menu-item" data-acc="sync">🔄 Jetzt synchronisieren <small class="muted" id="sync-state">${esc(syncText())}</small></button>
    <button class="menu-item" data-acc="logout">🚪 Abmelden</button>`;
}
function serverSheet() {
  openSheet(`<h3>Konto-Server</h3><p class="hint">Adresse deines Spielblock-Servers, z. B. https://server.tailXXXX.ts.net</p>
    <div class="field"><input class="text-in" id="srv" type="url" value="${esc(acc.url || SYNC_DEFAULT_URL)}" placeholder="https://…"></div>
    <div class="sheet-actions"><button class="btn primary" data-v="ok">Speichern</button></div>`);
  $sheet.onclick = async e => {
    if (!e.target.closest('[data-v]')) return;
    acc.url = document.getElementById('srv').value.trim(); accSave();
    try { await api('/api/health', { auth: false }); toast('Server erreichbar ✓'); settingsSheet(); } catch (err) { toast(err.message); }
  };
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-acc]'); if (!b) return;
  const a = b.dataset.acc;
  if (a === 'login') loginSheet('login');
  if (a === 'server') serverSheet();
  if (a === 'friends') { closeSheet(); go('freunde'); }
  if (a === 'sync') syncNow(true).then(() => { if (location.hash === '#/freunde') renderFriends(); });
  if (a === 'logout') { accLogout(); closeSheet(); route(); }
  if (a === 'share-code') shareCode();
  if (a === 'add') addFriend(document.getElementById('friend-code').value);
  if (a === 'friend') friendSheet(b.dataset.id);
});

// Beim Start und beim Zurückkehren in die App abgleichen
window.addEventListener('load', () => { if (loggedIn()) syncNow(false); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && loggedIn() && Date.now() - acc.lastSync > 60000) syncNow(false); });
window.addEventListener('online', () => { if (loggedIn()) syncNow(false); });
