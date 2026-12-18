// BusinessCity – Spiel-Engine (klassische Brettspielregeln, ohne DOM, auch in Node lauffähig)
import {
  FIELDS, GROUP_FIELDS, OWNABLE, JAIL_FIELD, BAL, CITY_NAMES, CHARACTERS, NPC_STYLES,
  UPGRADES, cityMult, citySize, sideOf, roman,
} from './config.js';
import { drawCard, CARDS } from './cards.js';
import * as AI from './ai.js';
import { money } from './format.js';

const rnd = () => Math.random();

export function newMeta() {
  return {
    rp: 0, totalRP: 0, upgrades: {}, level: 1, character: 'max',
    wins: 0, losses: 0, bestLevel: 1, totalRounds: 0, picked: false,
  };
}

export function defaultSettings() {
  return { speed: 1, view3d: true, cinematic: true, autoEnd: false };
}

export function upgradeLevel(meta, id) {
  return meta.upgrades[id] || 0;
}

export function upgradeCost(meta, u) {
  return Math.ceil(u.base * Math.pow(u.growth, upgradeLevel(meta, u.id)));
}

export function offlineHours(meta) {
  return BAL.offlineBaseHours + 2 * upgradeLevel(meta, 'manager');
}

export function turnMs(speed = 1) {
  return BAL.turnMs / speed;
}

export function cityName(level) {
  const base = CITY_NAMES[(level - 1) % CITY_NAMES.length];
  const cycle = Math.floor((level - 1) / CITY_NAMES.length);
  return cycle > 0 ? `${base} ${roman(cycle + 1)}` : base;
}

export function newState(meta, settings) {
  const level = meta.level;
  const s = {
    v: 2,
    level,
    mult: cityMult(level),
    cityName: cityName(level),
    round: 1,
    turn: 0,
    phase: 'roll',
    doubles: 0,
    last: null,
    pending: null,
    pot: 0,
    rentIndex: 1,
    players: [],
    props: {},
    log: [],
    lastCard: null,
    history: { r: [], nw: [[], [], [], []] },
    meta,
    settings,
    result: null,
    lastTick: Date.now(),
  };
  const human = CHARACTERS.find((c) => c.id === meta.character) || CHARACTERS[0];
  const others = CHARACTERS.filter((c) => c.id !== human.id).sort(() => rnd() - 0.5).slice(0, 3);
  const mk = (c, isHuman, style) => ({
    name: isHuman ? `${c.name} (Du)` : c.name,
    short: isHuman ? 'Du' : c.name.split(' ').pop(),
    char: c.id, color: c.color, emoji: c.emoji, human: isHuman, ai: style,
    cash: 0, pos: 0, jail: 0, jailCards: 0, bankrupt: false, out: 0,
    stats: { rentIn: 0, rentOut: 0, salary: 0, bought: 0, built: 0, takeovers: 0, cards: 0 },
  });
  s.players.push(mk(human, true, null));
  others.forEach((c, i) => s.players.push(mk(c, false, i)));
  for (const i of OWNABLE) s.props[i] = { owner: -1, level: 0, mortgaged: false };

  const g = new Game(s);
  s.players.forEach((p, i) => {
    p.cash = Math.round(BAL.startCash * s.mult * g.mods(i).start);
    p.jailCards = p.human ? upgradeLevel(meta, 'lawyer') : 0;
  });
  const estate = upgradeLevel(meta, 'estate');
  for (let k = 0; k < estate; k++) {
    const free = OWNABLE.filter((fi) => s.props[fi].owner < 0 && FIELDS[fi].type === 'street');
    if (free.length) s.props[free[Math.floor(rnd() * free.length)]].owner = 0;
  }
  g.recordHistory();
  return s;
}

export class Game {
  constructor(state) {
    this.s = state;
    this.listeners = [];
    this.silent = false;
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
    if (s.log.length > 150) s.log.splice(0, s.log.length - 150);
    this.emit('log', { text, pi, cls });
  }

  get P() { return this.s.players; }
  get mult() { return this.s.mult; }
  get cur() { return this.P[this.s.turn]; }

  style(pi) {
    const p = this.P[pi];
    return NPC_STYLES[p.ai ?? 1] || NPC_STYLES[1];
  }

