"""Music and sounds:  python tools/make_audio.py [name ...]      Raga Bhairav: S r G m P d N."""
import subprocess, sys, wave
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
import synth as s
from synth import SR, tt, noise, band, low, high, bell, conch, frame, dhol, tabla, manjira, strings, bansuri, pluck, parse, chord, Mix

OUT = Path(__file__).resolve().parent.parent / "assets" / "audio"; SA = 50                       # D below the middle of a man's voice


def damaru(vel=.5, f=330):
    """The little hourglass drum: two knotted cords, and a squeeze that bends the note."""
    return s._membrane(f, [(1, 1, 16), (1.6, .45, 24), (2.4, .25, 34)], .22, .35, .05, .8, (900, 5200)) * vel


def rattle(dur, rate=15, vel=.5, grow=True):
    out = np.zeros(int((dur + .3) * SR)); n = int(dur * rate)
    for i in range(n):
        x = damaru(vel * (.55 + .45 * (i / n if grow else 1)) * (1 if i % 2 else .8), 330 if i % 2 else 285); k = int((i / rate + s.rng.uniform(0, .006)) * SR); out[k:k + len(x)] += x
    return out


def tune(m, text, beat, at, octave=1, vel=.4, pan=0., send=.35):
    """One or more breaths of flute; a rest ends a breath."""
    t, breath, start = at, [], at
    for semi, n, g in parse(text) + [(None, 0, False)]:
        if semi is None:
            if breath: m.add(bansuri(breath, vel), start, pan, 1, send)
            breath = []; t += n * beat; start = t
        else: breath.append((SA + 12 * octave + semi, n * beat, g)); t += n * beat


def night():
    b, bars = .92, 16; m = Mix(b * 8 * bars)
    for i in range(bars * 2):
        for k, n in enumerate((-5, 0, 0, -12)): m.add(pluck("tanpura", SA + n, 5.5, .20), (i * 4 + k) * b, (-.3, -.1, .1, .3)[k], 1, .3)
    for i, c in enumerate(["S, P, S", "S, P, S", "m, d, S", "P, r G"] * 4): m.add(strings([SA + 12 + d for d in chord(c)], b * 8, .13, 1.8, 900), i * 8 * b, 0, 1, .4)
    A = "S4 r~2 S2 | G4 m~2 G2 | r~6 S1 -1 | -8 | G2 m2 P4 | d~5 P2 -1 | m2 G2 r~3 -1 | S6 -2"
    B = "P4 d~2 P2 | N2 S'5 -1 | r'~3 S'2 N1 d2 | P6 -2 | m2 P2 d~3 -1 | P2 m2 G3 -1 | G~2 m1 G1 r~4 | S6 -2"
    tune(m, A, b, 0); tune(m, B, b, 64 * b, vel=.36, pan=.1)
    for i in range(bars):
        m.add(frame(.38), i * 8 * b, 0, 1, .3); m.add(frame(.20), (i * 8 + 5) * b, .1, 1, .3)
        if i % 2: m.add(rattle(b * .9, 13, .045), (i * 8 + 7) * b, -.4, 1, .5)
        if i % 4 == 0: m.add(bell(74, 5, .10), i * 8 * b, .4, 1, .7)
        if i >= 8:
            for k, st in ((1, "t"), (3, "n"), (4, "g"), (6, "n"), (6.5, "k")): m.add(tabla(st, 74, .12), (i * 8 + k) * b, .2, 1, .3)
    n = m.n; w = low(noise(n), 420) * (.6 + .4 * np.sin(np.arange(n) * 2 * np.pi * 9 / n)); m.dry[:n] += w[:, None] * .02                          # the river
    return m.render(3.2, 2600), -20


