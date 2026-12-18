// BusinessCity – Konfiguration & Balancing

export const GROUPS = {
  altstadt: { name: 'Altstadt', color: '#9c6644' },
  hafen:    { name: 'Hafenviertel', color: '#4cc9f0' },
  kunst:    { name: 'Künstlerviertel', color: '#f15bb5' },
  campus:   { name: 'Uni-Campus', color: '#fb8500' },
  markt:    { name: 'Marktviertel', color: '#e63946' },
  park:     { name: 'Parkstadt', color: '#fee440' },
  bank:     { name: 'Bankenviertel', color: '#06d6a0' },
  skyline:  { name: 'Skyline', color: '#4361ee' },
  hub:      { name: 'Logistik', color: '#5c677d' },
  util:     { name: 'Versorger', color: '#8d99ae' },
};

export const FIELDS = [
  { type: 'start', name: 'Start', icon: '🏁' },
  { type: 'street', name: 'Mühlengasse', group: 'altstadt', price: 60 },
  { type: 'event', name: 'Stadtereignis', icon: '📰' },
  { type: 'street', name: 'Gerberweg', group: 'altstadt', price: 60 },
  { type: 'tax', name: 'Einkommensteuer', taxKind: 'income', icon: '🧾' },
  { type: 'hub', name: 'Hauptbahnhof', group: 'hub', price: 200, icon: '🚉' },
  { type: 'street', name: 'Kaistraße', group: 'hafen', price: 100 },
  { type: 'chance', name: 'Chance', icon: '❓' },
  { type: 'street', name: 'Fischmarkt', group: 'hafen', price: 100 },
  { type: 'street', name: 'Leuchtturmweg', group: 'hafen', price: 120 },
  { type: 'jail', name: 'Finanzamt', icon: '🏛️' },
  { type: 'street', name: 'Atelierplatz', group: 'kunst', price: 140 },
  { type: 'util', name: 'Stadtwerke', group: 'util', price: 150, icon: '⚡' },
  { type: 'street', name: 'Galeriestraße', group: 'kunst', price: 140 },
  { type: 'street', name: 'Theaterallee', group: 'kunst', price: 160 },
  { type: 'hub', name: 'Hafen-Terminal', group: 'hub', price: 200, icon: '⚓' },
  { type: 'street', name: 'Hörsaalweg', group: 'campus', price: 180 },
  { type: 'event', name: 'Stadtereignis', icon: '📰' },
  { type: 'street', name: 'Bibliotheksplatz', group: 'campus', price: 180 },
  { type: 'street', name: 'Campusring', group: 'campus', price: 200 },
  { type: 'festival', name: 'Stadtfest', icon: '🎡' },
  { type: 'street', name: 'Kornmarkt', group: 'markt', price: 220 },
  { type: 'chance', name: 'Chance', icon: '❓' },
  { type: 'street', name: 'Händlerstraße', group: 'markt', price: 220 },
  { type: 'street', name: 'Messeplatz', group: 'markt', price: 240 },
  { type: 'hub', name: 'Flughafen', group: 'hub', price: 200, icon: '✈️' },
  { type: 'street', name: 'Lindenallee', group: 'park', price: 260 },
  { type: 'street', name: 'Rosengarten', group: 'park', price: 260 },
  { type: 'util', name: 'Datenzentrum', group: 'util', price: 150, icon: '💾' },
  { type: 'street', name: 'Schlosspark', group: 'park', price: 280 },
  { type: 'gotojail', name: 'Steuerprüfung', icon: '👮' },
  { type: 'street', name: 'Börsenplatz', group: 'bank', price: 300 },
  { type: 'street', name: 'Kontorstraße', group: 'bank', price: 300 },
  { type: 'event', name: 'Stadtereignis', icon: '📰' },
  { type: 'street', name: 'Tresorallee', group: 'bank', price: 320 },
  { type: 'hub', name: 'Güterbahnhof', group: 'hub', price: 200, icon: '🚂' },
  { type: 'chance', name: 'Chance', icon: '❓' },
  { type: 'street', name: 'Panoramaturm', group: 'skyline', price: 350 },
  { type: 'tax', name: 'Vermögensabgabe', taxKind: 'wealth', icon: '💸' },
  { type: 'street', name: 'Goldene Meile', group: 'skyline', price: 400 },
];

