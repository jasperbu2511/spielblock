'use strict';
/* Turniermodus: mehrere Partien, Platzierungen geben Turnierpunkte, Gesamtsieger. */

const T_SCHEMES = {
  rank: { label: 'Platzpunkte', hint: '1. Platz = Anzahl Spieler, letzter Platz = 1 Punkt' },
  f1: { label: '10 · 6 · 4 · 3 · 2 · 1', hint: 'Wie im Motorsport, ab Platz 7 keine Punkte', table: [10, 6, 4, 3, 2, 1] },
  win: { label: 'Nur Siege', hint: 'Sieg = 1 Punkt, sonst 0' },
  custom: { label: 'Eigene', hint: 'Punkte pro Platz selbst festlegen' },
};
const getTournament = id => (db.tournaments || []).find(t => t.id === id);
let tdraft = null;

/* ---------- Wertung ---------- */
function tPointsFor(T, rank, n) {
  switch (T.scheme) {
    case 'f1': return T_SCHEMES.f1.table[rank - 1] || 0;
    case 'win': return rank === 1 ? 1 : 0;
    case 'custom': return T.table[rank - 1] || 0;
    default: return n - rank + 1;
  }
}
// Turnierpunkte pro Spieler-ID für eine beendete Partie
function tMatchPoints(T, g) {
  const out = {};
  if (!g || !isComplete(g)) return out;
  const { rank } = ranking(g);
  g.players.forEach((p, i) => { out[p.pid] = tPointsFor(T, rank[i], g.players.length); });
  return out;
}
function tStandings(T) {
  const rows = T.pids.map(pid => ({ pid, pts: 0, wins: 0, played: 0 }));
  const by = Object.fromEntries(rows.map(r => [r.pid, r]));
  for (const m of T.matches) {
    const g = getGame(m.gid);
    if (!g || !isComplete(g)) continue;
    const pts = tMatchPoints(T, g), w = winnerIdx(g).map(i => g.players[i].pid);
    for (const [pid, v] of Object.entries(pts)) {
      const r = by[pid]; if (!r) continue;
      r.pts += v; r.played++; if (w.includes(pid)) r.wins++;
    }
  }
  rows.sort((a, b) => b.pts - a.pts || b.wins - a.wins);
  rows.forEach((r, k) => { r.rank = k && rows[k - 1].pts === r.pts && rows[k - 1].wins === r.wins ? rows[k - 1].rank : k + 1; });
  return rows;
}
const tMatchState = m => { const g = getGame(m.gid); return !g ? 'open' : isComplete(g) ? 'done' : 'live'; };
function tIsDone(T) { return T.finished || (T.matches.length > 0 && T.matches.every(m => tMatchState(m) === 'done')); }
function tPlayerName(pid) { return getPlayer(pid)?.name || 'Unbekannt'; }

/* ---------- Routing (von app.js aufgerufen) ---------- */
function tournamentRoute(h) {
  if (h[0] !== 'turnier') return false;
  setWake(false);
  if (h[1] === 'neu') { if (!tdraft) tStartDraft(); renderTDraft(); return true; }
  if (h[1] && getTournament(h[1])) { renderTournament(getTournament(h[1])); return true; }
  renderTournamentList(); return true;
}

/* ---------- Übersicht ---------- */
function tCard(T) {
  const done = tIsDone(T), st = tStandings(T);
  const played = T.matches.filter(m => tMatchState(m) === 'done').length;
  const lead = st.filter(r => r.rank === 1 && r.played).map(r => tPlayerName(r.pid)).join(' & ');
  return `<button class="row-card" data-tact="open" data-id="${T.id}">
    <span class="tile-emoji">🏆</span>
    <span class="grow"><div class="title">${esc(T.name)}</div>
      <div class="sub">${played}/${T.matches.length} Partien · ${T.pids.map(tPlayerName).map(esc).join(', ')}</div>
      <div class="sub">${fmtDate(T.updated)}${lead ? (done ? ' · 🏆 ' : ' · vorne: ') + esc(lead) : ''}</div></span>
    <span class="badge ${done ? '' : 'live'}">${done ? 'fertig' : 'läuft'}</span>
  </button>`;
}
function renderTournamentList() {
  const ts = [...(db.tournaments || [])].sort((a, b) => b.updated - a.updated);
  const run = ts.filter(T => !tIsDone(T)), fin = ts.filter(tIsDone);
  $app.innerHTML = `<header class="topbar"><button class="icon-btn" data-act="back-home" aria-label="Zurück">←</button><h1>🏆 Turniere</h1>
    <button class="icon-btn" data-tact="new" aria-label="Neues Turnier">＋</button></header>
    <main>
      <p class="footnote">Mehrere Partien hintereinander. Jede Platzierung bringt Turnierpunkte, am Ende gibt es eine Gesamtwertung.</p>
      <button class="btn primary block" data-tact="new">＋ Neues Turnier</button>
      ${run.length ? `<h2>Laufend</h2><div class="list">${run.map(tCard).join('')}</div>` : ''}
      ${fin.length ? `<h2>Beendet</h2><div class="list">${fin.map(tCard).join('')}</div>` : ''}
      ${!ts.length ? '<div class="empty">Noch keine Turniere.</div>' : ''}
    </main>`;
}