def battle():
    b, bars = .205, 32; m = Mix(b * 14 * bars)                                                   # seven beats, counted three, two, two
    chords = ["S, P, S", "S, P, S", "r, m, d,", "S, P, S", "G, P, S", "m, d, S", "r, m, d,", "P, N, r"]
    for i in range(bars):
        t0, big = i * 14 * b, i % 16 >= 8
        for k in range(14):
            if k in (0, 6, 10): m.add(dhol("O", .52 if k == 0 else .40), t0 + k * b, 0, 1, .15)
            elif k in (3, 5, 8, 9, 12, 13) and (i % 4 or k > 5): m.add(dhol("x", .16 if k % 2 else .22), t0 + k * b, .15, 1, .15)
            if i >= 4: m.add(damaru(.10 + .05 * (k % 2 == 0), 330 if k % 2 else 285), t0 + k * b, -.35, 1, .2)
        c = [SA + d for d in chord(chords[i % 8])]
        for k in (0, 3, 6, 8, 10, 12): m.add(strings([c[0], c[0] + 12], b * 1.4, .34 if k in (0, 6, 10) else .2, .02, 2200), t0 + k * b, -.1, 1, .15)
        if big: m.add(strings([x + 12 for x in c], b * 14, .20, .25, 1900), t0, .1, 1, .3)
        if i % 8 == 0: m.add(conch(SA + 7 if i % 16 else SA, 2.6, .20), t0, -.2, 1, .6); m.add(manjira(.35), t0, .4, 1, .5)
        if i % 4 == 3: m.add(rattle(b * 6, 1 / b * 2, .16), t0 + 8 * b, .3, 1, .3)
    R = "S'3 r'3 G'2 r'2 S'4 | N3 S'3 r'6 -2 | m'3 G'3 r'2 G'2 r'4 | S'12 -2 | P3 d3 N2 S'2 r'4 | G'3 r'3 S'2 N2 d4 | m3 P3 d2 N2 r'4 | S'12 -2"
    for at in (8, 24): tune(m, R, b, at * 14 * b, 0, .5, .1, .3); tune(m, R, b, at * 14 * b, 1, .26, -.15, .4)
    return m.render(1.7, 3400), -17


def dawn():
    b = .8; m = Mix(b * 64, 9)
    for i in range(16):
        for k, n in enumerate((-5, 0, 0, -12)): m.add(pluck("tanpura", SA + n, 5.5, .2), (i * 4 + k) * b, (-.3, -.1, .1, .3)[k], 1, .3)
    for i, c in enumerate(["S, G, P,", "m, D, S", "P, R G", "S G P", "D, S m", "P, R N", "S, G, P,", "S G P"]): m.add(strings([SA + 12 + d for d in chord(c)], b * 8, .22, 1.4, 1500), i * 8 * b, 0, 1, .4)
    tune(m, "S2 G2 P4 | D3 P2 m2 -1 | G2 R2 N,2 R2 | G6 -2 | m2 D2 S'4 | R'3 S'1 N2 R'2 | S'3 N1 D2 P2 | S'7 -1", b, 0, vel=.42)
    for i in range(8): m.add(bell((74, 81, 78, 86)[i % 4], 5, .13), i * 8 * b, .3 * (-1) ** i, 1, .7); m.add(manjira(.14), (i * 8 + 4) * b, -.3, 1, .5); m.add(frame(.26), i * 8 * b, 0, 1, .3)
    m.add(conch(SA + 12, 4, .22), 0, 0, 1, .7)
    return m.render(3.4, 3200, fold=False), -19


# ---------------------------------------------------------------- effects
def put(dur, *parts):
    out = np.zeros(int(dur * SR))
    for at, g, x in parts:
        x = x.mean(1) if x.ndim == 2 else x; i = int(at * SR); x = x[:len(out) - i]; out[i:i + len(x)] += x * g
    return out


def whoosh(dur, f0, f1, peak=.45):
    n = int(dur * SR); t = np.arange(n) / n; x, out = noise(n), np.zeros(n); c = np.log(f0) + (np.log(f1) - np.log(f0)) * t
    for f in np.geomspace(min(f0, f1) * .7, max(f0, f1) * 1.4, 12): out += band(x, f * .86, f * 1.16, 1) * np.exp(-((np.log(f) - c) / .3) ** 2)
    out *= np.where(t < peak, np.sin(np.pi / 2 * t / peak), np.cos(np.pi / 2 * (t - peak) / (1 - peak))) ** 1.6; return out / np.abs(out).max()


