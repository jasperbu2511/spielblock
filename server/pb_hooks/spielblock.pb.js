/// <reference path="../pb_data/types.d.ts" />
// Spielblock-API. Jede Route braucht ein eingeloggtes Konto. Handler laufen isoliert,
// gemeinsame Hilfen kommen deshalb per require aus sb_utils.js.

// Freundschaftscode beim Registrieren vergeben
onRecordCreate((e) => {
  const u = require(`${__hooks}/sb_utils.js`);
  if (!e.record.getString('friend_code')) e.record.set('friend_code', u.newCode(e.app));
  e.next();
}, 'users');

routerAdd('GET', '/api/sb/me', (e) => {
  const u = require(`${__hooks}/sb_utils.js`);
  if (!e.auth.getString('friend_code')) { e.auth.set('friend_code', u.newCode(e.app)); e.app.save(e.auth); }
  return e.json(200, u.pub(e.auth, true));
}, $apis.requireAuth('users'));

// Eigener Datenstand (ganzer Spielblock ohne Fotos)
routerAdd('GET', '/api/sb/data', (e) => {
  let rec = null;
  try { rec = e.app.findFirstRecordByData('sb_userdata', 'user', e.auth.id); } catch (err) { /* noch keiner */ }
  return e.json(200, rec ? { data: rec.get('data'), updated: rec.getString('updated') } : { data: null });
}, $apis.requireAuth('users'));

routerAdd('PUT', '/api/sb/data', (e) => {
  const body = e.requestInfo().body;
  if (!body || typeof body.data !== 'object') throw new BadRequestError('data fehlt');
  let rec;
  try { rec = e.app.findFirstRecordByData('sb_userdata', 'user', e.auth.id); }
  catch (err) { rec = new Record(e.app.findCollectionByNameOrId('sb_userdata')); rec.set('user', e.auth.id); }
  rec.set('data', body.data);
  e.app.save(rec);
  return e.json(200, { updated: rec.getString('updated') });
}, $apis.requireAuth('users'));

// Öffentliche Statistik und Farbe fürs eigene Profil
routerAdd('POST', '/api/sb/profile', (e) => {
  const b = e.requestInfo().body || {};
  if (b.stats && typeof b.stats === 'object') e.auth.set('stats', b.stats);
  if (typeof b.color === 'string') e.auth.set('color', b.color.slice(0, 20));
  if (typeof b.name === 'string' && b.name.trim()) e.auth.set('name', b.name.trim().slice(0, 30));
  e.app.save(e.auth);
  return e.json(200, { ok: true });
}, $apis.requireAuth('users'));

routerAdd('GET', '/api/sb/friends', (e) => {
  const u = require(`${__hooks}/sb_utils.js`);
  return e.json(200, u.friendIds(e.app, e.auth.id).map(id => u.pub(e.app.findRecordById('users', id), false)));
}, $apis.requireAuth('users'));

// Wer den Code kennt, wird direkt befreundet (der Code wird bewusst weitergegeben)
routerAdd('POST', '/api/sb/friends', (e) => {
  const u = require(`${__hooks}/sb_utils.js`);
  const code = String((e.requestInfo().body || {}).code || '').trim().toUpperCase();
  let other;
  try { other = e.app.findFirstRecordByData('users', 'friend_code', code); } catch (err) { throw new NotFoundError('Kein Konto mit diesem Code'); }
  if (other.id === e.auth.id) throw new BadRequestError('Das ist dein eigener Code');
  if (!u.friendIds(e.app, e.auth.id).includes(other.id)) {
    const [a, b] = [e.auth.id, other.id].sort();
    const rec = new Record(e.app.findCollectionByNameOrId('sb_friendships'));
    rec.set('a', a); rec.set('b', b); e.app.save(rec);
  }
  return e.json(200, u.pub(other, false));
}, $apis.requireAuth('users'));

routerAdd('DELETE', '/api/sb/friends/{id}', (e) => {
  const other = e.request.pathValue('id');
  const [a, b] = [e.auth.id, other].sort();
  try { e.app.delete(e.app.findFirstRecordByFilter('sb_friendships', 'a = {:a} && b = {:b}', { a, b })); } catch (err) { /* war nicht befreundet */ }
  return e.json(200, { ok: true });
}, $apis.requireAuth('users'));

// Fertiges Spiel an befreundete Mitspielende schicken
routerAdd('POST', '/api/sb/shared', (e) => {
  const u = require(`${__hooks}/sb_utils.js`);
  const b = e.requestInfo().body || {};
  if (!b.gid || !b.game) throw new BadRequestError('gid und game nötig');
  const friends = u.friendIds(e.app, e.auth.id);
  const parts = (b.participants || []).filter(id => friends.includes(id));
  if (!parts.length) return e.json(200, { shared: 0 });
  let rec;
  try { rec = e.app.findFirstRecordByFilter('sb_shared_games', 'owner = {:o} && gid = {:g}', { o: e.auth.id, g: String(b.gid) }); }
  catch (err) { rec = new Record(e.app.findCollectionByNameOrId('sb_shared_games')); rec.set('owner', e.auth.id); rec.set('gid', String(b.gid)); }
  rec.set('participants', '|' + parts.join('|') + '|'); rec.set('game', b.game);
  e.app.save(rec);
  return e.json(200, { shared: parts.length });
}, $apis.requireAuth('users'));

routerAdd('GET', '/api/sb/shared', (e) => {
  const since = e.request.url.query().get('since') || '2000-01-01 00:00:00.000Z';
  const recs = e.app.findRecordsByFilter('sb_shared_games', 'participants ~ {:me} && updated > {:since}', 'updated', 500, 0, { me: '|' + e.auth.id + '|', since });
  return e.json(200, recs.map(r => ({ owner: r.getString('owner'), gid: r.getString('gid'), game: r.get('game'), updated: r.getString('updated') })));
}, $apis.requireAuth('users'));
