/* Everything that stands still, and the light. The evening passes as he climbs: sunset at the river,
   dusk in the gardens, blue hour in the bell court, midnight in the temple court (MOODS below).
   The buildings and trees come from assets/models/kit.glb (tools/make_kit.py), the statues from tools/lift_statue.py. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

let seed = 77; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647, pick = (a, b) => a + rand() * (b - a);
const C = h => new THREE.Color(h), D = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
/* at: how far along he is (z). glow: what the air takes from the sun or moon. night: which painted sky. yaw, dist, high, up: the camera. */
export const MOODS = [
  { at: 4,    haze: C(0xd98a78), glow: C(0xff9d5c), sun: C(0xffa262), power: 4.6, dir: D(-.62, .36, -.70), top: C(0xd79ab0), low: C(0x6a3a3a), fill: 1.15, night: 0,   fog: [20, 150], torch: .75, yaw: .50,  dist: 14.5, high: 4.6, up: 2.2 },
  { at: -26,  haze: C(0xc9746c), glow: C(0xff8a50), sun: C(0xff8c48), power: 5.0, dir: D(-.60, .40, -.70), top: C(0xc98aa8), low: C(0x5e3440), fill: 1.1,  night: 0,   fog: [20, 140], torch: 1.0, yaw: .42,  dist: 15,   high: 6.0, up: 1.6 },
  { at: -46,  haze: C(0xc9708a), glow: C(0xff8a6a), sun: C(0xff7f6a), power: 4.2, dir: D(.45, .42, -.75),  top: C(0xb58ac8), low: C(0x4d3350), fill: 1.15, night: .05, fog: [18, 130], torch: 1.2, yaw: -.42, dist: 15,   high: 5.6, up: 1.4 },
  { at: -64,  haze: C(0x85558c), glow: C(0xd9709a), sun: C(0xf08aa8), power: 3.0, dir: D(-.55, .55, -.62), top: C(0x9a86d8), low: C(0x3c2c50), fill: 1.1,  night: .25, fog: [18, 120], torch: 1.7, yaw: .38,  dist: 14,   high: 5.6, up: 1.4 },
  { at: -91,  haze: C(0x3f4a86), glow: C(0x7f86d0), sun: C(0xa9b2ff), power: 2.6, dir: D(.50, .62, -.60),  top: C(0x7f94e8), low: C(0x2a2648), fill: 1.15, night: .75, fog: [18, 115], torch: 2.2, yaw: -.34, dist: 15,   high: 6.6, up: 1.4 },
  { at: -114, haze: C(0x1d4f6c), glow: C(0x6fc0dc), sun: C(0xb4dcff), power: 3.4, dir: D(.28, .66, -.70),  top: C(0x6fa6e0), low: C(0x16283e), fill: 1.25, night: 1,   fog: [20, 125], torch: 2.3, yaw: 0,    dist: 17,   high: 7.6, up: 1.8 },
];
export const mood = structuredCloneMood(MOODS[0]);
function structuredCloneMood(m) { const o = {}; for (const [k, v] of Object.entries(m)) o[k] = v.clone ? v.clone() : Array.isArray(v) ? [...v] : v; return o; }
function setMood(z) {
  let i = MOODS.findIndex(m => m.at < z); if (i < 0) i = MOODS.length; const a = MOODS[Math.max(0, i - 1)], b = MOODS[Math.min(i, MOODS.length - 1)]; let t = a === b ? 0 : (a.at - z) / (a.at - b.at); t = t * t * (3 - 2 * t);
  for (const k in a) { const v = a[k], w = b[k]; if (v.isColor) mood[k].lerpColors(v, w, t); else if (v.isVector3) mood[k].lerpVectors(v, w, t).normalize(); else if (Array.isArray(v)) mood[k] = v.map((x, j) => x + (w[j] - x) * t); else mood[k] = v + (w - v) * t; }
}

const TORCHES = 12, U = { clock: { value: 0 }, hero: { value: new THREE.Vector3(0, 0, 10) }, heroAt: { value: new THREE.Vector3() }, heroScale: { value: 900 }, haze: { value: mood.haze }, glow: { value: mood.glow }, sunDir: { value: mood.dir }, sunCol: { value: mood.sun }, fogR: { value: new THREE.Vector2(20, 140) },
  night: { value: 0 }, T: { value: Array.from({ length: TORCHES }, () => new THREE.Vector4(0, -99, 0, 0)) }, torchPower: { value: 1 }, dusk: { value: null }, dark: { value: null }, ...Object.fromEntries(["stone", "paving", "cliff", "bark", "plaster"].map(n => [n + "T", { value: null }])) };
