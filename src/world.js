/* Everything that stands still: stone, water, shrines, lamps, the far city and the light. */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const rand = (s => () => (s = s * 16807 % 2147483647) / 2147483647)(77);
const loader = new THREE.TextureLoader();
export const picture = (name, repeat = true) => {
  const t = loader.load(`assets/textures/${name}.jpg`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
};

export function buildWorld(scene, level) {
  const W = { lamps: [], gates: [], pillars: [], shrines: [], levers: [], rings: [] };
  const floorMap = picture("floor"), wallMap = picture("wall");
  const floor = new THREE.MeshStandardMaterial({ map: floorMap, roughness: .82 }), wall = new THREE.MeshStandardMaterial({ map: wallMap, roughness: .95 });
  const gold = W.gold = new THREE.MeshStandardMaterial({ color: 0xd9a03f, roughness: .35, metalness: .55, emissive: 0x3a2205 });
  const flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.4, .7) });
  const far = new THREE.MeshStandardMaterial({ map: wallMap, roughness: 1, color: 0xc9bfe0, emissive: 0x8a7ab8, emissiveMap: wallMap, emissiveIntensity: .3 });

  // a box whose stone keeps one size however big the box is
  const block = (w, h, d, x, y, z, size = 5) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal, p = g.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      const X = p.getX(i) + x, Y = p.getY(i) + y, Z = p.getZ(i) + z;
      if (Math.abs(n.getY(i)) > .5) uv.setXY(i, X / size, -Z / size); else uv.setXY(i, (Math.abs(n.getX(i)) > .5 ? Z : X) / size, Y / size);
    }
    g.translate(x, y, z); return g;
  };
  const tops = [], sides = [], farBits = [], golden = [], split = g => {                      // floors get the paving, walls the carving
    const flat = g.index ? g.toNonIndexed() : g, n = flat.attributes.normal, pick = up => {
      const keep = []; for (let i = 0; i < n.count; i += 3) if ((n.getY(i) > .5) === up) keep.push(i, i + 1, i + 2);
      const o = new THREE.BufferGeometry();
      for (const [k, s] of [["position", 3], ["normal", 3], ["uv", 2]]) { const a = flat.attributes[k], b = new Float32Array(keep.length * s); keep.forEach((v, j) => { for (let c = 0; c < s; c++) b[j * s + c] = a.array[v * s + c]; }); o.setAttribute(k, new THREE.BufferAttribute(b, s)); }
      return o;
    };
    tops.push(pick(true)); sides.push(pick(false));
  };
  for (const s of level.solids) {
    if (s.kind === "pillar") continue;
    const h = s.top + 5; split(block(s.w, h, s.d, s.x, s.top - h / 2, s.z));
    if (["court", "arena", "landing", "pier"].includes(s.kind)) {                              // a raised kerb and a gold line
      const e = .14, lip = (w, d, x, z) => sides.push(block(w, .5, d, x, s.top - .27, z, 2.5).toNonIndexed());
      lip(s.w + e * 2, e, s.x, s.z + s.d / 2 + e / 2); lip(e, s.d, s.x - s.w / 2 - e / 2, s.z); lip(e, s.d, s.x + s.w / 2 + e / 2, s.z);
    }
  }

  // shrines: a plinth, four pillars, a curved spire and a gold pot on top
  const spire = (r, h) => { const p = []; for (let i = 0; i <= 14; i++) { const t = i / 14; p.push(new THREE.Vector2(r * Math.cos(t * 1.38) ** .8 * (1 + .05 * (i % 2)) + .02, h * t)); } const g = new THREE.LatheGeometry(p, 12); const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 4, u.getY(i) * h / 4); return g; };
  const temple = (list, x, y, z, s, tall = 1) => {
    const put = g => list.push((g.index ? g.toNonIndexed() : g)), cyl = (r, h, px, py, pz) => { const g = new THREE.CylinderGeometry(r * .85, r, h, 8); g.translate(px, py, pz); return g; };
    put(block(3 * s, .6 * s, 3 * s, x, y + .3 * s, z));
    for (const a of [-1, 1]) for (const b of [-1, 1]) put(cyl(.2 * s, 2.2 * s, x + a * 1.1 * s, y + 1.7 * s, z + b * 1.1 * s));
    put(block(1.6 * s, 2.1 * s, 1.6 * s, x, y + 1.65 * s, z)); put(block(3.1 * s, .35 * s, 3.1 * s, x, y + 2.95 * s, z));
    const g = spire(1.35 * s, 3.4 * s * tall); g.translate(x, y + 3.1 * s, z); put(g);
    const k = new THREE.SphereGeometry(.2 * s, 10, 8); k.translate(x, y + (3.2 + 3.4 * tall) * s, z); golden.push(k);
  };
  for (let z = 6; z > -150; z -= 9.5) for (const side of [-1, 1]) {                              // the ghats climbing on both sides
    const half = Math.max(...level.solids.filter(s => Math.abs(s.z - z) < s.d / 2 + 5).map(s => s.w / 2), 8), rise = Math.max(0, -z * .055);
    const x = side * (half + 7 + rand() * 3);
    for (let i = 0; i < 5; i++) farBits.push(block(5 + rand() * 2, 9, 9.4, x + side * i * 4.6, -4.5 + rise * .4 + i * 1.5, z, 6).toNonIndexed());
    const n = 1 + (rand() * 4 | 0); temple(farBits, x + side * n * 4.6, rise * .4 + n * 1.5, z + rand() * 3, 1.1 + rand() * .9, 1 + rand() * .7);
    for (let i = 0; i < 4; i++) W.lamps.push({ x: x + side * i * 4.6 - side * 1.6, y: .25 + rise * .4 + i * 1.5, z: z - 4 + rand() * 8, far: true });
  }
  temple(farBits, 0, 7, -164, 6, 1.5); temple(farBits, -24, 5, -158, 3.6, 1.2); temple(farBits, 24, 5, -158, 3.6, 1.2);

  const lampAt = (x, y, z, post = true) => {
    if (post) { const g = new THREE.CylinderGeometry(.16, .26, .9, 8); g.translate(x, y + .45, z); sides.push(g.toNonIndexed()); }
    const c = new THREE.SphereGeometry(.24, 12, 6, 0, 7, Math.PI / 2, Math.PI / 2); c.scale(1, .7, 1); c.translate(x, y + (post ? 1.06 : .17), z); golden.push(c);
    W.lamps.push({ x, y: y + (post ? 1.16 : .27), z });
  };
  for (const s of level.solids) {
    if (s.kind === "court" || s.kind === "arena" || s.kind === "landing") for (let z = s.z + s.d / 2 - 1; z > s.z - s.d / 2; z -= 5.5) for (const k of [-1, 1]) lampAt(s.x + k * (s.w / 2 - .45), s.top, z);
    if (s.kind === "step" && s.top % .9 < .31) for (const k of [-1, 1]) lampAt(s.x + k * (s.w / 2 - .5), s.top, s.z, false);
    if (s.kind === "pier") for (const k of [-1, 1]) lampAt(s.x + k * (s.w / 2 - .35), s.top, s.z - s.d / 2 + .4, false);
  }

  for (const s of level.shrines.slice(1)) {                                                     // where he wakes: a linga under a small roof of light
    const y = level.solids.filter(q => q.kind !== "pillar" && Math.abs(s.x - q.x) < q.w / 2 && Math.abs(s.z - q.z) < q.d / 2).map(q => q.top)[0], g = new THREE.Group(), x = s.x + (s.x < 0 ? -1.6 : s.x > 0 ? 1.6 : 4);
    const dark = new THREE.MeshStandardMaterial({ color: 0x23232c, roughness: .25 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.75, .95, .5, 20), wall), yoni = new THREE.Mesh(new THREE.CylinderGeometry(.55, .5, .16, 24), dark), linga = new THREE.Mesh(new THREE.CapsuleGeometry(.24, .5, 8, 18), dark);
    base.position.y = .25; yoni.position.y = .58; linga.position.y = .95; g.add(base, yoni, linga);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, .04, 8, 48), new THREE.MeshBasicMaterial({ color: 0x6fc8ff, transparent: true, opacity: 0 })); ring.rotation.x = Math.PI / 2; ring.position.y = .05; g.add(ring);
    g.position.set(x, y, s.z); g.traverse(o => { o.castShadow = o.receiveShadow = true; }); scene.add(g); W.shrines.push({ ring, x, y, z: s.z });
    for (const a of [.6, 2.5, 4.2]) lampAt(x + Math.cos(a) * 1.15, y, s.z + Math.sin(a) * 1.15, false);
  }

  const add = (list, m, shadow = true) => { const o = new THREE.Mesh(mergeGeometries(list.map(g => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (!["position", "normal", "uv"].includes(k)) q.deleteAttribute(k); return q; })), m); o.castShadow = shadow; o.receiveShadow = true; scene.add(o); return o; };
  add(tops, floor); add(sides, wall); add(farBits, far, false); add(golden, gold);

  for (const g of level.gates) {                                                               // bronze doors that sink into the floor
    const o = new THREE.Group();
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(g.w, 3.6, .3), new THREE.MeshStandardMaterial({ map: wallMap, color: 0xe0a050, metalness: .35, roughness: .5, emissive: 0xb06a28, emissiveMap: wallMap, emissiveIntensity: .35 }));
    leaf.material.map = leaf.material.emissiveMap = wallMap.clone(); leaf.material.map.repeat.set(g.w / 4, .9); leaf.position.y = 1.8; o.add(leaf);
    for (let i = 0; i <= g.w / 2.2; i++) { const s = new THREE.Mesh(new THREE.ConeGeometry(.16, .6, 8), gold); s.position.set(-g.w / 2 + i * 2.2, 3.85, 0); o.add(s); }
    o.position.set(0, g.y, g.z); o.traverse(q => { q.castShadow = q.receiveShadow = true; }); scene.add(o); W.gates.push(o);
  }
  for (const p of level.pillars) {
    const o = new THREE.Group(), shaft = new THREE.Mesh(new THREE.CylinderGeometry(.85, 1, 4.2, 12), wall), foot = new THREE.Mesh(block(2.3, .5, 2.3, 0, .25, 0, 2.5), wall), head = new THREE.Mesh(block(2.4, .55, 2.4, 0, 4.9, 0, 2.5), wall), top = new THREE.Mesh(spire(.9, 1.3), wall), band = new THREE.Mesh(new THREE.TorusGeometry(.95, .08, 8, 24), gold);
    shaft.position.y = 2.6; top.position.y = 5.15; band.rotation.x = Math.PI / 2; band.position.y = 3.6; o.add(shaft, foot, head, top, band);
    o.position.set(p.x, 7.2, p.z); o.traverse(q => { q.castShadow = q.receiveShadow = true; }); scene.add(o); W.pillars.push(o);
  }

  // the three rings, set upright behind the levers so the picture faces the player
  const R = level.rings, disc = new THREE.Group(), art = picture("rings", false); disc.position.set(R.x, 4.2 + 3.1, -70.1); disc.scale.setScalar(2.7);
  [[.66, 1], [.33, .66], [0, .33]].forEach(([a, b], i) => {
    const g = a ? new THREE.RingGeometry(a, b, 64, 1) : new THREE.CircleGeometry(b, 48), p = g.attributes.position, u = g.attributes.uv;
    for (let k = 0; k < u.count; k++) u.setXY(k, .5 + p.getX(k) * .47, .5 + p.getY(k) * .47);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: art, roughness: .7, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: .35 })); m.position.z = .06 * i; disc.add(m); W.rings.push(m);
    const e = new THREE.Mesh(new THREE.TorusGeometry(b, .014, 8, 64), gold); e.position.z = .06 * i; disc.add(e);
  });
  scene.add(disc); W.disc = disc;
  R.levers.forEach(l => {
    const o = new THREE.Group(), a = new THREE.Mesh(new THREE.CylinderGeometry(.42, .55, 1, 8), wall), b = new THREE.Mesh(new THREE.TorusGeometry(.38, .07, 8, 24), gold), c = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 1.1), gold);
    a.position.y = .5; b.rotation.x = Math.PI / 2; b.position.y = 1.12; c.rotation.z = Math.PI / 2; c.position.y = 1.12; o.add(a, b, c); o.position.set(l.x, 4.2, l.z); scene.add(o); o.traverse(q => { q.castShadow = true; }); W.levers.push(o);
  });

  // lamps: one mesh for every flame, one for every glow, and a few real lights that go to the nearest
  W.flames = new THREE.InstancedMesh(new THREE.SphereGeometry(.09, 8, 8).scale(1, 2, 1), flame, W.lamps.length);
  const c = document.createElement("canvas"); c.width = c.height = 64; const q = c.getContext("2d"), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "#fff"); gr.addColorStop(.25, "#ffffff66"); gr.addColorStop(1, "#fff0"); q.fillStyle = gr; q.fillRect(0, 0, 64, 64);
  W.dot = new THREE.CanvasTexture(c);
  const gp = new THREE.BufferGeometry(); gp.setAttribute("position", new THREE.Float32BufferAttribute(W.lamps.flatMap(l => [l.x, l.y + .1, l.z]), 3));
  scene.add(W.flames, new THREE.Points(gp, new THREE.PointsMaterial({ map: W.dot, color: 0xff8a2e, size: 2.6, transparent: true, opacity: .42, depthWrite: false, blending: THREE.AdditiveBlending })));
  W.near = Array.from({ length: 5 }, () => { const l = new THREE.PointLight(0xff8d3a, 0, 11, 1.6); scene.add(l); return l; });

  // the river
  W.water = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, fog: { value: new THREE.Color(0x1a2150) } }, 
    vertexShader: "varying vec3 w; varying float d; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; vec4 v = viewMatrix * p; d = -v.z; gl_Position = projectionMatrix * v; }",
    fragmentShader: `uniform float t; uniform vec3 fog; varying vec3 w; varying float d;
      float n(vec2 p){ return sin(p.x*1.7+t*.7+sin(p.y*1.1+t*.4))*sin(p.y*2.3-t*.5+sin(p.x*.9)); }
      void main(){ float a = n(w.xz*.9)+.5*n(w.zx*2.3+4.); vec3 c = mix(vec3(.006,.018,.050), vec3(.014,.055,.095), .5+.35*a);
        float moon = smoothstep(.62,1.25,a) * exp(-abs(w.x)*.05); c += vec3(.55,.6,.62)*moon*.16; c += vec3(.9,.35,.08)*smoothstep(.8,1.3,n(w.xz*vec2(3.,.7)))*.18;
        gl_FragColor = vec4(mix(c, fog*.35, smoothstep(30.,110.,d)), 1.);
        #include <colorspace_fragment>
      }` }));
  W.water.rotation.x = -Math.PI / 2; W.water.position.set(0, level.waterY, -70); scene.add(W.water);

  // sky: the painted night, always the same distance away
  const sky = picture("sky", false); W.sky = new THREE.Mesh(new THREE.CylinderGeometry(150, 150, 140, 40, 1, true, Math.PI - 1.35, 2.7), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false }));
  sky.wrapS = THREE.MirroredRepeatWrapping; sky.repeat.x = -1.75; sky.offset.x = 1.375; scene.add(W.sky);
  scene.fog = new THREE.Fog(0x1a2150, 26, 120); scene.background = new THREE.Color(0x10153a);
  scene.add(new THREE.HemisphereLight(0x8fa0ec, 0x6a4550, 1.7));
  W.moon = new THREE.DirectionalLight(0xc4d2ff, 2.3); W.moon.castShadow = true; W.moon.shadow.mapSize.set(2048, 2048); W.moon.shadow.bias = -.0004; W.moon.shadow.normalBias = .04;
  Object.assign(W.moon.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 80 }); scene.add(W.moon, W.moon.target);
  return W;
}

