// BusinessCity – Spielschleife, Speichern/Laden, Offline-Fortschritt
import { Game, newState, newMeta, defaultSettings, offlineHours, turnMs } from './game.js';
import { UI } from './ui.js';

const SAVE_KEY = 'businesscity-save-v1';
const OFFLINE_THRESHOLD = 30000; // ab 30 s Abwesenheit wird simuliert

class App {
  constructor() {
    this.game = null;
    this.paused = false;
    this.offlineRunning = false;
    this.acc = 0;
    this.lastWall = Date.now();
    this.ui = new UI(this);
    const loaded = this.load();
    this.setGame(loaded || new Game(newState(newMeta(), defaultSettings())));
    if (!loaded) setTimeout(() => this.ui.showHelp(), 300);
    else this.catchUp(Date.now() - (this.game.s.lastTick || Date.now()));

    setInterval(() => this.tick(), 50);
    setInterval(() => this.save(), 10000);
    window.addEventListener('beforeunload', () => this.save());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.save();
    });
  }

  setGame(game) {
    this.game = game;
    this.acc = 0;
    this.holdUntil = 0;
    this.ui.attach(game);
    this.ui.applyView();
  }

  // Kurze Spielpause für Kamerafahrten (z. B. gezogene Karte)
  hold(ms) {
    if (!ms || this.game.silent) return;
    this.holdUntil = Math.max(this.holdUntil || 0, Date.now() + ms);
  }

  turnMs(speed = this.game.s.settings.speed) {
    return turnMs(this.game.s.meta, speed);
  }

  // ---------- Schleife ----------
  tick() {
    const now = Date.now();
    const dt = now - this.lastWall;
    this.lastWall = now;
    const g = this.game;
    if (this.offlineRunning) return;
    if (dt > OFFLINE_THRESHOLD) {
      this.catchUp(dt);
      return;
    }
    const holding = now < (this.holdUntil || 0);
    if (holding) this.acc = 0;
    if (!this.paused && !g.s.pending && !holding) {
      const humanWaits = g.isHumanTurn() && !g.s.settings.autoRoll;
      if (humanWaits) {
        this.acc = 0;
      } else {
        this.acc += dt;
        const tm = this.turnMs();
        let steps = 0;
        while (this.acc >= tm && steps < 25 && !g.s.pending && Date.now() >= (this.holdUntil || 0)) {
          if (g.isHumanTurn() && !g.s.settings.autoRoll) { this.acc = 0; break; }
          g.step();
          this.acc -= tm;
          steps++;
        }
        if (steps >= 25) this.acc = 0;
      }
    }
    g.s.lastTick = now;
    if (g.s.cityMaxed && !this.maxNotified) {
      this.maxNotified = true;
      this.ui.toast('🌌 Diese Stadt hat ihre Grenze erreicht. Gründe eine neue Stadt im Tab „Aufstieg“!', 'good', 8000);
    }
    this.ui.render();
  }

  manualRoll() {
    const g = this.game;
    if (this.paused || this.offlineRunning || g.s.pending || !g.isHumanTurn() || Date.now() < (this.holdUntil || 0)) return;
    g.step();
    this.acc = 0;
    this.ui.render(true);
  }

  resolvePending(accept) {
    this.game.resolvePending(accept);
    this.acc = 0;
    this.ui.render(true);
  }

  togglePause() {
    this.paused = !this.paused;
    this.acc = 0;
  }

  // ---------- Offline ----------
  catchUp(elapsed) {
    const g = this.game;
    if (elapsed < OFFLINE_THRESHOLD) return;
    const cap = offlineHours(g.s.meta) * 3600 * 1000;
    const used = Math.min(elapsed, cap);
    const roundMs = turnMs(g.s.meta, 1) * g.P.length;
    const rounds = Math.floor(used / roundMs);
    if (rounds < 1) return;
    if (g.s.pending) g.resolvePending(true);

    const sum = {
      elapsed, used, capped: elapsed > cap, rounds,
      nwBefore: g.netWorth(0), rankBefore: g.rankOf(0), eras: 0,
    };
    this.offlineRunning = true;
    g.silent = true;
    g.summary = sum;
    let done = 0;
    const chunk = () => {
      const n = Math.min(40, rounds - done);
      g.simulateRounds(n);
      done += n;
      if (done < rounds) {
        this.ui.showProgress(`Simuliere ${rounds.toLocaleString('de-DE')} verpasste Runden …`, done / rounds);
        setTimeout(chunk, 0);
      } else {
        g.silent = false;
        g.summary = null;
        sum.nwAfter = g.netWorth(0);
        sum.rankAfter = g.rankOf(0);
        g.log(`🌙 Offline-Fortschritt: ${rounds.toLocaleString('de-DE')} Runden simuliert.`, -1, 'era');
        this.offlineRunning = false;
        this.lastWall = Date.now();
        this.acc = 0;
        this.ui.sig = {};
        this.ui.placeAllTokens();
        this.ui.render(true);
        this.ui.showOffline(sum);
        this.save();
      }
    };
    chunk();
  }

  // ---------- Prestige ----------
  prestige() {
    const g = this.game;
    if (!g.canPrestige()) return;
    const gain = g.prestigeGain();
    const meta = g.s.meta;
    meta.stars += gain;
    meta.lifetimeStars += gain;
    meta.cities++;
    meta.stats.prestiges++;
    const next = new Game(newState(meta, g.s.settings));
    this.maxNotified = false;
    this.setGame(next);
    this.save();
    this.ui.toast(`🌆 Willkommen in <b>${next.s.cityName}</b>! +${gain} ⭐`, 'good', 6000);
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
    if (!st || !st.players || !st.meta) throw new Error('Ungültiger Spielstand');
    st.settings = { ...defaultSettings(), ...st.settings };
    st.meta = { ...newMeta(), ...st.meta };
    st.meta.stats = { ...newMeta().stats, ...st.meta.stats };
    const g = new Game(st);
    if (st.pending) g.resolvePending(false); // offene Entscheidung beim Laden ablehnen, Zug läuft weiter
    return g;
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
    this.ui.toast('Neues Spiel gestartet.');
  }
}

window.app = new App();
