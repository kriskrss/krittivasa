/* The figures: loading them, giving them things to hold, and moving their bones.
   A pose names bones and turns them about the figure's own axes: x tips forward and back, y
   twists, z leans to the side. An arm or leg swings forward with a negative x. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const store = {};
export async function loadFigures(names) {
  const l = new GLTFLoader();
  await Promise.all(names.map(async n => { store[n] = (await l.loadAsync(`assets/models/${n}.glb`)).scene; }));
}
const Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3();

export class Actor {
  constructor(scene, name, { glow = 0x28407a, scale = 1 } = {}) {
    this.root = new THREE.Group(); this.lean = new THREE.Group(); this.root.add(this.lean); scene.add(this.root);
    const m = clone(store[name]); m.scale.setScalar(scale); this.lean.add(m); m.updateMatrixWorld(true);
    this.bones = {}; this.mats = [];
    m.traverse(o => {
      if (o.isBone) { const w = o.getWorldQuaternion(new THREE.Quaternion()), p = o.parent.getWorldQuaternion(new THREE.Quaternion()); this.bones[o.name] = { o, w, inv: p.invert(), y: o.position.clone() }; }
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        const a = o.material = new THREE.MeshStandardMaterial({ map: o.material.map, roughness: .75, emissive: 0xffffff, emissiveMap: o.material.map, emissiveIntensity: .34 });
        this.rim = { value: new THREE.Color(glow) }; a.onBeforeCompile = s => { s.uniforms.rim = this.rim; s.uniforms.flash = this.flash; s.fragmentShader = "uniform vec3 rim; uniform vec3 flash;\n" + s.fragmentShader.replace("#include <opaque_fragment>", "float edge = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 3.2); outgoingLight += rim * edge * .5 + flash * (.35 + outgoingLight);\n#include <opaque_fragment>"); };
        this.mats.push(a);
      }
    });
    this.flash = { value: new THREE.Color(0, 0, 0) }; this.hold = null; this.holdTurn = new THREE.Quaternion(); this.t = 0; this.bob = 0;
  }
  give(thing, hand = "handR") { this.hold = thing; this.holdBone = this.bones[hand].o; this.root.parent.add(thing); }
  /* Eases every bone towards the pose. */
  pose(P, dt, rate = 16) {
    const k = 1 - Math.exp(-rate * dt);
    for (const [n, b] of Object.entries(this.bones)) {
      const r = P[n] || [0, 0, 0]; Q.setFromEuler(E.set(r[0], r[1], r[2])); Q.premultiply(b.inv).multiply(b.w); b.o.quaternion.slerp(Q, k);
    }
    const [lx, ly, lz] = P.lean || [0, 0, 0]; this.lean.quaternion.slerp(Q.setFromEuler(E.set(lx, ly, lz)), k); this.bob += ((P.bob || 0) - this.bob) * k; this.lean.position.y = this.bob;
    if (this.hold) this.holdTurn.slerp(Q.setFromEuler(E.set(...(P.hold || [0, 0, 0]))), k);
  }
  settle() {                                    // after the root has moved: put the weapon in the hand
    this.root.updateMatrixWorld(true);
    if (this.hold) { this.holdBone.getWorldPosition(V); this.hold.position.copy(V); this.hold.quaternion.copy(this.root.quaternion).multiply(this.lean.quaternion).multiply(this.holdTurn); }
    this.flash.value.multiplyScalar(.86);
  }
  remove() { this.root.removeFromParent(); this.hold?.removeFromParent(); for (const m of this.mats) m.dispose(); }
}

