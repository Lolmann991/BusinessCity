// BusinessCity – Ereignis- und Chancekarten (eigene Karten im klassischen Stil)
// Alle Beträge × Stadtfaktor. Wer zurückliegt, zieht häufiger gute Karten (Aufholchance).
import { FIELDS, JAIL_FIELD, OWNABLE } from './config.js';
import { money } from './format.js';

const rnd = () => Math.random();
const M = (g, x) => Math.round(x * g.mult);

function others(g, pi) {
  return g.active().filter((i) => i !== pi);
}

function buildings(g, pi) {
  let houses = 0;
  let hotels = 0;
  for (const fi of g.ownedBy(pi)) {
    const l = g.s.props[fi].level;
    if (l === 5) hotels++;
    else houses += l;
  }
  return { houses, hotels };
}

function nextOfType(pos, type) {
  for (let k = 1; k <= 40; k++) {
    const i = (pos + k) % 40;
    if (FIELDS[i].type === type) return i;
  }
  return pos;
}

const gainCard = (id, deck, title, amount, flavor) => ({
  id, deck, title, kind: 'good',
  text: (g) => `${flavor} Du erhältst ${money(M(g, amount))}.`,
  apply: (g, pi) => g.gain(pi, M(g, amount), title),
});

const payCard = (id, deck, title, amount, flavor) => ({
  id, deck, title, kind: 'bad',
  text: (g) => `${flavor} Zahle ${money(M(g, amount))} in den Stadtfest-Topf.`,
  apply: (g, pi) => g.charge(pi, [{ to: 'pot', amount: M(g, amount) }], title),
});

const moveCard = (id, deck, title, target, flavor, kind = 'neutral') => ({
  id, deck, title, kind,
  text: () => `${flavor}`,
  apply: (g, pi) => g.moveTo(pi, target),
});