  // ---------- Vorteile ----------
  mods(pi) {
    const p = this.P[pi];
    if (p && p.human) {
      const L = (id) => upgradeLevel(this.s.meta, id);
      return {
        start: 1 + 0.25 * L('capital'),
        salary: 1 + 0.2 * L('salary'),
        rent: 1 + 0.1 * L('rent'),
        price: Math.pow(0.94, L('negotiate')),
        build: Math.pow(0.92, L('builder')),
        luck: 0.05 * L('luck'),
      };
    }
    const b = 1 + BAL.npcLevelBonus * (this.s.level - 1);
    return { start: b, salary: 1, rent: b, price: 1, build: 1, luck: 0 };
  }

  // ---------- Besitz ----------
  active() { return this.P.map((_, i) => i).filter((i) => !this.P[i].bankrupt); }

  countOwned(pi, group) {
    let n = 0;
    for (const fi of GROUP_FIELDS[group]) if (this.s.props[fi].owner === pi) n++;
    return n;
  }

  ownsGroup(pi, group) {
    return pi >= 0 && this.countOwned(pi, group) === GROUP_FIELDS[group].length;
  }

  groupFields(fi) { return GROUP_FIELDS[FIELDS[fi].group]; }

  ownedBy(pi) { return OWNABLE.filter((fi) => this.s.props[fi].owner === pi); }

  freeFields() { return OWNABLE.filter((fi) => this.s.props[fi].owner < 0); }

  // Grundstücke aus komplett besessenen Vierteln können nicht übernommen werden
  isProtected(fi) {
    const pr = this.s.props[fi];
    return pr.owner >= 0 && (this.ownsGroup(pr.owner, FIELDS[fi].group) || pr.level > 0);
  }

  // ---------- Preise & Mieten ----------
  baseRent(fi) {
    const p = FIELDS[fi].price;
    return Math.max(2, Math.round(p * (0.03 + 0.000175 * p)));
  }

  rentAt(fi, level, dice = 7, owner = this.s.props[fi].owner) {
    const pr = this.s.props[fi];
    if (owner < 0 || pr.mortgaged) return 0;
    const f = FIELDS[fi];
    let r;
    if (f.type === 'street') {
      r = this.baseRent(fi) * BAL.levelMult[level];
      if (level === 0) {
        const size = GROUP_FIELDS[f.group].length;
        const n = this.countOwned(owner, f.group);
        if (n === size) r *= BAL.groupRentMult;
        else if (size > 2 && n === size - 1) r *= BAL.partialRentMult;
      }
    } else if (f.type === 'hub') {
      r = BAL.hubRent[Math.max(1, this.countOwned(owner, 'hub')) - 1];
    } else {
      r = dice * BAL.utilMult[this.countOwned(owner, 'util') === 2 ? 1 : 0];
    }
    return Math.round(r * this.mult * this.mods(owner).rent * this.s.rentIndex);
  }

  rentOf(fi, dice = 7) { return this.rentAt(fi, this.s.props[fi].level, dice); }

  listPrice(fi) { return FIELDS[fi].price * this.mult; }

  buyPrice(fi, pi = 0) { return Math.round(this.listPrice(fi) * this.mods(pi).price); }

  houseCost(fi, pi = this.s.props[fi].owner) {
    return Math.round(BAL.houseCost[sideOf(fi)] * this.mult * this.mods(Math.max(0, pi)).build);
  }

  mortgageValue(fi) { return Math.round(this.listPrice(fi) * BAL.mortgageRate); }

  unmortgageCost(fi) { return Math.round(this.listPrice(fi) * BAL.unmortgageRate); }

  propValue(fi) {
    const pr = this.s.props[fi];
    const v = pr.mortgaged ? this.mortgageValue(fi) : this.listPrice(fi);
    return v + pr.level * BAL.houseCost[sideOf(fi)] * this.mult;
  }

  takeoverPrice(fi) { return Math.round(this.propValue(fi) * BAL.takeoverMult); }

  propertyValue(pi) { return this.ownedBy(pi).reduce((a, fi) => a + this.propValue(fi), 0); }

  netWorth(pi) {
    const p = this.P[pi];
    if (p.bankrupt) return 0;
    return p.cash + this.propertyValue(pi);
  }

  // Liquidationswert: was man durch Verkaufen & Beleihen höchstens auftreiben kann
  liquidValue(pi) {
    let v = this.P[pi].cash;
    for (const fi of this.ownedBy(pi)) {
      const pr = this.s.props[fi];
      v += pr.level * Math.round(this.houseCost(fi, pi) * BAL.sellRate);
      if (!pr.mortgaged) v += this.mortgageValue(fi);
    }
    return v;
  }

