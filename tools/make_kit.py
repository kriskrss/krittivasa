"""Models the building pieces and plants:  blender -b --python tools/make_kit.py [-- --shot picture.png]

Every piece is one mesh in assets/models/kit.glb, in metres, standing on z = 0 with its front towards -y.
Colour is painted into the points: the stone's own colour, sun-bleached tops, grime at the foot, and
real contact shadow worked out by casting rays. Alpha marks what sways in the wind (1 = still).
"""
import bpy, bmesh, sys, math, random
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree
from pathlib import Path
OUT = Path(__file__).resolve().parent.parent / "assets" / "models" / "kit.glb"
A = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SHOT = A[A.index("--shot") + 1] if "--shot" in A else None
V = Vector; R = random.Random(5); TAU = math.tau
def rgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]; return V([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c])
SAND, PALE, ROSE, DARK = rgb("d9a877"), rgb("f0d3a6"), rgb("c98468"), rgb("6b4a44")
GOLD, WOOD, RED, LEAF, LEAF2, PINK, MARI = rgb("dba145"), rgb("6d3f2a"), rgb("b3362c"), rgb("6f8f45"), rgb("33603f"), rgb("e58aa0"), rgb("f39a2b")
bpy.ops.wm.read_factory_settings(use_empty=True); PIECES = []


class Piece:
    def __init__(self, name): self.name, self.bm, self.cols = name, bmesh.new(), []; self.lay = self.bm.verts.layers.float_color.new("own"); PIECES.append(self)

    def take(self, geom, colour, sway=1.0):
        for v in geom: v[self.lay] = (*colour, sway)

    def box(self, x, y, z, w, d, h, c=SAND, bevel=.03, taper=1.0):
        """x, y is the centre, z the foot."""
        g = bmesh.ops.create_cube(self.bm, size=1); vs = g["verts"]
        for v in vs:
            k = taper if v.co.z > 0 else 1; v.co = V((x + v.co.x * w * k, y + v.co.y * d * k, z + (v.co.z + .5) * h))
        if bevel:
            es = list({e for v in vs for e in v.link_edges}); b = bmesh.ops.bevel(self.bm, geom=es, offset=min(bevel, w * .3, d * .3, h * .3), segments=2, profile=.6, affect="EDGES"); vs = list({v for f in b["faces"] for v in f.verts} | {v for v in vs if v.is_valid})
        self.take(vs, c); return vs

    def lathe(self, x, y, z, prof, c=SAND, n=20, ribs=0, deep=0.0, square=0.0):
        """prof: (radius, height) or (radius, height, colour) going up."""
        rows = []
        for p in prof:
            r, h = p[0], p[1]; col = p[2] if len(p) > 2 else c; row = []
            for i in range(n):
                a = i * TAU / n; q = r * (1 - deep * abs(math.sin(a * ribs / 2)) if ribs else 1)
                if square: q /= max(abs(math.cos(a)), abs(math.sin(a))) ** square
                v = self.bm.verts.new((x + math.cos(a) * q, y + math.sin(a) * q, z + h)); v[self.lay] = (*col, 1); row.append(v)
            rows.append(row)
        for A_, B in zip(rows, rows[1:]):
            for i in range(n): self.bm.faces.new((A_[i], A_[(i + 1) % n], B[(i + 1) % n], B[i]))
        self.bm.faces.new(rows[0][::-1]); self.bm.faces.new(rows[-1])

    def slab(self, pts, y0, y1, c=SAND, hole=None):
        """A flat outline in x and z, given thickness from y0 to y1; hole is another outline cut through it."""
        def loop(ps, y): return [self.bm.verts.new((p[0], y, p[1])) for p in ps]
        F, B = loop(pts, y0), loop(pts, y1); allv = F + B; n = len(pts)
        for i in range(n): self.bm.faces.new((F[i], F[(i + 1) % n], B[(i + 1) % n], B[i]))
        if hole is None: self.bm.faces.new(F[::-1]); self.bm.faces.new(B)
        else:
            f, b = loop(hole, y0), loop(hole, y1); allv += f + b; m = len(hole)
            for i in range(m): self.bm.faces.new((f[(i + 1) % m], f[i], b[i], b[(i + 1) % m]))
            for O, I in ((F, f), (B, b)):
                es = [self.bm.edges.get((O[i], O[(i + 1) % n])) for i in range(n)] + [self.bm.edges.get((I[i], I[(i + 1) % m])) for i in range(m)]
                bmesh.ops.triangle_fill(self.bm, use_beauty=True, use_dissolve=False, edges=es)
        self.take(allv, c); return allv

    def done(self, flat=38, detail=0.0):
        bm = self.bm; bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if detail: bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > detail], cuts=1, use_grid_fill=True)
        me = bpy.data.meshes.new(self.name); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(self.name, me); bpy.context.collection.objects.link(ob); self.ob = ob
        for p in me.polygons: p.use_smooth = True
        me.set_sharp_from_angle(angle=math.radians(flat)); return self


def arch(w, h, foot, cusps=5, x0=0, z0=0, n=5):
    """The outline of a cusped arch: straight sides, then scallops rising to a point."""
    pts = [(x0 - w / 2, z0), (x0 - w / 2, z0 + foot)]; rise = h - foot
    crown = lambda t: (-math.cos(t * math.pi) * w / 2 * (1 - .10 * math.sin(t * math.pi)), foot + rise * math.sin(t * math.pi) ** .85 * (.86 + .14 * (1 - abs(2 * t - 1)) ** 2))
    k = cusps * 2 - 1
    for i in range(k):
        a, b = crown(i / k), crown((i + 1) / k); mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2; dx, dz = b[0] - a[0], b[1] - a[1]
        for j in range(1, n + 1):
            t = j / n; s = math.sin(t * math.pi) * .30; pts.append((x0 + a[0] + dx * t - dz * s, z0 + a[1] + dz * t + dx * s))
    return pts + [(x0 + w / 2, z0)]


