/* Draws the game, tells its story and runs its cards. The rules are in sim.js. */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { Game } from "./sim.js";
import { buildWorld, updateWorld } from "./world.js";
import { loadFigures, Actor, trishul, sword, mace, bow, poseShiva, poseFoe, poseBoss } from "./actors.js";
import { readInput, isTouch } from "./input.js";
import { sound } from "./sound.js";

const $ = s => document.querySelector(s), game = new Game();
const renderer = new THREE.WebGLRenderer({ canvas: $("#view"), antialias: true, powerPreference: "high-performance" });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .3, 420), composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: isTouch ? 2 : 4 }));
composer.addPass(new RenderPass(scene, camera)); const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .26, .6, 1.0); composer.addPass(bloom); composer.addPass(new OutputPass());
// the last touch: deeper darks tinted like the hour, a little more colour, soft dark corners
const grade = new ShaderPass({ uniforms: { tDiffuse: { value: null }, call: { value: 0 }, tint: { value: new THREE.Color() } }, vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }",
  fragmentShader: "uniform sampler2D tDiffuse; uniform float call; uniform vec3 tint; varying vec2 u; void main(){ vec3 c = texture2D(tDiffuse, u).rgb; float l = dot(c, vec3(.3,.6,.1)); c = mix(vec3(l), c, 1.16 - call*.25); c = mix(c, c*c*(3. - 2.*c), .38); c += tint * (1. - l) * (1. - l) * .06; c = mix(c, c * vec3(.86,.98,1.14), call*.6); vec2 v = (u - .5) * vec2(1.05, 1.); c *= 1. - smoothstep(.32, .86, length(v)) * .62; gl_FragColor = vec4(c, 1.); }" }); composer.addPass(grade);
let sharp = 1;                                                                          // lowered by itself on a slow machine
const fit = () => { const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 1.75) * sharp); renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 58 : 38; camera.updateProjectionMatrix(); };
addEventListener("resize", fit); fit();

const W = await buildWorld(scene, game.level);
await loadFigures(["devotee", "shiva", "sword", "bow", "brute", "gajasura"]);
const devotee = new Actor(scene, "devotee", { glow: 0xffb070, scale: 1.08 }), iron = trishul(true); devotee.give(iron);
const shiva = new Actor(scene, "shiva", { glow: 0x7fc0ff, scale: 1.3 }), golden = trishul(); golden.userData.size = 1.3; golden.scale.setScalar(1.3); shiva.give(golden);
let hero = devotee, spear = iron, call = 0, cine = 0; const CINE = 4.2;                    // call: how fully Shiva is present
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.7, 26, 32, 1, true).translate(0, 13, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, t: { value: 0 } }, vertexShader: "varying vec2 u; varying float e; void main(){ u = uv; vec4 v = modelViewMatrix * vec4(position,1.); e = abs(dot(normalize(normalMatrix*normal), normalize(-v.xyz))); gl_Position = projectionMatrix * v; }", fragmentShader: "uniform float k, t; varying vec2 u; varying float e; void main(){ float s = .6 + .4*sin(u.x*60. + t*6.)*sin(u.x*23. - t*3.); gl_FragColor = vec4(vec3(.45,.8,1.5) * s * pow(clamp(e, 0., 1.), 1.5) * pow(clamp(1. - u.y, 0., 1.), 1.4) * k, 1.); }" })); scene.add(beam);
const aura = new THREE.PointLight(0x8fd0ff, 0, 16, 1.4); scene.add(aura);
const foes = new Map(); let boss = null, bossSword = null;