  allNW() { return this.P.map((_, i) => this.netWorth(i)); }

  ranking() {
    const nw = this.allNW();
    return this.P.map((_, i) => i).sort((a, b) => nw[b] - nw[a]);
  }

  // 0 = Führender, 1 = Letzter (unter den aktiven Spielern)
  rankPos(pi) {
    const act = this.ranking().filter((i) => !this.P[i].bankrupt);
    if (act.length < 2) return 0;
    return act.indexOf(pi) / (act.length - 1);
  }

  leader() { return this.ranking()[0]; }

  salary(pi) { return Math.round(BAL.salary * this.mult * this.mods(pi).salary); }

  jailFee() { return BAL.jailFee * this.mult; }

  maxOpponentRent(pi) {
    let m = 0;
    for (const fi of OWNABLE) {
      const o = this.s.props[fi].owner;
      if (o >= 0 && o !== pi) m = Math.max(m, this.rentOf(fi, 7));
    }
    return m;
  }

  offlinePerHour(pi = 0) {
    let sum = 0;
    for (const fi of this.ownedBy(pi)) sum += this.rentOf(fi, 7);
    return Math.round(sum * BAL.offlineRate * (1 + 0.25 * upgradeLevel(this.s.meta, 'manager')));
  }

  // ---------- Geldfluss ----------
  // from/to: Spielerindex | 'bank' | 'pot'
  transfer(from, to, amount, reason = '') {
    amount = Math.round(amount);
    if (!(amount > 0)) return;
    if (typeof from === 'number') this.P[from].cash -= amount;
    else if (from === 'pot') this.s.pot -= amount;
    if (typeof to === 'number') this.P[to].cash += amount;
    else if (to === 'pot') this.s.pot += amount;
    this.emit('money', { from, to, amount, reason });
  }

  gain(pi, amount, reason = '') { this.transfer('bank', pi, amount, reason); }

  payList(pi, list, reason) {
    for (const x of list) {
      this.transfer(pi, x.to, x.amount, reason);
      if (reason === 'Miete' && typeof x.to === 'number') {
        this.P[pi].stats.rentOut += x.amount;
        this.P[x.to].stats.rentIn += x.amount;
      }
    }
  }

  // Zahlung mit Prüfung. list: [{ to, amount }]. true = sofort bezahlt.
  charge(pi, list, reason, cont = null) {
    list = list.filter((x) => x.amount > 0).map((x) => ({ ...x, amount: Math.round(x.amount) }));
    const total = list.reduce((a, x) => a + x.amount, 0);
    if (total <= 0) return true;
    const p = this.P[pi];
    if (p.bankrupt) return false;
    if (p.cash < total) {
      const manual = p.human && !this.silent;
      if (!manual) AI.raiseFunds(this, pi, total);
      if (p.cash < total) {
        if (manual && this.liquidValue(pi) >= total) {
          this.s.pending = { type: 'debt', pi, list, total, reason, cont };
          this.emit('pending', this.s.pending);
          return false;
        }
        this.goBankrupt(pi, list);
        return false;
      }
    }
    this.payList(pi, list, reason);
    return true;
  }

  goBankrupt(pi, list = []) {
    const p = this.P[pi];
    const cred = list.find((x) => typeof x.to === 'number' && !this.P[x.to].bankrupt);
    const creditor = cred ? cred.to : 'bank';
    if (p.cash > 0) this.transfer(pi, creditor, p.cash, 'Konkursmasse');
    p.cash = 0;
    p.bankrupt = true;
    p.jail = 0;
    p.jailCards = 0;
    p.out = this.s.round;
    const freed = this.ownedBy(pi);
    for (const fi of freed) Object.assign(this.s.props[fi], { owner: -1, level: 0, mortgaged: false });
    this.log(`💥 ${p.name} ist bankrott! ${freed.length} Grundstücke sind wieder frei.`, pi, 'bad');
    this.emit('bankrupt', { pi, creditor, freed });
    const act = this.active();
    if (p.human) this.endMatch('lose');
    else if (act.length === 1) this.endMatch(this.P[act[0]].human ? 'win' : 'lose');
  }

