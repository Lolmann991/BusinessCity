// BusinessCity – Computergegner
import { FIELDS, GROUP_FIELDS, BAL } from './config.js';

const rnd = () => Math.random();

// Bargeldreserve, die ein NPC nicht unterschreiten will
export function reserveOf(g, pi) {
  const st = g.style(pi);
  return st.reserve * BAL.startCash * g.mult * 0.6 + st.reserve * 2.2 * g.maxOpponentRent(pi);
}

function groupInterest(g, pi, fi) {
  const grp = FIELDS[fi].group;
  const size = GROUP_FIELDS[grp].length;
  const mine = g.countOwned(pi, grp);
  // blockiert jemand anderen kurz vor dem Komplettieren?
  let blocks = false;
  for (const o of g.active()) if (o !== pi && g.countOwned(o, grp) === size - 1) blocks = true;
  return { completes: mine === size - 1, mine, blocks };
}

export function wantsBuy(g, pi, fi, price) {
  const cash = g.P[pi].cash;
  if (cash < price) return false;
  const gi = groupInterest(g, pi, fi);
  if (gi.completes || gi.blocks) return true;
  return cash - price >= reserveOf(g, pi) * 0.6;
}

export function wantsTakeover(g, pi, fi, price) {
  const st = g.style(pi);
  const left = g.P[pi].cash - price;
  if (left < reserveOf(g, pi)) return false;
  const gi = groupInterest(g, pi, fi);
  if (gi.completes) return rnd() < 0.5 + st.takeover;
  return gi.mine > 0 && rnd() < st.takeover * 0.4;
}

// Geld auftreiben: erst Häuser verkaufen, dann beleihen
export function raiseFunds(g, pi, need) {
  const p = g.P[pi];
  let guard = 200;
  while (p.cash < need && guard-- > 0) {
    const sell = g.ownedBy(pi).filter((fi) => g.canSell(fi, pi))
      .sort((a, b) => g.houseCost(a, pi) - g.houseCost(b, pi));
    if (sell.length) { g.sellBuilding(sell[0], pi); continue; }
    const mort = g.ownedBy(pi).filter((fi) => g.canMortgage(fi, pi))
      .sort((a, b) => score(g, pi, a) - score(g, pi, b));
    if (mort.length) { g.mortgage(mort[0], pi); continue; }
    break;
  }
}

// Wie wertvoll ist ein Grundstück für den Besitzer (zum Beleihen: niedrig zuerst)
function score(g, pi, fi) {
  const f = FIELDS[fi];
  let v = f.price;
  if (f.type === 'street' && g.ownsGroup(pi, f.group)) v *= 4;
  else v *= 1 + g.countOwned(pi, f.group) * 0.3;
  return v;
}

// Fehlendes Feld für ein Viertel bei einem Mitspieler anfragen
export function proposeTrade(g, pi) {
  if (rnd() > BAL.npcTradeChance) return null;
  const p = g.P[pi];
  const reserve = reserveOf(g, pi);
  let best = null;
  for (const grp of Object.keys(GROUP_FIELDS)) {
    if (grp === 'hub' || grp === 'util') continue;
    const fields = GROUP_FIELDS[grp];
    if (g.countOwned(pi, grp) !== fields.length - 1) continue;
    const fi = fields.find((i) => g.s.props[i].owner !== pi);
    if (!g.canTrade(fi, pi)) continue;
    const price = g.askPrice(fi, pi);
    if (p.cash - price < reserve * 0.5) continue;
    if (!best || FIELDS[fi].price > FIELDS[best.fi].price) best = { fi, price, seller: g.s.props[fi].owner };
  }
  return best;
}

// Verkauft ein NPC (oder in der Simulation der Mensch) ein Feld, das dem Käufer ein Viertel komplettiert?
export function acceptOffer(g, seller, fi, price, buyer) {
  const s = g.P[seller];
  const needCash = s.cash < reserveOf(g, seller);
  const rich = g.netWorth(buyer) > g.netWorth(seller) * 1.5;
  let pAccept = 0.45 + (needCash ? 0.35 : 0) - (rich ? 0.25 : 0);
  if (price >= g.propValue(fi) * 2.5) pAccept += 0.15;
  return rnd() < pAccept;
}

export function jailDecision(g, pi) {
  const p = g.P[pi];
  const free = g.freeFields().length;
  const danger = g.maxOpponentRent(pi) > p.cash * 0.3;
  if (free >= 6 || !danger) {
    if (p.jailCards > 0) g.jailCard(pi);
    else if (p.cash - g.jailFee() > reserveOf(g, pi)) g.jailPay(pi);
  }
}

export function cardChoice(g, pi, card, options) {
  const pick = card.aiPick ? card.aiPick(g, pi) : options[0].id;
  const opt = options.find((o) => o.id === pick && o.ok !== false);
  return opt ? opt.id : (options.find((o) => o.ok !== false) || options[0]).id;
}

// Am Zugende: tilgen, bauen
export function manage(g, pi) {
  const p = g.P[pi];
  const reserve = reserveOf(g, pi);
  // Hypotheken auf kompletten Vierteln zuerst tilgen
  for (const fi of g.ownedBy(pi).sort((a, b) => score(g, pi, b) - score(g, pi, a))) {
    if (g.s.props[fi].mortgaged && p.cash - g.unmortgageCost(fi) > reserve * 1.2) g.unmortgage(fi, pi);
  }
  let guard = 60;
  while (guard-- > 0) {
    let best = -1;
    let bestGain = 0;
    for (const fi of g.ownedBy(pi)) {
      if (!g.canBuild(fi, pi)) continue;
      const cost = g.houseCost(fi, pi);
      if (p.cash - cost < reserve) continue;
      const lv = g.s.props[fi].level;
      const gain = (g.rentAt(fi, lv + 1) - g.rentAt(fi, lv)) / cost;
      if (gain > bestGain) { bestGain = gain; best = fi; }
    }
    if (best < 0) break;
    g.build(best, pi);
  }
}