// ------------------------------------------------------------ sparks, rings, arrows
const MAX = 500, sparks = [], sg = new THREE.BufferGeometry(); sg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX * 3), 3)); sg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
const cloud = new THREE.Points(sg, new THREE.PointsMaterial({ map: W.dot, size: .42, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); cloud.frustumCulled = false; scene.add(cloud);
const burst = (x, y, z, n, colour, speed = 5, up = 2, life = .6) => { const c = new THREE.Color(colour); for (let i = 0; i < n && sparks.length < MAX; i++) { const a = Math.random() * 6.28, b = Math.random() * 2 - 1, r = Math.sqrt(1 - b * b), s = speed * (.4 + Math.random() * .8); sparks.push({ x, y, z, vx: Math.cos(a) * r * s, vy: b * s + up, vz: Math.sin(a) * r * s, t: life * (.6 + Math.random() * .8), life, c }); } };
const waves = []; const wave = (x, y, z, size, colour, time = .5) => { const m = new THREE.Mesh(new THREE.RingGeometry(.93, 1, 72), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(.8), transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); m.rotation.x = -Math.PI / 2; m.position.set(x, y + .08, z); scene.add(m); waves.push({ m, t: 0, time, size }); };
const arrows = []; const arrowMesh = () => { const g = new THREE.Group(), a = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .9), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.3, .3) })); a.rotation.x = Math.PI / 2; g.add(a); scene.add(g); return g; };
const slash = new THREE.Mesh(new THREE.RingGeometry(1.1, 2.7, 40, 1, 0, 2.6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { a: { value: 0 }, k: { value: 0 } }, vertexShader: "varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }", fragmentShader: "uniform float a, k; varying vec2 p; void main(){ float r = (length(p)-1.1)/1.6, t = atan(p.y,p.x)/2.6; float s = smoothstep(k-.75,k,t)*step(t,k); gl_FragColor = vec4(vec3(1.5,1.05,.5)*s*r*r*(1.-smoothstep(.9,1.,r))*a, 1.); }" })); scene.add(slash);
const mark = new THREE.Mesh(new THREE.RingGeometry(.3, .42, 32), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: .7, depthWrite: false })); mark.rotation.x = -Math.PI / 2; scene.add(mark);   // where a leap will land
const danger = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 1), new THREE.MeshBasicMaterial({ color: 0xff4020, transparent: true, opacity: 0, depthWrite: false })); danger.rotation.order = "YXZ"; danger.rotation.x = -Math.PI / 2; scene.add(danger);

// ------------------------------------------------------------ cards and story
const STORY = [
  ["story1", "Long ago Gajasura prayed in the mountains for power, and Brahma gave him a boon: no one who is ruled by desire could ever kill him."],
  ["gajasura", "He drove the gods from heaven. Then he came down upon Kashi, the city of light, and put out its lamps."],
  ["lamp", "By the river one young devotee of Shiva kept a single lamp burning before the linga. He took up his trishul and went to meet the night."],
];
const CALLED = [["call", "His own strength could not break the boon. So he closed his eyes and called to Shiva, who burned desire itself to ashes. And Shiva came."]];
const ENDING = [
  ["story3", "Raised on the trishul like a great umbrella, Gajasura saw at last who stood before him, and he was not afraid."],
  ["story3", "He asked only that Shiva wear his hide. Shiva agreed, and took a new name: Krittivasa, he who is clad in the hide."],
  ["ending", "And Shiva said: here in Kashi you will be a linga, Krittivaseshvara, and all who see it will be set free. The devotee lit the lamps again."],
];
let mode = "title", pages = null, page = 0, shake = 0, slow = 0, time = 0, last = 0, wonAt = 0, hintUntil = 0;
const card = $("#card"), text = $("#cardText"), go = $("#go");
const FILM = { story1: ["boon", 24], gajasura: ["kashi", 66], lamp: ["lamp", 62], call: ["call", 60], story3: ["hide", 42], ending: ["lamps", 38] }, film = $("#film"), reels = {}; let showing = "";      // and where to look on a tall screen, in per cent
const fetchFilms = names => names.forEach(n => { const f = FILM[n][0]; reels[f] ||= `assets/films/${f}.mp4`; fetch(reels[f]).then(r => r.ok ? r.blob() : Promise.reject()).then(b => { reels[f] = URL.createObjectURL(b); }).catch(() => {}); });
const roll = art => { if (art === showing) return; showing = art || ""; film.classList.remove("on"); film.pause(); if (!art) return; const [f, x] = FILM[art]; film.style.objectPosition = `${x}% 50%`; card.style.backgroundPosition = `${x}% 12%`; film.src = reels[f] || `assets/films/${f}.mp4`; film.onplaying = () => film.classList.add("on"); film.play().catch(() => {}); };
const showCard = (title, body, button, art) => { card.hidden = false; roll(art); card.querySelector("h1").textContent = title; card.querySelector("h1").hidden = !title; text.textContent = body; go.textContent = button; card.style.backgroundImage = art ? `url(assets/art/${art}.jpg)` : ""; card.classList.toggle("story", !!art); go.focus({ preventScroll: true }); };
const tell = (list, then) => { pages = { list, then }; page = 0; mode = "story"; $("#hud").hidden = true; showCard("", list[0][1], "Next", list[0][0]); };
const play = () => { mode = "playing"; roll(""); card.hidden = true; $("#hud").hidden = false; $("#touch").hidden = !isTouch; go.blur(); };
let pressedAt = -1000;
function press() {
  if (performance.now() - pressedAt < 350) return; pressedAt = performance.now(); sound.start(); sound.play("page");
  if (mode === "title") tell(STORY, () => { play(); sound.music("night"); });
  else if (mode === "story") { if (++page < pages.list.length) showCard("", pages.list[page][1], "Next", pages.list[page][0]); else pages.then(); }
  else if (mode === "paused") play();
  else if (mode === "end") { game.reset(); Object.assign(W, {}); level(); tell(STORY, () => { play(); sound.music("night"); }); }
}
const level = () => { for (const a of foes.values()) a.remove(); foes.clear(); boss?.remove(); boss = null; $("#bossBar").hidden = true; $("#touch [data-key=drum]").textContent = "Damaru"; };
go.addEventListener("click", press);
const hint = (t, s = 5) => { $("#hint").textContent = t; $("#hint").classList.add("on"); hintUntil = time + s; };
const say = (keys, touch) => isTouch ? touch : keys;

