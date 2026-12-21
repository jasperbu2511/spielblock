// Hilfen für spielblock.pb.js (per require geladen)
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O und 1/I

module.exports = {
  newCode(app) {
    for (let k = 0; k < 50; k++) {
      let c = '';
      for (let i = 0; i < 6; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
      try { app.findFirstRecordByData('users', 'friend_code', c); } catch (e) { return c; }
    }
    throw new Error('Kein freier Code gefunden');
  },
  friendIds(app, me) {
    const recs = app.findRecordsByFilter('sb_friendships', 'a = {:me} || b = {:me}', '', 1000, 0, { me });
    return recs.map(r => (r.getString('a') === me ? r.getString('b') : r.getString('a')));
  },
  pub(u, self) {
    const o = { id: u.id, name: u.getString('name'), color: u.getString('color'), stats: u.get('stats') || null };
    if (self) { o.friend_code = u.getString('friend_code'); o.email = u.email(); }
    return o;
  },
};
