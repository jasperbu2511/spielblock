'use strict';
/* Einstellungen: Version, Neuigkeiten, Daten sichern und übertragen. */

const APP_VERSION = '0.1.0';
const CHANGES = [
  ['0.1.0', 'Dezember 2026', [
    'Turniermodus: mehrere Partien, Turnierpunkte pro Platzierung, Gesamtsieger',
    'Konto mit Sync über den eigenen Server: Daten bleiben bei Updates und Gerätewechsel erhalten',
    'Freunde per Code: Statistiken sehen, gemeinsame Spiele landen bei allen im Verlauf',
    'Daten sichern und auf ein anderes Gerät oder eine neue Adresse übertragen',
    'Versionsnummer und „Was ist neu“ in den Einstellungen',
  ]],
];

async function allPhotos() {
  try {
    const d = await idb();
    return await new Promise(res => {
      const out = {}, cur = d.transaction('photos').objectStore('photos').openCursor();
      cur.onsuccess = () => { const c = cur.result; if (c) { out[c.key] = c.value; c.continue(); } else res(out); };
      cur.onerror = () => res(out);
    });
  } catch (e) { return {}; }
}
async function exportData(withPhotos) {
  const data = { app: 'spielblock', version: APP_VERSION, exported: Date.now(), db, photos: withPhotos ? await allPhotos() : {} };
  const name = `spielblock-sicherung-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Spielblock-Sicherung' }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast('Sicherung gespeichert');
}
// Zwei Datenstände vereinen: gleiche IDs → neuerer Eintrag gewinnt
function mergeDb(cur, inc) {
  const byId = (a, b) => {
    const m = new Map(a.map(x => [x.id, x]));
    for (const x of b || []) { const o = m.get(x.id); if (!o || (x.updated || 0) > (o.updated || 0)) m.set(x.id, x); }
    return [...m.values()];
  };
  const deleted = { ...(inc.deleted || {}), ...(cur.deleted || {}) };
  const cut = Date.now() - 180 * 864e5; // Löschvermerke nach 180 Tagen vergessen
  for (const [k, t] of Object.entries(deleted)) if (t < cut) delete deleted[k];
  const alive = list => list.filter(x => !deleted[x.id]);
  return {
    ...cur, deleted,
    games: alive(byId(cur.games, inc.games)), players: alive(byId(cur.players, inc.players)), custom: alive(byId(cur.custom, inc.custom)),
    tournaments: alive(byId(cur.tournaments || [], inc.tournaments)), favs: [...new Set([...cur.favs, ...(inc.favs || [])])],
  };
}
async function importData(file, mode) {
  let data;
  try { data = JSON.parse(await file.text()); } catch (e) { return toast('Die Datei ist keine Spielblock-Sicherung'); }
  if (!data || data.app !== 'spielblock' || !data.db || !Array.isArray(data.db.games)) return toast('Die Datei ist keine Spielblock-Sicherung');
  snapshot();
  const inc = { tournaments: [], favs: [], custom: [], players: [], ...data.db };
  localStorage.setItem(STORE_KEY, JSON.stringify(mode === 'replace' ? { ...inc, settings: db.settings } : mergeDb(db, inc)));
  db = load(); save();
  for (const [id, list] of Object.entries(data.photos || {})) {
    const have = mode === 'replace' ? [] : await photosGet(id);
    await photosSet(id, [...have, ...list.filter(x => !have.includes(x))]);
  }
  closeSheet(); go('verlauf'); route();
  toast(`${data.db.games.length} Spiele und ${(data.db.players || []).length} Spieler übernommen`);
}

function settingsSheet() {
  openSheet(`<h3>⚙️ Einstellungen</h3>
    <div class="stat-row"><div><b>${APP_VERSION}</b><small>Version</small></div><div><b>${db.games.length}</b><small>Spiele</small></div><div><b>${db.players.length}</b><small>Spieler</small></div></div>
    <button class="menu-item" data-s="news">✨ Was ist neu</button>
    ${typeof accountSettingsHtml === 'function' ? accountSettingsHtml() : ''}
    <h4>Daten sichern und übertragen</h4>
    <p class="hint">Deine Daten liegen nur auf diesem Gerät. Mit einer Sicherung kannst du sie auf ein anderes Handy oder eine neue App-Adresse mitnehmen.</p>
    <button class="menu-item" data-s="export">📦 Sicherung erstellen</button>
    <button class="menu-item" data-s="export-photos">🖼️ Sicherung mit Anleitungsfotos (größer)</button>
    <label class="menu-item">📥 Sicherung einspielen<input type="file" accept="application/json,.json" id="imp-in" hidden></label>
    <button class="menu-item" data-s="wake">${db.settings.wake ? '🔆 Bildschirm bleibt im Spiel an: AN' : '🌙 Bildschirm bleibt im Spiel an: AUS'}</button>`);
  document.getElementById('imp-in').addEventListener('change', e => {
    const f = e.target.files[0]; if (!f) return;
    openSheet(`<h3>Sicherung einspielen</h3><p class="hint">„${esc(f.name)}“</p>
      <button class="menu-item" data-i="merge">➕ Zusammenführen<br><small class="muted">Vorhandenes bleibt, Neues kommt dazu</small></button>
      <button class="menu-item danger" data-i="replace">♻️ Ersetzen<br><small class="muted">Alles auf diesem Gerät wird durch die Sicherung ersetzt</small></button>`);
    $sheet.onclick = ev => { const m = ev.target.closest('[data-i]')?.dataset.i; if (m) importData(f, m); };
  });
  $sheet.onclick = e => {
    const s = e.target.closest('[data-s]')?.dataset.s; if (!s) return;
    if (s === 'news') newsSheet();
    if (s === 'export') exportData(false);
    if (s === 'export-photos') exportData(true);
    if (s === 'wake') { db.settings.wake = !db.settings.wake; save(); settingsSheet(); }
  };
}
function newsSheet() {
  openSheet(`<h3>✨ Was ist neu</h3>${CHANGES.map(([v, d, items]) => `<h4>Version ${v} <small class="muted">· ${d}</small></h4>
    <ul class="rules">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}
    <p class="footnote">Ältere Versionen bleiben erreichbar unter <b>…/v/&lt;Version&gt;/</b>.</p>`);
}
// Nach einem Update einmal kurz zeigen, was neu ist
(function () {
  const seen = localStorage.getItem('spielblock.seenVersion');
  localStorage.setItem('spielblock.seenVersion', APP_VERSION);
  if (seen && seen !== APP_VERSION) setTimeout(() => toast(`Neu in Version ${APP_VERSION} · ⚙️ → Was ist neu`), 800);
})();
$app.addEventListener('click', e => { if (e.target.closest('[data-act="settings"]')) settingsSheet(); });