function hear(e) {
  const p = game.player;
  sound.event(e);
  if (e.type === "hit") { burst(e.x, e.y, e.z, e.big ? 26 : 14, 0xffb54a, e.big ? 8 : 5); shake = Math.max(shake, e.big ? .35 : .16); slow = e.big ? .09 : .045; foes.forEach(a => { if (Math.hypot(a.root.position.x - e.x, a.root.position.z - e.z) < .1) a.flash.value.setRGB(.9, .6, .3); }); if (boss && e.y > 8.5) boss.flash.value.setRGB(.28, .15, .08); }
  if (e.type === "defeat") burst(e.x, e.y + 1, e.z, 50, 0xff7a3a, 4, 3, 1);
  if (e.type === "hurt") { shake = .5; hero.flash.value.setRGB(.8, .1, .05); }
  if (e.type === "dash") burst(p.x, p.y + .8, p.z, 14, 0x7fb4ff, 2.5, .5, .45);
  if (e.type === "land" && e.speed > 6) wave(p.x, p.y, p.z, 1.5, 0xc8b28a, .35);
  if (e.type === "damaru") { wave(p.x, p.y, p.z, 7, 0x6fc8ff, .7); wave(p.x, p.y + .5, p.z, 5, 0xffffff, .5); shake = .3; }
  if (e.type === "foe") { const y = game.floor(e.x, e.z, 99); burst(e.x, y + 1, e.z, 40, 0x9a5cff, 3, 2, .9); wave(e.x, y, e.z, 1.6, 0x9a5cff, .8); }
  if (e.type === "turned") { burst(e.x, e.y, e.z, 8, 0xffe9a0, 3); if (!hear.told || time - hear.told > 14) { hear.told = time; hint("Brahma's boon turns the blow. Let him charge into a pillar.", 4); } }
  if (e.type === "slam") { wave(e.x, 7.2, e.z, 5.6, 0xff8a3a, .45); burst(e.x, 7.6, e.z, 40, 0xc9a06a, 7, 4); shake = .8; }
  if (e.type === "pillar" || e.type === "wall") { burst(e.x, 9, e.z, 80, 0xd9b98a, 8, 4, 1); shake = 1.1; slow = .12; if (e.type === "pillar") hint("He is down. Strike!", 3); }
  if (e.type === "shatter") burst(e.x, e.y, e.z, 12, 0xffc46a, 4);
  if (e.type === "splash") burst(e.x, game.level.waterY + .3, e.z, 40, 0x9fd8ff, 4, 6, .8);
  if (e.type === "shrine") { const s = W.shrines[e.index - 1]; burst(s.x, s.y + 1, s.z, 60, 0x7fd0ff, 2.5, 3, 1.2); hint("The shrine is lit. You are whole again.", 3); }
  if (e.type === "wake") { burst(p.x, p.y + 1, p.z, 50, 0x8fc4ff, 2.5, 2, 1); level(); }
  if (e.type === "fight" && e.index === 0) hint(say("J or click to strike, K to throw the trishul, Shift to dodge", "Strike, throw the trishul, and dodge when they raise a sword"), 7);
  if (e.type === "fight" && e.index === 1) hint(say("F: the damaru stuns all who are near, when the blue bar is half full", "The damaru stuns all who are near, when the blue bar is half full"), 7);
  if (e.type === "shiva") { sound.play("rings"); shake = .9; slow = .25; wave(p.x, p.y, p.z, 9, 0x8fd4ff, .9); wave(p.x, p.y + .1, p.z, 6, 0xffffff, .6); burst(p.x, p.y + 1.4, p.z, 110, 0xa8dcff, 6, 3, 1.3); if (!hear.called) { hear.called = true; tell(CALLED, play); } hint(game.boss.act === "last" ? say("Throw the trishul: K", "Throw the trishul") : "Shiva is with you. The boon cannot turn his blows.", 5); }
  if (e.type === "leave") { burst(p.x, p.y + 1.2, p.z, 70, 0xa8dcff, 3, 3, 1.2); }
  if (e.type === "rings") { hint("The moon and the river are whole."); shake = .4; }
  if (e.type === "boss") { fetchFilms(["call", "story3", "ending"]); boss = new Actor(scene, "gajasura", { glow: 0xff7a2a, scale: 1.2 }); bossSword = sword(3, 0xd6c08a); boss.give(bossSword); $("#bossBar").hidden = false;  shake = .6; sound.music("battle"); cine = CINE; $("#touch [data-key=drum]").textContent = "Shiva"; }
  if (e.type === "bossPhase") { shake = .8; burst(game.boss.x, 10, game.boss.z, 80, 0xff5a2a, 7, 3, 1); }
  if (e.type === "last") hint(p.shiva ? say("End it. Throw the trishul: K", "End it. Throw the trishul") : say("Only Shiva can end this. Call him: F", "Only Shiva can end this. Call him"), 60);
  if (e.type === "won") { wonAt = time; shake = 1; slow = .4; hear.called = false; $("#hint").classList.remove("on"); $("#bossBar").hidden = true; sound.music("dawn"); }
}

