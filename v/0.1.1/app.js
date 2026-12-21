'use strict';
/* Spielblock: Punkteblock für Brett-, Karten- und Würfelspiele. Läuft komplett offline. */

const STORE_KEY = 'spielblock.v1';
const COLORS = ['#ffb547', '#5fb4ff', '#5fd38d', '#ff6b8b', '#b98cff', '#4fd6d0', '#ff8a4c', '#e6e15a', '#f2f2f2', '#c98b5b', '#7c8cff', '#ff5fd2'];
const EMOJIS = ['📝', '🎲', '🃏', '🎯', '🏆', '♟️', '🧩', '🎳', '⚽', '🏓', '🎱', '🀄', '🪀', '🎮', '🐉', '⭐'];

/* ---------- Würfelblock ---------- */
const DICE_CATS = [
  { id: 'u1', label: 'Einser', hint: 'nur Einser zählen', opts: [1, 2, 3, 4, 5], upper: true },
  { id: 'u2', label: 'Zweier', hint: 'nur Zweier zählen', opts: [2, 4, 6, 8, 10], upper: true },
  { id: 'u3', label: 'Dreier', hint: 'nur Dreier zählen', opts: [3, 6, 9, 12, 15], upper: true },
  { id: 'u4', label: 'Vierer', hint: 'nur Vierer zählen', opts: [4, 8, 12, 16, 20], upper: true },
  { id: 'u5', label: 'Fünfer', hint: 'nur Fünfer zählen', opts: [5, 10, 15, 20, 25], upper: true },
  { id: 'u6', label: 'Sechser', hint: 'nur Sechser zählen', opts: [6, 12, 18, 24, 30], upper: true },
  { id: 'l3', label: 'Dreierpasch', hint: 'Augensumme aller Würfel', opts: range(5, 30) },
  { id: 'l4', label: 'Viererpasch', hint: 'Augensumme aller Würfel', opts: range(5, 30) },
  { id: 'fh', label: 'Full House', hint: '25 Punkte', opts: [25] },
  { id: 'ks', label: 'Kleine Straße', hint: '30 Punkte', opts: [30] },
  { id: 'gs', label: 'Große Straße', hint: '40 Punkte', opts: [40] },
  { id: 'k5', label: 'Fünf Gleiche', hint: '50 Punkte', opts: [50] },
  { id: 'ch', label: 'Chance', hint: 'Augensumme aller Würfel', opts: range(5, 30) },
];
const UPPER_BONUS_AT = 63, UPPER_BONUS = 35;
function range(a, b) { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; }

/* ---------- Speicher ---------- */
let db = load();
function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(STORE_KEY)); } catch (e) { /* leer */ }
  d = Object.assign({ games: [], players: [], custom: [], favs: [], tournaments: [], deleted: {}, settings: { wake: true } }, d || {});
  // Umstellung von Version 1: Spieler waren nur Namen
  d.players = d.players.map((p, i) => typeof p === 'string' ? { id: 'p' + i + Date.now().toString(36), name: p, color: COLORS[i % COLORS.length] } : p);
  for (const g of d.games) {
    if (g.tpl === 'free' || g.tpl === 'minus') g.tpl = 'punkte';
    if (g.tpl === 'dice') g.tpl = 'kniffel';
    if (g.kind === 'free') g.kind = 'rounds';
    g.opts = g.opts || { lowWins: !!g.lowWins, target: g.target || null };
    for (const k of ['rounds', 'phases', 'turns', 'wiz', 'items', 'counts', 'pts']) g[k] = g[k] || [];
    g.dice = g.dice || {};
    for (const p of g.players) if (!p.pid) {
      let r = d.players.find(x => x.name === p.name);
      if (!r) { r = { id: uid(), name: p.name, color: p.color }; d.players.push(r); }
      p.pid = r.id;
    }
  }
  return d;
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); } catch (e) { toast('Speichern nicht möglich'); }
  if (typeof onDataSaved === 'function') onDataSaved();
}
// Gelöschte Einträge merken, damit der Sync sie nicht von anderen Geräten zurückholt
function markDeleted(id) { db.deleted[id] = Date.now(); }
const undoStack = [];
function snapshot() { undoStack.push(JSON.stringify(db.games)); if (undoStack.length > 60) undoStack.shift(); }
function undo() {
  if (!undoStack.length) return toast('Nichts zum Rückgängigmachen');
  db.games = JSON.parse(undoStack.pop());
  for (const g of db.games) delete db.deleted[g.id];
  save(); route(); toast('Rückgängig gemacht');
}

/* ---------- Hilfen ---------- */
const $app = document.getElementById('app');
const $sheet = document.getElementById('sheet');
const $back = document.getElementById('sheet-backdrop');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
const fmtDate = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 1900);
}
function vibrate(ms = 12) { if (navigator.vibrate) navigator.vibrate(ms); }
const getGame = id => db.games.find(g => g.id === id);
const getPlayer = id => db.players.find(p => p.id === id);
function allTemplates() { return [...BUILTIN_GAMES, ...db.custom]; }
const getTpl = id => allTemplates().find(t => t.id === id) || BUILTIN_GAMES[0];
function touch(g) { g.updated = Date.now(); save(); }
// Spielerdaten immer frisch aus der Kartei (Bild/Farbe/Name können sich ändern)
function pl(g, i) { const s = g.players[i]; const r = getPlayer(s.pid); return r ? r : s; }
function avatar(p, cls = '') {
  if (p.photo) return `<span class="av ${cls}" style="--c:${p.color}"><img src="${esc(p.photo)}" alt=""></span>`;
  return `<span class="av ${cls}" style="--c:${p.color}">${esc((p.name || '?').trim().charAt(0).toUpperCase())}</span>`;
}

/* ---------- Wertung ---------- */
function diceSums(g, p) {
  let upper = 0, lower = 0, filled = 0;
  for (const c of DICE_CATS) {
    const x = g.dice[c.id]?.[p];
    if (x != null) { filled++; c.upper ? (upper += x) : (lower += x); }
  }
  const bonus = upper >= UPPER_BONUS_AT ? UPPER_BONUS : 0;
  return { upper, bonus, lower, total: upper + bonus + lower, filled };
}
function roundsTotal(g, p) {
  let s = 0;
  for (const r of g.rounds) {
    s += Number(r[p]) || 0;
    if (g.opts.molkky && s > 50) s = 25;
  }
  return s;
}
function dartsLeft(g, p) { return g.opts.start - g.turns.filter(t => t.p === p && !t.bust).reduce((s, t) => s + t.score, 0); }
function wizardScore(bid, tricks) { return bid === tricks ? 20 + 10 * tricks : -10 * Math.abs(bid - tricks); }
function wizardMax(g) { return Math.floor(60 / g.players.length); }
function phaseOf(g, p) { return 1 + g.phases.filter(r => r && r[p]).length; }

/* Tennis/Padel: Zustand aus der Liste gewonnener Punkte nachrechnen */
function sideOf(g, i) { return g.players.length === 4 ? (i < 2 ? 0 : 1) : i; }
function sideNames(g) {
  const n = g.players.length;
  return [0, 1].map(s => g.players.map((_, i) => i).filter(i => sideOf(g, i) === s).map(i => pl(g, i).name).join(' / '));
}
function tennisState(g) {
  const o = g.opts, need = Math.ceil((o.bestOf || 3) / 2);
  const st = { sets: [], setsWon: [0, 0], games: [0, 0], pts: [0, 0], tb: false, tbTarget: 7, server: g.firstServer || 0, tbStart: 0, winner: null };
  const startSet = () => {
    if (o.matchTb && need > 1 && st.setsWon[0] === need - 1 && st.setsWon[1] === need - 1) { st.tb = true; st.tbTarget = 10; st.tbStart = st.server; }
  };
  const winSet = s => {
    st.sets.push({ g: [...st.games], tb: st.tb ? [...st.pts] : null });
    st.setsWon[s]++; st.games = [0, 0]; st.pts = [0, 0]; st.tb = false; st.tbTarget = 7;
    if (st.setsWon[s] >= need) st.winner = s; else startSet();
  };
  for (const s of g.pts) {
    if (st.winner != null) break;
    const x = 1 - s;
    st.pts[s]++;
    if (st.tb) {
      const n = st.pts[0] + st.pts[1];
      if (st.pts[s] >= st.tbTarget && st.pts[s] - st.pts[x] >= 2) {
        if (st.tbTarget === 7) st.games[s]++;
        st.server = 1 - st.tbStart; winSet(s);
      } else st.server = Math.floor((n + 1) / 2) % 2 ? 1 - st.tbStart : st.tbStart;
      continue;
    }
    if (st.pts[s] >= 4 && (st.pts[s] - st.pts[x] >= 2 || (o.golden && st.pts[x] >= 3))) {
      st.games[s]++; st.pts = [0, 0]; st.server = 1 - st.server;
      if (st.games[s] >= 6 && st.games[s] - st.games[x] >= 2) winSet(s);
      else if (o.tiebreak && st.games[0] === 6 && st.games[1] === 6) { st.tb = true; st.tbTarget = 7; st.tbStart = st.server; }
    }
  }
  return st;
}
function pointLabel(st, s) {
  if (st.tb) return String(st.pts[s]);
  const [a, b] = [st.pts[s], st.pts[1 - s]];
  if (a >= 3 && b >= 3) return a === b ? '40' : a > b ? 'AD' : '40';
  return ['0', '15', '30', '40'][Math.min(a, 3)];
}

function totals(g) {
  return g.players.map((_, p) => {
    switch (g.kind) {
      case 'dice': return diceSums(g, p).total;
      case 'counter': return g.counts[p];
      case 'darts': return dartsLeft(g, p);
      case 'tennis': return tennisState(g).setsWon[sideOf(g, p)];
      case 'wizard': return g.wiz.reduce((s, r) => s + (r.tricks ? wizardScore(r.bids[p], r.tricks[p]) : 0), 0);
      default: return roundsTotal(g, p);
    }
  });
}
// kleinerer Schlüssel = besser
function rankKey(g, t, p) {
  if (g.kind === 'darts') return [t[p]];
  if (g.kind === 'phase10') return [-phaseOf(g, p), t[p]];
  return [g.opts.lowWins ? t[p] : -t[p]];
}
function ranking(g) {
  const t = totals(g);
  const keys = t.map((_, p) => rankKey(g, t, p));
  const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  const order = keys.map((k, i) => ({ k, i })).sort((a, b) => cmp(a.k, b.k));
  const rank = []; let r = 0;
  order.forEach((o, k) => { if (k === 0 || cmp(o.k, order[k - 1].k)) r = k + 1; rank[o.i] = r; });
  return { t, rank };
}
function isComplete(g) {
  if (g.finished) return true;
  if (!g.players.length) return false;
  const t = totals(g);
  switch (g.kind) {
    case 'dice': return g.players.every((_, p) => diceSums(g, p).filled === DICE_CATS.length);
    case 'darts': return t.some(v => v === 0);
    case 'tennis': return tennisState(g).winner != null;
    case 'phase10': return g.players.some((_, p) => phaseOf(g, p) > 10);
    case 'wizard': return g.wiz.filter(r => r.tricks).length >= wizardMax(g);
    case 'list': return false;
    default:
      if (g.opts.molkky) return t.some(v => v === 50);
      return !!g.opts.target && t.some(v => v >= g.opts.target);
  }
}
function winnerIdx(g) {
  if (!g.players.length) return [];
  const { rank } = ranking(g);
  return g.players.map((_, i) => i).filter(i => rank[i] === 1);
}