def column(p, x, y, z, h, r=.16, c=PALE):
    p.box(x, y, z, r * 3, r * 3, h * .09, c, .02); s = h * .09
    prof = [(r * 1.35, s), (r * 1.45, s + h * .03), (r * 1.15, s + h * .06), (r * 1.3, s + h * .12), (r * .95, s + h * .16), (r * .86, h * .5), (r * 1.02, h * .52), (r * .84, h * .54), (r * .76, h * .80), (r * 1.15, h * .82), (r * .85, h * .85), (r * 1.5, h * .93), (r * 1.55, h * .95)]
    p.lathe(x, y, z, prof, c, 16); p.box(x, y, z + h * .945, r * 3.4, r * 3.4, h * .055, c, .02)


def pot(p, x, y, z, s, c=GOLD): p.lathe(x, y, z, [(.10 * s, 0, c), (.24 * s, .05 * s, c), (.30 * s, .16 * s, c), (.22 * s, .28 * s, c), (.09 * s, .34 * s, c), (.13 * s, .40 * s, c), (.09 * s, .46 * s, c), (.05 * s, .62 * s, c), (.005 * s, .80 * s, c)], c, 14)
def dome(p, x, y, z, r, c=PALE, ribs=16): p.lathe(x, y, z, [(r * .92, 0), (r * 1.0, .10 * r), (r * 1.04, .28 * r), (r * 1.0, .48 * r), (r * .86, .70 * r), (r * .62, .90 * r), (r * .34, 1.04 * r), (r * .16, 1.12 * r), (r * .20, 1.18 * r), (r * .10, 1.22 * r)], c, 32, ribs, .045); pot(p, x, y, z + 1.2 * r, r * .62)
def petals(p, x0, x1, y, z, s=.22, c=ROSE, up=True):
    n = max(1, round((x1 - x0) / s)); w = (x1 - x0) / n
    for i in range(n):
        cx = x0 + (i + .5) * w; k = 1 if up else -1; p.slab([(cx - w * .46, z), (cx - w * .46, z + k * s * .45), (cx - w * .28, z + k * s * .82), (cx, z + k * s * 1.05), (cx + w * .28, z + k * s * .82), (cx + w * .46, z + k * s * .45), (cx + w * .46, z)][::k], y - .035, y + .03, c)
def eave(p, x, y, z, w, d, out=.35, c=SAND):
    """The sloping stone shade over a window."""
    vs = p.box(x, y, z, w + out * 2, d + out * 2, .10, c, .015)
    for v in vs: k = max(0, max(abs(v.co.x - x) - w / 2, abs(v.co.y - y) - d / 2)) / out; v.co.z -= .22 * k
    p.box(x, y, z + .08, w + .1, d + .1, .10, c, .02)


def wall_arches():                                              # 4 m wide, 4.4 m high: two arched niches, a frieze and scalloped merlons
    p = Piece("wallArch"); p.box(0, .35, 0, 4, .3, 3.4, rgb("a86f5c"), 0)
    p.box(0, 0, 0, 4, .9, .28, SAND); p.box(0, .02, .28, 3.98, .78, .16, PALE); petals(p, -2, 2, -.39, .44, .25, ROSE)
    out = [(-2, .44), (-2, 3.2), (2, 3.2), (2, .44)]
    for k in (-1, 1):
        q = [(x + k, z) for x, z in ((-1, .44), (-1, 3.2), (1, 3.2), (1, .44))]; p.slab(q, -.25, .22, SAND, arch(1.35, 2.35, 1.35, 5, k, .50)); column(p, k - .80, -.27, .44, 1.75, .075); column(p, k + .80, -.27, .44, 1.75, .075)
        a = arch(1.52, 2.62, 1.5, 5, k, .50)[1:-1]
        for i in range(len(a) - 1): m = V(((a[i][0] + a[i + 1][0]) / 2, -.29, (a[i][1] + a[i + 1][1]) / 2)); g = bmesh.ops.create_icosphere(p.bm, subdivisions=1, radius=.034, matrix=Matrix.Translation(m)); p.take(g["verts"], PALE)
        p.lathe(k, -.02, .46, [(.20, 0), (.30, .08), (.24, .2), (.30, .26), (.05, .30)], ROSE, 14); 
        for j in (-1, 1): p.lathe(k + j * .72, -.27, 2.72, [(.12, 0), (.13, .02), (.05, .05)], GOLD, 12)
    p.box(0, -.06, 3.18, 4, .72, .14, PALE); petals(p, -2, 2, -.42, 3.32, .2, SAND); eave(p, 0, .1, 3.62, 4 - .7, .5, .35)
    merlons(p, -2, 2, 0, 3.78); return p.done()
def merlons(p, x0, x1, y, z, w=.66, c=SAND):
    n = round((x1 - x0) / w); w = (x1 - x0) / n
    for i in range(n):
        cx = x0 + (i + .5) * w; o = [(cx - w * .47, z), (cx - w * .47, z + .34), (cx - w * .36, z + .50), (cx - w * .16, z + .60), (cx, z + .76), (cx + w * .16, z + .60), (cx + w * .36, z + .50), (cx + w * .47, z + .34), (cx + w * .47, z)]
        p.slab(o, y - .13, y + .13, c, arch(w * .38, .40, .20, 2, cx, z + .10, 3))