// ------------------------------------------------------------ drawing one frame
const eye = new THREE.Vector3(5.6, 2.3, 12.5), look = new THREE.Vector3(-2.2, 3.6, -4), A = new THREE.Vector3(), B = new THREE.Vector3();
let told = {};
function hints() {
  const p = game.player, once = (k, when, t, s) => { if (!told[k] && when) { told[k] = true; hint(t, s); } };
  once("move", mode === "playing", say("W A S D or arrow keys to walk", "Use the stick to walk"), 4);
  once("jump", p.z < -33 && game.level.gates[0].open, say("Space to leap. The ring shows where you will land.", "Leap. The ring shows where you will land."), 6);
  once("call", game.boss && p.tapas >= 100 && !p.shiva && !hear.called, say("The bar is full. Press F to call Shiva.", "The bar is full. Call Shiva."), 12);
  once("rings", p.z < -58, say("Stand by a wheel and press E. Make the picture whole.", "Stand by a wheel and turn it. Make the picture whole."), 7);
  const by = !game.ringsDone && game.level.rings.levers.some(l => Math.hypot(l.x - p.x, l.z - p.z) < 2); $("#touch [data-key=use]").hidden = !by;
}
function follow(dt) {
  const p = game.player, b = game.boss, m = W.mood; let yaw = m.yaw, dist = m.dist, high = m.high, up = m.up, rate = 3.2;
  const place = (x, y, z) => { A.set(x + Math.sin(yaw) * dist, y + high, z + Math.cos(yaw) * dist); B.set(x - Math.sin(yaw) * 4, y + up, z - Math.cos(yaw) * 4); };
  if (mode === "title") { A.set(5.6 + Math.sin(time * .1) * .5, 2.3, 12.5); B.set(-2.2, 3.6, -4); rate = 1.5; }
  else if (b && wonAt) { const k = time - wonAt; A.set(b.x + (b.x > 0 ? -1 : 1) * (6.5 - k * .3), 9.6, Math.min(b.z + 14, -108)); B.set(b.x, 11 + k * .12, b.z); }
  else if (cine > 0) { const k = 1 - cine / CINE; A.set(5 - k * 5, 9.2 + k * 1.5, p.z + 9 - k * 2); B.set(0, 11.2 - k * 1.2, -150); rate = 9; }      // the first sight of the stone Shiva and the moon
  else {
    if (game.fight) { high += 1.6; dist += .8; } if (!game.ringsDone && p.z < -58.5 && p.z > -71) { yaw *= .45; dist = 12; high = 4.2; }
    if (p.shiva) { dist -= 2.2; high -= 1.2; }
    place(p.x * (b ? .8 : .9), p.y, p.z); if (b) { B.x = (p.x * 1.4 + b.x * .6) / 2; B.z = Math.min(B.z, (p.z + b.z) / 2); }
  }
  if (camera.aspect < 1 && mode !== "title" && !cine) { A.y += 2.5; A.x += Math.sin(yaw) * 5; A.z += 6; }
  const k = 1 - Math.exp(-dt * rate); eye.lerp(A, k); look.lerp(B, k);
  shake = Math.max(0, shake - dt * 2.2); const s = shake * shake * .28; camera.position.set(eye.x + (Math.random() - .5) * s, eye.y + (Math.random() - .5) * s, eye.z); camera.lookAt(look);
}
function draw(dt) {
  const p = game.player; time += dt; const present = p.shiva > 0 || (wonAt && game.state === "won");
  if ((hero === shiva) !== !!present) { const was = hero; hero = present ? shiva : devotee; spear = present ? golden : iron; hero.root.rotation.y = was.root.rotation.y; hero.flash.value.setRGB(.5, .8, 1.2); }
  for (const a of [devotee, shiva]) { a.root.visible = a.hold.visible = a === hero; }
  call += ((present ? 1 : 0) - call) * Math.min(1, dt * 3); beam.visible = call > .02; beam.position.set(p.x, p.y, p.z); beam.material.uniforms.k.value = call * (p.drum ? 1.1 : .10); beam.material.uniforms.t.value = time; aura.position.set(p.x, p.y + 2, p.z); aura.intensity = call * 12; grade.uniforms.call.value = call; grade.uniforms.tint.value.copy(W.mood.haze);
  if (present && Math.random() < dt * 40) burst(p.x + (Math.random() - .5) * 1.4, p.y + Math.random() * 2.4, p.z + (Math.random() - .5), 1, 0x9fd8ff, .6, 1.4, .8);
  hero.root.position.set(p.x, p.y, p.z); const g = Math.atan2(Math.sin(p.facing - hero.root.rotation.y), Math.cos(p.facing - hero.root.rotation.y)); hero.root.rotation.y += g * (1 - Math.exp(-dt * 18));
  if (mode === "title") hero.root.rotation.y = -2.5;
  poseShiva(hero, p, time, dt, g); hero.settle(); if (!present) hero.root.visible = !(p.safe > .1 && p.hurtTime <= 0 && !p.dash && !p.drum && mode === "playing" && Math.sin(time * 34) > .55);
  if (p.trishul) { const t = p.trishul; spear.position.set(t.x, t.y, t.z); spear.rotation.set(Math.PI / 2, 0, 0); spear.rotation.order = "YXZ"; spear.rotation.y = Math.atan2(t.dx, t.dz); spear.rotation.z = time * 22; if (Math.random() < .7) burst(t.x, t.y, t.z, 1, 0xffd27a, .5, 0, .4); }
  else spear.rotation.order = "XYZ";
  const a = p.attack; slash.visible = !!a && a.t > a.move.from * .7 && (a.step < 2 || hero === shiva); if (a && a.step === 2 && hero !== shiva && a.t > .27 && !a.struck) { a.struck = true; const x = p.x + Math.sin(p.facing) * 1.5, z = p.z + Math.cos(p.facing) * 1.5; wave(x, p.y, z, 3, 0xffc070, .4); burst(x, p.y + .2, z, 22, 0xe0b080, 4, 2.5, .5); shake = Math.max(shake, .28); }
  if (slash.visible) { const k = (a.t - a.move.from * .7) / (a.move.to - a.move.from * .7 + .1); slash.position.set(p.x, p.y + 1.1, p.z); slash.scale.setScalar(a.step === 2 ? 1.25 : 1); slash.rotation.set(-Math.PI / 2, 0, 0); slash.rotation.order = "YXZ"; slash.rotation.y = p.facing + Math.PI / 2 - 1.3 + Math.PI; slash.scale.y *= a.step === 1 ? -1 : 1; if (a.step === 1) slash.rotation.y += 2.6 - Math.PI * 0; slash.material.uniforms.k.value = k * 1.7; slash.material.uniforms.a.value = Math.max(0, 1.3 - k * .9); }
  const under = p.ground ? null : game.floor(p.x, p.z, p.y + .1, .15); mark.visible = under !== null; if (mark.visible) mark.position.set(p.x, under + .04, p.z);

  for (const f of game.foes) {
    let o = foes.get(f.id);
    if (!o) { o = new Actor(scene, f.kind, { glow: 0xff6a3a }); o.give({ sword, bow, brute: mace }[f.kind](f.kind === "brute" ? 1.4 : 1.15), f.kind === "bow" ? "handL" : "handR"); foes.set(f.id, o); }
    o.root.position.set(f.x, f.y, f.z); o.root.rotation.y = f.facing; const s = f.born > 0 ? 1 - f.born / .8 : f.hp <= 0 ? Math.max(.01, Math.min(1, f.dying * 2)) : 1; o.root.scale.setScalar(Math.max(.01, s)); o.hold.visible = s > .5;
    poseFoe(o, f, dt, time); o.settle(); if (f.act) o.flash.value.setRGB(.25 * f.act.t, .05 * f.act.t, 0);
  }
  for (const [id, o] of foes) if (!game.foes.some(f => f.id === id)) { o.remove(); foes.delete(id); }
  danger.material.opacity = 0;
  if (game.boss && boss) {
    const b = game.boss, up = wonAt ? Math.min(3.4, (time - wonAt) * .9) : 0; boss.root.position.set(b.x, b.y + up, b.z); boss.root.rotation.y = b.facing;
    poseBoss(boss, b, dt, time); boss.settle(); if (wonAt) { const k = Math.min(.42, (time - wonAt) * .08); boss.flash.value.setRGB(k, k * .8, k * .45); boss.hold.visible = false; if (Math.random() < .5) burst(b.x, b.y + up + 2.5, b.z, 3, 0xffc870, 4.5, 2, 1.2); spear.position.set(b.x, b.y + up - 1.6, b.z + .3); spear.rotation.set(0, time * .6, 0); spear.scale.setScalar(2.2); } else spear.scale.setScalar(spear.userData.size || 1);
    if (b.act === "aim" || b.act === "charge") { danger.position.set(b.x + Math.sin(b.facing) * 8, b.y + .05, b.z + Math.cos(b.facing) * 8); danger.rotation.y = b.facing; danger.scale.y = 16; danger.material.opacity = b.act === "aim" ? .28 : .1; }
    if (b.act === "slam") boss.flash.value.setRGB(.2, .04, 0);
    $("#bossBar i").style.transform = `scaleX(${b.hp / b.maxHp})`;
  } else spear.scale.setScalar(spear.userData.size || 1);
  while (arrows.length < game.shots.length) arrows.push(arrowMesh());
  arrows.forEach((m, i) => { const s = game.shots[i]; m.visible = !!s; if (s) { m.position.set(s.x, s.y, s.z); m.rotation.y = s.a; } });

  const pos = sg.attributes.position, col = sg.attributes.color;
  for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.t -= dt; if (s.t <= 0) { sparks.splice(i, 1); continue; } s.vy -= 5 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; }
  if (Math.random() < dt * 14) sparks.push({ x: p.x + (Math.random() - .5) * 26, y: p.y + Math.random() * 3, z: p.z - Math.random() * 18, vx: .3, vy: 1.6, vz: 0, t: 1.6, life: 2, c: new THREE.Color(0xff9a4a) });
  for (let i = 0; i < MAX; i++) { const s = sparks[i]; if (s) { pos.setXYZ(i, s.x, s.y, s.z); const f = Math.min(1, s.t / s.life * 1.6); col.setXYZ(i, s.c.r * f * 1.6, s.c.g * f * 1.6, s.c.b * f * 1.6); } else pos.setXYZ(i, 0, -99, 0); } pos.needsUpdate = col.needsUpdate = true;
  for (let i = waves.length - 1; i >= 0; i--) { const w = waves[i]; w.t += dt; const k = w.t / w.time; if (k >= 1) { w.m.removeFromParent(); w.m.geometry.dispose(); w.m.material.dispose(); waves.splice(i, 1); } else { w.m.scale.setScalar(w.size * (1 - (1 - k) ** 3)); w.m.material.opacity = 1 - k; } }

  follow(dt); camera.updateMatrixWorld(); updateWorld(W, game, p, time, dt, camera, renderer, mode !== "title" && !cine, call);
  $(".life i").style.transform = `scaleX(${Math.max(0, p.hp / p.maxHp)})`; $(".tapas i").style.transform = `scaleX(${p.tapas / 100})`; $(".tapas").classList.toggle("ready", p.shiva > 0 || p.tapas >= (game.boss ? 100 : 50));
  if (time > hintUntil) $("#hint").classList.remove("on");
}