/* ---------- Bildschirm bleibt an ---------- */
let wakeLock = null;
async function setWake(on) {
  try {
    if (on && 'wakeLock' in navigator) {
      if (!wakeLock || wakeLock.released) wakeLock = await navigator.wakeLock.request('screen');
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { /* nicht erlaubt, z. B. Energiesparmodus */ }
}
const inGame = () => location.hash.startsWith('#/spiel/');
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && inGame() && db.settings.wake) setWake(true);
});

/* ---------- Timer ---------- */
const timer = { mode: 'down', total: 60, left: 60, running: false, last: 0, iv: null, elapsed: 0 };
function timerTick() {
  const now = Date.now(), d = (now - timer.last) / 1000; timer.last = now;
  if (timer.mode === 'down') {
    timer.left = Math.max(0, timer.left - d);
    if (timer.left === 0) { timer.running = false; clearInterval(timer.iv); beep(); vibrate([300, 120, 300]); toast('⏰ Zeit ist um!'); }
  } else timer.elapsed += d;
  updateTimerUI();
}
function timerStart() { if (timer.mode === 'down' && timer.left <= 0) timer.left = timer.total; timer.running = true; timer.last = Date.now(); clearInterval(timer.iv); timer.iv = setInterval(timerTick, 200); updateTimerUI(); }
function timerPause() { timer.running = false; clearInterval(timer.iv); updateTimerUI(); }
function timerReset() { timerPause(); timer.left = timer.total; timer.elapsed = 0; updateTimerUI(); }
const fmtSec = s => { s = Math.ceil(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function timerText() { return timer.mode === 'down' ? fmtSec(timer.left) : fmtSec(Math.floor(timer.elapsed)); }
function updateTimerUI() {
  const big = document.getElementById('timer-big'); if (big) big.textContent = timerText();
  const sb = document.getElementById('timer-start'); if (sb) sb.textContent = timer.running ? 'Pause' : 'Start';
  const tb = document.querySelector('[data-act="timer"]');
  if (tb) { tb.classList.toggle('running', timer.running); tb.innerHTML = timer.running ? `<small>${timerText()}</small>` : '⏱'; }
}
let actx;
function audio() { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume(); } catch (e) { /* kein Ton */ } return actx; }
function beep() {
  const a = audio(); if (!a) return;
  [0, .35, .7].forEach(t => {
    const o = a.createOscillator(), gn = a.createGain();
    o.frequency.value = 880; o.connect(gn); gn.connect(a.destination);
    gn.gain.setValueAtTime(.3, a.currentTime + t); gn.gain.exponentialRampToValueAtTime(.001, a.currentTime + t + .3);
    o.start(a.currentTime + t); o.stop(a.currentTime + t + .3);
  });
}
function timerSheet() {
  openSheet(`
    <h3>Timer</h3>
    <div class="seg" style="margin-bottom:14px">
      <button class="${timer.mode === 'down' ? 'on' : ''}" data-t="mode-down">Countdown</button>
      <button class="${timer.mode === 'up' ? 'on' : ''}" data-t="mode-up">Stoppuhr</button>
    </div>
    <div class="timer-big" id="timer-big">${timerText()}</div>
    ${timer.mode === 'down' ? `<div class="chips center">${[30, 60, 90, 120, 180, 300].map(s => `<button class="chip ${timer.total === s ? 'on' : ''}" data-t="set" data-s="${s}">${fmtSec(s)}</button>`).join('')}</div>` : ''}
    <div class="sheet-actions">
      <button class="btn" data-t="reset">Zurücksetzen</button>
      <button class="btn primary" id="timer-start" data-t="start">${timer.running ? 'Pause' : 'Start'}</button>
    </div>`);
  $sheet.onclick = e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const a = b.dataset.t;
    if (a === 'start') { audio(); timer.running ? timerPause() : timerStart(); }
    else if (a === 'reset') timerReset();
    else if (a === 'set') { timer.total = +b.dataset.s; timerReset(); timerSheet(); }
    else { timer.mode = a === 'mode-up' ? 'up' : 'down'; timerReset(); timerSheet(); }
  };
}

