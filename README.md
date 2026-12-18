# 🏙️ BusinessCity

Ein Immobilien-Brettspiel im Browser nach klassischen Regeln, mit Rebirth-System und Idle-Einnahmen:

- **Selbst spielen**: Du würfelst, kaufst, baust und beendest deinen Zug selbst – gegen 3 Computergegner
- **Klassische Regeln**: komplette Viertel, gleichmäßiges Bauen (4 Häuser → Hotel), Hypotheken, Pasch, Finanzamt, Stadtfest-Topf
- **Bankrott**: Wer nicht zahlen kann, fliegt raus – seine Grundstücke werden wieder frei und können gekauft werden
- **Handel**: Fehlende Straßen von Gegnern abkaufen; Gegner machen dir Kaufangebote
- **Entscheidungen**: Kaufen oder verzichten, Steuer pauschal oder 10 %, Übernahmeangebote, Entscheidungskarten, Häuser verkaufen oder beleihen, Kaution oder Pasch versuchen
- **Rebirth**: Bist du als Letzte*r übrig, ziehst du in eine größere Stadt – gleiches Brett, Preise ×2,5 pro Stufe, stärkere Gegner
- **Rebirth-Punkte** für dauerhafte Vorteile im NG+ (Startkapital, Gehalt, Mietrecht, Freikarten, Erbe …)
- **Idle**: Während du weg bist, sammelt deine Hausverwaltung Mieten ein
- **Charaktere**: 8 auswählbare Figuren; jede*r Spieler*in sitzt als 3D-Charakter an einer Brettseite und reagiert auf Gewinne, Verluste und Bankrott
- **Geldfluss**: Geldscheine fliegen zwischen Spielern, Bank und Topf, Beträge schweben über den Köpfen
- **Spieltisch-Ansicht**: Vor jedem Spieler liegen Bargeld, Vermögen und alle Grundstücke als Besitzkarten (nach Vierteln gefächert); Menüs klappen nur bei Bedarf aus
- **3D-Spieltisch** (Three.js) mit Holztisch, Chefsesseln, Charakteren, Häusern, Hotels, Würfeln, Karten und Kamerafahrten; 2D-Ansicht als Alternative

Konzept, Regeln, Formeln und Umsetzungsplan stehen in **[KONZEPT.md](KONZEPT.md)**.

## Spielen

Lokal reicht ein beliebiger statischer Webserver (ES-Module laufen nicht über `file://`):

```bash
python3 -m http.server 8000
```

Danach <http://localhost:8000> öffnen.

## GitHub Pages

Der Workflow `.github/workflows/pages.yml` veröffentlicht das Spiel bei jedem Push auf `main`.
Einmalig nötig: **Settings → Pages → Source: „GitHub Actions“**.

## Balancing testen

```bash
node tools/sim.mjs 300 1     # 300 KI-Partien in Stadt 1: Partielänge, Bankrotte, NaN-Prüfung
node tools/sim.mjs 300 5     # dasselbe in Stadt 5 (Preise ×39, stärkere Gegner)
```

Alle Balancing-Werte stehen in `js/config.js` (`BAL`).

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/config.js` | Brett, Viertel, Balancing, Charaktere, Rebirth-Vorteile |
| `js/game.js` | Spiel-Engine als Zustandsautomat ohne DOM (auch in Node lauffähig) |
| `js/cards.js` | Chance- und Stadtereignis-Karten, gewichtetes Ziehen |
| `js/ai.js` | Entscheidungen der Computergegner |
| `js/ui.js` | Darstellung (2D-Brett, Spielerplätze, Menü-Schublade, Dialoge, Geldfluss) |
| `js/board3d.js` | 3D-Spieltisch, Charaktere, Häuser, Besitzkarten, Geldscheine, Würfel, Karten, Kameraregie |
| `js/vendor/` | Three.js 0.187 mit OrbitControls, RoundedBoxGeometry und RoomEnvironment (MIT-Lizenz) |
| `fonts/` | Inter und Fraunces, lokal eingebunden (SIL Open Font License) |
| `js/main.js` | Spielablauf, Speichern, Offline-Einnahmen, Rebirth |
| `tools/sim.mjs` | Headless-Simulation fürs Balancing |
