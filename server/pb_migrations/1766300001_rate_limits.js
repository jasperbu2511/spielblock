/// <reference path="../pb_data/types.d.ts" />
// Anfragebegrenzung einschalten und echte Client-IP hinter dem Tunnel nutzen (Schutz gegen Passwort-Raten über den öffentlichen Tunnel)
migrate((app) => {
  const s = app.settings();
  s.rateLimits.enabled = true;
  // Hinter dem Tailscale-Tunnel kommen alle Anfragen vom Tunnel-Container: echte IP aus dem Header lesen
  s.trustedProxy.headers = ['X-Forwarded-For'];
  s.trustedProxy.useLeftmostIP = false;
  s.meta.appName = 'Spielblock';
  app.save(s);
}, (app) => {
  const s = app.settings();
  s.rateLimits.enabled = false;
  app.save(s);
});
