// BusinessCity – Spiel-Engine (ohne DOM, auch in Node lauffähig)
import {
  FIELDS, GROUPS, GROUP_FIELDS, OWNABLE, STREET_GROUPS, JAIL_FIELD, BAL, CITY_NAMES, HUMAN, NPCS,
  UPGRADES, eraName, buildingName, roman,
} from './config.js';
import { drawCard } from './cards.js';
import * as AI from './ai.js';
import { money } from './format.js';

const rnd = () => Math.random();
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export function newMeta() {
  return {
    stars: 0, lifetimeStars: 0, upgrades: {}, cities: 0, totalRounds: 0, bestNW: 0,
    stats: { cards: 0, takeovers: 0, prestiges: 0 },
  };
}

export function defaultSettings() {
  return {
    autoRoll: true, speed: 1, autoBuy: true, autoBuild: true, autoTakeover: true, reservePct: 0.2,
    view3d: true, cinematic: true,
  };
}

export function upgradeLevel(meta, id) {
  return meta.upgrades[id] || 0;
}

export function upgradeCost(meta, u) {
  return Math.ceil(u.base * Math.pow(u.growth, upgradeLevel(meta, u.id)));
}

export function newState(meta, settings) {
  const cityNo = meta.cities + 1;
  const baseName = CITY_NAMES[(cityNo - 1) % CITY_NAMES.length];
  const cycle = Math.floor((cityNo - 1) / CITY_NAMES.length);
  const s = {
    v: 1,
    cityNo,
    cityName: cycle > 0 ? `${baseName} ${roman(cycle + 1)}` : baseName,
    round: 0,
    turn: 0,
    doubles: 0,
    last: null,
    pending: null,
    econ: { index: 1 },
    era: 0,
    pot: 0,
    booms: [],
    players: [],
    props: {},
    log: [],
    lastCard: null,
    history: { r: [], nw: [[], [], [], []], step: 1 },
    meta,
    settings,
    lastTick: Date.now(),
    startedAt: Date.now(),
    cityMaxed: false,
  };
  const mk = (base, human, ai) => ({
    name: base.name, color: base.color, emoji: base.emoji, human, ai,
    cash: 0, debt: 0, pos: 0, jail: 0,
    effects: { streak: 0, strike: 0 },
    stats: { rentIn: 0, rentOut: 0, cards: 0, takeovers: 0, earned: 0, salary: 0, passive: 0 },
  });
  s.players.push(mk(HUMAN, true, null));
  for (const n of NPCS) s.players.push(mk(n, false, { reserve: n.reserve, takeover: n.takeover }));
  for (const i of OWNABLE) s.props[i] = { owner: -1, level: 0 };

  const g = new Game(s);
  s.players.forEach((p, i) => { p.cash = BAL.startCash * Math.pow(2, g.lvl(i, 'capital')); });
  // Erbe: Start-Grundstücke
  for (let pi = 0; pi < s.players.length; pi++) {
    const n = g.lvl(pi, 'estate');
    for (let k = 0; k < n; k++) {
      const free = OWNABLE.filter((fi) => s.props[fi].owner < 0 && FIELDS[fi].type === 'street');
      if (!free.length) break;
      s.props[free[Math.floor(rnd() * free.length)]].owner = pi;
    }
  }
  g.recordHistory(true);
  return s;
}

export class Game {
  constructor(state) {
    this.s = state;
    this.listeners = [];
    this.silent = false;
    this.summary = null;
  }

  on(fn) { this.listeners.push(fn); }

  emit(type, data = {}) {
    if (this.silent) return;
    for (const fn of this.listeners) fn(type, data);
  }

  log(text, pi = -1, cls = '') {
    if (this.silent) return;
    const s = this.s;
    s.log.push({ r: s.round, t: text, p: pi, c: cls });
    if (s.log.length > 120) s.log.splice(0, s.log.length - 120);
    this.emit('log', { text, pi, cls });
  }

  get E() { return this.s.econ.index; }
  get P() { return this.s.players; }

  // ---------- Modifikatoren ----------
  lvl(pi, id) {
    const l = upgradeLevel(this.s.meta, id);
    return this.P[pi].human ? l : Math.floor(l * BAL.npcCatchup);
  }

