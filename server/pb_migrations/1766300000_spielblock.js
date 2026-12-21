/// <reference path="../pb_data/types.d.ts" />
// Spielblock: Konten, Daten-Sync, Freundschaften und geteilte Spiele.
// Alle eigenen Sammlungen sind nur für den Admin direkt lesbar; die App nutzt die Routen in pb_hooks/spielblock.pb.js.
migrate((app) => {
  const users = app.findCollectionByNameOrId('users');
  users.fields.add(new TextField({ name: 'friend_code', max: 12 }));
  users.fields.add(new TextField({ name: 'color', max: 20 }));
  users.fields.add(new JSONField({ name: 'stats', maxSize: 200000 }));
  users.indexes.push("CREATE UNIQUE INDEX idx_users_friend_code ON users (friend_code) WHERE friend_code != ''");
  app.save(users);

  const rel = (name, extra = {}) => new RelationField({ name, collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true, ...extra });
  const make = (name, fields, indexes) => {
    const c = new Collection({ type: 'base', name });
    for (const f of fields) c.fields.add(f);
    c.fields.add(new AutodateField({ name: 'created', onCreate: true }));
    c.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }));
    c.indexes = indexes;
    app.save(c);
  };
  make('sb_userdata', [rel('user'), new JSONField({ name: 'data', maxSize: 20 * 1024 * 1024 })],
    ['CREATE UNIQUE INDEX idx_sb_userdata_user ON sb_userdata (user)']);
  make('sb_friendships', [rel('a'), rel('b')],
    ['CREATE UNIQUE INDEX idx_sb_friendships_ab ON sb_friendships (a, b)']);
  make('sb_shared_games', [
    rel('owner'), new TextField({ name: 'participants', max: 600 }), // Form: |id1|id2|
    new TextField({ name: 'gid', max: 40, required: true }), new JSONField({ name: 'game', maxSize: 2 * 1024 * 1024 }),
  ], ['CREATE UNIQUE INDEX idx_sb_shared_owner_gid ON sb_shared_games (owner, gid)']);
}, (app) => {
  for (const n of ['sb_shared_games', 'sb_friendships', 'sb_userdata']) {
    try { app.delete(app.findCollectionByNameOrId(n)); } catch (e) { /* schon weg */ }
  }
  const users = app.findCollectionByNameOrId('users');
  for (const f of ['friend_code', 'color', 'stats']) users.fields.removeByName(f);
  users.indexes = users.indexes.filter(i => !i.includes('idx_users_friend_code'));
  app.save(users);
});
