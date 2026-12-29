#!/usr/bin/env node
/* Plays the level from the landing to the end with a simple player that uses only the real
   buttons:  node tools/playtest.js [how many runs]   Every run reacts a little differently. */
import { Game } from "../src/sim.js";
import { makeBot } from "./bot.js";
const runs = +process.argv[2] || 20, DT = 1 / 60;

function play(n) {
  const g = new Game(), bot = makeBot(g, n * 7919 + 1), p = g.player, log = []; let stuck = 0, lost = 0;
  while (g.state === "playing" && g.time < 900) {
    const was = { x: p.x, z: p.z };
    g.update(DT, bot(DT));
    for (const e of g.events) { if (e.type === "hurt") lost += e.amount; if (["fall", "splash", "gate", "boss", "shiva", "leave", "last", "won", "pillar", "shrine"].includes(e.type)) log.push(`${g.time.toFixed(0)}s ${e.type}`); }
    g.events.length = 0;
    stuck = Math.hypot(was.x - p.x, was.z - p.z) < 0.002 ? stuck + DT : 0;
    if (stuck > 60) { log.push(`stuck at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); break; }
  }
  return { won: g.state === "won", time: g.time, deaths: g.deaths, lost, log };
}
const all = Array.from({ length: runs }, (_, n) => play(n + 1)), won = all.filter(r => r.won);
const mean = k => (won.reduce((s, r) => s + r[k], 0) / won.length).toFixed(1);
console.log(`${won.length} of ${runs} runs won; average ${mean("time")} s, ${mean("deaths")} deaths, ${mean("lost")} strength lost`);
console.log("run 1:", all[0].log.join(", "));
const bad = all.find(r => !r.won); if (bad) console.log("a lost run:", bad.log.slice(-14).join(", "));
process.exit(bad ? 1 : 0);
