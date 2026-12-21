# Changelog

Versionen nach dem Muster MAJOR.MINOR.PATCH: MINOR für neue Funktionen, PATCH für Fehlerbehebungen.
Jede veröffentlichte Version bleibt unter `v/<Version>/` erreichbar und wird nie überschrieben.

## 0.1.0 – Dezember 2026
Erste nummerierte Version. Enthält den bisherigen Stand (Git-Tag-Vorschlag `basis-2026-12-21` = Commit a3d6a38) plus:
- Turniermodus: Teilnehmende wählen, Partien (auch mehrfach dasselbe Spiel) festlegen, Turnierpunkte pro Platzierung (Platzpunkte, 10·6·4·3·2·1, nur Siege oder eigene Tabelle), Gesamtwertung mit Siegen als Tiebreak.
- Konto (⚙️ → Konto): Registrieren/Anmelden, Spiele, Spieler, Turniere und eigene Spiele werden über den eigenen PocketBase-Server auf allen Geräten abgeglichen (Anleitungsfotos bleiben lokal). Löschungen werden mit übertragen.
- Freunde (Spieler → Freunde): 6-stelliger Freundescode, Statistiken der Freunde, direkter Vergleich. Freunde werden mit einem Spieler auf dem Gerät verknüpft; fertige Spiele mit verknüpften Freunden landen automatisch auch in deren Verlauf.
- Server (`server/`): PocketBase 0.40.6 mit Schema-Migrationen und API-Routen, Docker Compose mit Tailscale Funnel, Anleitung `server/06-spielblock-server.md`.
- Einstellungen (⚙️): Versionsnummer, „Was ist neu“, Sicherung erstellen und einspielen (zusammenführen oder ersetzen), optional mit Anleitungsfotos.