def thud(f, dur, bend=1.2, decay=11): t = tt(dur); return np.sin(s.TAU * np.cumsum(f * (1 + bend * np.exp(-t / .02))) / SR) * np.exp(-t * decay)
def grit(dur, f0, f1, decay=6, dens=.02): t = tt(dur); return band(noise(len(t)) * (s.rng.random(len(t)) < dens) * 6, f0, f1) * np.exp(-t * decay)
def ring(f, dur, decay=5): t = tt(dur); return sum(a * np.sin(s.TAU * f * r * t) * np.exp(-t * decay * (1 + i * .4)) for i, (r, a) in enumerate(((1, 1), (2.76, .6), (5.4, .35), (8.9, .2))))
def growl(f0, f1, dur):
    t = tt(dur); f = np.interp(t, [0, dur * .3, dur], [f0, f1, f0 * .8]) * (1 + .03 * low(noise(len(t)), 25) * 6); ph = s.TAU * np.cumsum(f) / SR
    x = np.tanh(sum(np.sin(k * ph) / k for k in range(1, 14)) * (1.2 + .5 * np.sin(s.TAU * 27 * t))); return (band(x, 180, 900) + .5 * band(x, 1200, 2600) + .5 * low(x, 160)) * np.sin(np.pi * np.clip(t / dur, 0, 1)) ** .5


def rec(program, note, dur, speed=1.0, bank=0, hard=112):
    """A recorded instrument from the soundfont, in mono; speed below 1 makes it bigger and slower. Bank 128 is the drum kit."""
    fs, font = s._player(); fs.program_select(0, font, bank, program); fs.cc(0, 120, 0); fs.get_samples(4096); fs.noteon(0, note, hard)
    x = fs.get_samples(int(dur * speed * SR) + 2000).reshape(-1, 2).mean(1) / 32768.; fs.noteoff(0, note); fs.cc(0, 120, 0)
    i = np.arange(int(dur * SR)) * speed; x = np.interp(i, np.arange(len(x)), x); return s.edges(x / max(np.abs(x).max(), 1e-6), .0005, min(.08, dur * .3))


def kit(note, dur, speed=1.0): return rec(48, note, dur, speed, 128)                                # the orchestral drums and cymbals
def taiko(dur, speed=1.0, note=45): return rec(116, note, dur, speed)
def cymbal(dur, speed=1.0): return kit(49, dur, speed)
def steel(dur, speed=1.0): return .6 * high(kit(53, dur, speed), 1400) + .5 * high(kit(81, dur, speed * .8), 1200)     # ride bell and triangle: a blade
def stone(dur, n, spread, f=1.0):
    """Loose stone: many small knocks of wood and drum, slowed down, scattered in time."""
    out = np.zeros(int(dur * SR))
    for _ in range(n):
        at = min(dur * .85, s.rng.exponential(spread)); k = low(kit(int(s.rng.choice([76, 77, 75, 41, 43])), .22, s.rng.uniform(.28, .7) * f), 2600); i = int(at * SR); k = k[:len(out) - i]; out[i:i + len(k)] += k * s.rng.uniform(.15, .8) * np.exp(-at / dur * 1.6)
    return out
def rumble(dur, f=150): n = int(dur * SR); x = low(noise(n), f); return x / np.abs(x).max() * np.sin(np.pi * np.arange(n) / n) ** .6
def r(a, b): return s.rng.uniform(a, b)                                                             # every version comes out a little different