/* ---------- Turnier anlegen ---------- */
function tStartDraft(from) {
  tdraft = {
    name: from ? from.name + ' (Revanche)' : 'Spieleabend ' + new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }),
    pids: from ? [...from.pids] : [], matches: from ? from.matches.map(m => m.tpl) : [],
    scheme: from ? from.scheme : 'rank', table: from ? [...(from.table || [])] : [3, 2, 1],
  };
}
const tPlayable = t => !t.online && !t.noPlayers && t.kind !== 'list';
function tSyncDraft() {
  const n = document.getElementById('t-name'); if (n) tdraft.name = n.value;
  const tb = document.getElementById('t-table');
  if (tb) tdraft.table = tb.value.split(/[^\d-]+/).map(x => parseInt(x, 10)).filter(x => !isNaN(x));
}
function renderTDraft() {
  const sel = tdraft.pids.map(getPlayer).filter(Boolean);
  const rest = db.players.filter(p => !tdraft.pids.includes(p.id));
  const n = sel.length;
  $app.innerHTML = `<header class="topbar"><button class="icon-btn" data-tact="back-list" aria-label="Zurück">←</button><h1>Neues Turnier</h1><span class="icon-btn"></span></header>
  <main>
    <div class="field"><label>Name des Turniers</label><input class="text-in" id="t-name" value="${esc(tdraft.name)}" maxlength="40"></div>
    <div class="field"><label>Teilnehmende</label>
      <div class="list">${sel.map((p, i) => `<div class="player-row card">${avatar(p)}<span class="grow">${esc(p.name)}</span>
        <button class="icon-btn" data-tact="prm" data-i="${i}" aria-label="Entfernen">✕</button></div>`).join('') || '<div class="empty small">Noch niemand ausgewählt.</div>'}</div>
      ${rest.length ? `<label style="margin-top:12px">Antippen zum Hinzufügen</label><div class="chips">${rest.map(p => `<button class="chip person" data-tact="ppick" data-id="${p.id}">${avatar(p, 'xs')}${esc(p.name)}</button>`).join('')}</div>` : ''}
      <div class="player-row" style="margin-top:10px"><input class="text-in" id="t-new-player" placeholder="Neuer Spieler…" maxlength="20" enterkeyhint="done">
        <button class="btn" data-tact="padd">＋</button></div>
    </div>
    <div class="field"><label>Partien · in dieser Reihenfolge</label>
      <div class="list">${tdraft.matches.map((id, i) => {
        const t = getTpl(id), err = n ? playerCheck(t, n) : '';
        return `<div class="player-row card"><span class="rank-no">${i + 1}</span><span class="tile-emoji">${esc(t.emoji)}</span>
          <span class="grow">${esc(t.name)}${err ? `<div class="sub warn">⚠️ ${esc(err)}</div>` : ''}</span>
          <button class="icon-btn" data-tact="mup" data-i="${i}" aria-label="Nach oben">↑</button>
          <button class="icon-btn" data-tact="mrm" data-i="${i}" aria-label="Entfernen">✕</button></div>`;
      }).join('') || '<div class="empty small">Noch keine Partie. Füge Spiele hinzu, gleiche Spiele auch mehrfach.</div>'}</div>
      <button class="btn block" data-tact="madd" style="margin-top:10px">＋ Spiel hinzufügen</button>
    </div>
    <div class="field"><label>Turnierpunkte pro Platzierung</label>
      <div class="chips">${Object.entries(T_SCHEMES).map(([k, s]) => `<button class="chip ${tdraft.scheme === k ? 'on' : ''}" data-tact="scheme" data-k="${k}">${esc(s.label)}</button>`).join('')}</div>
      <p class="footnote">${esc(T_SCHEMES[tdraft.scheme].hint)}${tdraft.scheme === 'rank' && n ? ` · hier: ${Array.from({ length: n }, (_, i) => n - i).join(' · ')}` : ''}. Gleichstand teilt den Platz.</p>
      ${tdraft.scheme === 'custom' ? `<input class="text-in" id="t-table" inputmode="numeric" placeholder="z. B. 10, 6, 4, 2" value="${esc(tdraft.table.join(', '))}">` : ''}
    </div>
  </main>
  <div class="fab-bar"><button class="btn primary" data-tact="create">Turnier starten</button></div>`;
  const np = document.getElementById('t-new-player');
  np.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tAddPlayer(np.value); } });
}
function tAddPlayer(name) {
  tSyncDraft();
  name = (name || '').trim(); if (!name) return;
  let p = db.players.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!p) {
    const used = db.players.map(x => x.color);
    p = { id: uid(), name, color: COLORS.find(c => !used.includes(c)) || COLORS[db.players.length % COLORS.length], photo: null };
    db.players.push(p); save();
  }
  if (!tdraft.pids.includes(p.id)) tdraft.pids.push(p.id);
  renderTDraft(); document.getElementById('t-new-player')?.focus();
}
function tPickGames(onPick) {
  const tpls = allTemplates().filter(tPlayable);
  let count = 1;
  const draw = () => openSheet(`<h3>Spiel hinzufügen</h3>
    <div class="field"><label>Wie oft?</label><div class="seg">${[1, 2, 3, 4, 5].map(c => `<button class="${count === c ? 'on' : ''}" data-tp="count" data-c="${c}">${c}×</button>`).join('')}</div></div>
    <div class="grid">${tpls.map(t => `<button class="tile" data-tp="pick" data-tpl="${esc(t.id)}"><span class="emoji">${esc(t.emoji)}</span><b>${esc(t.name)}</b></button>`).join('')}</div>`);
  draw();
  $sheet.onclick = e => {
    const b = e.target.closest('[data-tp]'); if (!b) return;
    if (b.dataset.tp === 'count') { count = +b.dataset.c; draw(); }
    else { closeSheet(); onPick(b.dataset.tpl, count); }
  };
}
function tCreate() {
  tSyncDraft();
  const d = tdraft, n = d.pids.length;
  if (n < 2) return toast('Ein Turnier braucht mindestens 2 Personen');
  if (!d.matches.length) return toast('Füge mindestens eine Partie hinzu');
  const bad = d.matches.map(getTpl).find(t => playerCheck(t, n));
  if (bad) return toast(playerCheck(bad, n));
  if (d.scheme === 'custom' && !d.table.length) return toast('Trage Punkte pro Platz ein, z. B. 10, 6, 4');
  const T = {
    id: uid(), name: d.name.trim() || 'Turnier', pids: [...d.pids], scheme: d.scheme, table: d.scheme === 'custom' ? d.table : [],
    matches: d.matches.map(tpl => ({ id: uid(), tpl, gid: null })), created: Date.now(), updated: Date.now(), finished: false,
  };
  db.tournaments.push(T); save(); tdraft = null;
  history.replaceState(null, '', '#/turnier/' + T.id); route();
}