/* ---------- Routing ---------- */
let draft = null;
let tab = 'spiele';
let gameFilter = '';
function route() {
  const h = location.hash.replace(/^#\/?/, '').split('/');
  closeSheet(); closeViewer();
  if (typeof onlineRoute === 'function' && onlineRoute(h)) return;
  if (typeof tournamentRoute === 'function' && tournamentRoute(h)) return;
  if (typeof accountRoute === 'function' && accountRoute(h)) return;
  if (h[0] === 'neu') {
    if (!draft || draft.tpl !== h[1]) startDraft(h[1] || 'punkte');
    setWake(false); return renderNew();
  }
  if (h[0] === 'eigenes') { setWake(false); return renderCustomEditor(h[1]); }
  if (h[0] === 'spiel' && getGame(h[1])) { if (db.settings.wake) setWake(true); return renderGame(getGame(h[1])); }
  setWake(false);
  if (['spiele', 'favoriten', 'verlauf', 'spieler'].includes(h[0])) tab = h[0];
  renderHome();
}
function go(path) { location.hash = '#/' + path; }
window.addEventListener('hashchange', route);

/* ---------- Startseite mit Tabs ---------- */
function renderHome() {
  const nav = `<nav class="tabbar">
    ${[['spiele', '🎲', 'Spiele'], ['favoriten', '⭐', 'Favoriten'], ['verlauf', '🕘', 'Verlauf'], ['spieler', '👥', 'Spieler']].map(([k, i, l]) =>
      `<button class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}"><span>${i}</span>${l}</button>`).join('')}
  </nav>`;
  const body = tab === 'favoriten' ? homeFavs() : tab === 'verlauf' ? homeHistory() : tab === 'spieler' ? homePlayers() : homeGames();
  $app.innerHTML = `<header class="topbar home-bar"><button class="icon-btn" data-act="settings" aria-label="Einstellungen">⚙️</button><h1>🃏 Spielblock</h1>
    ${tab === 'spiele' ? '<button class="icon-btn" data-act="custom-new" aria-label="Eigenes Spiel">＋</button>'
      : tab === 'spieler' ? '<button class="icon-btn" data-act="player-new" aria-label="Spieler anlegen">＋</button>'
      : '<span class="icon-btn" aria-hidden="true"></span>'}
  </header><main class="with-tabs">${body}</main>${nav}`;
  const s = document.getElementById('search');
  if (s) s.addEventListener('input', () => {
    gameFilter = s.value; const pos = s.selectionStart; renderHome();
    const n = document.getElementById('search'); n.focus(); n.setSelectionRange(pos, pos);
  });
}
function homeGames() {
  const running = db.games.filter(g => !isComplete(g)).sort((a, b) => b.updated - a.updated).slice(0, 3);
  const q = gameFilter.trim().toLowerCase();
  const tpls = allTemplates().filter(t => !q || (t.name + ' ' + (t.desc || '') + ' ' + (t.cat || '')).toLowerCase().includes(q));
  const catOf = t => t.custom ? 'Eigene Spiele' : t.cat;
  const cats = [...new Set(tpls.map(catOf))];
  return `
    ${running.length && !q ? `<h2>Weiterspielen</h2><div class="list">${running.map(gameCard).join('')}</div>` : ''}
    <button class="row-card join-card" data-act="tournaments"><span class="tile-emoji">🏆</span><span class="grow"><div class="title">Turnier</div><div class="sub">${tourSub()}</div></span><span>›</span></button>
    <button class="row-card join-card" data-act="join"><span class="tile-emoji">📲</span><span class="grow"><div class="title">Einem Spiel beitreten</div><div class="sub">Code vom Host-Handy eingeben</div></span><span>›</span></button>
    <div class="search-wrap"><input class="text-in" id="search" type="search" placeholder="Spiel suchen…" value="${esc(gameFilter)}"></div>
    ${cats.map(c => `<h2>${esc(c)}</h2><div class="grid">${tpls.filter(t => catOf(t) === c).map(tile).join('')}</div>`).join('')}
    ${!tpls.length ? '<div class="empty">Kein Spiel gefunden.</div>' : ''}
    <button class="btn block ghost" data-act="custom-new" style="margin-top:18px">＋ Eigenes Spiel anlegen</button>`;
}
function tourSub() {
  const run = db.tournaments.filter(T => typeof tIsDone === 'function' && !tIsDone(T)).length;
  return run ? `${run} ${run === 1 ? 'Turnier läuft' : 'Turniere laufen'}` : 'Mehrere Spiele mit Gesamtwertung';
}
const isFav = id => db.favs.includes(id);
function toggleFav(id) {
  if (isFav(id)) db.favs = db.favs.filter(x => x !== id); else db.favs.push(id);
  save(); toast(isFav(id) ? 'Zu Favoriten hinzugefügt' : 'Aus Favoriten entfernt');
}
function tile(t) {
  const f = isFav(t.id);
  return `<button class="tile" data-act="tpl" data-tpl="${esc(t.id)}">
    <span class="fav-star${f ? ' on' : ''}" data-act="fav" data-tpl="${esc(t.id)}" role="button" aria-label="${f ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'}">${f ? '★' : '☆'}</span>
    <span class="emoji">${esc(t.emoji)}</span><b>${esc(t.name)}</b><small>${esc(t.desc || KINDS[t.kind] || '')}</small>
  </button>`;
}
function renderHomeIfVisible() {
  const h = location.hash.replace(/^#\/?/, '').split('/')[0];
  if (h && !['spiele', 'favoriten'].includes(h)) return;
  const y = window.scrollY; renderHome(); window.scrollTo(0, y);
}
function homeFavs() {
  const favs = db.favs.map(id => allTemplates().find(t => t.id === id)).filter(Boolean);
  if (!favs.length) return `<div class="empty">Noch keine Favoriten.<br>Tippe bei einem Spiel auf den Stern ☆, dann erscheint es hier.</div>
    <button class="btn block" data-act="tab" data-tab="spiele" style="margin-top:14px">Zu den Spielen</button>`;
  return `<h2>Deine Favoriten</h2><div class="grid">${favs.map(tile).join('')}</div>`;
}
function gameCard(g) {
  const t = getTpl(g.tpl);
  const done = isComplete(g);
  const tot = g.players.length ? totals(g) : [];
  const w = done ? winnerIdx(g).map(i => pl(g, i).name).join(' & ') : '';
  return `<button class="row-card" data-act="open" data-id="${g.id}">
    <span class="tile-emoji">${esc(g.emoji || t.emoji)}</span>
    <span class="grow">
      <div class="title">${esc(g.name)}</div>
      <div class="sub">${g.kind === 'list' ? `${g.items.filter(i => i.done).length}/${g.items.length} erledigt` : g.players.map((p, i) => `${esc(pl(g, i).name)} ${tot[i]}`).join(' · ')}</div>
      <div class="sub">${g.tournament && getTournament(g.tournament) ? '🏆 Turnier · ' : ''}${fmtDate(g.updated)}${w ? ' · 🏆 ' + esc(w) : ''}</div>
    </span>
    <span class="badge ${done ? '' : 'live'}">${done ? 'fertig' : 'läuft'}</span>
  </button>`;
}
function homeHistory() {
  const games = [...db.games].sort((a, b) => b.updated - a.updated);
  const ts = [...db.tournaments].sort((a, b) => b.updated - a.updated);
  return `${ts.length && typeof tCard === 'function' ? `<h2>Turniere</h2><div class="list">${ts.map(tCard).join('')}</div>` : ''}<h2>Alle Spiele</h2><div class="list">${games.length ? games.map(gameCard).join('') : '<div class="empty">Noch keine Spiele gespielt.</div>'}</div>`;
}
function playerStats() {
  const st = {};
  for (const p of db.players) st[p.id] = { games: 0, wins: 0, byGame: {} };
  for (const g of db.games) {
    if (g.kind === 'list' || !isComplete(g)) continue;
    const w = winnerIdx(g);
    g.players.forEach((p, i) => {
      const s = st[p.pid]; if (!s) return;
      s.games++;
      const bg = s.byGame[g.tpl] = s.byGame[g.tpl] || { games: 0, wins: 0 };
      bg.games++;
      if (w.includes(i)) { s.wins++; bg.wins++; }
    });
  }
  return st;
}
function homePlayers() {
  const st = playerStats();
  const ps = [...db.players].sort((a, b) => (st[b.id].wins - st[a.id].wins) || (st[b.id].games - st[a.id].games));
  const fr = typeof serverUrl !== 'function' || !serverUrl() ? '' : `<button class="row-card join-card" data-act="friends" style="margin-top:0"><span class="tile-emoji">👥</span><span class="grow"><div class="title">Freunde</div><div class="sub">${typeof loggedIn === 'function' && loggedIn() ? `${acc.friends.length} ${acc.friends.length === 1 ? 'Freund' : 'Freunde'} · Code ${esc(acc.user.code || '')}` : 'Konto anlegen und Statistiken teilen'}</div></span><span>›</span></button>`;
  if (!ps.length) return fr + '<div class="empty">Noch keine Spieler. Tippe oben auf ＋.</div>';
  const maxW = Math.max(1, ...ps.map(p => st[p.id].wins));
  return `${fr}<h2>Rangliste · Siege in beendeten Spielen</h2>
    <div class="list">${ps.map((p, k) => {
      const s = st[p.id], rate = s.games ? Math.round(100 * s.wins / s.games) : 0;
      return `<button class="row-card" data-act="player-edit" data-id="${p.id}">
        <span class="rank-no">${k + 1}</span>${avatar(p, 'lg')}
        <span class="grow"><div class="title">${esc(p.name)}${p.id === db.settings.me ? ' <small class="muted">(du)</small>' : p.uid ? ' <small class="muted">🔗</small>' : ''}</div>
          <div class="bar-track"><span style="width:${100 * s.wins / maxW}%;background:${p.color}"></span></div>
          <div class="sub">${s.wins} Siege · ${s.games} Spiele · ${rate} %</div></span>
      </button>`;
    }).join('')}</div>`;
}

/* ---------- Spieler bearbeiten ---------- */
function playerSheet(id, onDone) {
  const p = id ? getPlayer(id) : { id: null, name: '', color: COLORS[db.players.length % COLORS.length], photo: null };
  const tmp = { ...p };
  const st = id ? playerStats()[id] : null;
  const draw = () => {
    openSheet(`
      <h3>${id ? 'Spieler bearbeiten' : 'Neuer Spieler'}</h3>
      <div class="avatar-edit">
        <label class="av-pick">${avatar(tmp, 'xl')}<input type="file" accept="image/*" id="photo-in" hidden><span class="av-hint">📷 Bild wählen</span></label>
        ${tmp.photo ? '<button class="btn ghost small" data-p="nophoto">Bild entfernen</button>' : ''}
      </div>
      <div class="field"><label>Name</label><input class="text-in" id="pn" value="${esc(tmp.name)}" maxlength="20" placeholder="Name"></div>
      <div class="field"><label>Farbe</label>
        <div class="color-grid">${COLORS.map(c => `<button class="swatch ${tmp.color === c ? 'on' : ''}" style="background:${c}" data-p="color" data-c="${c}" aria-label="Farbe ${c}"></button>`).join('')}
        <label class="swatch custom ${COLORS.includes(tmp.color) ? '' : 'on'}" style="background:${COLORS.includes(tmp.color) ? 'var(--surface-2)' : tmp.color}">🎨<input type="color" id="cpick" value="${tmp.color}"></label></div></div>
      ${st ? `<div class="stat-row"><div><b>${st.games}</b><small>Spiele</small></div><div><b>${st.wins}</b><small>Siege</small></div><div><b>${st.games ? Math.round(100 * st.wins / st.games) : 0} %</b><small>Siegquote</small></div></div>
        ${Object.entries(st.byGame).map(([t, v]) => `<div class="sub-line">${esc(getTpl(t).emoji)} ${esc(getTpl(t).name)}: ${v.wins} von ${v.games} gewonnen</div>`).join('')}` : ''}
      <div class="sheet-actions">
        ${id ? '<button class="btn danger" data-p="del">Löschen</button>' : ''}
        <button class="btn primary" data-p="save">Speichern</button>
      </div>`);
    const pn = document.getElementById('pn');
    pn.addEventListener('input', () => (tmp.name = pn.value));
    if (!id && !tmp.name) setTimeout(() => pn.focus(), 60);
    document.getElementById('cpick').addEventListener('change', e => { tmp.color = e.target.value; draw(); });
    document.getElementById('photo-in').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      tmp.photo = await shrinkImage(f, 160); draw();
    });
  };
  draw();
  $sheet.onclick = e => {
    const b = e.target.closest('[data-p]'); if (!b) return;
    const a = b.dataset.p;
    if (a === 'color') { tmp.color = b.dataset.c; draw(); }
    if (a === 'nophoto') { tmp.photo = null; draw(); }
    if (a === 'save') {
      tmp.name = tmp.name.trim(); if (!tmp.name) return toast('Bitte einen Namen eingeben');
      tmp.updated = Date.now();
      if (id) Object.assign(getPlayer(id), tmp);
      else { tmp.id = uid(); db.players.push(tmp); }
      save(); closeSheet(); onDone ? onDone(tmp) : route();
    }
    if (a === 'del') {
      db.players = db.players.filter(x => x.id !== id); markDeleted(id); save(); closeSheet(); route(); toast('Spieler gelöscht (Spiele bleiben erhalten)');
    }
  };
}
function shrinkImage(file, size, keepRatio) {
  return new Promise(res => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement('canvas');
      if (keepRatio) {
        const k = Math.min(1, size / Math.max(img.width, img.height));
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      } else {
        c.width = c.height = size;
        const s = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      }
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', keepRatio ? .78 : .82));
    };
    img.onerror = () => res(null);
    img.src = url;
  });
}

/* ---------- Spiel-Info (Regeln) ---------- */
function rulesHtml(t) {
  return t.rules?.length ? `<h4>Regeln kurz erklärt</h4><ul class="rules">${t.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : '<p class="hint">Keine Regeln hinterlegt.</p>';
}
function tplSheet(id, withStart = true) {
  const t = getTpl(id);
  openSheet(`
    <div class="sheet-head"><h3>${esc(t.emoji)} ${esc(t.name)}</h3><button class="fav-btn" data-x="fav" aria-label="Favorit">${isFav(id) ? '★' : '☆'}</button></div>
    <p class="hint">${esc(t.desc || KINDS[t.kind] || '')}</p>
    ${rulesHtml(t)}
    <h4>Spielanleitung</h4>
    <div class="photo-row" id="rule-photos"><span class="sub">Lade Fotos…</span></div>
    <div class="rule-tools">
      <label class="btn small">📷 Foto der Anleitung<input type="file" accept="image/*" id="rule-photo-in" multiple hidden></label>
      <a class="btn small" href="https://www.google.com/search?q=${encodeURIComponent('Spielregeln ' + t.name.replace(/\(.*\)/, '').trim())}" target="_blank" rel="noopener">🔎 Regeln im Internet</a>
    </div>
    ${!withStart && t.custom ? '<div class="sheet-actions"><button class="btn" data-x="edit">Spiel bearbeiten</button></div>' : ''}
    ${withStart ? `<div class="sheet-actions">
      ${t.custom ? '<button class="btn" data-x="edit">Bearbeiten</button>' : ''}
      <button class="btn primary" data-x="start">${t.online ? 'Spiel hosten' : 'Neues Spiel'}</button>
    </div>` : ''}`);
  const drawPhotos = async () => {
    const list = await photosGet(id);
    const box = document.getElementById('rule-photos'); if (!box) return;
    box.innerHTML = list.length ? list.map((src, i) => `<span class="ph"><img src="${src}" data-x="view" data-i="${i}" alt="Anleitung Seite ${i + 1}"><button data-x="phdel" data-i="${i}" aria-label="Foto löschen">✕</button></span>`).join('')
      : '<span class="sub">Noch keine Fotos. Fotografiere die Anleitung, dann hast du sie immer offline dabei.</span>';
  };
  drawPhotos();
  document.getElementById('rule-photo-in').addEventListener('change', async e => {
    const list = await photosGet(id);
    for (const f of e.target.files) { const src = await shrinkImage(f, 1600, true); if (src) list.push(src); }
    await photosSet(id, list); drawPhotos(); toast('Foto gespeichert');
  });
  $sheet.onclick = async e => {
    const el = e.target.closest('[data-x]'); if (!el) return;
    const a = el.dataset.x;
    if (a === 'start') { if (t.online) return go('online/' + id); startDraft(id); go('neu/' + id); }
    if (a === 'edit') { cdraft = null; go('eigenes/' + id); }
    if (a === 'fav') { toggleFav(id); el.textContent = isFav(id) ? '★' : '☆'; renderHomeIfVisible(); }
    if (a === 'view') openViewer(el.src);
    if (a === 'phdel') { const list = await photosGet(id); list.splice(+el.dataset.i, 1); await photosSet(id, list); drawPhotos(); }
  };
}
/* Fotos der Anleitungen liegen in IndexedDB (mehr Platz als localStorage) */
let idbP = null;
function idb() {
  idbP = idbP || new Promise((res, rej) => {
    const r = indexedDB.open('spielblock', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return idbP;
}
async function photosGet(id) {
  try { const d = await idb(); return await new Promise(res => { const q = d.transaction('photos').objectStore('photos').get(id); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); }
  catch (e) { return []; }
}
async function photosSet(id, list) {
  try { const d = await idb(); await new Promise((res, rej) => { const tx = d.transaction('photos', 'readwrite'); tx.objectStore('photos').put(list, id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
  catch (e) { toast('Foto konnte nicht gespeichert werden'); }
}
function openViewer(src) {
  closeViewer();
  const v = document.createElement('div'); v.id = 'viewer';
  v.innerHTML = `<button class="icon-btn" aria-label="Schließen">✕</button><img src="${src}" alt="Spielanleitung">`;
  v.querySelector('button').onclick = closeViewer;
  document.body.appendChild(v);
}
function closeViewer() { document.getElementById('viewer')?.remove(); }

/* ---------- Eigenes Spiel ---------- */
let cdraft = null;
function renderCustomEditor(id) {
  if (!cdraft || cdraft._for !== (id || 'new')) {
    const ex = id && db.custom.find(c => c.id === id);
    cdraft = ex ? { ...ex, opts: { ...ex.opts }, rulesText: (ex.rules || []).join('\n'), _for: id }
      : { emoji: '🎲', name: '', kind: 'rounds', desc: '', opts: { lowWins: false, target: '', start: 0 }, timer: false, rulesText: '', _for: 'new' };
  }
  const c = cdraft;
  $app.innerHTML = `
  <header class="topbar"><button class="icon-btn" data-act="back-games" aria-label="Zurück">←</button><h1>${id ? 'Spiel bearbeiten' : 'Eigenes Spiel'}</h1></header>
  <main>
    <div class="field"><label>Symbol</label><div class="chips">${EMOJIS.map(e => `<button class="chip emo ${c.emoji === e ? 'on' : ''}" data-act="c-emoji" data-e="${e}">${e}</button>`).join('')}</div></div>
    <div class="field"><label>Name</label><input class="text-in" id="c-name" value="${esc(c.name)}" maxlength="30" placeholder="z. B. Schafkopf"></div>
    <div class="field"><label>Kurzbeschreibung</label><input class="text-in" id="c-desc" value="${esc(c.desc)}" maxlength="80"></div>
    <div class="field"><label>Wertung</label><div class="seg">${Object.entries(KINDS).map(([k, l]) => `<button class="${c.kind === k ? 'on' : ''}" data-act="c-kind" data-k="${k}">${l}</button>`).join('')}</div></div>
    ${c.kind !== 'list' ? `
    <div class="field"><label>Wer gewinnt?</label><div class="seg">
      <button class="${!c.opts.lowWins ? 'on' : ''}" data-act="c-low" data-v="0">Höchste Summe</button>
      <button class="${c.opts.lowWins ? 'on' : ''}" data-act="c-low" data-v="1">Niedrigste Summe</button></div></div>
    <div class="field"><label>Spielende bei Punktzahl (optional)</label><input class="text-in" id="c-target" inputmode="numeric" value="${esc(c.opts.target || '')}"></div>
    ${c.kind === 'counter' ? `<div class="field"><label>Startwert</label><input class="text-in" id="c-start" inputmode="numeric" value="${esc(c.opts.start || 0)}"></div>` : ''}` : ''}
    <div class="field toggle-line"><label for="c-timer">Timer-Knopf im Spiel anzeigen</label><input type="checkbox" id="c-timer" ${c.timer ? 'checked' : ''}></div>
    <div class="field"><label>Regeln / Notizen (eine Zeile pro Punkt)</label><textarea class="text-in" id="c-rules" rows="6">${esc(c.rulesText)}</textarea></div>
    ${id ? '<button class="btn block danger" data-act="c-del">Spiel aus der Datenbank löschen</button>' : ''}
  </main>
  <div class="fab-bar"><button class="btn primary" data-act="c-save">Speichern</button></div>`;
}
function syncCustom() {
  const v = id => document.getElementById(id);
  if (!v('c-name')) return;
  cdraft.name = v('c-name').value; cdraft.desc = v('c-desc').value; cdraft.rulesText = v('c-rules').value; cdraft.timer = v('c-timer').checked;
  if (v('c-target')) cdraft.opts.target = v('c-target').value;
  if (v('c-start')) cdraft.opts.start = v('c-start').value;
}
function saveCustom() {
  syncCustom();
  const c = cdraft;
  if (!c.name.trim()) return toast('Bitte einen Namen eingeben');
  const tpl = {
    id: c.id || 'c-' + uid(), custom: true, emoji: c.emoji, name: c.name.trim(), desc: c.desc.trim(), kind: c.kind,
    noPlayers: c.kind === 'list', timer: c.timer,
    opts: { lowWins: !!c.opts.lowWins, target: parseInt(c.opts.target, 10) || null, start: parseInt(c.opts.start, 10) || 0 },
    rules: c.rulesText.split('\n').map(s => s.trim()).filter(Boolean), updated: Date.now(),
  };
  const i = db.custom.findIndex(x => x.id === tpl.id);
  i >= 0 ? (db.custom[i] = tpl) : db.custom.push(tpl);
  save(); cdraft = null; toast('Gespeichert'); go('spiele');
}

/* ---------- Neues Spiel ---------- */
function startDraft(tplId, fromGame) {
  const t = getTpl(tplId);
  draft = {
    tpl: t.id, name: fromGame ? fromGame.name : t.name,
    opts: { ...t.opts, ...(fromGame ? fromGame.opts : {}) },
    pids: fromGame ? fromGame.players.map(p => p.pid) : [],
  };
}
function renderNew() {
  const t = getTpl(draft.tpl);
  const sel = draft.pids.map(getPlayer).filter(Boolean);
  const rest = db.players.filter(p => !draft.pids.includes(p.id));
  const o = draft.opts;
  $app.innerHTML = `
  <header class="topbar"><button class="icon-btn" data-act="back-games" aria-label="Zurück">←</button>
    <h1>${esc(t.emoji)} ${esc(t.name)}</h1><button class="icon-btn" data-act="rules" aria-label="Spielinfo">ⓘ</button></header>
  <main>
    <div class="field"><label>Name des Spiels</label><input class="text-in" id="g-name" value="${esc(draft.name)}" maxlength="40"></div>
    ${t.noPlayers ? '' : `
    <div class="field"><label>Mitspielende${t.minPlayers ? ` (${t.minPlayers}${t.maxPlayers ? '–' + t.maxPlayers : '+'})` : ''} · Reihenfolge = Spielreihenfolge</label>
      <div class="list">${sel.map((p, i) => `
        <div class="player-row card">${avatar(p)}<span class="grow">${esc(p.name)}</span>
          <button class="icon-btn" data-act="up" data-i="${i}" aria-label="Nach oben">↑</button>
          <button class="icon-btn" data-act="rm" data-i="${i}" aria-label="Entfernen">✕</button></div>`).join('') || '<div class="empty small">Noch niemand ausgewählt.</div>'}</div>
      ${rest.length ? `<label style="margin-top:12px">Antippen zum Hinzufügen</label><div class="chips">${rest.map(p => `<button class="chip person" data-act="pick" data-id="${p.id}">${avatar(p, 'xs')}${esc(p.name)}</button>`).join('')}</div>` : ''}
      <div class="player-row" style="margin-top:10px">
        <input class="text-in" id="new-player" placeholder="Neuer Spieler…" maxlength="20" enterkeyhint="done">
        <button class="btn" data-act="add">＋</button></div>
    </div>`}
    ${t.kind === 'rounds' || t.kind === 'counter' || t.kind === 'scopa' ? `
    <div class="field"><label>Wer gewinnt?</label><div class="seg">
      <button class="${!o.lowWins ? 'on' : ''}" data-act="low" data-v="0">Höchste Summe</button>
      <button class="${o.lowWins ? 'on' : ''}" data-act="low" data-v="1">Niedrigste Summe</button></div></div>
    ${o.molkky ? '' : `<div class="field"><label>Spielende bei Punktzahl (optional)</label><input class="text-in" id="g-target" inputmode="numeric" placeholder="z. B. 500" value="${esc(o.target || '')}"></div>`}` : ''}
    ${t.kind === 'counter' ? `<div class="field"><label>Startwert</label><input class="text-in" id="g-start" inputmode="numeric" value="${esc(o.start || 0)}"></div>` : ''}
    ${t.kind === 'darts' ? `
    <div class="field"><label>Startpunktzahl</label><div class="seg">${[301, 501, 701].map(v => `<button class="${+o.start === v ? 'on' : ''}" data-act="dstart" data-v="${v}">${v}</button>`).join('')}</div></div>
    <div class="field toggle-line"><label for="g-dout">Double Out</label><input type="checkbox" id="g-dout" ${o.doubleOut ? 'checked' : ''}></div>` : ''}
    ${t.kind === 'tennis' ? `
    <p class="footnote">2 Personen = Einzel, 4 Personen = Doppel (die ersten zwei bilden Team A).</p>
    <div class="field"><label>Gewinnsätze</label><div class="seg">${[[1, '1 Satz'], [3, 'Best of 3'], [5, 'Best of 5']].map(([v, l]) => `<button class="${+o.bestOf === v ? 'on' : ''}" data-act="bestof" data-v="${v}">${l}</button>`).join('')}</div></div>
    <div class="field toggle-line"><label for="g-golden">Golden Point bei 40:40</label><input type="checkbox" id="g-golden" ${o.golden ? 'checked' : ''}></div>
    <div class="field toggle-line"><label for="g-tb">Tiebreak bei 6:6</label><input type="checkbox" id="g-tb" ${o.tiebreak ? 'checked' : ''}></div>
    ${+o.bestOf > 1 ? `<div class="field toggle-line"><label for="g-mtb">Match-Tiebreak bis 10 statt Entscheidungssatz</label><input type="checkbox" id="g-mtb" ${o.matchTb ? 'checked' : ''}></div>` : ''}` : ''}
  </main>
  <div class="fab-bar"><button class="btn primary" data-act="start">Spiel starten</button></div>`;
  const np = document.getElementById('new-player');
  if (np) np.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addNewPlayer(np.value); } });
}
function syncDraft() {
  const v = id => document.getElementById(id);
  if (v('g-name')) draft.name = v('g-name').value;
  if (v('g-target')) draft.opts.target = v('g-target').value;
  if (v('g-start')) draft.opts.start = v('g-start').value;
  if (v('g-dout')) draft.opts.doubleOut = v('g-dout').checked;
  if (v('g-golden')) draft.opts.golden = v('g-golden').checked;
  if (v('g-tb')) draft.opts.tiebreak = v('g-tb').checked;
  if (v('g-mtb')) draft.opts.matchTb = v('g-mtb').checked;
}
function addNewPlayer(name) {
  syncDraft();
  name = (name || '').trim(); if (!name) return;
  let p = db.players.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!p) {
    const used = db.players.map(x => x.color);
    p = { id: uid(), name, color: COLORS.find(c => !used.includes(c)) || COLORS[db.players.length % COLORS.length], photo: null, updated: Date.now() };
    db.players.push(p); save();
  }
  if (!draft.pids.includes(p.id)) draft.pids.push(p.id);
  renderNew(); document.getElementById('new-player')?.focus();
}
function createGame(tplId, name, opts, pids) {
  const t = getTpl(tplId);
  const players = pids.map(getPlayer).filter(Boolean).map(p => ({ pid: p.id, name: p.name, color: p.color }));
  const g = {
    id: uid(), tpl: t.id, kind: t.kind, emoji: t.emoji, name: name || t.name, players,
    opts: { ...opts, target: parseInt(opts.target, 10) || null, start: parseInt(opts.start, 10) || (t.kind === 'darts' ? 501 : 0) },
    rounds: [], phases: [], dice: {}, counts: [], turns: [], wiz: [], items: [], pts: [], firstServer: 0,
    created: Date.now(), updated: Date.now(), finished: false,
  };
  g.counts = players.map(() => g.opts.start);
  db.games.push(g); save();
  return g;
}
// Leerer Text = Personenzahl passt zum Spiel
function playerCheck(t, n) {
  if (!t.noPlayers && !n) return 'Füge mindestens eine Person hinzu';
  if (t.minPlayers && n < t.minPlayers) return `${t.name} braucht mindestens ${t.minPlayers} Personen`;
  if (t.maxPlayers && n > t.maxPlayers) return `${t.name} geht mit höchstens ${t.maxPlayers} Personen`;
  if (t.kind === 'tennis' && n !== 2 && n !== 4) return `${t.name}: bitte 2 (Einzel) oder 4 Personen (Doppel)`;
  return '';
}
function startGame() {
  syncDraft();
  const t = getTpl(draft.tpl);
  const n = draft.pids.length;
  const err = playerCheck(t, n); if (err) return toast(err);
  const g = createGame(t.id, draft.name.trim(), draft.opts, t.noPlayers ? [] : draft.pids);
  draft = null;
  history.replaceState(null, '', '#/spiel/' + g.id); route();
}
function rematch(g) {
  if (getTpl(g.tpl).online) return go('online/' + g.tpl);
  const ng = createGame(g.tpl, g.name, g.opts, g.players.map(p => p.pid).filter(getPlayer));
  // Startreihenfolge um eins weiterdrehen
  if (ng.players.length > 1) { ng.players.push(ng.players.shift()); ng.counts = ng.players.map(() => ng.opts.start); save(); }
  go('spiel/' + ng.id); toast('Revanche! 🔁');
}

/* ---------- Spielansicht ---------- */
function renderGame(g) {
  const t = getTpl(g.tpl);
  const done = isComplete(g);
  const showTimer = t.timer || g.timerOn;
  const inTour = g.tournament && typeof getTournament === 'function' && getTournament(g.tournament);
  const head = `<header class="topbar">
      <button class="icon-btn" data-act="back-home" aria-label="Zurück">←</button>
      <h1>${esc(g.name)}</h1>
      ${showTimer ? `<button class="icon-btn ${timer.running ? 'running' : ''}" data-act="timer" aria-label="Timer">${timer.running ? `<small>${timerText()}</small>` : '⏱'}</button>` : ''}
      <button class="icon-btn" data-act="info" aria-label="Spielinfo">ⓘ</button>
      <button class="icon-btn" data-act="undo" aria-label="Rückgängig">↶</button>
      <button class="icon-btn" data-act="menu" aria-label="Menü">⋯</button>
    </header>`;
  let content = '', fab = '';
  if (g.kind === 'list') content = listView(g);
  else if (g.kind === 'tennis') content = tennisView(g, done);
  else {
    const { t: tot, rank } = ranking(g);
    const started = done || tot.some(v => v !== tot[0]);
    const w = done ? winnerIdx(g) : [];
    const banner = done ? `<div class="winner-banner">
        <div>🏆 Gewonnen: <b>${esc(w.map(i => pl(g, i).name).join(' & '))}</b></div>
        <div class="banner-actions">${inTour ? '<button class="btn primary" data-act="back-home">🏆 Zur Turnierwertung</button>' : '<button class="btn primary" data-act="rematch">🔁 Revanche</button>'}<button class="btn" data-act="share">📤 Teilen</button></div>
      </div>` : '';
    const sub = i => g.kind === 'darts' ? `Ø ${dartsAvg(g, i)}` : g.kind === 'phase10' ? (phaseOf(g, i) > 10 ? 'Phase 10 ✓' : `Phase ${phaseOf(g, i)}`) : started ? `${rank[i]}. Platz` : '';
    const cur = g.kind === 'darts' && !done ? dartsCurrent(g) : -1;
    const dock = `<div class="score-dock"><div class="totals-strip">${g.players.map((_, i) => {
      const p = pl(g, i), lead = started && rank[i] === 1;
      return `<div class="total-pill ${lead ? 'lead' : ''} ${cur === i ? 'active' : ''}" style="--c:${p.color}">
        <div class="n">${avatar(p, 'xs')}<span>${esc(p.name)}</span></div>
        <div class="v">${tot[i]}</div><div class="rank">${lead ? '👑 ' : ''}${sub(i)}</div>
      </div>`;
    }).join('')}</div>
    ${g.opts.target && !g.opts.molkky && g.kind !== 'darts' ? `<div class="goal">Ziel: ${g.opts.target} · ${g.opts.lowWins ? 'niedrigste' : 'höchste'} Summe gewinnt</div>` : ''}
    ${g.opts.molkky ? '<div class="goal">Genau 50 gewinnt · über 50 → zurück auf 25</div>' : ''}</div>`;
    const views = { scopa: scopaView, dice: diceView, counter: counterView, darts: dartsView, phase10: phase10View, wizard: wizardView };
    const v = (views[g.kind] || roundsView)(g, done);
    content = dock + banner + v.html; fab = done ? '' : (v.fab || '');
  }
  $app.innerHTML = `${head}<main class="game">${content}</main>${fab ? `<div class="fab-bar">${fab}</div>` : ''}`;
  if (g.kind === 'list') {
    const li = document.getElementById('list-in');
    li.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addItem(g, li.value); } });
  }
}
function tableHead(g) {
  return `<thead><tr><th></th>${g.players.map((_, i) => { const p = pl(g, i); return `<th><span class="pname">${esc(p.name)}</span><span class="bar" style="background:${p.color}"></span></th>`; }).join('')}</tr></thead>`;
}
function cellCls(v) { return v == null ? 'empty-cell' : v < 0 ? 'neg set' : v === 0 ? 'zero set' : 'set'; }

/* Runden */
function roundsView(g) {
  const rows = g.rounds.map((r, ri) => `<tr><td class="rlabel">R${ri + 1}</td>${g.players.map((_, p) =>
    `<td class="cell"><button class="${cellCls(r[p])}" data-act="cell" data-r="${ri}" data-p="${p}">${r[p] ?? '·'}</button></td>`).join('')}</tr>`).join('');
  return {
    html: g.rounds.length ? `<div class="board-wrap"><table class="board">${tableHead(g)}<tbody>${rows}</tbody></table></div>`
      : '<div class="empty">Tippe auf „Runde eintragen“, um loszulegen.</div>',
    fab: '<button class="btn primary" data-act="round">＋ Runde eintragen</button>',
  };
}
/* Phase 10 */
/* Scopa */
const SCOPA_CATS = [['carte', 'Meiste Karten', 'mehr als 20 Karten'], ['denari', 'Meiste Denari', 'mehr als 5 Münzen'], ['sette', 'Settebello', 'Denari-7'], ['prim', 'Primiera', 'beste Primiera-Summe']];
const PRIMIERA = [['7', 21], ['6', 18], ['Ass (1)', 16], ['5', 15], ['4', 14], ['3', 13], ['2', 12], ['Fante, Cavallo, Re', 10]];
function scopaRow(g, d) { return g.players.map((_, p) => SCOPA_CATS.filter(([k]) => d[k] === p).length + (d.scope[p] || 0)); }
function scopaTable() {
  return `<div class="scopa-help">
    <h4>Punkte am Ende jeder Runde</h4>
    <table class="mini"><tbody>
      <tr><td>Meiste Karten (über 20)</td><td>1</td></tr>
      <tr><td>Meiste Denari (über 5)</td><td>1</td></tr>
      <tr><td>Settebello (7 Denari)</td><td>1</td></tr>
      <tr><td>Primiera</td><td>1</td></tr>
      <tr><td>Jede Scopa (Tisch abgeräumt)</td><td>je 1</td></tr>
    </tbody></table>
    <p class="hint">Gleichstand bei Karten, Denari oder Primiera: niemand bekommt den Punkt.</p>
    <h4>Kartenwerte für die Primiera</h4>
    <p class="hint">Pro Farbe zählt die wertvollste Karte, die vier Werte werden addiert.</p>
    <table class="mini"><tbody>${PRIMIERA.map(([c, v]) => `<tr><td>${c}</td><td>${v}</td></tr>`).join('')}</tbody></table>
    <p class="hint">Bestwert: vier Siebener = 84.</p></div>`;
}
function scopaHelp() { openSheet(`<h3>🇮🇹 Scopa: Punkteübersicht</h3>${scopaTable()}`); }
function scopaView(g) {
  g.scopa = g.scopa || [];
  const rows = g.rounds.map((r, ri) => `<tr><td class="rlabel">R${ri + 1}</td>${g.players.map((_, p) =>
    `<td class="cell"><button class="${cellCls(r[p])}" data-act="cell" data-r="${ri}" data-p="${p}">${r[p] ?? '·'}${g.scopa[ri] ? `<small class="wiz">${scopaIcons(g.scopa[ri], p)}</small>` : ''}</button></td>`).join('')}</tr>`).join('');
  return {
    html: `<button class="row-card help-card" data-act="scopa-help"><span class="tile-emoji">📋</span><span class="grow"><div class="title">Punkteübersicht</div><div class="sub">Was zählt am Ende? Kartenwerte für die Primiera</div></span><span>›</span></button>
      ${g.rounds.length ? `<div class="board-wrap"><table class="board">${tableHead(g)}<tbody>${rows}</tbody></table></div><p class="footnote">K = Karten, D = Denari, 7 = Settebello, P = Primiera, S = Scopa</p>`
      : '<div class="empty">Nach jeder Runde auf „Runde auswerten“ tippen und ankreuzen, wer welchen Punkt bekommt.</div>'}`,
    fab: '<button class="btn primary" data-act="round">＋ Runde auswerten</button>',
  };
}
function scopaIcons(d, p) {
  const m = { carte: 'K', denari: 'D', sette: '7', prim: 'P' };
  return SCOPA_CATS.filter(([k]) => d[k] === p).map(([k]) => m[k]).join(' ') + (d.scope[p] ? ` S${d.scope[p] > 1 ? '×' + d.scope[p] : ''}` : '');
}
function scopaEntry(g, ri) {
  g.scopa = g.scopa || [];
  const editing = ri != null;
  const d = editing && g.scopa[ri] ? JSON.parse(JSON.stringify(g.scopa[ri])) : { carte: null, denari: null, sette: null, prim: null, scope: g.players.map(() => 0) };
  const draw = () => {
    const pts = scopaRow(g, d);
    openSheet(`<h3>${editing ? `Runde ${ri + 1} bearbeiten` : `Runde ${g.rounds.length + 1} auswerten`}</h3>
      <p class="hint">Antippen, wer den Punkt bekommt. Bei Gleichstand „keiner“.</p>
      ${SCOPA_CATS.map(([k, l, h]) => `<div class="field"><label>${l} <span class="muted">${h}</span></label><div class="seg wrap">
        ${g.players.map((_, p) => `<button class="${d[k] === p ? 'on' : ''}" data-s="pick" data-k="${k}" data-p="${p}">${esc(pl(g, p).name)}</button>`).join('')}
        <button class="${d[k] == null ? 'on' : ''}" data-s="pick" data-k="${k}" data-p="">keiner</button></div></div>`).join('')}
      <div class="field"><label>Scope (Tisch abgeräumt)</label>
      ${g.players.map((_, p) => `<div class="entry-row"><div class="who">${avatar(pl(g, p), 'xs')}<span>${esc(pl(g, p).name)}</span></div>
        <div class="stepper"><button data-s="dec" data-p="${p}" aria-label="weniger">−</button><b>${d.scope[p] || 0}</b><button data-s="inc" data-p="${p}" aria-label="mehr">＋</button></div></div>`).join('')}</div>
      <div class="scopa-sum">${g.players.map((_, p) => `<span>${esc(pl(g, p).name)}: <b>${pts[p]}</b></span>`).join('')}</div>
      <div class="sheet-actions">${editing ? '<button class="btn danger" data-s="del">Runde löschen</button>' : ''}<button class="btn" data-s="help">Übersicht</button><button class="btn primary" data-s="ok">Speichern</button></div>`);
  };
  draw();
  $sheet.onclick = e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    const a = b.dataset.s, p = b.dataset.p === '' ? null : +b.dataset.p;
    if (a === 'pick') { d[b.dataset.k] = p; draw(); }
    else if (a === 'inc') { d.scope[p] = (d.scope[p] || 0) + 1; draw(); }
    else if (a === 'dec') { d.scope[p] = Math.max(0, (d.scope[p] || 0) - 1); draw(); }
    else if (a === 'help') { scopaHelp(); }
    else if (a === 'del') { snapshot(); g.rounds.splice(ri, 1); g.scopa.splice(ri, 1); touch(g); closeSheet(); renderGame(g); }
    else if (a === 'ok') {
      snapshot();
      const row = scopaRow(g, d);
      if (editing) { g.rounds[ri] = row; g.scopa[ri] = d; } else { g.rounds.push(row); g.scopa.push(d); }
      touch(g); closeSheet(); vibrate(); renderGame(g);
      if (isComplete(g)) toast('🏆 Spiel beendet!');
    }
  };
}

function phase10View(g) {
  const rows = g.rounds.map((r, ri) => `<tr><td class="rlabel">R${ri + 1}</td>${g.players.map((_, p) =>
    `<td class="cell"><button class="${cellCls(r[p])}" data-act="cell" data-r="${ri}" data-p="${p}">${r[p] ?? '·'}${g.phases[ri]?.[p] ? '<i class="ok">✓</i>' : ''}</button></td>`).join('')}</tr>`).join('');
  return {
    html: g.rounds.length ? `<div class="board-wrap"><table class="board">${tableHead(g)}<tbody>${rows}</tbody></table></div><p class="footnote">✓ = Phase in dieser Runde geschafft</p>`
      : '<div class="empty">Nach jeder Runde: Strafpunkte eintragen und abhaken, wer seine Phase geschafft hat.</div>',
    fab: '<button class="btn primary" data-act="round">＋ Runde eintragen</button>',
  };
}
/* Würfelblock */
function diceView(g) {
  const sums = g.players.map((_, p) => diceSums(g, p));
  const catRow = c => `<tr><td class="rlabel">${c.label}</td>${g.players.map((_, p) => {
    const v = g.dice[c.id]?.[p];
    return `<td class="cell"><button class="${cellCls(v)}" data-act="dice" data-c="${c.id}" data-p="${p}">${v == null ? '·' : v === 0 ? '—' : v}</button></td>`;
  }).join('')}</tr>`;
  const sumRow = (label, f) => `<tr class="sum"><td class="rlabel">${label}</td>${sums.map(s => `<td class="cell"><span class="locked">${f(s)}</span></td>`).join('')}</tr>`;
  return {
    html: `<div class="board-wrap"><table class="board">${tableHead(g)}<tbody>
      ${DICE_CATS.filter(c => c.upper).map(catRow).join('')}
      ${sumRow('Oben', s => s.upper)}${sumRow('Bonus', s => s.bonus ? '+' + s.bonus : `<small>noch ${UPPER_BONUS_AT - s.upper}</small>`)}
      <tr class="sep"><td></td></tr>
      ${DICE_CATS.filter(c => !c.upper).map(catRow).join('')}
      ${sumRow('Unten', s => s.lower)}</tbody></table></div>`,
  };
}
/* Zähler */
function counterView(g) {
  const step = g.step || 1;
  return {
    html: `<div class="seg step-seg">${[1, 5, 10].map(s => `<button class="${step === s ? 'on' : ''}" data-act="step" data-v="${s}">Schritt ${s}</button>`).join('')}</div>
    <div class="counter-grid">${g.players.map((_, i) => {
      const p = pl(g, i);
      return `<div class="counter" style="--c:${p.color}">
        <div class="cname">${avatar(p, 'xs')}<span>${esc(p.name)}</span></div>
        <button class="cval" data-act="cset" data-p="${i}">${g.counts[i]}</button>
        <div class="cbtns"><button data-act="cinc" data-p="${i}" data-d="-1" aria-label="Minus">−</button><button data-act="cinc" data-p="${i}" data-d="1" aria-label="Plus">＋</button></div>
      </div>`;
    }).join('')}</div>`,
  };
}
/* Darts */
function dartsCurrent(g) { return g.turns.length % g.players.length; }
function dartsAvg(g, p) {
  const ts = g.turns.filter(t => t.p === p); if (!ts.length) return 0;
  return Math.round(ts.reduce((s, t) => s + (t.bust ? 0 : t.score), 0) / ts.length);
}
function dartsView(g, done) {
  const cur = dartsCurrent(g), p = pl(g, cur);
  const left = dartsLeft(g, cur);
  const recent = [...g.turns].reverse().slice(0, 12);
  return {
    html: `${done ? '' : `<div class="dart-now" style="--c:${p.color}">${avatar(p)}<div class="grow"><div class="sub">am Wurf</div><b>${esc(p.name)}</b></div><div class="dart-left">${left}<small>Rest</small></div></div>
      <div class="dart-pad">
        <input id="dart-in" class="text-in big-in" type="text" inputmode="numeric" pattern="[0-9]*" placeholder="Punkte dieser Aufnahme" autocomplete="off">
        <div class="chips">${[0, 26, 41, 45, 60, 81, 85, 100, 140, 180].map(v => `<button class="chip" data-act="dquick" data-v="${v}">${v}</button>`).join('')}
          ${left <= 170 ? `<button class="chip on" data-act="dquick" data-v="${left}">Check ${left}</button>` : ''}</div>
      </div>`}
      <h2>Letzte Aufnahmen</h2>
      <div class="list">${recent.map(t => `<div class="turn-line">${avatar(pl(g, t.p), 'xs')}<span class="grow">${esc(pl(g, t.p).name)}</span><b class="${t.bust ? 'neg' : ''}">${t.bust ? 'Überworfen (' + t.score + ')' : t.score}</b></div>`).join('') || '<div class="empty small">Noch keine Würfe.</div>'}</div>`,
    fab: '<button class="btn primary" data-act="dart">Eintragen</button>',
  };
}
function dartThrow(g, v) {
  if (!g || isComplete(g)) return;
  const p = dartsCurrent(g);
  const n = parseInt(v, 10);
  if (isNaN(n) || n < 0 || n > 180) return toast('Bitte 0 bis 180 eingeben');
  const rest = dartsLeft(g, p) - n;
  const bust = rest < 0 || (g.opts.doubleOut && rest === 1);
  snapshot(); g.turns.push({ p, score: n, bust }); touch(g); vibrate();
  if (bust) toast('Überworfen! Aufnahme zählt nicht');
  else if (rest === 0) toast('🎯 Gecheckt!');
  renderGame(g); document.getElementById('dart-in')?.focus();
}
/* Wizard */
function wizardView(g) {
  const max = wizardMax(g);
  const rows = g.wiz.map((r, ri) => `<tr><td class="rlabel">${ri + 1}</td>${g.players.map((_, p) => {
    if (!r.tricks) return `<td class="cell"><button class="empty-cell wiz-pend" data-act="wiz-rebid" data-r="${ri}">Ansage ${r.bids[p]}</button></td>`;
    const sc = wizardScore(r.bids[p], r.tricks[p]);
    return `<td class="cell"><button class="set ${sc < 0 ? 'neg' : ''}" data-act="wiz-edit" data-r="${ri}">${sc > 0 ? '+' : ''}${sc}<small class="wiz">${r.bids[p]}/${r.tricks[p]}</small></button></td>`;
  }).join('')}</tr>`).join('');
  const last = g.wiz[g.wiz.length - 1];
  const needTricks = last && !last.tricks;
  return {
    html: `<p class="footnote">Runde ${Math.min(g.wiz.length + (needTricks ? 0 : 1), max)} von ${max} · in der Zelle: Punkte, klein Ansage/Stiche</p>
      ${g.wiz.length ? `<div class="board-wrap"><table class="board">${tableHead(g)}<tbody>${rows}</tbody></table></div>` : '<div class="empty">Zuerst die Ansagen der Runde eintragen, nach der Runde die Stiche.</div>'}`,
    fab: needTricks ? '<button class="btn primary" data-act="wiz-tricks">Stiche eintragen</button>'
      : `<button class="btn primary" data-act="wiz-bids">Ansagen Runde ${g.wiz.length + 1}</button>`,
  };
}
function wizardSheet(g, ri, phase) {
  const r = g.wiz[ri] || { bids: g.players.map(() => 0), tricks: null };
  const cards = ri + 1;
  const vals = phase === 'bids' ? [...r.bids] : [...(r.tricks || r.bids)];
  const draw = () => {
    const sum = vals.reduce((a, b) => a + b, 0);
    openSheet(`<h3>Runde ${cards}: ${phase === 'bids' ? 'Ansagen' : 'Stiche'}</h3>
      <p class="hint">${phase === 'bids' ? `Angesagt: ${sum} von ${cards} Stichen${sum === cards ? ' (geht genau auf)' : ''}` : `Summe: ${sum} von ${cards}${sum !== cards ? ' · muss genau ' + cards + ' ergeben' : ' ✓'}`}</p>
      ${g.players.map((_, p) => { const pp = pl(g, p); return `<div class="entry-row"><div class="who">${avatar(pp, 'xs')}<span>${esc(pp.name)}</span>${phase === 'tricks' ? `<small class="muted">Ansage ${r.bids[p]}</small>` : ''}</div>
        <div class="stepper"><button data-w="dec" data-p="${p}" aria-label="weniger">−</button><b>${vals[p]}</b><button data-w="inc" data-p="${p}" aria-label="mehr">＋</button></div></div>`; }).join('')}
      <div class="sheet-actions">${phase === 'tricks' ? '<button class="btn" data-w="rebid">Ansagen ändern</button>' : ''}<button class="btn primary" data-w="ok">Speichern</button></div>`);
  };
  draw();
  $sheet.onclick = e => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    const a = b.dataset.w, p = +b.dataset.p;
    if (a === 'inc' && vals[p] < cards) { vals[p]++; draw(); }
    if (a === 'dec' && vals[p] > 0) { vals[p]--; draw(); }
    if (a === 'rebid') return wizardSheet(g, ri, 'bids');
    if (a === 'ok') {
      if (phase === 'tricks' && vals.reduce((x, y) => x + y, 0) !== cards) return toast(`Die Stiche müssen zusammen ${cards} ergeben`);
      snapshot();
      if (!g.wiz[ri]) g.wiz[ri] = r;
      if (phase === 'bids') g.wiz[ri].bids = vals; else g.wiz[ri].tricks = vals;
      touch(g); closeSheet(); vibrate(); renderGame(g);
      if (isComplete(g)) toast('🏆 Spiel beendet!');
    }
  };
}
/* Tennis / Padel */
function tennisView(g, done) {
  const st = tennisState(g), names = sideNames(g);
  const w = st.winner;
  const cols = Math.max(st.sets.length + (w == null ? 1 : 0), 1);
  const row = s => `<div class="tn-row ${w === s ? 'won' : ''}">
      <div class="tn-name">${w == null && !done ? `<span class="serve ${st.server === s ? 'on' : ''}" title="Aufschlag"></span>` : ''}${g.players.map((_, i) => i).filter(i => sideOf(g, i) === s).map(i => avatar(pl(g, i), 'xs')).join('')}<span>${esc(names[s])}</span></div>
      <div class="tn-sets">${st.sets.map(x => `<span class="${x.g[s] > x.g[1 - s] || (x.tb && x.tb[s] > x.tb[1 - s]) ? 'win' : ''}">${x.g[0] + x.g[1] === 0 && x.tb ? x.tb[s] : x.g[s]}${x.tb && x.g[0] + x.g[1] ? `<sup>${x.tb[s]}</sup>` : ''}</span>`).join('')}${w == null ? `<span class="cur">${st.tb && st.tbTarget === 10 ? '–' : st.games[s]}</span>` : ''}</div>
      <div class="tn-pts">${w == null ? pointLabel(st, s) : (w === s ? '🏆' : '')}</div>
    </div>`;
  const banner = w != null ? `<div class="winner-banner">
      <div>🏆 Match gewonnen: <b>${esc(names[w])}</b></div>
      <div class="banner-actions">${g.tournament && getTournament(g.tournament) ? '<button class="btn primary" data-act="back-home">🏆 Zur Turnierwertung</button>' : '<button class="btn primary" data-act="rematch">🔁 Revanche</button>'}<button class="btn" data-act="share">📤 Teilen</button></div></div>` : '';
  const label = w != null ? 'Match beendet' : st.tb ? (st.tbTarget === 10 ? 'Match-Tiebreak bis 10' : 'Tiebreak bis 7') : (st.pts[0] >= 3 && st.pts[1] >= 3 ? (st.pts[0] === st.pts[1] ? (g.opts.golden ? 'Golden Point!' : 'Einstand') : 'Vorteil') : `Satz ${st.sets.length + 1}`);
  return `${banner}<div class="tn-board">
      <div class="tn-head"><span>${esc(label)}</span><span class="tn-sets-h">${Array.from({ length: cols }, (_, k) => `<i>S${k + 1}</i>`).join('')}</span><span class="tn-pts-h">Punkte</span></div>
      ${row(0)}${row(1)}
    </div>
    ${w == null && !done ? `<div class="tn-buttons">${[0, 1].map(s => `<button class="tn-btn" data-act="tpoint" data-s="${s}" style="--c:${pl(g, g.players.findIndex((_, i) => sideOf(g, i) === s)).color}"><small>Punkt für</small><b>${esc(names[s])}</b></button>`).join('')}</div>
    ${!g.pts.length ? '<button class="btn block ghost" data-act="tserve" style="margin-top:12px">🎾 Aufschlag wechseln</button>' : '<p class="footnote" style="text-align:center">Falsch getippt? Mit ↶ oben den letzten Punkt zurücknehmen.</p>'}` : ''}`;
}

