# BusinessCity – Spielkonzept & Umsetzungsplan (Version 2)

> Ein Immobilien-Brettspiel nach klassischen Regeln: würfeln, kaufen, Viertel komplettieren, bauen und die Konkurrenz in den Bankrott treiben.
> Wer als Letzte*r übrig bleibt, zieht per **Rebirth** in eine größere Stadt mit exponentiell höheren Preisen
> und kauft sich mit **Rebirth-Punkten** dauerhafte Vorteile. Während man weg ist, laufen **Mieten passiv** weiter.

Straßennamen, Karten, Figuren und Optik sind eigene Entwürfe im klassischen Brettspielstil. Bewusst übernommen sind nur die allgemeinen Spielmechaniken.

---

## 1. Spielprinzip

| Element | Umsetzung |
|---|---|
| Brett | 40 Felder, 8 Viertel mit 2–3 Straßen, 4 Logistik-Felder, 2 Versorger, Steuern, Karten, 4 Ecken |
| Ecken | 🏁 Start (Gehalt) · 🏛️ Finanzamt (Gefängnis) · 🎡 Stadtfest (gewinnt den Topf) · 👮 Steuerprüfung (ab ins Finanzamt) |
| Spieler | Du + 3 Computergegner, jeder mit eigenem Charakter an einer Brettseite |
| Ziel | Alle Gegner bankrott machen → Rebirth in die nächste Stadt |

### 1.1 Ablauf eines Zuges (Zustandsautomat in `game.js`)

```mermaid
stateDiagram-v2
    [*] --> roll
    roll --> acting: Würfeln
    acting --> pending: Entscheidung nötig (Kauf, Steuer, Karte, Übernahme, Schulden)
    pending --> acting: Spieler entscheidet
    acting --> roll: Pasch (nochmal würfeln)
    acting --> end: Zug ausgeführt
    end --> roll: Zug beenden → nächster Spieler
    acting --> over: nur noch ein Spieler übrig / du bist pleite
    over --> [*]: Rebirth oder neuer Versuch
```

- **Würfeln**: 2 Würfel. Pasch = nochmal würfeln, drei Pasch = Finanzamt.
- **Finanzamt**: Pasch würfeln (3 Versuche), Kaution zahlen oder Freikarte nutzen. Nach dem 3. Fehlversuch wird die Kaution fällig.
- **Phase „Zug beenden“**: In der eigenen Runde kann man bauen, verkaufen, beleihen, tilgen. Erst dann geht es weiter.
- Computergegner handeln zeitversetzt (1×/2×/4× Tempo, pausierbar), damit man jeden Schritt verfolgen kann. **Es gibt keinen Automodus für den Menschen.**

## 2. Entscheidungen des Spielers

| Situation | Optionen |
|---|---|
| Freies Grundstück | Kaufen oder verzichten. Der Dialog zeigt die Besitzurkunde und warnt, wenn ein Gegner das Feld zum Komplettieren braucht. |
| Fremdes Feld ohne komplettes Viertel | Übernahmeangebot beim Landen: für 160 % des Werts kaufen, das Geld geht an den Besitzer |
| Handel (jederzeit im eigenen Zug) | Fremde Straßen abkaufen, solange ihr Viertel beim Besitzer nicht komplett ist. Preis = Wert × (1,5 + 0,8, falls es dir das Viertel komplettiert, + 0,4 je weiterer Straße des Verkäufers im Viertel) |
| Kaufangebot eines Gegners | Annehmen oder ablehnen; der Dialog warnt, wenn der Gegner damit ein Viertel komplett hätte |
| Einkommensteuer | Pauschale (200 × Stadtfaktor) oder 10 % des Vermögens |
| Entscheidungskarten | z. B. Startup-Beteiligung (Risiko ×3), Gebäudeversicherung, Zwangsversteigerung (70 % des Preises) |
| Zahlung nicht gedeckt | Häuser verkaufen (50 %) / Grundstücke beleihen, bis es reicht – oder Bankrott erklären |
| Finanzamt | Pasch versuchen, Kaution, Freikarte |
| Jederzeit im eigenen Zug | Bauen (gleichmäßig), Häuser verkaufen, beleihen, tilgen |

## 3. Wirtschaftskreislauf

