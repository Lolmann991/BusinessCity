// BusinessCity – Spielablauf, Speichern/Laden, Offline-Einnahmen, Rebirth
import { Game, newState, newMeta, defaultSettings, offlineHours, turnMs } from './game.js';
import { BAL } from './config.js';
import { UI } from './ui.js';

const SAVE_KEY = 'businesscity-save-v2';
const OFFLINE_MIN = 60000; // ab 1 Minute Abwesenheit gibt es Offline-Mieten

class App {
  constructor() {
    this.game = null;
    this.paused = false;
    this.offlineRunning = false;
    this.acc = 0;
    this.lastWall = Date.now();
    this.uiQueue = [];
    this.endSince = 0;
    this.ui = new UI(this);
    const loaded = this.load();
    if (loaded) {
      this.setGame(loaded);
      this.catchUp(Date.now() - (loaded.s.lastTick || Date.now()));
    } else {
      this.setGame(new Game(newState(newMeta(), defaultSettings())));
      setTimeout(() => this.ui.showCharacterPicker('🎭 Wähle deinen Charakter', (id) => {
        const meta = this.game.s.meta;
        meta.character = id;
        meta.picked = true;
        this.setGame(new Game(newState(meta, this.game.s.settings)));
        this.save();
        this.ui.showHelp();
      }, '<p>Jede*r Spieler*in sitzt an einer Seite des Bretts. Deine Gegner werden zufällig gewählt.</p>'), 300);
    }
    setInterval(() => this.tick(), 50);
    setInterval(() => this.save(), 10000);
    window.addEventListener('beforeunload', () => this.save());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.save(); });
  }

  setGame(game) {
    this.game = game;
    this.acc = 0;
    this.holdUntil = 0;
    this.uiQueue = [];
    this.ui.attach(game);
    this.ui.applyView();
    const s = game.s;
    if (s.phase === 'over') this.queueUI(() => this.ui.showOver(), 400);
    else if (s.pending && s.pending.pi === 0) this.queueUI(() => this.ui.showPending(s.pending), 400);
  }

  // Kurze Spielpause für Kamerafahrten und Animationen
  hold(ms) {
    if (!ms || this.game.silent) return;
    this.holdUntil = Math.max(this.holdUntil || 0, Date.now() + ms);
  }

  isHolding() { return Date.now() < (this.holdUntil || 0); }

  // Dialoge erst zeigen, wenn Animationen/Kamerafahrten durch sind
  queueUI(fn, delay = 0) {
    this.uiQueue.push({ fn, at: Date.now() + delay });
  }

  turnMs() { return turnMs(this.game.s.settings.speed); }

  // ---------- Schleife ----------
  tick() {
    const now = Date.now();
    const dt = now - this.lastWall;
    this.lastWall = now;
    const g = this.game;
    if (this.offlineRunning) return;
    if (dt > OFFLINE_MIN) this.catchUp(dt);
    const holding = this.isHolding();
    if (!holding && this.uiQueue.length) {
      const ready = this.uiQueue.filter((q) => now >= q.at);
      this.uiQueue = this.uiQueue.filter((q) => now < q.at);
      ready.forEach((q) => q.fn());
    }
    const s = g.s;
    if (s.phase !== 'over' && !s.pending) {
      if (g.cur.human) {
        this.acc = 0;
        if (s.phase === 'end' && s.settings.autoEnd && !this.ui.isModalOpen() && !holding) {
          if (!this.endSince) this.endSince = now;
          else if (now - this.endSince > 3000) { this.endSince = 0; g.endTurn(); }
        } else this.endSince = 0;
      } else if (!this.paused && !holding) {
        this.acc += Math.min(dt, 1000);
        if (this.acc >= this.turnMs()) {
          this.acc = 0;
          g.npcAct();
        }
      }
    }
    s.lastTick = now;
    this.ui.render();
  }

  // ---------- Aktionen des Spielers ----------
  action(act) {
    const g = this.game;
    if (this.offlineRunning) return;
    if (act === 'over') { this.ui.showOver(); return; }
    if (act === 'pending') { if (g.s.pending) this.ui.showPending(g.s.pending); return; }
    if (!g.isHumanTurn() || g.s.pending) return;
    if (act === 'roll') {
      if (this.isHolding()) return;
      g.roll();
    } else if (act === 'jailpay') g.jailPay(0);
    else if (act === 'jailcard') g.jailCard(0);
    else if (act === 'end') {
      if (this.isHolding()) return;
      g.endTurn();
      this.acc = this.turnMs() * 0.5;
    }
    this.ui.render(true);
  }

  primaryAction() {
    const g = this.game;
    if (!g.isHumanTurn() || g.s.pending) return;
    if (g.s.phase === 'roll') this.action('roll');
    else if (g.s.phase === 'end') this.action('end');
  }

  resolve(choice) {
    this.game.resolve(choice);
    this.acc = 0;
    this.ui.render(true);
    this.save();
  }

  togglePause() {
    this.paused = !this.paused;
    this.acc = 0;
  }

  // ---------- Offline-Einnahmen ----------
  catchUp(elapsed) {
    const g = this.game;
    if (elapsed < OFFLINE_MIN || g.s.phase === 'over' || g.P[0].bankrupt) return;
    const cap = offlineHours(g.s.meta) * 3600 * 1000;
    const used = Math.min(elapsed, cap);
    const perHour = g.offlinePerHour(0);
    const amount = Math.round(perHour * used / 3600000);
    if (amount <= 0) return;
    g.gain(0, amount, 'Offline-Mieten');
    g.log(`🌙 Offline-Mieten: +${amount.toLocaleString('de-DE')} € eingesammelt.`, 0, 'good');
    this.queueUI(() => this.ui.showOffline({ elapsed, used, capped: elapsed > cap, amount, perHour }), 500);
    this.save();
  }

  // ---------- Rebirth ----------
  rebirth() {
    const g = this.game;
    if (g.s.phase !== 'over' || g.s.result !== 'win') return;
    const meta = g.s.meta;
    const gain = g.rebirthGain().total;
    meta.rp += gain;
    meta.totalRP += gain;
    meta.wins++;
    meta.level++;
    meta.bestLevel = Math.max(meta.bestLevel, meta.level);
    // Zwischenstand sichern, falls die Seite während der Auswahl geschlossen wird
    this.setGame(new Game(newState(meta, g.s.settings)));
    this.save();
    this.ui.showCharacterPicker(`🚀 Rebirth: Willkommen in ${this.game.s.cityName}!`, (id) => {
      meta.character = id;
      this.setGame(new Game(newState(meta, this.game.s.settings)));
      this.save();
      this.ui.toast(`🌆 <b>${this.game.s.cityName}</b>: Preise ×${this.game.s.mult.toLocaleString('de-DE')}. +${gain} RP – gib sie im Tab „Aufstieg“ aus!`, 'good', 7000);
      this.ui.selectTab('prestige');
    }, `<p>+${gain} RP erhalten. Alle Preise sind jetzt <b>×${BAL.cityGrowth.toLocaleString('de-DE')}</b> höher. Möchtest du deinen Charakter wechseln?</p>`);
  }

  retry() {
    const g = this.game;
    if (g.s.phase !== 'over') return;
    const meta = g.s.meta;
    const c = g.consolationGain();
    meta.rp += c;
    meta.totalRP += c;
    meta.losses++;
    this.setGame(new Game(newState(meta, g.s.settings)));
    this.save();
    this.ui.toast(`🔁 Neuer Versuch in <b>${this.game.s.cityName}</b>.${c ? ` +${c} RP` : ''}`, 'good', 5000);
  }

  // ---------- Speichern ----------
  save() {
    if (!this.game || this.offlineRunning) return;
    try {
      this.game.s.lastTick = Date.now();
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.game.s));
    } catch (e) {
      console.warn('Speichern fehlgeschlagen', e);
    }
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return this.fromState(JSON.parse(raw));
    } catch (e) {
      console.warn('Laden fehlgeschlagen', e);
      return null;
    }
  }

  fromState(st) {
    if (!st || st.v !== 2 || !st.players || !st.meta) throw new Error('Ungültiger Spielstand');
    st.settings = { ...defaultSettings(), ...st.settings };
    st.meta = { ...newMeta(), ...st.meta };
    return new Game(st);
  }

  exportSave() {
    this.save();
    return btoa(unescape(encodeURIComponent(JSON.stringify(this.game.s))));
  }

  importSave(text) {
    try {
      const st = JSON.parse(decodeURIComponent(escape(atob(text.trim()))));
      const g = this.fromState(st);
      g.s.lastTick = Date.now();
      this.setGame(g);
      this.save();
      this.ui.toast('Spielstand importiert.', 'good');
    } catch (e) {
      this.ui.toast('Import fehlgeschlagen: ungültiger Spielstand.', 'bad');
    }
  }

  hardReset() {
    localStorage.removeItem(SAVE_KEY);
    this.setGame(new Game(newState(newMeta(), defaultSettings())));
    this.save();
    this.ui.showCharacterPicker('🎭 Wähle deinen Charakter', (id) => {
      const meta = this.game.s.meta;
      meta.character = id;
      meta.picked = true;
      this.setGame(new Game(newState(meta, this.game.s.settings)));
      this.save();
    });
  }
}

window.app = new App();