const M = new THREE.Matrix4();
export function updateWorld(W, game, p, time, dt) {
  W.water.material.uniforms.t.value = time;
  W.sky.position.set(p.x * .9, 30 + p.y * .6, p.z);
  W.moon.position.set(p.x - 13, p.y + 26, p.z - 13); W.moon.target.position.set(p.x, p.y, p.z - 3);
  W.lamps.forEach((l, i) => { const f = 1 + .22 * Math.sin(time * 9 + i * 1.7) + .1 * Math.sin(time * 23 + i); M.makeScale(1, f, 1).setPosition(l.x, l.y + .1 * f, l.z); W.flames.setMatrixAt(i, M); }); W.flames.instanceMatrix.needsUpdate = true;
  const near = W.lamps.filter(l => !l.far && Math.abs(l.z - p.z) < 16).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  W.near.forEach((o, i) => { const l = near[i]; if (!l) { o.intensity = 0; return; } if (o.lamp !== l) { o.lamp = l; o.intensity = 0; o.position.set(l.x, l.y + .5, l.z); } const want = 16 + 3 * Math.sin(time * 8 + i * 2); o.intensity += (want - o.intensity) * Math.min(1, dt * 5); });
  W.gates.forEach((o, i) => { const g = game.level.gates[i], y = g.y - (g.open ? 4.6 : 0); o.position.y += (y - o.position.y) * Math.min(1, dt * 2.2); });
  W.pillars.forEach((o, i) => { const b = game.level.pillars[i].broken; o.children.forEach((c, k) => { if (k !== 1) c.visible = !b; }); });
  W.shrines.forEach((s, i) => { const on = game.shrine > i; s.ring.material.opacity += ((on ? .75 + .2 * Math.sin(time * 2) : 0) - s.ring.material.opacity) * Math.min(1, dt * 3); });
  W.rings.forEach((m, i) => { const want = game.level.rings.turn[i] * Math.PI / 4; const g = Math.atan2(Math.sin(want - m.rotation.z), Math.cos(want - m.rotation.z)); m.rotation.z += g * Math.min(1, dt * 7); m.material.emissiveIntensity += ((game.ringsDone ? .95 : .35) - m.material.emissiveIntensity) * dt * 2; });
  W.disc.position.y += ((game.ringsDone && game.level.gates[1].open ? 10.4 : 7.3) - W.disc.position.y) * Math.min(1, dt * 1.2);
}