# name: (how many versions, how much of the courtyard's echo, the recipe)
SFX = dict(
    swing=(3, .10, lambda: put(.42, (0, 1, whoosh(r(.24, .30), r(380, 520), r(1900, 2500))), (.03, .10, steel(.38, r(.9, 1.1))))),
    heavy=(2, .16, lambda: put(.8, (0, 1, whoosh(.46, 200, 1500, .6)), (.02, .5, whoosh(.5, 90, 420, .6)), (.12, .16, steel(.65, .75)))),
    throw=(2, .22, lambda: put(1.0, (0, 1, whoosh(.5, 350, 2800, .22)), (0, .30, steel(.9, r(.85, .95))), *[(.10 + i * .09, .45 - i * .07, whoosh(.10, 700, 1500)) for i in range(5)])),
    catch=(1, .10, lambda: put(.5, (0, .8, kit(63, .2, .8)), (0, .5, steel(.45, 1.15)), (0, .5, taiko(.2, 1.7)))),
    hit=(4, .14, lambda: put(.6, (0, 1, taiko(.35, r(1.35, 1.7))), (0, .75, kit(38, .16, r(.6, .8))), (0, .30, steel(.55, r(.95, 1.25))), (0, .35, grit(.09, 900, 5200, 30, .3)))),
    bigHit=(2, .28, lambda: put(1.3, (0, 1.2, taiko(.9, r(.85, .95))), (0, .8, kit(36, .4, .7)), (0, .7, kit(38, .25, .5)), (0, .35, steel(1.2, .7)), (0, .28, high(cymbal(1.0, .8), 900)))),
    dash=(2, .08, lambda: put(.42, (0, 1, whoosh(.32, r(220, 300), 1400, .25)), (.02, .22, high(kit(70, .15, .7), 1500)))),
    jump=(2, .06, lambda: put(.34, (0, .7, whoosh(.26, 240, 900, .3)), (0, .5, low(kit(64, .16, .6), 900)))),
    land=(2, .10, lambda: put(.4, (0, 1, low(kit(41, .3, r(.7, .85)), 800)), (0, .45, high(low(kit(70, .14, .5), 5000), 700)))),
    hurt=(2, .12, lambda: put(.6, (0, 1.1, taiko(.4, 1.1)), (0, .8, low(kit(36, .3, .8), 700)), (0, .25, steel(.4, .8)))),
    splash=(1, .16, lambda: put(1.6, (0, 1, low(high(cymbal(.8, .55), 300), 3800)), (0, .9, taiko(.4, .9)), (.05, .9, grit(1.4, 400, 3200, 3.2, .06)), (.02, .7, whoosh(.6, 1700, 350, .1)))),
    damaru=(1, .34, lambda: put(2.2, (0, .9, rattle(.7, 19, .7)), *[(i / 19, .35, kit(62 if i % 2 else 63, .12, 1.25)) for i in range(13)], (.74, 1.4, taiko(1.3, .62)), (.74, .3, high(cymbal(1.3, .6), 500)), (.74, .35, bell(62, 1.3, .8)))),
    foe=(2, .30, lambda: put(1.4, (0, .8, whoosh(.9, 140, 760, .7)), (.05, .9, growl(r(62, 76), r(88, 104), 1.0)), (.1, .6, taiko(.9, .75)), (.55, .25, steel(.8, .6)))),
    defeat=(2, .30, lambda: put(1.5, (0, .9, taiko(.9, .95)), (0, .7, growl(r(120, 140), 66, .6)), (.12, .7, whoosh(1.0, 1600, 220, .15)), (.10, .7, stone(1.2, 16, .3, 1.3)), (.2, .12, high(cymbal(1.2, 1.1), 2500)))),
    foeSwing=(3, .10, lambda: put(.44, (0, 1, whoosh(r(.28, .34), r(200, 280), r(1000, 1400))), (.05, .10, steel(.35, .7)))),
    arrow=(2, .14, lambda: put(.6, (0, .6, rec(45, 40, .3, .9)), (.01, .9, whoosh(.36, 1500, 3400, .15)))),
    shatter=(2, .14, lambda: put(.6, (0, .9, kit(76, .2, .9)), (.02, .6, kit(77, .2, .7)), (0, .35, steel(.5, 1.4)), (.03, .5, grit(.25, 1500, 6000, 14, .15)))),
    ring=(1, .30, lambda: put(1.6, (0, .8, rumble(.9, 240)), (0, 1, stone(.95, 24, .5, .7)), (.8, 1.3, low(taiko(.6, .8), 1500)), (.8, .4, kit(77, .3, .4)))),
    rings=(1, .45, lambda: put(4.5, *[(i * .16, .55, rec(14, m, 3.6)) for i, m in enumerate((62, 66, 69, 74, 78, 81))], (0, .3, conch(62, 2.6, .5)), (0, .5, taiko(1.5, .6)), (0, .2, high(cymbal(3, .7), 1500)))),
    gate=(1, .38, lambda: put(3.0, (0, 1, rumble(2.1, 170)), (0, .9, stone(2.2, 46, 1.0, .6)), (.05, .16, growl(150, 120, 1.7)), (2.0, 1.6, taiko(.9, .55)), (2.0, .8, kit(36, .6, .55)))),
    shrine=(1, .45, lambda: put(3.8, (0, .7, rec(14, 74, 3.4)), (.14, .5, rec(14, 81, 3.2)), (.32, .35, rec(9, 86, 2)), (0, .3, bell(62, 3.5, .5)), (0, .18, whoosh(1.4, 400, 1600, .6)))),
    wake=(1, .40, lambda: put(3.0, (0, .5, conch(57, 1.9, .5)), (.3, .5, rec(14, 69, 2.6)), (0, .5, taiko(1, .6)))),
    boss=(1, .42, lambda: put(3.4, (0, 1, growl(56, 112, 2.3)), (0, .7, growl(84, 150, 2.0)), (0, .4, conch(50, 2.2, .4)), (0, 1.4, taiko(1.6, .5)), (.28, 1.1, taiko(1.6, .5)), (0, .25, high(cymbal(2.5, .5), 400)))),
    slam=(2, .36, lambda: put(2.0, (0, 1.6, taiko(1.5, .45)), (0, 1, kit(36, .8, .5)), (0, .5, low(cymbal(1.4, .45), 2500)), (.03, .9, stone(1.6, 30, .4, .8)), (0, .5, rumble(1.0, 110)))),
    charge=(1, .30, lambda: put(1.7, (0, .9, growl(90, 185, 1.2)), (0, .5, growl(135, 260, 1.0)), *[(i * .15, 1, taiko(.4, .62 + .03 * (i % 2))) for i in range(8)], (0, .5, rumble(1.5, 120)))),
    pillar=(1, .40, lambda: put(3.0, (0, 1.6, taiko(1.5, .42)), (0, .8, kit(38, .4, .35)), (0, 1.2, stone(2.6, 80, .7, .7)), (.3, 1, taiko(1, .6)), (.62, .8, taiko(1, .5)), (0, .7, rumble(2.2, 130)), (0, .3, low(cymbal(2, .4), 1800)))),
    turned=(2, .22, lambda: put(1.2, (0, .9, steel(1.1, r(.7, .8))), (0, .6, kit(56, .4, .8)), (0, .5, kit(76, .12, 1)))),
    won=(1, .45, lambda: put(5, (0, .9, bell(50, 4.6, .8)), (0, .7, conch(62, 3.6, .5)), (0, 1.3, taiko(2, .5)), (.2, .5, rec(14, 74, 4)), (0, .25, high(cymbal(4, .6), 900)))),
    page=(1, .12, lambda: put(.5, (0, .5, whoosh(.3, 1200, 2600, .4)), (0, .4, rec(9, 86, .45)))))