const TRI = `vec3 tri(sampler2D t, vec3 p, vec3 n){ vec3 b = pow(abs(n), vec3(4.)); b /= b.x + b.y + b.z; return texture2D(t, p.zy).rgb*b.x + texture2D(t, p.xz).rgb*b.y + texture2D(t, p.xy).rgb*b.z; }\n`;   // a painting laid on from three sides
const NOISE = `float h3(vec3 p){ p = fract(p*.3183+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/* Far things take the colour of the air, brighter towards the sun, thicker down by the water. */
const AIR = `uniform vec3 haze, glow, sunDir, sunCol; uniform vec2 fogR;
  vec3 airAt(vec3 v){ float s = max(dot(v, sunDir), 0.); return haze + glow * (.36*pow(s, 5.) + .4*pow(s, 40.)); }
  vec3 air(vec3 c, vec3 w){ vec3 v = w - cameraPosition; float d = length(v); v /= d; float f = smoothstep(fogR.x, fogR.y, d); f = 1. - (1.-f)*(1.-f);
    float low = smoothstep(6., -3., w.y) * smoothstep(fogR.x, fogR.y*.5, d) * .5; return mix(c, airAt(v), 1. - (1.-f)*(1.-low)); }`;
/* The two painted skies, each a quarter of the way round and mirrored beyond, melting into the air at the horizon. */
const SKY = `uniform sampler2D dusk, dark; uniform float night;
  vec3 skyAt(vec3 d){ float az = atan(d.x, -d.z), el = asin(clamp(d.y, -1., 1.));
    vec3 a = texture2D(dusk, vec2(.5 + (az + .74) / 1.5708, clamp((el + .20) / 1.0, .01, .99))).rgb * vec3(1.25,1.12,1.1), b = texture2D(dark, vec2(.5 + az / 1.5708, clamp((el + .49) / 1.02, .01, .99))).rgb * 1.05;
    vec3 c = mix(a, b, smoothstep(.0, 1., night)); return mix(c, airAt(d), smoothstep(mix(.20, .10, night), .0, el) * mix(.9, 1., night)); }`;
/* A painted surface: noise in the colour and the relief, torchlight, and light through leaves. Whatever stands between the
   camera and him is thinned out, and so is a gateway once he has gone through it, so he is never hidden. */
function painted(options, paint = "", { sway = false, relief = .03, gates = [], art = [] } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: .92, ...options, fog: false });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = "varying vec3 wp; varying vec3 wn; uniform float clock;\n" + s.vertexShader.replace("#include <project_vertex>", `
      vec4 q = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        q = instanceMatrix * q; wn = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
      #else
        wn = mat3(modelMatrix) * normal;
      #endif
      wp = (modelMatrix * q).xyz;
      ${sway ? "float give = 1. - color.a; vec3 blow = vec3(sin(clock*1.3 + wp.x*.6 + wp.z*.4) + .4*sin(clock*3.1 + wp.y*2.), .3*sin(clock*2.3 + wp.x), .6*cos(clock*1.1 + wp.z*.5)) * give * .09; transformed += blow; wp += blow;" : ""}
      #include <project_vertex>`);
    s.fragmentShader = `varying vec3 wp; varying vec3 wn; uniform vec3 hero, heroAt; uniform float heroScale, torchPower; uniform vec4 T[${TORCHES}];\n` + art.map(n => `uniform sampler2D ${n}T;\n`).join("") + (art.length ? TRI : "") + NOISE + AIR + "\n" + s.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      float gone = 0.; { float near = hero.z - 1.1 - vViewPosition.z, d = distance(gl_FragCoord.xy, hero.xy) / max(1., heroScale / hero.z);
        if (near > 0. && d < 1. && normalize(wn).y < .5) gone = (1. - smoothstep(.45, 1., d)) * 1.1;
        if (hero.z > 0. && wp.y > heroAt.y + .06) { ${gates.map(z => `if (abs(wp.z - (${z.toFixed(2)})) < 1.7) gone = max(gone, smoothstep(.2, 1.6, ${z.toFixed(2)} - heroAt.z) * 1.1);`).join(" ")} }
        if (gone > 0. && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) < gone) discard; }
      vec3 N = normalize(wn); float grain = n3(wp*1.1)*.6 + n3(wp*4.3)*.3 + n3(wp*17.)*.1, bump = grain * ${relief.toFixed(3)}, wet = 0.; diffuseColor.a = 1.;
      ${paint}`).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, mix(.55, .36, torchPower * .4), wet);")
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      ${sway ? "" : "{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); float hx = dFdx(bump), hy = dFdy(bump); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float k = dot(sx, r1); normal = normalize(abs(k) * normal - sign(k) * (hx * r1 + hy * r2) * smoothstep(60., 20., vViewPosition.z)); }"}`)
      .replace("#include <opaque_fragment>", `{ vec3 warm = vec3(0.); for (int i = 0; i < ${TORCHES}; i++) { vec3 L = T[i].xyz - wp; float q = dot(L, L); warm += T[i].w * max(0., ${sway ? ".6" : ".25 + .75*dot(N, L*inversesqrt(q))"}) / (.6 + q*.22); }
        outgoingLight += diffuseColor.rgb * vec3(1., .46, .16) * warm * torchPower * .8; vec3 v = normalize(wp - cameraPosition);
        ${sway ? "outgoingLight += diffuseColor.rgb * sunCol * (.35 + 1.3*pow(max(dot(v, sunDir), 0.), 3.)) * .8;" : ""}
        outgoingLight = air(outgoingLight, wp); }
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => paint + sway + relief + gates.join() + art;
  return m;
}

export async function buildWorld(scene, level) {
  const kit = {}, statues = {}, L = new GLTFLoader(), tl = new THREE.TextureLoader();
  const sky = async n => { const t = await tl.loadAsync(`assets/textures/sky-${n}.jpg`); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.MirroredRepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
  await Promise.all([L.loadAsync("assets/models/kit.glb").then(g => g.scene.traverse(o => { if (o.isMesh) kit[o.name] = o.geometry; })), ...["shiva", "pray", "elephant", "nandi", "lion", "naga", "lamp-bearer", "bell", "shrine", "urn", "fountain"].map(n => L.loadAsync(`assets/models/statue-${n}.glb`).then(g => g.scene.traverse(o => { if (o.isMesh) statues[n] = o; }))), ...["stone", "paving", "cliff", "bark", "plaster", "carving"].map(async n => { const t = await tl.loadAsync(`assets/textures/${n}.jpg`); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (n === "carving") kit.carving = t; else U[n + "T"].value = t; }), sky("dusk").then(t => { U.dusk.value = t; }), sky("night").then(t => { U.dark.value = t; })]);
  const W = { lamps: [], torches: [], gates: [], pillars: [], shrines: [], levers: [], rings: [], mood };
  const gz = level.gates.map(g => g.z), OLD = "diffuseColor.rgb *= .50 + .42*grain; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10,.12,.06), smoothstep(.55,.8,n3(wp*.8+9.)) * max(N.y,0.) * .5);", WORN = "{ vec3 q = tri(stoneT, wp*.42, N) / vec3(.619,.441,.254); float l = dot(q, vec3(.34)); diffuseColor.rgb *= mix(vec3(1.), q*l, .9); bump += l*.03; }",
    rock = painted({ vertexColors: true }, "{ vec3 q = tri(cliffT, wp*.13 + .07*N, N); float l = dot(q, vec3(.55,.35,.1)) / .17; diffuseColor.rgb = mix(diffuseColor.rgb * l, q * dot(diffuseColor.rgb, vec3(.34)) * 4.2, .45) * (.55 + .6*grain); bump += l*.10; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09,.12,.05), smoothstep(.45,.75,n3(wp*.5+9.)) * smoothstep(.3,.8,N.y) * .7); }", { relief: .08, art: ["cliff"] }),
    arcade = painted({ vertexColors: true }, OLD + "{ float red = smoothstep(2.0, 2.35, vColor.r / max(vColor.g, .001)) * step(N.y, .5); vec3 q = tri(plasterT, wp*.5, N); diffuseColor.rgb = mix(diffuseColor.rgb, q * dot(vColor.rgb, vec3(.34)) * 3.0, red * .9); }", { gates: gz, art: ["plaster"] }), stone = painted({ vertexColors: true }, WORN + "diffuseColor.rgb *= .50 + .42*grain; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.10,.12,.06), smoothstep(.55,.8,n3(wp*.8+9.)) * max(N.y,0.) * .5);", { gates: gz, art: ["stone"] }), plant = painted({ vertexColors: true, side: THREE.DoubleSide }, "diffuseColor.rgb *= .75 + .5*grain; if (vColor.a > .97) { vec3 q = tri(barkT, wp*vec3(.7,.4,.7), N) / vec3(.202,.149,.108); diffuseColor.rgb *= mix(vec3(1.), q, .85); }", { sway: true, gates: gz, art: ["bark"] });
  const gold = W.gold = new THREE.MeshStandardMaterial({ color: 0xd9a03f, roughness: .4, metalness: .5, emissive: 0x3a2205 });
  const PLANTS = new Set(["tree", "bush", "flowers", "creeper", "grass", "banner", "garland", "lotus", "fern", "vines", "flameTree", "redTree"]);

  // pieces are gathered first, then drawn together, a stretch of the level at a time
  const heaps = {}, Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const put = (name, x, y, z, turn = 0, s = 1, tall = s) => { const k = `${name}|${Math.floor(-z / 36)}|${Math.abs(x) > 30 || z < -152 ? 1 : 0}`; (heaps[k] ||= []).push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, turn), new THREE.Vector3(s, tall, s))); };

  // ---- the ground he walks on: worn paving with a carved wheel in the middle of each court
  const slab = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g.toNonIndexed(); };
  const floors = [], walls = [], rims = level.solids.filter(s => ["court", "arena", "landing"].includes(s.kind));
  for (const s of level.solids) {
    if (s.kind === "pillar" || s.kind === "rail") continue;
    const h = s.top + 6; (s.kind === "step" ? walls : floors).push(slab(s.w, h, s.d, s.x, s.top - h / 2, s.z));
    if (s.kind === "step") walls.push(slab(s.w + .1, .07, .12, s.x, s.top - .035, s.z + s.d / 2 + .02));
    else for (const [y, o, t] of [[-.12, .16, .24], [-.42, .08, .14], [-2.0, .12, .2]]) walls.push(slab(s.w + o * 2, t, s.d + o * 2, s.x, s.top + y - .005, s.z));
  }
  const rects = rims.map(s => `vec4(${[s.x, s.z, s.w / 2, s.d / 2].map(v => v.toFixed(2)).join(",")})`);
  const court = painted({ color: 0xffffff, roughness: .82 }, `
    if (N.y > .5) {
      vec4 R[${rects.length}]; ${rects.map((r, i) => `R[${i}] = ${r};`).join(" ")}
      float edge = 9., inside = 0.; vec2 at = wp.xz; vec2 half_ = vec2(4.);
      for (int i = 0; i < ${rects.length}; i++) { vec2 e = R[i].zw - abs(wp.xz - R[i].xy); if (min(e.x, e.y) > -.01) { edge = min(e.x, e.y); at = wp.xz - R[i].xy; half_ = R[i].zw; inside = 1.; } }
      vec2 warp = at + (vec2(n3(wp*.9), n3(wp*.9+7.)) - .5) * .16;                              // flagstones of uneven length, laid in courses
      float row = floor(warp.y / 1.15), wide = 1.5 + 1.1*h3(vec3(row, 2., 5.)), u = warp.x / wide + h3(vec3(row, 9., 1.)), id = floor(u);
      vec2 j = vec2(abs(fract(u) - .5) * wide, abs(fract(warp.y / 1.15) - .5) * 1.15); float gap = min(wide*.5 - j.x, .575 - j.y), each = h3(vec3(id, row, 3.));
      float rad = length(at), big = min(min(half_.x, half_.y) - 2.6, 7.2), ang = atan(at.y, at.x);
      if (inside > .5 && rad < big) {                                                            // the wheel: rings of petals round a lotus
        float n = rad / big, ringId = floor(n * 5.), f = fract(n * 5.); float count = 8. + ringId * 8., pet = abs(fract(ang / 6.28318 * count + ringId*.5) - .5) * 2.;
        gap = min(abs(f - .02), abs(f - .98)) * big / 5.; gap = min(gap, abs(pet - (1. - pow(f, 1.8)) * .92) * .32 * rad * 6.28318 / count); each = h3(vec3(ringId, floor(ang / 6.28318 * count + ringId*.5), 8.)) * .6 + .2; }
      if (inside > .5 && edge < 1.5 && edge > .4) { float along = abs(at.x) / half_.x > abs(at.y) / half_.y ? at.y : at.x; float p = abs(fract(along * .9) - .5) * 2.; gap = min(abs(edge - .45), abs(edge - 1.45)); gap = min(gap, abs((edge - .5) - (1. - p*p) * .8) * .6); each = .35; }
      vec3 worn = texture2D(stoneT, wp.xz*.37).rgb / vec3(.619,.441,.254); vec3 c = mix(vec3(.20,.125,.115), vec3(.36,.235,.19), each); c = mix(c, vec3(.42,.29,.23), smoothstep(.5, .85, grain) * .5) * mix(vec3(1.), worn*worn, .8);
        if (inside < .5) { c = texture2D(pavingT, wp.xz*.24).rgb * vec3(.98,.92,1.15) * (.6 + .6*grain); gap = 9.; }
      float px = length(fwidth(wp.xz)), joint = smoothstep(.05 + px, .008, gap) * .05 / (.05 + px*.6); c = mix(c, vec3(.055,.045,.05), joint * .85);
      float moss = smoothstep(.52, .74, n3(wp*.55 + 3.)) * smoothstep(.22, .0, gap) + smoothstep(.9, .2, edge) * .5 * smoothstep(.45, .7, n3(wp*1.2)); c = mix(c, vec3(.115,.12,.065) * (.6 + grain), clamp(moss, 0., 1.) * .55);
      vec2 pc = floor(wp.xz * 4.), pf = fract(wp.xz * 4.) - .5 - (vec2(h3(vec3(pc, 1.)), h3(vec3(pc, 2.))) - .5) * .6; float pr = h3(vec3(pc, 4.)), pa = pr * 50.; pf = mat2(cos(pa), -sin(pa), sin(pa), cos(pa)) * pf;   // fallen petals
      float drift = smoothstep(.42, .75, n3(wp*.33 + 21.)); float petal = step(length(pf * vec2(1., 2.1)), .17) * step(1. - .30*drift, pr); c = mix(c, mix(vec3(.85,.25,.05), vec3(.62,.06,.05), h3(vec3(pc, 6.))), petal);
      wet = smoothstep(.50, .72, n3(vec3(wp.x*.35, 1., wp.z*.35) + 40.)) * (1. - petal) * .8; c *= mix(1., .62, wet);
      bump = bump * (1. - wet) + smoothstep(0., .07 + px, gap) * .035 + each * .01; diffuseColor.rgb = c;
    } else { float y = wp.y * 1.6, row = floor(y), u = (abs(N.x) > .5 ? wp.z : wp.x) * .55 + mod(row, 2.) * .5; float j = max(smoothstep(.44, .5, abs(fract(y) - .5)), smoothstep(.475, .5, abs(fract(u) - .5))); bump += (1. - j) * .04;
      diffuseColor.rgb = vec3(.34,.21,.17) * (.6 + .6*grain) * (.85 + .3*h3(vec3(floor(u), row, 1.))) * (1. - .5*j) * mix(.45, 1., smoothstep(-2.0, .6, wp.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.08,.11,.05), smoothstep(.5,.75,n3(wp*.9)) * .5 + smoothstep(-.6,-1.6,wp.y)*.5); }`, { relief: .05, art: ["stone", "paving"] });
  const plain = painted({ color: 0xffffff }, "vec3 q = tri(stoneT, wp*.4, N) / vec3(.619,.441,.254); bump += q.g*.03; diffuseColor.rgb = mix(vec3(.32,.20,.165), vec3(.42,.29,.23), step(.5, N.y)) * q*q * (.55 + .7*grain) * mix(.5, 1., smoothstep(-2.0, 1., wp.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09,.12,.05), smoothstep(.52,.78,n3(wp*.8+5.)) * .55);", { relief: .07, art: ["stone"] });
  const solid = (list, m) => { const o = new THREE.Mesh(mergeGeometries(list.map(g => { g.deleteAttribute("uv"); return g; })), m); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  solid(floors, court); solid(walls, plain);
  // a carved band of lotus petals and vines under the edge of every court
  const band = []; for (const s of level.solids) if (["court", "arena", "landing", "pier", "bridge"].includes(s.kind)) for (const [w, x, z, turn] of [[s.w, 0, s.d / 2, 0], [s.w, 0, -s.d / 2, Math.PI], [s.d, s.w / 2, 0, Math.PI / 2], [s.d, -s.w / 2, 0, -Math.PI / 2]]) { const g = new THREE.PlaneGeometry(w, 1.4), n = Math.max(1, Math.round(w / 1.4)); g.attributes.uv.array.forEach((v, i, a) => { if (i % 2 === 0) a[i] = v * n; }); g.rotateY(turn); g.translate(s.x + x * 1.004 + Math.sign(x) * .02, s.top - 1.2, s.z + z * 1.004 + Math.sign(z) * .02); band.push(g); }
  { const o = new THREE.Mesh(mergeGeometries(band), painted({ map: kit.carving }, "bump += diffuseColor.g * .10; diffuseColor.rgb = diffuseColor.rgb*diffuseColor.rgb * vec3(1.25,1.35,2.2) * (.55 + .5*grain) * mix(.4, 1., smoothstep(-2.0, .4, wp.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.08,.11,.05), smoothstep(.5,.75,n3(wp*.9)) * .45);", { relief: .04 })); o.receiveShadow = true; scene.add(o); }

  const lampAt = (x, y, z, far = false) => { put("diya", x, y, z, 0, 1.3); W.lamps.push({ x, y: y + .16, z, far }); };
  const torchAt = (x, y, z, s = 1, gate = false) => { put("torch", x, y, z, rand() * 6, s); W.torches.push({ x, y: y + 2.55 * s, z, s, gate }); };
  const statue = (list, name, shade, lit = 0, keep = .5) => { const g = statues[name], m = painted({ map: g.material.map, roughness: .85 }, `diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.33))), diffuseColor.rgb, ${keep.toFixed(2)}) * ${shade} * (.7 + .5*grain);`, { relief: .03 }); m.emissive.setRGB(lit * .55, lit * .85, lit); m.emissiveMap = g.material.map; const o = new THREE.InstancedMesh(g.geometry, m, list.length); list.forEach(([x, y, z, turn, s = 1], i) => o.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(UP, turn), new THREE.Vector3(s, s, s)))); o.computeBoundingSphere(); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  for (const t of level.things) if (t.name === "lamp-bearer") lampAt(t.x + Math.sin(t.turn) * .32, t.y + 1.34 * t.s, t.z + Math.cos(t.turn) * .32);
  const praying = [], elephants = [], W0 = level.waterY, falls = [];

  // ---- the edges of the courts
  for (const s of rims) for (const k of [-1, 1]) {
    const x = s.x + k * (s.w / 2 - .22), n = Math.floor(s.d / 2);
    for (let i = 0; i < n; i++) {
      const z = s.z - s.d / 2 + (i + .5) * s.d / n; put("parapet", x, s.top, z, -k * Math.PI / 2, s.d / n / 2, 1);
      if (rand() < .7) put("creeper", x + k * .32, s.top + .05, z, k * Math.PI / 2, 1.2);
      const r = rand(); if (r < .45) put(r < .25 ? "flowers" : "bush", x - k * .8, s.top - .05, z + pick(-.4, .4), rand() * 6, pick(.5, .85)); else if (r < .7) put("fern", x - k * .7, s.top, z, rand() * 6, pick(.5, .8)); else put("grass", x - k * pick(.5, .9), s.top, z, rand() * 6, pick(1, 1.5));
    }
    const m = Math.max(1, Math.round(s.d / 9)); for (let i = 0; i <= m; i++) torchAt(x - k * .75, s.top, s.z + s.d / 2 - 1.2 - i * (s.d - 2.4) / m, 1);
    for (let i = 0; i < 3; i++) lampAt(x - k * pick(.9, 1.5), s.top, s.z + pick(-.45, .45) * s.d);
    if (s.kind !== "landing") put("pots", x - k * 1.5, s.top, s.z - s.d / 2 + 2, rand() * 6, 1);
  }
  for (const s of level.solids) {
    if (s.kind === "step" && s.top % .9 < .31) for (const k of [-1, 1]) lampAt(s.x + k * (s.w / 2 - .5), s.top, s.z);
    if (s.kind === "pier") { for (const [a, b] of [[-1, -1], [1, 1], [-1, 1]]) { put("creeper", s.x + a * s.w * .3, s.top + .02, s.z + b * (s.d / 2 + .05), b > 0 ? 0 : Math.PI, .8); put("fern", s.x + a * (s.w / 2 - .35), s.top - .05, s.z + b * (s.d / 2 - .35), 1, .6); } torchAt(s.x + (s.x > 0 ? 1 : -1) * (s.w / 2 - .35), s.top, s.z - s.d / 2 + .4, .9); put("rocks", s.x + 1, W0 - .3, s.z + 1.6, s.x * 3, 1.5); put("rocks", s.x - 2, W0 - .3, s.z - 1.2, s.x, 1.3); }
  }
  for (const [z, w] of [[-7.4, 9], [-17.6, 9], [-101.3, 7], [-111.6, 7]]) for (const k of [-1, 1]) put("rocks", k * (w + 1.6), z < -90 ? 2 : W0, z - 2, k * 2, 1.7);

  // ---- islands in the river: stone tubs of flowers, with a great tree or a pavilion on them
  const island = (x, z, r, top, what, s = 1, saints = 0) => {
    const pts = [[r * .96, W0 - 3], [r * .98, top - 1.1], [r * 1.07, top - 1.0], [r * 1.07, top - .72], [r, top - .66], [r, top - .18], [r * 1.08, top - .1], [r * 1.08, top + .14], [r * .96, top + .16], [r * .95, top - .08], [.01, top + .12]].map(p => new THREE.Vector2(...p)), g = new THREE.LatheGeometry(pts, 44).toNonIndexed(); g.computeVertexNormals(); g.translate(x, 0, z); tubs.push(g);
    if (what) put(what, x, top - .1, z, rand() * 6, s); const n = Math.round(r * 4.4);
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rand() * .2, q = r * pick(.62, .88); put(["flowers", "flowers", "bush", "fern", "grass"][Math.floor(rand() * 5)], x + Math.cos(a) * q, top - .05, z + Math.sin(a) * q, rand() * 6, pick(.55, .95)); }
    for (let i = 0; i < saints; i++) { const a = (i + .5) / saints * 6.283, sx = x + Math.cos(a) * r * 1.35, sz = z + Math.sin(a) * r * 1.35, g2 = new THREE.CylinderGeometry(1.05, 1.15, top + 2, 20).toNonIndexed(); g2.translate(sx, (top - .9 + W0 - 1.5) / 2, sz); tubs.push(g2); praying.push([sx, top - .1, sz, Math.atan2(-sx, 0 - sz + z + 6), 1]); lampAt(sx + .8, top + .02, sz + .7); }
    for (let i = 0; i < 5; i++) { const a = rand() * 6.28; put("lotus", x + Math.cos(a) * (r + pick(1.4, 4)), W0 + .02, z + Math.sin(a) * (r + pick(1.4, 4)), rand() * 6, pick(1, 1.6)); }
  }, tubs = [];
  island(-21, -30, 5.2, 1.4, "flameTree", .78, 5); island(-19, -5, 3.0, .2, "chhatri", 1.25); torchAt(-16.8, .3, -4, 1); torchAt(-20.4, .3, -2.4, 1);
  island(-18.5, -68, 4.4, 3.0, "flameTree", .62, 5); island(19, -95, 4.6, 3.2, "redTree", .66, 5);
  island(24.5, -133, 5, 5.6, "redTree", .74, 0); island(-24.5, -133, 5, 5.6, "redTree", .74, 0); island(15, -36, 2.6, .4, "", .9);
  const stand = (x, z, r, top) => { const g = new THREE.CylinderGeometry(r, r * 1.08, top - W0 + 3, 28).toNonIndexed(); g.translate(x, (top + W0 - 3) / 2, z); const e = new THREE.CylinderGeometry(r * 1.07, r * 1.07, .24, 28).toNonIndexed(); e.translate(x, top - .3, z); tubs.push(g, e); for (let i = 0; i < 5; i++) put(["fern", "flowers", "grass"][i % 3], x + Math.cos(i * 1.25 + 1) * r * .85, top - .05, z + Math.sin(i * 1.25 + 1) * r * .85, i, .7); };
  stand(-11.9, -13.5, 1.7, 1.5); stand(-8.6, -76, 1.8, 3.7); stand(-9.8, -106, 1.7, 5.4); stand(9.8, -106, 1.7, 5.4); for (const k of [-1, 1]) stand(k * 9.6, -150, 3, 7.6);
  for (const k of [-1, 1]) for (const z of [-117, -125]) { const g = new THREE.CylinderGeometry(1.2, 1.4, 14, 20).toNonIndexed(); g.translate(k * 19.4, .4, z); tubs.push(g); praying.push([k * 19.4, 7.3, z, -k * 1.2, 1.15]); torchAt(k * 18.2, 7.2, z - 3.6, 1.1); }
  solid(tubs, plain);

  // ---- cliffs with water falling from them, and stone elephants pouring it on
  const cliff = (x, z, s, tall, turn, fall) => { put("mesa", x, W0 - 2, z, turn, s, tall); if (fall) { falls.push([x + fall[0], fall[1], z + fall[2], fall[3], fall[4]]); } };
  cliff(33, -58, 1.15, 1.25, .4, [-8, 14.5, 8.6, 3.4, .3]); cliff(35, -34, .8, .7, 2); cliff(-44, -52, 1.3, 1.0, 1); cliff(-50, -84, 1.5, 1.3, 2.2, [11.5, 15, 4, 4, -.9]);
  cliff(-39, -158, 1.3, 1.35, .3, [6, 17, 9.6, 5, 0]); cliff(39, -158, 1.3, 1.35, 1.3, [-6, 17, 9.6, 5, 0]); cliff(44, -110, 1.4, 1.1, .8); cliff(-46, -118, 1.4, 1.2, 1.9);
  for (const [x, z, t] of [[15.5, -43, -1.15], [15.5, -52, -1.15]]) { const g = new THREE.CylinderGeometry(3.0, 3.3, 5, 8).toNonIndexed(); g.computeVertexNormals(); g.translate(x, W0 + .4, z); elephants.push([x, 1.3, z, t, 1.05]); solid([g], plain); put("fern", x + 1, 1.3, z + 2.2, 1, 1); put("creeper", x - 2.7, 1.3, z, -1.57, 1.5); falls.push([x - 2.5, 3.0, z + .8, .55, -1.2, 4.6]); }
  for (let i = 0; i < 34; i++) { const k = i % 2 ? 1 : -1, z = -38 - rand() * 18; put("lotus", k * pick(4.5, 13), W0 + .02, z, rand() * 6, pick(1, 1.7)); }
  for (let i = 0; i < 16; i++) put("lotus", (i % 2 ? 1 : -1) * pick(11.5, 15), W0 + .02, pick(6, -20), rand() * 6, pick(1, 1.6));
  for (let i = 0; i < 12; i++) put("lotus", (i % 2 ? 1 : -1) * pick(4.6, 9), W0 + .02, pick(-73, -80), rand() * 6, pick(1, 1.6));

  // ---- the city: close on one hand, across the water on the other, changing sides as he climbs
  const half = z => Math.max(...level.solids.filter(s => s.kind !== "rail" && Math.abs(s.z - z) < s.d / 2 + 4).map(s => Math.abs(s.x) + s.w / 2), 9);
  const block = (k, x, y, z, i) => {
    const face = -k * Math.PI / 2; put("terrace", x, y, z, face); put("terrace", x, y - 2.6, z, face); y += 2.6;
    if (rand() < .8) put("creeper", x - k * .4, y, z + pick(-1, 1), face, 1.8); if (rand() < .3) put("vines", x - k * .45, y + .1, z, face, 1);
    if (i % 5 === 2) put("chhatri", x + k * 1.9, y, z, 0, 1.05); else if (rand() < .35) put("tree", x + k * pick(1.6, 2.4), y, z, rand() * 6, pick(.8, 1.05)); else { put("parapet", x - k * .05, y, z - 1, face); put("parapet", x - k * .05, y, z + 1, face); put("flowers", x + k * .8, y, z, rand() * 6, 1.3); }
    const x1 = x + k * 4.6; put("wallArch", x1, y, z, face); if (rand() < .4) put("vines", x1 - k * .5, y + 4, z, face, .9); if (i % 4 === 0) put("jharokha", x1 - k * .5, y + 2.1, z + 2, face, .95);
    if (i % 7 === 3) put("shikhara", x1 + k * 4.4, y + 2.4, z, 0, pick(.8, 1.1)); else if (i % 3 === 1) { put("wallArch", x1 + k * 2.6, y + 4.1, z, face); if (i % 2) put("chhatri", x1 + k * 4.4, y + 7.9, z, 0, .9); } else if (rand() < .5) put("tree", x1 + k * 2.6, y + 3.4, z, rand() * 6, pick(.8, 1.1));
    if (rand() < .7) lampAt(x1 - k * .35, y + .78, z + 1, true); if (rand() < .4) lampAt(x - k * .1, y + .9, z - 1, true);
  };
  for (const [k, z0, z1, away] of [[1, 18, -30, 7], [-1, 18, -14, 34], [-1, -40, -76, 24], [1, -64, -84, 7], [-1, -78, -106, 7.5], [1, -84, -112, 26]]) { let i = 1; for (let z = z0; z > z1; z -= 4, i++) block(k, k * (half(away > 10 ? -46 : z) + away), W0 - .1 + Math.max(0, -z * .02), z, i); }
  for (const k of [-1, 1]) for (let i = 0; i < 12; i++) { const z = 14 - i * 17 - rand() * 8, x = k * pick(60, 105); put(i % 3 ? "shikhara" : "mesa", x, i % 3 ? pick(-2, 4) : -3, z, rand() * 6, i % 3 ? pick(1.5, 2.6) : pick(1.2, 2)); if (i % 2) lampAt(x * .8, pick(3, 9), z - 5, true); }

  // ---- Shiva in stone, seated in the river beyond the last court, with the moon behind his head
  const S = statue([[0, -16.4, -171, 0, 1.3]], "shiva", "1.9", .55); W.stone = S; S.castShadow = false; S.updateMatrixWorld(); const ray = new THREE.Raycaster(new THREE.Vector3(0, -16.4 + 1.3 * 26 * .836, -100), new THREE.Vector3(0, 0, -1)), hit = ray.intersectObject(S)[0]; W.brow = hit ? hit.point.clone() : new THREE.Vector3(0, 11.2, -165);
  for (let i = 0; i < 26; i++) put("lotus", pick(-16, 16), W0 + 6.4, pick(-147, -156), rand() * 6, pick(1.4, 2.4));
  const pool = new THREE.Mesh(new THREE.BoxGeometry(70, 5, 34), plain); pool.position.set(0, W0 + 3.4, -162); for (let i = -8; i <= 8; i++) put("parapet", i * 2, 7.2, -142.8, 0);
  for (let i = -3; i <= 3; i++) if (i) torchAt(i * 4.4, 7.2, -142, 1.15); for (let i = 0; i < 22; i++) lampAt(pick(-15.5, 15.5), 8.18, -142.8);
  put("fern", -15, 7.2, -141.8, 1, 1.2); put("fern", 15, 7.2, -141.8, 2, 1.2);
  W.boats = []; for (const [x, z, a] of [[-12.5, 3, .3], [-15, 9, .9], [13, -6, -.2], [-12, -47, .1], [-13, -57, -.3], [-27, -12, .7]]) { const b = new THREE.Mesh(kit.boat, stone); b.position.set(x, W0 - .1, z); b.rotation.y = a; b.castShadow = true; scene.add(b); W.boats.push(b); W.lamps.push({ x, y: W0 + 1.2, z: z + 1.6, far: false }); }

  // ---- shrines
  for (const s of level.shrines.slice(1)) {
    const y = level.solids.filter(q => q.kind !== "pillar" && q.kind !== "rail" && Math.abs(s.x - q.x) < q.w / 2 && Math.abs(s.z - q.z) < q.d / 2).map(q => q.top)[0], g = new THREE.Group(), x = s.x + (s.x < 0 ? -1.6 : s.x > 0 ? 1.6 : 12.5);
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
    for (const k of [-1, 1]) { torchAt(k * 2.95, g.y, g.z + 1.5, 1.05, true); put("fern", k * 3.9, g.y, g.z + 1.3, 1, .9); put("vines", k * (run / 2 + 3.1), g.y + 3.6, g.z + .55, 0, .9); }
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
    const o = new THREE.InstancedMesh(kit[name], PLANTS.has(name) ? plant : name === "mesa" || name === "rocks" ? rock : name === "wallArch" ? arcade : stone, list.length); list.forEach((m, i) => o.setMatrixAt(i, m)); o.computeBoundingSphere(); o.castShadow = far === "0" && !["grass", "lotus", "diya"].includes(name); o.receiveShadow = far === "0"; scene.add(o);
  }
  statue(praying, "pray", ".85"); statue(elephants, "elephant", ".8");
  for (const n of ["lion", "lamp-bearer", "naga", "bell", "urn"]) statue(level.things.filter(t => t.name === n).map(t => [t.x, t.y, t.z, t.turn, t.s]), n, n === "urn" || n === "bell" ? "1.1" : "1.6", 0, n === "urn" || n === "bell" ? .95 : .6);
  statue([[-11.9, 1.5, -13.5, .9, 1], [-8.6, 3.7, -76, .8, 1.1], [-9.8, 5.4, -106, .7, 1], [9.8, 5.4, -106, -.7, 1]], "shrine", "1.0", 0, .85); statue([[15, .5, -36, 0, 1.35]], "fountain", "1.0", 0, .7);
  statue([[-9.6, 7.6, -150, -Math.PI / 2 - .5, 1.7], [9.6, 7.6, -150, -Math.PI / 2 + .5, 1.7]], "nandi", "1.2", .12, .5);      // Nandi, looking up at his lord

  // ---- flames: small ones on the lamps, tall ones on the torches, always turned to the camera
  W.flames = new THREE.InstancedMesh(new THREE.SphereGeometry(.05, 8, 8).scale(1, 2.1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.2, .4), fog: false }), W.lamps.length); W.flames.frustumCulled = false;
  const c = document.createElement("canvas"); c.width = c.height = 64; const q = c.getContext("2d"), gr = q.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "#fff"); gr.addColorStop(.25, "#ffffff66"); gr.addColorStop(1, "#fff0"); q.fillStyle = gr; q.fillRect(0, 0, 64, 64); W.dot = new THREE.CanvasTexture(c);
  const points = (list, size, opacity, lift) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(list.flatMap(l => [l.x, l.y + lift, l.z]), 3)); const o = new THREE.Points(g, new THREE.PointsMaterial({ map: W.dot, color: 0xff8a3a, size, transparent: true, opacity, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); scene.add(o); return o; };
  points(W.lamps, 1.2, .3, .1); W.halo = points(W.torches.filter(t => !t.gate), 3.6, .4, .1);
  const fg = new THREE.InstancedBufferGeometry(); fg.setAttribute("position", new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); fg.setIndex([0, 1, 2, 0, 2, 3]); fg.setAttribute("spot", new THREE.InstancedBufferAttribute(new Float32Array(W.torches.flatMap(t => [t.x, t.y - .3, t.z, t.gate ? -t.s : t.s])), 4)); fg.instanceCount = W.torches.length;
  const fires = new THREE.Mesh(fg, new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: "attribute vec4 spot; uniform vec3 heroAt; varying vec2 p; varying float s; void main(){ p = position.xy; s = spot.x*3.1 + spot.z*1.7; float w = abs(spot.w); if (spot.w < 0.) w *= smoothstep(3.2, 1.8, spot.z - heroAt.z); vec4 v = viewMatrix * vec4(spot.xyz + vec3(0., position.y*1.35*w, 0.), 1.); v.x += position.x*.95*w; v.z += .12; gl_Position = projectionMatrix * v; }",
    fragmentShader: `uniform float clock; varying vec2 p; varying float s; ${NOISE} void main(){ float n = n3(vec3(p.x*3.5, p.y*2.6 - clock*2.6, clock*.7 + s)), m = n3(vec3(p.x*7., p.y*5. - clock*4.2, s)); float x = p.x + (n - .5)*.55*p.y; float w = .30*(1. - p.y)*smoothstep(-.12, .22, p.y) + .02; float f = smoothstep(w, w*.15, abs(x)) * smoothstep(1., .55, p.y + (m - .5)*.7); vec3 c = mix(vec3(1.7,.30,.04), vec3(2.6,1.35,.42), smoothstep(.2,.95,f*(1.25 - p.y))); gl_FragColor = vec4(c*f, 1.); }` })); fires.frustumCulled = false; fires.renderOrder = 3; scene.add(W.flames, fires);
  W.near = Array.from({ length: 2 }, () => { const l = new THREE.PointLight(0xff9040, 0, 9, 1.6); scene.add(l); return l; });      // these two light the figures

  // ---- the river, which gives back the painted sky
  W.water = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.ShaderMaterial({ uniforms: U,
    vertexShader: "varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
    fragmentShader: `uniform float clock, torchPower; uniform vec4 T[${TORCHES}]; varying vec3 w; ${NOISE} ${AIR} ${SKY}
      float hgt(vec2 p){ return n3(vec3(p.x*.7, p.y*1.3 + clock*.35, clock*.22))*.7 + n3(vec3(p.x*2.1 - clock*.25, p.y*3.4, clock*.4))*.3; }
      void main(){ vec2 p = w.xz; float d = distance(cameraPosition, w), e = .08; float h = hgt(p); vec2 g = vec2(hgt(p + vec2(e, 0.)) - h, hgt(p + vec2(0., e)) - h) / e * mix(.16, .02, smoothstep(10., 90., d));
        vec3 N = normalize(vec3(-g.x, 1., -g.y)), V = normalize(w - cameraPosition), R = reflect(V, N); R.y = abs(R.y) + .02; float fres = .12 + .88*pow(1. - max(dot(-V, N), 0.), 3.);
        vec3 c = mix(mix(vec3(.05,.045,.075), vec3(.008,.05,.075), night), skyAt(normalize(R)), fres); c += sunCol * pow(max(dot(normalize(R), normalize(sunDir + vec3(0., -.22, 0.))), 0.), 180.) * 1.6;
        for (int i = 0; i < ${TORCHES}; i++) { vec3 L = T[i].xyz - w; vec3 H = normalize(L); c += vec3(1.,.42,.12) * T[i].w * torchPower * (pow(max(dot(normalize(R), H), 0.), 60.) * 1.2 + .10) / (1. + dot(L, L)*.03); }
        gl_FragColor = vec4(air(c, w), 1.); }` }));
  W.water.rotation.x = -Math.PI / 2; W.water.position.set(0, W0, -80); scene.add(W.water);
  const upper = new THREE.Mesh(new THREE.PlaneGeometry(74, 30), W.water.material); upper.rotation.x = -Math.PI / 2; upper.position.set(0, W0 + 6.4, -158.5); scene.add(upper, pool);

  // ---- falling water
  const fallM = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: "varying vec2 u; varying vec3 w; void main(){ u = uv; vec3 q = position; vec4 p = modelMatrix * vec4(q,1.); w = p.xyz; u.x = u.x; gl_Position = projectionMatrix * viewMatrix * p; }",
    fragmentShader: `uniform float clock; varying vec2 u; varying vec3 w; ${NOISE} ${AIR} void main(){ float s = n3(vec3(w.x*3.2 + w.z*3.2, w.y*.35 + clock*2.4, 1.)), t = n3(vec3(w.x*9. + w.z*9., w.y*.8 + clock*4.2, 7.)); float a = smoothstep(.35, .85, s*.65 + t*.5) * smoothstep(0., .16, u.x) * smoothstep(1., .84, u.x); vec3 c = mix(haze*.8 + .12, sunCol*1.1 + .25, .35 + .5*t); gl_FragColor = vec4(air(c, w), a*.9); }` });
  W.mist = []; const puff = (x, y, z, sx, sy, o, tied) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: W.dot, transparent: true, opacity: o, depthWrite: false, fog: false })); m.position.set(x, y, z); m.scale.set(sx, sy, 1); m.userData = { x, tied }; m.renderOrder = 2; scene.add(m); W.mist.push(m); };
  for (const [x, y, z, w, turn, h = y - W0] of falls) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h, 1, 1), fallM); o.position.set(x, y - h / 2, z); o.rotation.y = turn; scene.add(o); for (let i = 0; i < 2; i++) puff(x, y - h + .5, z + .4, w * 2.6, w * 1.3 + .8, .35, true); }
  for (let i = 0; i < 26; i++) puff((i % 2 ? 1 : -1) * pick(12, 34), pick(-1, 2), 6 - i * 6.6, pick(20, 34), pick(4, 8), .16);
  for (let i = 0; i < 6; i++) puff(pick(-18, 18), pick(5.5, 8), -150 - i * 2, pick(16, 28), pick(4, 7), .2);

  W.sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: U, vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }", fragmentShader: `varying vec3 p; ${AIR} ${SKY} void main(){ gl_FragColor = vec4(skyAt(normalize(p)), 1.); }` })); W.sky.renderOrder = -1; scene.add(W.sky);
  // shafts of light through the great trees
  const shaftM = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: "varying vec2 u; varying vec3 w; void main(){ u = uv; vec4 p = modelMatrix * vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }", fragmentShader: `uniform float clock; varying vec2 u; varying vec3 w; ${NOISE} ${AIR} void main(){ float s = n3(vec3(u.x*7., clock*.12, 3.)); gl_FragColor = vec4(sunCol * smoothstep(.3,.9,s) * smoothstep(0.,.25,u.x)*smoothstep(1.,.75,u.x) * smoothstep(0.,.45,u.y)*smoothstep(1.,.7,u.y) * .30, 1.); }` });
  for (const [x, y, z, yaw, tilt] of [[-13, 6, -25, .4, -.55], [-10, 6, -31, .4, -.5], [-13, 8, -64, .35, -.5], [12, 9, -90, -.3, .5], [9, 7, -47, -.4, .5]]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(9, 20), shaftM); o.position.set(x, y, z); o.rotation.set(0, yaw, tilt, "YXZ"); o.renderOrder = 4; scene.add(o); }
  // petals on the wind, always round him
  const N = 170, pg = new THREE.BufferGeometry(), at = [], kind = []; for (let i = 0; i < N; i++) { at.push(rand(), rand(), rand()); kind.push(rand()); } pg.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); pg.setAttribute("kind", new THREE.Float32BufferAttribute(kind, 1)); W.petalScale = { value: 900 };
  const petals = new THREE.Points(pg, new THREE.ShaderMaterial({ uniforms: { ...U, size: W.petalScale }, vertexShader: "attribute float kind; varying float k, r; uniform float clock, size; uniform vec3 heroAt; void main(){ vec3 box = vec3(34., 11., 34.); vec3 q = position*box + vec3(clock*(.5 + kind*.5) + sin(clock*.8 + kind*40.)*.7, -clock*(.45 + kind*.4), clock*.25 + cos(clock*.6 + kind*30.)*.6); vec3 o = heroAt + vec3(0., 4., -6.); q = o + mod(q - o, box) - box*.5; k = kind; r = clock*(1. + kind*2.) + kind*50.; vec4 v = viewMatrix * vec4(q, 1.); gl_PointSize = size * .10 / -v.z; gl_Position = projectionMatrix * v; }",
    fragmentShader: "uniform float night, torchPower; varying float k, r; void main(){ vec2 p = gl_PointCoord - .5; p = mat2(cos(r), -sin(r), sin(r), cos(r)) * p; if (length(p * vec2(1., 1.6 + 1.2*sin(r*1.7))) > .42) discard; gl_FragColor = vec4(mix(vec3(1.,.38,.08), vec3(.85,.09,.10), step(.5, k)) * mix(1., .55, night), 1.); }" })); petals.frustumCulled = false; scene.add(petals);

  scene.fog = new THREE.Fog(mood.haze, 30, 170);
  W.fill = new THREE.HemisphereLight(0xffffff, 0x000000, 1); scene.add(W.fill);
  W.sun = new THREE.DirectionalLight(0xffffff, 3); W.sun.castShadow = true; W.sun.shadow.mapSize.set(2048, 2048); W.sun.shadow.bias = -.0005; W.sun.shadow.normalBias = .06; W.sun.shadow.radius = 4;
  Object.assign(W.sun.shadow.camera, { left: -26, right: 26, top: 24, bottom: -24, near: 1, far: 110 }); scene.add(W.sun, W.sun.target);
  // the third eye, which opens when Shiva is called
  W.eye = new THREE.Sprite(new THREE.SpriteMaterial({ map: W.dot, color: new THREE.Color(1.3, 1.9, 2.8), transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending })); W.eye.position.copy(W.brow).add(new THREE.Vector3(0, 1.15, .5)); scene.add(W.eye);
  return W;
}

const M = new THREE.Matrix4(), P = new THREE.Vector3(), SIZE = new THREE.Vector2(); let along = 4;
/* call: 0 to 1, how fully Shiva is present. */
export function updateWorld(W, game, p, time, dt, camera, renderer, hide, call = 0) {
  along += (p.z - along) * Math.min(1, dt * 1.6); setMood(along); U.clock.value = time; U.night.value = mood.night; U.fogR.value.set(...mood.fog); U.torchPower.value = mood.torch * (1 - call * .45); U.heroAt.value.set(p.x, p.y, p.z);
  W.sky.position.copy(camera.position); W.fill.color.copy(mood.top); W.fill.groundColor.copy(mood.low); W.fill.intensity = mood.fill * (1 + call * .5); W.sun.color.copy(mood.sun); W.sun.intensity = mood.power * (1 + call * .5);
  renderer.getDrawingBufferSize(SIZE); P.set(p.x, p.y + 1, p.z).applyMatrix4(camera.matrixWorldInverse); const away = -P.z; P.applyMatrix4(camera.projectionMatrix); U.hero.value.set((P.x * .5 + .5) * SIZE.x, (P.y * .5 + .5) * SIZE.y, hide ? away : 0); U.heroScale.value = SIZE.y * 3.6; W.petalScale.value = SIZE.y * 1.3;
  const snap = v => Math.round(v * 4) / 4; W.sun.target.position.set(snap(p.x), snap(p.y), snap(p.z - 6)); W.sun.position.copy(W.sun.target.position).addScaledVector(mood.dir, 48);
  W.lamps.forEach((l, i) => { const f = 1 + .18 * Math.sin(time * 9 + i * 1.7) + .08 * Math.sin(time * 23 + i); M.makeScale(1, f, 1).setPosition(l.x, l.y + .06 * f, l.z); W.flames.setMatrixAt(i, M); }); W.flames.instanceMatrix.needsUpdate = true;
  const near = W.torches.map(t => [Math.hypot(t.x - p.x, t.z - p.z + 5), t]).sort((a, b) => a[0] - b[0]);
  U.T.value.forEach((v, i) => { const n = near[i]; if (!n) return; const t = n[1], fade = Math.min(1, Math.max(0, (near[TORCHES] ? near[TORCHES][0] : 99) - n[0]) * .5); v.set(t.x, t.y, t.z, fade * (1 + .13 * Math.sin(time * 11 + t.x * 3 + t.z) + .09 * Math.sin(time * 23 + t.z * 5))); });
  const by = near.map(n => [Math.hypot(n[1].x - p.x, n[1].z - p.z), n[1]]).sort((a, b) => a[0] - b[0]);
  W.near.forEach((o, i) => { const l = by[i]?.[1]; if (!l) return; if (o.lamp !== l) { o.lamp = l; o.intensity = 0; o.position.set(l.x, l.y, l.z); } o.intensity += (mood.torch * 5 - o.intensity) * Math.min(1, dt * 5); });
  W.halo.material.opacity = .08 + mood.torch * .09;
  W.gates.forEach((o, i) => { const g = game.level.gates[i], y = g.y - (g.open ? 4.3 : 0); o.position.y += (y - o.position.y) * Math.min(1, dt * 2.2); });
  W.pillars.forEach((o, i) => { const b = game.level.pillars[i].broken; o.children[0].visible = !b; o.children[1].visible = b; });
  W.shrines.forEach((s, i) => { const on = game.shrine > i; s.ring.material.opacity += ((on ? .7 + .2 * Math.sin(time * 2) : 0) - s.ring.material.opacity) * Math.min(1, dt * 3); });
  W.rings.forEach((m, i) => { const want = game.level.rings.turn[i] * Math.PI / 4, g = Math.atan2(Math.sin(want - m.rotation.z), Math.cos(want - m.rotation.z)); m.rotation.z += g * Math.min(1, dt * 7); W.levers[i].rotation.y = m.rotation.z * 1.5; m.material.emissiveIntensity += ((game.ringsDone ? .9 : .45) - m.material.emissiveIntensity) * dt * 2; });
  W.disc.position.y += ((game.ringsDone && game.level.gates[1].open ? 1.6 : 6.25) - W.disc.position.y) * Math.min(1, dt * .9); W.disc.visible = p.z > game.level.gates[1].z - .5;
  W.boats.forEach((b, i) => { b.position.y = game.level.waterY - .1 + Math.sin(time * .9 + i) * .05; b.rotation.z = Math.sin(time * .7 + i * 2) * .03; });
  W.mist.forEach((m, i) => { if (!m.userData.tied) m.position.x = m.userData.x + Math.sin(time * .05 + i) * 5; m.material.color.copy(mood.haze).lerp(mood.glow, .35); });
  W.stone.material.emissiveIntensity = 1 + call * 1.4; W.eye.material.opacity = call; W.eye.scale.set(call * .9, call * (1.9 + .2 * Math.sin(time * 4)), 1);
}