  mods(pi) {
    const p = this.P[pi];
    const fame = 1 + this.s.meta.lifetimeStars * BAL.fameBonus * (p.human ? 1 : BAL.npcCatchup);
    return {
      rent: fame * (1 + 0.15 * this.lvl(pi, 'rent')),
      salary: fame * (1 + 0.3 * this.lvl(pi, 'salary')),
      passive: 1 + 0.25 * this.lvl(pi, 'fund'),
      cost: Math.pow(0.94, this.lvl(pi, 'negotiate')),
      luck: 0.04 * this.lvl(pi, 'luck'),
      cap: this.lvl(pi, 'builder'),
    };
  }

  levelCap(pi) {
    return BAL.baseLevelCap + BAL.capPerEra * this.s.era + this.mods(pi).cap;
  }

  // ---------- Besitz ----------
  countOwned(pi, group) {
    let n = 0;
    for (const fi of GROUP_FIELDS[group]) if (this.s.props[fi].owner === pi) n++;
    return n;
  }

  ownsGroup(pi, group) {
    return this.countOwned(pi, group) === GROUP_FIELDS[group].length;
  }

  ownedBy(pi) {
    return OWNABLE.filter((fi) => this.s.props[fi].owner === pi);
  }

  isProtected(fi) {
    const pr = this.s.props[fi];
    if (pr.owner < 0) return false;
    return this.ownsGroup(pr.owner, FIELDS[fi].group);
  }

  unprotectedOf(pi) {
    return this.ownedBy(pi).filter((fi) => !this.isProtected(fi));
  }

  // ---------- Werte ----------
  levelMult(L) {
    return L === 0 ? 1 : BAL.levelBase * Math.pow(BAL.levelGrowth, L - 1);
  }

  boomMult(group) {
    let m = 1;
    for (const b of this.s.booms) if (b.group === group) m *= b.mult;
    return m;
  }

  effectMult(pi) {
    const e = this.P[pi].effects;
    let m = 1;
    if (e.streak > 0) m *= 2;
    if (e.strike > 0) m *= 0.5;
    return m;
  }

  rentAt(fi, level, dice = 7, owner = this.s.props[fi].owner) {
    if (owner < 0) return 0;
    const f = FIELDS[fi];
    let base;
    if (f.type === 'street') {
      base = f.price * BAL.streetRent * (this.ownsGroup(owner, f.group) ? BAL.groupRentMult : 1);
    } else if (f.type === 'hub') {
      const n = Math.max(1, this.countOwned(owner, 'hub'));
      base = f.price * BAL.hubRent * BAL.hubMult[n - 1];
    } else {
      const n = Math.max(1, this.countOwned(owner, 'util'));
      base = f.price * BAL.utilRent * dice * (n === 2 ? BAL.utilBoth : 1);
    }
    return base * this.levelMult(level) * this.boomMult(f.group) * this.mods(owner).rent
      * this.effectMult(owner) * this.E;
  }

  rentOf(fi, dice = 7) {
    return this.rentAt(fi, this.s.props[fi].level, dice);
  }

  buyPrice(fi, pi) {
    return FIELDS[fi].price * this.E * this.mods(pi).cost;
  }

  buildCost(fi, pi = this.s.props[fi].owner) {
    const f = FIELDS[fi];
    const L = this.s.props[fi].level;
    const full = this.ownsGroup(pi, f.group);
    return f.price * BAL.buildRate * Math.pow(BAL.buildGrowth, L) * this.E * this.mods(pi).cost
      * (full ? BAL.groupBuildDiscount : 1);
  }

  propValue(fi) {
    const f = FIELDS[fi];
    const L = this.s.props[fi].level;
    const invested = 1 + BAL.buildRate * (Math.pow(BAL.buildGrowth, L) - 1) / (BAL.buildGrowth - 1);
    return f.price * invested * this.E;
  }

  takeoverPrice(fi) {
    return this.propValue(fi) * (this.isProtected(fi) ? BAL.hostileMult : BAL.takeoverMult);
  }

  // Darf pi das Grundstück fi übernehmen? Geschützte nur als Underdog (feindliche Übernahme)
  canTakeover(pi, fi) {
    const pr = this.s.props[fi];
    if (pr.owner < 0 || pr.owner === pi || this.P[pi].debt > 0) return false;
    if (!this.isProtected(fi)) return true;
    return this.netWorth(pi) < this.avgNW();
  }