def parapet(): p = Piece("parapet"); p.box(0, 0, 0, 2, .42, .14, PALE); merlons(p, -1, 1, 0, .13); return p.done()
def ghat():                                                     # a retaining wall 4 m wide and 1 m deep on which terraces stand
    p = Piece("terrace"); p.box(0, 0, 0, 4, .5, 2.6, SAND, .02); p.box(0, -.08, 0, 4, .6, .3, PALE); p.box(0, -.1, 2.42, 4, .66, .18, PALE)
    for i in range(4): p.box(-1.5 + i, -.27, .42, .16, .12, 1.95, ROSE, .02); p.slab(arch(.62, 1.35, .75, 3, -1 + i if i < 3 else 1.99, .55), -.262, -.25, DARK) if i < 3 else None
    petals(p, -2, 2, -.30, 2.42, .25, ROSE, False); return p.done()
def chhatri():                                                  # the domed pavilion of every Indian skyline, 3 m across
    p = Piece("chhatri"); p.lathe(0, 0, 0, [(1.75, 0), (1.75, .2), (1.6, .24), (1.6, .42), (1.72, .46), (1.72, .56)], SAND, 8)
    for i in range(8): a = (i + .5) * TAU / 8; column(p, math.cos(a) * 1.34, math.sin(a) * 1.34, .55, 2.1, .105)
    for i in range(8):
        a = i * TAU / 8; M = Matrix.Rotation(a + math.pi / 2, 4, "Z") @ Matrix.Translation((0, -1.26, 2.02)); vs = p.slab([(-.52, 0), (-.52, .72), (.52, .72), (.52, 0)], -.05, .05, SAND, [(x, min(z, .60)) for x, z in arch(.86, .60, .04, 3)])
        for v in vs: v.co = M @ v.co
    p.lathe(0, 0, 2.66, [(1.35, 0), (1.95, -.10), (1.97, -.05), (1.45, .12), (1.45, .22), (1.3, .26)], PALE, 8); dome(p, 0, 0, 2.9, 1.22); return p.done()
def jharokha():                                                 # a hanging balcony, 2 m wide, to put on a wall
    p = Piece("jharokha"); p.lathe(0, 0, 0, [(.08, 0), (.35, .22), (.5, .30), (.72, .62), (.95, .72), (1.05, .74), (1.05, .86)], ROSE, 8); p.lathe(0, 0, .86, [(.92, 0), (.92, .55), (.98, .57), (.98, .64)], SAND, 8)
    for i in range(8): a = (i + .5) * TAU / 8; column(p, math.cos(a) * .86, math.sin(a) * .86, 1.48, 1.35, .06)
    p.lathe(0, 0, 1.45, [(.62, 0), (.62, 1.3)], DARK, 8); p.lathe(0, 0, 2.82, [(.95, 0), (1.35, -.12), (1.36, -.08), (.98, .10), (.9, .16)], PALE, 8); dome(p, 0, 0, 2.96, .82); return p.done()
def shikhara():                                                 # the curved northern spire, 5 m square and 13 m high
    p = Piece("shikhara"); p.box(0, 0, 0, 5.6, 5.6, .5, PALE); p.box(0, 0, .5, 5.2, 5.2, .35, SAND)
    p.box(0, 0, .85, 4.4, 4.4, 3.1, SAND)
    for s in range(4):
        M = Matrix.Rotation(s * math.pi / 2, 4, "Z"); q = p.slab([(-1.1, .85), (-1.1, 3.6), (1.1, 3.6), (1.1, .85)], -2.55, -2.2, PALE, arch(1.3, 2.3, 1.3, 5, 0, .9)); q += p.slab(arch(1.3, 2.3, 1.3, 5, 0, .9), -2.26, -2.22, DARK)
        for v in q: v.co = M @ v.co
        for k in (-1, 1): c = M @ V((k * 1.65, -2.3, 0)); column(p, c.x, c.y, .85, 2.9, .16)
    eave(p, 0, 0, 3.95, 4.3, 4.3, .45); top = 4.15; H = 7.2; N = 17
    for i in range(N):                                          # storeys that shrink along a curve, each with ribs
        t = i / N; w = 4.2 * (1 - t ** 1.9 * .74); h = H / N; c = SAND.lerp(PALE, .25 + .5 * (i % 2)); p.box(0, 0, top + i * h, w, w, h * .72, c, .03); p.box(0, 0, top + i * h + h * .7, w * .95, w * .95, h * .32, ROSE, 0)
        for s in range(4):
            M = Matrix.Rotation(s * math.pi / 2, 4, "Z")
            for x, ww, dd in ((0, .34, .16), (-.36, .13, .09), (.36, .13, .09)): c_ = M @ V((x * w, -w / 2, 0)); a = w * ww; b = dd * w; p.box(c_.x, c_.y, top + i * h, a if s % 2 == 0 else b, b if s % 2 == 0 else a, h * .8, c, .02)
    for k in (-1, 1):
        for j in (-1, 1):                                       # small spires clinging to the corners
            for z, r in ((top, .55), (top + 2.0, .42)): e = 1.95 if r > .5 else 1.62; p.lathe(k * e, j * e, z, [(r, 0), (r * .98, r), (r * .84, r * 2), (r * .5, r * 2.9), (r * .62, r * 3.05), (r * .15, r * 3.3)], PALE, 12, 6, .1); pot(p, k * e, j * e, z + r * 3.25, r * .7)
    p.lathe(0, 0, top + H, [(.62, 0), (1.0, .16), (1.08, .32), (1.0, .48), (.55, .62), (.3, .7)], PALE, 32, 16, .10); pot(p, 0, 0, top + H + .66, 1.5); return p.done()
