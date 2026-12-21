# Spielblock

Offline-Punkteblock für Brett-, Karten- und Würfelspiele als installierbare Web-App (PWA).

**App öffnen:** https://jasperbu2511.github.io/spielblock/

## Aufs iPhone installieren
1. Link oben in **Safari** öffnen.
2. Teilen-Symbol → **„Zum Home-Bildschirm“**.
3. Einmal online öffnen, danach funktioniert die App komplett offline.

Alle Spielstände, Spieler und eigenen Spiele liegen auf dem Gerät (localStorage). Mit einem Konto werden sie zusätzlich über den eigenen Spielblock-Server (PocketBase, siehe `server/`) gesichert und abgeglichen.

## Enthalten
- Spiele: Punkteblock, Zähler, Kniffel, Darts (301/501/701, Double Out), Tennis & Padel (Tiebreak, Golden Point, Match-Tiebreak), Scopa (mit Punkteübersicht und Primiera-Werten), Phase 10, Wizard, Rommé, Uno, Skat, Doppelkopf, Canasta, Stadt Land Fluss, Wurfholz (Mölkky)
- Favoriten: Spiele mit dem Stern markieren, eigener Reiter „Favoriten“
- Mit mehreren Handys per QR-Code: Stadt Land Fluss online, Schiffe versenken (braucht Internet, Verbindung über PeerJS)
- Fotos der Spielanleitung speichern (offline) und Regeln im Internet suchen
- Eigene Spiele anlegen (Wertung, Ziel, Timer, Regeln)
- Spieler mit Bild und Farbe, Rangliste und Statistiken
- Turniermodus mit mehreren Partien und Gesamtwertung
- (ab 0.2) Konto mit Sync, Freunde per Code, gemeinsame Spiele im Verlauf aller Beteiligten
- Sicherung erstellen und einspielen (⚙️), z. B. für Gerätewechsel
- Timer/Stoppuhr, Revanche, Ergebnis teilen, Regeln nachschlagen
- Bildschirm bleibt während des Spiels an (Wake Lock)

## Versionen
Aktuelle Version: siehe `APP_VERSION` in `settings.js` und `CHANGELOG.md`.
Release-Ablauf:
1. `APP_VERSION` und `CHANGES` in `settings.js`, `CHANGELOG.md` und `?v=` in `index.html` anpassen, Cache-Version in `sw.js` erhöhen.
2. `sh tools/archive-version.sh` legt die Version unter `v/<Version>/` ab (alte Versionen werden nie überschrieben).
3. Auf GitHub einen Tag `v<Version>` und ein Release mit dem Changelog-Eintrag anlegen.

## Technik
Reines HTML/CSS/JavaScript ohne Build-Schritt. `sw.js` cached alle Dateien für den Offline-Betrieb. Bei Änderungen die Cache-Version in `sw.js` erhöhen.

## Fremdbibliotheken (MIT-Lizenz)
- `vendor/peerjs.min.js` – PeerJS 1.5.5 (github.com/peers/peerjs)
- `vendor/qrcode.js` – qrcode-generator 2.0.4 von Kazuhiko Arase (github.com/kazuhikoarase/qrcode-generator)