/* Liste */
function listView(g) {
  return `<div class="player-row"><input class="text-in" id="list-in" placeholder="Neuer Eintrag…" maxlength="120" enterkeyhint="done"><button class="btn" data-act="item-add">＋</button></div>
  <div class="list" style="margin-top:12px">${g.items.map((it, i) => `<div class="item ${it.done ? 'done' : ''}">
      <button class="check" data-act="item-toggle" data-i="${i}" aria-label="Abhaken">${it.done ? '✓' : ''}</button>
      <span class="grow" data-act="item-toggle" data-i="${i}">${esc(it.text)}</span>
      <button class="icon-btn" data-act="item-del" data-i="${i}" aria-label="Löschen">✕</button></div>`).join('') || '<div class="empty">Noch keine Einträge.</div>'}</div>
  ${g.items.some(i => i.done) ? '<button class="btn block ghost" data-act="item-clear" style="margin-top:14px">Erledigte entfernen</button>' : ''}`;
}
function addItem(g, text) {
  text = (text || '').trim(); if (!text) return;
  snapshot(); g.items.push({ text, done: false }); touch(g); renderGame(g); document.getElementById('list-in').focus();
}

/* ---------- Sheets ---------- */
function openSheet(html) { $sheet.innerHTML = '<div class="grip"></div>' + html; $sheet.hidden = false; $back.hidden = false; }
function closeSheet() { $sheet.hidden = true; $back.hidden = true; $sheet.innerHTML = ''; $sheet.onclick = null; }
$back.addEventListener('click', closeSheet);