export const JAIL_FIELD = 10;

export const OWNABLE = FIELDS.map((f, i) => (f.price ? i : -1)).filter((i) => i >= 0);

export const GROUP_FIELDS = {};
FIELDS.forEach((f, i) => {
  if (f.group) (GROUP_FIELDS[f.group] ||= []).push(i);
});

export const STREET_GROUPS = Object.keys(GROUPS).filter((g) => g !== 'hub' && g !== 'util');

export function sideOf(fi) {
  return Math.floor(fi / 10);
}

// Balancing (klassische Brettspielregeln). Alle Geldwerte × Stadtfaktor (wächst mit jedem Rebirth)
export const BAL = {
  startCash: 1500,
  salary: 200,
  cityGrowth: 2.5,          // Preisfaktor je Stadtstufe: 2,5^(Stufe−1)
  levelMult: [1, 5, 15, 45, 80, 125], // Miete: unbebaut, 1–4 Häuser, Hotel
  maxLevel: 5,
  houseCost: [50, 100, 150, 200], // je Brettseite
  hubRent: [25, 50, 100, 200],
  utilMult: [4, 10],
  groupRentMult: 2,         // unbebautes komplettes Viertel
  partialRentMult: 1.5,     // 2 von 3 Straßen eines Viertels
  tradeBase: 1.5,           // Handel: Verkaufspreis = Wert × (1,5
  tradeCompletes: 0.8,      //   + 0,8, wenn es dem Käufer das Viertel komplettiert
  tradeOwnerShare: 0.4,     //   + 0,4 je weiterer Straße des Verkäufers im Viertel)
  npcTradeChance: 0.5,      // Chance je NPC-Zug, ein fehlendes Feld anzufragen
  mortgageRate: 0.5,
  unmortgageRate: 0.55,
  sellRate: 0.5,
  takeoverMult: 1.6,        // Übernahmeangebot für Grundstücke ohne komplettes Viertel
  jailFee: 50,
  jailTurns: 3,
  incomeTaxFixed: 200,
  incomeTaxPct: 0.1,
  wealthTax: 150,
  rentIndexStart: 25,       // ab dieser Runde steigt der Mietspiegel
  rentIndexGrowth: 0.04,    // +4 % je Runde → jede Partie endet irgendwann
  offlineRate: 1,           // Offline: einmal die Miete jedes eigenen Grundstücks je Stunde
  offlineBaseHours: 4,
  npcLevelBonus: 0.06,      // NPCs: +6 % Startgeld & Miete je Stadtstufe
  turnMs: 1100,             // Grundtakt der NPC-Aktionen
};

export function cityMult(level) {
  return Math.pow(BAL.cityGrowth, level - 1);
}

export const CITY_SIZES = [
  'Dorf', 'Kleinstadt', 'Stadt', 'Großstadt', 'Metropole', 'Megacity', 'Weltstadt',
  'Hyperstadt', 'Orbitalstadt', 'Sternenstadt', 'Galaxiestadt', 'Kosmopolis',
];

export function citySize(level) {
  const i = level - 1;
  if (i < CITY_SIZES.length) return CITY_SIZES[i];
  return `Kosmopolis ${roman(i - CITY_SIZES.length + 2)}`;
}

// Hotel-Modell wird mit der Stadtgröße prächtiger
export const BUILDINGS = ['Bauland', '1 Haus', '2 Häuser', '3 Häuser', '4 Häuser', 'Hotel'];
export const HOTEL_NAMES = ['Hotel', 'Grandhotel', 'Hochhaus-Hotel', 'Wolkenkratzer', 'Konzernzentrale', 'Arkologie', 'Megastruktur'];

export function buildingName(level, cityLevel = 1) {
  if (level < 5) return BUILDINGS[level];
  return HOTEL_NAMES[Math.min(HOTEL_NAMES.length - 1, cityLevel - 1)];
}

export function eraName(level) { return citySize(level); }

export const CITY_NAMES = [
  'Neuhafen', 'Lichtenfeld', 'Sonnenburg', 'Kupferstadt', 'Weidenau', 'Goldbrück',
  'Silberstein', 'Morgenrot', 'Eisenhain', 'Kristallsee', 'Sternfeld', 'Aurelia',
];