// ---------------------------------------------------------------- weapons
const metal = (c, e = 0) => new THREE.MeshStandardMaterial({ color: c, metalness: .6, roughness: .3, emissive: e });
const tube = (pts, r, m) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 20, r, 8), m);
const cyl = (r0, r1, h, y, m) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, 10), m); o.position.y = y; return o; };
export function trishul(plain = false) {                 // the devotee's is iron, Shiva's is gold
  const g = new THREE.Group(), m = plain ? metal(0xa9a3a0, 0x14100e) : metal(0xe6b04a, 0x5a3408), red = metal(0x8d2a22), hide = new THREE.MeshStandardMaterial({ color: 0xe9d3a4 });
  g.add(cyl(.024, .024, 2.1, .1, m), cyl(.055, .055, .07, 1.1, m), cyl(.05, .035, .1, 1.18, m), cyl(.002, .045, .62, 1.5, m));
  for (const k of [1, -1]) { g.add(tube([[0, 1.2, 0], [k * .15, 1.2, 0], [k * .21, 1.34, 0], [k * .15, 1.5, 0], [k * .2, 1.68, 0]], .024, m)); const t = cyl(.001, .024, .14, 1.74, m); t.position.x = k * .222; t.rotation.z = -k * .3; g.add(t); }
  for (const k of [1, -1]) { const d = new THREE.Mesh(new THREE.CylinderGeometry(k > 0 ? .1 : .035, k > 0 ? .035 : .1, .13, 12), red); d.rotation.z = Math.PI / 2; d.position.set(-k * .065, .92, .06); const c = new THREE.Mesh(new THREE.CircleGeometry(.095, 14), hide); c.rotation.y = -k * Math.PI / 2; c.position.set(-k * .132, .92, .06); g.add(d, c); }
  g.traverse(o => { o.castShadow = true; }); return g;
}
export function sword(s = 1, colour = 0xb9c4cc) {
  const g = new THREE.Group(), sh = new THREE.Shape(); sh.moveTo(-.03, .08); sh.quadraticCurveTo(-.02, .5, .13, .98); sh.quadraticCurveTo(.15, .5, .055, .08); sh.closePath();
  const b = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: .012, bevelSize: .008, bevelThickness: .006, bevelSegments: 1 }), metal(colour, 0x141a20)); b.rotation.y = -Math.PI / 2;
  const gd = new THREE.Mesh(new THREE.BoxGeometry(.05, .035, .22), metal(0xd9a03f, 0x3a2205)); gd.position.y = .07; g.add(b, gd, cyl(.018, .018, .2, -.03, metal(0x5b2f1e))); g.scale.setScalar(s); g.traverse(o => { o.castShadow = true; }); return g;
}
export function mace() {
  const g = new THREE.Group(), m = metal(0x9b6a34, 0x201005); g.add(cyl(.045, .04, 1.3, .35, metal(0x5b2f1e)));
  const b = new THREE.Mesh(new THREE.IcosahedronGeometry(.26, 1), m); b.position.y = 1.1; g.add(b);
  for (let i = 0; i < 10; i++) { const s = new THREE.Mesh(new THREE.ConeGeometry(.05, .2, 6), m), a = i * 2.4, y = 1 - i / 4.5, r = Math.sqrt(1 - y * y), d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); s.position.copy(d).multiplyScalar(.31).add(b.position); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); g.add(s); }
  g.traverse(o => { o.castShadow = true; }); return g;
}
export function bow() { const g = new THREE.Group(); g.add(tube([[0, .75, -.18], [0, .5, .06], [0, 0, .1], [0, -.5, .06], [0, -.75, -.18]], .02, metal(0x8a4a22, 0x1a0c04)), tube([[0, .75, -.18], [0, 0, -.17], [0, -.75, -.18]], .005, metal(0xf0e6cc))); return g; }

// ---------------------------------------------------------------- how he moves
const rest = { armL: [0, 0, -.42], armR: [-.15, 0, .30], foreL: [-.25, 0, 0], foreR: [-.75, 0, 0] };
const over = (a, b) => ({ ...a, ...b });
const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
const between = (A, B, t) => { const o = {}; t = ease(t); for (const n of new Set([...Object.keys(A), ...Object.keys(B)])) { if (n === "bob") { o.bob = (A.bob || 0) * (1 - t) + (B.bob || 0) * t; continue; } const a = A[n] || [0, 0, 0], b = B[n] || [0, 0, 0]; o[n] = a.map((x, i) => x + (b[i] - x) * t); } return o; };