function numberEntry(g, ri, onlyP) {
  const editing = ri != null;
  const ps = onlyP != null ? [onlyP] : g.players.map((_, i) => i);
  const isP10 = g.kind === 'phase10';
  openSheet(`
    <h3>${editing ? `Runde ${ri + 1} bearbeiten` : `Runde ${g.rounds.length + 1}`}</h3>
    <p class="hint">${isP10 ? 'Strafpunkte eintragen und ✓ antippen, wer seine Phase geschafft hat.' : 'Leeres Feld = 0. Mit ± wird die Zahl negativ.'}</p>
    ${ps.map(p => {
      const v = editing ? g.rounds[ri][p] : null; const pp = pl(g, p);
      const neg = v != null && v < 0;
      const ph = editing ? !!g.phases[ri]?.[p] : false;
      return `<div class="entry-row">
        <div class="who">${avatar(pp, 'xs')}<span>${esc(pp.name)}</span>${isP10 ? `<small class="muted">Ph. ${Math.min(10, phaseOf(g, p) - (ph ? 1 : 0))}</small>` : ''}</div>
        <div class="num-box">
          ${isP10 ? `<button class="pm phase ${ph ? 'on' : ''}" data-ph="${p}" aria-label="Phase geschafft">✓</button>` : `<button class="pm ${neg ? 'on' : ''}" data-pm="${p}" aria-label="Vorzeichen">±</button>`}
          <input data-in="${p}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" value="${v != null ? Math.abs(v) : ''}" placeholder="0">
        </div></div>`;
    }).join('')}
    <div class="sheet-actions">
      ${editing ? '<button class="btn danger" data-sheet="delround">Runde löschen</button>' : ''}
      <button class="btn primary" data-sheet="saveround">Speichern</button>
    </div>`);
  const inputs = [...$sheet.querySelectorAll('[data-in]')];
  inputs.forEach((el, k) => el.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); inputs[k + 1] ? inputs[k + 1].focus() : $sheet.querySelector('[data-sheet="saveround"]').click(); }
  }));
  setTimeout(() => inputs[0]?.focus(), 60);
  $sheet.onclick = e => {
    const tg = e.target.closest('[data-pm],[data-ph]');
    if (tg) { tg.classList.toggle('on'); return; }
    const a = e.target.closest('[data-sheet]')?.dataset.sheet;
    if (a === 'saveround') {
      snapshot();
      const row = editing ? g.rounds[ri] : g.players.map(() => 0);
      const ph = editing ? (g.phases[ri] || g.players.map(() => false)) : g.players.map(() => false);
      inputs.forEach(el => {
        const p = +el.dataset.in;
        const n = parseInt(el.value.replace(/[^0-9]/g, ''), 10) || 0;
        const neg = $sheet.querySelector(`[data-pm="${p}"]`)?.classList.contains('on');
        row[p] = neg ? -n : n;
        if (isP10) ph[p] = $sheet.querySelector(`[data-ph="${p}"]`).classList.contains('on');
      });
      if (!editing) { g.rounds.push(row); g.phases.push(ph); } else g.phases[ri] = ph;
      touch(g); closeSheet(); vibrate(); renderGame(g);
      if (isComplete(g)) toast('🏆 Spiel beendet!');
    } else if (a === 'delround') {
      snapshot(); g.rounds.splice(ri, 1); g.phases.splice(ri, 1); touch(g); closeSheet(); renderGame(g); toast('Runde gelöscht');
    }
  };
}
function dicePicker(g, cid, p) {
  const c = DICE_CATS.find(x => x.id === cid);
  const cur = g.dice[cid]?.[p];
  openSheet(`
    <h3>${c.label} · ${esc(pl(g, p).name)}</h3><p class="hint">${c.hint}</p>
    <div class="opt-grid">${c.opts.map(o => `<button class="${cur === o ? 'cur' : ''}" data-v="${o}">${o}</button>`).join('')}</div>
    <div class="sheet-actions">
      <button class="btn ${cur === 0 ? 'primary' : ''}" data-v="0">Streichen (0)</button>
      ${cur != null ? '<button class="btn danger" data-v="clear">Leeren</button>' : ''}
    </div>`);
  $sheet.onclick = e => {
    const b = e.target.closest('[data-v]'); if (!b) return;
    snapshot();
    g.dice[cid] = g.dice[cid] || [];
    g.dice[cid][p] = b.dataset.v === 'clear' ? null : +b.dataset.v;
    touch(g); closeSheet(); vibrate(); renderGame(g);
    if (isComplete(g)) toast('🏆 Spiel beendet!');
  };
}
function counterSet(g, p) {
  openSheet(`<h3>${esc(pl(g, p).name)}</h3><p class="hint">Neuen Wert eingeben.</p>
    <div class="field"><input class="text-in big-in" id="cs" type="text" inputmode="numeric" value="${g.counts[p]}"></div>
    <div class="sheet-actions"><button class="btn" data-c="neg">± Vorzeichen</button><button class="btn primary" data-c="ok">Übernehmen</button></div>`);
  const i = document.getElementById('cs'); i.focus(); i.select();
  $sheet.onclick = e => {
    const a = e.target.closest('[data-c]')?.dataset.c;
    if (a === 'neg') i.value = i.value.startsWith('-') ? i.value.slice(1) : '-' + i.value;
    if (a === 'ok') { snapshot(); g.counts[p] = parseInt(i.value, 10) || 0; touch(g); closeSheet(); renderGame(g); }
  };
}
function resultText(g) {
  if (g.kind === 'tennis') {
    const st = tennisState(g), nm = sideNames(g);
    return `${getTpl(g.tpl).emoji} ${g.name} · ${fmtDate(g.updated)}\n${nm[0]} vs. ${nm[1]}\n` +
      st.sets.map(x => x.g[0] + x.g[1] ? `${x.g[0]}:${x.g[1]}${x.tb ? ` (${Math.min(...x.tb)})` : ''}` : `${x.tb[0]}:${x.tb[1]} (MTB)`).join(', ') +
      (st.winner != null ? `\n🏆 ${nm[st.winner]}` : '');
  }
  const { t, rank } = ranking(g);
  const tp = getTpl(g.tpl);
  const lines = g.players.map((_, i) => i).sort((a, b) => rank[a] - rank[b])
    .map(i => `${rank[i] === 1 ? '🏆' : rank[i] + '.'} ${pl(g, i).name}: ${t[i]}${g.kind === 'phase10' ? ` (Phase ${Math.min(10, phaseOf(g, i))})` : ''}`);
  return `${tp.emoji} ${g.name} · ${fmtDate(g.updated)}\n${lines.join('\n')}`;
}
async function shareResult(g) {
  const text = g.kind === 'list' ? `${g.name}\n` + g.items.map(i => (i.done ? '✓ ' : '• ') + i.text).join('\n') : resultText(g);
  try { if (navigator.share) { await navigator.share({ title: g.name, text }); return; } }
  catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Ergebnis kopiert'); } catch (e) { toast('Teilen nicht möglich'); }
}
function gameMenu(g) {
  const t = getTpl(g.tpl);
  openSheet(`
    <h3>${esc(g.name)}</h3>
    <button class="menu-item" data-m="rules">📖 Regeln nachschlagen</button>
    <button class="menu-item" data-m="timer">⏱ Timer${t.timer ? '' : (g.timerOn ? ' ausblenden' : ' einblenden')}</button>
    <button class="menu-item" data-m="wake">${db.settings.wake ? '🔆 Bildschirm bleibt an: AN' : '🌙 Bildschirm bleibt an: AUS'}</button>
    <button class="menu-item" data-m="share">📤 Ergebnis teilen</button>
    ${g.kind !== 'list' ? '<button class="menu-item" data-m="rematch">🔁 Revanche mit denselben Leuten</button>' : ''}
    <button class="menu-item" data-m="rename">✏️ Umbenennen</button>
    ${g.kind !== 'list' ? `<button class="menu-item" data-m="finish">${g.finished ? '▶️ Spiel fortsetzen' : '🏁 Spiel jetzt beenden'}</button>` : ''}
    <button class="menu-item danger" data-m="delete">🗑️ Spiel löschen</button>`);
  $sheet.onclick = e => {
    const m = e.target.closest('[data-m]')?.dataset.m; if (!m) return;
    if (m === 'rules') tplSheet(g.tpl, false);
    else if (m === 'timer') {
      if (t.timer) return timerSheet();
      g.timerOn = !g.timerOn; touch(g); closeSheet(); renderGame(g); if (g.timerOn) timerSheet();
    } else if (m === 'wake') {
      db.settings.wake = !db.settings.wake; save(); setWake(db.settings.wake); closeSheet();
      toast(db.settings.wake ? ('wakeLock' in navigator ? 'Bildschirm bleibt an' : 'Dein Browser unterstützt das leider nicht') : 'Bildschirm darf ausgehen');
    } else if (m === 'share') { closeSheet(); shareResult(g); }
    else if (m === 'rematch') { closeSheet(); rematch(g); }
    else if (m === 'rename') {
      openSheet(`<h3>Umbenennen</h3><div class="field"><input class="text-in" id="rn" value="${esc(g.name)}" maxlength="40"></div>
        <div class="sheet-actions"><button class="btn primary" data-ok>Speichern</button></div>`);
      const rn = document.getElementById('rn'); rn.focus(); rn.select();
      $sheet.onclick = ev => { if (ev.target.closest('[data-ok]')) { g.name = rn.value.trim() || g.name; touch(g); closeSheet(); renderGame(g); } };
    } else if (m === 'finish') { g.finished = !g.finished; touch(g); closeSheet(); renderGame(g); }
    else if (m === 'delete') {
      openSheet(`<h3>Spiel löschen?</h3><p class="hint">„${esc(g.name)}“ wird entfernt.</p>
        <div class="sheet-actions"><button class="btn" data-no>Abbrechen</button><button class="btn danger" data-yes>Löschen</button></div>`);
      $sheet.onclick = ev => {
        if (ev.target.closest('[data-no]')) closeSheet();
        if (ev.target.closest('[data-yes]')) { snapshot(); db.games = db.games.filter(x => x.id !== g.id); markDeleted(g.id); save(); go('verlauf'); toast('Gelöscht (↶ im Spiel macht es rückgängig)'); }
      };
    }
  };
}