// Auswählbare Charaktere (sitzen an den vier Brettseiten)
export const CHARACTERS = [
  { id: 'max', name: 'Max Moneten', emoji: '🧑‍💼', color: '#ffb703', desc: 'Geschäftsmann mit Krawatte', skin: '#f1c27d', outfit: '#264653', hat: 'hair' },
  { id: 'berta', name: 'Bauherrin Berta', emoji: '👷‍♀️', color: '#fb8500', desc: 'Baut schneller, als die Stadt plant', skin: '#e0ac69', outfit: '#f77f00', hat: 'hardhat' },
  { id: 'erna', name: 'Oma Erna', emoji: '👵', color: '#c77dff', desc: 'Hat schon jede Krise überlebt', skin: '#f6d1b1', outfit: '#7b2cbf', hat: 'bun' },
  { id: 'robo', name: 'Robo Rendite', emoji: '🤖', color: '#4cc9f0', desc: 'Rechnet Rendite in Echtzeit', skin: '#b8c4d6', outfit: '#3a506b', hat: 'antenna' },
  { id: 'kim', name: 'Kosmo-Kim', emoji: '🧑‍🚀', color: '#e9ecef', desc: 'Will Immobilien auf dem Mond', skin: '#d4a373', outfit: '#dee2e6', hat: 'helmet' },
  { id: 'chiara', name: 'Chefköchin Chiara', emoji: '👩‍🍳', color: '#ef476f', desc: 'Kocht die Konkurrenz weich', skin: '#ffcd94', outfit: '#ffffff', hat: 'chef' },
  { id: 'kasimir', name: 'Käpt\'n Kasimir', emoji: '🏴‍☠️', color: '#06d6a0', desc: 'Kapert jedes Grundstück', skin: '#c68642', outfit: '#1b4332', hat: 'pirate' },
  { id: 'mia', name: 'Mia Mieze', emoji: '🐱', color: '#f4a261', desc: 'Landet immer auf den Pfoten', skin: '#f4a261', outfit: '#e76f51', hat: 'ears' },
];

export const NPC_STYLES = [
  { reserve: 0.1, takeover: 0.6, label: 'risikofreudig' },
  { reserve: 0.25, takeover: 0.35, label: 'ausgewogen' },
  { reserve: 0.4, takeover: 0.15, label: 'vorsichtig' },
];

// Rebirth-Vorteile (bleiben dauerhaft, wirken im NG+)
export const UPGRADES = [
  { id: 'capital', name: 'Startkapital', icon: '💰', desc: '+25 % Startgeld', base: 1, growth: 1.5, max: 20 },
  { id: 'salary', name: 'Gehaltserhöhung', icon: '💶', desc: '+20 % Gehalt beim Überqueren von Start', base: 1, growth: 1.5, max: 20 },
  { id: 'rent', name: 'Mietrecht', icon: '📜', desc: '+10 % Mieteinnahmen', base: 2, growth: 1.6, max: 20 },
  { id: 'negotiate', name: 'Verhandlungsgeschick', icon: '🤝', desc: '−6 % Kaufpreise', base: 2, growth: 1.6, max: 8 },
  { id: 'builder', name: 'Bauunternehmer', icon: '🏗️', desc: '−8 % Baukosten', base: 2, growth: 1.6, max: 8 },
  { id: 'luck', name: 'Glückspilz', icon: '🍀', desc: '+5 % Chance auf gute Karten', base: 2, growth: 1.7, max: 6 },
  { id: 'lawyer', name: 'Steueranwalt', icon: '⚖️', desc: 'Starte mit +1 Freikarte fürs Finanzamt', base: 3, growth: 2, max: 3 },
  { id: 'estate', name: 'Erbe', icon: '🗝️', desc: 'Starte jede Stadt mit +1 zufälligen Grundstück', base: 4, growth: 2, max: 4 },
  { id: 'manager', name: 'Hausverwaltung', icon: '🌙', desc: '+25 % Offline-Mieten und +2 h Offline-Zeit', base: 2, growth: 1.7, max: 10 },
];

export function roman(n) {
  const map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out;
}