export const CARDS = [
  // ---------- Chance ❓ ----------
  moveCard('c-start', 'chance', 'Freie Fahrt', 0, 'Rücke vor bis auf Start und kassiere dein Gehalt.', 'good'),
  moveCard('c-meile', 'chance', 'Luxus-Besichtigung', 39, 'Ein Makler lädt dich zur Goldenen Meile ein. Rücke dorthin vor.'),
  moveCard('c-fest', 'chance', 'Einladung zum Stadtfest', 20, 'Rücke vor zum Stadtfest. Kommst du über Start, erhältst du dein Gehalt.', 'good'),
  moveCard('c-atelier', 'chance', 'Vernissage', 11, 'Rücke vor bis zum Atelierplatz. Kommst du über Start, erhältst du dein Gehalt.'),
  {
    id: 'c-hub', deck: 'chance', title: 'Lieferauftrag', kind: 'neutral',
    text: () => 'Fahre zum nächsten Logistik-Feld. Ist es frei, darfst du es kaufen.',
    apply: (g, pi) => g.moveTo(pi, nextOfType(g.P[pi].pos, 'hub')),
  },
  {
    id: 'c-back', deck: 'chance', title: 'Falsch abgebogen', kind: 'neutral',
    text: () => 'Gehe 3 Felder zurück.',
    apply: (g, pi) => g.moveBy(pi, -3),
  },
  {
    id: 'c-jail', deck: 'chance', title: 'Steuerfahndung', kind: 'bad',
    text: () => 'Gehe direkt ins Finanzamt. Ziehe nicht über Start.',
    apply: (g, pi) => g.sendToJail(pi),
  },
  {
    id: 'c-free', deck: 'chance', title: 'Freikarte', kind: 'good',
    text: () => 'Du kommst einmal kostenlos aus dem Finanzamt. Behalte diese Karte.',
    apply: (g, pi) => { g.P[pi].jailCards++; },
  },
  gainCard('c-div', 'chance', 'Dividende', 50, 'Deine Aktien werfen etwas ab.'),
  gainCard('c-bau', 'chance', 'Bausparvertrag fällig', 150, 'Dein Bausparvertrag wird ausgezahlt.'),
  payCard('c-ticket', 'chance', 'Strafzettel', 15, 'Falschparken in der Altstadt.'),
  {
    id: 'c-reno', deck: 'chance', title: 'Renovierungspflicht', kind: 'bad',
    text: (g, pi) => {
      const b = buildings(g, pi);
      return `Zahle ${money(M(g, 25))} je Haus und ${money(M(g, 100))} je Hotel (du hast ${b.houses} Häuser, ${b.hotels} Hotels).`;
    },
    apply: (g, pi) => {
      const b = buildings(g, pi);
      g.charge(pi, [{ to: 'bank', amount: M(g, 25) * b.houses + M(g, 100) * b.hotels }], 'Renovierung');
    },
  },
  {
    id: 'c-verein', deck: 'chance', title: 'Vereinsvorsitz', kind: 'bad',
    text: (g) => `Du wirst Vorsitzende*r des Heimatvereins. Zahle jedem Mitspieler ${money(M(g, 50))}.`,
    apply: (g, pi) => g.charge(pi, others(g, pi).map((o) => ({ to: o, amount: M(g, 50) })), 'Vereinsvorsitz'),
  },
  {
    id: 'c-startup', deck: 'chance', title: 'Startup-Beteiligung', kind: 'choice',
    text: (g) => `Ein Startup sucht Geld. Investiere ${money(M(g, 100))}: 50 % Chance auf das Dreifache – oder alles ist weg.`,
    choice: (g, pi) => [
      { id: 'yes', label: `Investieren (${money(M(g, 100))})`, ok: g.P[pi].cash >= M(g, 100) },
      { id: 'no', label: 'Ablehnen' },
    ],
    aiPick: (g, pi) => (g.P[pi].cash > M(g, 400) && rnd() < 0.6 ? 'yes' : 'no'),
    choose: (g, pi, c) => {
      if (c !== 'yes' || g.P[pi].cash < M(g, 100)) return 'lehnt die Beteiligung ab.';
      g.transfer(pi, 'bank', M(g, 100), 'Investition');
      if (rnd() < 0.5) {
        g.gain(pi, M(g, 300), 'Startup-Exit');
        return `Volltreffer! Das Startup wird gekauft: +${money(M(g, 300))}.`;
      }
      return 'Das Startup ist pleite. Die Investition ist verloren.';
    },
  },
  {
    id: 'c-foerder', deck: 'chance', title: 'Förderprogramm', kind: 'good', catchup: true,
    text: () => 'Die Stadt fördert junge Unternehmen: Du erhältst 15 % des Abstands zum Führenden.',
    apply: (g, pi) => {
      const lead = g.leader();
      const amt = Math.max(M(g, 50), Math.round((g.netWorth(lead) - g.netWorth(pi)) * 0.15));
      g.gain(pi, amt, 'Förderprogramm');
    },
  },
  {
    id: 'c-bauamt', deck: 'chance', title: 'Bauamt genehmigt', kind: 'good',
    text: (g) => `Ein kostenloses Haus auf deinem günstigsten bebaubaren Grundstück – sonst ${money(M(g, 100))}.`,
    apply: (g, pi) => {
      const can = g.ownedBy(pi).filter((fi) => g.groupOk(fi, pi) && g.s.props[fi].level < 5);
      if (!can.length) { g.gain(pi, M(g, 100), 'Bauamt'); return; }
      const min = (fi) => Math.min(...g.groupFields(fi).map((i) => g.s.props[i].level));
      const ok = can.filter((fi) => g.s.props[fi].level <= min(fi));
      const fi = (ok.length ? ok : can)[0];
      g.s.props[fi].level++;
      g.emit('build', { pi, fi, level: g.s.props[fi].level, free: true });
    },
  },

  // ---------- Stadtereignis 📰 ----------
  gainCard('e-bank', 'event', 'Fehler der Bank', 200, 'Die Bank hat sich zu deinen Gunsten verrechnet.'),
  gainCard('e-erbe', 'event', 'Erbschaft', 100, 'Eine entfernte Tante hinterlässt dir etwas.'),
  gainCard('e-berater', 'event', 'Beratungshonorar', 25, 'Du hast die Nachbarschaft gut beraten.'),
  gainCard('e-steuer', 'event', 'Steuerrückerstattung', 20, 'Das Finanzamt zahlt zurück.'),
  gainCard('e-wettbewerb', 'event', 'Schönster Vorgarten', 10, '2. Platz beim Vorgarten-Wettbewerb.'),
  gainCard('e-verkauf', 'event', 'Flohmarkt', 50, 'Dein alter Krempel verkauft sich gut.'),
  payCard('e-arzt', 'event', 'Zahnarztrechnung', 50, 'Autsch.'),
  payCard('e-schule', 'event', 'Schulgeld', 50, 'Die Musikschule will bezahlt werden.'),
  payCard('e-kur', 'event', 'Kurbeitrag', 100, 'Erholung ist teuer.'),
  moveCard('e-start', 'event', 'Frühschicht', 0, 'Rücke vor bis auf Start und kassiere dein Gehalt.', 'good'),
  {
    id: 'e-jail', deck: 'event', title: 'Belege verloren', kind: 'bad',
    text: () => 'Deine Steuerbelege sind weg. Gehe direkt ins Finanzamt.',
    apply: (g, pi) => g.sendToJail(pi),
  },
  {
    id: 'e-free', deck: 'event', title: 'Gute Kontakte', kind: 'good',
    text: () => 'Du kennst jemanden im Finanzamt: Freikarte. Behalte diese Karte.',
    apply: (g, pi) => { g.P[pi].jailCards++; },
  },
  {
    id: 'e-geburtstag', deck: 'event', title: 'Geburtstag', kind: 'good',
    text: (g) => `Alles Gute! Jeder Mitspieler schenkt dir ${money(M(g, 20))}.`,
    apply: (g, pi) => {
      for (const o of others(g, pi)) {
        const amt = Math.min(M(g, 20), Math.max(0, g.P[o].cash));
        g.transfer(o, pi, amt, 'Geschenk');
      }
    },
  },
  {
    id: 'e-strasse', deck: 'event', title: 'Straßenausbau', kind: 'bad',
    text: (g, pi) => {
      const b = buildings(g, pi);
      return `Anliegerbeitrag: ${money(M(g, 40))} je Haus und ${money(M(g, 115))} je Hotel (du hast ${b.houses} Häuser, ${b.hotels} Hotels).`;
    },
    apply: (g, pi) => {
      const b = buildings(g, pi);
      g.charge(pi, [{ to: 'bank', amount: M(g, 40) * b.houses + M(g, 115) * b.hotels }], 'Straßenausbau');
    },
  },
  {
    id: 'e-solidar', deck: 'event', title: 'Solidaritätsabgabe', kind: 'good', catchup: true,
    text: () => 'Wer am reichsten ist, zahlt dir 6 % seines Bargelds.',
    apply: (g, pi) => {
      const lead = g.leader();
      if (lead === pi) return;
      g.transfer(lead, pi, Math.max(0, Math.round(g.P[lead].cash * 0.06)), 'Solidaritätsabgabe');
    },
  },
  {
    id: 'e-versicherung', deck: 'event', title: 'Gebäudeversicherung', kind: 'choice',
    text: (g) => `Sturmwarnung! Versichere dich für ${money(M(g, 50))} – oder riskiere es: 50 % Glück, 50 % Schaden von ${money(M(g, 200))}.`,
    choice: (g) => [
      { id: 'insure', label: `Versichern (${money(M(g, 50))})` },
      { id: 'risk', label: 'Risiko eingehen' },
    ],
    aiPick: (g, pi) => (g.style(pi).reserve > 0.2 ? 'insure' : 'risk'),
    choose: (g, pi, c) => {
      if (c === 'insure') {
        g.charge(pi, [{ to: 'bank', amount: M(g, 50) }], 'Versicherung');
        return 'ist versichert und schläft ruhig.';
      }
      if (rnd() < 0.5) return 'hat Glück – der Sturm zieht vorbei.';
      g.charge(pi, [{ to: 'pot', amount: M(g, 200) }], 'Sturmschaden');
      return `wird vom Sturm erwischt: −${money(M(g, 200))}.`;
    },
  },
  {
    id: 'e-auktion', deck: 'event', title: 'Zwangsversteigerung', kind: 'choice',
    text: () => 'Ein freies Grundstück kommt unter den Hammer – du darfst es für 70 % des Preises kaufen.',
    target: (g, pi) => {
      const free = g.freeFields();
      if (!free.length) return -1;
      // bevorzugt eins, das ein eigenes Viertel ergänzt
      const fits = free.filter((fi) => g.countOwned(pi, FIELDS[fi].group) > 0);
      const list = fits.length ? fits : free;
      return list[Math.floor(rnd() * list.length)];
    },
    choice(g, pi) {
      const fi = this.target(g, pi);
      g.s.auction = fi;
      if (fi < 0) return [{ id: 'cash', label: `Keine freien Grundstücke – nimm ${money(M(g, 50))}` }];
      const price = Math.round(g.buyPrice(fi, pi) * 0.7);
      return [
        { id: 'buy', label: `${FIELDS[fi].name} für ${money(price)} kaufen`, ok: g.P[pi].cash >= price, fi },
        { id: 'no', label: 'Nicht bieten' },
      ];
    },
    aiPick: (g, pi) => {
      const fi = g.s.auction;
      return fi >= 0 && g.P[pi].cash > g.buyPrice(fi, pi) * 0.7 * 1.5 ? 'buy' : 'no';
    },
    choose: (g, pi, c) => {
      const fi = g.s.auction;
      g.s.auction = -1;
      if (fi < 0 || fi === undefined) { g.gain(pi, M(g, 50), 'Auktion'); return `erhält ${money(M(g, 50))}.`; }
      const price = Math.round(g.buyPrice(fi, pi) * 0.7);
      if (c !== 'buy' || g.P[pi].cash < price || g.s.props[fi].owner >= 0) return 'bietet nicht mit.';
      g.transfer(pi, 'bank', price, 'Auktion');
      Object.assign(g.s.props[fi], { owner: pi, level: 0, mortgaged: false });
      g.P[pi].stats.bought++;
      g.emit('buy', { pi, fi });
      return `ersteigert ${FIELDS[fi].name} für ${money(price)}.`;
    },
  },
  {
    id: 'e-blase', deck: 'event', title: 'Immobilienblase', kind: 'neutral',
    text: () => 'Panik am Markt: Alle zahlen 5 % ihres Bargelds in den Stadtfest-Topf.',
    apply: (g) => {
      for (const i of g.active()) g.transfer(i, 'pot', Math.max(0, Math.round(g.P[i].cash * 0.05)), 'Immobilienblase');
    },
  },
];

const DECKS = { chance: CARDS.filter((c) => c.deck === 'chance'), event: CARDS.filter((c) => c.deck === 'event') };

// Gewichtete Ziehung: Je weiter hinten, desto mehr gute Karten
export function drawCard(g, pi, deck) {
  const pos = g.rankPos(pi);
  const good = Math.min(0.85, 0.3 + 0.35 * pos + g.mods(pi).luck);
  const pool = DECKS[deck] || DECKS.chance;
  const leader = g.leader() === pi;
  const w = (c) => {
    if (c.catchup && (leader || pos < 0.3)) return 0;
    if (c.kind === 'good') return good * (c.catchup ? 1.6 : 1);
    if (c.kind === 'bad') return 1 - good;
    return 0.55;
  };
  const total = pool.reduce((a, c) => a + w(c), 0);
  let r = rnd() * total;
  for (const c of pool) {
    r -= w(c);
    if (r <= 0) return c;
  }
  return pool[0];
}

export { JAIL_FIELD, OWNABLE };
