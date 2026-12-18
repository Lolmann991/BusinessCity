// BusinessCity – Kartenstapel mit gewichtetem Ziehen (Aufholmechanik)
import { FIELDS, OWNABLE, BAL } from './config.js';
import { money, pct } from './format.js';

const rnd = () => Math.random();
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

// deck: 'chance' | 'event' | 'both'; kind: 'good' | 'bad' | 'neutral'
export const CARDS = [
  // ---------- gute Karten ----------
  {
    id: 'vc', deck: 'chance', kind: 'good', title: 'Risikokapital',
    valid: (g, pi) => g.leader() !== pi,
    apply(g, pi) {
      const amt = Math.max(g.netWorth(g.leader()) * 0.08, g.salary(pi) * 2);
      g.gain(pi, amt);
      return `Ein Investor glaubt an dich: +${money(amt)}.`;
    },
  },
  {
    id: 'kartell', deck: 'chance', kind: 'good', title: 'Kartellamt',
    valid: (g, pi) => g.leader() !== pi && g.unprotectedOf(g.leader()).length > 0,
    apply(g, pi) {
      const L = g.leader();
      const list = g.unprotectedOf(L).sort((a, b) => g.propValue(b) - g.propValue(a));
      const fi = list[0];
      const val = g.propValue(fi);
      const p = g.P[pi];
      const youPay = Math.min(Math.max(p.cash, 0) * 0.5, val * 0.5);
      p.cash -= youPay;
      g.gain(L, val);
      g.s.props[fi].owner = pi;
      return `${g.P[L].name} muss ${FIELDS[fi].name} an dich abgeben. Du zahlst ${money(youPay)}, die Bank bezuschusst den Rest.`;
    },
  },
  {
    id: 'catchup', deck: 'chance', kind: 'good', title: 'Aufholjagd',
    valid: (g, pi) => g.netWorth(pi) < g.avgNW(),
    apply(g, pi) {
      const amt = Math.max((g.avgNW() - g.netWorth(pi)) * 0.25, g.salary(pi));
      g.gain(pi, amt);
      return `Die Stadt fördert Aufsteiger: +${money(amt)}.`;
    },
  },
  {
    id: 'express', deck: 'chance', kind: 'good', title: 'Expressfahrt',
    valid: (g) => OWNABLE.some((fi) => g.s.props[fi].owner < 0),
    apply(g, pi) {
      const p = g.P[pi];
      for (let k = 1; k < 40; k++) {
        const fi = (p.pos + k) % 40;
        if (g.s.props[fi] && g.s.props[fi].owner < 0) {
          g.moveTo(pi, fi, true);
          return `Rücke vor bis ${FIELDS[fi].name}.`;
        }
      }
      return 'Nichts passiert.';
    },
  },
  {
    id: 'gift', deck: 'chance', kind: 'good', title: 'Grundstücksschenkung',
    valid: (g) => OWNABLE.some((fi) => g.s.props[fi].owner < 0),
    apply(g, pi) {
      const free = OWNABLE.filter((fi) => g.s.props[fi].owner < 0);
      const fi = pick(free);
      g.s.props[fi].owner = pi;
      g.s.props[fi].level = 0;
      return `Die Stadt schenkt dir ${FIELDS[fi].name}.`;
    },
  },
  {
    id: 'streak', deck: 'chance', kind: 'good', title: 'Glückssträhne',
    apply(g, pi) {
      g.P[pi].effects.streak = 3;
      return 'Deine Mieteinnahmen sind 3 Runden lang doppelt so hoch.';
    },
  },
  {
    id: 'inherit', deck: 'event', kind: 'good', title: 'Erbschaft',
    apply(g, pi) {
      const amt = g.salary(pi) * 3;
      g.gain(pi, amt);
      return `Eine entfernte Tante hinterlässt dir ${money(amt)}.`;
    },
  },
  {
    id: 'grant', deck: 'event', kind: 'good', title: 'Bauförderung',
    valid: (g, pi) => g.ownedBy(pi).some((fi) => g.s.props[fi].level < g.levelCap(pi)),
    apply(g, pi) {
      let n = 0;
      for (let k = 0; k < 2; k++) {
        const opts = g.ownedBy(pi).filter((fi) => g.s.props[fi].level < g.levelCap(pi));
        if (!opts.length) break;
        opts.sort((a, b) => (g.rentAt(b, g.s.props[b].level + 1) - g.rentOf(b)) - (g.rentAt(a, g.s.props[a].level + 1) - g.rentOf(a)));
        g.build(opts[0], pi, true);
        n++;
      }
      return `${n} Gratis-Ausbaustufe${n === 1 ? '' : 'n'}.`;
    },
  },
  {
    id: 'debtfree', deck: 'event', kind: 'good', title: 'Schuldenerlass',
    valid: (g, pi) => g.P[pi].debt > 0,
    apply(g, pi) {
      const d = g.P[pi].debt;
      g.P[pi].debt = 0;
      return `Die Bank erlässt dir ${money(d)} Schulden.`;
    },
  },
  {
    id: 'refund', deck: 'event', kind: 'good', title: 'Steuererstattung',
    valid: (g) => g.s.pot > 0,
    apply(g, pi) {
      const amt = g.s.pot * 0.5;
      g.s.pot -= amt;
      g.gain(pi, amt);
      return `Du erhältst ${money(amt)} aus dem Stadtfest-Topf.`;
    },
  },
  {
    id: 'gostart', deck: 'event', kind: 'good', title: 'Zurück zum Start',
    apply(g, pi) {
      g.moveTo(pi, 0, true);
      return 'Rücke vor bis Start und kassiere Gehalt.';
    },
  },
  {
    id: 'aid', deck: 'event', kind: 'good', title: 'Konjunkturhilfe',
    apply(g) {
      const avg = g.avgNW();
      const names = [];
      g.P.forEach((p, i) => {
        if (g.netWorth(i) < avg) { g.gain(i, g.salary(i) * 2); names.push(p.name); }
      });
      return names.length ? `Alle unter dem Durchschnitt erhalten 2 Gehälter: ${names.join(', ')}.` : 'Niemand liegt unter dem Durchschnitt.';
    },
  },

  // ---------- schlechte Karten ----------
  {
    id: 'audit', deck: 'chance', kind: 'bad', title: 'Steuerprüfung',
    apply(g, pi) {
      g.sendToJail(pi);
      return 'Ab ins Finanzamt!';
    },
  },
  {
    id: 'back', deck: 'chance', kind: 'bad', title: 'Umweg',
    apply(g, pi) {
      g.moveBy(pi, -3);
      return 'Baustelle! Gehe 3 Felder zurück.';
    },
  },
  {
    id: 'misinvest', deck: 'chance', kind: 'bad', title: 'Fehlinvestition',
    valid: (g, pi) => g.P[pi].cash > 0,
    apply(g, pi) {
      const amt = g.P[pi].cash * 0.15;
      g.pay(pi, amt, 'bank');
      return `Ein Start-up geht pleite. Du verlierst ${money(amt)}.`;
    },
  },
  {
    id: 'strike', deck: 'chance', kind: 'bad', title: 'Mieterstreik',
    valid: (g, pi) => g.ownedBy(pi).length > 0,
    apply(g, pi) {
      g.P[pi].effects.strike = 2;
      return 'Deine Mieteinnahmen sind 2 Runden lang halbiert.';
    },
  },
  {
    id: 'renovate', deck: 'event', kind: 'bad', title: 'Sanierungspflicht',
    valid: (g, pi) => g.ownedBy(pi).length > 0,
    apply(g, pi) {
      const amt = g.propertyValue(pi) * 0.03;
      g.pay(pi, amt, 'pot');
      return `Brandschutz! Zahle ${money(amt)} (3 % deines Immobilienwerts).`;
    },
  },
  {
    id: 'donate', deck: 'event', kind: 'bad', title: 'Großspende',
    valid: (g, pi) => g.netWorth(pi) > 0,
    apply(g, pi) {
      const amt = g.netWorth(pi) * 0.02;
      g.P.forEach((_, i) => { if (i !== pi) g.pay(pi, amt, i); });
      return `Du spendest jedem Mitspieler ${money(amt)}.`;
    },
  },
  {
    id: 'levy', deck: 'event', kind: 'bad', title: 'Vermögensabgabe',
    valid: (g, pi) => g.netWorth(pi) > 0,
    apply(g, pi) {
      const amt = g.netWorth(pi) * 0.05;
      g.pay(pi, amt, 'pot');
      return `Zahle ${money(amt)} (5 % deines Vermögens) in den Stadtfest-Topf.`;
    },
  },
  {
    id: 'demolish', deck: 'event', kind: 'bad', title: 'Abriss',
    valid: (g, pi) => g.ownedBy(pi).some((fi) => g.s.props[fi].level > 0),
    apply(g, pi) {
      const list = g.ownedBy(pi).filter((fi) => g.s.props[fi].level > 0)
        .sort((a, b) => g.propValue(b) - g.propValue(a));
      const fi = list[0];
      const pr = g.s.props[fi];
      pr.level--;
      const refund = FIELDS[fi].price * BAL.buildRate * Math.pow(BAL.buildGrowth, pr.level) * g.E * 0.5;
      g.gain(pi, refund);
      return `Statikprobleme: ${FIELDS[fi].name} verliert eine Ausbaustufe (Erstattung ${money(refund)}).`;
    },
  },

  // ---------- neutrale Karten ----------
  {
    id: 'boom', deck: 'both', kind: 'neutral', title: 'Konjunkturboom',
    apply(g) {
      g.s.econ.index *= 1.04;
      return 'Die Wirtschaft brummt: Konjunkturindex +4 %.';
    },
  },
  {
    id: 'dip', deck: 'both', kind: 'neutral', title: 'Konjunkturdelle',
    apply(g) {
      g.s.econ.index *= 0.98;
      return 'Die Wirtschaft schwächelt: Konjunkturindex −2 %.';
    },
  },
  {
    id: 'sector', deck: 'both', kind: 'neutral', title: 'Sektorboom',
    apply(g) {
      g.startBoom(true);
      return 'Ein Viertel boomt!';
    },
  },
  {
    id: 'crash', deck: 'both', kind: 'neutral', title: 'Börsencrash',
    apply(g) {
      g.P.forEach((p, i) => { if (p.cash > 0) g.pay(i, p.cash * 0.1, 'pot'); });
      return `Alle verlieren 10 % ihres Bargelds – es landet im Stadtfest-Topf.`;
    },
  },
  {
    id: 'jubilee', deck: 'both', kind: 'neutral', title: 'Stadtjubiläum',
    apply(g) {
      g.P.forEach((_, i) => g.gain(i, g.salary(i)));
      return 'Alle erhalten ein Gehalt.';
    },
  },
];

export function goodChance(g, pi) {
  const n = g.P.length;
  const pos = g.rankOf(pi) / (n - 1); // 0 = führend, 1 = letzter
  return Math.max(0.1, Math.min(0.92, 0.3 + 0.45 * pos + g.mods(pi).luck));
}

export function drawCard(g, pi, deck) {
  const kind = rnd() < 0.15 ? 'neutral' : rnd() < goodChance(g, pi) ? 'good' : 'bad';
  const ok = (c) => c.kind === kind && (!c.valid || c.valid(g, pi));
  let pool = CARDS.filter((c) => ok(c) && (c.deck === deck || c.deck === 'both'));
  if (!pool.length) pool = CARDS.filter(ok);
  if (!pool.length) pool = CARDS.filter((c) => c.kind === 'neutral');
  return pick(pool);
}

export { pct };