/* ---------- Turnier-Ansicht ---------- */
function renderTournament(T) {
  const st = tStandings(T), done = tIsDone(T);
  const next = T.matches.findIndex(m => tMatchState(m) !== 'done');
  const winners = st.filter(r => r.rank === 1).map(r => tPlayerName(r.pid));
  const maxP = Math.max(1, ...st.map(r => r.pts));
  $app.innerHTML = `<header class="topbar"><button class="icon-btn" data-tact="back-list" aria-label="Zurück">←</button>
    <h1>🏆 ${esc(T.name)}</h1><button class="icon-btn" data-tact="menu" aria-label="Menü">⋯</button></header>
  <main>
    ${done ? `<div class="winner-banner"><div>🏆 Gesamtsieg: <b>${esc(winners.join(' & '))}</b></div>
      <div class="banner-actions"><button class="btn primary" data-tact="again">🔁 Neues Turnier, gleiche Runde</button><button class="btn" data-tact="share">📤 Teilen</button></div></div>` : ''}
    <h2>Gesamtwertung · ${T.scheme === 'custom' ? 'Punkte ' + T.table.join(' · ') : esc(T_SCHEMES[T.scheme].label)}</h2>
    <div class="list">${st.map(r => {
      const p = getPlayer(r.pid) || { name: 'Unbekannt', color: '#888' };
      return `<div class="row-card"><span class="rank-no">${r.rank}</span>${avatar(p, 'lg')}
        <span class="grow"><div class="title">${r.rank === 1 && r.played ? '👑 ' : ''}${esc(p.name)}</div>
          <div class="bar-track"><span style="width:${100 * r.pts / maxP}%;background:${p.color}"></span></div>
          <div class="sub">${r.wins} ${r.wins === 1 ? 'Sieg' : 'Siege'} · ${r.played} ${r.played === 1 ? 'Partie' : 'Partien'}</div></span>
        <span class="t-pts">${r.pts}<small>Pkt</small></span></div>`;
    }).join('')}</div>
    <h2>Partien</h2>
    <div class="list">${T.matches.map((m, i) => tMatchCard(T, m, i, i === next && !done)).join('')}</div>
    ${done ? '' : '<button class="btn block ghost" data-tact="tmadd" style="margin-top:12px">＋ Partie hinzufügen</button>'}
  </main>
  ${!done && next >= 0 ? `<div class="fab-bar"><button class="btn primary" data-tact="play" data-i="${next}">${tMatchState(T.matches[next]) === 'live' ? '▶️ Partie fortsetzen' : `▶️ Partie ${next + 1} starten`}</button></div>` : ''}`;
}
function tMatchCard(T, m, i, isNext) {
  const t = getTpl(m.tpl), g = getGame(m.gid), s = tMatchState(m);
  let sub = 'noch nicht gespielt';
  if (s === 'live') sub = 'läuft gerade';
  if (s === 'done') {
    const pts = tMatchPoints(T, g);
    sub = Object.entries(pts).sort((a, b) => b[1] - a[1]).map(([pid, v], k) => `${k ? '' : '🏆 '}${esc(tPlayerName(pid))} +${v}`).join(' · ');
  }
  return `<button class="row-card ${isNext ? 't-next' : ''}" data-tact="play" data-i="${i}">
    <span class="rank-no">${i + 1}</span><span class="tile-emoji">${esc(t.emoji)}</span>
    <span class="grow"><div class="title">${esc(t.name)}</div><div class="sub">${sub}</div></span>
    <span class="badge ${s === 'live' ? 'live' : ''}">${s === 'done' ? 'fertig' : s === 'live' ? 'läuft' : 'offen'}</span>
  </button>`;
}
function tPlay(T, i) {
  const m = T.matches[i];
  if (getGame(m.gid)) return go('spiel/' + m.gid);
  const t = getTpl(m.tpl), pids = T.pids.filter(getPlayer);
  const err = playerCheck(t, pids.length); if (err) return toast(err);
  // Startreihenfolge pro Partie weiterdrehen, damit nicht immer dieselbe Person beginnt
  const k = i % pids.length, order = [...pids.slice(k), ...pids.slice(0, k)];
  const g = createGame(t.id, `${t.name} · Partie ${i + 1}`, { ...t.opts }, t.sides ? pids : order);
  g.tournament = T.id; m.gid = g.id; T.updated = Date.now(); save();
  go('spiel/' + g.id);
}
function tResultText(T) {
  const st = tStandings(T);
  return `🏆 ${T.name} · ${fmtDate(T.updated)}\n` + st.map(r => `${r.rank === 1 ? '🏆' : r.rank + '.'} ${tPlayerName(r.pid)}: ${r.pts} Pkt (${r.wins} ${r.wins === 1 ? 'Sieg' : 'Siege'})`).join('\n') +
    '\n\nPartien: ' + T.matches.map(m => getTpl(m.tpl).name).join(', ');
}
function tMenu(T) {
  openSheet(`<h3>${esc(T.name)}</h3>
    <button class="menu-item" data-tm="share">📤 Ergebnis teilen</button>
    <button class="menu-item" data-tm="rename">✏️ Umbenennen</button>
    <button class="menu-item" data-tm="finish">${T.finished ? '▶️ Turnier fortsetzen' : '🏁 Turnier jetzt beenden'}</button>
    <button class="menu-item danger" data-tm="delete">🗑️ Turnier löschen</button>`);
  $sheet.onclick = e => {
    const m = e.target.closest('[data-tm]')?.dataset.tm; if (!m) return;
    if (m === 'share') { closeSheet(); tShare(T); }
    if (m === 'finish') { T.finished = !T.finished; T.updated = Date.now(); save(); closeSheet(); renderTournament(T); }
    if (m === 'rename') {
      openSheet(`<h3>Umbenennen</h3><div class="field"><input class="text-in" id="rn" value="${esc(T.name)}" maxlength="40"></div>
        <div class="sheet-actions"><button class="btn primary" data-ok>Speichern</button></div>`);
      const rn = document.getElementById('rn'); rn.focus(); rn.select();
      $sheet.onclick = ev => { if (ev.target.closest('[data-ok]')) { T.name = rn.value.trim() || T.name; T.updated = Date.now(); save(); closeSheet(); renderTournament(T); } };
    }
    if (m === 'delete') {
      openSheet(`<h3>Turnier löschen?</h3><p class="hint">„${esc(T.name)}“ wird entfernt. Die gespielten Partien bleiben im Verlauf.</p>
        <div class="sheet-actions"><button class="btn" data-no>Abbrechen</button><button class="btn danger" data-yes>Löschen</button></div>`);
      $sheet.onclick = ev => {
        if (ev.target.closest('[data-no]')) closeSheet();
        if (ev.target.closest('[data-yes]')) {
          db.tournaments = db.tournaments.filter(x => x.id !== T.id); markDeleted(T.id);
          for (const g of db.games) if (g.tournament === T.id) delete g.tournament;
          save(); go('turnier'); toast('Turnier gelöscht');
        }
      };
    }
  };
}
async function tShare(T) {
  const text = tResultText(T);
  try { if (navigator.share) { await navigator.share({ title: T.name, text }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(text); toast('Ergebnis kopiert'); } catch (e) { toast('Teilen nicht möglich'); }
}

/* ---------- Klicks ---------- */
$app.addEventListener('click', e => {
  const b = e.target.closest('[data-tact]'); if (!b) return;
  const d = b.dataset, a = d.tact;
  const T = getTournament(location.hash.split('/')[2]);
  switch (a) {
    case 'new': tStartDraft(); go('turnier/neu'); break;
    case 'open': go('turnier/' + d.id); break;
    case 'back-list': tdraft = null; go('turnier'); break;
    case 'ppick': tSyncDraft(); tdraft.pids.push(d.id); renderTDraft(); break;
    case 'prm': tSyncDraft(); tdraft.pids.splice(+d.i, 1); renderTDraft(); break;
    case 'padd': tAddPlayer(document.getElementById('t-new-player').value); break;
    case 'madd': tSyncDraft(); tPickGames((id, c) => { for (let k = 0; k < c; k++) tdraft.matches.push(id); renderTDraft(); }); break;
    case 'mrm': tSyncDraft(); tdraft.matches.splice(+d.i, 1); renderTDraft(); break;
    case 'mup': tSyncDraft(); if (+d.i > 0) { const [x] = tdraft.matches.splice(+d.i, 1); tdraft.matches.splice(+d.i - 1, 0, x); } renderTDraft(); break;
    case 'scheme': tSyncDraft(); tdraft.scheme = d.k; renderTDraft(); break;
    case 'create': tCreate(); break;
    case 'play': if (T) tPlay(T, +d.i); break;
    case 'tmadd': if (T) tPickGames((id, c) => {
      const err = playerCheck(getTpl(id), T.pids.length); if (err) return toast(err);
      for (let k = 0; k < c; k++) T.matches.push({ id: uid(), tpl: id, gid: null });
      T.updated = Date.now(); save(); renderTournament(T);
    }); break;
    case 'menu': if (T) tMenu(T); break;
    case 'share': if (T) tShare(T); break;
    case 'again': if (T) { tStartDraft(T); go('turnier/neu'); } break;
  }
});