  propertyValue(pi) {
    let v = 0;
    for (const fi of OWNABLE) if (this.s.props[fi].owner === pi) v += this.propValue(fi);
    return v;
  }

  netWorth(pi) {
    const p = this.P[pi];
    return p.cash - p.debt + this.propertyValue(pi);
  }

  allNW() {
    return this.P.map((_, i) => this.netWorth(i));
  }

  ranking() {
    const nw = this.allNW();
    return nw.map((v, i) => i).sort((a, b) => nw[b] - nw[a]);
  }

  rankOf(pi) {
    return this.ranking().indexOf(pi);
  }

  leader() {
    return this.ranking()[0];
  }

  avgNW() {
    const nw = this.allNW();
    return nw.reduce((a, b) => a + b, 0) / nw.length;
  }

  underdog(pi) {
    const nw = this.netWorth(pi);
    const floor = BAL.salary * this.E;
    const u = this.avgNW() / Math.max(nw, floor) - 1;
    return clamp(u, 0, BAL.underdogMax);
  }

  underdogMult(pi) {
    return 1 + BAL.underdogStrength * this.underdog(pi);
  }

  salary(pi) {
    return BAL.salary * this.E * this.mods(pi).salary * this.underdogMult(pi);
  }

  passiveIncome(pi) {
    let sum = 0;
    for (const fi of OWNABLE) if (this.s.props[fi].owner === pi) sum += this.rentOf(fi, 7);
    return sum * BAL.passiveRate * this.mods(pi).passive * this.underdogMult(pi);
  }

  jailFee(pi) {
    return BAL.jailFee * this.E * this.mods(pi).cost;
  }

  // ---------- Geldbewegungen ----------
  gain(pi, amount, kind = 'other') {
    if (!(amount > 0)) return;
    const p = this.P[pi];
    p.cash += amount;
    p.stats.earned += amount;
    if (kind === 'rent') p.stats.rentIn += amount;
    if (kind === 'salary') p.stats.salary += amount;
    if (kind === 'passive') p.stats.passive += amount;
  }

  // Zahlt amount; Fehlbetrag wird automatisch zum Bankkredit. to: Spielerindex | 'pot' | 'bank'
  pay(pi, amount, to = 'bank', kind = 'other') {
    if (!(amount > 0)) return 0;
    const p = this.P[pi];
    const fromCash = Math.min(Math.max(p.cash, 0), amount);
    p.cash -= fromCash;
    const short = amount - fromCash;
    if (short > 0) {
      p.debt += short;
      this.log(`${p.name} nimmt einen Kredit über ${money(short)} auf.`, pi, 'debt');
    }
    if (kind === 'rent') p.stats.rentOut += amount;
    if (to === 'pot') this.s.pot += amount;
    else if (typeof to === 'number') this.gain(to, amount, kind);
    return amount;
  }

  // ---------- Zugablauf ----------
  current() { return this.s.turn; }

  isHumanTurn() { return this.P[this.s.turn].human; }

