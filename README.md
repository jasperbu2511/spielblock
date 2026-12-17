# Spielblock

Offline-Punkteblock für Brett-, Karten- und Würfelspiele als installierbare Web-App (PWA).

**App öffnen:** https://jasperbu2511.github.io/spielblock/

## Aufs iPhone installieren
1. Link oben in **Safari** öffnen.
2. Teilen-Symbol → **„Zum Home-Bildschirm“**.
3. Einmal online öffnen, danach funktioniert die App komplett offline.

Alle Spielstände, Spieler und eigenen Spiele bleiben nur auf dem Gerät (localStorage).

## Enthalten
- Spiele: Punkteblock, Zähler, Kniffel, Darts (301/501/701, Double Out), Tennis & Padel (Tiebreak, Golden Point, Match-Tiebreak), Phase 10, Wizard, Rommé, Uno, Skat, Doppelkopf, Canasta, Stadt Land Fluss, Wurfholz (Mölkky)
- Eigene Spiele anlegen (Wertung, Ziel, Timer, Regeln)
- Spieler mit Bild und Farbe, Rangliste und Statistiken
- Timer/Stoppuhr, Revanche, Ergebnis teilen, Regeln nachschlagen
- Bildschirm bleibt während des Spiels an (Wake Lock)

## Technik
Reines HTML/CSS/JavaScript ohne Build-Schritt. `sw.js` cached alle Dateien für den Offline-Betrieb. Bei Änderungen die Cache-Version in `sw.js` erhöhen.