```mermaid
flowchart LR
    Bank((Bank)) -- Gehalt über Start --> S[Spieler]
    Bank -- Hypotheken, Hausverkauf --> S
    S -- Kaufpreise, Bauen, Tilgung --> Bank
    S -- Miete --> O[Besitzer]
    S -- Steuern, Strafen, Kaution --> Topf((Stadtfest-Topf))
    Topf -- landet auf Stadtfest --> S
    S -- Übernahme 160 % --> O
    S -. Bankrott: Restgeld .-> O
    S -. Bankrott: Grundstücke werden frei .-> Bank
```

**Jeder Geldfluss** läuft über `Game.transfer(from, to, amount, reason)` und erzeugt ein `money`-Event.
Die Oberfläche macht daraus fliegende Geldscheine (2D: zwischen den Spielerplätzen; 3D: zwischen den Geldstapeln am Tisch, der Bank und dem Topf) und schwebende +/−-Beträge.

### 3.1 Formeln (Werte in `js/config.js` → `BAL`)

| Größe | Formel |
|---|---|
| Stadtfaktor | `m = 2,5^(Stadt − 1)` – gilt für alle Preise, Mieten, Gehälter, Steuern und Karten |
| Grundmiete | `preis × (0,03 + 0,000175 × preis)` (z. B. 60 → 2, 400 → 40) |
| Miete mit Bebauung | Grundmiete × [1, 5, 15, 45, 80, 125] für 0–4 Häuser / Hotel; unbebautes komplettes Viertel ×2, 2 von 3 Straßen ×1,5 |
| Logistik | 25 / 50 / 100 / 200 je nach Anzahl im Besitz |
| Versorger | Augenzahl × 4 (einer) bzw. × 10 (beide) |
| Hauskosten | 50 / 100 / 150 / 200 je Brettseite |
| Hypothek | 50 % des Preises, Tilgung 55 % |
| Mietspiegel | ab Runde 25: alle Mieten × 1,04^(Runde − 25) – so endet jede Partie |
| Gehalt | 200 × m (+20 % je Vorteilsstufe) |

### 3.2 Bankrott

Reicht das Bargeld nicht, verkaufen Computergegner automatisch Häuser und beleihen Grundstücke.
Reicht auch das nicht, sind sie raus: Restgeld geht an den Gläubiger, **alle Grundstücke werden wieder frei** (ohne Häuser, ohne Hypothek) und können neu gekauft werden.
Der Mensch entscheidet selbst, was verkauft oder beliehen wird, oder erklärt Bankrott.

### 3.3 Handel gegen das Festfahren

Ohne Handel war das Brett nach rund 25 Runden ausverkauft und die Viertel zersplittert: In Runde 30 besaßen **65 % der Spieler kein einziges komplettes Viertel**, konnten also nie bauen, während Gegner mit Hotels über 1.000 € Miete kassierten.
Seit es Handel gibt (Spieler kaufen fehlende Straßen ab, NPCs fragen einmal pro Zug mit 50 % Chance nach dem fehlenden Feld für ein Viertel), sind es **30 %**.

### 3.4 Aufholchance

Wer hinten liegt, zieht öfter gute Karten: P(gut) = 0,3 + 0,35 × Rangposition + Glück (max. 85 %).
Zwei Aufholkarten erscheinen nur für Abgeschlagene: *Förderprogramm* (15 % des Abstands zum Führenden) und *Solidaritätsabgabe* (6 % des Bargelds des Führenden).

## 4. Karten (eigene Karten, klassischer Stil)

| Chance ❓ | Stadtereignis 📰 |
|---|---|
| Freie Fahrt (bis Start), Luxus-Besichtigung, Einladung zum Stadtfest, Vernissage | Fehler der Bank, Erbschaft, Beratungshonorar, Steuerrückerstattung, Flohmarkt |
| Lieferauftrag (nächstes Logistik-Feld), Falsch abgebogen (3 zurück) | Zahnarzt, Schulgeld, Kurbeitrag, Belege verloren (Finanzamt) |
| Steuerfahndung (Finanzamt), Freikarte | Gute Kontakte (Freikarte), Geburtstag (jeder schenkt dir etwas) |
| Dividende, Bausparvertrag, Strafzettel | Straßenausbau (je Haus/Hotel), Immobilienblase (alle 5 % in den Topf) |
| Renovierungspflicht (je Haus/Hotel), Vereinsvorsitz (jedem zahlen) | **Entscheidung**: Gebäudeversicherung, Zwangsversteigerung |
| **Entscheidung**: Startup-Beteiligung · **Aufholen**: Förderprogramm · Bauamt genehmigt (Gratishaus) | **Aufholen**: Solidaritätsabgabe |

