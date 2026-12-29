/* Everything that stands still: courts, buildings, gardens, the river, the sky and the first light.
   The buildings come from assets/models/kit.glb, made by tools/make_kit.py. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

let seed = 77; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = (a, b) => a + rand() * (b - a);
export const HAZE = new THREE.Color(0xe9b9a6);
const clock = { value: 0 }, hero = { value: new THREE.Vector3(0, 0, 10) };            // hero: where he is on the screen, and how far
const NOISE = `float h3(vec3 p){ p = fract(p*.3183+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/* A matte painted surface. Whatever stands between the camera and him is thinned out, so he is never hidden. */
function painted(options, paint = "", sway = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: .92, ...options });
  m.onBeforeCompile = s => {
    s.uniforms.clock = clock; s.uniforms.hero = hero;
    s.vertexShader = "varying vec3 wp; varying vec3 wn; uniform float clock;\n" + s.vertexShader.replace("#include <project_vertex>", `
      vec4 q = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        q = instanceMatrix * q; wn = mat3(instanceMatrix) * normal;
      #else
        wn = normal;
      #endif
      wp = (modelMatrix * q).xyz;
      ${sway ? "float give = 1. - color.a; vec3 blow = vec3(sin(clock*1.3 + wp.x*.6 + wp.z*.4) + .4*sin(clock*3.1 + wp.y*2.), .3*sin(clock*2.3 + wp.x), .6*cos(clock*1.1 + wp.z*.5)) * give * .075; transformed += blow; wp += blow;" : ""}
      #include <project_vertex>`);
    s.fragmentShader = "varying vec3 wp; varying vec3 wn; uniform vec3 hero; uniform float heroScale;\n" + NOISE + "\n" + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      { float near = hero.z - 1.1 - vViewPosition.z, d = distance(gl_FragCoord.xy, hero.xy) / max(1., heroScale / hero.z);
        if (near > 0. && d < 1. && normalize(wn).y < .5) { float g = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))); if (g > smoothstep(.45, 1., d) * .9) discard; } }
      vec3 N = normalize(wn); float grain = n3(wp*1.1)*.6 + n3(wp*4.3)*.3 + n3(wp*17.)*.1; diffuseColor.a = 1.;
      ${paint}`);
    s.uniforms.heroScale = heroScale;
  };
  m.customProgramCacheKey = () => paint + sway;
  return m;
}
const heroScale = { value: 900 };

export async function buildWorld(scene, level) {
  const kit = {}; (await new GLTFLoader().loadAsync("assets/models/kit.glb")).scene.traverse(o => { if (o.isMesh) kit[o.name] = o.geometry; });
  const W = { lamps: [], gates: [], pillars: [], shrines: [], levers: [], rings: [] };
  const stone = painted({ vertexColors: true }, "diffuseColor.rgb *= .84 + .32*grain;"), plant = painted({ vertexColors: true, side: THREE.DoubleSide }, "diffuseColor.rgb *= .85 + .4*grain;", true);
  const gold = W.gold = new THREE.MeshStandardMaterial({ color: 0xd9a03f, roughness: .4, metalness: .5, emissive: 0x3a2205 });
  const PLANTS = new Set(["tree", "bush", "flowers", "creeper", "grass", "banner", "garland"]);

  // pieces are gathered first, then drawn together, a stretch of the level at a time
  const heaps = {}, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const put = (name, x, y, z, turn = 0, s = 1, tall = s) => { const k = `${name}|${Math.floor(-z / 36)}|${Math.abs(x) > 34 || z < -168 ? 1 : 0}`; (heaps[k] ||= []).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, turn), new THREE.Vector3(s, tall, s))); };

  // ---- the ground he walks on: inlaid floors, plain steps, moulded sides
  const slab = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g.toNonIndexed(); };
  const floors = [], walls = [], rims = level.solids.filter(s => ["court", "arena", "landing"].includes(s.kind));
  for (const s of level.solids) {
    if (s.kind === "pillar" || s.kind === "rail") continue;
    const h = s.top + 6; (s.kind === "step" ? walls : floors).push(slab(s.w, h, s.d, s.x, s.top - h / 2, s.z));
    if (s.kind === "step") walls.push(slab(s.w + .1, .07, .12, s.x, s.top - .035, s.z + s.d / 2 + .02));
    else for (const [y, o, t] of [[-.12, .16, .24], [-.42, .08, .14], [-2.0, .12, .2]]) walls.push(slab(s.w + o * 2, t, s.d + o * 2, s.x, s.top + y - .005, s.z));
  }
  const rects = rims.map(s => `vec4(${[s.x, s.z, s.w / 2, s.d / 2].map(v => v.toFixed(2)).join(",")})`);
  const court = painted({ color: 0xffffff }, `
    vec3 pale = vec3(.70,.49,.34), deep = vec3(.30,.165,.155), side = vec3(.58,.36,.25);
    if (N.y > .5) {
      vec4 R[${rects.length}]; ${rects.map((r, i) => `R[${i}] = ${r};`).join(" ")}
      vec3 c = pale; float edge = 9., inside = 0.; vec2 at = wp.xz;
      for (int i = 0; i < ${rects.length}; i++) { vec2 e = R[i].zw - abs(wp.xz - R[i].xy); if (min(e.x, e.y) > -.01) { edge = min(e.x, e.y); at = wp.xz - R[i].xy; inside = 1.; } }
      vec2 t = at / 1.5, id = floor(t), f = abs(fract(t) - .5); float line = smoothstep(.485, .497, max(f.x, f.y));
      float odd = mod(id.x + id.y, 2.); float each = h3(vec3(id, 3.));
      c = mix(pale, deep, odd * inside * .82); c *= .88 + .24*each;
      vec2 l = fract(t) - .5; float a = atan(l.y, l.x), r = length(l); float flower = smoothstep(.02, 0., r - .19 - .09*abs(cos(a*4.))) - smoothstep(.02, 0., r - .10 - .05*abs(cos(a*4.)));
      c = mix(c, odd > .5 ? vec3(.46,.27,.21) : vec3(.60,.38,.26), clamp(flower,0.,1.) * .55 * inside);
      if (inside > .5 && edge < 1.5) { float band = step(.35, edge) * step(edge, 1.15); c = mix(pale*.93, vec3(.46,.17,.13), band); float s = abs(abs(N.x) > .5 ? 0. : fract((abs(at.x) > abs(at.y) ? at.y : at.x) * 1.0) - .5); float dia = step(abs(edge - .75) * 1.25 + s, .30); c = mix(c, vec3(.80,.60,.36), dia * band); line = max(line * step(1.5, edge), smoothstep(.03, .0, min(abs(edge - .35), abs(edge - 1.15)))); }
      c = mix(c, c * .52, line * .8); float worn = n3(wp * .45); c = mix(c, vec3(.60,.43,.33), smoothstep(.52, .85, worn) * .45); c *= .80 + .38*grain;
      diffuseColor.rgb = c;
    } else { float y = wp.y * 1.6, row = floor(y), u = (abs(N.x) > .5 ? wp.z : wp.x) * .55 + mod(row, 2.) * .5; float j = max(smoothstep(.46, .5, abs(fract(y) - .5)), smoothstep(.485, .5, abs(fract(u) - .5))); diffuseColor.rgb = side * (.72 + .5*grain) * (.92 + .16*h3(vec3(floor(u), row, 1.))) * (1. - .35*j) * mix(.55, 1., smoothstep(-2.4, 1., wp.y)); }`);
  const plain = painted({ color: 0xffffff }, "diffuseColor.rgb = mix(vec3(.60,.39,.27), vec3(.74,.54,.38), step(.5, N.y)) * (.76 + .42*grain) * mix(.6, 1., smoothstep(-2.2, 1., wp.y));");
  const solid = (list, m) => { const o = new THREE.Mesh(mergeGeometries(list.map(g => { g.deleteAttribute("uv"); return g; })), m); o.castShadow = o.receiveShadow = true; scene.add(o); };
  solid(floors, court); solid(walls, plain);

  const lampAt = (x, y, z, post = true) => { put(post ? "lampPost" : "diya", x, y, z, 0, post ? 1.15 : 1.3); W.lamps.push({ x, y: y + (post ? 1.32 : .16), z }); };

  // ---- the edges of the courts: scalloped parapets, hedges in front of them, creepers behind
  for (const s of rims) for (const k of [-1, 1]) {
    const x = s.x + k * (s.w / 2 - .22), n = Math.floor(s.d / 2);
    for (let i = 0; i < n; i++) {
      const z = s.z - s.d / 2 + (i + .5) * s.d / n; put("parapet", x, s.top, z, -k * Math.PI / 2, s.d / n / 2, 1);
      if (rand() < .55) put("creeper", x + k * .32, s.top + .05, z, k * Math.PI / 2, 1.1);
      if (rand() < .5) put(rand() < .5 ? "flowers" : "bush", x - k * .72, s.top - .05, z + pick(-.4, .4), rand() * 6, pick(.55, .85)); else if (rand() < .5) put("grass", x - k * pick(.5, .9), s.top, z, rand() * 6, pick(.8, 1.3));
    }
    for (let z = s.z + s.d / 2 - 2; z > s.z - s.d / 2 + 1; z -= 7) lampAt(x - k * .62, s.top, z);
    if (s.kind !== "landing") { put("banner", x - k * .2, s.top, s.z + s.d / 2 - .5, k > 0 ? Math.PI : 0, 1.05); put("pots", x - k * 1.3, s.top, s.z - s.d / 2 + 2, rand() * 6, 1); }
  }
  for (const s of level.solids) {
    if (s.kind === "step" && s.top % .9 < .31) for (const k of [-1, 1]) lampAt(s.x + k * (s.w / 2 - .4), s.top, s.z, false);
    if (s.kind === "pier") for (const [a, b] of [[-1, -1], [1, 1], [-1, 1]]) { put("creeper", s.x + a * s.w * .28, s.top + .02, s.z + b * (s.d / 2 + .05), b > 0 ? 0 : Math.PI, 1.1); put("grass", s.x + a * (s.w / 2 - .4), s.top, s.z + b * (s.d / 2 - .4), 1, 1.3); }
  }

  // ---- the city on both banks: terraces, arcades, pavilions and trees, climbing away from the river
  const half = z => Math.max(...level.solids.filter(s => s.kind !== "rail" && Math.abs(s.z - z) < s.d / 2 + 4).map(s => Math.abs(s.x) + s.w / 2), 9);
  for (const k of [-1, 1]) {
    let z = 18, run = 0;
    while (z > -158) {
      const rise = Math.max(0, -z * .045), x0 = k * (half(z) + 6.5), face = -k * Math.PI / 2; let y = -1.7 + rise * .5; const kind = rand();
      put("terrace", x0, y, z, face); put("terrace", x0, y - 2.6, z, face); y += 2.6;
      if (rand() < .6) put("creeper", x0 - k * .4, y, z + pick(-1, 1), face, 1.6);
      if (run % 5 === 2) { put("chhatri", x0 + k * 1.9, y, z, 0, 1.05); put("jharokha", x0 - k * .3, y - 1.0, z - 4 + 2, face, .8); }
      else if (kind < .30) put("tree", x0 + k * pick(1.6, 2.4), y, z, rand() * 6, pick(.8, 1.05)); else put("parapet", x0 - k * .05, y, z - 1, face), put("parapet", x0 - k * .05, y, z + 1, face), rand() < .7 && put("flowers", x0 + k * .8, y, z, rand() * 6, 1.3);
      const x1 = x0 + k * 4.6; put("wallArch", x1, y, z, face, 1); if (run % 4 === 0) put("jharokha", x1 - k * .5, y + 2.1, z + 2, face, .95);
      if (run % 7 === 3) put("shikhara", x1 + k * 4.4, y + 2.4, z, 0, pick(.8, 1.0)); else if (run % 3 === 1) { put("wallArch", x1 + k * 2.6, y + 4.1, z, face); run % 2 && put("chhatri", x1 + k * 4.4, y + 7.9, z, 0, .9); } else if (rand() < .5) put("tree", x1 + k * 2.6, y + 3.4, z, rand() * 6, pick(.8, 1.1));
      if (rand() < .45) W.lamps.push({ x: x1 - k * .35, y: y + .95, z: z + 1, far: true }), put("diya", x1 - k * .35, y + .78, z + 1, 0, 1.3);
      z -= 4; run++;
    }
    for (let i = 0; i < 11; i++) { const zz = 0 - i * 21 - rand() * 8, x = k * pick(46, 92); put("shikhara", x, pick(-1, 7), zz, 0, pick(1.3, 2.3)); put("chhatri", k * pick(38, 60), pick(6, 10), zz - 9, 0, 2.4); }
  }
  // the great temple behind the last court, and mountains of haze beyond
  put("shikhara", 0, 8, -170, 0, 3.4); put("shikhara", -21, 6, -164, 0, 2); put("shikhara", 21, 6, -164, 0, 2);
  for (let i = -4; i <= 4; i++) if (Math.abs(i) > 0) put("wallArch", i * 4, 7.2, -145.5, 0); put("wallArch", 0, 7.2, -145.5, 0);
  put("nandi", 0, 7.2, -140.6, 0, 1.25); for (const k of [-1, 1]) { put("tree", k * 13.5, 7.2, -145, 1, 1.15); put("chhatri", k * 19.6, 6.2, -141, 0, 1.2); put("chhatri", k * 19.6, 6.2, -113, 0, 1.2); }
  W.boats = []; for (const [x, z, a] of [[-12.5, 3, .3], [13, -6, -.2], [-12, -45, .1], [12.6, -49, 2.9], [-12, -57, -.3]]) { const b = new THREE.Mesh(kit.boat, stone); b.position.set(x, level.waterY - .1, z); b.rotation.y = a; b.castShadow = true; scene.add(b); W.boats.push(b); }

  // ---- shrines
  for (const s of level.shrines.slice(1)) {
    const y = level.solids.filter(q => q.kind !== "pillar" && q.kind !== "rail" && Math.abs(s.x - q.x) < q.w / 2 && Math.abs(s.z - q.z) < q.d / 2).map(q => q.top)[0], g = new THREE.Group(), x = s.x + (s.x < 0 ? -1.6 : s.x > 0 ? 1.6 : 4);
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2730, roughness: .28 }), yoni = new THREE.Mesh(new THREE.CylinderGeometry(.52, .44, .15, 28), dark), linga = new THREE.Mesh(new THREE.CapsuleGeometry(.21, .42, 8, 20), dark); yoni.position.y = .68; linga.position.y = 1.0; g.add(yoni, linga);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.75, .035, 8, 56), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0 })); ring.rotation.x = Math.PI / 2; ring.position.y = .06; g.add(ring);
    g.position.set(x, y, s.z); yoni.castShadow = linga.castShadow = true; scene.add(g); W.shrines.push({ ring, x, y, z: s.z }); put("chhatri", x, y, s.z, .39, .86); put("garland", x, y + 2.3, s.z + 1.3, 0, .62);
    for (const a of [.6, 2.5]) lampAt(x + Math.cos(a) * 1.75, y, s.z + Math.sin(a) * 1.75, false);
  }

  // ---- gateways, with arcades running to the parapets
  const piece = (name, x, y, z) => { const o = new THREE.Mesh(kit[name], stone); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  level.gates.forEach((g, i) => {
    put("gateway", 0, g.y, g.z); const run = g.w / 2 - 3.1, n = Math.max(1, Math.round(run / 4));
    for (const k of [-1, 1]) for (let j = 0; j < n; j++) { const w = run / n; const x = k * (3.1 + (j + .5) * w), m = `wallArch|${Math.floor(-g.z / 36)}|0`; (heaps[m] ||= []).push(new THREE.Matrix4().compose(new THREE.Vector3(x, g.y, g.z), new THREE.Quaternion(), new THREE.Vector3(w / 4, .86, .9))); if (!j) put("flowers", x, g.y, g.z + 1.1, 1, .9); }
    for (const k of [-1, 1]) put("garland", k * .85, g.y + 3.55, g.z + .78, 0, .8);
    W.gates.push(i === level.rings.gate ? new THREE.Group() : piece("doors", 0, g.y, g.z));
  });
  for (const p of level.pillars) { const o = new THREE.Group(); const a = new THREE.Mesh(kit.greatPillar, stone), b = new THREE.Mesh(kit.brokenPillar, stone); for (const q of [a, b]) { q.castShadow = q.receiveShadow = true; o.add(q); } o.position.set(p.x, 7.2, p.z); scene.add(o); W.pillars.push(o); }

  // ---- the three rings: one round painted door, standing in the arch
  const R = level.rings, disc = new THREE.Group(), art = new THREE.TextureLoader().load("assets/textures/rings.jpg"); art.colorSpace = THREE.SRGBColorSpace; art.anisotropy = 8; disc.position.set(R.x, 4.2 + 2.05, -69.75); disc.scale.setScalar(2.05);
  [[.66, 1], [.33, .66], [0, .33]].forEach(([a, b], i) => {
    const g = a ? new THREE.RingGeometry(a, b, 72, 1) : new THREE.CircleGeometry(b, 48), p = g.attributes.position, u = g.attributes.uv; for (let k = 0; k < u.count; k++) u.setXY(k, .5 + p.getX(k) * .47, .5 + p.getY(k) * .47);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: art, roughness: .6, emissive: 0xffffff, emissiveMap: art, emissiveIntensity: .45 })); m.position.z = .05 * i; disc.add(m); W.rings.push(m);
    const e = new THREE.Mesh(new THREE.TorusGeometry(b, i ? .016 : .05, 10, 72), gold); e.position.z = .05 * i; disc.add(e);
  });
  const back = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .12, 48), plain); back.rotation.x = Math.PI / 2; back.position.z = -.08; disc.add(back); disc.traverse(o => { o.castShadow = true; }); scene.add(disc); W.disc = disc;
  R.levers.forEach(l => { const o = new THREE.Group(), a = new THREE.Mesh(new THREE.TorusGeometry(.42, .055, 10, 32), gold); a.rotation.x = Math.PI / 2; a.position.y = 1.36; o.add(a); for (const t of [0, 1, 2]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .84), gold); c.rotation.set(Math.PI / 2, 0, t * Math.PI / 3); c.position.y = 1.36; o.add(c); } o.position.set(l.x, 4.2, l.z); scene.add(o); W.levers.push(o); put("lampPost", l.x, 4.2, l.z, 0, 1.25); });

  for (const [k, list] of Object.entries(heaps)) {
    const [name, , far] = k.split("|"); if (!kit[name]) { console.warn("no piece called", name); continue; }
    const o = new THREE.InstancedMesh(kit[name], PLANTS.has(name) ? plant : stone, list.length); list.forEach((m, i) => o.setMatrixAt(i, m)); o.computeBoundingSphere(); o.castShadow = far === "0" && name !== "grass"; o.receiveShadow = far === "0"; scene.add(o);
  }

  // ---- small flames
  W.flames = new THREE.InstancedMesh(new THREE.SphereGeometry(.05, 8, 8).scale(1, 2.1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, .6) }), W.lamps.length); W.flames.frustumCulled = false;
  const c = document.createElement("canvas"); c.width = c.height = 64; const q = c.getContext("2d"), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "#fff"); gr.addColorStop(.25, "#ffffff66"); gr.addColorStop(1, "#fff0"); q.fillStyle = gr; q.fillRect(0, 0, 64, 64); W.dot = new THREE.CanvasTexture(c);
  const gp = new THREE.BufferGeometry(); gp.setAttribute("position", new THREE.Float32BufferAttribute(W.lamps.flatMap(l => [l.x, l.y + .1, l.z]), 3));
  scene.add(W.flames, new THREE.Points(gp, new THREE.PointsMaterial({ map: W.dot, color: 0xff9a4a, size: 1.1, transparent: true, opacity: .34, depthWrite: false, blending: THREE.AdditiveBlending })));
  W.near = Array.from({ length: 3 }, () => { const l = new THREE.PointLight(0xff9a4a, 0, 7, 1.8); scene.add(l); return l; });

  // ---- the river at first light
  W.water = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), new THREE.ShaderMaterial({ uniforms: { t: clock, haze: { value: HAZE } },
    vertexShader: "varying vec3 w; varying float d; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; vec4 v = viewMatrix * p; d = -v.z; gl_Position = projectionMatrix * v; }",
    fragmentShader: `uniform float t; uniform vec3 haze; varying vec3 w; varying float d; ${NOISE}
      void main(){ vec2 p = w.xz; float a = n3(vec3(p.x*.55, p.y*1.5 + t*.35, t*.25)), b = n3(vec3(p.x*1.7 - t*.2, p.y*4.2, t*.4)); float r = a*.65 + b*.35;
        vec3 V = normalize(cameraPosition - w); float fres = pow(1. - max(V.y, 0.), 2.2); vec3 deep = vec3(.085,.18,.20), sky = vec3(.78,.50,.44);
        vec3 c = mix(deep, sky, clamp(fres*.95 + (r-.5)*.55, 0., 1.)); c += vec3(1.,.72,.45) * smoothstep(.70,.80,r) * .35;
        gl_FragColor = vec4(mix(c, haze, smoothstep(18., 105., d)), 1.);
        #include <colorspace_fragment>
      }` }));
  W.water.rotation.x = -Math.PI / 2; W.water.position.set(0, level.waterY, -70); scene.add(W.water);

  // ---- the sky: haze at the horizon, soft cloud, and the thin moon still up
  W.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 40, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { t: clock, haze: { value: HAZE } }, vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: `uniform float t; uniform vec3 haze; varying vec3 p; ${NOISE}
      void main(){ vec3 d = normalize(p); float h = d.y; vec3 c = mix(haze, vec3(.80,.52,.52), smoothstep(.02,.22,h)); c = mix(c, vec3(.36,.36,.56), smoothstep(.16,.62,h));
        float s = exp(-8.*distance(d, normalize(vec3(-.62,.10,-.8)))); c += vec3(1.,.62,.30)*s*.75;
        vec3 q = vec3(d.x*3.4, h*13., d.z*3.4) + vec3(t*.012,0.,0.); float f = n3(q)*.5 + n3(q*2.1)*.3 + n3(q*4.3)*.2; c = mix(c, vec3(1.,.76,.62), smoothstep(.50,.78,f) * smoothstep(.03,.16,h) * .55);
        vec3 m = normalize(vec3(.20,.34,-.92)); float disc = smoothstep(.0325,.031,distance(d,m)) * smoothstep(.0305,.033,distance(d, normalize(m + vec3(.013,.010,0.)))); c += vec3(1.,.93,.80)*disc*1.3;
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }` })); scene.add(W.sky);
  scene.fog = new THREE.Fog(HAZE, 17, 118); scene.background = HAZE;
  // drifting mist low over the water
  W.mist = Array.from({ length: 22 }, (_, i) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: W.dot, color: 0xffd9c6, transparent: true, opacity: .17, depthWrite: false, fog: false })); m.position.set((i % 2 ? 1 : -1) * pick(10, 30), pick(-1, 3), -i * 8); m.scale.set(pick(18, 32), pick(5, 9), 1); m.userData.x = m.position.x; scene.add(m); return m; });
  scene.add(new THREE.HemisphereLight(0xf2cfd8, 0x8f6a6e, 1.55));
  W.moon = new THREE.DirectionalLight(0xffc48e, 3.5); W.moon.castShadow = true; W.moon.shadow.mapSize.set(2048, 2048); W.moon.shadow.bias = -.0004; W.moon.shadow.normalBias = .05; W.moon.shadow.radius = 5;
  Object.assign(W.moon.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 1, far: 90 }); scene.add(W.moon, W.moon.target);
  return W;
}

const M = new THREE.Matrix4(), P = new THREE.Vector3(), SIZE = new THREE.Vector2();
export function updateWorld(W, game, p, time, dt, camera, renderer, hide) {
  clock.value = time; W.sky.position.copy(camera.position);
  renderer.getDrawingBufferSize(SIZE); P.set(p.x, p.y + 1, p.z).applyMatrix4(camera.matrixWorldInverse); const away = -P.z; P.applyMatrix4(camera.projectionMatrix); hero.value.set((P.x * .5 + .5) * SIZE.x, (P.y * .5 + .5) * SIZE.y, hide ? away : 0); heroScale.value = SIZE.y * 3.1;
  const snap = v => Math.round(v * 4) / 4; W.moon.target.position.set(snap(p.x), snap(p.y), snap(p.z - 5)); W.moon.position.copy(W.moon.target.position).add(P.set(-24, 24, -9));
  W.lamps.forEach((l, i) => { const f = 1 + .18 * Math.sin(time * 9 + i * 1.7) + .08 * Math.sin(time * 23 + i); M.makeScale(1, f, 1).setPosition(l.x, l.y + .06 * f, l.z); W.flames.setMatrixAt(i, M); }); W.flames.instanceMatrix.needsUpdate = true;
  const near = W.lamps.filter(l => !l.far && Math.abs(l.z - p.z) < 14).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  W.near.forEach((o, i) => { const l = near[i]; if (!l) { o.intensity = 0; return; } if (o.lamp !== l) { o.lamp = l; o.intensity = 0; o.position.set(l.x, l.y + .4, l.z); } o.intensity += (4 + Math.sin(time * 8 + i * 2) - o.intensity) * Math.min(1, dt * 5); });
  W.gates.forEach((o, i) => { const g = game.level.gates[i], y = g.y - (g.open ? 4.3 : 0); o.position.y += (y - o.position.y) * Math.min(1, dt * 2.2); });
  W.pillars.forEach((o, i) => { const b = game.level.pillars[i].broken; o.children[0].visible = !b; o.children[1].visible = b; });
  W.shrines.forEach((s, i) => { const on = game.shrine > i; s.ring.material.opacity += ((on ? .7 + .2 * Math.sin(time * 2) : 0) - s.ring.material.opacity) * Math.min(1, dt * 3); });
  W.rings.forEach((m, i) => { const want = game.level.rings.turn[i] * Math.PI / 4, g = Math.atan2(Math.sin(want - m.rotation.z), Math.cos(want - m.rotation.z)); m.rotation.z += g * Math.min(1, dt * 7); W.levers[i].rotation.y = m.rotation.z * 1.5; m.material.emissiveIntensity += ((game.ringsDone ? .9 : .45) - m.material.emissiveIntensity) * dt * 2; });
  W.disc.position.y += ((game.ringsDone && game.level.gates[1].open ? 1.6 : 6.25) - W.disc.position.y) * Math.min(1, dt * .9);
  W.boats.forEach((b, i) => { b.position.y = game.level.waterY - .1 + Math.sin(time * .9 + i) * .05; b.rotation.z = Math.sin(time * .7 + i * 2) * .03; });
  W.mist.forEach((m, i) => { m.position.x = m.userData.x + Math.sin(time * .05 + i) * 5; });
}
