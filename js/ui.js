// BusinessCity – Darstellung & Bedienung
import {
  FIELDS, GROUPS, GROUP_FIELDS, BAL, UPGRADES, CHARACTERS, citySize, buildingName, cityMult,
} from './config.js';
import { fmt, money, short, duration } from './format.js';
import { upgradeLevel, upgradeCost, offlineHours, cityName } from './game.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const isDark = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) < 140;
};

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

// Häuser/Hotel als kleine Formen (CSS)
export const houseHTML = (l) => (l >= 5 ? '<i class="ht"></i>' : '<i class="hs"></i>'.repeat(l));

function gridPos(i) {
  if (i === 0) return { r: 11, c: 11, side: 'b', corner: true };
  if (i < 10) return { r: 11, c: 11 - i, side: 'b' };
  if (i === 10) return { r: 11, c: 1, side: 'b', corner: true };
  if (i < 20) return { r: 11 - (i - 10), c: 1, side: 'l' };
  if (i === 20) return { r: 1, c: 1, side: 't', corner: true };
  if (i < 30) return { r: 1, c: 1 + (i - 20), side: 't' };
  if (i === 30) return { r: 1, c: 11, side: 't', corner: true };
  return { r: 1 + (i - 30), c: 11, side: 'r' };
}

function setText(el, v) {
  if (el && el.textContent !== v) el.textContent = v;
}
function setHTML(el, v) {
  if (el && el._html !== v) { el.innerHTML = v; el._html = v; }
}

const FIELD_DESC = {
  start: 'Wer über Start zieht oder darauf landet, kassiert das Gehalt.',
  chance: 'Zieh eine Chance-Karte. Wer hinten liegt, zieht öfter gute Karten.',
  event: 'Zieh eine Stadtereignis-Karte. Manche Karten lassen dich entscheiden.',
  jail: 'Nur zu Besuch. Wer zur Steuerprüfung muss, sitzt hier bis zu 3 Runden – außer er würfelt einen Pasch, zahlt die Kaution oder nutzt eine Freikarte.',
  gotojail: 'Ab ins Finanzamt! Du ziehst nicht über Start.',
};

export class UI {
  constructor(app) {
    this.app = app;
    this.fieldEls = [];
    this.tokens = [];
    this.anim = [null, null, null, null];
    this.sig = {};
    this.activeTab = 'props';
    this.lastChart = 0;
    this.lastSlow = 0;
    this.buildBoard();
    this.bindStatic();
    window.addEventListener('resize', () => this.placeAllTokens());
  }

  get g() { return this.app.game; }

  attach(game) {
    game.on((t, d) => this.onEvent(t, d));
    if (this.b3d) this.b3d.attach(game);
    this.sig = {};
    this.buildPlayers();
    this.buildTokens();
    this.buildOptions();
    this.showCard(game.s.lastCard, false);
    this.renderDice(game.s.last ? game.s.last.d1 : 1, game.s.last ? game.s.last.d2 : 1, false);
    this.closeModal();
    this.render(true);
    requestAnimationFrame(() => this.placeAllTokens());
  }

  // ---------- Aufbau ----------
  buildBoard() {
    const board = $('board');
    FIELDS.forEach((f, i) => {
      const gp = gridPos(i);
      const el = document.createElement('div');
      el.className = `field side-${gp.side} ${f.type}${gp.corner ? ' corner' : ''}${f.price ? '' : ' special'}`;
      el.style.gridRow = gp.r;
      el.style.gridColumn = gp.c;
      el.dataset.fi = i;
      const isStreet = f.type === 'street';
      el.innerHTML = `
        ${isStreet ? `<div class="band" style="background:${GROUPS[f.group].color}"><span class="houses"></span></div>` : ''}
        <div class="body">
          ${f.icon ? `<div class="ficon">${f.icon}</div>` : ''}
          <div class="fname">${esc(f.name)}</div>
          <div class="fsub"></div>
        </div>
        <div class="own"></div><div class="owner"></div>`;
      el.addEventListener('click', () => this.showFieldInfo(i));
      board.appendChild(el);
      this.fieldEls[i] = el;
    });
  }

  buildTokens() {
    const layer = $('tokens');
    layer.innerHTML = '';
    this.tokens = this.g.P.map((p, i) => {
      const t = document.createElement('div');
      t.className = 'token';
      t.style.setProperty('--c', p.color);
      t.innerHTML = `<span>${p.emoji}</span>`;
      t.title = p.name;
      layer.appendChild(t);
      this.anim[i] = null;
      return t;
    });
  }

