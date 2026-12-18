// Headless-Balancing-Simulation: node tools/sim.mjs [runden] [läufe]
import { Game, newState, newMeta, defaultSettings } from '../js/game.js';
import { fmt } from '../js/format.js';
import { eraName } from '../js/config.js';

const ROUNDS = Number(process.argv[2] || 3000);
const RUNS = Number(process.argv[3] || 1);
const EVERY = Math.max(1, Math.floor(ROUNDS / 12));

const agg = { leadChanges: 0, humanLeadShare: 0, maxDebtShare: 0, nan: 0, lastPlaceRecoveries: 0 };

for (let run = 0; run < RUNS; run++) {
  const g = new Game(newState(newMeta(), defaultSettings()));
  g.silent = true;
  let leader = g.leader();
  let leadChanges = 0;
  let humanLead = 0;
  const lastSince = [0, 0, 0, 0];
  const wasLast = [false, false, false, false];
  let recoveries = 0;
  const t0 = Date.now();
  for (let r = 1; r <= ROUNDS; r++) {
    g.simulateRounds(1);
    const rank = g.ranking();
    if (rank[0] !== leader) { leadChanges++; leader = rank[0]; }
    if (leader === 0) humanLead++;
    const last = rank[rank.length - 1];
    for (let i = 0; i < 4; i++) {
      if (i === last) { wasLast[i] = true; lastSince[i] = r; }
      else if (wasLast[i] && rank.indexOf(i) <= 1) { recoveries++; wasLast[i] = false; }
    }
    for (const p of g.P) {
      if (!Number.isFinite(p.cash) || !Number.isFinite(p.debt)) agg.nan++;
    }
    const nws = g.allNW();
    g.P.forEach((p, i) => {
      const share = p.debt / Math.max(1, p.cash + g.propertyValue(i) + p.debt);
      agg.maxDebtShare = Math.max(agg.maxDebtShare, share);
    });
    if (RUNS === 1 && r % EVERY === 0) {
      const line = g.P.map((p, i) => `${p.name.slice(0, 6).padEnd(6)} ${fmt(nws[i]).padStart(14)}${p.debt > 0 ? ' (S:' + fmt(p.debt) + ')' : ''}`).join(' | ');
      const lv = g.ownedBy(0).map((fi) => g.s.props[fi].level);
      console.log(`R${String(r).padStart(5)} ${eraName(g.s.era).padEnd(11)} idx ${fmt(g.E).padStart(10)} | ${line} | eigene: ${lv.length} Lv max ${Math.max(0, ...lv)} | Sterne ${g.prestigeGain()}`);
    }
  }
  agg.leadChanges += leadChanges;
  agg.humanLeadShare += humanLead / ROUNDS;
  agg.lastPlaceRecoveries += recoveries;
  if (RUNS === 1) {
    console.log(`\nDauer ${Date.now() - t0} ms für ${ROUNDS} Runden`);
    console.log('Eigentum:', g.P.map((p, i) => `${p.name}: ${g.ownedBy(i).length}`).join(', '));
    console.log('Stats:', g.P.map((p) => `${p.name}: Karten ${p.stats.cards}, Übernahmen ${p.stats.takeovers}`).join(' | '));
  }
}
console.log(`\nØ Führungswechsel: ${(agg.leadChanges / RUNS).toFixed(1)} | Ø Anteil Spieler in Führung: ${(agg.humanLeadShare / RUNS * 100).toFixed(1)} % | Ø Aufholer (Letzter→Top2): ${(agg.lastPlaceRecoveries / RUNS).toFixed(1)} | max. Schuldenquote ${(agg.maxDebtShare * 100).toFixed(1)} % | NaN: ${agg.nan}`);