def gate():                                                     # the frame of a gate, 5 m wide; the doors are a piece of their own
    p = Piece("gateway"); o = [(-3.1, 0), (-3.1, 4.6), (3.1, 4.6), (3.1, 0)]; p.slab(o, -.6, .6, SAND, arch(3.4, 3.9, 2.3, 7))
    for f in (-1, 1):
        a = arch(3.75, 4.12, 2.4, 7)[1:-1]
        for i in range(0, len(a) - 1): g = bmesh.ops.create_icosphere(p.bm, subdivisions=1, radius=.06, matrix=Matrix.Translation((a[i][0], f * .62, a[i][1]))); p.take(g["verts"], GOLD)
        for k in (-1, 1): column(p, k * 2.12, f * .72, 0, 3.0, .15); p.lathe(k * 1.55, f * .60, 3.95, [(.22, 0), (.22, .01)], GOLD, 16); column(p, k * 2.82, f * .70, 0, 4.4, .19)
    p.box(0, 0, 4.55, 6.5, 1.5, .2, PALE); eave(p, 0, 0, 4.95, 5.6, .9, .5)
    for k in (-1, 1): p.lathe(k * 2.75, 0, 5.1, [(.6, 0), (.6, .3), (.45, .34)], SAND, 8); [column(p, k * 2.75 + math.cos(b) * .42, math.sin(b) * .42, 5.4, .95, .055) for b in ((i + .5) * TAU / 6 for i in range(6))]; p.lathe(k * 2.75, 0, 6.35, [(.45, 0), (.72, -.06), (.72, -.02), (.5, .08)], PALE, 8); dome(p, k * 2.75, 0, 6.42, .46)
    p.box(0, 0, 5.1, 3.6, .7, .3, SAND); merlons(p, -1.8, 1.8, 0, 5.38, .6); dome(p, 0, 0, 5.4, .95); return p.done()
def door():
    p = Piece("doors"); o = [(x, min(z, 3.84)) for x, z in arch(3.36, 3.88, 2.3, 7)]; p.slab(o, -.10, .10, WOOD)
    for x in (-1.45, -.85, -.12, .12, .85, 1.45): p.box(x, 0, .05, .10, .32, 2.7 + (1.5 - abs(x)) * .6, DARK, .02)
    for z in (.25, 1.0, 1.75, 2.5): p.box(0, 0, z, 3.3, .30, .12, GOLD, .02); [p.lathe(x, 0, z + .06, [(.001, -.10), (.09, 0), (.001, .10)], GOLD, 8) for x in ()]
    for f in (-1, 1):
        for z in (.68, 1.43, 2.18):
            for x in (-1.15, -.48, .48, 1.15): g = bmesh.ops.create_icosphere(p.bm, subdivisions=2, radius=.085, matrix=Matrix.Translation((x, f * .11, z)) @ Matrix.Diagonal((1, .8, 1, 1))); p.take(g["verts"], GOLD)
        g = bmesh.ops.create_uvsphere(p.bm, u_segments=16, v_segments=8, radius=.24, matrix=Matrix.Translation((0, f * .13, 1.5)) @ Matrix.Diagonal((1, .35, 1, 1))); p.take(g["verts"], GOLD)
    return p.done()
def pillar_whole():                                             # one of the four in the temple court
    p = Piece("greatPillar"); p.box(0, 0, 0, 2.3, 2.3, .34, PALE); p.box(0, 0, .34, 2.0, 2.0, .22, ROSE)
    p.lathe(0, 0, .56, [(.98, 0), (1.05, .10), (.86, .22), (.95, .40), (.80, .56), (.76, 1.9), (.90, 1.98), (.90, 2.10), (.74, 2.2), (.70, 3.2), (.92, 3.3), (.80, 3.42), (1.12, 3.72), (1.16, 3.82)], SAND, 24, 12, .035); p.lathe(0, 0, .56, [(.93, 1.99), (.95, 2.04), (.93, 2.09)], GOLD, 24)
    p.box(0, 0, 4.36, 2.4, 2.4, .26, PALE); p.box(0, 0, 4.6, 2.0, 2.0, .16, SAND); dome(p, 0, 0, 4.74, .80); return p.done()
def stump():
    p = Piece("brokenPillar"); p.box(0, 0, 0, 2.3, 2.3, .34, PALE); p.box(0, 0, .34, 2.0, 2.0, .22, ROSE); p.lathe(0, 0, .56, [(.98, 0), (1.05, .10), (.86, .22), (.82, .5), (.55, .72), (.2, .6)], SAND, 13)
    for i in range(9): a = R.uniform(0, TAU); r = R.uniform(1.1, 1.9); s = R.uniform(.18, .42); q = p.box(0, 0, 0, s * 1.5, s, s, SAND, .05); M = Matrix.Translation((math.cos(a) * r, math.sin(a) * r, .1)) @ Matrix.Rotation(R.uniform(0, 3), 4, V((R.random(), R.random(), 1))); [setattr(v, "co", M @ v.co) for v in q]
    return p.done()
def lamp():
    p = Piece("lampPost"); p.lathe(0, 0, 0, [(.30, 0), (.30, .08), (.22, .12), (.24, .2), (.12, .28), (.09, .55), (.13, .58), (.09, .62), (.07, .9), (.16, .96), (.26, 1.04), (.28, 1.10), (.22, 1.08)], GOLD, 18); return p.done()
def diya(): p = Piece("diya"); p.lathe(0, 0, 0, [(.07, 0), (.10, .015), (.17, .08), (.18, .10), (.13, .08)], rgb("a8512f"), 14); return p.done()


def leafy(p, at, size, n, c1, c2, s=.16, flowers=None):
    """A clump: many small leaves facing outwards, darker inside and below."""
    for i in range(n):
        z = 1 - 2 * (i + .5) / n; a = i * 2.39996; r = math.sqrt(1 - z * z); d = V((math.cos(a) * r, math.sin(a) * r, z)); k = 1 + .35 * noise.noise(d * 2 + at) + R.uniform(-.12, .08); c = at + V((d.x * size[0], d.y * size[1], d.z * size[2])) * k
        t = max(0, min(1, .5 + .45 * d.z + R.uniform(-.2, .2))); col = c2.lerp(c1, t); w = s * R.uniform(.8, 1.3)
        if flowers and R.random() < .09 and d.z > -.2: col = flowers; w *= .75
        up = (d + V((0, 0, .5)) + V((R.uniform(-.5, .5), R.uniform(-.5, .5), R.uniform(-.3, .3)))).normalized(); x = up.orthogonal().normalized(); x.rotate(Matrix.Rotation(R.uniform(0, TAU), 3, up)); y = up.cross(x)
        v = [p.bm.verts.new(c + q) for q in (-x * w, -y * w * .5 + up * w * .15, x * w * 1.1, y * w * .5 + up * w * .15)]; p.bm.faces.new(v)
        for q in v: q[p.lay] = (*col, .55)
