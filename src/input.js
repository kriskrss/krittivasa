/* Keyboard, mouse, controller and touch, read as one set of buttons. */
const KEYS = { Space: "jump", KeyJ: "attack", KeyK: "throw", ShiftLeft: "dash", ShiftRight: "dash", KeyL: "dash", KeyF: "drum", KeyE: "use" };
const PAD = { 0: "jump", 1: "dash", 2: "attack", 3: "throw", 4: "drum", 5: "drum", 9: "pause", 12: "use" };
const held = new Set(), fresh = new Set(), padWas = {};
const stick = { x: 0, z: 0 };
export const isTouch = matchMedia("(pointer: coarse)").matches;

addEventListener("keydown", e => { if (e.repeat) return; held.add(e.code); if (KEYS[e.code]) { fresh.add(KEYS[e.code]); if (e.code === "Space" && e.target.tagName !== "BUTTON") e.preventDefault(); } if (e.code === "Escape" || e.code === "KeyP") fresh.add("pause"); });
addEventListener("keyup", e => held.delete(e.code));
addEventListener("blur", () => { held.clear(); stick.x = stick.z = 0; });
const view = document.getElementById("view");
view.addEventListener("mousedown", e => fresh.add(e.button === 2 ? "throw" : "attack"));
view.addEventListener("contextmenu", e => e.preventDefault());

const base = document.getElementById("stick"), knob = base.firstElementChild;
const drag = e => {
  const r = base.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / 50, y = (e.clientY - r.top - r.height / 2) / 50;
  const n = Math.hypot(x, y); if (n > 1) { x /= n; y /= n; }
  stick.x = x; stick.z = y; knob.style.transform = `translate(${x * 40}px, ${y * 40}px)`;
};
base.addEventListener("pointerdown", e => { base.setPointerCapture(e.pointerId); drag(e); });
base.addEventListener("pointermove", e => { if (base.hasPointerCapture(e.pointerId)) drag(e); });
for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) base.addEventListener(t, () => { stick.x = stick.z = 0; knob.style.transform = ""; });
for (const b of document.querySelectorAll("#touch button")) b.addEventListener("pointerdown", e => { e.preventDefault(); fresh.add(b.dataset.key); });

/* The presses since the last call, and where the stick is. */
export function readInput() {
  const on = (...c) => c.some(k => held.has(k)) ? 1 : 0;
  const i = { x: on("KeyD", "ArrowRight") - on("KeyA", "ArrowLeft") + stick.x, z: on("KeyS", "ArrowDown") - on("KeyW", "ArrowUp") + stick.z };
  const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (pad) {
    const [x, z] = pad.axes; if (Math.hypot(x, z) > 0.2) { i.x += x; i.z += z; }
    for (const [n, name] of Object.entries(PAD)) { const down = !!pad.buttons[n]?.pressed; if (down && !padWas[n]) fresh.add(name); padWas[n] = down; }
  }
  for (const f of fresh) i[f] = true;
  fresh.clear();
  return i;
}