  endMatch(result) {
    const s = this.s;
    s.phase = 'over';
    s.result = result;
    s.pending = null;
    if (result === 'win') {
      this.log('🏆 Du besitzt die ganze Stadt! Zeit für den Aufstieg.', 0, 'era');
    } else {
      this.log('Du bist pleite – diese Stadt ist verloren.', 0, 'bad');
    }
    this.emit('over', { result });
  }

  // ---------- Zugablauf ----------
  isHumanTurn() { return this.s.phase !== 'over' && this.cur.human; }

  rollDice() { return [1 + Math.floor(rnd() * 6), 1 + Math.floor(rnd() * 6)]; }

  canJailPay(pi = this.s.turn) {
    const p = this.P[pi];
    return p.jail > 0 && this.s.phase === 'roll' && !this.s.pending && p.cash >= this.jailFee();
  }

  jailPay(pi = this.s.turn) {
    if (!this.canJailPay(pi)) return false;
    const p = this.P[pi];
    this.transfer(pi, 'pot', this.jailFee(), 'Kaution');
    p.jail = 0;
    this.log(`${p.name} zahlt ${money(this.jailFee())} Kaution und ist frei.`, pi);
    this.emit('jail', { pi, out: true });
    return true;
  }

  jailCard(pi = this.s.turn) {
    const p = this.P[pi];
    if (p.jail <= 0 || this.s.phase !== 'roll' || p.jailCards <= 0) return false;
    p.jailCards--;
    p.jail = 0;
    this.log(`${p.name} nutzt eine Freikarte und verlässt das Finanzamt.`, pi, 'good');
    this.emit('jail', { pi, out: true });
    return true;
  }

  roll() {
    const s = this.s;
    if (s.phase !== 'roll' || s.pending) return false;
    const pi = s.turn;
    const p = this.P[pi];
    const [d1, d2] = this.rollDice();
    const dbl = d1 === d2;
    s.phase = 'acting';
    s.last = { pi, d1, d2, dbl, jailRoll: p.jail > 0 };
    this.emit('dice', { pi, d1, d2, dbl });

    if (p.jail > 0) {
      if (dbl) {
        p.jail = 0;
        this.log(`${p.name} würfelt einen Pasch und kommt frei.`, pi, 'good');
        this.emit('jail', { pi, out: true });
      } else {
        p.jail--;
        if (p.jail > 0) {
          this.log(`${p.name} bleibt im Finanzamt (${d1}+${d2}).`, pi);
          this.finishAction();
          return true;
        }
        this.log(`${p.name} muss nach drei Runden die Kaution zahlen.`, pi);
        this.emit('jail', { pi, out: true });
        if (!this.charge(pi, [{ to: 'pot', amount: this.jailFee() }], 'Kaution', { k: 'move', n: d1 + d2 })) {
          this.maybeFinish();
          return true;
        }
      }
      this.moveAndLand(pi, d1 + d2);
      return true;
    }
    if (dbl && ++s.doubles >= 3) {
      this.log(`${p.name} würfelt dreimal Pasch – ab zur Steuerprüfung!`, pi, 'bad');
      this.sendToJail(pi);
      this.finishAction();
      return true;
    }
    this.moveAndLand(pi, d1 + d2);
    return true;
  }

  moveAndLand(pi, n) {
    this.moveBy(pi, n);
    this.land(pi, n, 0);
    this.maybeFinish();
  }

  maybeFinish() {
    if (!this.s.pending && this.s.phase === 'acting') this.finishAction();
  }

  finishAction() {
    const s = this.s;
    if (s.phase === 'over') return;
    const p = this.cur;
    const again = !p.bankrupt && s.last && s.last.dbl && !s.last.jailRoll && p.jail === 0;
    s.phase = again ? 'roll' : 'end';
    if (again) this.log(`${p.name} hat einen Pasch und würfelt nochmal.`, s.turn);
    this.emit('phase', { phase: s.phase });
  }

  endTurn() {
    const s = this.s;
    if (s.phase !== 'end' || s.pending) return false;
    const n = this.P.length;
    let next = s.turn;
    for (let k = 0; k < n; k++) {
      next = (next + 1) % n;
      if (next === 0) this.endRound();
      if (!this.P[next].bankrupt) break;
    }
    s.turn = next;
    s.doubles = 0;
    s.last = null;
    s.phase = 'roll';
    this.emit('turn', { pi: next });
    return true;
  }

