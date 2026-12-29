/* The rules of the game, with no drawing and no sound, so tools/playtest.js can run them.
   Whatever should be seen or heard is pushed on `events`, which the caller empties. */
import { makeLevel } from "./level.js";

export const RULES = {
  speed: 6.2, jump: 8.6, gravity: 23, stepUp: 0.45, coyote: 0.12, buffer: 0.14, radius: 0.42,
  dash: { time: 0.26, speed: 15, wait: 0.55, safe: 0.32 },
  combo: [                                      // start and end of the part that hits, then when the next may begin
    { time: 0.42, from: 0.10, to: 0.24, next: 0.26, reach: 2.7, arc: 1.5, hurt: 12, push: 4 },
    { time: 0.42, from: 0.10, to: 0.24, next: 0.26, reach: 2.7, arc: 1.5, hurt: 12, push: 4 },
    { time: 0.68, from: 0.20, to: 0.40, next: 0.50, reach: 3.3, arc: Math.PI, hurt: 24, push: 9 },
  ],
  throw: { speed: 24, range: 13, hurt: 16, reach: 1.1 },
  damaru: { cost: 50, reach: 7, stun: 2.6, hurt: 6 },
  // Shiva comes when the bar is full, only against Gajasura, and stays a while
  shiva: { time: 8.5, hurt: 1.25, speed: 1.15, reach: 1.25, fell: 40 },
  safeAfterHurt: 1.0, safeAfterWaking: 2.0,
};
const FOES = {
  sword: { hp: 40, speed: 3.6, reach: 2.0, windup: 0.55, rest: 1.1, hurt: 12, r: 0.45, push: 1 },
  bow: { hp: 28, speed: 2.8, reach: 12, windup: 0.8, rest: 1.7, hurt: 10, r: 0.45, push: 1 },
  brute: { hp: 120, speed: 2.3, reach: 3.0, windup: 0.95, rest: 1.5, hurt: 24, r: 0.8, push: 0.2 },
};
const BOSS_HP = 700;
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const turnTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export class Game {
  constructor() { this.reset(); }

  reset() {
    this.level = makeLevel();
    this.events = []; this.foes = []; this.shots = []; this.time = 0;
    this.state = "playing"; this.shrine = 0; this.fight = null; this.boss = null; this.nextId = 1;
    this.fightsDone = this.level.fights.map(() => false);
    this.ringsDone = false; this.deaths = 0;
    this.player = { hp: 100, maxHp: 100, tapas: 0, facing: Math.PI };
    this.wake();
  }

  say(type, data = {}) { this.events.push({ type, ...data }); }

  wake() {
    const s = this.level.shrines[this.shrine], y = this.floor(s.x, s.z, 99);
    Object.assign(this.player, { x: s.x, y, z: s.z, vx: 0, vy: 0, vz: 0, ground: true, air: 0, hp: this.player.maxHp,
      dash: 0, dashWait: 0, safe: RULES.safeAfterWaking, hurtTime: 0, attack: null, combo: 0, jumpWish: 0, attackWish: 0,
      trishul: null, drum: 0, shiva: 0, facing: Math.PI });
    this.shots = []; this.foes = []; this.say("wake");
    if (this.fight) { this.level.gates[this.level.fights[this.fight.index].gate].open = false; this.fight = null; }
    if (this.boss) { this.boss = null; for (const p of this.level.pillars) p.broken = false; }
  }

  /* The highest floor under a point that is not above `y`; null over water. */
  floor(x, z, y, r = 0) {
    let best = null;
    for (const s of this.level.solids) {
      if (s.kind === "pillar" || s.kind === "rail") continue;
      if (Math.abs(x - s.x) <= s.w / 2 + r && Math.abs(z - s.z) <= s.d / 2 + r && s.top <= y + 1e-6 && (best === null || s.top > best)) best = s.top;
    }
    return best;
  }

  /* Moves a body sideways, stopping at walls, pillars and closed gates. True if it was stopped. */
  slide(b, dx, dz, r) {
    let hit = false;
    const blocked = (x, z) => {
      for (const s of this.level.solids) {
        if (s.top <= b.y + RULES.stepUp) continue;
        if (s.kind === "pillar" && this.level.pillars.some(p => p.broken && p.x === s.x && p.z === s.z)) continue;
        if (s.top - s.h > b.y + 1.8) continue;
        if (Math.abs(x - s.x) < s.w / 2 + r && Math.abs(z - s.z) < s.d / 2 + r) return true;
      }
      for (const g of this.level.gates) if ((!g.open || Math.abs(x) > 1.6 - r) && Math.abs(z - g.z) < 0.4 + r && Math.abs(x) < g.w / 2 + r && b.y < g.y + 6) return true;   // open, there is still only the doorway
      return false;
    };
    if (!blocked(b.x + dx, b.z)) b.x += dx; else hit = true;
    if (!blocked(b.x, b.z + dz)) b.z += dz; else hit = true;
    return hit;
  }

  /* input: { x, z, jump, dash, attack, throw, drum, use }, the buttons true only on the frame they go down. */
  update(dt, input) {
    if (this.state !== "playing") return;
    this.time += dt;
    this.movePlayer(dt, input);
    this.moveTrishul(dt);
    this.runFights();
    for (const f of this.foes) this.moveFoe(f, dt);
    this.foes = this.foes.filter(f => f.hp > 0 || f.dying > 0);
    if (this.boss) this.moveBoss(dt);
    this.moveShots(dt);
  }

  movePlayer(dt, input) {
    const p = this.player, R = RULES;
    for (const k of ["dash", "dashWait", "safe", "hurtTime", "jumpWish", "attackWish", "drum"]) p[k] = Math.max(0, p[k] - dt);
    if (input.jump) p.jumpWish = R.buffer;
    if (input.attack) p.attackWish = 0.22;
    let mx = input.x || 0, mz = input.z || 0;
    const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }

    if (input.dash && !p.dashWait && !p.hurtTime) {
      if (len > 0.2) p.facing = Math.atan2(mx, mz);
      p.dash = R.dash.time; p.dashWait = R.dash.wait; p.safe = Math.max(p.safe, R.dash.safe); p.attack = null; p.vy = Math.max(p.vy, 0);
      this.say("dash");
    }
    if (p.attackWish && !p.dash && !p.hurtTime && !p.trishul && (!p.attack || (p.attack.t >= p.attack.move.next && p.attack.step < 2))) {
      const step = p.attack ? p.attack.step + 1 : 0;
      const aim = this.targets().filter(t => near(p, t) < 5).sort((a, b) => near(p, a) - near(p, b))[0];
      if (aim) p.facing = turnTo(p, aim); else if (len > 0.2) p.facing = Math.atan2(mx, mz);
      p.attack = { step, t: 0, move: R.combo[step], hit: new Set() }; p.attackWish = 0;
      this.say("swing", { step });
    }
    if (input.throw && !p.trishul && !p.dash && !p.hurtTime) {
      const aim = this.targets().filter(t => near(p, t) < R.throw.range && angleGap(p.facing, turnTo(p, t)) < 1.1).sort((a, b) => near(p, a) - near(p, b))[0];
      if (aim) p.facing = turnTo(p, aim);
      p.attack = null;
      p.trishul = { x: p.x, y: p.y + 1.2, z: p.z, dx: Math.sin(p.facing), dz: Math.cos(p.facing), gone: 0, back: false, hit: new Set() };
      this.say("throw");
    }
    if (p.shiva && !(this.boss && this.boss.act === "last")) {              // he stays until the bar has run down, or until it is finished
      p.shiva = Math.max(0, p.shiva - dt); p.tapas = 100 * p.shiva / R.shiva.time; if (!p.shiva) this.say("leave");
    }
    if (input.drum && this.boss) {
      if (p.tapas >= 100 && !p.shiva && !p.hurtTime) { p.shiva = R.shiva.time; p.drum = 0.7; p.attack = null; this.shots = []; this.say("shiva"); }
    } else if (input.drum && p.tapas >= R.damaru.cost && !p.hurtTime) {
      p.tapas -= R.damaru.cost; p.drum = 0.6; p.safe = Math.max(p.safe, 0.6); this.say("damaru");
      for (const f of this.foes) if (f.hp > 0 && near(p, f) < R.damaru.reach) { this.hurtFoe(f, R.damaru.hurt, 6); f.stun = R.damaru.stun; f.act = null; }
      this.shots = this.shots.filter(s => near(p, s) > R.damaru.reach);
    }
    if (input.use) this.useLever();

    let sx, sz;
    if (p.dash) { sx = Math.sin(p.facing) * R.dash.speed; sz = Math.cos(p.facing) * R.dash.speed; }
    else if (p.hurtTime) { sx = p.vx * 0.9; sz = p.vz * 0.9; }
    else {
      const slow = p.attack ? 0.28 : p.drum ? 0 : 1;
      const pace = R.speed * slow * (p.shiva ? R.shiva.speed : 1); sx = mx * pace; sz = mz * pace;
      if (len > 0.2 && !p.attack) p.facing = Math.atan2(mx, mz);
    }
    p.vx = sx; p.vz = sz;
    this.slide(p, sx * dt, sz * dt, R.radius);

    p.air = p.ground ? 0 : p.air + dt;
    if (p.jumpWish && p.air < R.coyote && !p.hurtTime) { p.vy = R.jump; p.ground = false; p.air = 1; p.jumpWish = 0; p.attack = null; this.say("jump"); }
    if (!p.dash) p.vy -= R.gravity * dt; else if (!p.ground) p.vy = 0;
    const under = this.floor(p.x, p.z, p.y + R.stepUp, 0.15);
    p.y += p.vy * dt;
    if (under !== null && p.vy <= 0 && p.y <= under + (p.ground ? R.stepUp : 0)) {
      if (!p.ground) this.say("land", { speed: -p.vy });
      p.y = under; p.vy = 0; p.ground = true;
    } else p.ground = false;
    if (p.y < this.level.waterY - 0.5) { this.say("splash", { x: p.x, z: p.z }); this.fallen(); return; }

    if (p.attack) {
      const a = p.attack; a.t += dt;
      if (a.t >= a.move.from && a.t <= a.move.to) for (const t of this.targets()) {
        if (a.hit.has(t) || Math.abs(t.y - p.y) > 2.5 || near(p, t) > a.move.reach * (p.shiva ? R.shiva.reach : 1) + t.r || angleGap(p.facing, turnTo(p, t)) > a.move.arc) continue;
        a.hit.add(t); this.strike(t, a.move.hurt, a.move.push);
      }
      if (a.t >= a.move.time) p.attack = null;
    }
    this.level.shrines.forEach((s, i) => {
      if (i > this.shrine && near(p, s) < 3 && !this.fight) { this.shrine = i; p.hp = p.maxHp; this.say("shrine", { index: i }); }
    });
  }

  targets() { return [...this.foes.filter(f => f.hp > 0), ...(this.boss && this.boss.hp > 0 ? [this.boss] : [])]; }

  strike(t, hurt, push) {
    if (t === this.boss) this.hurtBoss(hurt); else this.hurtFoe(t, hurt, push);
    if (!this.player.shiva) this.player.tapas = Math.min(100, this.player.tapas + 6);
  }

  moveTrishul(dt) {
    const p = this.player, t = p.trishul, R = RULES.throw;
    if (!t) return;
    if (t.back) {
      const d = Math.hypot(p.x - t.x, p.y + 1.2 - t.y, p.z - t.z), step = R.speed * 1.2 * dt;
      if (d <= step + 0.5) { p.trishul = null; this.say("catch"); return; }
      t.x += (p.x - t.x) / d * step; t.y += (p.y + 1.2 - t.y) / d * step; t.z += (p.z - t.z) / d * step;
    } else {
      t.x += t.dx * R.speed * dt; t.z += t.dz * R.speed * dt; t.gone += R.speed * dt;
      if (t.gone >= R.range) { t.back = true; t.hit.clear(); }
    }
    for (const f of this.targets()) if (!t.hit.has(f) && near(t, f) < R.reach + f.r) { t.hit.add(f); this.strike(f, R.hurt, 3); }
  }

  hurtPlayer(amount, from) {
    const p = this.player;
    if (p.safe || p.shiva || this.state !== "playing") return false;
    p.hp -= amount; p.safe = RULES.safeAfterHurt; p.hurtTime = 0.28; p.attack = null; p.dash = 0;
    const a = turnTo(from, p); p.vx = Math.sin(a) * 6; p.vz = Math.cos(a) * 6;
    this.say("hurt", { amount });
    if (p.hp <= 0) { this.deaths++; this.say("fall"); this.wake(); }
    return true;
  }

  fallen() {                                    // the river gives him back at the last shrine, a little hurt
    const p = this.player, hp = p.hp - 15;
    if (hp <= 0 || this.fight || this.boss) { this.deaths++; this.wake(); return; }
    this.wake(); p.hp = hp;
  }

  // ------------------------------------------------------------ fights
  runFights() {
    const p = this.player, L = this.level;
    if (!this.fight) {
      const i = L.fights.findIndex((f, n) => !this.fightsDone[n] && p.z < f.z);
      if (i >= 0) { this.fight = { index: i, wave: -1 }; this.say("fight", { index: i }); }
    }
    if (this.fight && !this.foes.length) {
      const f = L.fights[this.fight.index]; this.fight.wave++;
      if (this.fight.wave < f.waves.length) for (const w of f.waves[this.fight.wave]) this.addFoe(w);
      else { this.fightsDone[this.fight.index] = true; L.gates[f.gate].open = true; this.fight = null; this.say("gate", { index: f.gate }); }
    }
    if (!this.boss && p.z < L.boss.z) this.startBoss();
  }

  addFoe({ kind, x, z }) {
    const k = FOES[kind];
    this.foes.push({ id: this.nextId++, kind, x, z, y: this.floor(x, z, 99), r: k.r, hp: k.hp, maxHp: k.hp, facing: 0, rest: 0.9 + this.foes.length * 0.45, act: null, stun: 0, kx: 0, kz: 0, dying: 0, born: 0.8 });
    this.say("foe", { kind, x, z });
  }

  hurtFoe(f, amount, push) {
    const k = FOES[f.kind], a = turnTo(this.player, f);
    f.hp -= amount; f.kx = Math.sin(a) * push * k.push; f.kz = Math.cos(a) * push * k.push;
    if (f.kind !== "brute") { f.act = null; f.stun = Math.max(f.stun, 0.35); f.rest = Math.max(f.rest, 0.5); }
    this.say("hit", { x: f.x, y: f.y + 1.2, z: f.z, big: amount >= 20 });
    if (f.hp <= 0) { f.dying = 0.9; this.say("defeat", { kind: f.kind, x: f.x, y: f.y, z: f.z }); }
  }

  moveFoe(f, dt) {
    if (f.hp <= 0) { f.dying -= dt; return; }
    const p = this.player, k = FOES[f.kind], d = near(f, p);
    if (f.born > 0) { f.born -= dt; return; }
    const keep = (dx, dz) => { if (this.floor(f.x + dx * 6, f.z + dz * 6, f.y + 0.1) !== null) this.slide(f, dx, dz, f.r); };
    if (Math.hypot(f.kx, f.kz) > 0.1) { keep(f.kx * dt, f.kz * dt); const s = Math.exp(-7 * dt); f.kx *= s; f.kz *= s; }
    if (f.stun > 0) { f.stun -= dt; return; }
    f.rest = Math.max(0, f.rest - dt);
    if (f.act) {
      f.act.t += dt;
      if (f.act.t < k.windup) return;
      if (f.kind === "bow") this.shoot(f, f.facing, 11, k.hurt);
      else { this.say("foeSwing", { kind: f.kind, x: f.x, z: f.z }); if (d < k.reach + 0.5 && angleGap(f.facing, turnTo(f, p)) < 1.1 && Math.abs(p.y - f.y) < 1.3) this.hurtPlayer(k.hurt, f); }
      f.act = null; f.rest = k.rest; return;
    }
    f.facing = turnTo(f, p);
    const busy = this.foes.filter(o => o !== f && o.act).length;         // no more than two at a time
    if (d < k.reach && !f.rest && busy < 2) { f.act = { t: 0 }; this.say("windup", { id: f.id }); return; }
    let go = f.kind === "bow" ? (d < 6 ? -1 : d > 10 ? 1 : 0) : d > k.reach * 0.8 ? 1 : 0;
    let dx = Math.sin(f.facing) * go, dz = Math.cos(f.facing) * go;
    for (const o of this.foes) if (o !== f && near(o, f) < 1.8) { const a = turnTo(o, f); dx += Math.sin(a) * 0.7; dz += Math.cos(a) * 0.7; }
    keep(dx * k.speed * dt, dz * k.speed * dt);
  }

  shoot(from, a, speed, hurt) {
    this.shots.push({ x: from.x, y: from.y + 1.2, z: from.z, vx: Math.sin(a) * speed, vz: Math.cos(a) * speed, a, hurt, life: 2.6 });
    this.say("arrow", { x: from.x, z: from.z });
  }

  moveShots(dt) {
    const p = this.player;
    for (const s of this.shots) {
      s.x += s.vx * dt; s.z += s.vz * dt; s.life -= dt;
      if (this.level.pillars.some(q => !q.broken && Math.abs(s.x - q.x) < 1 && Math.abs(s.z - q.z) < 1)) s.life = 0;
      // a swing breaks an arrow, as his trishul did Gajasura's
      if (p.attack && near(p, s) < 2.4 && angleGap(p.facing, turnTo(p, s)) < p.attack.move.arc) { s.life = 0; this.say("shatter", { x: s.x, y: s.y, z: s.z }); }
      if (s.life > 0 && near(p, s) < 0.6 && s.y > p.y && s.y < p.y + 1.8 && this.hurtPlayer(s.hurt, s)) s.life = 0;
    }
    this.shots = this.shots.filter(s => s.life > 0);
  }

  // ------------------------------------------------------------ the three rings
  useLever() {
    const r = this.level.rings; if (this.ringsDone) return;
    const i = r.levers.findIndex(l => near(this.player, l) < 2); if (i < 0) return;
    r.turn[i] = (r.turn[i] + 1) % 8; if (i < 2) r.turn[i + 1] = (r.turn[i + 1] + 1) % 8;
    this.say("ring", { index: i });
    if (r.turn.every(t => t === 0)) { this.ringsDone = true; this.level.gates[r.gate].open = true; this.say("rings"); this.say("gate", { index: r.gate }); }
  }

  // ------------------------------------------------------------ Gajasura
  /* No one ruled by desire can harm him: Brahma's boon turns the devotee's blows unless he is down,
     after charging into a pillar. The boon does not hold against Shiva, and only Shiva's trishul, thrown, ends it. */
  startBoss() {
    const b = this.level.boss;
    this.boss = { x: b.x, z: b.home, y: 7.2, r: 1.7, hp: BOSS_HP, maxHp: BOSS_HP, facing: 0, phase: 1, act: "rest", t: 2.2, down: 0, shots: 0, hitDone: false };
    this.say("boss");
  }

  hurtBoss(amount) {
    const b = this.boss;
    const p = this.player;
    if (b.act === "last") { if (p.trishul && p.shiva) this.finish(); return; }
    if (p.shiva) { amount *= RULES.shiva.hurt; this.say("hit", { x: b.x, y: 9, z: b.z, big: true }); } else if (b.act !== "down") { amount *= 0.12; this.say("turned", { x: b.x, y: 9, z: b.z }); } else this.say("hit", { x: b.x, y: 9, z: b.z, big: true });
    b.hp = Math.max(1, b.hp - amount);
    if (b.phase === 1 && b.hp < BOSS_HP * 0.55) { b.phase = 2; b.act = "rest"; b.t = 1.4; this.say("bossPhase"); }
    if (b.hp <= 1) { b.act = "last"; b.t = 0; this.shots = []; if (!p.shiva) p.tapas = 100; this.say("last"); }
  }

  finish() { this.boss.hp = 0; this.boss.act = "raised"; this.state = "won"; this.say("won"); }

  moveBoss(dt) {
    const b = this.boss, p = this.player, B = this.level.boss.bounds, d = near(b, p); b.t -= dt;
    const face = rate => { const w = turnTo(b, p), g = Math.atan2(Math.sin(w - b.facing), Math.cos(w - b.facing)); b.facing += Math.max(-rate * dt, Math.min(rate * dt, g)); };
    const rest = t => { b.act = "rest"; b.t = t; };
    if (b.act === "last") return;
    if (b.act === "rest") {
      face(3);
      if (d > 5) { b.x += Math.sin(b.facing) * 1.6 * dt; b.z += Math.cos(b.facing) * 1.6 * dt; }
      if (b.t <= 0) {
        b.turn = (b.turn || 0) + 1; b.hitDone = false;
        if (d < 5.2 && b.turn % 3) { b.act = "slam"; b.t = b.phase === 1 ? 0.95 : 0.75; }
        else if (b.phase === 1 && b.turn % 2) { b.act = "volley"; b.t = 0.8; b.shots = 3; }
        else { b.act = "aim"; b.t = b.phase === 1 ? 1.1 : 0.85; }
        this.say("bossWindup", { act: b.act });
      }
    } else if (b.act === "slam" && b.t <= 0) {
      this.say("slam", { x: b.x, z: b.z });
      if (d < 5.4 && p.y < b.y + 0.7) this.hurtPlayer(22, b);                 // leap over it, or dash through
      rest(1.3);
    } else if (b.act === "volley") {
      face(2.4);
      if (b.t <= 0) { for (const a of [-0.3, 0, 0.3]) this.shoot({ x: b.x, y: b.y, z: b.z }, b.facing + a, 13, 12); b.t = 0.7; if (--b.shots <= 0) rest(1.4); }
    } else if (b.act === "aim") {
      if (b.t > 0.3) face(4);
      if (b.t <= 0) { b.act = "charge"; b.t = 2.4; this.say("charge"); }
    } else if (b.act === "charge") {
      const s = b.phase === 1 ? 14 : 17;
      b.x += Math.sin(b.facing) * s * dt; b.z += Math.cos(b.facing) * s * dt;
      if (!b.hitDone && d < 2.4 && p.y < b.y + 2.4) b.hitDone = this.hurtPlayer(26, b);
      const q = this.level.pillars.find(q => !q.broken && Math.abs(b.x - q.x) < 2.4 && Math.abs(b.z - q.z) < 2.4);
      const wall = Math.abs(b.x) > B.x || b.z < B.z0 || b.z > B.z1;
      b.x = Math.max(-B.x, Math.min(B.x, b.x)); b.z = Math.max(B.z0, Math.min(B.z1, b.z));
      if (q) { q.broken = true; b.act = "down"; b.t = 5; if (!p.shiva) p.tapas = Math.min(100, p.tapas + RULES.shiva.fell); this.say("pillar", { x: q.x, z: q.z }); }
      else if (wall) { b.act = "down"; b.t = 1.6; this.say("wall", { x: b.x, z: b.z }); }
      else if (b.t <= 0) rest(1);
    } else if (b.act === "down" && b.t <= 0) {
      rest(0.9); this.say("bossUp");
      if (this.level.pillars.every(q => q.broken)) for (const q of this.level.pillars) q.broken = false;
    }
  }
}
