/* A simple player: looks at the game and answers with buttons. Used by playtest.js and by hand in a browser. */
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const path = [[0, -5], [0, -20], [0, -33.6], [0, -35.2], [-2, -39.5], [2.5, -46], [-1, -52.5], [0, -58.5], [0, -69.4], [0, -72], [0, -84], [0, -90], [0, -99.4], [0, -102], [0, -110], [0, -119]].map(([x, z]) => ({ x, z }));
export function makeBot(g, seed) {
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, p = g.player, slow = 0.10 + rnd() * 0.18;
  let react = 0, lever = 0;
  const to = (t, i) => { const d = near(p, t) || 1; i.x = (t.x - p.x) / d; i.z = (t.z - p.z) / d; };
  return DT => {
    const i = {}; react -= DT;
    const foes = g.targets(), b = g.boss;
    const danger = g.shots.some(s => near(s, p) < 2.6) || g.foes.some(f => f.act && near(f, p) < 3.6 && f.act.t > 0.3)
      || (b && ((b.act === "slam" && b.t < 0.2 && near(b, p) < 6) || (b.act === "charge" && near(b, p) < 6)));
    if (b) {
      const q = g.level.pillars.filter(q => !q.broken).sort((a, c) => near(a, p) - near(c, p))[0];
      if (p.tapas >= 100 && !p.shiva) i.drum = true;
      if (b.act === "last") { to(b, i); if (near(b, p) < 9 && p.shiva && !p.drum) i.throw = true; }
      else if (p.shiva) { to(b, i); i.attack = near(b, p) < 4.5; }
      else if (b.act === "down") { to(b, i); i.attack = near(b, p) < 4; }
      else if (q) { const a = Math.atan2(q.x - b.x, q.z - b.z), s = { x: q.x - Math.sin(a) * 3.2, z: q.z - Math.cos(a) * 3.2 }; if (near(s, p) > 0.6) to(s, i); }
      if (danger && react <= 0) { i.dash = true; const a = Math.atan2(p.x - b.x, p.z - b.z) + Math.PI / 2; i.x = Math.sin(a); i.z = Math.cos(a); react = slow * 2; }
    } else if (foes.length) {
      const f = foes.sort((a, c) => near(a, p) - near(c, p))[0];
      if (near(f, p) > 2.3) to(f, i); else if (rnd() < 0.3) i.attack = true;
      if (near(f, p) > 5 && rnd() < 0.02) i.throw = true;
      if (p.tapas >= 50 && foes.length > 1 && near(f, p) < 5) i.drum = true;
      if (danger && react <= 0 && rnd() < 0.75) { i.dash = true; react = slow * 3; }
    } else if (!g.ringsDone && p.z < -57) {
      const r = g.level.rings, want = r.turn[0] ? 0 : r.turn[1] ? 1 : 2, l = r.levers[want];
      if (near(l, p) > 1.2) to(l, i); else if ((lever -= DT) <= 0) { i.use = true; lever = 0.35; }
    } else {
      const t = path.find(t => t.z < p.z - 0.8) || path.at(-1); to(t, i);
      const ahead = g.floor(p.x + i.x * 0.7, p.z + i.z * 0.7, p.y + 0.5);
      if (p.ground && ahead === null) i.jump = true;
    }
    return i;
  };
}
