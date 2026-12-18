# 🏙️ BusinessCity

Ein Brettspiel-Wirtschaftsspiel im Browser: würfeln, Grundstücke kaufen, ausbauen, Miete kassieren.
Es ist als **Idle-Game** gebaut und endet nie:

- **Niemand geht pleite**: Kredite statt Bankrott, Mietdeckel bei 30 % des Vermögens
- **Exponentielles Wachstum**: Ein Konjunkturindex hebt jede Runde alle Preise, Mieten und Gehälter
- **Aufholjagd**: Wer hinten liegt, zieht öfter gute Karten (Risikokapital, Kartellamt …), bekommt einen Aufholbonus und kann feindliche Übernahmen starten
- **Stadtstufen**: Dorf → Kleinstadt → … → Kosmopolis, jede Stufe schaltet höhere Gebäude frei
- **Prestige**: „Neue Stadt gründen“ bringt Sterne für dauerhafte Upgrades
- **Offline-Fortschritt**: Die verpasste Zeit wird beim nächsten Öffnen echt simuliert
- **3D-Spielbrett** (Three.js), frei drehbar, mit Figuren- und Gebäudemodellen, 3D-Würfeln und -Karten
- **Kamerafahrten** zu Würfen, gezogenen Karten, Käufen und neuen Stadtstufen (abschaltbar, 2D-Ansicht weiterhin verfügbar)
- 3 NPCs mit eigener Persönlichkeit, Autopilot oder manuelles Spiel, 1× bis 10× Tempo

Das komplette Konzept mit Wirtschaftskreislauf, Formeln und Umsetzungsplan steht in **[KONZEPT.md](KONZEPT.md)**.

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
node tools/sim.mjs 3000 1    # eine Partie über 3000 Runden mit Verlauf
node tools/sim.mjs 2500 10   # Durchschnittswerte über 10 Partien
```

Alle Balancing-Werte stehen in `js/config.js` (`BAL`).

## Aufbau

| Datei | Inhalt |
|---|---|
| `js/config.js` | Brett, Viertel, Balancing, Upgrades, NPCs |
| `js/game.js` | Spiel-Engine ohne DOM (auch in Node lauffähig) |
| `js/cards.js` | Karten und gewichtetes Ziehen |
| `js/ai.js` | Entscheidungen von NPCs und Autopilot |
| `js/ui.js` | Darstellung (2D, Panels, Dialoge) |
| `js/board3d.js` | 3D-Brett, Modelle, Würfel, Karten, Kameraregie |
| `js/vendor/` | Three.js 0.187 (minifiziert, MIT-Lizenz) |
| `js/main.js` | Spielschleife, Speichern, Offline-Simulation |