export function walkCycle(ph, k = 1, lean = .14) {
  const s = Math.sin(ph), c = Math.cos(ph);
  return { lean: [lean * k, 0, 0], bob: -.05 * k + Math.abs(c) * .07 * k, hips: [0, s * .12 * k, 0], chest: [0, -s * .22 * k, 0], head: [-lean * k * .6, s * .1 * k, 0],
    thighL: [-s * .85 * k - .1 * k, 0, 0], thighR: [s * .85 * k - .1 * k, 0, 0], shinL: [(.25 + .95 * Math.max(0, c)) * k, 0, 0], shinR: [(.25 + .95 * Math.max(0, -c)) * k, 0, 0], footL: [-.15 * k, 0, 0], footR: [-.15 * k, 0, 0],
    armL: [s * .8 * k, 0, -.42], foreL: [-.6 * k - .2, 0, 0] };
}
const WIND = [
  { chest: [0, -.95, 0], spine: [0, -.4, 0], armR: [-.4, -.7, -.5], foreR: [-.9, 0, 0], armL: [-.7, 0, -.1], foreL: [-.9, 0, 0], thighL: [-.5, 0, 0], shinL: [.6, 0, 0], thighR: [.35, 0, 0], shinR: [.3, 0, 0], bob: -.12, hold: [1.45, -1.4, 0] },
  { chest: [0, .95, 0], spine: [0, .4, 0], armR: [-1.1, .9, .5], foreR: [-.7, 0, 0], armL: [.4, 0, -.3], thighR: [-.5, 0, 0], shinR: [.6, 0, 0], thighL: [.35, 0, 0], shinL: [.3, 0, 0], bob: -.12, hold: [1.45, 1.5, 0] },
  { chest: [-.35, 0, 0], armR: [-2.9, 0, .1], foreR: [-.5, 0, 0], armL: [-2.6, 0, -.1], foreL: [-.6, 0, 0], thighL: [-.9, 0, 0], shinL: [1.2, 0, 0], shinR: [.3, 0, 0], bob: .1, hold: [-.9, 0, 0] },
];
const HIT = [
  { chest: [.1, .8, 0], spine: [.1, .35, 0], armR: [-1.45, .7, .3], foreR: [-.15, 0, 0], armL: [.5, 0, -.5], thighL: [-.75, 0, 0], shinL: [.75, 0, 0], thighR: [.6, 0, 0], shinR: [.15, 0, 0], bob: -.18, hold: [1.5, 1.2, 0] },
  { chest: [.1, -.8, 0], spine: [.1, -.35, 0], armR: [-1.35, -.9, -.1], foreR: [-.2, 0, 0], armL: [-.8, 0, -.5], thighR: [-.75, 0, 0], shinR: [.75, 0, 0], thighL: [.6, 0, 0], shinL: [.15, 0, 0], bob: -.18, hold: [1.5, -1.3, 0] },
  { chest: [.55, 0, 0], spine: [.25, 0, 0], armR: [-1.0, 0, .1], foreR: [-.2, 0, 0], armL: [-1.0, 0, -.1], foreL: [-.4, 0, 0], thighL: [-1.2, 0, 0], shinL: [1.35, 0, 0], thighR: [.5, 0, 0], shinR: [1.0, 0, 0], bob: -.42, hold: [1.75, 0, 0] },
];

