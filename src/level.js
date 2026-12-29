/* The Night of Kashi: one level, from the boat landing up to the temple court.
   Metres. x is right, y is up, and the way forward is -z. Every solid is a box:
   [x centre, z centre, width, depth, height of its top]. */
const box = (x, z, w, d, top, kind = "stone", h = 6) => ({ x, z, w, d, top, kind, h });

export function makeLevel() {
  const solids = [];
  const add = (...a) => { const b = box(...a); solids.push(b); return b; };

  add(0, 0, 18, 14, 0, "landing");                                              // 1. the landing
  for (let i = 0; i < 10; i++) add(0, -7.5 - i, 18, 1, 0.3 * (i + 1), "step");
  add(0, -26, 22, 18, 3, "court");                                              // 2. first court
  add(-2, -39.5, 5, 4, 3, "pier");                                              // 3. broken causeway
  add(2.5, -46, 4.5, 4, 3.6, "pier");
  add(-1, -52.5, 5, 4, 4.2, "pier");
  add(0, -64, 20, 14, 4.2, "court");                                            // 4. court of the three rings
  add(0, -76, 6, 10, 4.2, "bridge");
  add(0, -91, 24, 20, 4.2, "court");                                            // 5. bell court
  for (let i = 0; i < 10; i++) add(0, -101.5 - i, 14, 1, 4.2 + 0.3 * (i + 1), "step");
  add(0, -127, 34, 32, 7.2, "arena");                                           // 6. temple court

  // low parapets along both sides of every court
  for (const s of solids.filter(s => ["landing", "court", "arena"].includes(s.kind))) for (const k of [-1, 1]) solids.push(box(s.x + k * (s.w / 2 - 0.22), s.z, 0.44, s.d, s.top + 0.9, "rail", 0.9));
  const pillars = [[-10, -119], [10, -119], [-10, -135], [10, -135]].map(([x, z]) => ({ ...add(x, z, 2, 2, 12, "pillar", 5), broken: false }));
  const gate = (z, y, w) => ({ z, y, w, open: false });
  const at = (kind, x, z, wait = 0) => ({ kind, x, z, wait });
  return {
    solids, pillars,
    start: { x: 0, z: 4 },
    waterY: -1.6,
    gates: [gate(-34.6, 3, 22), gate(-70.6, 4.2, 20), gate(-100.6, 4.2, 24)],
    // each lit shrine is a place to wake
    shrines: [{ x: 0, z: 4 }, { x: -7, z: -32 }, { x: 7, z: -59 }, { x: -8, z: -84 }, { x: 0, z: -113 }],
    fights: [
      { z: -22, gate: 0, waves: [[at("sword", -5, -30), at("sword", 5, -30)], [at("sword", -7, -26), at("sword", 7, -26), at("sword", 0, -32)]] },
      { z: -87, gate: 2, waves: [[at("sword", -6, -95), at("sword", 6, -95), at("bow", 0, -98)], [at("brute", 0, -96), at("bow", -9, -92), at("bow", 9, -92)]] },
    ],
    // three stone rings, eight notches each. A pillar turns its own ring and the next one in.
    rings: { x: 0, z: -66, gate: 1, turn: [3, 6, 5], levers: [{ x: -6, z: -63 }, { x: 0, z: -61 }, { x: 6, z: -63 }] },
    boss: { z: -118, x: 0, home: -134, bounds: { x: 15, z0: -141.5, z1: -112.5 } },
  };
}