/* ---------- Klicks ---------- */
$app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const d = b.dataset, act = d.act;
  const g = getGame(location.hash.split('/')[2]);
  switch (act) {
    case 'tab': go(d.tab); break;
    case 'back-home': go(g && g.tournament && getTournament(g.tournament) ? 'turnier/' + g.tournament : 'spiele'); break;
    case 'tournaments': go('turnier'); break;
    case 'friends': go('freunde'); break;
    case 'back-games': cdraft = null; draft = null; go('spiele'); break;
    case 'tpl': { const t = getTpl(d.tpl); if (t.online) go('online/' + t.id); else { startDraft(t.id); go('neu/' + t.id); } break; }
    case 'info': tplSheet(d.tpl || (g && g.tpl), false); break;
    case 'fav': toggleFav(d.tpl); renderHomeIfVisible(); break;
    case 'join': joinSheet(); break;
    case 'open': go('spiel/' + d.id); break;
    case 'rules': tplSheet(draft.tpl, false); break;
    case 'player-new': playerSheet(null); break;
    case 'player-edit': playerSheet(d.id); break;
    case 'custom-new': cdraft = null; go('eigenes'); break;
    // Neues Spiel
    case 'pick': syncDraft(); draft.pids.push(d.id); renderNew(); break;
    case 'add': addNewPlayer(document.getElementById('new-player').value); break;
    case 'rm': syncDraft(); draft.pids.splice(+d.i, 1); renderNew(); break;
    case 'up': syncDraft(); if (+d.i > 0) { const [p] = draft.pids.splice(+d.i, 1); draft.pids.splice(+d.i - 1, 0, p); } renderNew(); break;
    case 'low': syncDraft(); draft.opts.lowWins = d.v === '1'; renderNew(); break;
    case 'dstart': syncDraft(); draft.opts.start = +d.v; renderNew(); break;
    case 'bestof': syncDraft(); draft.opts.bestOf = +d.v; renderNew(); break;
    case 'tpoint': if (isComplete(g)) break; snapshot(); g.pts.push(+d.s); touch(g); vibrate(); renderGame(g); { const st = tennisState(g); if (st.winner != null) toast('🏆 Match gewonnen!'); else if (!st.games[0] && !st.games[1] && !st.pts[0] && !st.pts[1] && st.sets.length) toast('Satz!'); } break;
    case 'tserve': if (g.pts.length) break; g.firstServer = 1 - (g.firstServer || 0); touch(g); renderGame(g); break;
    case 'start': startGame(); break;
    // Eigenes Spiel
    case 'c-emoji': syncCustom(); cdraft.emoji = d.e; renderCustomEditor(cdraft.id); break;
    case 'c-kind': syncCustom(); cdraft.kind = d.k; renderCustomEditor(cdraft.id); break;
    case 'c-low': syncCustom(); cdraft.opts.lowWins = d.v === '1'; renderCustomEditor(cdraft.id); break;
    case 'c-save': saveCustom(); break;
    case 'c-del': db.custom = db.custom.filter(c => c.id !== cdraft.id); markDeleted(cdraft.id); save(); cdraft = null; go('spiele'); toast('Spiel entfernt'); break;
    // Im Spiel
    case 'round': g.kind === 'scopa' ? scopaEntry(g) : numberEntry(g); break;
    case 'cell': g.kind === 'scopa' ? scopaEntry(g, +d.r) : numberEntry(g, +d.r, +d.p); break;
    case 'scopa-help': scopaHelp(); break;
    case 'dice': dicePicker(g, d.c, +d.p); break;
    case 'step': g.step = +d.v; touch(g); renderGame(g); break;
    case 'cinc': snapshot(); g.counts[+d.p] += (+d.d) * (g.step || 1); touch(g); vibrate(8); renderGame(g); break;
    case 'cset': counterSet(g, +d.p); break;
    case 'dart': dartThrow(g, document.getElementById('dart-in')?.value); break;
    case 'dquick': dartThrow(g, d.v); break;
    case 'wiz-bids': wizardSheet(g, g.wiz.length, 'bids'); break;
    case 'wiz-tricks': wizardSheet(g, g.wiz.length - 1, 'tricks'); break;
    case 'wiz-rebid': wizardSheet(g, +d.r, 'bids'); break;
    case 'wiz-edit': wizardSheet(g, +d.r, 'tricks'); break;
    case 'item-add': addItem(g, document.getElementById('list-in').value); break;
    case 'item-toggle': snapshot(); g.items[+d.i].done = !g.items[+d.i].done; touch(g); renderGame(g); break;
    case 'item-del': snapshot(); g.items.splice(+d.i, 1); touch(g); renderGame(g); break;
    case 'item-clear': snapshot(); g.items = g.items.filter(i => !i.done); touch(g); renderGame(g); break;
    case 'timer': timerSheet(); break;
    case 'menu': gameMenu(g); break;
    case 'undo': undo(); break;
    case 'rematch': rematch(g); break;
    case 'share': shareResult(g); break;
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'dart-in') { e.preventDefault(); dartThrow(getGame(location.hash.split('/')[2]), e.target.value); }
});

/* ---------- Start ---------- */
save();
// Erst starten, wenn alle Skripte (Turnier, Mehrspieler, Konto) geladen sind
document.addEventListener('DOMContentLoaded', route);
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* z. B. in der Vorschau */ } });
}