export function poseShiva(a, p, time, dt) {
  const v = Math.hypot(p.vx, p.vz), upright = { hold: [.06, 0, .05] }; let P, rate = 16;
  a.t += dt * (3.2 + v * 1.45);
  if (p.hurtTime) P = { lean: [-.35, 0, 0], chest: [-.2, 0, 0], armL: [.5, 0, .4], armR: [.4, 0, -.3], thighL: [-.5, 0, 0], shinL: [.6, 0, 0], hold: [.3, 0, -.4] };
  else if (p.drum) P = { head: [-.25, 0, 0], armR: [-2.7, 0, .2], foreR: [-.25, 0, Math.sin(time * 40) * .3], armL: [-.6, 0, .9], foreL: [-.6, 0, 0], thighL: [-1.25, 0, .55], shinL: [1.5, 0, 0], shinR: [.25, 0, 0], thighR: [-.12, 0, 0], bob: -.03, hold: [0, time * 12 % 6.28, 0] };   // one foot raised, as in the dance
  else if (p.dash) { P = { lean: [.75, 0, 0], bob: -.25, armL: [.9, 0, -.3], armR: [.5, 0, .2], thighL: [-1.2, 0, 0], shinL: [1.3, 0, 0], thighR: [.6, 0, 0], shinR: [.6, 0, 0], head: [-.5, 0, 0], hold: [1.1, 0, 0] }; rate = 30; }
  else if (p.attack) { const { step, t, move } = p.attack; P = t < move.from ? WIND[step] : between(WIND[step], HIT[step], (t - move.from) / (move.to - move.from) * 1.5); if (t > move.to + .12) P = between(HIT[step], over(rest, upright), (t - move.to - .12) / .25); rate = 34; }
  else if (p.trishul) P = p.trishul.gone < 3 && !p.trishul.back ? { chest: [.2, .7, 0], armR: [-1.6, .3, .2], foreR: [0, 0, 0], armL: [.5, 0, -.3], thighL: [-.7, 0, 0], shinL: [.7, 0, 0], thighR: [.5, 0, 0], bob: -.12 } : over(v > .5 ? walkCycle(a.t, 1) : rest, { armR: [-1.4, 0, .1], foreR: [-.1, 0, 0] });
  else if (!p.ground && p.air > .06) P = p.vy > 0 ? { lean: [.1, 0, 0], thighL: [-1.3, 0, 0], shinL: [1.5, 0, 0], thighR: [.2, 0, 0], shinR: [.7, 0, 0], armL: [-.6, 0, .9], armR: [-.3, 0, -.3], foreR: [-.4, 0, 0], hold: [.5, 0, 0] } : { thighL: [-.5, 0, 0], shinL: [.6, 0, 0], thighR: [-.2, 0, 0], shinR: [.4, 0, 0], armL: [-.2, 0, 1], armR: [-.2, 0, -.7], hold: [.35, 0, 0] };
  else if (v > .5) P = over(rest, over(walkCycle(a.t, Math.min(1, v / 5)), { hold: [.75, 0, .1], armR: [.1, 0, .3], foreR: [-.55, 0, 0] }));
  else { const b = Math.sin(time * 1.6); P = over(rest, over(upright, { chest: [-.02 + b * .02, 0, 0], armL: [0, 0, -.42 - b * .02], head: [0, Math.sin(time * .5) * .12, 0], thighL: [0, 0, .06], thighR: [0, 0, -.03] })); rate = 9; }
  a.pose(P, dt, rate);
}

export function poseFoe(a, f, dt, time) {
  const moved = Math.hypot(f.x - (a.px ?? f.x), f.z - (a.pz ?? f.z)) / Math.max(dt, .001); a.px = f.x; a.pz = f.z; a.speed = (a.speed || 0) * .85 + moved * .15; a.t += dt * (2 + a.speed * 1.8);
  const windup = { sword: .55, bow: .8, brute: .95 }[f.kind]; let P, rate = 14;
  if (f.act) a.swing = .3; else a.swing = Math.max(0, (a.swing || 0) - dt);
  if (f.hp <= 0) { P = { lean: [-1.35, 0, 0], bob: .1, armL: [-.4, 0, .9], armR: [-.4, 0, -.9], thighL: [-.5, 0, 0], shinL: [.8, 0, 0] }; rate = 8; }
  else if (f.stun > 0) P = { lean: [-.18, 0, Math.sin(time * 9) * .06], head: [.4, 0, 0], armL: [.2, 0, -.2], armR: [.2, 0, .2], shinL: [.3, 0, 0], shinR: [.3, 0, 0], thighL: [-.25, 0, 0], thighR: [-.25, 0, 0], bob: -.06, hold: [1.7, 0, 0] };
  else if (f.kind === "bow") P = f.act ? { chest: [0, -.6, 0], armL: [-1.5, .55, .15], foreL: [0, 0, 0], armR: [-1.45, -.5, 0], foreR: [-1.9, .4, 0], thighL: [-.35, 0, 0], shinL: [.3, 0, 0], thighR: [.3, 0, 0], hold: [0, 0, 0] } : over(walkCycle(a.t, Math.min(1, a.speed / 3), .08), { armL: [-.5, 0, -.3], foreL: [-.6, 0, 0], armR: [0, 0, .4], hold: [.5, 0, 0] });
  else if (f.act) P = between({}, { chest: [-.25, -.4, 0], armR: [-2.7, 0, .2], foreR: [-.6, 0, 0], armL: f.kind === "brute" ? [-2.4, 0, -.2] : [-.5, 0, .2], foreL: [-.5, 0, 0], thighL: [-.55, 0, 0], shinL: [.6, 0, 0], thighR: [.2, 0, 0], hold: [-.7, 0, 0] }, f.act.t / windup * 1.4);
  else if (a.swing > .05) { P = { chest: [.45, .4, 0], armR: [-.8, 0, .1], foreR: [-.15, 0, 0], armL: [.3, 0, -.3], thighL: [-.9, 0, 0], shinL: [.9, 0, 0], thighR: [.45, 0, 0], bob: -.16, hold: [1.9, 0, 0] }; rate = 34; }
  else P = over(walkCycle(a.t, Math.min(1, a.speed / 3), .12), { armR: [-.6, 0, .25], foreR: [-.8, 0, 0], armL: [-.3, 0, -.3], hold: [.35, 0, .1] });
  a.pose(P, dt, rate);
}

