# BusinessCity – Spielkonzept & Umsetzungsplan

> Ein Brettspiel-Wirtschaftsspiel im Browser: Würfeln, Grundstücke kaufen, ausbauen,
> Miete kassieren – aber als **Idle-Game**, das nie endet. Niemand geht pleite,
> die Zahlen wachsen exponentiell, und wer hinten liegt, hat über Karten und
> Mechaniken immer eine echte Chance aufzuholen.

---

## 1. Vision

Klassische Grundstücks-Brettspiele enden, wenn alle außer einem pleite sind. Das macht
sie kurz und oft frustrierend: Wer früh Pech hat, ist raus. BusinessCity dreht das um:

| Klassisch | BusinessCity |
|---|---|
| Ziel: alle anderen ruinieren | Ziel: möglichst groß wachsen, Platz 1 halten, Sterne sammeln |
| Spiel endet mit Bankrott | Spiel endet nie – Kredite statt Bankrott |
| Feste Preise | Konjunkturindex – alle Werte wachsen exponentiell |
| Max. Hotel | Ausbaustufen wachsen mit der Stadt (Kiosk → Arkologie → Megastruktur) |
| Zufall ist neutral | Karten sind **gewichtet**: Hintere bekommen öfter gute Karten |
| Man muss jeden Zug machen | Läuft automatisch weiter, auch offline |

## 2. Spielprinzip

* **Spielbrett**: 40 Felder im Rundkurs: 22 Straßen in 8 Vierteln, 4 Logistik-Hubs,
  2 Versorger, Chance- und Stadtereignis-Felder, Steuern, Finanzamt, Stadtfest.
* **Spieler**: Du + 3 NPCs mit eigener Persönlichkeit (risikofreudig, ausgewogen, vorsichtig).
* **Ablauf**: Jeder würfelt mit 2 Würfeln, zieht, und das Feld wirkt:
  * freies Grundstück → kaufen
  * fremdes Grundstück → Miete zahlen, evtl. **Übernahme** anbieten
  * eigenes Grundstück → nichts (Ausbau ist jederzeit möglich)
  * Karte → Chance / Stadtereignis
  * Pasch → nochmal würfeln (3 × Pasch → Finanzamt)
* **Idle**: Die Züge laufen automatisch (Tempo 1× bis 10×). Du kannst auch auf
  „Manuell“ stellen und selbst würfeln. Kaufen, Ausbauen und Übernehmen kann automatisch
  passieren (einstellbar) oder du entscheidest selbst.
* **Offline-Fortschritt**: Wenn du das Spiel schließt, wird beim nächsten Öffnen die
  verpasste Zeit **echt simuliert** (alle Züge, Karten, Käufe), standardmäßig bis zu 4 Stunden,
  per Upgrade mehr.

## 3. Wirtschaftskreislauf

```mermaid
flowchart LR
    Bank((Bank))
    Topf[(Stadtfest-Topf)]
    S1[Spieler A]
    S2[Spieler B]

    Bank -- "Gehalt beim Überqueren von Start" --> S1
    Bank -- "Passive Erträge je Runde" --> S1
    Bank -- "Kredit bei Zahlungsunfähigkeit" --> S1
    S1 -- "Kauf / Ausbau" --> Bank
    S1 -- "Zinsen + Tilgung" --> Bank
    S2 -- "Miete (gedeckelt)" --> S1
    S1 -- "Übernahmepreis 150 %" --> S2
    S1 -- "Steuern, Abgaben, Kaution" --> Topf
    Topf -- "wer auf Stadtfest landet" --> S2
    Bank -- "Aufhol-Karten" --> S2
```

### 3.1 Geldquellen (Geld entsteht)
1. **Gehalt** beim Überqueren von Start: `200 × Index × Gehaltsbonus × Underdog-Bonus`
2. **Passive Erträge**: Jede Immobilie zahlt dem Besitzer jede Runde **15 % ihrer aktuellen Miete**,
   auch ohne dass jemand darauf landet. Das ist der eigentliche Idle-Motor.