def branch(p, pts, r0, r1, c=rgb("7a5a4a"), n=9):
    rows = []; up = V((0, 1, 0))
    for i, q in enumerate(pts):
        q = V(q); d = (V(pts[min(i + 1, len(pts) - 1)]) - V(pts[max(i - 1, 0)])).normalized(); x = d.cross(up).normalized() if abs(d.dot(up)) < .95 else V((1, 0, 0)); y = d.cross(x); r = r0 + (r1 - r0) * i / (len(pts) - 1)
        rows.append([p.bm.verts.new(q + (x * math.cos(k * TAU / n) + y * math.sin(k * TAU / n)) * r * (1 + .18 * math.sin(k * 3))) for k in range(n)])
        for v in rows[-1]: v[p.lay] = (*c, 1)
    for a, b in zip(rows, rows[1:]):
        for k in range(n): p.bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
def tree():
    p = Piece("tree"); branch(p, [(0, 0, -.2), (.06, 0, .5), (.18, .05, 1.5), (.10, 0, 2.6), (.3, 0, 3.6)], .46, .20)
    for a in (.3, 1.5, 2.7, 3.9, 5.2): d = V((math.cos(a), math.sin(a), 0)); branch(p, [V((.14, 0, 2.0 + a * .1)), d * .8 + V((0, 0, 2.9)), d * 1.7 + V((0, 0, 3.7))], .17, .06, n=7); branch(p, [d * .75 + V((0, 0, -.12)), d * .35 + V((0, 0, .15)), V((0, 0, .7))], .06, .26, n=6)
    for x, y, z, s in ((0, 0, 5.0, 1.7), (1.6, .4, 4.2, 1.25), (-1.4, .7, 4.2, 1.3), (.4, -1.6, 4.0, 1.25), (-.7, 1.7, 4.5, 1.2), (-.9, -1.1, 4.9, 1.1), (1.0, 1.4, 5.1, 1.1)): leafy(p, V((x, y, z)), (s, s, s * .72), int(330 * s), LEAF, LEAF2, .19)
    return p.done(60)
def bush(): p = Piece("bush"); [leafy(p, V((x, y, s * .62)), (s, s, s * .8), int(330 * s), LEAF, LEAF2, .11) for x, y, s in ((0, 0, .62), (.55, .12, .45), (-.5, -.05, .48))]; return p.done(60)
def flowers(): p = Piece("flowers"); [leafy(p, V((x, y, s * .6)), (s, s, s * .75), int(420 * s), LEAF, LEAF2, .10, col) for x, y, s, col in ((0, 0, .5, PINK), (.55, .1, .4, rgb("f6e3e0")), (-.5, 0, .42, MARI))]; return p.done(60)
def hanging():                                                  # greenery spilling over an edge
    p = Piece("creeper")
    for i in range(15): x = R.uniform(-1, 1); n = R.uniform(.5, 1.7); [leafy(p, V((x + R.uniform(-.1, .1), -.06 - .10 * math.sin(t * 3), .08 - t * n)), (.13, .08, .12), 11, LEAF, LEAF2, .10, PINK if i % 3 == 0 else None) for t in (k / 6 for k in range(7))]
    return p.done(60)
def grass():
    p = Piece("grass")
    for i in range(34):
        a, r = R.uniform(0, TAU), R.uniform(0, .22); b = V((math.cos(a) * r, math.sin(a) * r, 0)); h = R.uniform(.14, .38); d = V((math.cos(a), math.sin(a), 0)); s = d.cross(V((0, 0, 1))) * .018; v = [p.bm.verts.new(q) for q in (b - s, b + s, b + d * h * .25 + s * .7 + V((0, 0, h * .6)), b + d * h * .6 + V((0, 0, h)), b + d * h * .25 - s * .7 + V((0, 0, h * .6)))]; p.bm.faces.new(v)
        for q in v: q[p.lay] = (*LEAF2.lerp(rgb("a9b45a"), min(1, q.co.z * 3)), 1 - min(.6, q.co.z * 1.6))
    return p.done(60)
def banner():
    p = Piece("banner"); p.lathe(0, 0, 0, [(.05, 0), (.045, 4.4), (.09, 4.42), (.09, 4.5), (.01, 4.75)], WOOD, 8); rows = []
    for i in range(13):
        t = i / 12; row = []
        for k in (0, .33, .67, 1): v = p.bm.verts.new((.05 + t * 1.9, .10 * math.sin(t * 7), 4.3 - k * 1.05 * (1 - t) - t * .52)); v[p.lay] = (*(GOLD if k in (0, 1) else RED), 1 - t * .95); row.append(v)
        rows.append(row)
    for a, b in zip(rows, rows[1:]): [p.bm.faces.new((a[k], a[k + 1], b[k + 1], b[k])) for k in range(3)]
    return p.done(60)
def garland():                                                  # marigolds in a hanging curve, 2 m
    p = Piece("garland")
    for i in range(33): t = i / 16 - 1; g = bmesh.ops.create_icosphere(p.bm, subdivisions=1, radius=.055, matrix=Matrix.Translation((t, 0, -.42 * (1 - t * t)))); p.take(g["verts"], MARI if i % 4 else rgb("d9542b"))
    return p.done(70)