export function poseBoss(a, b, dt, time, state) {
  const moved = Math.hypot(b.x - (a.px ?? b.x), b.z - (a.pz ?? b.z)) / Math.max(dt, .001); a.px = b.x; a.pz = b.z; a.speed = (a.speed || 0) * .9 + moved * .1;
  a.t += dt * (1.4 + a.speed * .55); let P, rate = 9; const low = { armR: [-.35, 0, .25], foreR: [-.6, 0, 0], armL: [0, 0, -.2], foreL: [-.4, 0, 0], hold: [.5, 0, .1] };
  if (b.act === "raised") { P = { lean: [-.25, 0, 0], armL: [-.3, 0, .55], armR: [-.3, 0, -.55], head: [-.25, 0, 0], thighL: [-.2, 0, 0], thighR: [.1, 0, 0], shinL: [.3, 0, 0], shinR: [.4, 0, 0], hold: [2.6, 0, 0] }; rate = 3; }
  else if (b.act === "last" || b.act === "down") { P = { bob: -1.15, lean: [.18, 0, 0], thighL: [-1.45, 0, .15], shinL: [1.5, 0, 0], thighR: [.05, 0, 0], shinR: [1.65, 0, 0], chest: [.35 + Math.sin(time * 3) * .05, 0, 0], head: [.35, Math.sin(time * 2) * .1, 0], armR: [-.5, 0, .1], armL: [-.6, 0, -.1], foreL: [-.5, 0, 0], hold: [1.6, 0, 0] }; rate = 10; }
  else if (b.act === "slam") P = { chest: [-.35, 0, 0], armR: [-1.75, 0, .1], armL: [-1.7, 0, -.1], foreR: [-1.15, 0, 0], foreL: [-1.1, 0, 0], head: [-.2, 0, 0], thighL: [-.9, 0, 0], shinL: [1.0, 0, 0], hold: [-.6, 0, 0] };
  else if (b.act === "volley") P = { chest: [0, .3, 0], armR: [-1.5, .3, .1], foreR: [-.1, 0, 0], armL: [-1.4, -.2, 0], foreL: [-1.2, 0, 0], hold: [1.5, 0, 0] };
  else if (b.act === "aim") P = { lean: [.35, 0, 0], bob: -.25, head: [-.15 + Math.sin(time * 26) * .03, 0, 0], thighL: [-.6 + Math.max(0, Math.sin(time * 9)) * -.5, 0, 0], shinL: [.9, 0, 0], thighR: [.3, 0, 0], shinR: [.5, 0, 0], armR: [.6, 0, .1], armL: [.5, 0, -.1], hold: [1.4, 0, 0] };
  else if (b.act === "charge") { a.t += dt * 5; P = over(walkCycle(a.t, 1, .5), { armR: [-1.2, 0, .1], foreR: [-.5, 0, 0], hold: [1.5, 0, 0], head: [.1, 0, 0] }); rate = 18; }
  else if (b.act === "rest" && b.t > .95 && a.last === "slam") { P = { chest: [.6, 0, 0], spine: [.3, 0, 0], armR: [-.7, 0, .1], armL: [-.7, 0, -.1], thighL: [-1, 0, 0], shinL: [1.1, 0, 0], thighR: [.4, 0, 0], shinR: [.7, 0, 0], bob: -.5, hold: [2, 0, 0] }; rate = 30; }
  else P = over(walkCycle(a.t, Math.min(.6, a.speed / 3), .06), low);
  if (b.act !== "rest") a.last = b.act;
  for (let i = 0; i < 6; i++) P["trunk" + i] = [Math.sin(time * 1.7 - i * .7) * .10 - (b.act === "slam" || b.act === "raised" ? .16 : 0), 0, Math.sin(time * 1.1 - i * .6) * .09];
  a.pose(P, dt, rate);
}
