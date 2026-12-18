'use strict';
/* Spiele-Datenbank: Vorlagen mit Wertungsart und Kurzregeln (eigene Zusammenfassungen). */

/* Wertungsarten (kind):
   rounds  – Punkte pro Runde, Summe zählt
   counter – großer Zähler pro Spieler mit +/−
   dice    – Würfelblock mit festen Kategorien
   darts   – Countdown von 301/501
   phase10 – Punkte + geschaffte Phase pro Runde
   wizard  – Ansagen & Stiche pro Runde
   tennis  – Punkte, Spiele und Sätze (Tennis/Padel)
   list    – (alt) Notizliste, nur noch für bestehende Spiele */

const KINDS = {
  rounds: 'Runden & Punkte',
  counter: 'Zähler (+/−)',
};

const BUILTIN_GAMES = [
  {
    id: 'punkte', emoji: '📝', name: 'Punkteblock', kind: 'rounds', cat: 'Allgemein',
    desc: 'Runden und Punkte für jedes Spiel, höchste Summe gewinnt.',
    opts: { lowWins: false },
    rules: ['Universeller Block: pro Runde bekommt jede Person Punkte (auch negative).', 'Optional eine Zielpunktzahl festlegen, dann endet das Spiel automatisch.', 'Unter „Wer gewinnt?“ lässt sich auf „niedrigste Summe“ umstellen.'],
  },
  {
    id: 'zaehler', emoji: '🔢', name: 'Zähler', kind: 'counter', cat: 'Allgemein',
    desc: 'Großer Zähler pro Person mit Plus und Minus, z. B. für Lebenspunkte.',
    opts: { start: 0, lowWins: false },
    rules: ['Jede Person hat einen großen Zähler.', 'Mit − und + zählen, die Schrittweite (1, 5, 10) ist umschaltbar.', 'Zahl antippen, um einen Wert direkt einzugeben.', 'Startwert z. B. 20 für Lebenspunkte bei Sammelkartenspielen.'],
  },
  {
    id: 'kniffel', emoji: '🎲', name: 'Kniffel', kind: 'dice', cat: 'Würfelspiele',
    desc: 'Würfelblock mit oberem Bonus, Straßen, Full House und Fünf Gleichen.',
    opts: {},
    rules: ['Gespielt wird mit 5 Würfeln. Pro Zug bis zu dreimal würfeln, beliebige Würfel liegen lassen.', 'Nach jedem Zug muss genau ein freies Feld belegt oder gestrichen (0) werden.', 'Oben zählen nur die passenden Augen. Ab 63 Punkten oben gibt es 35 Bonuspunkte.', 'Dreier-/Viererpasch und Chance: Summe aller Augen. Full House 25, kleine Straße (4 in Folge) 30, große Straße (5 in Folge) 40, fünf Gleiche 50.', 'Wenn alle Felder voll sind, gewinnt die höchste Gesamtsumme.'],
  },
  {
    id: 'darts', emoji: '🎯', name: 'Darts', kind: 'darts', cat: 'Sport & Geschick', timer: false,
    desc: '301 / 501 runterspielen, mit Überworfen-Regel und Double Out.',
    opts: { start: 501, doubleOut: true },
    rules: ['Jede Person startet mit 501 (oder 301) Punkten und wirft pro Aufnahme 3 Darts.', 'Die geworfene Punktzahl (max. 180) wird abgezogen.', 'Überworfen: Fällt der Rest unter 0 (bzw. auf 1 bei Double Out), zählt die Aufnahme nicht.', 'Double Out: Der letzte Dart muss ein Doppelfeld treffen, um genau auf 0 zu kommen.', 'Wer zuerst genau 0 erreicht, gewinnt.'],
  },
  {
    id: 'tennis', emoji: '🎾', name: 'Tennis', kind: 'tennis', cat: 'Sport & Geschick', minPlayers: 2, maxPlayers: 4, sides: true,
    desc: 'Punkte, Spiele und Sätze per Fingertipp, mit Tiebreak und Aufschlaganzeige.',
    opts: { bestOf: 3, golden: false, tiebreak: true, matchTb: false },
    rules: ['Gespielt wird Einzel (2 Personen) oder Doppel (4 Personen, die ersten zwei bilden Team A).', 'Punkte in einem Spiel: 15, 30, 40, Spiel. Bei 40:40 (Einstand) braucht es zwei Punkte Vorsprung (Vorteil).', 'Ein Satz geht an, wer zuerst 6 Spiele mit zwei Vorsprung hat. Bei 6:6 entscheidet der Tiebreak bis 7 (zwei Vorsprung).', 'Im Tiebreak schlägt zuerst eine Seite einmal auf, danach wechselt der Aufschlag alle zwei Punkte.', 'Optional: Match-Tiebreak bis 10 statt eines dritten Satzes.'],
  },
  {
    id: 'padel', emoji: '🥎', name: 'Padel', kind: 'tennis', cat: 'Sport & Geschick', minPlayers: 2, maxPlayers: 4, sides: true,
    desc: 'Padel-Zähler mit Golden Point, Tiebreak und Satzübersicht.',
    opts: { bestOf: 3, golden: true, tiebreak: true, matchTb: false },
    rules: ['Padel wird meist im Doppel gespielt (4 Personen, die ersten zwei bilden Team A).', 'Die Zählweise ist wie beim Tennis: 15, 30, 40, Spiel; Sätze bis 6 Spiele, bei 6:6 Tiebreak bis 7.', 'Golden Point: Bei 40:40 entscheidet ein einziger Punkt das Spiel (abschaltbar, dann mit Vorteil).', 'Aufschlag von unten, der Ball muss zuerst im Feld aufkommen. Wände dürfen nach dem Aufprall mitgespielt werden.'],
  },
  {
    id: 'phase10', emoji: '🔟', name: 'Phase 10', kind: 'phase10', cat: 'Kartenspiele',
    desc: 'Phasen abhaken und Strafpunkte zählen. Wer zuerst Phase 10 schafft, gewinnt.',
    opts: {},
    rules: ['Jede Person arbeitet sich der Reihe nach durch 10 Phasen (z. B. 2 Drillinge, Folge aus 7 …).', 'Pro Runde: Wer seine Phase ausgelegt hat, rückt eine Phase vor.', 'Restkarten auf der Hand geben Strafpunkte: 1–9 = 5, 10–12 = 10, Aussetzen = 15, Joker = 25.', 'Wer zuerst Phase 10 abschließt, gewinnt. Schaffen es mehrere in derselben Runde, gewinnt die Person mit den wenigsten Punkten.'],
  },
  {
    id: 'wizard', emoji: '🧙', name: 'Wizard', kind: 'wizard', cat: 'Kartenspiele', minPlayers: 3, maxPlayers: 6,
    desc: 'Stiche ansagen und erfüllen, mit automatischer Punkteberechnung.',
    opts: {},
    rules: ['In Runde 1 bekommt jede Person 1 Karte, in Runde 2 zwei usw. Anzahl Runden = 60 ÷ Personen.', 'Vor jeder Runde sagt jede Person an, wie viele Stiche sie machen wird.', 'Richtig angesagt: 20 Punkte + 10 pro Stich.', 'Falsch angesagt: −10 Punkte pro Stich Abweichung.', 'Nach der letzten Runde gewinnt die höchste Summe.'],
  },
  {
    id: 'scopa', emoji: '🇮🇹', name: 'Scopa', kind: 'scopa', cat: 'Kartenspiele', minPlayers: 2, maxPlayers: 4,
    desc: 'Italienisches Kartenspiel: Karten, Denari, Settebello, Primiera und Scope zählen. Ziel 11.',
    opts: { lowWins: false, target: 11 },
    rules: ['Gespielt wird mit 40 italienischen Karten zu zweit oder in zwei Teams (dann pro Team einen Namen anlegen).', 'Wer am Zug ist, spielt eine Karte aus und nimmt damit eine gleichwertige Karte oder eine Kombination mit derselben Summe vom Tisch.', 'Räumt man dabei den ganzen Tisch ab, ist das eine Scopa (1 Punkt).', 'Am Ende jeder Runde gibt es je 1 Punkt für: die meisten Karten, die meisten Denari (Münzen), den Settebello (Denari-7) und die beste Primiera. Bei Gleichstand bekommt niemand den Punkt.', 'Primiera: Jede Seite nimmt aus jeder Farbe ihre wertvollste Karte (7 = 21, 6 = 18, Ass = 16, 5 = 15, 4 = 14, 3 = 13, 2 = 12, Bildkarten = 10). Die höhere Summe gewinnt.', 'Wer zuerst 11 Punkte hat, gewinnt (oft auch 21).'],
  },
  {
    id: 'romme', emoji: '🃏', name: 'Rommé', kind: 'rounds', cat: 'Kartenspiele',
    desc: 'Minuspunkte für Restkarten, wer am wenigsten hat, gewinnt.',
    opts: { lowWins: true, target: 500 },
    rules: ['Ziel: alle Handkarten in Sätzen (gleicher Wert) und Reihen (gleiche Farbe, in Folge) ablegen.', 'Wer zuerst fertig ist, beendet die Runde. Die anderen zählen ihre Restkarten als Minuspunkte.', 'Übliche Werte: Ass 11, Bildkarten 10, Zahlen nach Augen, Joker 20.', 'Erreicht jemand die vereinbarte Grenze (z. B. 500), gewinnt die Person mit den wenigsten Punkten.'],
  },
  {
    id: 'uno', emoji: '🟥', name: 'Uno', kind: 'rounds', cat: 'Kartenspiele',
    desc: 'Wer eine Runde gewinnt, bekommt die Kartenwerte der anderen. Ziel 500.',
    opts: { lowWins: false, target: 500 },
    rules: ['Wer zuerst alle Karten los ist, gewinnt die Runde.', 'Diese Person bekommt die Punkte aller Restkarten der anderen: Zahlen nach Wert, Aktionskarten 20, schwarze Karten 50.', 'Wer zuerst 500 Punkte hat, gewinnt das Spiel.'],
  },
  {
    id: 'skat', emoji: '♣️', name: 'Skat', kind: 'rounds', cat: 'Kartenspiele',
    desc: 'Spielwerte pro Spiel eintragen, verlorene Spiele negativ.',
    opts: { lowWins: false },
    rules: ['Pro Spiel bekommt nur die alleinspielende Person Punkte: gewonnen = Spielwert, verloren = doppelter Spielwert negativ.', 'Die anderen bekommen 0 (Feld leer lassen).', 'Gespielt wird meist eine feste Anzahl Runden, z. B. 36 Spiele bei drei Personen.'],
  },
  {
    id: 'doko', emoji: '♠️', name: 'Doppelkopf', kind: 'rounds', cat: 'Kartenspiele', minPlayers: 4,
    desc: 'Plus- und Minuspunkte pro Spiel für jede Person.',
    opts: { lowWins: false },
    rules: ['Zwei Parteien (Re und Kontra) spielen gegeneinander.', 'Die Gewinnerpartei bekommt den Spielwert als Pluspunkte, die Verliererpartei als Minuspunkte.', 'Bei einem Solo zählt die Solo-Person dreifach.', 'Tipp: Mit ± im Eingabefeld negative Werte eintragen.'],
  },
  {
    id: 'canasta', emoji: '🎴', name: 'Canasta', kind: 'rounds', cat: 'Kartenspiele',
    desc: 'Rundenpunkte bis 5000.',
    opts: { lowWins: false, target: 5000 },
    rules: ['Gespielt wird meist in zwei Teams. Pro Runde werden ausgelegte Karten, Canastas und Boni gezählt, Restkarten abgezogen.', 'Wer zuerst 5000 Punkte erreicht, gewinnt.'],
  },
  {
    id: 'slf', emoji: '🌍', name: 'Stadt Land Fluss', kind: 'rounds', cat: 'Wort- & Partyspiele', timer: true,
    desc: 'Punkte pro Buchstabe eintragen, mit Timer für die Runde.',
    opts: { lowWins: false },
    rules: ['Ein Buchstabe wird bestimmt, alle schreiben zu jeder Kategorie einen Begriff mit diesem Anfangsbuchstaben.', 'Wer fertig ist, ruft „Stopp“ (oder der Timer läuft ab).', 'Punkte: 20, wenn nur du eine Antwort hast, 10 für einen eigenen Begriff, 5, wenn andere denselben haben, 0 für leer oder falsch.'],
  },
  {
    id: 'molkky', emoji: '🪵', name: 'Wurfholz (Mölkky)', kind: 'rounds', cat: 'Sport & Geschick',
    desc: 'Genau 50 Punkte erreichen. Wer drüber kommt, fällt auf 25 zurück.',
    opts: { lowWins: false, target: 50, molkky: true },
    rules: ['Fällt genau ein Kegel, zählt seine Nummer. Fallen mehrere, zählt die Anzahl der Kegel.', 'Wer über 50 kommt, fällt auf 25 Punkte zurück (rechnet die App automatisch).', 'Wer genau 50 erreicht, gewinnt.'],
  },
  {
    id: 'slf-online', emoji: '📱', name: 'Stadt Land Fluss online', kind: 'online-slf', cat: 'Mit mehreren Handys', online: true,
    desc: 'Alle schreiben auf dem eigenen Handy. Host zeigt QR-Code, Auswertung automatisch.',
    opts: {},
    rules: ['Eine Person hostet und zeigt den QR-Code, die anderen scannen ihn mit der Kamera (oder geben den Code unter „Beitreten“ ein).', 'Der Host startet die Runde: Alle bekommen denselben Buchstaben und schreiben auf ihrem Handy.', 'Wer fertig ist, drückt „Stopp!“, oder die Zeit läuft ab. Dann ist die Runde für alle vorbei.', 'Punkte: 20, wenn nur du in der Kategorie eine gültige Antwort hast, 10 für eine eigene Antwort, 5, wenn jemand dasselbe hat.', 'Der Host kann Antworten antippen, um sie als richtig oder falsch zu werten.', 'Alle Geräte brauchen dafür Internet.'],
  },
  {
    id: 'schiffe', emoji: '🚢', name: 'Schiffe versenken', kind: 'online-bs', cat: 'Mit mehreren Handys', online: true,
    desc: 'Zu zweit auf zwei Handys. Flotte verteilen und abwechselnd schießen.',
    opts: {},
    rules: ['Zwei Personen, jede auf ihrem Handy. Eine hostet und zeigt den QR-Code, die andere scannt ihn.', 'Jede Seite hat 5 Schiffe (5, 4, 3, 3 und 2 Felder) auf einem 10×10-Feld. Schiffe berühren sich nicht.', 'Abwechselnd wird auf ein Feld beim Gegner geschossen. Bei einem Treffer darfst du nochmal.', 'Wer zuerst alle gegnerischen Schiffe versenkt, gewinnt.', 'Beide Geräte brauchen dafür Internet.'],
  },
];