def boat():
    p = Piece("boat"); rows = []; C = rgb("5a3a30")
    for i in range(13):
        t = i / 6 - 1; w = .72 * (1 - abs(t) ** 2.4) + .03; lift = .75 * abs(t) ** 3; row = [(-w, .52 + lift), (-w * .8, .16 + lift), (0, lift * .9), (w * .8, .16 + lift), (w, .52 + lift), (w * .86, .5 + lift), (w * .66, .24 + lift), (0, .12 + lift), (-w * .66, .24 + lift), (-w * .86, .5 + lift)]; q = []
        for x, z in row: v = p.bm.verts.new((x, t * 2.9, z)); v[p.lay] = (*(PALE if z - lift > .49 else C), 1); q.append(v)
        rows.append(q)
    for a, b in zip(rows, rows[1:]): [p.bm.faces.new((a[k], a[(k + 1) % 10], b[(k + 1) % 10], b[k])) for k in range(10)]
    p.bm.faces.new(rows[0]); p.bm.faces.new(rows[-1][::-1]); vs = p.slab([(math.cos(a) * .78, .55 + math.sin(a) * .85) for a in (math.pi * i / 10 for i in range(11))], -.9, 1.0, rgb("c9a56a")); return p.done()
def pots():
    p = Piece("pots"); C = rgb("b8623c")
    for x, y, s in ((0, 0, 1), (.55, .15, .8), (.2, .5, .7)): p.lathe(x, y, 0, [(.13 * s, 0), (.27 * s, .10 * s), (.33 * s, .26 * s), (.25 * s, .42 * s), (.13 * s, .48 * s), (.19 * s, .55 * s), (.16 * s, .54 * s)], C, 18)
    return p.done()
def nandi():                                                    # the bull, lying at the temple door
    p = Piece("nandi"); p.box(0, 0, 0, 1.5, 2.3, .3, PALE); p.box(0, 0, .3, 1.3, 2.1, .12, ROSE); C = rgb("c9b6a4")
    def ball(x, y, z, a, b, c, col=C): g = bmesh.ops.create_uvsphere(p.bm, u_segments=20, v_segments=12, radius=1, matrix=Matrix.Translation((x, y, z)) @ Matrix.Diagonal((a, b, c, 1))); p.take(g["verts"], col)
    ball(0, .25, .82, .44, .78, .42); ball(0, -.18, 1.12, .26, .32, .28); ball(0, -.62, 1.12, .25, .3, .36); ball(0, -.86, 1.38, .19, .27, .2); ball(0, -1.08, 1.30, .13, .13, .12)
    for k in (-1, 1): ball(k * .36, .62, .62, .2, .42, .22); ball(k * .34, -.45, .54, .15, .45, .13); ball(k * .27, -.78, 1.44, .14, .05, .07); branch(p, [(k * .10, -.80, 1.54), (k * .20, -.80, 1.66), (k * .17, -.84, 1.82)], .05, .012, GOLD, 8)
    for a in range(16): b = a * TAU / 16; ball(math.cos(b) * .29, -.60 + math.sin(b) * .20, 1.04 - .10 * math.sin(b), .035, .035, .035, GOLD)
    return p.done(60)


def heart(p, at, size, n, c1, c2, s):
    """Fine foliage: sprays of narrow leaves, bright on top and dark within."""
    for i in range(n):
        d = V((R.gauss(0, 1), R.gauss(0, 1), R.gauss(0, 1))).normalized(); c = at + V((d.x * size[0], d.y * size[1], d.z * size[2])) * R.uniform(.45, 1.12); t = max(0, min(1, .45 + .5 * d.z + R.uniform(-.25, .25))); col = c2.lerp(c1, t)
        a = (d + V((R.uniform(-.8, .8), R.uniform(-.8, .8), R.uniform(-.7, .5)))).normalized(); q = a.orthogonal().normalized(); q.rotate(Matrix.Rotation(R.uniform(0, TAU), 3, a)); w = s * R.uniform(.7, 1.4)
        v = [p.bm.verts.new(c + e) for e in (-a * w * .3, q * w * .34 + a * w * .4, a * w * 1.25, -q * w * .34 + a * w * .4)]; p.bm.faces.new(v)
        for e in v: e[p.lay] = (*col, .5)