3. **Bankkredite**: Wer eine Zahlung nicht leisten kann, bekommt den Rest automatisch als Kredit.
   Der Empfänger erhält trotzdem den vollen Betrag.
4. **Karten** (Erbschaft, Risikokapital, Förderung …)

### 3.2 Geldsenken (Geld verschwindet)
1. **Kauf** freier Grundstücke und **Ausbau** (Hauptsenke, wächst exponentiell mit der Stufe)
2. **Zinsen & Tilgung** von Krediten
3. Kartenkosten wie Sanierung oder Fehlinvestition

### 3.3 Umverteilung (Geld wechselt den Besitzer)
* **Miete** zwischen Spielern, **gedeckelt auf 30 % des Vermögens** des Zahlenden
* **Übernahmen**: Landest du auf einem fremden Grundstück, darfst du es für 150 % seines Werts
  kaufen, außer der Besitzer hat das ganze Viertel (geschützt)
* **Steuern** (Einkommensteuer 10 % des Bargelds, Vermögensabgabe 3 % des Vermögens) gehen in den
  **Stadtfest-Topf**, den der nächste Besucher des Stadtfests komplett gewinnt

### 3.4 Konjunkturindex – das exponentielle Wachstum
* Jede Runde wächst der Index um **1 %**: `Index = 1,01^Runde` (plus Boom-Karten).
* **Alle** Preise, Mieten, Gehälter und Baukosten werden mit dem Index multipliziert.
* Folgen:
  * Grundstücke gewinnen automatisch an Wert → das Vermögen aller wächst exponentiell
  * Bargeld „verliert“ relativ an Wert → Investieren lohnt sich immer
  * **Schulden schrumpfen real** (Zins 0,5 % < Inflation 1 %) → wer verschuldet ist, kommt wieder raus
* Nach 230 Runden ×10, nach 700 Runden ×1000, nach 2000 Runden ×4·10⁸ …
* Zahlen werden lesbar formatiert: Tsd., Mio., Mrd., Bio., Brd., Trio. … danach `1,23e45`

### 3.5 Formeln (Startwerte, im Code in `js/config.js` → `BAL`)

| Größe | Formel |
|---|---|
| Miete Straße | `Preis × 8 % × Stufenfaktor(L) × (2 bei ganzem Viertel) × Boom × Index` |
| Stufenfaktor | `L=0: 1`, sonst `3,5 × 1,9^(L−1)` → 3,5 / 6,7 / 12,6 / 24 / 46 / 87 … |
| Ausbaukosten | `Preis × 50 % × 2,6^L × Index` (−20 % bei ganzem Viertel) |
| Hubs | `Preis × 6 % × [1, 2, 3,5, 6] je nach Anzahl Hubs` |
| Versorger | `Preis × 1 % × Augenzahl × (2,5 bei beiden)` |
| Passiver Ertrag | `15 % der Miete je Runde` |
| Mietdeckel | `max(30 % des Vermögens des Zahlers, ½ Gehalt)` |
| Kredit | 0,5 % Zinsen je Runde, wird am Rundenende automatisch aus dem Bargeld getilgt; mit Schulden kein Kauf/Ausbau |
| Vermögen | `Bargeld − Schulden + Σ (Kaufpreis + alle Ausbaukosten) × Index` |

Die Baukosten (×2,6 je Stufe) wachsen schneller als die Miete (×1,9). Jede weitere Stufe
amortisiert sich also langsamer, und Geld bleibt der knappe Faktor. Ohne das würden alle
sofort an die Stufengrenze stoßen, und Bargeld würde sich nutzlos stapeln. In der Simulation
lag es so bei ~90 % des Vermögens.

**Feindliche Übernahme:** Wer unter dem Durchschnittsvermögen liegt, darf auch geschützte
Grundstücke (komplette Viertel) für **300 %** des Werts übernehmen. Ohne diese Regel konnte ein
NPC in der Simulation dauerhaft ohne Grundstück bleiben, sobald alle Viertel vergeben waren.

## 4. Niemand geht pleite

