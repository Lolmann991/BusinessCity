// BusinessCity – Darstellung
import { FIELDS, GROUPS, BAL, UPGRADES, eraName, buildingName } from './config.js';
import { fmt, money, short, pct, duration } from './format.js';
import { upgradeLevel, upgradeCost, offlineHours } from './game.js';
import * as AI from './ai.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const BUILD_ICONS = ['🌱', '🏪', '🏬', '🏠', '🏢', '🏨', '🛍️', '🏙️', '🌆', '🏛️', '🌐'];
export const buildIcon = (l) => BUILD_ICONS[l] || '🛸';

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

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
      const color = f.group ? GROUPS[f.group].color : null;
      const isStreet = f.type === 'street';
      el.innerHTML = `
        ${isStreet ? `<div class="band" style="background:${color}"></div>` : ''}
        <div class="body">
          ${f.icon ? `<div class="ficon">${f.icon}</div>` : ''}
          <div class="fname">${esc(f.name)}</div>
          <div class="fsub"></div>
        </div>
        <div class="owner"></div>
        <div class="lvl"></div>`;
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
    $('btnRoll').addEventListener('click', () => this.app.manualRoll());
    $('btnAuto').addEventListener('click', () => {
      const s = this.g.s.settings;
      s.autoRoll = !s.autoRoll;
      this.toast(s.autoRoll ? 'Auto-Würfeln an – das Spiel läuft von selbst.' : 'Manueller Modus – du würfelst selbst (Leertaste).');
      this.render(true);
    });
    $('btnPause').addEventListener('click', () => { this.app.togglePause(); this.render(true); });
    $('speedBtns').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.g.s.settings.speed = Number(b.dataset.speed);
      this.render(true);
    });
    $('tabs').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.activeTab = b.dataset.tab;
      document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
      document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.id === `tab-${this.activeTab}`));
      this.sig = { ...this.sig, tab: null };
      this.render(true);
    });
    $('tab-props').addEventListener('click', (e) => this.onPropsClick(e));
    $('tab-prestige').addEventListener('click', (e) => this.onPrestigeClick(e));
    document.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !e.target.closest('input, textarea, button')) {
        e.preventDefault();
        this.app.manualRoll();
      }
      if (e.code === 'Escape' && this.modalDismissable) this.closeModal();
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
        this.toast(s.cinematic ? '🎥 Kamerafahrten an: Die Kamera folgt Würfen, Karten und Käufen.' : '🎥 Kamerafahrten aus: freie Kamera.');
        if (s.cinematic) this.b3d.view('overview');
        this.app.save();
      } else this.b3d.view(b.dataset.cam);
      this.render(true);
    });
    $('modal').addEventListener('click', (e) => {
      if (e.target.id === 'modal' && this.modalDismissable) this.closeModal();
    });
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
    $('btnView').textContent = on ? '🗺️ 2D-Ansicht' : '🧊 3D-Ansicht';
    $('btnView').disabled = !!this.no3d;
    if (!on) requestAnimationFrame(() => this.placeAllTokens());
    this.render(true);
  }

  // ---------- Events aus der Engine ----------
  onEvent(type, d) {
    this.dirty = true;
    const fast = this.app.turnMs() < 250;
    switch (type) {
      case 'dice':
        this.renderDice(d.d1, d.d2, !fast);
        break;
      case 'move':
        this.animateMove(d);
        break;
      case 'card':
        this.showCard(this.g.s.lastCard, true);
        if (this.g.P[d.pi].human) this.toast(`<b>${esc(d.card.title)}</b><br>${esc(d.text)}`, d.card.kind);
        break;
      case 'pending':
        this.showPending(d);
        break;
      case 'era':
        this.toast(`🏙️ Die Stadt ist jetzt eine <b>${eraName(d.era)}</b>! Neue Ausbaustufe freigeschaltet.`, 'good', 6000);
        break;
      case 'festival':
        if (this.g.P[d.pi].human) this.toast(`🎉 Du gewinnst den Stadtfest-Topf: <b>${money(d.amt)}</b>`, 'good');
        break;
      case 'takeover':
        if (this.g.P[d.old].human) this.toast(`${esc(this.g.P[d.pi].name)} hat dir <b>${esc(FIELDS[d.fi].name)}</b> abgekauft.`, 'bad');
        else if (this.g.P[d.pi].human) this.toast(`Du hast <b>${esc(FIELDS[d.fi].name)}</b> übernommen.`, 'good');
        if (!fast) this.flash(d.fi);
        break;
      case 'buy':
      case 'build':
        if (!fast) this.flash(d.fi);
        break;
      default:
        break;
    }
  }

  flash(fi) {
    const el = this.fieldEls[fi];
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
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
      el.className = 'cardview';
      el.innerHTML = '<div class="cw">Chance- und Stadtereignis-Karten erscheinen hier. Wer hinten liegt, zieht öfter gute Karten.</div>';
      return;
    }
    const p = this.g.P[c.pi];
    el.className = `cardview ${c.kind}`;
    el.innerHTML = `<div class="cw">${c.deck === 'chance' ? '❓ Chance' : '📰 Stadtereignis'} · ${p.emoji} ${esc(p.name)}</div>
      <div class="ct">${esc(c.title)}</div><div>${esc(c.text)}</div>`;
    if (animate && this.app.turnMs() >= 250) {
      el.classList.remove('show');
      void el.offsetWidth;
      el.classList.add('show');
    }
  }

  // ---------- Figuren ----------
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
    const tm = this.app.turnMs();
    const n = d.n === undefined ? (to - from + 40) % 40 : d.n;
    if (d.jump || tm < 220 || n === 0 || document.hidden) {
      this.placeToken(pi, to, Math.min(200, tm * 0.5));
      return;
    }
    const steps = Math.abs(n);
    const dir = n > 0 ? 1 : -1;
    const per = Math.max(25, Math.min(110, (tm * 0.6) / steps));
    let k = 0;
    let pos = from;
    const a = { timer: null };
    this.anim[pi] = a;
    const tick = () => {
      pos = (pos + dir + 40) % 40;
      k++;
      this.placeToken(pi, pos, per);
      if (k < steps) a.timer = setTimeout(tick, per);
      else { this.anim[pi] = null; }
    };
    tick();
  }

  // ---------- Rendering ----------
  render(force = false) {
    if (!this.g) return;
    const now = performance.now();
    this.dirty = false;
    this.renderBoard();
    this.renderCenter();
    this.renderPlayers();
    const slow = force || now - this.lastSlow > 400;
    if (slow) {
      this.lastSlow = now;
      this.renderTab();
      this.renderTop();
    }
  }

  renderTop() {
    const s = this.g.s;
    setText($('topCity'), `Stadt ${s.cityNo}: ${s.cityName}`);
    setText($('topStars'), `⭐ ${fmt(s.meta.stars)}`);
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
        el.classList.toggle('built', owned && pr.level > 0);
        setText(sub, owned ? short(g.rentOf(fi)) + ' €' : short(g.buyPrice(fi, 0)) + ' €');
        if (owned) {
          const o = g.P[pr.owner];
          const ow = el.querySelector('.owner');
          if (ow._o !== pr.owner) { ow.style.background = o.color; ow.textContent = o.emoji; ow._o = pr.owner; }
          setText(el.querySelector('.lvl'), `${buildIcon(pr.level)}${pr.level}`);
        }
        const band = el.querySelector('.band');
        if (band) {
          const m = g.boomMult(f.group);
          band.classList.toggle('boom', m > 1);
          band.classList.toggle('crisis', m < 1);
        }
      } else if (f.type === 'festival') {
        setText(sub, short(s.pot) + ' €');
      } else if (f.type === 'tax') {
        setText(sub, f.taxKind === 'income' ? '10 % Bargeld' : '3 % Vermögen');
      } else if (f.type === 'start') {
        setText(sub, '+' + short(g.salary(0)) + ' €');
      } else if (f.type === 'jail') {
        setText(sub, 'nur zu Besuch');
      }
    });
    this.tokens.forEach((t, i) => t.classList.toggle('active', i === s.turn));
    // Positionen nachziehen, falls keine Animation läuft
    g.P.forEach((p, i) => {
      if (!this.anim[i] && this.tokens[i] && this.tokens[i]._pos !== p.pos) {
        this.placeToken(i, p.pos, 120);
        this.tokens[i]._pos = p.pos;
      } else if (this.anim[i] && this.tokens[i]) this.tokens[i]._pos = -1;
    });
  }

  renderCenter() {
    const g = this.g;
    const s = g.s;
    setText($('cityName'), `Stadt ${s.cityNo}: ${s.cityName}`);
    setText($('eraName'), eraName(s.era));
    setText($('roundNo'), fmt(s.round));
    setText($('econIdx'), '×' + fmt(g.E));
    setText($('potVal'), money(s.pot));
    const p = g.P[s.turn];
    const paused = this.app.paused;
    let info;
    if (this.app.offlineRunning) info = 'Offline-Fortschritt wird berechnet …';
    else if (s.pending) info = 'Warte auf deine Entscheidung …';
    else if (paused) info = '⏸ Pausiert';
    else if (p.human && !s.settings.autoRoll) info = `<b>Du bist dran!</b> Klick auf Würfeln oder drück die Leertaste.`;
    else info = `Am Zug: <b>${p.emoji} ${esc(p.name)}</b>${p.jail > 0 ? ' (im Finanzamt)' : ''}`;
    setHTML($('turnInfo'), info);
    const canRoll = p.human && !s.pending && !this.app.offlineRunning && !paused;
    $('btnRoll').disabled = !canRoll;
    const auto = $('btnAuto');
    auto.classList.toggle('on', s.settings.autoRoll);
    setText(auto, s.settings.autoRoll ? '🔁 Auto: an' : '🔁 Auto: aus');
    setText($('btnPause'), paused ? '▶️' : '⏸️');
    $('btnPause').classList.toggle('on', paused);
    const cine = document.querySelector('.hud3d-cam [data-cam="cine"]');
    if (cine) cine.classList.toggle('on', !!s.settings.cinematic);
    document.querySelectorAll('#speedBtns button').forEach((b) => b.classList.toggle('active', Number(b.dataset.speed) === s.settings.speed));

    const booms = s.booms.map((b) => `<span class="chip ${b.mult > 1 ? 'good' : 'bad'}">${b.mult > 1 ? '📈' : '📉'} ${GROUPS[b.group].name} ×${String(b.mult).replace('.', ',')} · ${b.rounds} R</span>`).join('');
    setHTML($('booms'), booms);
    const tick = s.log.slice(-3).reverse().map((l) => `<div>${esc(l.t)}</div>`).join('');
    setHTML($('ticker'), tick);
  }

  buildPlayers() {
    const box = $('players');
    box.innerHTML = this.g.P.map((p, i) => `
      <div class="pcard" data-pi="${i}" style="--c:${p.color}">
        <div class="ph"><span>${p.emoji}</span><span>${esc(p.name)}</span><span class="rank"></span></div>
        <div class="nw"></div>
        <div class="row"><span>Bargeld</span><b class="cash"></b></div>
        <div class="row prow"><span class="dl">Grundstücke</span><b class="props"></b></div>
        <div class="badges"></div>
      </div>`).join('');
    this.pcards = [...box.querySelectorAll('.pcard')];
  }

  renderPlayers() {
    const g = this.g;
    const rank = g.ranking();
    g.P.forEach((p, i) => {
      const el = this.pcards[i];
      const r = rank.indexOf(i);
      el.classList.toggle('active', g.s.turn === i);
      const rk = el.querySelector('.rank');
      setText(rk, `Platz ${r + 1}`);
      rk.className = `rank r${r}`;
      setText(el.querySelector('.nw'), money(g.netWorth(i)));
      setText(el.querySelector('.cash'), money(p.cash));
      const owned = g.ownedBy(i);
      el.querySelector('.prow').classList.toggle('debt', p.debt > 0);
      if (p.debt > 0) {
        setText(el.querySelector('.dl'), 'Schulden');
        setText(el.querySelector('.props'), money(p.debt));
      } else {
        setText(el.querySelector('.dl'), 'Grundstücke');
        const lv = owned.reduce((a, fi) => a + g.s.props[fi].level, 0);
        setText(el.querySelector('.props'), `${owned.length} · ${lv} Stufen`);
      }
      const b = [];
      const u = g.underdog(i);
      if (u > 0.05) b.push(`<span class="badge good" title="Aufholbonus auf Gehalt und passive Erträge">⬆ +${pct(u * BAL.underdogStrength)}</span>`);
      if (p.effects.streak > 0) b.push(`<span class="badge good" title="Glückssträhne: doppelte Mieten">🔥 ${p.effects.streak} R</span>`);
      if (p.effects.strike > 0) b.push(`<span class="badge bad" title="Mieterstreik: halbe Mieten">✊ ${p.effects.strike} R</span>`);
      if (p.jail > 0) b.push('<span class="badge bad">🏛️ Finanzamt</span>');
      if (!p.human) b.push(`<span class="badge" title="NPC-Persönlichkeit">${p.ai.reserve <= 0.2 ? 'risikofreudig' : p.ai.reserve >= 0.4 ? 'vorsichtig' : 'ausgewogen'}</span>`);
      setHTML(el.querySelector('.badges'), b.join(''));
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

  // ---------- Tab: Besitz ----------
  renderProps() {
    const g = this.g;
    const me = 0;
    const owned = g.ownedBy(me).sort((a, b) => a - b);
    const box = $('tab-props');
    const sig = owned.join(',') + '|' + g.s.cityNo;
    if (this.sig.props !== sig || !box.querySelector('.kv')) {
      this.sig.props = sig;
      box.innerHTML = `
        <div class="kv">
          <span>Gehalt beim Überqueren von Start</span><span data-k="salary"></span>
          <span>Passive Erträge je Runde</span><span data-k="passive"></span>
          <span>Maximale Ausbaustufe</span><span data-k="cap"></span>
          <span>Immobilienwert</span><span data-k="pval"></span>
        </div>
        <div class="toolbar">
          <button class="btn small" data-act="best">⚡ Bestes Upgrade</button>
          <button class="btn small" data-act="all">🏗️ Alles ausbauen</button>
          <span class="muted small" data-k="hint"></span>
        </div>
        <div>${owned.length ? owned.map((fi) => this.propRowHTML(fi)).join('') : '<p class="muted">Du besitzt noch keine Grundstücke. Lande auf einem freien Feld, um es zu kaufen, oder übernimm fremde Grundstücke.</p>'}</div>`;
    }
    const q = (k) => box.querySelector(`[data-k="${k}"]`);
    setText(q('salary'), money(g.salary(me)));
    setText(q('passive'), money(g.passiveIncome(me)));
    const cap = g.levelCap(me);
    setText(q('cap'), `${cap} (${buildingName(cap)})`);
    setText(q('pval'), money(g.propertyValue(me)));
    setText(q('hint'), g.P[me].debt > 0 ? 'Mit Schulden kein Ausbau möglich.' : '');
    for (const fi of owned) {
      const row = box.querySelector(`.proprow[data-fi="${fi}"]`);
      if (!row) continue;
      const pr = g.s.props[fi];
      setText(row.querySelector('.pd'), `${buildIcon(pr.level)} ${buildingName(pr.level)} · Stufe ${pr.level}/${cap}${g.isProtected(fi) ? ' · 🛡️ Viertel komplett' : ''}`);
      setHTML(row.querySelector('.pr'), `Miete <b>${money(g.rentOf(fi))}</b><br><span class="muted">Wert ${money(g.propValue(fi))}</span>`);
      const btn = row.querySelector('button');
      if (pr.level >= cap) {
        setText(btn, 'max');
        btn.disabled = true;
      } else {
        setText(btn, `▲ ${short(g.buildCost(fi, me))} €`);
        btn.disabled = !g.canBuild(fi, me);
      }
    }
  }

  propRowHTML(fi) {
    const f = FIELDS[fi];
    return `<div class="proprow" data-fi="${fi}">
      <div class="sw" style="background:${GROUPS[f.group].color}"></div>
      <div><div class="pn">${esc(f.name)}</div><div class="pd"></div></div>
      <div class="pr"></div>
      <button class="btn small" data-act="build" data-fi="${fi}"></button>
    </div>`;
  }

  onPropsClick(e) {
    const b = e.target.closest('button[data-act]');
    if (!b) {
      const row = e.target.closest('.proprow');
      if (row) this.showFieldInfo(Number(row.dataset.fi));
      return;
    }
    const g = this.g;
    const act = b.dataset.act;
    if (act === 'build') g.build(Number(b.dataset.fi), 0);
    else if (act === 'best') {
      if (!AI.autoBuild(g, 0, 0, 1)) this.toast('Kein Ausbau bezahlbar.');
    } else if (act === 'all') {
      const n = AI.autoBuild(g, 0, 0, 500);
      this.toast(n ? `${n} Ausbaustufen gebaut.` : 'Kein Ausbau bezahlbar.');
    }
    this.render(true);
  }

  // ---------- Tab: Aufstieg ----------
  renderPrestige() {
    const g = this.g;
    const meta = g.s.meta;
    const box = $('tab-prestige');
    const sig = JSON.stringify(meta.upgrades) + meta.stars + '|' + g.canPrestige() + '|' + g.s.cityNo;
    if (this.sig.prestige !== sig) {
      this.sig.prestige = sig;
      box.innerHTML = `
        <div class="prestige-box">
          <h3>🌆 Neue Stadt gründen</h3>
          <p class="small muted">Ab der <b>Großstadt</b> kannst du weiterziehen: Das Brett wird zurückgesetzt, du erhältst Sterne
          für dein Vermögen (Platz 1: ×1,5 · Platz 2: ×1,2 · Platz 3: ×1 · Platz 4: ×0,8).
          Jeder jemals verdiente Stern gibt dauerhaft <b>+2 %</b> auf Miete und Gehalt.</p>
          <div class="kv">
            <span>Sterne bei Neugründung</span><span class="big" data-k="gain"></span>
            <span>Nächster Stern bei Vermögen</span><span data-k="next"></span>
            <span>Ruhm (Sterne gesamt)</span><span data-k="fame"></span>
          </div>
          <button class="btn primary" data-act="prestige" ${g.canPrestige() ? '' : 'disabled'}>${g.canPrestige() ? 'Neue Stadt gründen' : `Verfügbar ab Großstadt (jetzt: ${eraName(g.s.era)})`}</button>
        </div>
        <h3>⭐ Upgrades <span class="muted small">(verfügbar: ${fmt(meta.stars)} Sterne)</span></h3>
        ${UPGRADES.map((u) => {
          const l = upgradeLevel(meta, u.id);
          const maxed = l >= u.max;
          const cost = upgradeCost(meta, u);
          return `<div class="upg">
            <div class="ui">${u.icon}</div>
            <div><div class="un">${esc(u.name)} <span class="muted small">Stufe ${l}/${u.max}</span></div><div class="ud">${esc(u.desc)}${u.id === 'capital' || u.id === 'estate' ? ' · wirkt ab der nächsten Stadt' : ''}</div></div>
            <button class="btn small ${maxed ? '' : 'primary'}" data-act="upg" data-id="${u.id}" ${maxed || meta.stars < cost ? 'disabled' : ''}>${maxed ? 'max' : `⭐ ${fmt(cost)}`}</button>
          </div>`;
        }).join('')}
        <p class="small muted">Die NPCs wachsen mit (70 % deiner Upgrades und deines Ruhms), damit es spannend bleibt.</p>`;
    }
    const q = (k) => box.querySelector(`[data-k="${k}"]`);
    setText(q('gain'), `+${fmt(g.prestigeGain())} ⭐`);
    setText(q('next'), money(g.nextStarAt()));
    setText(q('fame'), `${fmt(meta.lifetimeStars)} ⭐ → +${pct(meta.lifetimeStars * BAL.fameBonus)}`);
  }

  onPrestigeClick(e) {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const g = this.g;
    if (b.dataset.act === 'upg') {
      const u = UPGRADES.find((x) => x.id === b.dataset.id);
      const meta = g.s.meta;
      const cost = upgradeCost(meta, u);
      if (meta.stars >= cost && upgradeLevel(meta, u.id) < u.max) {
        meta.stars -= cost;
        meta.upgrades[u.id] = upgradeLevel(meta, u.id) + 1;
        this.toast(`${u.icon} ${u.name} auf Stufe ${meta.upgrades[u.id]} verbessert.`, 'good');
        this.app.save();
      }
    } else if (b.dataset.act === 'prestige') {
      const gain = g.prestigeGain();
      this.showModal('🌆 Neue Stadt gründen?', `
        <p>Du verlässt <b>${esc(g.s.cityName)}</b> auf <b>Platz ${g.rankOf(0) + 1}</b> mit einem Vermögen von <b>${money(g.netWorth(0))}</b>.</p>
        <p>Du erhältst <b class="good">+${fmt(gain)} ⭐</b>. Brett, Geld und Grundstücke werden zurückgesetzt, Sterne und Upgrades bleiben.</p>`,
      [
        { label: 'Abbrechen' },
        { label: `Gründen (+${fmt(gain)} ⭐)`, cls: 'primary', onClick: () => this.app.prestige() },
      ]);
    }
    this.render(true);
  }

  // ---------- Tab: Statistik ----------
  renderStats() {
    const g = this.g;
    const now = performance.now();
    if (now - this.lastChart > 1000) {
      this.lastChart = now;
      this.drawChart();
    }
    const meta = g.s.meta;
    const rows = g.P.map((p, i) => `<tr><td>${p.emoji} ${esc(p.name)}</td><td>${short(p.stats.rentIn)}</td><td>${short(p.stats.rentOut)}</td><td>${short(p.stats.salary)}</td><td>${short(p.stats.passive)}</td><td>${p.stats.takeovers}</td><td>${p.stats.cards}</td></tr>`).join('');
    setHTML($('statsBody'), `
      <div class="legend">${g.P.map((p) => `<span><i style="background:${p.color}"></i>${esc(p.name)}</span>`).join('')}<span class="muted">(Vermögen, logarithmisch)</span></div>
      <table class="st"><tr><th>Spieler</th><th>Miete +</th><th>Miete −</th><th>Gehalt</th><th>Passiv</th><th>Übern.</th><th>Karten</th></tr>${rows}</table>
      <h3 style="margin-top:12px">Gesamt</h3>
      <div class="kv">
        <span>Gegründete Städte</span><span>${meta.cities + 1}</span>
        <span>Runden insgesamt</span><span>${fmt(meta.totalRounds)}</span>
        <span>Bestes Vermögen</span><span>${money(meta.bestNW)}</span>
        <span>Gezogene Karten</span><span>${fmt(meta.stats.cards)}</span>
        <span>Deine Übernahmen</span><span>${fmt(meta.stats.takeovers)}</span>
        <span>Sterne gesamt</span><span>${fmt(meta.lifetimeStars)}</span>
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
    let lo = Infinity;
    let hi = -Infinity;
    hist.nw.forEach((a) => a.forEach((v) => { const l = Math.log10(Math.max(1, v)); lo = Math.min(lo, l); hi = Math.max(hi, l); }));
    if (hi - lo < 1) hi = lo + 1;
    const padL = 46;
    const padB = 18;
    const X = (i) => padL + (i / (n - 1)) * (w - padL - 6);
    const Y = (v) => 6 + (1 - (Math.log10(Math.max(1, v)) - lo) / (hi - lo)) * (h - padB - 6);
    ctx.strokeStyle = 'rgba(255,255,255,.08)';
    ctx.fillStyle = '#94a3bd';
    ctx.font = '10px system-ui';
    const stepL = Math.max(1, Math.ceil((hi - lo) / 5));
    for (let l = Math.ceil(lo); l <= hi; l += stepL) {
      const y = 6 + (1 - (l - lo) / (hi - lo)) * (h - padB - 6);
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.fillText(short(Math.pow(10, l)), 4, y + 3);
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

  // ---------- Tab: Protokoll ----------
  renderLog() {
    const g = this.g;
    const html = g.s.log.slice().reverse().map((l) => {
      const c = l.p >= 0 ? g.P[l.p].color : 'transparent';
      return `<div class="${l.c}" style="--c:${c}"><span class="r">R${l.r}</span>${esc(l.t)}</div>`;
    }).join('');
    setHTML($('logList'), html || '<p class="muted">Noch keine Ereignisse.</p>');
  }

  // ---------- Tab: Optionen ----------
  buildOptions() {
    const box = $('tab-options');
    const sw = (k, label, desc) => `<div class="opt"><div><div>${label}</div><div class="small muted">${desc}</div></div>
      <label class="switch"><input type="checkbox" data-set="${k}"><span></span></label></div>`;
    box.innerHTML = `
      <h3>Ansicht</h3>
      ${sw('view3d', '3D-Spielbrett', 'Dreidimensionales Brett mit Modellen; frei drehbar')}
      ${sw('cinematic', 'Kamerafahrten', 'Kamera folgt Würfen, gezogenen Karten und Käufen (kurze Spielpause)')}
      <h3 style="margin-top:14px">Autopilot</h3>
      ${sw('autoRoll', 'Automatisch würfeln', 'Idle-Modus: deine Züge laufen von selbst')}
      ${sw('autoBuy', 'Automatisch kaufen', 'Sonst fragt das Spiel bei jedem freien Grundstück')}
      ${sw('autoTakeover', 'Automatisch übernehmen', 'Sonst fragt das Spiel bei Übernahme-Gelegenheiten')}
      ${sw('autoBuild', 'Automatisch ausbauen', 'Baut nach bestem Ertrag pro Euro aus')}
      <div class="opt"><div><div>Bargeldreserve</div><div class="small muted">Anteil, den der Autopilot nicht ausgibt: <b data-k="res"></b></div></div>
        <input type="range" min="0" max="80" step="5" data-set="reservePct"></div>
      <h3 style="margin-top:14px">Spielstand</h3>
      <p class="small muted">Wird automatisch im Browser gespeichert. Offline-Fortschritt: bis zu <b data-k="off"></b>.</p>
      <div class="toolbar">
        <button class="btn small" data-act="export">📤 Exportieren</button>
        <button class="btn small" data-act="import">📥 Importieren</button>
        <button class="btn small" data-act="help">❓ Spielregeln</button>
        <button class="btn small danger" data-act="reset">🗑️ Alles zurücksetzen</button>
      </div>`;
    box.addEventListener('change', (e) => {
      const k = e.target.dataset.set;
      if (!k) return;
      const s = this.g.s.settings;
      if (e.target.type === 'checkbox') s[k] = e.target.checked;
      else s[k] = Number(e.target.value) / 100;
      if (k === 'view3d') this.applyView();
      this.app.save();
      this.render(true);
    });
    box.addEventListener('input', (e) => {
      if (e.target.dataset.set === 'reservePct') setText(box.querySelector('[data-k="res"]'), `${e.target.value} %`);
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
        this.showModal('🗑️ Alles zurücksetzen?', '<p>Dein gesamter Fortschritt inklusive Sterne und Upgrades wird gelöscht.</p>', [
          { label: 'Abbrechen' },
          { label: 'Endgültig löschen', cls: 'danger', onClick: () => this.app.hardReset() },
        ]);
      }
    });
  }

  renderOptions() {
    const box = $('tab-options');
    const s = this.g.s.settings;
    box.querySelectorAll('input[data-set]').forEach((inp) => {
      if (document.activeElement === inp) return;
      if (inp.type === 'checkbox') inp.checked = !!s[inp.dataset.set];
      else inp.value = Math.round(s[inp.dataset.set] * 100);
    });
    setText(box.querySelector('[data-k="res"]'), `${Math.round(s.reservePct * 100)} %`);
    setText(box.querySelector('[data-k="off"]'), `${offlineHours(this.g.s.meta)} Stunden`);
  }

  // ---------- Dialoge ----------
  showModal(title, html, buttons = [{ label: 'OK' }], dismissable = true) {
    this.modalDismissable = dismissable;
    setText($('modalTitle'), '');
    $('modalTitle').innerHTML = title;
    $('modalBody').innerHTML = html;
    const bb = $('modalButtons');
    bb.innerHTML = '';
    buttons.forEach((b) => {
      const el = document.createElement('button');
      el.className = `btn ${b.cls || ''}`;
      el.innerHTML = b.label;
      el.addEventListener('click', () => {
        if (b.keepOpen) { b.onClick && b.onClick(); return; }
        this.closeModal();
        if (b.onClick) b.onClick();
      });
      bb.appendChild(el);
    });
    $('modal').classList.remove('hidden');
    const primary = bb.querySelector('.primary') || bb.lastChild;
    if (primary) primary.focus();
  }

  closeModal() {
    $('modal').classList.add('hidden');
    this.modalOpen = null;
  }

  showPending(pd) {
    const g = this.g;
    const f = FIELDS[pd.fi];
    const color = GROUPS[f.group].color;
    const p = g.P[pd.pi];
    if (pd.type === 'buy') {
      this.showModal(`🏠 ${esc(f.name)} kaufen?`, `
        <div class="fieldhead" style="background:${color}"></div>
        <p>${esc(GROUPS[f.group].name)} · Preis <b>${money(pd.price)}</b></p>
        <p class="small muted">Grundmiete ${money(g.rentAt(pd.fi, 0, 7, pd.pi))} · Dein Bargeld ${money(p.cash)}</p>`,
      [
        { label: 'Nicht kaufen', onClick: () => this.app.resolvePending(false) },
        { label: `Kaufen für ${money(pd.price)}`, cls: 'primary', onClick: () => this.app.resolvePending(true) },
      ], false);
    } else {
      const hostile = g.isProtected(pd.fi);
      this.showModal(`${hostile ? '⚔️ Feindliche' : '🤝'} Übernahme von ${esc(f.name)}?`, `
        <div class="fieldhead" style="background:${color}"></div>
        <p>Besitzer: <b>${esc(g.P[pd.owner].name)}</b> · ${buildIcon(g.s.props[pd.fi].level)} ${buildingName(g.s.props[pd.fi].level)}</p>
        <p>Übernahmepreis <b>${money(pd.price)}</b> (${hostile ? '300' : '150'} % des Werts)</p>
        <p class="small muted">Aktuelle Miete ${money(g.rentOf(pd.fi))} · Dein Bargeld ${money(p.cash)}</p>`,
      [
        { label: 'Ablehnen', onClick: () => this.app.resolvePending(false) },
        { label: `Übernehmen für ${money(pd.price)}`, cls: 'primary', onClick: () => this.app.resolvePending(true) },
      ], false);
    }
  }

  showFieldInfo(fi) {
    const g = this.g;
    if (g.s.pending) return;
    const f = FIELDS[fi];
    const pr = g.s.props[fi];
    const desc = {
      start: 'Wer Start überquert oder darauf landet, kassiert sein Gehalt. Das Gehalt wächst mit dem Konjunkturindex und ist für Spieler unter dem Durchschnitt höher.',
      chance: 'Zieh eine Chance-Karte. Wer hinten liegt, zieht öfter gute Karten (Risikokapital, Kartellamt, Aufholjagd …).',
      event: 'Zieh eine Stadtereignis-Karte. Wer hinten liegt, zieht öfter gute Karten.',
      tax: f.taxKind === 'income' ? 'Zahle 10 % deines Bargelds in den Stadtfest-Topf.' : 'Zahle 3 % deines Vermögens in den Stadtfest-Topf.',
      jail: 'Nur zu Besuch. Wer zur Steuerprüfung muss, sitzt hier bis zu 3 Züge, außer er würfelt einen Pasch oder zahlt die Kaution.',
      gotojail: 'Ab ins Finanzamt!',
      festival: `Wer hier landet, gewinnt den gesamten Stadtfest-Topf: aktuell ${money(g.s.pot)}.`,
    };
    if (!pr) {
      this.showModal(`${f.icon || ''} ${esc(f.name)}`, `<p>${desc[f.type] || ''}</p>`);
      return;
    }
    const owner = pr.owner;
    const color = GROUPS[f.group].color;
    const lines = [];
    if (owner < 0) {
      lines.push(`<p>Frei · Kaufpreis <b>${money(g.buyPrice(fi, 0))}</b></p>`);
    } else {
      const cap = g.levelCap(owner);
      lines.push(`<p>Besitzer: <b>${g.P[owner].emoji} ${esc(g.P[owner].name)}</b>${g.isProtected(fi) ? ' · 🛡️ Viertel komplett (doppelte Miete, Schutz vor normaler Übernahme)' : ''}</p>`);
      lines.push(`<div class="kv">
        <span>Gebäude</span><span>${buildIcon(pr.level)} ${buildingName(pr.level)} (Stufe ${pr.level}/${cap})</span>
        <span>Miete</span><span>${money(g.rentOf(fi))}</span>
        <span>Passiver Ertrag je Runde</span><span>${money(g.rentOf(fi) * BAL.passiveRate)}</span>
        <span>Wert</span><span>${money(g.propValue(fi))}</span>
        <span>Übernahmepreis</span><span>${money(g.takeoverPrice(fi))}</span>
        ${pr.level < cap ? `<span>Nächste Stufe: ${buildingName(pr.level + 1)}</span><span>${money(g.buildCost(fi, owner))}</span>
        <span>Miete danach</span><span>${money(g.rentAt(fi, pr.level + 1))}</span>` : ''}
      </div>`);
    }
    if (f.type === 'hub') lines.push('<p class="small muted">Logistik-Hubs: Miete steigt mit der Anzahl der Hubs eines Besitzers (×1 / ×2 / ×3,5 / ×6).</p>');
    if (f.type === 'util') lines.push('<p class="small muted">Versorger: Miete hängt von der Augenzahl ab, ×2,5 wenn man beide besitzt.</p>');
    const m = g.boomMult(f.group);
    if (m !== 1) lines.push(`<p class="${m > 1 ? 'good' : 'bad'}">${m > 1 ? '📈 Sektorboom' : '📉 Krise'}: Miete ×${String(m).replace('.', ',')}</p>`);
    const buttons = [{ label: 'Schließen' }];
    if (owner === 0 && pr.level < g.levelCap(0)) {
      buttons.push({
        label: `▲ Ausbauen (${short(g.buildCost(fi, 0))} €)`,
        cls: 'primary',
        keepOpen: true,
        onClick: () => {
          if (g.build(fi, 0)) { this.render(true); this.showFieldInfo(fi); } else this.toast('Nicht genug Geld (oder Schulden offen).', 'bad');
        },
      });
    }
    this.showModal(`<span style="color:${color}">■</span> ${esc(f.name)} <span class="muted small">${esc(GROUPS[f.group].name)}</span>`, lines.join(''), buttons);
  }

  showHelp() {
    this.showModal('🏙️ So funktioniert BusinessCity', `
      <p><b>Würfeln, kaufen, ausbauen, kassieren.</b> Du spielst gegen 3 Unternehmer. Das Spiel läuft automatisch weiter, auch wenn du nicht da bist.</p>
      <p>📈 <b>Konjunkturindex:</b> Jede Runde steigen alle Preise, Mieten und Gehälter um 1 %. Grundstücke werden immer wertvoller, und Investieren lohnt sich.</p>
      <p>🏗️ <b>Ausbau:</b> Jede Stufe vervielfacht die Miete. Mit jeder neuen Stadtstufe (Dorf → Kleinstadt → … → Kosmopolis) wird eine höhere Ausbaustufe freigeschaltet.</p>
      <p>💸 <b>Niemand geht pleite:</b> Fehlt Geld, gibt die Bank einen Kredit. Mieten sind auf 30 % des Vermögens gedeckelt.</p>
      <p>🃏 <b>Aufholjagd:</b> Wer hinten liegt, zieht öfter gute Karten und bekommt einen Aufholbonus auf Gehalt und Erträge.</p>
      <p>🤝 <b>Übernahmen:</b> Landest du auf fremdem Grund, kannst du ihn für 150 % übernehmen. Komplette Viertel sind geschützt, außer gegen Spieler unter dem Durchschnitt (feindliche Übernahme für 300 %).</p>
      <p>⭐ <b>Neue Stadt:</b> Ab der Großstadt kannst du eine neue Stadt gründen und Sterne für dauerhafte Upgrades erhalten.</p>
      <p class="small muted">Tipp: Klick auf ein Feld für Details. Leertaste = würfeln im manuellen Modus.</p>`,
    [{ label: 'Los geht\'s!', cls: 'primary' }]);
  }

  showOffline(sum) {
    const s = this.g.s;
    this.showModal('🌙 Während du weg warst …', `
      <p>Du warst <b>${duration(sum.elapsed)}</b> weg${sum.capped ? ` (angerechnet: ${duration(sum.used)})` : ''}. In der Zeit wurden <b>${fmt(sum.rounds)} Runden</b> gespielt.</p>
      <div class="kv">
        <span>Dein Vermögen vorher</span><span>${money(sum.nwBefore)}</span>
        <span>Dein Vermögen jetzt</span><span class="good">${money(sum.nwAfter)}</span>
        <span>Platz</span><span>${sum.rankBefore + 1} → ${sum.rankAfter + 1}</span>
        ${sum.eras ? `<span>Neue Stadtstufen</span><span>${sum.eras} → ${eraName(s.era)}</span>` : ''}
      </div>
      ${sum.capped ? `<p class="small muted">Mit dem Upgrade „Nachtschicht“ wird mehr Offline-Zeit angerechnet.</p>` : ''}`,
    [{ label: 'Weiter', cls: 'primary' }]);
  }

  showProgress(text, frac) {
    if ($('modal').classList.contains('hidden') || !$('offlineProg')) {
      this.showModal('🌙 Willkommen zurück!', `<p>${text}</p><div class="progress"><div id="offlineProg"></div></div>`, [], false);
    }
    $('offlineProg').style.width = `${Math.round(frac * 100)}%`;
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