  endRound() {
    const s = this.s;
    s.round++;
    s.meta.totalRounds++;
    if (s.round > BAL.rentIndexStart) {
      s.rentIndex = Math.pow(1 + BAL.rentIndexGrowth, s.round - BAL.rentIndexStart);
      if (s.round === BAL.rentIndexStart + 1) this.log('📈 Der Mietspiegel steigt ab jetzt jede Runde um 4 %.', -1, 'era');
    }
    this.recordHistory();
    this.emit('round', { round: s.round });
  }

  recordHistory() {
    const h = this.s.history;
    h.r.push(this.s.round);
    this.P.forEach((_, i) => h.nw[i].push(this.netWorth(i)));
    if (h.r.length > 300) {
      h.r = h.r.filter((_, i) => i % 2 === 0);
      h.nw = h.nw.map((a) => a.filter((_, i) => i % 2 === 0));
    }
  }

  moveBy(pi, n) {
    const p = this.P[pi];
    const from = p.pos;
    p.pos = (((from + n) % 40) + 40) % 40;
    this.emit('move', { pi, from, to: p.pos, n });
    if (n > 0 && from + n >= 40) this.passStart(pi);
  }

  moveTo(pi, target, collect = true) {
    const p = this.P[pi];
    const from = p.pos;
    const n = (target - from + 40) % 40;
    p.pos = target;
    this.emit('move', { pi, from, to: target, n });
    if (collect && n > 0 && from + n >= 40) this.passStart(pi);
  }

  passStart(pi) {
    const amt = this.salary(pi);
    this.gain(pi, amt, 'Gehalt');
    this.P[pi].stats.salary += amt;
    this.log(`${this.P[pi].name} zieht über Start: +${money(amt)} Gehalt.`, pi, 'good');
  }

  sendToJail(pi) {
    const p = this.P[pi];
    const from = p.pos;
    p.pos = JAIL_FIELD;
    p.jail = BAL.jailTurns;
    this.s.doubles = 0;
    if (this.s.last && this.s.last.pi === pi) this.s.last.dbl = false;
    this.emit('move', { pi, from, to: JAIL_FIELD, jump: true });
    this.emit('jail', { pi, out: false });
  }