## 5. Rebirth & NG+

| | |
|---|---|
| Auslöser | Alle 3 Gegner sind bankrott |
| Neue Stadt | Gleiches Brett, Stadtfaktor ×2,5 (Dorf → Kleinstadt → Stadt → Großstadt → Metropole → …), neue Gegner |
| Gegner im NG+ | +6 % Startgeld und Miete je Stadtstufe |
| Hotels | werden mit der Stadtgröße prächtiger: Hotel → Grandhotel → Hochhaus-Hotel → Wolkenkratzer → Konzernzentrale → Arkologie → Megastruktur |
| Rebirth-Punkte | Grundwert 3 + 2 × (Stadt − 1), Tempo-Bonus +3/+2/+1 bei Sieg bis Runde 30/45/60, Besitz-Bonus +1 je 7 eigener Grundstücke |
| Niederlage | 1 RP je bereits besiegtem Gegner, die Stadt wird neu versucht |
| Charakterwahl | vor dem ersten Spiel und bei jedem Rebirth |

### 5.1 Vorteile (dauerhaft)

| Vorteil | Wirkung | max |
|---|---|---|
| 💰 Startkapital | +25 % Startgeld | 20 |
| 💶 Gehaltserhöhung | +20 % Gehalt | 20 |
| 📜 Mietrecht | +10 % Mieteinnahmen | 20 |
| 🤝 Verhandlungsgeschick | −6 % Kaufpreise | 8 |
| 🏗️ Bauunternehmer | −8 % Baukosten | 8 |
| 🍀 Glückspilz | +5 % gute Karten | 6 |
| ⚖️ Steueranwalt | +1 Freikarte zu Beginn | 3 |
| 🗝️ Erbe | +1 zufälliges Grundstück zu Beginn | 4 |
| 🌙 Hausverwaltung | +25 % Offline-Mieten, +2 h Offline-Zeit | 10 |

Kosten: `basis × wachstum^Stufe` RP.

## 6. Idle: Offline-Einnahmen

Das Spiel pausiert, wenn man weg ist (die Gegner spielen nicht weiter). Beim Zurückkommen (ab 1 Minute) gibt es
**pro Stunde einmal die aktuelle Miete jedes eigenen Grundstücks**, höchstens 4 h (+2 h je Stufe „Hausverwaltung“).
Wer gut ausgebaut hat, startet so mit einem Polster in die nächste Runde.

## 7. Computergegner (`ai.js`)

| Persönlichkeit | Reserve | Übernahmen |
|---|---|---|
| risikofreudig | 10 % | häufig |
| ausgewogen | 25 % | manchmal |
| vorsichtig | 40 % | selten |

- Kaufen, wenn danach die Reserve bleibt, und immer, wenn es ein Viertel komplettiert oder einen Gegner blockiert
- Bauen nach bestem Mietzuwachs pro Euro, gleichmäßig
- Geldnot: erst Häuser verkaufen, dann Grundstücke mit geringstem Wert beleihen
- Finanzamt: früh im Spiel schnell raus (Freikarte/Kaution), spät lieber sitzen bleiben
- Reserve wächst mit der höchsten gegnerischen Miete auf dem Brett

## 8. Darstellung

