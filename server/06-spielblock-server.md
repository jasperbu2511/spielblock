# 06 – Spielblock-Server (PocketBase + Tailscale Funnel) auf VM 101 `docker`

Ziel: Konten, Sync und Freunde für die Spielblock-App. PocketBase läuft als Docker-Container in VM 101 (192.168.5.11).
Von außen erreichbar über **Tailscale Funnel** (HTTPS-Adresse `https://spielblock.<tailnet>.ts.net`):
keine Portweiterleitung an der Dream Machine, kein eigenes Zertifikat, keine DynDNS.

Was öffentlich wird: nur PocketBase (Konto-API und Admin-Login). Paperless, Home Assistant und der Rest bleiben zu.
Schutz: Anfragebegrenzung (Rate Limit) ist eingeschaltet, Admin-Passwort lang und einmalig wählen.

Ressourcen: PocketBase ca. 30 MB RAM, Tailscale ca. 40 MB (Limits 256 MB / 128 MB in `docker-compose.yml`).

## Teil A – Vorbereitung (Claude über SSH, jeder Befehl mit Freigabe)
1. Snapshot vor der Änderung (auf `souzou-server`):
   `qm snapshot 101 vor-spielblock --description "vor Spielblock-Server"`
2. Code holen (auf `docker`, falls nötig vorher `sudo apt install -y git`):
   `sudo git clone https://github.com/jasperbu2511/spielblock.git /opt/spielblock && sudo chown -R jasper:jasper /opt/spielblock`
   (Repo ist öffentlich, Updates später mit `git pull`.) Solange Version 0.1 noch nicht veröffentlicht ist, liegt `server/` nur im Entwicklungszweig:
   `git -C /opt/spielblock checkout claude/project-thread-6vrtjj`, nach dem Release `git -C /opt/spielblock checkout main`.
3. Starten:
   `cd /opt/spielblock/server && docker compose up -d --build`
4. Prüfen im Heimnetz: `curl -s http://192.168.5.11:8090/api/health` → „API is healthy“.

## Teil B – Admin-Konto (Jasper selbst)
1. `docker logs spielblock-pocketbase` zeigt einen Link `http://0.0.0.0:8090/_/#/pbinstall/…`.
2. Im Link `0.0.0.0` durch `192.168.5.11` ersetzen, im Büro-Netz oder per WireGuard im Browser öffnen.
3. Admin-E-Mail und ein **langes, neues** Passwort setzen (Passwortmanager). Claude gibt keine Passwörter ein.

## Teil C – Tailscale (Jasper selbst, ca. 10 Min)
1. Kostenloses Konto auf tailscale.com anlegen (z. B. mit Google oder GitHub).
2. `docker logs spielblock-tailscale` zeigt „To authenticate, visit: https://login.tailscale.com/a/…“ → Link öffnen, Gerät `spielblock` bestätigen.
3. In der Tailscale-Admin-Konsole:
   - **DNS → HTTPS Certificates** aktivieren (MagicDNS muss an sein).
   - **Access controls**: Funnel für das Gerät erlauben. Die Konsole bietet das beim ersten Funnel selbst an; sonst in der Policy ergänzen:
     `"nodeAttrs": [{ "target": ["autogroup:member"], "attr": ["funnel"] }]`
   - Beim Gerät `spielblock` „Disable key expiry“ einschalten, damit der Tunnel nicht nach 180 Tagen ausfällt.
4. `docker restart spielblock-tailscale`, dann zeigt `docker exec spielblock-tailscale tailscale funnel status` die öffentliche Adresse.
5. Test vom Handy im Mobilfunknetz: `https://spielblock.<tailnet>.ts.net/api/health`.

## Teil D – App verbinden
- Adresse an Claude geben → wird als `SYNC_DEFAULT_URL` in `account.js` eingetragen und mit Version 0.1 veröffentlicht.
- Bis dahin testweise in der App: ⚙️ → Konto → Server-Adresse eintragen.

## Betrieb
- Daten: `/opt/spielblock/server/pb_data` (in VM 101) → im täglichen VM-Backup (03:00, backup-ssd) enthalten.
- Update der Server-Logik: `cd /opt/spielblock && git pull && cd server && docker compose up -d --build`
- PocketBase-Version: `PB_VERSION` im `Dockerfile`.
- Admin-Oberfläche: `http://192.168.5.11:8090/_/` (Heimnetz/VPN).
- Ergebnis in `Heimserver-Doku.md` unter VM 101 eintragen (Container, Adresse, Snapshot).