MUSIC = dict(night=night, battle=battle, dawn=dawn)


def make(name):
    s.seed(sum(map(ord, name)) * 7 + len(name)); OUT.mkdir(parents=True, exist_ok=True)
    if name in MUSIC:
        x, level = MUSIC[name](); x = x * 10 ** ((level - 20 * np.log10(np.sqrt((x ** 2).mean()))) / 20); x = np.tanh(x * 1.05) / 1.05
    else:
        dry = s.edges(high(SFX[name.rstrip("0123456789")][2](), 32), .0005, .05); dry /= np.sqrt(np.mean(np.sort(np.abs(dry))[-len(dry) // 8:] ** 2)); wet = SFX[name.rstrip("0123456789")][1]
        dry = np.tanh(dry * .55); n = int(1.5 * SR * min(1, wet * 2.6)); tail = s.room(1.5, 2800); d = np.pad(dry, (0, n)); x = np.stack([np.convolve(np.fft.irfft(np.fft.rfft(d, 2 ** 19) * np.fft.rfft(tail[:, c], 2 ** 19))[:len(d)], [1]) for c in (0, 1)], 1)
        x = d[:, None] + x * wet * .75; x = s.edges(x.T, .0005, .08).T if x.ndim == 1 else x * np.minimum(1, np.arange(len(x))[::-1] / (.12 * SR))[:, None]; x = x / np.abs(x).max() * .82
    w = OUT / f"{name}.wav"
    with wave.open(str(w), "wb") as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(w), "-c:a", "aac", "-b:a", "128k" if name in MUSIC else "96k", str(w.with_suffix(".m4a"))], check=True, stdin=subprocess.DEVNULL); w.unlink()
    bad = "" if np.isfinite(x).all() else "  BROKEN"
    return f"{name:9s}{len(x) / SR:6.1f} s  peak {np.abs(x).max():.2f}  rms {20 * np.log10(np.sqrt((x ** 2).mean())):6.1f} dB{bad}"


if __name__ == "__main__":
    with ProcessPoolExecutor(8) as pool:
        for line in pool.map(make, sys.argv[1:] or [*MUSIC, *(f"{n}{i or str()}" for n, v in SFX.items() for i in range(v[0]))]): print(line)