### 8.1 Spieltisch statt Seitenleiste
- Wie am echten Tisch hat jede*r Spieler*in einen **Platz an seiner Brettseite**: du unten, die Gegner links, oben und rechts
- Jeder Platz zeigt Charakter, Rang, Bargeld, Vermögen, Freikarten/Finanzamt und **alle Grundstücke als Mini-Besitzkarten**, nach Vierteln gefächert. Komplette Viertel leuchten golden, Häuser und Hotels sind als Punkte auf der Karte, beliehene Karten liegen verdeckt
- Klick auf eine Karte: Besitzurkunde (mit „Abkaufen“ bei Gegnern). Klick auf den eigenen Platz: Besitz verwalten. Klick auf einen Gegner: alle seine Karten
- **Minimalistisch**: Besitz, Aufstieg, Statistik, Protokoll und Einstellungen liegen in einer ausklappbaren Schublade (Symbole oben rechts); in den Ecken stehen nur Stadt, Rebirth-Punkte, letzte Ereignisse und Mietspiegel/Topf
- Hochformat: Gegner-Plätze in einer Reihe über dem Brett, dein Platz darunter

### 8.2 Klassisches Brett (2D)
Cremefarbene Felder mit feinen Linien, Farbbänder mit gezeichneten Häusern und Hotels, Besitzerstreifen an der Außenkante, Mittelfeld mit Schriftband, Würfeln, Aktionen und der zuletzt gezogenen Karte.

### 8.3 3D-Spieltisch
- Das Brett liegt in einem lackierten Rahmen mit Goldkante auf einem **Holztisch**; die 3D-Szene füllt den ganzen Bildschirm, die Spielerplätze schweben halbtransparent darüber
- Jede*r Spieler*in sitzt als **Charakter im Chefsessel** in der eigenen Farbe am Tisch (Augen blinzeln, Kopf bewegt sich), vor sich auf dem Tisch die **Besitzkarten** mit Häuser-/Hotel-Markern, daneben Geldscheine und Münzen (Stapelhöhe folgt dem Bargeld), darüber ein Namensschild mit Bargeld
- Animationen: Winken am Zug, Jubeln bei Einnahmen, Kopf hängen lassen bei Zahlungen, nach vorn auf den Tisch sinken mit „PLEITE“ bei Bankrott, Dauerjubel beim Sieg
- Spielfiguren sind Mini-Versionen der Charaktere auf goldenen Sockeln
- Häuser mit Satteldach in Besitzerfarbe, Schornstein, Tür und Fenstern; Hotels je nach Stadtgröße; beliehene Felder mit umgekippter Fahne und „BELIEHEN“
- Bank (Säulengebäude mit Treppe) und Stadtfest-Topf (goldene Schale, Münzen wachsen mit dem Inhalt) in der Brettmitte; abgerundete Würfel, Kartenstapel und Banknoten mit €-Druck
- Licht: Umgebungslicht (RoomEnvironment), Sonne mit Schatten, warme Tischlampe
- **Kameraregie** mit Prioritäten: Bankrott (Sitzplatz) > Karte > Kauf/Feld > Würfelwurf/Folgen. Sie startet erst, wenn die Figur angekommen ist; das Spiel wartet so lange (`app.hold`). Die Kamera hält genug Abstand, damit der Tisch im freien Bereich zwischen den Plätzen liegt

## 9. Technik

- HTML/CSS/JavaScript-Module ohne Build-Schritt, Three.js lokal unter `js/vendor/`, Schriften (Inter, Fraunces) lokal unter `fonts/` – keine externen Server
- GitHub Pages per Actions-Workflow, vorher ein Simulations-Smoke-Test
- Speichern in `localStorage` (`businesscity-save-v2`), Export/Import als Text
- Engine ohne DOM → `tools/sim.mjs` spielt komplette Partien mit 4 KIs

### 9.1 Balancing-Ergebnisse (`node tools/sim.mjs 300 <stadt>`)

| Stadt | Partielänge (Median / 90 %) | erster Bankrott (Median) | unbeendet / NaN |
|---|---|---|---|
| 1 | 46 / 61 Runden | Runde 38 | 0 / 0 |
| 3 | 44 / 60 Runden | Runde 36 | 0 / 0 |
| 5 | 40 / 54 Runden | Runde 33 | 0 / 0 |

Ohne Vorteile gewinnt die KI auf dem Platz des Menschen in Stadt 1 rund 26 %, in Stadt 5 rund 15 % (stärkere Gegner). Die Rebirth-Vorteile gleichen das aus.

### 9.2 Ideen für später
Auktionen beim Verzicht, Tauschgeschäfte (Feld gegen Feld), Mehrspieler im selben Browser, Erfolge, Soundeffekte.