* Kann ein Spieler nicht zahlen, wird der Rest zu **Schulden** (kein Bankrott, kein Ausscheiden).
* Der **Mietdeckel** verhindert, dass ein einzelner Treffer jemanden ruiniert.
* Schulden werden durch Inflation real kleiner und automatisch getilgt.
* **Underdog-Bonus**: Wer unter dem Durchschnittsvermögen liegt, bekommt mehr Gehalt und
  passive Erträge: `Bonus = 1 + 0,25 × min(4, Ø-Vermögen / eigenes Vermögen − 1)` → bis zu ×2.

## 5. Aufholjagd: Zufall mit System

### 5.1 Gewichtete Karten
Beim Ziehen wird zuerst die Art bestimmt:
* 15 % **neutral** (betrifft alle)
* sonst **gut** mit Wahrscheinlichkeit `30 % + 45 % × Rangposition` (Platz 1: 30 %, letzter Platz: 75 %)
  plus Upgrade „Glückspilz“, sonst **schlecht**

Damit zieht der Führende eher Steuerprüfung und Vermögensabgabe, der Letzte eher Risikokapital und Kartellamt.

### 5.2 Kartenübersicht

| Gut (Aufholkarten) | Schlecht (Bremsen) | Neutral (Weltgeschehen) |
|---|---|---|
| **Risikokapital**: 8 % des Vermögens des Spitzenreiters | **Steuerprüfung**: ab ins Finanzamt | **Konjunkturboom**: Index +4 % |
| **Kartellamt**: Spitzenreiter muss dir sein wertvollstes ungeschütztes Grundstück verkaufen, die Bank bezuschusst | **Vermögensabgabe**: 5 % des Vermögens in den Topf | **Sektorboom**: ein Viertel zahlt doppelte Miete |
| **Aufholjagd**: 25 % der Lücke zum Durchschnitt | **Großspende**: 2 % an jeden Mitspieler | **Börsencrash**: alle verlieren 10 % Bargeld |
| **Bauförderung**: 2 Gratis-Ausbaustufen | **Mieterstreik**: 2 Runden halbe Mieten | **Stadtjubiläum**: alle bekommen ein Gehalt |
| **Grundstücksschenkung**: freies Grundstück gratis | **Sanierungspflicht**: 3 % des Immobilienwerts | **Konjunkturdelle**: Index −2 % |
| **Glückssträhne**: 3 Runden doppelte Mieten | **Abriss**: teuerstes Gebäude −1 Stufe | |
| **Schuldenerlass**, **Erbschaft**, **Steuererstattung**, **Expressfahrt**, **Konjunkturhilfe** | **Fehlinvestition**, **Umweg** | |

### 5.3 Übernahmen
Jedes ungeschützte Grundstück kann übernommen werden (150 % des Werts). Der Markt bleibt dadurch
immer in Bewegung: Der Verkäufer verliert nichts (er bekommt mehr als den Wert), aber Viertel
können neu verteilt werden. Komplette Viertel sind geschützt, aber Spieler unter dem
Durchschnitt dürfen sie trotzdem feindlich übernehmen (300 %). NPCs mit weniger als
4 Grundstücken greifen zu, sobald sie es sich leisten können.

### 5.4 Sektorbooms & Krisen
Zufällig (≈ alle 25 Runden) boomt ein Viertel (Miete ×2) oder kriselt (×0,5) für 8–15 Runden.
Das verschiebt die Stärken immer wieder.

## 6. Langzeitmotivation

### 6.1 Stadtstufen (Ären)
Mit dem Index wächst die Stadt alle ×5,6 (≈ 175 Runden ≈ 10 Minuten bei 1×) eine Stufe:
**Dorf → Kleinstadt → Stadt → Großstadt → Metropole → Megacity → Weltstadt → Hyperstadt →
Orbitalstadt → Sternenstadt → Galaxiestadt → …**
* Jede Stufe erhöht die **maximale Ausbaustufe** um 1 (Start: 4)
* Gebäude: Bauland, Kiosk, Laden, Wohnhaus, Bürohaus, Hotel, Einkaufszentrum, Hochhaus,
  Wolkenkratzer, Konzernzentrale, Arkologie, Megastruktur I, II, …
