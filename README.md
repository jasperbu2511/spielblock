# Spielblock

Offline-Punkteblock für Brett-, Karten- und Würfelspiele als installierbare Web-App (PWA).

**App öffnen:** https://jasperbu2511.github.io/spielblock/

## Aufs iPhone installieren
1. Link oben in **Safari** öffnen.
2. Teilen-Symbol → **„Zum Home-Bildschirm“**.
3. Einmal online öffnen, danach funktioniert die App komplett offline.

Alle Spielstände, Spieler und eigenen Spiele bleiben nur auf dem Gerät (localStorage).

## Enthalten
- Spiele: Punkteblock, Zähler, Kniffel, Darts (301/501/701, Double Out), Tennis & Padel (Tiebreak, Golden Point, Match-Tiebreak), Scopa (mit Punkteübersicht und Primiera-Werten), Phase 10, Wizard, Rommé, Uno, Skat, Doppelkopf, Canasta, Stadt Land Fluss, Wurfholz (Mölkky)
- Favoriten: Spiele mit dem Stern markieren, eigener Reiter „Favoriten“
- Mit mehreren Handys per QR-Code: Stadt Land Fluss online, Schiffe versenken (braucht Internet, Verbindung über PeerJS)
- Fotos der Spielanleitung speichern (offline) und Regeln im Internet suchen
- Eigene Spiele anlegen (Wertung, Ziel, Timer, Regeln)
- Spieler mit Bild und Farbe, Rangliste und Statistiken
- Timer/Stoppuhr, Revanche, Ergebnis teilen, Regeln nachschlagen
- Bildschirm bleibt während des Spiels an (Wake Lock)

## Technik
Reines HTML/CSS/JavaScript ohne Build-Schritt. `sw.js` cached alle Dateien für den Offline-Betrieb. Bei Änderungen die Cache-Version in `sw.js` erhöhen.

## Fremdbibliotheken (MIT-Lizenz)
- `vendor/peerjs.min.js` – PeerJS 1.5.5 (github.com/peers/peerjs)
- `vendor/qrcode.js` – qrcode-generator 2.0.4 von Kazuhiko Arase (github.com/kazuhikoarase/qrcode-generator)
