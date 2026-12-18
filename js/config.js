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

// Balancing – alle Geldwerte werden zusätzlich mit dem Konjunkturindex multipliziert
export const BAL = {
  startCash: 1500,
  salary: 200,
  growth: 0.01,            // Indexwachstum je Runde
  passiveRate: 0.15,       // Anteil der Miete, der jede Runde passiv ausgezahlt wird
  streetRent: 0.08,
  hubRent: 0.06,
  hubMult: [1, 2, 3.5, 6],
  utilRent: 0.01,
  utilBoth: 2.5,
  levelBase: 3.5,
  levelGrowth: 1.9,
  buildRate: 0.5,
  buildGrowth: 2.6,
  groupRentMult: 2,
  groupBuildDiscount: 0.8,
  rentCapNW: 0.3,          // Mietdeckel: max. 30 % des Vermögens des Zahlers
  debtInterest: 0.005,
  takeoverMult: 1.5,
  hostileMult: 3,          // feindliche Übernahme geschützter Grundstücke (nur unter Ø-Vermögen)
  jailFee: 50,
  jailTurns: 3,
  incomeTax: 0.1,
  wealthTax: 0.03,
  eraLog: 0.75,            // alle 10^0.75 (≈ ×5,6) Index eine neue Stadtstufe
  baseLevelCap: 4,
  capPerEra: 1,
  underdogStrength: 0.25,
  underdogMax: 4,
  boomChance: 0.04,
  npcCatchup: 0.7,         // NPCs erhalten 70 % der Upgrades/Ruhm des Spielers
  fameBonus: 0.02,         // +2 % je jemals erhaltenem Stern
  turnMs: 900,
  offlineBaseHours: 4,
  maxNW: 1e280,
};

export const ERAS = [
  'Dorf', 'Kleinstadt', 'Stadt', 'Großstadt', 'Metropole', 'Megacity', 'Weltstadt',
  'Hyperstadt', 'Orbitalstadt', 'Sternenstadt', 'Galaxiestadt', 'Kosmopolis',
];

export function eraName(era) {
  if (era < ERAS.length) return ERAS[era];
  return `Kosmopolis ${roman(era - ERAS.length + 2)}`;
}

export const BUILDINGS = [
  'Bauland', 'Kiosk', 'Laden', 'Wohnhaus', 'Bürohaus', 'Hotel', 'Einkaufszentrum',
  'Hochhaus', 'Wolkenkratzer', 'Konzernzentrale', 'Arkologie',
];

export function buildingName(level) {
  if (level < BUILDINGS.length) return BUILDINGS[level];
  return `Megastruktur ${roman(level - BUILDINGS.length + 1)}`;
}

export const CITY_NAMES = [
  'Neuhafen', 'Lichtenfeld', 'Sonnenburg', 'Kupferstadt', 'Weidenau', 'Goldbrück',
  'Silberstein', 'Morgenrot', 'Eisenhain', 'Kristallsee', 'Sternfeld', 'Aurelia',
];

export const HUMAN = { name: 'Du', color: '#ffb703', emoji: '🧑‍💼' };

export const NPCS = [
  { name: 'Baronin Kling', color: '#ef476f', emoji: '🎩', reserve: 0.15, takeover: 0.6 },
  { name: 'Herr Zaster', color: '#06d6a0', emoji: '💼', reserve: 0.3, takeover: 0.35 },
  { name: 'Lotte Lukrativ', color: '#9b5de5', emoji: '👒', reserve: 0.45, takeover: 0.15 },
];

export const UPGRADES = [
  { id: 'rent', name: 'Mietrecht', icon: '📜', desc: '+15 % Mieteinnahmen', base: 2, growth: 1.6, max: 50 },
  { id: 'salary', name: 'Gehaltserhöhung', icon: '💶', desc: '+30 % Startgeld', base: 1, growth: 1.5, max: 50 },
  { id: 'fund', name: 'Immobilienfonds', icon: '🏦', desc: '+25 % passive Erträge', base: 3, growth: 1.6, max: 40 },
  { id: 'negotiate', name: 'Verhandlungsgeschick', icon: '🤝', desc: '−6 % Kauf- & Baukosten', base: 2, growth: 1.7, max: 10 },
  { id: 'capital', name: 'Startkapital', icon: '💰', desc: 'Startkapital ×2', base: 3, growth: 2, max: 15 },
  { id: 'luck', name: 'Glückspilz', icon: '🍀', desc: '+4 % Chance auf gute Karten', base: 3, growth: 1.8, max: 8 },
  { id: 'builder', name: 'Baumeister', icon: '🏗️', desc: '+1 maximale Ausbaustufe', base: 8, growth: 2.5, max: 5 },
  { id: 'estate', name: 'Erbe', icon: '🗝️', desc: 'Jede neue Stadt mit +1 Grundstück starten', base: 5, growth: 2.2, max: 5 },
  { id: 'speed', name: 'Turbo', icon: '⏩', desc: '−10 % Zugdauer', base: 4, growth: 1.9, max: 6 },
  { id: 'night', name: 'Nachtschicht', icon: '🌙', desc: '+2 h Offline-Fortschritt', base: 2, growth: 1.7, max: 10 },
];

export function roman(n) {
  const map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out;
}