* Stadtjubiläum: alle bekommen 2 Gehälter

### 6.2 Prestige: „Neue Stadt gründen“
Ab der Großstadt kannst du weiterziehen. Das Brett wird zurückgesetzt, du erhältst **Sterne**:
`Sterne = (log10(Vermögen) − 4)^1,6 × Platzfaktor` (Platz 1: ×1,5, 2: ×1,2, 3: ×1, 4: ×0,8)

* Jeder jemals erhaltene Stern gibt dauerhaft **+2 % Miete, Gehalt und Erträge** (Ruhm)
* Sterne kann man in **permanente Upgrades** investieren:

| Upgrade | Wirkung je Stufe |
|---|---|
| Verhandlungsgeschick | −6 % Kauf- & Baukosten |
| Mietrecht | +15 % Mieteinnahmen |
| Gehaltserhöhung | +30 % Startgeld |
| Startkapital | Startkapital ×2 |
| Glückspilz | +4 % Chance auf gute Karten |
| Immobilienfonds | +25 % passive Erträge |
| Baumeister | +1 maximale Ausbaustufe |
| Erbe | Jede neue Stadt mit +1 Grundstück starten |
| Turbo | −10 % Zugdauer |
| Nachtschicht | +2 h Offline-Fortschritt |

* **Die NPCs wachsen mit** (70 % deiner Upgrades und deines Ruhms), damit es spannend bleibt.
  Weil die Aufhol-Mechaniken auch für NPCs gelten, regelt sich das Gleichgewicht selbst.

## 7. NPC-Persönlichkeiten

| NPC | Reserve | Übernahmelust | Stil |
|---|---|---|---|
| 🎩 Baronin Kling | 15 % | hoch | baut aggressiv aus, übernimmt viel |
| 💼 Herr Zaster | 30 % | mittel | ausgewogen |
| 👒 Lotte Lukrativ | 45 % | niedrig | vorsichtig, hält Reserven |

Alle NPCs (und dein Autopilot) bauen nach **bestem Ertrag pro Euro** aus
(`Mietzuwachs / Ausbaukosten`).

---

## 8. Technischer Umsetzungsplan

### 8.1 Technik
* **Reines HTML/CSS/JavaScript (ES-Module)**, kein Build-Schritt, keine Abhängigkeiten
  → läuft direkt auf GitHub Pages
* Speichern im **localStorage** (Autosave alle 10 s und beim Schließen), Export/Import als Text
* Deployment per **GitHub-Actions-Workflow** (`.github/workflows/pages.yml`)

### 8.2 Architektur

```
index.html          Grundgerüst
css/style.css       Layout (Brett als 11×11-Grid), responsive für Handy
js/config.js        Brett, Viertel, Balancing-Konstanten, Upgrades, NPCs, Namen
js/format.js        Zahlenformatierung (Tsd., Mio., … e-Notation)
js/game.js          Spiel-Engine (ohne DOM → auch in Node testbar)
js/cards.js         Kartenstapel + gewichtetes Ziehen
js/ai.js            Entscheidungen für NPCs und den Autopiloten
js/ui.js            Darstellung: Brett, Figuren, Panels, Dialoge, Diagramm
js/main.js          Spielschleife, Tempo, Speichern/Laden, Offline-Simulation
tools/sim.mjs       Headless-Balancing-Simulation (node tools/sim.mjs)
```

Die Engine trennt **Zustand** (ein JSON-Objekt, direkt speicherbar) von **Darstellung**.
Ein Zug = `game.step()`. Wartet eine Entscheidung auf dich (Kaufen / Übernehmen bei
abgeschaltetem Autopilot), pausiert die Engine mit `state.pending`, bis die UI antwortet.
Offline läuft dieselbe Engine im „silent“-Modus, ohne Animationen und Log.