  roll() {
    return [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)];
  }

  step() {
    const s = this.s;
    if (s.pending) return false;
    const pi = s.turn;
    const p = this.P[pi];
    let [d1, d2] = this.roll();
    let dbl = d1 === d2;
    let jailRoll = false;

    if (p.jail > 0) {
      const fee = this.jailFee(pi);
      if (p.debt <= 0 && p.cash >= fee * 4) {
        this.pay(pi, fee, 'pot');
        p.jail = 0;
        this.log(`${p.name} zahlt ${money(fee)} Kaution und verlässt das Finanzamt.`, pi);
      } else {
        jailRoll = true;
        this.emit('dice', { pi, d1, d2 });
        if (dbl) {
          p.jail = 0;
          this.log(`${p.name} würfelt einen Pasch und verlässt das Finanzamt.`, pi);
        } else {
          p.jail--;
          if (p.jail > 0) {
            this.log(`${p.name} sitzt im Finanzamt fest (${d1}+${d2}).`, pi);
            s.last = { pi, d1, d2, dbl: false, jailRoll };
            this.endTurn();
            return true;
          }
          this.pay(pi, fee, 'pot');
          this.log(`${p.name} zahlt ${money(fee)} und darf wieder los.`, pi);
        }
      }
    }

    s.last = { pi, d1, d2, dbl, jailRoll };
    if (!jailRoll) this.emit('dice', { pi, d1, d2 });

    if (dbl && !jailRoll) {
      s.doubles++;
      if (s.doubles >= 3) {
        this.log(`${p.name} würfelt dreimal Pasch – Steuerprüfung!`, pi, 'bad');
        this.sendToJail(pi);
        this.endTurn();
        return true;
      }
    }

    this.moveBy(pi, d1 + d2);
    this.land(pi, d1 + d2, 0);
    if (!s.pending) this.afterLanding();
    return true;
  }

  afterLanding() {
    const s = this.s;
    const pi = s.turn;
    const p = this.P[pi];
    this.buildPhase(pi);
    if (s.last && s.last.dbl && !s.last.jailRoll && p.jail === 0) return; // Pasch: nochmal
    this.endTurn();
  }

  endTurn() {
    const s = this.s;
    s.doubles = 0;
    s.turn = (s.turn + 1) % this.P.length;
    if (s.turn === 0) this.endRound();
  }

  moveBy(pi, n) {
    const p = this.P[pi];
    const from = p.pos;
    const to = (((from + n) % 40) + 40) % 40;
    if (n > 0 && from + n >= 40) this.passStart(pi);
    p.pos = to;
    this.emit('move', { pi, from, to, n });
  }

  moveTo(pi, target, collect = true) {
    const p = this.P[pi];
    const from = p.pos;
    if (collect && target <= from) this.passStart(pi);
    p.pos = target;
    this.emit('move', { pi, from, to: target, n: (target - from + 40) % 40 });
  }

  passStart(pi) {
    const amt = this.salary(pi);
    this.gain(pi, amt, 'salary');
    this.log(`${this.P[pi].name} kassiert ${money(amt)} Gehalt.`, pi, 'good');
  }

  sendToJail(pi) {
    const p = this.P[pi];
    const from = p.pos;
    p.pos = JAIL_FIELD;
    p.jail = BAL.jailTurns;
    this.s.doubles = 0;
    this.emit('move', { pi, from, to: JAIL_FIELD, jump: true });
  }

  land(pi, dice, depth) {
    const s = this.s;
    const p = this.P[pi];
    const fi = p.pos;
    const f = FIELDS[fi];
    switch (f.type) {
      case 'street':
      case 'hub':
      case 'util':
        this.landOwnable(pi, fi, dice);
        break;
      case 'chance':
      case 'event': {
        const card = drawCard(this, pi, f.type);
        p.stats.cards++;
        if (p.human) s.meta.stats.cards++;
        const before = p.pos;
        const text = card.apply(this, pi) || card.text;
        s.lastCard = { pi, title: card.title, text, kind: card.kind, deck: f.type, r: s.round };
        this.log(`${p.name} zieht „${card.title}“: ${text}`, pi, card.kind);
        this.emit('card', { pi, card, text });
        if (p.pos !== before && p.jail === 0 && depth < 2) this.land(pi, dice, depth + 1);
        break;
      }
      case 'tax': {
        let amt;
        if (f.taxKind === 'income') amt = Math.max(0, p.cash) * BAL.incomeTax;
        else amt = Math.max(0, this.netWorth(pi)) * BAL.wealthTax;
        if (amt > 0) {
          this.pay(pi, amt, 'pot');
          this.log(`${p.name} zahlt ${money(amt)} ${f.name} in den Stadtfest-Topf.`, pi, 'bad');
        }
        break;
      }
      case 'festival': {
        if (s.pot > 0) {
          const amt = s.pot;
          s.pot = 0;
          this.gain(pi, amt);
          this.log(`🎉 ${p.name} gewinnt beim Stadtfest den Topf: ${money(amt)}!`, pi, 'good');
          this.emit('festival', { pi, amt });
        }
        break;
      }
      case 'gotojail':
        this.log(`${p.name} muss zur Steuerprüfung ins Finanzamt.`, pi, 'bad');
        this.sendToJail(pi);
        break;
      default:
        break;
    }
  }

  landOwnable(pi, fi, dice) {
    const s = this.s;
    const p = this.P[pi];
    const pr = s.props[fi];
    const f = FIELDS[fi];
    if (pr.owner < 0) {
      const price = this.buyPrice(fi, pi);
      if (p.debt > 0 || p.cash < price) return;
      if (p.human && !s.settings.autoBuy && !this.silent) {
        s.pending = { type: 'buy', pi, fi, price };
        this.emit('pending', s.pending);
        return;
      }
      if (AI.wantsBuy(this, pi, fi, price)) this.buy(pi, fi);
      return;
    }
    if (pr.owner === pi) return;

    // Miete
    const owner = pr.owner;
    let rent = this.rentOf(fi, dice);
    const cap = Math.max(BAL.rentCapNW * Math.max(0, this.netWorth(pi)), this.salary(pi) * 0.5);
    let capped = false;
    if (rent > cap) { rent = cap; capped = true; }
    this.pay(pi, rent, owner, 'rent');
    this.log(`${p.name} zahlt ${money(rent)} Miete an ${this.P[owner].name} (${f.name})${capped ? ' – Mietdeckel' : ''}.`, pi);
    this.emit('rent', { pi, owner, fi, rent });

    // Übernahme
    if (!this.canTakeover(pi, fi)) return;
    const price = this.takeoverPrice(fi);
    if (p.cash < price) return;
    if (p.human && !s.settings.autoTakeover && !this.silent) {
      s.pending = { type: 'takeover', pi, fi, price, owner };
      this.emit('pending', s.pending);
      return;
    }
    if (AI.wantsTakeover(this, pi, fi, price)) this.takeover(pi, fi);
  }

  resolvePending(accept) {
    const s = this.s;
    const pd = s.pending;
    if (!pd) return;
    s.pending = null;
    if (accept) {
      if (pd.type === 'buy') this.buy(pd.pi, pd.fi);
      else if (pd.type === 'takeover') this.takeover(pd.pi, pd.fi);
    }
    this.afterLanding();
  }

  buy(pi, fi) {
    const price = this.buyPrice(fi, pi);
    const p = this.P[pi];
    if (this.s.props[fi].owner >= 0 || p.cash < price) return false;
    this.pay(pi, price, 'bank');
    this.s.props[fi].owner = pi;
    this.s.props[fi].level = 0;
    this.log(`${p.name} kauft ${FIELDS[fi].name} für ${money(price)}.`, pi, 'buy');
    this.emit('buy', { pi, fi });
    return true;
  }

  takeover(pi, fi) {
    const pr = this.s.props[fi];
    const old = pr.owner;
    const price = this.takeoverPrice(fi);
    const p = this.P[pi];
    if (!this.canTakeover(pi, fi) || p.cash < price) return false;
    const hostile = this.isProtected(fi);
    this.pay(pi, price, old);
    pr.owner = pi;
    p.stats.takeovers++;
    if (p.human) this.s.meta.stats.takeovers++;
    this.log(`${hostile ? '⚔️ Feindliche Übernahme! ' : '🤝 '}${p.name} übernimmt ${FIELDS[fi].name} von ${this.P[old].name} für ${money(price)}.`, pi, 'takeover');
    this.emit('takeover', { pi, fi, old });
    return true;
  }

  canBuild(fi, pi) {
    const pr = this.s.props[fi];
    const p = this.P[pi];
    return pr.owner === pi && p.debt <= 0 && pr.level < this.levelCap(pi) && p.cash >= this.buildCost(fi, pi);
  }

  build(fi, pi, free = false) {
    const pr = this.s.props[fi];
    if (pr.owner !== pi || pr.level >= this.levelCap(pi)) return false;
    if (!free) {
      if (!this.canBuild(fi, pi)) return false;
      this.pay(pi, this.buildCost(fi, pi), 'bank');
    }
    pr.level++;
    this.emit('build', { pi, fi, level: pr.level });
    return true;
  }

  buildPhase(pi) {
    const p = this.P[pi];
    if (p.debt > 0) return;
    if (p.human && !this.s.settings.autoBuild) return;
    const n = AI.autoBuild(this, pi, AI.reserveOf(this, pi));
    if (n > 0) {
      this.log(`${p.name} baut ${n}× aus.`, pi, 'build');
    }
  }

  // ---------- Rundenende ----------
  endRound() {
    const s = this.s;
    s.round++;
    s.meta.totalRounds++;
    s.econ.index *= 1 + BAL.growth;

    // passive Erträge
    for (let pi = 0; pi < this.P.length; pi++) {
      const inc = this.passiveIncome(pi);
      this.gain(pi, inc, 'passive');
    }

    // Kredite: Zinsen & automatische Tilgung
    for (const p of this.P) {
      if (p.debt > 0) {
        p.debt *= 1 + BAL.debtInterest;
        const repay = Math.min(Math.max(p.cash, 0), p.debt);
        p.cash -= repay;
        p.debt -= repay;
        if (p.debt < this.E * 0.01) p.debt = 0;
      }
      if (p.effects.streak > 0) p.effects.streak--;
      if (p.effects.strike > 0) p.effects.strike--;
    }

    // Sektorbooms
    s.booms = s.booms.filter((b) => --b.rounds > 0);
    if (rnd() < BAL.boomChance) this.startBoom(rnd() < 0.65);

    // Stadtstufe
    const era = Math.max(0, Math.floor(Math.log10(this.E) / BAL.eraLog));
    if (era > s.era) {
      s.era = era;
      for (let pi = 0; pi < this.P.length; pi++) this.gain(pi, this.salary(pi) * 2);
      this.log(`🏙️ Die Stadt wächst zur ${eraName(era)}! Stadtjubiläum: alle erhalten 2 Gehälter. Neue Ausbaustufe: ${buildingName(BAL.baseLevelCap + era)}.`, -1, 'era');
      this.emit('era', { era });
      if (this.summary) this.summary.eras++;
    }

    const nw0 = this.netWorth(0);
    if (nw0 > s.meta.bestNW) s.meta.bestNW = nw0;
    if (Math.max(...this.allNW()) > BAL.maxNW) s.cityMaxed = true;

    this.recordHistory(false);
    this.emit('round', { round: s.round });
  }

  startBoom(positive, group) {
    const s = this.s;
    const g = group || STREET_GROUPS[Math.floor(rnd() * STREET_GROUPS.length)];
    s.booms = s.booms.filter((b) => b.group !== g);
    const rounds = 8 + Math.floor(rnd() * 8);
    s.booms.push({ group: g, mult: positive ? 2 : 0.5, rounds });
    this.log(positive
      ? `📈 Sektorboom im ${GROUPS[g].name}: doppelte Mieten für ${rounds} Runden!`
      : `📉 Krise im ${GROUPS[g].name}: halbe Mieten für ${rounds} Runden.`, -1, positive ? 'good' : 'bad');
    return g;
  }

  recordHistory(force) {
    const h = this.s.history;
    if (!force && this.s.round % h.step !== 0) return;
    h.r.push(this.s.round);
    this.P.forEach((_, i) => h.nw[i].push(this.netWorth(i)));
    if (h.r.length > 300) {
      h.r = h.r.filter((_, i) => i % 2 === 0);
      h.nw = h.nw.map((a) => a.filter((_, i) => i % 2 === 0));
      h.step *= 2;
    }
  }

  // ---------- Prestige ----------
  canPrestige() {
    return this.s.era >= 3 || this.s.cityMaxed;
  }

  rankFactor(rank) {
    return [1.5, 1.2, 1, 0.8][rank] ?? 0.8;
  }

  prestigeGain() {
    const nw = Math.max(1, this.netWorth(0));
    const base = Math.max(0, Math.log10(nw) - 4);
    return Math.floor(Math.pow(base, 1.6) * this.rankFactor(this.rankOf(0)));
  }

  nextStarAt() {
    const rf = this.rankFactor(this.rankOf(0));
    const target = this.prestigeGain() + 1;
    return Math.pow(10, 4 + Math.pow(target / rf, 1 / 1.6));
  }

  // ---------- Offline / Simulation ----------
  simulateRounds(n) {
    const s = this.s;
    const target = s.round + n;
    let guard = n * 40 + 100;
    while (s.round < target && guard-- > 0) {
      if (s.pending) this.resolvePending(true);
      this.step();
    }
  }
}

export function offlineHours(meta) {
  return BAL.offlineBaseHours + 2 * upgradeLevel(meta, 'night');
}

export function turnMs(meta, speed) {
  return BAL.turnMs * Math.pow(0.9, upgradeLevel(meta, 'speed')) / speed;
}

export { UPGRADES };