  bindStatic() {
    $('actions').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (b) this.app.action(b.dataset.act);
    });
    $('btnPause').addEventListener('click', () => { this.app.togglePause(); this.render(true); });
    document.querySelector('.tools').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-open]');
      if (b) this.openDrawer(b.dataset.open);
    });
    $('drawerClose').addEventListener('click', () => this.closeDrawer());
    $('drawerShade').addEventListener('click', () => this.closeDrawer());
    $('speedBtns').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-speed]');
      if (!b) return;
      this.g.s.settings.speed = Number(b.dataset.speed);
      this.render(true);
    });
    $('tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.selectTab(b.dataset.tab);
    });
    $('tab-props').addEventListener('click', (e) => this.onManageClick(e, false));
    $('modalBody').addEventListener('click', (e) => this.onManageClick(e, true));
    $('tab-prestige').addEventListener('click', (e) => this.onPrestigeClick(e));
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !e.target.closest('input, textarea, button') && $('modal').classList.contains('hidden')) {
        e.preventDefault();
        this.app.primaryAction();
      }
      if (e.code === 'Escape') {
        if (this.isModalOpen()) { if (this.modalDismissable) this.closeModal(); } else if (this.drawerOpen) this.closeDrawer();
      }
    });
    $('btnView').addEventListener('click', () => {
      const s = this.g.s.settings;
      s.view3d = !s.view3d;
      this.applyView();
      this.app.save();
    });
    document.querySelector('.hud3d-cam').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-cam]');
      if (!b || !this.b3d) return;
      if (b.dataset.cam === 'cine') {
        const s = this.g.s.settings;
        s.cinematic = !s.cinematic;
        this.toast(s.cinematic ? '🎥 Kamerafahrten an.' : '🎥 Kamerafahrten aus: freie Kamera.');
        if (s.cinematic) this.b3d.view('overview');
        this.app.save();
      } else this.b3d.view(b.dataset.cam);
      this.render(true);
    });
    $('modal').addEventListener('click', (e) => {
      if (e.target.id === 'modal' && this.modalDismissable) this.closeModal();
    });
  }

  selectTab(tab, open = true) {
    if (open && !this.drawerOpen) { this.openDrawer(tab); return; }
    this.activeTab = tab;
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x.dataset.tab === tab));
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.id === `tab-${tab}`));
    this.sig = { ...this.sig, props: null, prestige: null };
    this.render(true);
  }

  openDrawer(tab) {
    if (tab) this.selectTab(tab, false);
    this.drawerOpen = true;
    $('drawer').classList.add('open');
    $('drawer').setAttribute('aria-hidden', 'false');
    $('drawerShade').classList.remove('hidden');
    document.querySelectorAll('.tools [data-open]').forEach((b) => b.classList.toggle('on', b.dataset.open === this.activeTab));
    this.sig = { ...this.sig, props: null, prestige: null };
    this.render(true);
  }

  closeDrawer() {
    this.drawerOpen = false;
    $('drawer').classList.remove('open');
    $('drawer').setAttribute('aria-hidden', 'true');
    $('drawerShade').classList.add('hidden');
    document.querySelectorAll('.tools [data-open]').forEach((b) => b.classList.remove('on'));
  }

  // ---------- 2D / 3D ----------
  async applyView() {
    const want3d = !!this.g.s.settings.view3d;
    if (want3d && !this.b3d) {
      try {
        const mod = await import('./board3d.js');
        if (!mod.webglAvailable()) throw new Error('WebGL nicht verfügbar');
        this.b3d = new mod.Board3D(this.app, $('stage3d'));
        this.b3d.attach(this.g);
      } catch (e) {
        console.warn('3D-Ansicht nicht verfügbar:', e);
        this.g.s.settings.view3d = false;
        this.no3d = true;
        this.toast('3D-Ansicht wird von diesem Browser nicht unterstützt – 2D-Ansicht aktiv.', 'bad');
        return this.applyView();
      }
    }
    const on = want3d && !!this.b3d;
    $('stage3d').classList.toggle('hidden', !on);
    $('board').classList.toggle('hidden3d', on);
    const center = $('center');
    if (on) $('hud3d').appendChild(center);
    else $('board').insertBefore(center, $('tokens'));
    if (this.b3d) this.b3d.setVisible(on);
    $('table').classList.toggle('mode3d', on);
    $('btnView').textContent = on ? '2D' : '3D';
    $('btnView').disabled = !!this.no3d;
    if (!on) requestAnimationFrame(() => this.placeAllTokens());
    this.render(true);
    return on;
  }

  get is3d() { return !!(this.b3d && this.g.s.settings.view3d); }

  // ---------- Events aus der Engine ----------
  onEvent(type, d) {
    const g = this.g;
    switch (type) {
      case 'dice':
        this.renderDice(d.d1, d.d2, true);
        break;
      case 'move':
        this.animateMove(d);
        break;
      case 'card':
        this.showCard(g.s.lastCard, true);
        break;
      case 'pending':
        this.app.queueUI(() => this.showPending(d), d.type === 'debt' ? 300 : 0);
        break;
      case 'money':
        this.moneyFly(d);
        break;
      case 'festival':
        if (g.P[d.pi].human) this.toast(`🎉 Du gewinnst den Stadtfest-Topf: <b>${money(d.amt)}</b>`, 'good');
        break;
      case 'takeover':
        if (g.P[d.old].human) this.toast(`${esc(g.P[d.pi].name)} hat dir <b>${esc(FIELDS[d.fi].name)}</b> abgekauft.`, d.trade ? '' : 'bad');
        else if (g.P[d.pi].human) this.toast(`🤝 <b>${esc(FIELDS[d.fi].name)}</b> gehört jetzt dir.`, 'good');
        this.flash(d.fi);
        break;
      case 'bankrupt':
        if (!g.P[d.pi].human) {
          this.toast(`💥 <b>${esc(g.P[d.pi].name)}</b> ist bankrott! ${d.freed.length} Grundstücke sind wieder zu haben.`, 'good', 6000);
        }
        break;
      case 'over':
        this.app.queueUI(() => this.showOver(), 1600);
        break;
      case 'buy':
      case 'build':
        this.flash(d.fi);
        break;
      case 'jail':
        if (!d.out && g.P[d.pi].human) this.toast('🏛️ Du sitzt im Finanzamt. Würfle einen Pasch, zahle die Kaution oder nutze eine Freikarte.', 'bad', 5000);
        break;
      default:
        break;
    }
  }

  flash(fi) {
    const el = this.fieldEls[fi];
    if (!el) return;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }

  // ---------- Geldfluss ----------
  anchorOf(who) {
    if (typeof who === 'number') {
      const el = this.pcards && this.pcards[who];
      if (el) {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width * 0.25, y: r.top + r.height * 0.5, el };
      }
    }
    const c = (this.is3d ? $('stage3d') : $('board')).getBoundingClientRect();
    return { x: c.left + c.width / 2, y: c.top + c.height / 2 };
  }

  moneyFly(d) {
    if (document.hidden) return;
    const from = this.anchorOf(d.from);
    const to = this.anchorOf(d.to);
    const layer = $('flyLayer');
    const label = money(d.amount);
    if (typeof d.from === 'number') this.floatText(d.from, `−${label}`, 'bad');
    if (typeof d.to === 'number') this.floatText(d.to, `+${label}`, 'good');
    if (layer.childElementCount > 24 || this.is3d) return;
    const n = Math.min(4, 1 + Math.floor(Math.log10(Math.max(10, d.amount / this.g.mult)) - 1));
    for (let k = 0; k < n; k++) {
      const el = document.createElement('div');
      el.className = 'bill';
      el.textContent = d.from === 'pot' || d.to === 'pot' ? '🪙' : '💶';
      el.style.left = `${from.x}px`;
      el.style.top = `${from.y}px`;
      layer.appendChild(el);
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const lift = -40 - Math.random() * 40;
      el.animate([
        { transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 },
        { transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 + lift}px)) scale(1.15)`, opacity: 1, offset: 0.5 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.8)`, opacity: 0.2 },
      ], { duration: 750, delay: k * 90, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => el.remove();
    }
  }

  floatText(pi, text, cls) {
    const card = this.pcards && this.pcards[pi];
    if (!card) return;
    const el = document.createElement('div');
    el.className = `floatmoney ${cls}`;
    el.textContent = text;
    card.appendChild(el);
    setTimeout(() => el.remove(), 1600);
    card.classList.remove('pulse-good', 'pulse-bad');
    void card.offsetWidth;
    card.classList.add(`pulse-${cls}`);
  }

  // ---------- Würfel & Karten ----------
  renderDice(d1, d2, animate) {
    [[$('die1'), d1], [$('die2'), d2]].forEach(([el, v]) => {
      el.innerHTML = Array.from({ length: 9 }, (_, k) => `<i class="${PIPS[v].includes(k) ? 'on' : ''}"></i>`).join('');
      if (animate) {
        el.classList.remove('roll');
        void el.offsetWidth;
        el.classList.add('roll');
      }
    });
  }

  showCard(c, animate) {
    const el = $('cardView');
    if (!c) {
      el.className = 'cardview empty';
      el.innerHTML = '';
      return;
    }
    const p = this.g.P[c.pi];
    el.className = `cardview ${c.kind} deck-${c.deck}`;
    el.innerHTML = `<div class="cw">${c.deck === 'chance' ? 'Chance' : 'Stadtereignis'} · ${p.emoji} ${esc(p.short)}</div>
      <div class="ct">${esc(c.title)}</div><div>${esc(c.text)}</div>`;
    if (animate) {
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
    }
  }

  // ---------- Figuren (2D) ----------
  tokenXY(pi, fi) {
    const f = this.fieldEls[fi];
    const x = f.offsetLeft + f.offsetWidth / 2;
    const y = f.offsetTop + f.offsetHeight / 2;
    const off = [[-1, -1], [1, -1], [-1, 1], [1, 1]][pi % 4];
    const d = Math.min(f.offsetWidth, f.offsetHeight) * 0.22;
    return [x + off[0] * d, y + off[1] * d];
  }

  placeToken(pi, fi, ms = 0) {
    const t = this.tokens[pi];
    if (!t) return;
    const [x, y] = this.tokenXY(pi, fi);
    t.style.transitionDuration = `${ms}ms`;
    t.style.left = `${x}px`;
    t.style.top = `${y}px`;
  }

  placeAllTokens() {
    if (!this.g) return;
    this.g.P.forEach((p, i) => { if (!this.anim[i]) this.placeToken(i, p.pos, 0); });
  }

  animateMove(d) {
    const { pi, from, to } = d;
    if (this.anim[pi]) { clearTimeout(this.anim[pi].timer); this.anim[pi] = null; }
    const n = d.n === undefined ? (to - from + 40) % 40 : d.n;
    if (d.jump || n === 0 || document.hidden || this.is3d) {
      this.placeToken(pi, to, 200);
      return;
    }
    const steps = Math.abs(n);
    const dir = n > 0 ? 1 : -1;
    const per = 110;
    this.app.hold(steps * per + 120);
    let k = 0;
    let pos = from;
    const a = { timer: null };
    this.anim[pi] = a;
    const tick = () => {
      pos = (pos + dir + 40) % 40;
      k++;
      this.placeToken(pi, pos, per);
      if (k < steps) a.timer = setTimeout(tick, per);
      else this.anim[pi] = null;
    };
    tick();
  }

  // ---------- Rendering ----------
  render(force = false) {
    if (!this.g) return;
    const now = performance.now();
    this.renderBoard();
    this.renderCenter();
    this.renderPlayers();
    if (force || now - this.lastSlow > 400) {
      this.lastSlow = now;
      if (this.drawerOpen) this.renderTab();
      this.renderTop();
      if (this.debtOpen) this.renderDebt();
    }
  }

  renderTop() {
    const s = this.g.s;
    setText($('topCity'), `Stadt ${s.level} · ${s.cityName} · ${citySize(s.level)}`);
    setText($('topStars'), `🚀 ${fmt(s.meta.rp)} RP`);
  }

  renderBoard() {
    const g = this.g;
    const s = g.s;
    FIELDS.forEach((f, fi) => {
      const el = this.fieldEls[fi];
      const sub = el.querySelector('.fsub');
      const pr = s.props[fi];
      if (pr) {
        const owned = pr.owner >= 0;
        el.classList.toggle('owned', owned);
        el.classList.toggle('mortgaged', pr.mortgaged);
        el.classList.toggle('mine', pr.owner === 0);
        setText(sub, owned ? (pr.mortgaged ? 'beliehen' : short(g.rentOf(fi)) + ' €') : short(g.buyPrice(fi, 0)) + ' €');
        const ow = el.querySelector('.owner');
        if (owned && ow._o !== pr.owner) { el.style.setProperty('--oc', g.P[pr.owner].color); ow.textContent = g.P[pr.owner].emoji; ow._o = pr.owner; }
        const band = el.querySelector('.band');
        if (band) setHTML(band, pr.mortgaged ? '' : houseHTML(pr.level));
      } else if (f.type === 'festival') {
        setText(sub, short(s.pot) + ' €');
      } else if (f.type === 'tax') {
        setText(sub, f.taxKind === 'income' ? short(BAL.incomeTaxFixed * g.mult) + ' € / 10 %' : short(BAL.wealthTax * g.mult) + ' €');
      } else if (f.type === 'start') {
        setText(sub, '+' + short(g.salary(0)) + ' €');
      } else if (f.type === 'jail') {
        setText(sub, 'nur zu Besuch');
      }
    });
    this.tokens.forEach((t, i) => {
      t.classList.toggle('active', i === s.turn);
      t.classList.toggle('gone', g.P[i].bankrupt);
    });
    g.P.forEach((p, i) => {
      if (!this.anim[i] && this.tokens[i] && this.tokens[i]._pos !== p.pos) {
        this.placeToken(i, p.pos, 120);
        this.tokens[i]._pos = p.pos;
      } else if (this.anim[i] && this.tokens[i]) this.tokens[i]._pos = -1;
    });
  }

  // Aktionsknöpfe je nach Zustand
  actionButtons() {
    const g = this.g;
    const s = g.s;
    const p = g.cur;
    if (s.phase === 'over') return [{ act: 'over', label: s.result === 'win' ? '🏆 Aufstieg' : '🔁 Ergebnis', cls: 'primary' }];
    if (s.pending && s.pending.pi === 0 && !this.app.offlineRunning) return [{ act: 'pending', label: '❗ Entscheidung', cls: 'primary' }];
    if (!p.human || this.app.offlineRunning) return [];
    if (s.pending) return [];
    const hold = this.app.isHolding();
    if (s.phase === 'roll') {
      const b = [{ act: 'roll', label: p.jail > 0 ? '🎲 Pasch versuchen' : s.doubles > 0 ? '🎲 Nochmal würfeln' : '🎲 Würfeln', cls: 'primary', dis: hold }];
      if (p.jail > 0) {
        b.push({ act: 'jailpay', label: `💶 Kaution ${short(g.jailFee())} €`, dis: !g.canJailPay(0) });
        if (p.jailCards > 0) b.push({ act: 'jailcard', label: '🎫 Freikarte' });
      }
      return b;
    }
    if (s.phase === 'end') return [{ act: 'end', label: '✅ Zug beenden', cls: 'primary', dis: hold }];
    return [];
  }

  renderCenter() {
    const g = this.g;
    const s = g.s;
    setText($('cityName'), s.cityName);
    setText($('eraName'), `${citySize(s.level)} · Preise ×${fmt(s.mult)}`);
    setText($('roundNo'), fmt(s.round));
    setText($('econIdx'), '×' + s.rentIndex.toFixed(2).replace('.', ','));
    setText($('potVal'), money(s.pot));
    const p = g.cur;
    let info;
    if (this.app.offlineRunning) info = 'Willkommen zurück …';
    else if (s.phase === 'over') info = s.result === 'win' ? '🏆 <b>Du hast die Stadt erobert!</b>' : '💥 <b>Du bist bankrott.</b>';
    else if (s.pending && s.pending.pi === 0) info = '<b>Deine Entscheidung ist gefragt.</b>';
    else if (p.human) {
      if (s.phase === 'end') {
        const tip = g.freeFields().length < 6 && !Object.keys(GROUP_FIELDS).some((grp) => grp !== 'hub' && grp !== 'util' && g.ownsGroup(0, grp))
          && Object.keys(GROUP_FIELDS).some((grp) => GROUP_FIELDS[grp].some((fi) => g.completesFor(fi, 0) && g.canTrade(fi, 0)));
        info = tip ? '<b>Tipp:</b> Dir fehlt nur eine Straße – kauf sie über 🏠 Besitz → Handel ab!'
          : '<b>Du bist dran:</b> kaufen, bauen, handeln – dann Zug beenden.';
      }
      else if (p.jail > 0) info = `<b>Du sitzt im Finanzamt</b> (noch ${p.jail} Versuche).`;
      else info = '<b>Du bist dran!</b> Würfle (Leertaste).';
    } else if (this.app.paused) info = '⏸ Gegner pausiert';
    else info = `Am Zug: <b>${p.emoji} ${esc(p.name)}</b>${p.jail > 0 ? ' (im Finanzamt)' : ''}`;
    setHTML($('turnInfo'), info);
    const btns = this.actionButtons();
    const sig = JSON.stringify(btns);
    if ($('actions')._sig !== sig) {
      $('actions')._sig = sig;
      $('actions').innerHTML = btns.map((b) => `<button class="btn ${b.cls || ''}" data-act="${b.act}" ${b.dis ? 'disabled' : ''}>${b.label}</button>`).join('');
    }
    setText($('btnPause'), this.app.paused ? '▶' : '⏸');
    $('btnPause').classList.toggle('on', this.app.paused);
    const cine = document.querySelector('.hud3d-cam [data-cam="cine"]');
    setText($('roundNo'), fmt(s.round));
    if (cine) cine.classList.toggle('on', !!s.settings.cinematic);
    document.querySelectorAll('#speedBtns button[data-speed]').forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === s.settings.speed));
    const tick = s.log.slice(-4).reverse().map((l) => `<div>${esc(l.t)}</div>`).join('');
    setHTML($('ticker'), tick);
  }

  // ---------- Spielerplätze rund ums Brett ----------
  buildPlayers() {
    this.pcards = this.g.P.map((p, i) => {
      const box = $(`seat${i}`);
      box.innerHTML = `
      <div class="plate${p.human ? ' me' : ''}" data-pi="${i}" style="--c:${p.color}">
        <div class="ph"><span class="av">${p.emoji}</span>
          <div class="pid"><span class="pn">${esc(p.name)}</span><span class="pst"></span></div>
          <span class="turnmark">am Zug</span></div>
        <div class="pm"><b class="cash"></b><span class="nw"></span></div>
        <div class="deeds"></div>
        <div class="pflags"></div>
        <div class="broke">BANKROTT</div>
      </div>`;
      const el = box.firstElementChild;
      el.addEventListener('click', (e) => {
        const dc = e.target.closest('.dc');
        if (dc) { this.showFieldInfo(Number(dc.dataset.fi)); return; }
        if (i === 0) this.openDrawer('props');
        else this.showPlayer(i);
      });
      return el;
    });
  }

  deedHTML(fi) {
    const g = this.g;
    const f = FIELDS[fi];
    const pr = g.s.props[fi];
    const marks = pr.mortgaged ? '' : pr.level >= 5 ? '<b class="dt"></b>' : '<b class="dh"></b>'.repeat(pr.level);
    const icon = f.type !== 'street' ? `<span class="ic">${f.icon}</span>` : '';
    const tip = `${f.name} – ${pr.mortgaged ? 'beliehen' : `Miete ${money(g.rentOf(fi))}`}`;
    return `<i class="dc${pr.mortgaged ? ' mort' : ''}" data-fi="${fi}" style="--g:${GROUPS[f.group].color}" title="${esc(tip)}">${icon}${marks}</i>`;
  }

  // Besitzkarten eines Spielers, nach Vierteln gestapelt
  deedsHTML(pi) {
    const g = this.g;
    const owned = g.ownedBy(pi);
    if (!owned.length) return `<span class="none">${pi === 0 ? 'Noch keine Grundstücke – lande auf einem freien Feld und kauf es.' : 'keine Grundstücke'}</span>`;
    const groups = [...new Set(owned.map((fi) => FIELDS[fi].group))].sort((a, b) => GROUP_FIELDS[a][0] - GROUP_FIELDS[b][0]);
    return groups.map((grp) => {
      const all = GROUP_FIELDS[grp];
      const mine = all.filter((fi) => g.s.props[fi].owner === pi);
      const full = grp !== 'hub' && grp !== 'util' && mine.length === all.length;
      return `<span class="dg${full ? ' full' : ''}" title="${esc(GROUPS[grp].name)}: ${mine.length}/${all.length}${full ? ' – komplett' : ''}">${mine.map((fi) => this.deedHTML(fi)).join('')}</span>`;
    }).join('');
  }

  renderPlayers() {
    const g = this.g;
    const rank = g.ranking();
    g.P.forEach((p, i) => {
      const el = this.pcards[i];
      el.classList.toggle('active', g.s.turn === i && g.s.phase !== 'over' && !p.bankrupt);
      el.classList.toggle('out', p.bankrupt);
      const r = rank.indexOf(i);
      const st = p.bankrupt ? `raus in Runde ${p.out}` : `<span class="r${r}">Platz ${r + 1}</span>${p.human ? '' : ` · ${g.style(i).label}`}`;
      setHTML(el.querySelector('.pst'), st);
      setText(el.querySelector('.cash'), money(p.cash));
      setText(el.querySelector('.nw'), `Vermögen ${money(g.netWorth(i))}`);
      const b = [];
      if (p.jail > 0) b.push('<span class="flag bad">🏛️ Finanzamt</span>');
      if (p.jailCards > 0) b.push(`<span class="flag good" title="Freikarte fürs Finanzamt">🎫 ${p.jailCards}</span>`);
      setHTML(el.querySelector('.pflags'), b.join(''));
      setHTML(el.querySelector('.deeds'), this.deedsHTML(i));
      el.classList.toggle('many', g.ownedBy(i).length > 12);
    });
  }

  renderTab() {
    switch (this.activeTab) {
      case 'props': this.renderProps(); break;
      case 'prestige': this.renderPrestige(); break;
      case 'stats': this.renderStats(); break;
      case 'log': this.renderLog(); break;
      case 'options': this.renderOptions(); break;
      default: break;
    }
  }

  // ---------- Besitz verwalten ----------
  manageHTML() {
    const g = this.g;
    const owned = g.ownedBy(0);
    if (!owned.length) return '<p class="muted">Du besitzt noch keine Grundstücke. Lande auf einem freien Feld, um es zu kaufen.</p>';
    const groups = [...new Set(owned.map((fi) => FIELDS[fi].group))]
      .sort((a, b) => GROUP_FIELDS[a][0] - GROUP_FIELDS[b][0]);
    return groups.map((grp) => {
      const all = GROUP_FIELDS[grp];
      const mine = all.filter((fi) => g.s.props[fi].owner === 0);
      const full = mine.length === all.length;
      const isStreet = grp !== 'hub' && grp !== 'util';
      return `<div class="grp">
        <div class="grph"><i class="sw" style="background:${GROUPS[grp].color}"></i><b>${GROUPS[grp].name}</b>
          <span class="muted small">${mine.length}/${all.length}${full && isStreet ? ' · ⭐ komplett – bebaubar' : ''}</span></div>
        ${mine.map((fi) => this.propRowHTML(fi)).join('')}
      </div>`;
    }).join('');
  }

  // Fremde Felder aus Vierteln, in denen du schon etwas besitzt
  tradeHTML() {
    const g = this.g;
    const can = g.canHumanTrade();
    const list = Object.keys(GROUP_FIELDS)
      .filter((grp) => grp !== 'hub' && grp !== 'util' && g.countOwned(0, grp) > 0 && !g.ownsGroup(0, grp))
      .flatMap((grp) => GROUP_FIELDS[grp].filter((fi) => g.canTrade(fi, 0)))
      .sort((a, b) => (g.completesFor(b, 0) - g.completesFor(a, 0)) || a - b);
    if (!list.length) return '';
    return `<div class="grp trade"><div class="grph"><b>🤝 Handel</b><span class="muted small">fehlende Straßen abkaufen</span></div>
      ${list.map((fi) => {
        const f = FIELDS[fi];
        const o = g.P[g.s.props[fi].owner];
        const price = g.askPrice(fi, 0);
        const done = g.completesFor(fi, 0);
        return `<div class="proprow" data-fi="${fi}">
          <div class="pinfo"><div class="pn"><i class="sw" style="background:${GROUPS[f.group].color}"></i> ${esc(f.name)}</div>
            <div class="pd">${o.emoji} ${esc(o.short)}${done ? ' · <b>komplettiert dein Viertel!</b>' : ''}</div></div>
          <div class="pbtn"><button class="btn small ${done ? 'primary' : ''}" data-act="trade" data-fi="${fi}" ${can && g.P[0].cash >= price ? '' : 'disabled'}
            title="${can ? 'Zum Verkaufspreis abkaufen' : 'Nur in deinem Zug möglich'}">Kaufen ${short(price)} €</button></div>
        </div>`;
      }).join('')}
      ${can ? '' : '<p class="small muted">Handeln geht nur in deinem eigenen Zug.</p>'}
    </div>`;
  }

  propRowHTML(fi) {
    const g = this.g;
    const f = FIELDS[fi];
    const pr = g.s.props[fi];
    const btn = (act, label, ok, title) => `<button class="btn small" data-act="${act}" data-fi="${fi}" ${ok ? '' : 'disabled'} title="${title}">${label}</button>`;
    const street = f.type === 'street';
    return `<div class="proprow${pr.mortgaged ? ' mort' : ''}" data-fi="${fi}">
      <div class="pinfo"><div class="pn">${esc(f.name)} ${houseHTML(pr.level)}</div>
        <div class="pd">${pr.mortgaged ? 'beliehen – keine Miete' : `Miete <b>${money(g.rentOf(fi))}</b>`}</div></div>
      <div class="pbtn">
        ${street ? btn('build', `🏠+ ${short(g.houseCost(fi, 0))}`, g.canBuild(fi, 0), pr.level >= 4 ? 'Hotel bauen' : 'Haus bauen (gleichmäßig im Viertel)') : ''}
        ${street ? btn('sell', `🏠− ${short(g.houseCost(fi, 0) * BAL.sellRate)}`, g.canSell(fi, 0), 'Gebäude für 50 % verkaufen') : ''}
        ${pr.mortgaged
          ? btn('unmort', `Tilgen ${short(g.unmortgageCost(fi))}`, g.canUnmortgage(fi, 0), 'Hypothek zurückzahlen (+10 % Zinsen)')
          : btn('mort', `Beleihen +${short(g.mortgageValue(fi))}`, g.canMortgage(fi, 0), 'Hypothek aufnehmen: 50 % des Preises, solange keine Miete')}
      </div>
    </div>`;
  }

  onManageClick(e, inModal) {
    const b = e.target.closest('button[data-act]');
    const g = this.g;
    if (!b) {
      const row = e.target.closest('.proprow');
      if (row && !inModal) this.showFieldInfo(Number(row.dataset.fi));
      return;
    }
    const fi = Number(b.dataset.fi);
    const act = b.dataset.act;
    let ok = false;
    if (act === 'build') ok = g.build(fi, 0);
    else if (act === 'sell') ok = g.sellBuilding(fi, 0);
    else if (act === 'mort') ok = g.mortgage(fi, 0);
    else if (act === 'unmort') ok = g.unmortgage(fi, 0);
    else if (act === 'trade') {
      ok = g.canHumanTrade() && g.buyFrom(fi, 0);
      if (ok && inModal) { this.closeModal(); inModal = false; }
    } else return;
    if (!ok) this.toast('Das geht gerade nicht.', 'bad');
    this.sig.props = null;
    if (inModal && this.debtOpen) this.renderDebt();
    if (inModal && this.fieldOpen !== undefined) this.showFieldInfo(this.fieldOpen);
    this.app.save();
    this.render(true);
  }

  renderProps() {
    const g = this.g;
    const box = $('tab-props');
    const sig = JSON.stringify([g.s.props, g.P[0].cash, g.s.rentIndex, g.s.phase, g.s.turn, !!g.s.pending]);
    if (this.sig.props === sig) return;
    this.sig.props = sig;
    box.innerHTML = `
      <div class="kv">
        <span>Gehalt über Start</span><span>${money(g.salary(0))}</span>
        <span>Immobilienwert</span><span>${money(g.propertyValue(0))}</span>
        <span>Offline-Mieten je Stunde</span><span>${money(g.offlinePerHour(0))}</span>
      </div>
      <p class="note">Bauen nur auf kompletten Vierteln, gleichmäßig verteilt (max. 4 Häuser, dann Hotel).
      Beleihen bringt sofort Geld, das Feld bringt dann aber keine Miete.
      Fehlt dir eine Straße, kannst du sie im eigenen Zug abkaufen.</p>
      ${this.tradeHTML()}
      ${this.manageHTML()}`;
  }

  // ---------- Aufstieg ----------
  renderPrestige() {
    const g = this.g;
    const meta = g.s.meta;
    const box = $('tab-prestige');
    const sig = JSON.stringify([meta.upgrades, meta.rp, g.s.level, g.s.phase]);
    if (this.sig.prestige === sig) return;
    this.sig.prestige = sig;
    const gain = g.rebirthGain();
    box.innerHTML = `
      <div class="prestige-box">
        <h3>🚀 Rebirth</h3>
        <p class="small">Treibe alle Gegner in den Bankrott. Dann ziehst du in eine <b>größere Stadt</b>:
        gleiches Brett, aber alle Preise, Mieten und Gehälter <b>×${fmt(BAL.cityGrowth)}</b> – und die Gegner werden stärker.
        Für jeden Sieg gibt es <b>Rebirth-Punkte (RP)</b> für dauerhafte Vorteile.</p>
        <div class="kv">
          <span>Jetzt</span><span>Stadt ${g.s.level}: ${esc(g.s.cityName)} (${citySize(g.s.level)})</span>
          <span>Nächste Stadt</span><span>${esc(cityName(g.s.level + 1))} (${citySize(g.s.level + 1)}, ×${fmt(cityMult(g.s.level + 1))})</span>
          <span>RP bei Sieg jetzt</span><span class="big">+${gain.total}</span>
        </div>
        <p class="small muted">Grundwert ${gain.base} · Tempo-Bonus ${gain.speed} (Sieg bis Runde 30/45/60) · Besitz-Bonus ${gain.props}. Wer pleitegeht, bekommt 1 RP je bereits besiegtem Gegner und versucht die Stadt erneut.</p>
      </div>
      <h3>Vorteile <span class="muted small">(verfügbar: ${fmt(meta.rp)} RP)</span></h3>
      ${UPGRADES.map((u) => {
        const l = upgradeLevel(meta, u.id);
        const maxed = l >= u.max;
        const cost = upgradeCost(meta, u);
        const later = ['capital', 'estate', 'lawyer'].includes(u.id);
        return `<div class="upg">
          <div class="ui">${u.icon}</div>
          <div><div class="un">${esc(u.name)} <span class="muted small">Stufe ${l}/${u.max}</span></div><div class="ud">${esc(u.desc)}${later ? ' · ab der nächsten Stadt' : ''}</div></div>
          <button class="btn small ${maxed ? '' : 'primary'}" data-act="upg" data-id="${u.id}" ${maxed || meta.rp < cost ? 'disabled' : ''}>${maxed ? 'max' : `${fmt(cost)} RP`}</button>
        </div>`;
      }).join('')}
      <p class="small muted">Siege: ${meta.wins} · Niederlagen: ${meta.losses} · Größte Stadt: ${meta.bestLevel}</p>`;
  }

  onPrestigeClick(e) {
    const b = e.target.closest('button[data-act]');
    if (!b || b.dataset.act !== 'upg') return;
    const meta = this.g.s.meta;
    const u = UPGRADES.find((x) => x.id === b.dataset.id);
    const cost = upgradeCost(meta, u);
    if (meta.rp >= cost && upgradeLevel(meta, u.id) < u.max) {
      meta.rp -= cost;
      meta.upgrades[u.id] = upgradeLevel(meta, u.id) + 1;
      this.toast(`${u.icon} ${u.name} auf Stufe ${meta.upgrades[u.id]}.`, 'good');
      this.app.save();
    }
    this.sig.prestige = null;
    this.render(true);
  }

  // ---------- Statistik ----------
  renderStats() {
    const g = this.g;
    const now = performance.now();
    if (now - this.lastChart > 1000) {
      this.lastChart = now;
      this.drawChart();
    }
    const meta = g.s.meta;
    const rows = g.P.map((p) => `<tr><td>${p.emoji} ${esc(p.short)}</td><td>${short(p.stats.rentIn)}</td><td>${short(p.stats.rentOut)}</td><td>${short(p.stats.salary)}</td><td>${p.stats.bought}</td><td>${p.stats.built}</td><td>${p.stats.takeovers}</td></tr>`).join('');
    setHTML($('statsBody'), `
      <div class="legend">${g.P.map((p) => `<span><i style="background:${p.color}"></i>${esc(p.short)}</span>`).join('')}<span class="muted">(Vermögen je Runde)</span></div>
      <table class="st"><tr><th>Spieler</th><th>Miete +</th><th>Miete −</th><th>Gehalt</th><th>Käufe</th><th>Bauten</th><th>Übern.</th></tr>${rows}</table>
      <h3 style="margin-top:12px">Gesamt</h3>
      <div class="kv">
        <span>Siege / Niederlagen</span><span>${meta.wins} / ${meta.losses}</span>
        <span>Größte Stadt</span><span>${meta.bestLevel} (${citySize(meta.bestLevel)})</span>
        <span>Runden insgesamt</span><span>${fmt(meta.totalRounds)}</span>
        <span>RP insgesamt verdient</span><span>${fmt(meta.totalRP)}</span>
      </div>`);
  }

  drawChart() {
    const g = this.g;
    const cv = $('chart');
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 380;
    const h = Math.round(w * 0.45);
    if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const hist = g.s.history;
    const n = hist.r.length;
    if (n < 2) {
      ctx.fillStyle = '#94a3bd';
      ctx.font = '12px system-ui';
      ctx.fillText('Noch zu wenige Daten …', 10, 20);
      return;
    }
    let hi = 1;
    hist.nw.forEach((a) => a.forEach((v) => { hi = Math.max(hi, v); }));
    const padL = 46;
    const padB = 18;
    const X = (i) => padL + (i / (n - 1)) * (w - padL - 6);
    const Y = (v) => 6 + (1 - v / hi) * (h - padB - 6);
    ctx.strokeStyle = 'rgba(255,255,255,.08)';
    ctx.fillStyle = '#94a3bd';
    ctx.font = '10px system-ui';
    for (let k = 0; k <= 4; k++) {
      const v = (hi * k) / 4;
      const y = Y(v);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.fillText(short(v), 4, y + 3);
    }
    ctx.fillText(`Runde ${hist.r[0]}`, padL, h - 4);
    const lastLabel = `Runde ${hist.r[n - 1]}`;
    ctx.fillText(lastLabel, w - ctx.measureText(lastLabel).width - 4, h - 4);
    g.P.forEach((p, pi) => {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = pi === 0 ? 2.5 : 1.5;
      ctx.beginPath();
      hist.nw[pi].forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
      ctx.stroke();
    });
  }

  renderLog() {
    const g = this.g;
    const html = g.s.log.slice().reverse().map((l) => {
      const c = l.p >= 0 ? g.P[l.p].color : 'transparent';
      return `<div class="${l.c}" style="--c:${c}"><span class="r">R${l.r}</span>${esc(l.t)}</div>`;
    }).join('');
    setHTML($('logList'), html || '<p class="muted">Noch keine Ereignisse.</p>');
  }

  // ---------- Optionen ----------
  buildOptions() {
    const box = $('tab-options');
    if (box._built) return;
    box._built = true;
    const sw = (k, label, desc) => `<div class="opt"><div><div>${label}</div><div class="small muted">${desc}</div></div>
      <label class="switch"><input type="checkbox" data-set="${k}"><span></span></label></div>`;
    box.innerHTML = `
      <h3>Ansicht</h3>
      ${sw('view3d', '3D-Spielbrett', 'Dreidimensionales Brett mit Figuren, Häusern und Charakteren')}
      ${sw('cinematic', 'Kamerafahrten', 'Kamera folgt Würfen, Karten, Käufen und Bankrotten')}
      <h3 style="margin-top:14px">Spiel</h3>
      ${sw('autoEnd', 'Zug automatisch beenden', 'Beendet deinen Zug nach 3 Sekunden, wenn du nichts mehr tust')}
      <h3 style="margin-top:14px">Spielstand</h3>
      <p class="small muted">Wird automatisch im Browser gespeichert. Während du weg bist, kassierst du pro Stunde einmal die Miete jedes deiner Grundstücke – bis zu <b data-k="off"></b>.</p>
      <div class="toolbar">
        <button class="btn small" data-act="export">📤 Exportieren</button>
        <button class="btn small" data-act="import">📥 Importieren</button>
        <button class="btn small" data-act="help">❓ Spielregeln</button>
        <button class="btn small danger" data-act="reset">🗑️ Alles zurücksetzen</button>
      </div>`;
    box.addEventListener('change', (e) => {
      const k = e.target.dataset.set;
      if (!k) return;
      this.g.s.settings[k] = e.target.checked;
      if (k === 'view3d') this.applyView();
      this.app.save();
      this.render(true);
    });
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'export') {
        this.showModal('📤 Spielstand exportieren', `<p class="small">Kopiere diesen Text und bewahre ihn auf:</p><textarea readonly>${esc(this.app.exportSave())}</textarea>`, [{ label: 'Schließen' }]);
        const ta = document.querySelector('#modalBody textarea');
        ta.focus(); ta.select();
      } else if (act === 'import') {
        this.showModal('📥 Spielstand importieren', '<p class="small">Füge einen exportierten Spielstand ein. Der aktuelle Stand wird überschrieben.</p><textarea id="importText"></textarea>', [
          { label: 'Abbrechen' },
          { label: 'Importieren', cls: 'primary', onClick: () => this.app.importSave($('importText').value) },
        ]);
      } else if (act === 'help') this.showHelp();
      else if (act === 'reset') {
        this.showModal('🗑️ Alles zurücksetzen?', '<p>Dein gesamter Fortschritt inklusive Rebirth-Punkten und Vorteilen wird gelöscht.</p>', [
          { label: 'Abbrechen' },
          { label: 'Endgültig löschen', cls: 'danger', onClick: () => this.app.hardReset() },
        ]);
      }
    });
  }

  renderOptions() {
    const box = $('tab-options');
    const s = this.g.s.settings;
    box.querySelectorAll('input[data-set]').forEach((inp) => { inp.checked = !!s[inp.dataset.set]; });
    setText(box.querySelector('[data-k="off"]'), `${offlineHours(this.g.s.meta)} Stunden`);
  }

  // ---------- Dialoge ----------
  showModal(title, html, buttons = [{ label: 'OK' }], dismissable = true, cls = '') {
    this.modalDismissable = dismissable;
    this.debtOpen = false;
    this.fieldOpen = undefined;
    $('modal').className = `modal ${cls}`;
    $('modalTitle').innerHTML = title;
    $('modalBody').innerHTML = html;
    const bb = $('modalButtons');
    bb.innerHTML = '';
    buttons.forEach((b) => {
      const el = document.createElement('button');
      el.className = `btn ${b.cls || ''}`;
      el.innerHTML = b.label;
      el.disabled = !!b.disabled;
      if (b.id) el.id = b.id;
      el.addEventListener('click', () => {
        if (b.keepOpen) { if (b.onClick) b.onClick(); return; }
        this.closeModal();
        if (b.onClick) b.onClick();
      });
      bb.appendChild(el);
    });
    const primary = bb.querySelector('.primary:not(:disabled)') || bb.lastChild;
    if (primary) primary.focus();
  }

  closeModal() {
    $('modal').classList.add('hidden');
    this.debtOpen = false;
    this.fieldOpen = undefined;
  }

  isModalOpen() { return !$('modal').classList.contains('hidden'); }

  fieldCardHTML(fi, pi = 0) {
    const g = this.g;
    const f = FIELDS[fi];
    const color = GROUPS[f.group].color;
    const own = g.s.props[fi].owner;
    const o = own >= 0 ? own : pi;
    let table = '';
    if (f.type === 'street') {
      const plain = g.baseRent(fi) * g.mult * g.mods(o).rent * g.s.rentIndex;
      const rows = [
        ['Miete', plain], ['mit komplettem Viertel', plain * BAL.groupRentMult],
        ['mit 1 Haus', plain * BAL.levelMult[1]], ['mit 2 Häusern', plain * BAL.levelMult[2]],
        ['mit 3 Häusern', plain * BAL.levelMult[3]], ['mit 4 Häusern', plain * BAL.levelMult[4]],
        [`mit ${buildingName(5, g.s.level)}`, plain * BAL.levelMult[5]],
      ];
      const lv = g.s.props[fi].level;
      const cur = own < 0 ? -1 : lv > 0 ? lv + 1 : g.ownsGroup(own, f.group) ? 1 : 0;
      table = `<div class="kv deed">${rows.map(([k, v], i) => `<span class="${cur === i ? 'cur' : ''}">${k}</span><span class="${cur === i ? 'cur' : ''}">${money(Math.round(v))}</span>`).join('')}
        <span>Hauskosten</span><span>${money(g.houseCost(fi, o))}</span>
        <span>Hypothek</span><span>${money(g.mortgageValue(fi))}</span></div>`;
    } else if (f.type === 'hub') {
      table = `<div class="kv deed">${BAL.hubRent.map((r, i) => `<span>${i + 1} Logistik-Feld${i ? 'er' : ''}</span><span>${money(r * g.mult * g.s.rentIndex)}</span>`).join('')}
        <span>Hypothek</span><span>${money(g.mortgageValue(fi))}</span></div>`;
    } else {
      table = `<div class="kv deed"><span>1 Versorger</span><span>${BAL.utilMult[0]}× Augenzahl × ${fmt(g.mult)}</span>
        <span>beide Versorger</span><span>${BAL.utilMult[1]}× Augenzahl × ${fmt(g.mult)}</span>
        <span>Hypothek</span><span>${money(g.mortgageValue(fi))}</span></div>`;
    }
    return `<div class="deedcard"><div class="deedhead${isDark(color) ? ' dark' : ''}" style="background:${color}">
      <small>${esc(GROUPS[f.group].name)}</small><b>${esc(f.name)}</b></div>${table}</div>`;
  }

  showPending(pd) {
    const g = this.g;
    if (!g.s.pending || g.s.pending !== pd) return;
    const p = g.P[pd.pi];
    const R = (c) => () => this.app.resolve(c);
    if (pd.type === 'buy') {
      const f = FIELDS[pd.fi];
      const grp = f.group;
      const have = g.countOwned(0, grp);
      const total = GROUP_FIELDS[grp].length;
      const blocks = g.active().some((o) => o !== 0 && g.countOwned(o, grp) === total - 1);
      this.showModal(`🏠 ${esc(f.name)} kaufen?`, `
        ${this.fieldCardHTML(pd.fi)}
        <p>Preis <b>${money(pd.price)}</b> · Dein Bargeld ${money(p.cash)}</p>
        ${have ? `<p class="small good">Du besitzt schon ${have}/${total} Felder dieses Viertels${have === total - 1 ? ' – damit wäre es komplett!' : '.'}</p>` : ''}
        ${blocks ? '<p class="small bad">Ein Gegner braucht nur noch dieses Feld für sein Viertel!</p>' : ''}`,
      [
        { label: 'Nicht kaufen', onClick: R('skip') },
        { label: `Kaufen für ${money(pd.price)}`, cls: 'primary', onClick: R('buy'), disabled: p.cash < pd.price },
      ], false);
      if (p.cash < pd.price) $('modalBody').insertAdjacentHTML('beforeend', '<p class="small muted">Zu wenig Bargeld – beleihe oder verkaufe erst etwas unter 🏠 Besitz, oder verzichte.</p>');
    } else if (pd.type === 'takeover') {
      const f = FIELDS[pd.fi];
      this.showModal(`🤝 ${esc(f.name)} übernehmen?`, `
        ${this.fieldCardHTML(pd.fi)}
        <p>${esc(g.P[pd.owner].name)} besitzt das Viertel nicht komplett. Du kannst das Feld für <b>${money(pd.price)}</b> (160 % des Werts) übernehmen – das Geld geht an ${esc(g.P[pd.owner].short)}.</p>
        <p class="small muted">Dein Bargeld ${money(p.cash)}</p>`,
      [
        { label: 'Nein danke', onClick: R('skip') },
        { label: `Übernehmen für ${money(pd.price)}`, cls: 'primary', onClick: R('takeover') },
      ], false);
    } else if (pd.type === 'tax') {
      this.showModal('🧾 Einkommensteuer', `
        <p>Wähle, wie du zahlst:</p>
        <div class="kv"><span>Pauschale</span><span>${money(pd.fixed)}</span><span>10 % deines Vermögens</span><span>${money(pd.pct)}</span></div>
        <p class="small muted">Steuern landen im Stadtfest-Topf.</p>`,
      [
        { label: `Pauschale ${money(pd.fixed)}`, cls: pd.fixed <= pd.pct ? 'primary' : '', onClick: R('fixed') },
        { label: `10 %: ${money(pd.pct)}`, cls: pd.pct < pd.fixed ? 'primary' : '', onClick: R('pct') },
      ], false);
    } else if (pd.type === 'choice') {
      this.showModal(`${pd.deck === 'chance' ? '❓' : '📰'} ${esc(pd.title)}`, `<div class="cardbig deck-${pd.deck}"><p>${esc(pd.text)}</p></div>`,
        pd.options.map((o, i) => ({ label: esc(o.label), cls: i === 0 ? 'primary' : '', disabled: o.ok === false, onClick: R(o.id) })), false);
    } else if (pd.type === 'offer') {
      const f = FIELDS[pd.fi];
      const b = g.P[pd.buyer];
      const done = g.completesFor(pd.fi, pd.buyer);
      this.showModal(`🤝 Angebot von ${esc(b.short)}`, `
        ${this.fieldCardHTML(pd.fi)}
        <p><b>${b.emoji} ${esc(b.name)}</b> möchte <b>${esc(f.name)}</b> für <b class="good">${money(pd.price)}</b> kaufen
        (${Math.round((pd.price / g.propValue(pd.fi)) * 100)} % des Werts).</p>
        ${done ? `<p class="small bad">Damit hätte ${esc(b.short)} das Viertel ${esc(GROUPS[f.group].name)} komplett und könnte bauen.</p>` : ''}
        <p class="small muted">Dein Bargeld: ${money(p.cash)}</p>`,
      [
        { label: 'Ablehnen', onClick: R('decline') },
        { label: `Verkaufen für ${money(pd.price)}`, cls: 'primary', onClick: R('accept') },
      ], false);
    } else if (pd.type === 'debt') {
      this.showDebt();
    }
  }

  showDebt() {
    const pd = this.g.s.pending;
    this.showModal('💸 Zahlung fällig', '<div id="debtBody"></div>', [
      { label: '💥 Bankrott erklären', cls: 'danger', onClick: () => this.confirmBankrupt() },
      { label: 'Bezahlen', cls: 'primary', id: 'btnPayDebt', keepOpen: true, onClick: () => { this.app.resolve('pay'); if (!this.g.s.pending) this.closeModal(); } },
    ], false);
    this.debtOpen = true;
    this.renderDebt(pd);
  }

  renderDebt() {
    const g = this.g;
    const pd = g.s.pending;
    if (!pd || pd.type !== 'debt') { this.closeModal(); return; }
    const p = g.P[pd.pi];
    const to = pd.list.map((x) => (typeof x.to === 'number' ? g.P[x.to].short : x.to === 'pot' ? 'Topf' : 'Bank')).join(', ');
    setHTML($('debtBody'), `
      <p>Du musst <b>${money(pd.total)}</b> zahlen (${esc(pd.reason)} an ${esc(to)}), hast aber nur <b class="${p.cash < pd.total ? 'bad' : 'good'}">${money(p.cash)}</b>.</p>
      <p class="small muted">Verkaufe Häuser oder beleihe Grundstücke, bis das Geld reicht. Maximal möglich: ${money(g.liquidValue(pd.pi))}.</p>
      ${this.manageHTML()}`);
    const btn = $('btnPayDebt');
    if (btn) btn.disabled = p.cash < pd.total;
  }

  confirmBankrupt() {
    this.showModal('💥 Wirklich Bankrott erklären?', '<p>Du verlierst diese Stadt und alle Grundstücke. Du kannst sie danach neu versuchen.</p>', [
      { label: 'Zurück', onClick: () => this.showDebt() },
      { label: 'Bankrott', cls: 'danger', onClick: () => this.app.resolve('bankrupt') },
    ], false);
  }

  showOver() {
    const g = this.g;
    const s = g.s;
    if (s.phase !== 'over') return;
    if (s.result === 'win') {
      const gain = g.rebirthGain();
      const next = s.level + 1;
      this.showModal('🏆 Die Stadt gehört dir!', `
        <p>Alle Gegner sind bankrott. Du hast <b>${esc(s.cityName)}</b> in <b>${s.round} Runden</b> erobert.</p>
        <div class="kv">
          <span>Grundwert</span><span>+${gain.base} RP</span>
          <span>Tempo-Bonus</span><span>+${gain.speed} RP</span>
          <span>Besitz-Bonus</span><span>+${gain.props} RP</span>
          <span><b>Rebirth-Punkte</b></span><span class="big good">+${gain.total} RP</span>
        </div>
        <p>Nächste Stadt: <b>${esc(cityName(next))}</b> – eine ${citySize(next)}. Alle Preise <b>×${fmt(cityMult(next))}</b>, die Gegner sind stärker.</p>`,
      [{ label: `🚀 Rebirth (+${gain.total} RP)`, cls: 'primary', onClick: () => this.app.rebirth() }], false, 'win');
    } else {
      const c = g.consolationGain();
      this.showModal('💥 Bankrott', `
        <p>Du bist in <b>${esc(s.cityName)}</b> pleitegegangen (Runde ${s.round}).</p>
        <p>${c ? `Trostpreis: <b>+${c} RP</b> für ${c} besiegte Gegner.` : 'Kein Gegner wurde besiegt – diesmal keine RP.'}</p>
        <p class="small muted">Tipp: Kauf früh, baue auf kompletten Vierteln Häuser (die 3. Stufe lohnt sich am meisten) und halte Bargeld als Reserve.</p>`,
      [{ label: `🔁 Stadt neu versuchen${c ? ` (+${c} RP)` : ''}`, cls: 'primary', onClick: () => this.app.retry() }], false, 'lose');
    }
  }

  showCharacterPicker(title, onPick, subtitle = '') {
    const cur = this.g ? this.g.s.meta.character : 'max';
    const html = `${subtitle}<div class="charpick">${CHARACTERS.map((c) => `
      <button class="char ${c.id === cur ? 'sel' : ''}" data-id="${c.id}" style="--c:${c.color}">
        <span class="ce">${c.emoji}</span><b>${esc(c.name)}</b><small>${esc(c.desc)}</small>
      </button>`).join('')}</div>`;
    this.showModal(title, html, [], false, 'wide');
    $('modalBody').querySelectorAll('.char').forEach((b) => b.addEventListener('click', () => {
      this.closeModal();
      onPick(b.dataset.id);
    }));
  }

  showPlayer(pi) {
    const g = this.g;
    const p = g.P[pi];
    const owned = g.ownedBy(pi);
    this.showModal(`${p.emoji} ${esc(p.name)}`, `
      <div class="kv">
        <span>Vermögen</span><span>${money(g.netWorth(pi))}</span>
        <span>Bargeld</span><span>${money(p.cash)}</span>
        <span>Grundstücke</span><span>${owned.length}</span>
        ${p.human ? '' : `<span>Spielweise</span><span>${g.style(pi).label}</span>`}
        <span>Mieten kassiert / gezahlt</span><span>${short(p.stats.rentIn)} / ${short(p.stats.rentOut)}</span>
      </div>
      <div class="pdeeds"><div class="deeds">${this.deedsHTML(pi)}</div></div>
      <div class="chips">${owned.map((fi) => `<span class="chip" style="border-left-color:${GROUPS[FIELDS[fi].group].color}">${esc(FIELDS[fi].name)}${g.s.props[fi].mortgaged ? ' (beliehen)' : ''}</span>`).join('') || '<span class="muted">keine</span>'}</div>
      <p class="small muted">Karte anklicken für Details${pi ? ' und zum Abkaufen' : ''}.</p>`);
    $('modalBody').querySelectorAll('.pdeeds .dc').forEach((el) => el.addEventListener('click', () => this.showFieldInfo(Number(el.dataset.fi))));
  }

  showFieldInfo(fi) {
    const g = this.g;
    if (g.s.pending && g.s.pending.pi === 0) { this.showPending(g.s.pending); return; }
    const f = FIELDS[fi];
    const pr = g.s.props[fi];
    if (!pr) {
      let d = FIELD_DESC[f.type] || '';
      if (f.type === 'festival') d = `Steuern und Strafen landen im Topf. Wer hier landet, gewinnt ihn: aktuell <b>${money(g.s.pot)}</b>.`;
      if (f.type === 'tax') d = f.taxKind === 'income' ? `Zahle ${money(BAL.incomeTaxFixed * g.mult)} oder 10 % deines Vermögens – du entscheidest.` : `Zahle ${money(BAL.wealthTax * g.mult)} in den Stadtfest-Topf.`;
      if (f.type === 'start') d = `Wer über Start zieht, kassiert ${money(g.salary(0))} Gehalt.`;
      if (f.type === 'jail') d += ` Kaution: ${money(g.jailFee())}.`;
      this.showModal(`${f.icon || ''} ${esc(f.name)}`, `<p>${d}</p>`);
      return;
    }
    const owner = pr.owner;
    let head = owner < 0 ? `<p>Frei · Kaufpreis <b>${money(g.buyPrice(fi, 0))}</b></p>`
      : `<p>Besitzer: <b>${g.P[owner].emoji} ${esc(g.P[owner].name)}</b>${pr.mortgaged ? ' · <span class="bad">beliehen</span>' : ''}${g.isProtected(fi) ? ' · 🛡️ geschützt' : ` · Übernahme möglich für ${money(g.takeoverPrice(fi))}`}</p>`;
    if (owner >= 0) head += `<p>Aktuelle Miete: <b>${money(g.rentOf(fi))}</b> ${pr.level ? `<span class="hsw">${houseHTML(pr.level)}</span>` : ''}</p>`;
    let trade = '';
    if (owner > 0 && g.canTrade(fi, 0)) {
      const price = g.askPrice(fi, 0);
      const ok = g.canHumanTrade() && g.P[0].cash >= price;
      trade = `<div class="proprow"><div class="pinfo"><div class="pn">🤝 Abkaufen</div><div class="pd">${g.canHumanTrade() ? `${esc(g.P[owner].short)} verkauft für ${money(price)}` : 'nur in deinem Zug'}</div></div>
        <div class="pbtn"><button class="btn small primary" data-act="trade" data-fi="${fi}" ${ok ? '' : 'disabled'}>Kaufen ${short(price)} €</button></div></div>`;
    } else if (owner > 0) trade = '<p class="small muted">Komplettes Viertel – nicht verkäuflich.</p>';
    this.showModal(`${esc(f.name)}`, `${this.fieldCardHTML(fi)}${head}${owner === 0 ? this.propRowHTML(fi) : trade}`);
    this.fieldOpen = fi;
  }

  showHelp() {
    this.showModal('🏙️ So spielst du BusinessCity', `
      <p><b>Würfeln, kaufen, bauen, kassieren</b> – nach klassischen Brettspielregeln gegen 3 Computergegner.</p>
      <p>🎲 <b>Dein Zug:</b> Würfeln, auf freien Feldern entscheiden, ob du kaufst. Bei einem Pasch würfelst du nochmal (dreimal Pasch = Finanzamt). Danach bauen/beleihen und „Zug beenden“.</p>
      <p>🏠 <b>Bauen:</b> Wer ein komplettes Viertel besitzt, kassiert doppelte Miete und darf gleichmäßig Häuser bauen – bis zu 4 Häuser, dann ein Hotel.</p>
      <p>💸 <b>Bankrott:</b> Wer eine Zahlung nicht leisten kann, muss Häuser verkaufen oder Grundstücke beleihen – reicht das nicht, ist er raus. Seine Grundstücke werden wieder frei.</p>
      <p>🤝 <b>Handel:</b> Fehlt dir eine Straße, kauf sie im eigenen Zug ab (🏠 Besitz, Besitzkarte oder Feld anklicken). Gegner machen dir auch Angebote. Landest du auf einem fremden Feld, gibt es ein günstigeres Übernahmeangebot (160 %).</p>
      <p>🃏 <b>Karten:</b> Wer hinten liegt, zieht öfter gute Karten. Manche Karten lassen dich entscheiden.</p>
      <p>📈 <b>Mietspiegel:</b> Ab Runde 25 steigen alle Mieten jede Runde um 4 % – jede Partie findet ein Ende.</p>
      <p>🚀 <b>Rebirth:</b> Bist du als Letzte*r übrig, ziehst du in eine größere Stadt (Preise ×2,5) und bekommst Rebirth-Punkte für dauerhafte Vorteile.</p>
      <p>🌙 <b>Idle:</b> Während du weg bist, kassierst du einen Teil deiner Mieten.</p>
      <p>🪑 <b>Spieltisch:</b> Vor jedem Spieler liegen sein Bargeld und seine Besitzkarten. Goldener Rahmen = komplettes Viertel. Menüs findest du oben rechts.</p>
      <p class="small muted">Tipp: Felder und Karten anklicken zeigt die Besitzurkunde. Leertaste = Würfeln / Zug beenden.</p>`,
    [{ label: 'Los geht\'s!', cls: 'primary' }]);
  }

  showOffline(sum) {
    this.showModal('🌙 Willkommen zurück!', `
      <p>Du warst <b>${duration(sum.elapsed)}</b> weg${sum.capped ? ` (angerechnet: ${duration(sum.used)})` : ''}.</p>
      <p>Deine Hausverwaltung hat in der Zeit <b class="good">${money(sum.amount)}</b> Mieten eingesammelt (${money(sum.perHour)} pro Stunde).</p>
      ${sum.capped ? '<p class="small muted">Mit dem Vorteil „Hausverwaltung“ wird mehr Offline-Zeit angerechnet.</p>' : ''}`,
    [{ label: 'Weiterspielen', cls: 'primary' }]);
  }

  toast(html, kind = '', ms = 3800) {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = html;
    box.appendChild(el);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 450); }, ms);
  }
}