  land(pi, dice, depth) {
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
        const text = card.text(this, pi);
        this.s.lastCard = { pi, id: card.id, title: card.title, text, kind: card.kind, deck: f.type, r: this.s.round };
        this.log(`${p.name} zieht „${card.title}“: ${text}`, pi, card.kind);
        this.emit('card', { pi, card, text, deck: f.type });
        const before = p.pos;
        if (card.choice) {
          const options = card.choice(this, pi);
          if (p.human && !this.silent) {
            this.s.pending = { type: 'choice', pi, card: card.id, title: card.title, text, options, deck: f.type };
            this.emit('pending', this.s.pending);
            return;
          }
          this.applyChoice(pi, card, AI.cardChoice(this, pi, card, options));
        } else card.apply(this, pi);
        if (!this.s.pending && p.pos !== before && p.jail === 0 && !p.bankrupt && depth < 2) this.land(pi, dice, depth + 1);
        break;
      }
      case 'tax':
        if (f.taxKind === 'income') {
          const fixed = BAL.incomeTaxFixed * this.mult;
          const pct = Math.round(this.netWorth(pi) * BAL.incomeTaxPct);
          if (p.human && !this.silent) {
            this.s.pending = { type: 'tax', pi, fixed, pct };
            this.emit('pending', this.s.pending);
            return;
          }
          const amt = Math.min(fixed, pct);
          this.log(`${p.name} zahlt ${money(amt)} Einkommensteuer.`, pi, 'bad');
          this.charge(pi, [{ to: 'pot', amount: amt }], 'Steuer');
        } else {
          const amt = BAL.wealthTax * this.mult;
          this.log(`${p.name} zahlt ${money(amt)} Vermögensabgabe.`, pi, 'bad');
          this.charge(pi, [{ to: 'pot', amount: amt }], 'Steuer');
        }
        break;
      case 'festival':
        if (this.s.pot > 0) {
          const amt = this.s.pot;
          this.log(`🎉 ${p.name} gewinnt beim Stadtfest den Topf: ${money(amt)}!`, pi, 'good');
          this.transfer('pot', pi, amt, 'Stadtfest');
          this.emit('festival', { pi, amt });
        } else this.log(`${p.name} feiert beim Stadtfest – der Topf ist leer.`, pi);
        break;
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
      if (p.human && !this.silent) {
        s.pending = { type: 'buy', pi, fi, price };
        this.emit('pending', s.pending);
        return;
      }
      if (p.cash >= price && AI.wantsBuy(this, pi, fi, price)) this.buy(pi, fi);
      return;
    }
    if (pr.owner === pi) return;
    const owner = pr.owner;
    if (pr.mortgaged) {
      this.log(`${f.name} ist beliehen – ${p.name} zahlt keine Miete.`, pi);
    } else {
      const rent = this.rentOf(fi, dice);
      this.log(`${p.name} zahlt ${money(rent)} Miete an ${this.P[owner].name} (${f.name}).`, pi, 'rent');
      this.emit('rent', { pi, owner, fi, rent });
      if (!this.charge(pi, [{ to: owner, amount: rent }], 'Miete', { k: 'offer', fi })) return;
    }
    this.offerTakeover(pi, fi);
  }

  // Übernahmeangebot: fremdes Grundstück (ohne komplettes Viertel) zum 1,6-fachen Wert kaufen
  offerTakeover(pi, fi) {
    const p = this.P[pi];
    const pr = this.s.props[fi];
    if (p.bankrupt || pr.owner < 0 || pr.owner === pi || this.isProtected(fi)) return;
    const price = this.takeoverPrice(fi);
    if (p.cash < price) return;
    if (p.human && !this.silent) {
      this.s.pending = { type: 'takeover', pi, fi, price, owner: pr.owner };
      this.emit('pending', this.s.pending);
      return;
    }
    if (AI.wantsTakeover(this, pi, fi, price)) this.takeover(pi, fi);
  }

  // Antwort auf eine offene Entscheidung des Spielers
  resolve(choice) {
    const s = this.s;
    const pd = s.pending;
    if (!pd || s.phase === 'over') return;
    const pi = pd.pi;
    if (pd.type === 'debt') {
      if (choice === 'bankrupt') {
        s.pending = null;
        this.goBankrupt(pi, pd.list);
        this.maybeFinish();
        return;
      }
      if (this.P[pi].cash < pd.total) return; // erst Geld beschaffen
      s.pending = null;
      this.payList(pi, pd.list, pd.reason);
      this.emit('resolved', { type: pd.type });
      if (pd.cont && pd.cont.k === 'move') { this.moveAndLand(pi, pd.cont.n); return; }
      if (pd.cont && pd.cont.k === 'offer') this.offerTakeover(pi, pd.cont.fi);
      this.maybeFinish();
      return;
    }
    s.pending = null;
    this.emit('resolved', { type: pd.type });
    if (pd.type === 'buy') {
      if (choice === 'buy') this.buy(pi, pd.fi);
      else this.log(`${this.P[pi].name} verzichtet auf ${FIELDS[pd.fi].name}.`, pi);
    } else if (pd.type === 'takeover') {
      if (choice === 'takeover') this.takeover(pi, pd.fi);
    } else if (pd.type === 'offer') {
      if (choice === 'accept') this.buyFrom(pd.fi, pd.buyer, pd.price);
      else this.log(`${this.P[pi].name} lehnt das Angebot von ${this.P[pd.buyer].name} für ${FIELDS[pd.fi].name} ab.`, pi);
    } else if (pd.type === 'tax') {
      const amt = choice === 'pct' ? pd.pct : pd.fixed;
      this.log(`${this.P[pi].name} zahlt ${money(amt)} Einkommensteuer (${choice === 'pct' ? '10 %' : 'Pauschale'}).`, pi, 'bad');
      if (!this.charge(pi, [{ to: 'pot', amount: amt }], 'Steuer')) { this.maybeFinish(); return; }
    } else if (pd.type === 'choice') {
      const card = CARDS.find((c) => c.id === pd.card);
      const p = this.P[pi];
      const before = p.pos;
      this.applyChoice(pi, card, choice);
      if (!s.pending && p.pos !== before && p.jail === 0 && !p.bankrupt) this.land(pi, 7, 1);
    }
    this.maybeFinish();
  }

  applyChoice(pi, card, choice) {
    const text = card.choose(this, pi, choice);
    if (text) this.log(`${this.P[pi].name}: ${text}`, pi, card.kind);
    if (this.s.lastCard) this.s.lastCard.result = text;
  }

  buy(pi, fi) {
    const price = this.buyPrice(fi, pi);
    const p = this.P[pi];
    if (this.s.props[fi].owner >= 0 || p.cash < price) return false;
    this.transfer(pi, 'bank', price, 'Kauf');
    Object.assign(this.s.props[fi], { owner: pi, level: 0, mortgaged: false });
    p.stats.bought++;
    this.log(`${p.name} kauft ${FIELDS[fi].name} für ${money(price)}.`, pi, 'buy');
    this.emit('buy', { pi, fi });
    if (FIELDS[fi].type === 'street' && this.ownsGroup(pi, FIELDS[fi].group)) {
      this.log(`⭐ ${p.name} besitzt jetzt das ganze Viertel – hier darf gebaut werden!`, pi, 'good');
    }
    return true;
  }

  takeover(pi, fi) {
    const pr = this.s.props[fi];
    const old = pr.owner;
    const price = this.takeoverPrice(fi);
    const p = this.P[pi];
    if (old < 0 || old === pi || this.isProtected(fi) || p.cash < price) return false;
    this.transfer(pi, old, price, 'Übernahme');
    pr.owner = pi;
    p.stats.takeovers++;
    this.log(`🤝 ${p.name} übernimmt ${FIELDS[fi].name} von ${this.P[old].name} für ${money(price)}.`, pi, 'takeover');
    this.emit('takeover', { pi, fi, old });
    return true;
  }

  // ---------- Handel ----------
  // Fremde Felder sind handelbar, solange ihr Viertel beim Besitzer nicht komplett ist
  canTrade(fi, buyer) {
    const pr = this.s.props[fi];
    return !!pr && pr.owner >= 0 && pr.owner !== buyer && !this.P[buyer].bankrupt
      && !this.P[pr.owner].bankrupt && !this.isProtected(fi) && this.s.phase !== 'over';
  }

  completesFor(fi, pi) {
    const grp = FIELDS[fi].group;
    return this.countOwned(pi, grp) === GROUP_FIELDS[grp].length - 1;
  }

  askPrice(fi, buyer) {
    const pr = this.s.props[fi];
    let f = BAL.tradeBase;
    if (this.completesFor(fi, buyer)) f += BAL.tradeCompletes;
    f += BAL.tradeOwnerShare * Math.max(0, this.countOwned(pr.owner, FIELDS[fi].group) - 1);
    return Math.round(this.propValue(fi) * f);
  }

  // Kann der Mensch gerade handeln? (eigener Zug, keine offene Entscheidung)
  canHumanTrade() {
    return this.isHumanTurn() && !this.s.pending && (this.s.phase === 'roll' || this.s.phase === 'end');
  }

  buyFrom(fi, buyer, price = this.askPrice(fi, buyer)) {
    if (!this.canTrade(fi, buyer) || this.P[buyer].cash < price) return false;
    const pr = this.s.props[fi];
    const old = pr.owner;
    const p = this.P[buyer];
    this.transfer(buyer, old, price, 'Handel');
    pr.owner = buyer;
    p.stats.takeovers++;
    this.log(`🤝 ${p.name} kauft ${FIELDS[fi].name} von ${this.P[old].name} für ${money(price)}.`, buyer, 'takeover');
    this.emit('takeover', { pi: buyer, fi, old, trade: true });
    if (FIELDS[fi].type === 'street' && this.ownsGroup(buyer, FIELDS[fi].group)) {
      this.log(`⭐ ${p.name} besitzt jetzt das ganze Viertel – hier darf gebaut werden!`, buyer, 'good');
    }
    return true;
  }

  // NPC fragt einmal pro Zug nach einem Feld, das ihm ein Viertel komplettiert
  npcTrade(pi) {
    const s = this.s;
    const key = `${s.round}:${pi}`;
    if (s.tradeKey === key) return false;
    s.tradeKey = key;
    const t = AI.proposeTrade(this, pi);
    if (!t) return false;
    const seller = this.P[t.seller];
    if (seller.human && !this.silent) {
      s.pending = { type: 'offer', pi: t.seller, buyer: pi, fi: t.fi, price: t.price };
      this.emit('pending', s.pending);
      return true;
    }
    if (AI.acceptOffer(this, t.seller, t.fi, t.price, pi)) this.buyFrom(t.fi, pi, t.price);
    else this.log(`${seller.name} lehnt ${money(t.price)} von ${this.P[pi].name} für ${FIELDS[t.fi].name} ab.`, t.seller);
    return true;
  }

  // ---------- Bauen, Verkaufen, Beleihen ----------
  groupOk(fi, pi) {
    const f = FIELDS[fi];
    return f.type === 'street' && this.ownsGroup(pi, f.group)
      && GROUP_FIELDS[f.group].every((i) => !this.s.props[i].mortgaged);
  }

  canBuild(fi, pi) {
    const pr = this.s.props[fi];
    if (!pr || pr.owner !== pi || this.P[pi].bankrupt || this.s.phase === 'over') return false;
    if (!this.groupOk(fi, pi) || pr.level >= BAL.maxLevel) return false;
    const min = Math.min(...GROUP_FIELDS[FIELDS[fi].group].map((i) => this.s.props[i].level));
    return pr.level <= min && this.P[pi].cash >= this.houseCost(fi, pi);
  }

  build(fi, pi) {
    if (!this.canBuild(fi, pi)) return false;
    this.transfer(pi, 'bank', this.houseCost(fi, pi), 'Bau');
    this.s.props[fi].level++;
    this.P[pi].stats.built++;
    this.emit('build', { pi, fi, level: this.s.props[fi].level });
    return true;
  }

  canSell(fi, pi) {
    const pr = this.s.props[fi];
    if (!pr || pr.owner !== pi || pr.level <= 0) return false;
    const max = Math.max(...GROUP_FIELDS[FIELDS[fi].group].map((i) => this.s.props[i].level));
    return pr.level >= max;
  }

  sellBuilding(fi, pi) {
    if (!this.canSell(fi, pi)) return false;
    this.s.props[fi].level--;
    this.transfer('bank', pi, this.houseCost(fi, pi) * BAL.sellRate, 'Verkauf');
    this.emit('sell', { pi, fi, level: this.s.props[fi].level });
    return true;
  }

  canMortgage(fi, pi) {
    const pr = this.s.props[fi];
    if (!pr || pr.owner !== pi || pr.mortgaged) return false;
    return GROUP_FIELDS[FIELDS[fi].group].every((i) => this.s.props[i].level === 0);
  }

  mortgage(fi, pi) {
    if (!this.canMortgage(fi, pi)) return false;
    this.s.props[fi].mortgaged = true;
    this.transfer('bank', pi, this.mortgageValue(fi), 'Hypothek');
    this.log(`${this.P[pi].name} beleiht ${FIELDS[fi].name}.`, pi);
    this.emit('mortgage', { pi, fi, on: true });
    return true;
  }

  canUnmortgage(fi, pi) {
    const pr = this.s.props[fi];
    return !!pr && pr.owner === pi && pr.mortgaged && this.P[pi].cash >= this.unmortgageCost(fi);
  }

  unmortgage(fi, pi) {
    if (!this.canUnmortgage(fi, pi)) return false;
    this.transfer(pi, 'bank', this.unmortgageCost(fi), 'Tilgung');
    this.s.props[fi].mortgaged = false;
    this.emit('mortgage', { pi, fi, on: false });
    return true;
  }

  // ---------- Computergegner ----------
  // Führt den nächsten Schritt eines NPC-Zugs aus. anyPlayer: auch den Menschen spielen (Simulation)
  npcAct(anyPlayer = false) {
    const s = this.s;
    if (s.phase === 'over' || s.pending) return false;
    const pi = s.turn;
    const p = this.P[pi];
    if (p.human && !anyPlayer) return false;
    if (s.phase === 'roll') {
      if (p.jail > 0) AI.jailDecision(this, pi);
      this.roll();
      return true;
    }
    if (s.phase === 'end') {
      if (this.npcTrade(pi)) return true;
      AI.manage(this, pi);
      this.endTurn();
      return true;
    }
    return false;
  }

  // ---------- Rebirth ----------
  rebirthGain() {
    const s = this.s;
    const base = 3 + 2 * (s.level - 1);
    const speed = s.round <= 30 ? 3 : s.round <= 45 ? 2 : s.round <= 60 ? 1 : 0;
    const props = Math.floor(this.ownedBy(0).length / 7);
    return { base, speed, props, total: base + speed + props };
  }

  consolationGain() {
    return this.P.filter((p) => !p.human && p.bankrupt).length;
  }
}

export { UPGRADES, citySize };