function step(dt) {
  let input;
  if (KV.auto && mode === "playing") input = KV.auto(dt);
  else { input = readInput(); const { x, z } = input, c = Math.cos(W.mood.yaw), s = Math.sin(W.mood.yaw); input.x = x * c + z * s; input.z = z * c - x * s; }       // up is always away from the camera
  if (mode === "playing") {
    if (input.pause) { mode = "paused"; showCard("Paused", "", "Go on"); }
    else if (cine > 0) { cine = Math.max(0, cine - dt); if (input.jump || input.attack) cine = 0; }
    else {
      hints(); slow = Math.max(0, slow - dt); const k = slow > 0 ? .12 : 1; let left = dt * k, first = true;
      while (left > 1e-5) { const d = Math.min(left, 1 / 60); game.update(d, first ? input : { x: input.x, z: input.z }); left -= d; first = false; }
      for (const e of game.events.splice(0)) hear(e);
      if (wonAt && time - wonAt > 6) { tell(ENDING, () => { mode = "end"; showCard("The Last Lamp", "Kashi is lit again.", "Play again", "ending"); }); wonAt = 0; }
    }
  } else if (input.jump || input.attack && document.activeElement !== go && false || input.pause && mode === "paused") press();
  draw(dt);
}
addEventListener("keydown", e => { if (e.code === "Enter" && !card.hidden && document.activeElement !== go) press(); });
document.addEventListener("visibilitychange", () => { sound.hush(document.hidden); if (document.hidden && mode === "playing") { mode = "paused"; showCard("Paused", "", "Go on"); } });
let frames = 0, spent = 0;
renderer.setAnimationLoop(t => { const gap = t - last, dt = Math.min(.05, gap / 1000 || .016); last = t; if (gap < 250) { frames++; spent += gap; } if (frames >= 90) { if (spent / frames > 24 && sharp > .55) { sharp *= .82; fit(); } frames = spent = 0; } step(dt); composer.render(); });
showCard("The Last Lamp", "A Night in Kashi", "Begin"); go.disabled = false; fetchFilms(["story1", "gajasura", "lamp"]); document.body.classList.add("ready");
window.KV = { game, auto: null, step, draw, press, get mode() { return mode; }, camera, renderer, composer, get hero() { return hero; }, W };             // for the tests
