// Headless-Balancing-Simulation: node tools/sim.mjs [partien] [stadtstufe]
// Alle vier Spieler werden von der KI gespielt. Geprüft: Partien enden, Bankrotte, keine NaN.
import { Game, newState, newMeta, defaultSettings } from '../js/game.js';
import { fmt } from '../js/format.js';

const GAMES = Number(process.argv[2] || 200);
const LEVEL = Number(process.argv[3] || 1);
const MAX_ROUNDS = 400;

const rounds = [];
const bankruptRounds = [];
let unfinished = 0;
let nan = 0;
let humanWins = 0;
let steps = 0;
const t0 = Date.now();

for (let n = 0; n < GAMES; n++) {
  const meta = newMeta();
  meta.level = LEVEL;
  const g = new Game(newState(meta, defaultSettings()));
  g.silent = true;
  let guard = 0;
  while (g.s.phase !== 'over' && g.s.round <= MAX_ROUNDS && guard++ < 200000) {
    if (g.s.pending) throw new Error('Offene Entscheidung im Silent-Modus: ' + g.s.pending.type);
    if (!g.npcAct(true)) throw new Error('Kein Fortschritt in Phase ' + g.s.phase);
    steps++;
    for (const p of g.P) if (!Number.isFinite(p.cash)) nan++;
  }
  // Im Silent-Modus endet die Partie für den "Menschen" wie für alle anderen:
  // weiterspielen, bis nur noch einer übrig ist
  if (g.s.phase === 'over' && g.s.result === 'lose' && g.active().length > 1) {
    // Mensch ist raus – Rest zu Ende spielen
    g.s.phase = 'roll';
    if (g.cur.bankrupt) { g.s.phase = 'end'; g.endTurn(); }
    while (g.active().length > 1 && g.s.round <= MAX_ROUNDS && guard++ < 400000) {
      if (g.s.phase === 'over') { g.s.phase = 'end'; }
      g.npcAct(true);
      steps++;
    }
  }
  for (const p of g.P) if (p.bankrupt) bankruptRounds.push(p.out);
  if (g.active().length > 1) unfinished++;
  else {
    rounds.push(g.s.round);
    if (!g.P[0].bankrupt) humanWins++;
  }
  if (GAMES <= 3) {
    console.log(`Partie ${n + 1}: Runde ${g.s.round}, übrig: ${g.active().map((i) => g.P[i].name).join(', ')}`);
    console.log('  ' + g.P.map((p, i) => `${p.name}: ${p.bankrupt ? 'pleite R' + p.out : fmt(g.netWorth(i))}`).join(' | '));
  }
}

const q = (arr, x) => {
  const a = [...arr].sort((m, k) => m - k);
  return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * x))] : NaN;
};
console.log(`\n${GAMES} Partien (Stadtstufe ${LEVEL}) in ${Date.now() - t0} ms, ${steps} Aktionen`);
console.log(`Partielänge in Runden: min ${q(rounds, 0)}, Median ${q(rounds, 0.5)}, 90 % ${q(rounds, 0.9)}, max ${q(rounds, 1)}`);
console.log(`Bankrott-Runden: Median ${q(bankruptRounds, 0.5)}, frühester ${q(bankruptRounds, 0)}`);
console.log(`Spieler 1 (KI statt Mensch) gewinnt ${(100 * humanWins / Math.max(1, rounds.length)).toFixed(1)} %`);
console.log(`Unbeendet nach ${MAX_ROUNDS} Runden: ${unfinished}, NaN: ${nan}`);
if (nan > 0 || unfinished > GAMES * 0.02) process.exit(1);