def great_tree(name, c1, c2, seed):                             # an old twisting tree, about 13 m high and 15 m across
    p = Piece(name); R.seed(seed); bark = rgb("5a4038")
    for k in range(7): a = k * TAU / 7 + .3; d = V((math.cos(a), math.sin(a), 0)); branch(p, [d * 2.3 + V((0, 0, -.35)), d * 1.35 + V((.2, 0, .18)), d * .7 + V((0, 0, .75)), V((0, 0, 1.9))], .12, .62, bark, 8)
    branch(p, [(0, 0, -.2), (.15, .1, 1.2), (-.15, .15, 2.6), (.25, 0, 3.9)], 1.02, .70, bark, 14); tips = []
    def grow(q, d, r, depth):
        pts = [q]; n = 5 if depth < 2 else 4; step = (1.35, 1.05, .8, .55)[depth]
        for i in range(n): d = (d + V((R.uniform(-.6, .6), R.uniform(-.6, .6), R.uniform(-.28, .42)))).normalized(); q = q + d * step * R.uniform(.8, 1.15); pts.append(q)
        branch(p, pts, r, r * .5, bark, (10, 8, 6, 5)[depth])
        if depth == 3: tips.append(q); return
        if depth == 2: tips.append(pts[-2])
        for j in range(3 if depth < 2 else 2): b = pts[-1 - (j % 2) * (2 if depth < 2 else 1)]; e = (d + V((R.uniform(-1.1, 1.1), R.uniform(-1.1, 1.1), R.uniform(-.15, .55)))).normalized(); grow(b, e, r * .52, depth + 1)
    for k in range(5): a = k * TAU / 5 + .5; grow(V((.2, 0, 3.0 + .2 * k)), V((math.cos(a), math.sin(a), .75 if k % 2 else .45)).normalized(), .46, 0)
    top = max(t.z for t in tips); n = max(20, 15000 // len(tips))
    for t in tips: g = (t.z / top) ** 2 * .5; heart(p, t + V((0, 0, .15)), (1.15, 1.15, .62), n, c1.lerp(V((1, .72, .30)), g * .35), c2, .19)
    print(name, "tips", len(tips), "high", round(top, 1)); return p.done(60)
def rough(p, x, y, z, a, b, c, col, sub=4, seed=0, flat=0.0):
    g = bmesh.ops.create_icosphere(p.bm, subdivisions=sub, radius=1); o = V((seed * 7.3, seed * 3.1, 0))
    for v in g["verts"]:
        q = v.co.copy(); cell = noise.cell(q * 2.1 + o) * .16; n = noise.noise(q * 1.3 + o) * .34 + noise.noise(q * 3.1 + o) * .13 + cell
        if flat: q = V((q.x, q.y, max(-1, min(1, q.z * (1 + flat))))); m = max(abs(q.x), abs(q.y), .01); r = math.hypot(q.x, q.y); q.x, q.y = q.x * (1 + flat * .35 * r), q.y * (1 + flat * .35 * r)
        k = 1 + n; v.co = V((x + q.x * a * k, y + q.y * b * k, z + q.z * c * (1 + n * .4)))
    p.take(g["verts"], col); return g["verts"]
def rocks(): p = Piece("rocks"); C = rgb("8d6a66"); [rough(p, x, y, z, a, b, c, C, 4, i) for i, (x, y, z, a, b, c) in enumerate(((0, 0, .7, 1.9, 1.4, 1.3), (1.9, -.5, .3, 1.2, 1.0, .8), (-1.7, -.6, .3, 1.1, .9, .7), (.6, -1.3, .1, .8, .7, .5)))]; return p.done(28)
def mesa():                                                     # a cliff with a flat top and grooved sides, 20 m wide and 18 m high
    p = Piece("mesa"); C = rgb("9a7066")
    for i, (x, y, r, h) in enumerate(((0, 0, 7, 18), (7, 1.5, 5, 13), (-6.5, 1, 5.4, 14.5), (3, -4, 4, 8), (-4, -4.5, 3.6, 6.5))):
        rows = []; n = 40
        for j in range(15):
            t = j / 14; row = []
            for k in range(n):
                a = k * TAU / n; q = V((math.cos(a) * 1.6 + i * 5, math.sin(a) * 1.6, t * 1.2)); rib = noise.noise(V((q.x * 2.4, q.y * 2.4, t * .5 + i))) * .22; w = r * (1.16 - .16 * t ** .6 + rib + noise.noise(q * 1.7) * .10 + (.05 if int(t * 5) % 2 else 0)) * (1 if j < 14 else .82); v = p.bm.verts.new((x + math.cos(a) * w, y + math.sin(a) * w, h * t ** .92 + (.5 * noise.noise(q * 3) if j > 12 else 0))); v[p.lay] = (*(C if j < 13 else rgb("7d7a56")), 1); row.append(v)
            rows.append(row)
        for A_, B in zip(rows, rows[1:]): [p.bm.faces.new((A_[k], A_[(k + 1) % n], B[(k + 1) % n], B[k])) for k in range(n)]
        p.bm.faces.new(rows[-1])
    return p.done(30)
def torch(): p = Piece("torch"); branch(p, [(0, 0, 0), (0, -.02, 1.2), (0, -.06, 2.25)], .05, .065, WOOD, 8); p.lathe(0, -.06, 2.2, [(.07, 0), (.14, .08), (.17, .24), (.14, .30)], DARK, 12); [rough(p, math.cos(a) * .17, math.sin(a) * .17, .06, .13, .11, .10, rgb("8d6a66"), 2, a) for a in (0, 1.3, 2.5, 3.8, 5.1)]; return p.done()
def lotus():
    p = Piece("lotus")
    for x, y, r in ((0, 0, .55), (.95, .25, .42), (-.85, .4, .5), (.3, -.85, .38), (-.5, -.75, .33), (1.2, -.6, .3)):
        c = p.bm.verts.new((x, y, .03)); ring = [p.bm.verts.new((x + math.cos(a) * r, y + math.sin(a) * r, .045)) for a in (.35 + (TAU - .5) * k / 16 for k in range(17))]; [p.bm.faces.new((c, ring[k], ring[k + 1])) for k in range(16)]; p.take([c] + ring, LEAF2.lerp(LEAF, R.uniform(.1, .6)))
    for x, y, s in ((.1, .1, 1), (-.8, .5, .7)):
        for ringn, tilt, m in ((8, .5, 1), (8, .95, .9), (5, 1.3, .75)):
            for k in range(ringn):
                a = k * TAU / ringn + tilt; d = V((math.cos(a), math.sin(a), 0)); u = d * math.cos(tilt) + V((0, 0, math.sin(tilt))); q = d.cross(V((0, 0, 1))); L = .36 * s * m; b = V((x, y, .10)); v = [p.bm.verts.new(b + e) for e in (u * .02, u * L * .5 + q * L * .27, u * L + V((0, 0, .02)), u * L * .5 - q * L * .27)]; p.bm.faces.new(v)
                for i, e in enumerate(v): e[p.lay] = (*(PINK.lerp(V((1, .9, .9)), .7) if i == 0 else PINK), .8)
    return p.done(60)
def fern():
    p = Piece("fern")
    for k in range(13):
        a = k * TAU / 13 + R.uniform(-.2, .2); d = V((math.cos(a), math.sin(a), 0)); q = d.cross(V((0, 0, 1))); L = R.uniform(.9, 1.5); at = lambda t: d * L * t + V((0, 0, L * (1.15 * t - 1.05 * t * t)))
        for j in range(2, 17):
            t = j / 17; w = .30 * L * math.sin(t * math.pi) ** .7 * (1 - .4 * t); b, e = at(t), at(t + .035)
            for sgn in (-1, 1):
                v = [p.bm.verts.new(z) for z in (b, b + q * sgn * w * .6 + d * w * .22 + V((0, 0, -.02)), b + q * sgn * w + d * w * .55 + V((0, 0, -.08)), e)]; p.bm.faces.new(v)
                for z in v: z[p.lay] = (*LEAF2.lerp(rgb("a3a84a"), t * R.uniform(.5, 1)), 1 - .6 * t)
    return p.done(60)
def vines():                                                    # long strands with blossom, 4 m wide, hanging 3 m down from z = 0
    p = Piece("vines")
    for i in range(26):
        x, n = R.uniform(-2, 2), R.uniform(.7, 3.2); col = PINK if i % 4 == 0 else None
        for j in range(int(n / .13)): t = j * .13; heart(p, V((x + .08 * math.sin(t * 3 + i), R.uniform(-.12, .12), -t)), (.10, .10, .08), 5, LEAF if not (col and R.random() < .35) else col, LEAF2, .12)
    return p.done(60)


for f in (wall_arches, parapet, ghat, chhatri, jharokha, shikhara, gate, door, pillar_whole, stump, lamp, diya, tree, bush, flowers, hanging, grass, banner, garland, boat, pots, nandi, rocks, mesa, torch, lotus, fern, vines): f()
great_tree("flameTree", rgb("f07f24"), rgb("a8331c"), 11); great_tree("redTree", rgb("e23a26"), rgb("6e1420"), 23)

DIRS = [V((math.cos(i * 2.4) * math.sqrt(1 - z * z), math.sin(i * 2.4) * math.sqrt(1 - z * z), z)) for i, z in ((i, (i + .5) / 40) for i in range(40))]
for p in PIECES:                                                # paint: contact shadow, bleached tops, grime at the foot, uneven stone
    me = p.ob.data; own = me.color_attributes["own"]; tree_ = BVHTree.FromObject(p.ob, bpy.context.evaluated_depsgraph_get()); size = max(p.ob.dimensions); far = min(1.6, size * .35); col = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER"); plant = p.name in ("tree", "bush", "flowers", "creeper", "grass", "banner", "garland", "lotus", "fern", "vines", "flameTree", "redTree"); memo = {}
    nrm = me.corner_normals
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index; n = nrm[li].vector; key = (vi, round(n.x, 1), round(n.y, 1), round(n.z, 1))
            if key not in memo:
                q = me.vertices[vi].co; c = V(own.data[vi].color[:3]); sway = own.data[vi].color[3]
                if plant: k = 1.0
                else:
                    hit = tot = 0; q2 = q + (poly.center - q) * .06 + n * .012
                    for d in DIRS:
                        w = d.dot(n)
                        for e in (d, -d) if abs(n.z) < .3 else (d if n.z > 0 else -d,):
                            w = e.dot(n)
                            if w > .05:
                                tot += w; h = tree_.ray_cast(q2, e, far)
                                if h[0] is not None: hit += w * (1 - h[3] / far * .7)
                    k = 1 - .82 * (hit / max(tot, 1e-6)); c = c * (1 + .16 * noise.noise(q * .9) + .10 * noise.noise(q * 3.7)); c = c.lerp(V((1, .93, .80)), .10 * max(0, n.z)); c = c.lerp(rgb("5d4a55"), .30 * max(0, 1 - q.z / .55) if size > 1.5 else 0)
                c = c.lerp(rgb("4a2f4f"), (1 - k) * .55) * (.35 + .65 * k); memo[key] = (*c, sway)
            col.data[li].color = memo[key]
    me.color_attributes.remove(me.color_attributes["own"]); me.color_attributes.active_color = me.color_attributes["Color"]; me.color_attributes.render_color_index = 0
m = bpy.data.materials.new("kit"); m.use_nodes = True; a = m.node_tree.nodes.new("ShaderNodeVertexColor"); a.layer_name = "Color"; b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = .9; m.node_tree.links.new(a.outputs[0], b.inputs["Base Color"])
for p in PIECES: p.ob.data.materials.append(m)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format="GLB", export_animations=False, export_vertex_color="ACTIVE", export_texcoords=False)
print("KIT", {p.name: len(p.ob.data.polygons) for p in PIECES}, OUT.stat().st_size // 1024, "KB")
if SHOT:
    x = y = 0
    for i, p in enumerate(sorted(PIECES, key=lambda p: -max(p.ob.dimensions))):
        w = max(p.ob.dimensions.x, 1.2); 
        if x + w > 30: x = 0; y -= 6.5
        p.ob.location = (x + w / 2, y, 1.8 if p.name == "creeper" else .5 if p.name == "garland" else 0); x += w + .7
    s = bpy.context.scene; s.world = bpy.data.worlds.new("w"); s.world.use_nodes = True; s.world.node_tree.nodes["Background"].inputs[0].default_value = (.62, .52, .58, 1); s.world.node_tree.nodes["Background"].inputs[1].default_value = .8
    l = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); l.data.energy = 3.4; l.data.color = (1, .8, .6); l.rotation_euler = (.9, .1, -.7); s.collection.objects.link(l)
    c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(c); s.camera = c; c.location = (15, -34, 17); c.rotation_euler = (1.12, 0, 0); c.data.lens = 34; s.render.engine = "BLENDER_EEVEE"; s.render.resolution_x, s.render.resolution_y = 1800, 1050; s.view_settings.view_transform = "Standard"; s.render.filepath = SHOT; bpy.ops.render.render(write_still=True)
