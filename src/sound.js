/* Sounds named after what happens in the game. A sound that is missing is simply not heard. */
const NAMES = ["swing", "heavy", "throw", "catch", "hit", "bigHit", "dash", "jump", "land", "hurt", "splash", "damaru", "foe", "defeat", "foeSwing", "arrow", "shatter", "ring", "rings", "gate", "shrine", "wake", "boss", "slam", "charge", "pillar", "turned", "won", "page"];
const EVENT = { fight: null, windup: null, bossWindup: null, bossUp: null, wall: "pillar", bossPhase: "boss", last: "boss", fall: "hurt" };
let ctx, out, song, wanted; const buffers = {}, tracks = {}, lastAt = {};
export const sound = {
  start() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)(); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
    for (const n of NAMES) fetch(`assets/audio/${n}.m4a`).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => ctx.decodeAudioData(b)).then(b => { buffers[n] = b; }).catch(() => {});
  },
  play(n, vol = 1) {
    if (!ctx || !buffers[n] || ctx.currentTime - (lastAt[n] ?? -1) < .045) return; lastAt[n] = ctx.currentTime;
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buffers[n]; s.playbackRate.value = ["page", "won", "boss", "rings"].includes(n) ? 1 : .94 + Math.random() * .12; g.gain.value = vol; s.connect(g).connect(out); s.start();
  },
  event(e) { const n = e.type === "swing" && e.step === 2 ? "heavy" : e.type === "hit" && e.big ? "bigHit" : e.type in EVENT ? EVENT[e.type] : e.type; if (n && !(n === "land" && e.speed < 6)) this.play(n); },
  music(n) {
    if (!ctx || wanted === n) return; wanted = n; const old = song;
    if (old) { old.g.gain.linearRampToValueAtTime(0, ctx.currentTime + 1.5); setTimeout(() => old.el.pause(), 1600); }
    const t = tracks[n] ||= (() => { const el = new Audio(`assets/audio/${n}.m4a`); el.loop = n !== "dawn"; const g = ctx.createGain(); ctx.createMediaElementSource(el).connect(g).connect(ctx.destination); return { el, g }; })();
    t.g.gain.cancelScheduledValues(ctx.currentTime); t.g.gain.setValueAtTime(0, ctx.currentTime); t.g.gain.linearRampToValueAtTime(.55, ctx.currentTime + 2); t.el.currentTime = 0; t.el.play().catch(() => {}); song = t;
  },
  hush(h) { if (ctx) h ? ctx.suspend() : ctx.resume(); },
};
