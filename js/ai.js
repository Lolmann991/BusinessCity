// BusinessCity – Entscheidungen für NPCs und den Autopiloten des Spielers
import { FIELDS, GROUP_FIELDS } from './config.js';

export function reserveOf(g, pi) {
  const p = g.P[pi];
  return p.human ? g.s.settings.reservePct : p.ai.reserve;
}

export function wantsBuy(g, pi, fi, price) {
  const p = g.P[pi];
  if (p.debt > 0 || p.cash < price) return false;
  const r = reserveOf(g, pi);
  return price <= p.cash * (1 - r * 0.5);
}

export function wantsTakeover(g, pi, fi, price) {
  const p = g.P[pi];
  if (p.debt > 0) return false;
  const aggr = p.human ? 0.4 : p.ai.takeover;
  const r = reserveOf(g, pi);
  const budget = p.cash * (1 - r);
  const owned = g.ownedBy(pi).length;
  // Wer kaum etwas besitzt, greift zu, sobald es bezahlbar ist
  if (owned < 4) return p.cash >= price * 1.05;
  if (budget < price * (1.6 - aggr)) return false;
  const group = FIELDS[fi].group;
  const mine = g.countOwned(pi, group);
  const total = GROUP_FIELDS[group].length;
  // Bevorzugt: vervollständigt ein Viertel oder baut auf eigenem Besitz auf
  if (mine + 1 === total) return true;
  if (mine >= 1) return Math.random() < 0.4 + aggr * 0.5;
  return Math.random() < aggr * 0.35;
}

// Baut nach bestem Mietzuwachs pro Euro aus. Gibt Anzahl der Ausbauten zurück.
export function autoBuild(g, pi, reserve, maxSteps = 60) {
  const p = g.P[pi];
  if (p.debt > 0) return 0;
  let budget = p.cash * (1 - reserve);
  const cap = g.levelCap(pi);
  const owned = g.ownedBy(pi);
  let n = 0;
  while (n < maxSteps) {
    let best = -1;
    let bestScore = 0;
    let bestCost = 0;
    for (const fi of owned) {
      const pr = g.s.props[fi];
      if (pr.level >= cap) continue;
      const cost = g.buildCost(fi, pi);
      if (cost > budget || cost > p.cash) continue;
      const gainRent = g.rentAt(fi, pr.level + 1) - g.rentAt(fi, pr.level);
      const score = gainRent / cost;
      if (score > bestScore) { bestScore = score; best = fi; bestCost = cost; }
    }
    if (best < 0) break;
    if (!g.build(best, pi)) break;
    budget -= bestCost;
    n++;
  }
  return n;
}
