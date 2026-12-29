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


SFX = dict(
    swing=lambda: put(.34, (0, .8, whoosh(.30, 500, 2100)), (.05, .05, ring(1500, .25, 14))),
    heavy=lambda: put(.6, (0, 1, whoosh(.5, 260, 1500, .6)), (.1, .06, ring(1100, .4, 9))),
    throw=lambda: put(.7, (0, 1, whoosh(.55, 400, 2600, .25)), (0, .12, ring(1250, .6, 6))),
    catch=lambda: put(.3, (0, .7, thud(180, .15, .6, 25)), (0, .25, ring(1700, .28, 16))),
    hit=lambda: put(.32, (0, 1, thud(120, .22, 1.6, 17)), (0, .5, grit(.16, 700, 4200, 24, .2)), (0, .16, ring(950, .3, 16))),
    bigHit=lambda: put(.7, (0, 1.2, thud(74, .5, 2, 8)), (0, .6, grit(.3, 400, 3600, 13, .2)), (0, .25, ring(620, .65, 7))),
    dash=lambda: put(.36, (0, 1, whoosh(.33, 300, 1300, .25))),
    jump=lambda: put(.28, (0, .6, whoosh(.24, 260, 800, .3)), (0, .35, thud(130, .1, .4, 30))),
    land=lambda: put(.28, (0, 1, thud(85, .2, .8, 20)), (0, .3, grit(.18, 500, 2400, 22, .1))),
    hurt=lambda: put(.45, (0, 1, thud(95, .35, 1.4, 11)), (0, .5, grit(.25, 300, 1800, 14, .2)), (.02, .12, ring(420, .4, 9))),
    splash=lambda: put(1.2, (0, 1, whoosh(.5, 1800, 500, .12)), (.05, .9, grit(1.1, 500, 3800, 4, .05)), (0, .6, thud(80, .3, 1, 12))),
    damaru=lambda: put(1.7, (0, 1, rattle(.7, 19, .7)), (.72, .9, thud(60, .8, 1.6, 5)), (.72, .3, bell(62, .9, .8))),
    foe=lambda: put(1.0, (0, .8, whoosh(.9, 160, 700, .7)), (.1, .5, growl(70, 95, .8))),
    defeat=lambda: put(1.0, (0, .9, whoosh(.9, 1500, 220, .15)), (0, .5, growl(130, 70, .5)), (.1, .3, grit(.8, 900, 5000, 5, .03))),
    foeSwing=lambda: put(.36, (0, 1, whoosh(.32, 280, 1200))),
    arrow=lambda: put(.4, (0, .5, thud(210, .1, .5, 35)), (.01, .8, whoosh(.36, 1500, 3200, .15))),
    shatter=lambda: put(.4, (0, .8, grit(.3, 1500, 6500, 13, .15)), (0, .4, thud(260, .08, .5, 40))),
    ring=lambda: put(1.1, (0, 1, low(noise(int(.8 * SR)), 260) * np.sin(np.pi * np.arange(int(.8 * SR)) / (.8 * SR)) * 2.2), (0, .5, grit(.8, 300, 1700, 1, .02)), (.78, 1, thud(80, .3, .8, 14)), (.78, .1, ring(500, .3, 10))),
    rings=lambda: put(4, *[(i * .16, .5, bell(m, 3.2, .5)) for i, m in enumerate((62, 66, 69, 74, 78, 81))], (0, .3, conch(62, 2.6, .5))),
    gate=lambda: put(2.4, (0, 1, low(noise(int(2 * SR)), 170) * np.sin(np.pi * np.arange(2 * SR) / (2 * SR)) ** .6 * 2.2), (0, .5, grit(2, 250, 1500, .6, .015)), (1.95, 1.2, thud(52, .45, 1, 8)), (0, .12, ring(210, 1.6, 2))),
    shrine=lambda: put(3.2, (0, .7, bell(74, 3, .6)), (.12, .5, bell(81, 3, .5)), (.3, .35, bell(86, 2.8, .5)), (0, .25, whoosh(1.2, 400, 1600, .6))),
    wake=lambda: put(2.6, (0, .5, conch(57, 1.9, .5)), (.3, .4, bell(69, 2.2, .5))),
    boss=lambda: put(2.4, (0, 1, growl(62, 118, 2.1)), (0, .4, conch(50, 2, .4)), (0, .8, thud(48, .8, 1.5, 5))),
    slam=lambda: put(1.3, (0, 1.4, thud(44, 1, 2.4, 5)), (0, .7, grit(1.0, 200, 2400, 5, .1)), (0, .3, whoosh(.3, 900, 200, .1))),
    charge=lambda: put(1.3, (0, 1, growl(95, 190, 1.1)), *[(i * .15, .8, thud(58, .2, 1, 16)) for i in range(7)]),
    pillar=lambda: put(2.0, (0, 1.4, thud(48, .8, 2, 6)), (0, 1, grit(1.9, 180, 3200, 2.4, .08)), (.25, .7, thud(70, .4, 1, 9)), (.55, .5, thud(60, .4, 1, 10))),
    turned=lambda: put(.9, (0, .8, ring(740, .85, 5)), (0, .5, bell(88, .8, .5, True))),
    won=lambda: put(4.5, (0, .8, bell(50, 4.2, .8)), (0, .7, conch(62, 3.6, .5)), (0, 1, thud(46, 1.2, 1.6, 4)), (.2, .4, bell(74, 4, .5))),
    page=lambda: put(.35, (0, .5, whoosh(.3, 1200, 2600, .4)), (0, .3, bell(86, .3, .4, True))))
MUSIC = dict(night=night, battle=battle, dawn=dawn)


def make(name):
    s.seed(sum(map(ord, name))); OUT.mkdir(parents=True, exist_ok=True)
    if name in MUSIC:
        x, level = MUSIC[name](); x = x * 10 ** ((level - 20 * np.log10(np.sqrt((x ** 2).mean()))) / 20); x = np.tanh(x * 1.05) / 1.05
    else: x = s.edges(high(SFX[name](), 40), .001, .04); x = x / np.abs(x).max() * .8; x = np.stack([x, x], 1)
    w = OUT / f"{name}.wav"
    with wave.open(str(w), "wb") as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(w), "-c:a", "aac", "-b:a", "128k" if name in MUSIC else "80k", str(w.with_suffix(".m4a"))], check=True, stdin=subprocess.DEVNULL); w.unlink()
    bad = "" if np.isfinite(x).all() else "  BROKEN"
    return f"{name:9s}{len(x) / SR:6.1f} s  peak {np.abs(x).max():.2f}  rms {20 * np.log10(np.sqrt((x ** 2).mean())):6.1f} dB{bad}"


if __name__ == "__main__":
    with ProcessPoolExecutor(8) as pool:
        for line in pool.map(make, sys.argv[1:] or [*MUSIC, *SFX]): print(line)