### 8.3 Meilensteine
1. **Konzept** (dieses Dokument)
2. **Engine**: Zustand, Würfeln, Bewegen, Felder, Kauf, Miete, Kredit, Runde, Index
3. **Karten & KI**: gewichtete Karten, NPC-Persönlichkeiten, Autopilot
4. **UI**: Brett, Figuren mit Animation, Spielerliste, Besitz, Dialoge
5. **Idle-Schicht**: Spielschleife mit Tempo, Autosave, Offline-Simulation
6. **Langzeit**: Ären, Prestige, Sterne-Upgrades, Statistik-Diagramm
7. **Balancing**: Headless-Simulation über tausende Runden (Führungswechsel, kein NaN, Schulden im Rahmen)
8. **Deployment** auf GitHub Pages

### 8.4 3D-Ansicht & Kameraregie
* **Three.js** (lokal eingebunden unter `js/vendor/`, MIT-Lizenz), wird nur geladen, wenn 3D aktiv ist.
  Ohne WebGL schaltet das Spiel automatisch auf das 2D-Brett um.
* **Brett**: 40 Felder als 3D-Kacheln mit dynamisch gezeichneten Beschriftungen (Name, Preis/Miete,
  Besitzerfarbe), Farbbänder pulsieren bei Sektorboom, Holzsockel auf grünem Spieltisch, Schatten.
* **Frei drehbar** (Maus/Touch): drehen, zoomen, verschieben; Knöpfe für ⟲/⟳ 90° drehen,
  Draufsicht und Übersicht. Klick auf ein Feld öffnet die Details.
* **Figuren-Modelle**: Unternehmer-Figur (Gold), Zylinder, Aktenkoffer, Sonnenhut, jeweils mit
  Plakette über dem Kopf. Sie hüpfen Feld für Feld, der aktive Spieler hat einen pulsierenden Ring.
* **Gebäude-Modelle** je Stufe: Fahne (gekauft) → Kiosk → Laden → Wohnhaus → Bürohaus → Hotel →
  Einkaufszentrum → Hochhaus → Wolkenkratzer → Konzernzentrale → Arkologie → leuchtende Megastrukturen.
  Dächer in Besitzerfarbe, Wachstumsanimation beim Ausbau.
* **3D-Würfel** rollen über das Mittelfeld und landen auf der echten Augenzahl.
* **3D-Karten** steigen vom Chance- bzw. Stadtereignis-Stapel auf, drehen sich um und zeigen
  Titel, Text, Spieler und ob es Glück/Pech war.
* **Kameraregie** (abschaltbar):
  | Ereignis | Kamerafahrt |
  |---|---|
  | Würfeln | folgt der ziehenden Figur (eigene Züge näher, NPCs weiter) |
  | Karte gezogen | Nahaufnahme der aufgedeckten Karte, Spiel pausiert kurz |
  | Kauf / Übernahme | Schwenk auf das Grundstück |
  | Stadtfest-Gewinn | Schwenk auf das Stadtfest |
  | Neue Stadtstufe | Rundflug um das Brett |
  | Hohes Tempo (≥ 5×) | ruhige, langsam kreisende Übersicht |
  Aufnahmen starten erst, wenn die Figur angekommen ist. Karten haben Vorrang vor Kaufschwenks.
  Wer selbst dreht oder zoomt, hat 7 s lang die Kamera für sich.

### 8.5 Balancing-Ergebnisse (tools/sim.mjs, 10 Partien à 2500 Runden)
* Ø 120–135 Führungswechsel je Partie
* Ø 40–60-mal arbeitet sich der Letzte wieder in die Top 2
* 70–120 Übernahmen je Spieler, alle Spieler behalten Grundstücke
* Schulden max. ~50 % des Vermögens, keine Spirale, keine NaN-Werte
* 3000 Runden werden in < 1 s simuliert (wichtig für den Offline-Fortschritt)

### 8.6 Ideen für später
* Aktienmarkt auf die Viertel
* Mehrere Städte gleichzeitig / Stadt-spezifische Boni
* Echte Mehrspieler-Partien (z. B. über WebRTC)
* Erfolge / Achievements
* Sounds & Partikeleffekte
