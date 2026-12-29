"""Builds the characters:  blender -b --python tools/make_models.py [-- name ...] [--shot folder]

Each body is a few rounded shapes melted into one skin, painted by rule into vertex colours and
tied to a small skeleton. Ornaments follow one bone each. The game moves the bones itself.
Blender axes: x is his left, -y is forward, z is up.
"""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix, noise
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "assets" / "models"
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SHOT = ARGS[ARGS.index("--shot") + 1] if "--shot" in ARGS else None
V = Vector


def rgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return V([x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c])


def mix(a, b, t): return a.lerp(b, max(0, min(1, t)))
def smooth(a, b, x): t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t)


GOLD, DARKGOLD = rgb("e0a53c"), rgb("9a6420")


class Figure:
    def __init__(self, name, joints):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.name, self.j, self.parts, self.lumps = name, {k: V(v) for k, v in joints.items()}, [], []
        j = self.j
        self.bones = [("hips", None, "hips", "spine"), ("spine", "hips", "spine", "chest"), ("chest", "spine", "chest", "neck"),
                      ("neck", "chest", "neck", "head"), ("head", "neck", "head", "top")]
        for s in "LR":
            self.bones += [(f"arm{s}", "chest", f"shoulder{s}", f"elbow{s}"), (f"fore{s}", f"arm{s}", f"elbow{s}", f"wrist{s}"),
                           (f"hand{s}", f"fore{s}", f"wrist{s}", f"finger{s}"), (f"thigh{s}", "hips", f"hip{s}", f"knee{s}"),
                           (f"shin{s}", f"thigh{s}", f"knee{s}", f"ankle{s}"), (f"foot{s}", f"shin{s}", f"ankle{s}", f"toe{s}")]
        self.seg = {b: (j[a], j[c]) for b, _, a, c in self.bones}

    # ---- the body
    def ball(self, at, size): self.lumps.append((V(at), V(size) if hasattr(size, "__len__") else V((size,) * 3)))

    def limb(self, a, b, ra, rb, bulge=0.0, n=9):
        a, b = V(self.j.get(a, a) if isinstance(a, str) else a), V(self.j.get(b, b) if isinstance(b, str) else b)
        for i in range(n + 1):
            t = i / n; self.ball(a.lerp(b, t), ra + (rb - ra) * t + bulge * math.sin(math.pi * min(1, t * 1.35)))

    def skin(self, voxel, paint):
        bm = bmesh.new()
        for c, r in self.lumps:
            bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*r, 1)))
        me = bpy.data.meshes.new("body"); bm.to_mesh(me); ob = bpy.data.objects.new("body", me)
        bpy.context.collection.objects.link(ob); bpy.context.view_layer.objects.active = ob
        m = ob.modifiers.new("r", "REMESH"); m.mode = "VOXEL"; m.voxel_size = voxel
        m = ob.modifiers.new("s", "SMOOTH"); m.factor = .6; m.iterations = 5
        bpy.ops.object.modifier_apply(modifier="r"); bpy.ops.object.modifier_apply(modifier="s")
        self.finish(ob, paint, None)

    def weights(self, p):
        """The two or three nearest bones, falling off quickly, never across to the other side."""
        d = []
        for b, (a, c) in self.seg.items():
            if b[-1] in "LR" and p.x * (1 if b[-1] == "L" else -1) < -0.02: continue
            ab = c - a; t = max(0, min(1, (p - a).dot(ab) / ab.length_squared)); d.append(((p - a - ab * t).length / self.fat.get(b.rstrip("LR"), 1), b))
        d.sort(); near = max(d[0][0], 1e-4)
        w = [(b, (near / max(x, 1e-4)) ** 7) for x, b in d[:3]]; s = sum(x for _, x in w)
        return [(b, x / s) for b, x in w if x / s > .03]

    fat = {"hips": 1.5, "spine": 1.6, "chest": 1.9, "head": 1.4}

    # ---- things worn or held
    def add(self, bm, paint, bone, soft=True):
        me = bpy.data.meshes.new("part"); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new("part", me); bpy.context.collection.objects.link(ob); self.finish(ob, paint, bone, soft); return ob

    def finish(self, ob, paint, bone, soft=True):
        me = ob.data
        for f in me.polygons: f.use_smooth = soft
        col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
        for v in me.vertices:
            c = paint(v.co, v.normal) if callable(paint) else paint
            shade = .80 + .20 * smooth(-.8, .7, v.normal.z)                            # painted light from above
            col.data[v.index].color = (*(c * shade), 1)
        groups = {b: ob.vertex_groups.new(name=b) for b in self.seg}
        for v in me.vertices:
            for b, w in ([(bone, 1)] if isinstance(bone, str) else self.weights(v.co)): groups[b].add([v.index], w, "REPLACE")
        self.parts.append(ob)

    def orb(self, at, size, paint, bone, sub=3, turn=None):
        bm = bmesh.new(); s = V(size) if hasattr(size, "__len__") else V((size,) * 3)
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1, matrix=Matrix.Translation(at) @ (turn or Matrix()) @ Matrix.Diagonal((*s, 1)))
        return self.add(bm, paint, bone)

    def tube(self, pts, radii, paint, bone, sides=10, closed=False):
        """A tube through points; radii one number or one for each point."""
        pts = [V(p) for p in pts]; n = len(pts); bm = bmesh.new(); rings = []; up = None
        for i, p in enumerate(pts):
            a, b = (pts[i - 1], pts[(i + 1) % n]) if closed else (pts[max(0, i - 1)], pts[min(n - 1, i + 1)])
            d = (b - a).normalized()
            up = (d.orthogonal() if up is None else up - d * up.dot(d)).normalized(); side = d.cross(up)
            r = radii[i] if hasattr(radii, "__len__") else radii
            rings.append([bm.verts.new(p + (up * math.cos(k * math.tau / sides) + side * math.sin(k * math.tau / sides)) * r) for k in range(sides)])
        for i in range(n if closed else n - 1):
            A, B = rings[i], rings[(i + 1) % n]
            for k in range(sides): bm.faces.new((A[k], A[(k + 1) % sides], B[(k + 1) % sides], B[k]))
        if not closed: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        return self.add(bm, paint, bone)

    def ring(self, at, r, thick, paint, bone, tilt=(0, 0, 0), squash=1, n=28):
        from mathutils import Euler
        q = Euler(tilt).to_matrix()
        return self.tube([V(at) + q @ V((math.cos(a) * r, math.sin(a) * r * squash, 0)) for a in (k * math.tau / n for k in range(n))], thick, paint, bone, 8, True)

    def skirt(self, top, bottom, r0, r1, paint, squash=.8, folds=9, deep=.03, split=0.0, n=54):
        """Cloth from the waist; it follows the hips above and the legs below."""
        bm = bmesh.new(); rows = 9; R = []
        for i in range(rows):
            t = i / (rows - 1); row = []
            for k in range(n):
                a = k * math.tau / n; r = r0 + (r1 - r0) * t ** .7 + deep * t * math.sin(a * folds); front = max(0, -math.sin(a)) ** 8
                row.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r * squash, top + (bottom - top) * t * (1 - split * front))))
            R.append(row)
        for i in range(rows - 1):
            for k in range(n): bm.faces.new((R[i][k], R[i + 1][k], R[i + 1][(k + 1) % n], R[i][(k + 1) % n]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = self.add(bm, paint, "hips")
        L, H = ob.vertex_groups["thighL"], ob.vertex_groups["hips"]; Rr = ob.vertex_groups["thighR"]
        for v in ob.data.vertices:
            t = smooth(0, 1, (top - v.co.z) / (top - bottom)) * .75; s = smooth(-.12, .12, v.co.x)
            H.add([v.index], 1 - t, "REPLACE"); L.add([v.index], t * s, "REPLACE"); Rr.add([v.index], t * (1 - s), "REPLACE")
        return ob

    def save(self):
        arm = bpy.data.armatures.new("rig"); rig = bpy.data.objects.new("rig", arm); bpy.context.collection.objects.link(rig)
        bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="EDIT")
        for b, parent, a, c in self.bones:
            e = arm.edit_bones.new(b); e.head, e.tail = self.j[a], self.j[c]
            if parent: e.parent = arm.edit_bones[parent]
        bpy.ops.object.mode_set(mode="OBJECT")
        mat = bpy.data.materials.new("painted"); mat.use_nodes = True; nt = mat.node_tree
        a = nt.nodes.new("ShaderNodeVertexColor"); a.layer_name = "Color"
        p = nt.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = .8; nt.links.new(a.outputs[0], p.inputs["Base Color"])
        bpy.ops.object.select_all(action="DESELECT")
        for o in self.parts: o.select_set(True)
        body = self.parts[0]; bpy.context.view_layer.objects.active = body; bpy.ops.object.join()
        body.name = self.name; body.data.materials.clear(); body.data.materials.append(mat)
        body.parent = rig; body.modifiers.new("rig", "ARMATURE").object = rig
        OUT.mkdir(parents=True, exist_ok=True); f = OUT / f"{self.name}.glb"
        bpy.ops.export_scene.gltf(filepath=str(f), export_format="GLB", export_animations=False, export_vertex_color="ACTIVE", export_all_influences=False)
        print(f"MODEL {self.name}: {len(body.data.vertices)} points, {f.stat().st_size // 1024} KB")
        if SHOT: self.shoot(body)

    def shoot(self, body):
        s = bpy.context.scene; h = self.j["top"].z * 1.15
        rig = body.parent
        for k, turn in enumerate((0, -.9, math.pi)):
            for o in ([body] if k == 0 else [body.copy()]):
                if k: bpy.context.collection.objects.link(o); o.modifiers.clear(); o.parent = None
                o.location.x, o.rotation_euler.z = (k - 1) * h * .95, turn
        w = bpy.data.worlds.new("w"); s.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.35, .38, .48, 1)
        l = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); l.data.energy = 3; l.rotation_euler = (.8, .2, -.5); s.collection.objects.link(l)
        c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(c); s.camera = c
        c.data.type = "ORTHO"; c.data.ortho_scale = h * 3; c.location = (0, -20, h * .62); c.rotation_euler = (math.pi / 2 - .1, 0, 0); c.location.z = h * .5 + 2
        s.render.engine = "BLENDER_EEVEE"; s.render.resolution_x, s.render.resolution_y = 1500, 620; s.view_settings.view_transform = "Standard"
        s.render.filepath = f"{SHOT}/{self.name}.png"; bpy.ops.render.render(write_still=True)


def person(name, h=1.0, wide=1.0, arm=1.0):
    """Joints of a standing figure 1.8 m tall, before scaling."""
    j = dict(hips=(0, 0, .95), spine=(0, 0, 1.08), chest=(0, .01, 1.26), neck=(0, .01, 1.50), head=(0, 0, 1.58), top=(0, 0, 1.82))
    for s, k in (("L", 1), ("R", -1)):
        j |= {f"shoulder{s}": (k * .20 * wide, .01, 1.43), f"elbow{s}": (k * .36 * wide, .02, 1.17), f"wrist{s}": (k * .47 * wide, -.05, .93), f"finger{s}": (k * .51 * wide, -.08, .82),
              f"hip{s}": (k * .10 * wide, 0, .92), f"knee{s}": (k * .125 * wide, -.01, .50), f"ankle{s}": (k * .135 * wide, .02, .09), f"toe{s}": (k * .16 * wide, -.17, .03)}
    return Figure(name, {k: V(v) * h for k, v in j.items()})


def human_body(f, h=1.0, m=1.0, wide=1.0, head=True, belly=0.0):
    """Lumps for a lean, strong body; m is how heavy it is."""
    B, L = lambda x, y, z, *s: f.ball(V((x, y, z)) * h, V(s) * h), f.limb
    B(0, 0, .96, .145 * wide, .105 * m, .10); B(0, -.005, 1.08, .125 * wide, .092 * m, .11); B(0, .0, 1.20, .15 * wide, .10 * m, .12)
    B(0, .01, 1.33, .185 * wide, .115 * m, .13)
    if belly: B(0, -.09 * belly, 1.06, .17 * wide * belly, .15 * belly, .16)
    for k in (1, -1):
        B(k * .085 * wide, -.075 * m, 1.345, .092 * wide, .05, .068); B(k * .10 * wide, .06, 1.38, .10, .06, .10)
        B(k * .055, -.085 * m, 1.16, .045, .028, .05); B(k * .055, -.083 * m, 1.07, .042, .026, .05); B(k * .075 * wide, .055, .94, .085, .085, .09)
        s = "L" if k > 0 else "R"
        B(k * .205 * wide, .01, 1.42, .078 * m, .078 * m, .082 * m)
        L(f"shoulder{s}", f"elbow{s}", .058 * m * h, .045 * m * h, .012 * h); L(f"elbow{s}", f"wrist{s}", .046 * m * h, .030 * m * h, .008 * h)
        w, e = f.j[f"wrist{s}"], f.j[f"finger{s}"]; f.ball(w.lerp(e, .45), V((.032, .042, .055)) * h * m); f.ball(w.lerp(e, .5) + V((-k * .02, -.035, .01)) * h, .017 * h * m)
        f.ball(w.lerp(e, .95), V((.026, .036, .035)) * h * m)
        L(f"hip{s}", f"knee{s}", .088 * m * h, .056 * m * h, .010 * h); L(f"knee{s}", f"ankle{s}", .055 * m * h, .036 * m * h, .013 * h)
        a, t = f.j[f"ankle{s}"], f.j[f"toe{s}"]; L(a + V((0, .03, -.045)) * h, t, .042 * h * m, .030 * h * m); f.ball(a.lerp(t, .8), V((.048, .06, .026)) * h * m)
    L("neck", "head", .056 * m * h, .052 * m * h)
    if head:
        B(0, .012, 1.70, .083, .098, .102); B(0, -.018, 1.635, .062, .072, .066); B(0, -.062, 1.594, .028, .026, .022)      # skull, jaw, chin
        B(0, -.102, 1.660, .012, .017, .024); B(0, -.092, 1.688, .010, .012, .03)                                              # nose
        for k in (1, -1): B(k * .036, -.076, 1.648, .024, .02, .02); B(k * .034, -.083, 1.712, .03, .014, .010); B(k * .086, .012, 1.668, .012, .024, .034)


def face(f, h, eye, z=1.688, half=.45):
    """Long calm eyes, brows and a closed mouth."""
    dark = rgb("1b1420")
    for k in (1, -1):
        at = V((k * .035, -.0935, z)) * h
        f.orb(at, V((.019, .007, .0095)) * h, rgb("f3ecdc"), "head", 2); f.orb(at + V((0, -.0055, .0005)) * h, V((.0085, .004, .0088)) * h, eye, "head", 2)
        f.tube([at + V((k * x, y, d)) * h for x, y, d in ((-.021, .001, -.002), (-.010, -.005, .007), (.004, -.005, .0095), (.018, .002, .005), (.030, .012, .004))], [.001 * h, .0022 * h, .0027 * h, .0024 * h, .001 * h], dark, "head", 6)
        f.tube([at + V((k * x, y, d)) * h for x, y, d in ((-.020, -.004, .021), (-.004, -.007, .029), (.014, -.002, .030), (.030, .012, .022))], [.0025 * h, .0038 * h, .0034 * h, .001 * h], dark, "head", 6)
    f.tube([V((x, y, 1.6225)) * h for x, y in ((-.024, -.080), (-.010, -.090), (0, -.0915), (.010, -.090), (.024, -.080))], [.0015 * h, .0042 * h, .0035 * h, .0042 * h, .0015 * h], rgb("6d3a40"), "head", 6)


def shiva():
    f = person("shiva", 1.04); h = 1.04; human_body(f, h, 1.04, 1.06)
    ash, blue, throat = rgb("a9bdd0"), rgb("6d8cad"), rgb("2f5c95")

    def paint(p, n):
        q = p / h; c = mix(blue, ash, .55 + .45 * noise.noise(p * 7) + .25 * n.z)
        c = mix(c, throat, smooth(.055, .0, abs(q.z - 1.525)) * smooth(.03, -.03, q.y))
        for z in (1.728, 1.742, 1.756):                                                 # three lines of ash
            if q.y < -.055 and abs(q.x) < .058 and abs(q.z - z) < .0042: c = rgb("f6f3ea")
        for z in (1.33, 1.345, 1.36):
            if abs(q.x) > .27 and abs(q.z - z + .02) < .006: c = rgb("eef0ee")
        return c
    f.skin(.0125, paint); face(f, h, rgb("2a1a12"))
    f.orb(V((0, -.0945, 1.742)) * h, V((.0055, .005, .015)) * h, rgb("d8452b"), "head", 2)

    hair, light = rgb("2b1b18"), rgb("6b4630")
    strand = lambda p, n: mix(hair, light, .5 + .9 * noise.noise(V((p.x * 45, p.y * 45, p.z * 9))))
    f.orb(V((0, .028, 1.737)) * h, V((.093, .098, .083)) * h, strand, "head")
    for i in range(16):                                                                 # locks swept up into the knot
        a = math.pi * (i / 15) * 1.24 - .38; x, y = math.cos(a), math.sin(a)
        f.tube([V((x * .092, .022 + y * .098, 1.722)) * h, V((x * .083, .028 + y * .088, 1.782)) * h, V((x * .048, .034 + y * .05, 1.825)) * h, V((x * .024, .034 + y * .025, 1.85)) * h], [.017 * h, .019 * h, .017 * h, .013 * h], strand, "head", 7)
    for i in range(3): f.ring(V((0, .034, 1.852 + i * .030)) * h, (.043 - i * .009) * h, .021 * h, strand, "head", (.1 * i, .12 * (-1) ** i, i))
    f.orb(V((0, .034, 1.935)) * h, V((.026, .026, .035)) * h, strand, "head")
    f.ring(V((0, .034, 1.836)) * h, .040 * h, .008 * h, GOLD, "head")
    for k in (1, -1):                                                                   # long locks behind and on the shoulders
        for i, (x, y, z, r) in enumerate(((.075, .055, 1.30, .016), (.045, .095, 1.20, .018), (.015, .105, 1.14, .018), (.105, .0, 1.36, .013))):
            f.tube([V((k * x * .9, .05 + y * .3, 1.70)) * h, V((k * (x + .012), y * .9 + .03, 1.58)) * h, V((k * (x + .035), y + .035, 1.44)) * h, V((k * (x + .02), y + .03 + .012 * i, z)) * h], [r * h, r * 1.05 * h, r * .95 * h, r * .35 * h], strand, "head" if i == 3 else "chest", 7)
    m = [V((-.062 + .0, 0, 0)) for _ in range(1)]                                      # the crescent moon
    f.tube([V((.052 + math.cos(a) * .040, -.040, 1.835 + math.sin(a) * .040)) * h for a in (math.radians(d) for d in range(-205, 26, 14))], [(.0015 + .0095 * math.sin(math.pi * i / 16)) * h for i in range(17)], rgb("fff6d8"), "head", 8)

    snake = lambda p, n: mix(rgb("27382f"), rgb("8d9a55"), .5 + .5 * math.sin(p.x * 170 + p.y * 120)) if n.z > -.3 else rgb("c9bf8a")
    pts = [V((math.cos(a) * (.098 + .012 * i / 30), .012 + math.sin(a) * .088, 1.485 + .035 * math.sin(a) + .012 * i / 10)) * h for i, a in ((i, i / 30 * math.tau * 1.35 + .6) for i in range(31))]
    pts += [V((.02, -.135, 1.475)) * h, V((.075, -.150, 1.50)) * h, V((.088, -.158, 1.555)) * h, V((.088, -.172, 1.595)) * h]
    f.tube(pts, [(.006 + .012 * min(1, i / 9)) * h for i in range(len(pts))], snake, "chest", 9)
    f.orb(V((.088, -.176, 1.585)) * h, V((.034, .010, .036)) * h, snake, "chest", 2); f.orb(V((.088, -.190, 1.615)) * h, V((.014, .022, .012)) * h, snake, "chest", 2)

    bead, wood = rgb("7a3b22"), rgb("4a2115")
    for r, drop, y in ((.095, .105, -.125), (.115, .19, -.125)):
        for i in range(25):
            t = i / 24 * 2 - 1; at = V((t * r, y + .055 * t * t + .012 * (drop > .15), 1.475 - drop * (1 - t * t) + .0)) * h; f.orb(at, .0105 * h, bead if i % 2 else wood, "chest", 1)
    for s, k in (("L", 1), ("R", -1)):
        for a, b, t, r in ((f"shoulder{s}", f"elbow{s}", .45, .064), (f"elbow{s}", f"wrist{s}", .86, .040)):
            A, B = f.j[a], f.j[b]; d = (B - A).normalized(); u = d.orthogonal().normalized(); w = d.cross(u)
            for i in range(12): f.orb(A.lerp(B, t) + (u * math.cos(i * math.tau / 12) + w * math.sin(i * math.tau / 12)) * r * h, .0135 * h, bead if i % 2 else wood, ("arm" if t < .5 else "fore") + s, 1)
        f.ring(f.j[f"ankle{s}"] + V((0, 0, .035)) * h, .045 * h, .009 * h, GOLD, f"shin{s}")

    def tiger(p, n):
        q = p / h; a = math.atan2(q.y, q.x); s = math.sin(q.z * 62 + 2.2 * math.sin(a * 5) + 3 * noise.noise(p * 6)) * (.6 + .5 * noise.noise(p * 11 + V((3, 0, 0))))
        return rgb("2a1712") if s > .36 else mix(rgb("d98a35"), rgb("f0c98a"), smooth(.80, .52, q.z))
    f.skirt(1.02 * h, .56 * h, .162 * h, .245 * h, tiger, .80, 5, .014 * h, .16)
    sash = lambda p, n: mix(rgb("c9431f"), rgb("f0913a"), .5 + .5 * math.sin(p.z * 160 + p.x * 40))
    f.ring(V((0, 0, 1.015)) * h, .160 * h, .026 * h, sash, "hips", squash=.80); f.ring(V((0, 0, .985)) * h, .168 * h, .018 * h, sash, "hips", (.06, .05, 0), .80)
    f.tube([V((.09, -.125, 1.00)) * h, V((.105, -.165, .88)) * h, V((.115, -.185, .72)) * h, V((.12, -.19, .58)) * h], [.018 * h, .028 * h, .032 * h, .022 * h], sash, "thighL", 8)
    f.save()


def helmet(f, h, colour, spike=.12):
    f.orb(V((0, .012, 1.738)) * h, V((.106, .118, .085)) * h, lambda p, n: mix(colour, GOLD, .7 if math.sin(math.atan2(p.y, p.x) * 8) > .75 else 0), "head")
    f.ring(V((0, .008, 1.722)) * h, .110 * h, .012 * h, GOLD, "head", squash=1.08); f.tube([V((0, .012, 1.80)) * h, V((0, .012, 1.84)) * h, V((0, .012, 1.82 + spike)) * h], [.026 * h, .016 * h, .002 * h], GOLD, "head", 8)


def soldier(name, skin, cloth, metal, bow):
    f = person(name, 1.0, 1.05); human_body(f, 1.0, 1.0, 1.05)
    a, b = rgb(skin), rgb(skin) * .55
    f.skin(.0145, lambda p, n: mix(b, a, .62 + .5 * noise.noise(p * 6) + .2 * n.z)); face(f, 1.0, rgb("ff9a1f")); helmet(f, 1.0, rgb(metal))
    for k in (1, -1):
        f.tube([V((k * .085, 0, 1.75)), V((k * .135, -.02, 1.80)), V((k * .145, -.05, 1.87)), V((k * .125, -.075, 1.92))], [.022, .019, .012, .002], rgb("d9c69a"), "head", 8)
        f.orb(V((k * .02, -.079, 1.612)), V((.0045, .005, .012)), rgb("f3ead2"), "head", 1)
        s = "L" if k > 0 else "R"; f.orb(f.j[f"shoulder{s}"] + V((k * .02, 0, .035)), (.09, .09, .06), lambda p, n: mix(rgb(metal), GOLD, smooth(1.45, 1.43, p.z)), f"arm{s}")
        A, B = f.j[f"elbow{s}"], f.j[f"wrist{s}"]; f.tube([A.lerp(B, .35), A.lerp(B, .9)], [.060, .046], rgb(metal), f"fore{s}", 12); f.ring(f.j[f"ankle{s}"] + V((0, 0, .04)), .046, .011, GOLD, f"shin{s}")
    f.skirt(1.0, .60, .165, .255, lambda p, n: GOLD if p.z < .635 else mix(rgb(cloth), rgb(cloth) * .5, .5 + .5 * math.sin(math.atan2(p.y, p.x) * 14)), .8, 14, .012, .1)
    f.ring(V((0, 0, 1.0)), .165, .022, DARKGOLD, "hips", squash=.8); f.orb(V((0, -.135, 1.0)), (.045, .02, .045), GOLD, "hips", 2)
    band = [V((-.17, -.03, 1.44)), V((-.08, -.125, 1.33)), V((.03, -.125, 1.18)), V((.13, -.07, 1.05))]; f.tube(band, .018, rgb(cloth), "chest", 6)
    if bow:
        f.tube([V((.05, .12, 1.12)), V((-.10, .15, 1.50))], [.045, .055], rgb("5b2f1e"), "chest", 10)
        for i in range(5): f.tube([V((-.10 + .02 * (i - 2), .15 + .012 * (i % 2), 1.48)), V((-.14 + .022 * (i - 2), .16, 1.64))], [.004, .012], rgb("e8dcc0"), "chest", 5)
    f.save()


def brute():
    f = person("brute", 1.42, 1.42); h = 1.42; human_body(f, h, 1.5, 1.42, True, 1.25)
    a, b = rgb("8a3340"), rgb("3d1524"); f.skin(.026, lambda p, n: mix(b, a, .6 + .5 * noise.noise(p * 4) + .25 * n.z)); face(f, h, rgb("ffb02e")); helmet(f, h, rgb("6d4a2a"), .16)
    for k in (1, -1):
        s = "L" if k > 0 else "R"
        f.tube([V((k * .034, -.075, 1.60)) * h, V((k * .05, -.118, 1.61)) * h, V((k * .058, -.128, 1.66)) * h], [.013 * h, .011 * h, .001 * h], rgb("f3ead2"), "head", 8)
        f.tube([V((k * .09, .0, 1.76)) * h, V((k * .19, -.01, 1.79)) * h, V((k * .235, -.03, 1.87)) * h, V((k * .20, -.05, 1.95)) * h], [.034 * h, .030 * h, .018 * h, .002 * h], rgb("d9c69a"), "head", 9)
        f.orb(f.j[f"shoulder{s}"] + V((k * .03, 0, .05)) * h, V((.135, .13, .085)) * h, lambda p, n: mix(rgb("7a5229"), GOLD, smooth(1.46 * h, 1.43 * h, p.z)), f"arm{s}")
        A, B = f.j[f"elbow{s}"], f.j[f"wrist{s}"]; f.tube([A.lerp(B, .3), A.lerp(B, .92)], [.092 * h, .068 * h], rgb("7a5229"), f"fore{s}", 14); f.ring(A.lerp(B, .92), .066 * h, .012 * h, GOLD, f"fore{s}")
    f.orb(V((0, -.115, 1.32)) * h, V((.15, .07, .12)) * h, lambda p, n: GOLD if abs(math.hypot(p.x, p.z - 1.32 * h) - .10) < .016 or math.hypot(p.x, p.z - 1.32 * h) < .04 else rgb("7a5229"), "chest")
    f.skirt(.98 * h, .52 * h, .235 * h, .32 * h, lambda p, n: GOLD if p.z < .56 * h else mix(rgb("2f3d6d"), rgb("16204a"), .5 + .5 * math.sin(math.atan2(p.y, p.x) * 12)), .92, 12, .016 * h, .1)
    f.ring(V((0, 0, .985)) * h, .24 * h, .03 * h, DARKGOLD, "hips", squash=.95); f.save()


def gajasura():
    h = 2.5; f = person("gajasura", h, 1.42); human_body(f, h, 1.5, 1.42, False, 1.15)
    B = lambda x, y, z, *s: f.ball(V((x, y, z)) * h, V(s) * h)
    B(0, .02, 1.70, .150, .150, .150); B(0, -.07, 1.65, .115, .11, .115)
    for k in (1, -1): B(k * .062, .0, 1.795, .085, .095, .075); B(k * .085, -.09, 1.60, .055, .06, .06); B(k * .07, -.145, 1.70, .038, .025, .022)
    trunk = [(0, -.16, 1.63, .066), (0, -.215, 1.55, .058), (0, -.235, 1.46, .050), (.005, -.235, 1.37, .044), (.02, -.245, 1.28, .038), (.05, -.275, 1.21, .033), (.09, -.315, 1.18, .029), (.125, -.335, 1.21, .025)]
    for (x, y, z, r), (X, Y, Z, q) in zip(trunk, trunk[1:]): f.limb(V((x, y, z)) * h, V((X, Y, Z)) * h, r * h, q * h, 0, 5)
    hide, dark, pink = rgb("756a8c"), rgb("38304f"), rgb("b98390")

    def paint(p, n):
        q = p / h; c = mix(dark, hide, .62 + .45 * noise.noise(p * 2.5) + .25 * n.z)
        if q.y < -.12 and 1.15 < q.z < 1.62: c = mix(c, dark, .45 * (math.sin(q.z * 260) > .55))          # folds of the trunk
        if q.y < -.10 and q.z > 1.66: c = mix(c, pink, .55 * smooth(.25, .6, noise.noise(p * 9) + .35))      # freckles, as elephants have
        if q.y < -.08 and q.z > 1.74 and abs(q.x) < .055: c = mix(c, GOLD, abs(math.sin(q.x * 90)) > .82)
        return c
    f.skin(.04, paint)
    for k in (1, -1):
        s = "L" if k > 0 else "R"
        at = V((k * .098, -.142, 1.668)) * h; f.orb(at, V((.018, .014, .015)) * h, rgb("ffb52b"), "head", 2); f.orb(at + V((k * .004, -.011, 0)) * h, V((.006, .005, .009)) * h, rgb("26100c"), "head", 2)
        f.tube([at + V((k * x, y, z)) * h for x, y, z in ((-.024, -.004, .010), (-.006, -.010, .019), (.018, .004, .016))], [.004 * h, .008 * h, .004 * h], dark, "head", 6)
        f.tube([V((k * .078, -.165, 1.585)) * h, V((k * .100, -.235, 1.52)) * h, V((k * .118, -.315, 1.50)) * h, V((k * .112, -.385, 1.545)) * h, V((k * .095, -.42, 1.61)) * h], [.026 * h, .025 * h, .020 * h, .012 * h, .002 * h], lambda p, n: mix(rgb("fff3d6"), rgb("cfa86a"), smooth(-.25 * h, -.17 * h, p.y)), "head", 12)
        for y, z, x, r in ((-.225, 1.525, .098, .029), (-.285, 1.503, .112, .025)): f.ring(V((k * x, y, z)) * h, r * h, .008 * h, GOLD, "head", (1.25, 0, 0))
        bm = bmesh.new(); cols, rows = 13, 11; g = []                                                         # an ear: a fan with a soft fold
        for i in range(rows):
            t = i / (rows - 1)
            g.append([bm.verts.new(V((k * (.115 + t * (.21 + .05 * math.sin(a * 1.3 + .4))* math.cos(a * .5) ** .4), .02 + .06 * t + .022 * math.sin(a * 5) * t, 1.70 - math.sin(a) * (.05 + .20 * t))) * h) for a in (-1.05 + 2.35 * c / (cols - 1) for c in range(cols))])
        for i in range(rows - 1):
            for c in range(cols - 1): bm.faces.new((g[i][c], g[i][c + 1], g[i + 1][c + 1], g[i + 1][c]))
        r = bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=.012 * h); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        f.add(bm, lambda p, n: mix(hide, pink, .75 * smooth(0, -.4, n.y) * smooth(.36, .2, abs(p.x) / h)) if n.y < 0 else mix(dark, hide, .6), "head")
        f.ring(V((k * .235, .055, 1.50)) * h, .034 * h, .008 * h, GOLD, "head", (1.57, 0, .3))
        f.orb(f.j[f"shoulder{s}"] + V((k * .04, 0, .055)) * h, V((.150, .14, .085)) * h, lambda p, n: rgb("a02a2a") if math.sin(p.x * 14 / h * 2.5) > .55 else mix(GOLD, DARKGOLD, .5 + .5 * math.sin(p.z * 90 / h)), f"arm{s}")
        A, C = f.j[f"elbow{s}"], f.j[f"wrist{s}"]; f.tube([A.lerp(C, .35), A.lerp(C, .6), A.lerp(C, .94)], [.090 * h, .083 * h, .066 * h], lambda p, n: mix(GOLD, DARKGOLD, .5 + .5 * math.sin(p.z * 70 / h * 2)), f"fore{s}", 16)
        f.ring(f.j[f"ankle{s}"] + V((0, 0, .05)) * h, .078 * h, .018 * h, GOLD, f"shin{s}")
    red = rgb("a3202b")
    f.tube([V((0, .02, z)) * h for z in (1.835, 1.86, 1.90, 1.95, 2.0, 2.03, 2.10)], [r * h for r in (.118, .124, .098, .10, .062, .040, .002)], lambda p, n: red if int(p.z / h * 55) % 3 == 0 else GOLD, "head", 20)
    f.ring(V((0, .012, 1.838)) * h, .124 * h, .016 * h, GOLD, "head")
    for i in range(9): a = math.pi * (1.12 + .76 * i / 8); f.tube([V((math.cos(a) * .122, .012 + math.sin(a) * .122, 1.845)) * h, V((math.cos(a) * .128, .012 + math.sin(a) * .128, 1.90 + .035 * (i % 2 == 0))) * h], [.017 * h, .002 * h], GOLD if i % 2 else red, "head", 6)
    f.orb(V((0, -.125, 1.862)) * h, V((.018, .012, .024)) * h, rgb("2ec4b6"), "head", 2)
    for r, z in ((.17, .10), (.20, .19)):
        f.tube([V((t * r, -.145 - .03 * (1 - t * t) * (z > .15) + .10 * t * t, 1.47 - z * (1 - t * t))) * h for t in (i / 12 - 1 for i in range(25))], .015 * h, GOLD, "chest", 8)
    f.orb(V((0, -.185, 1.28)) * h, V((.035, .016, .042)) * h, rgb("c0282f"), "chest", 2)
    f.skirt(.99 * h, .38 * h, .245 * h, .335 * h, lambda p, n: GOLD if p.z < .425 * h or (abs(p.x) < .02 * h and p.y < 0) else mix(rgb("a3202b"), rgb("4d0f22"), .5 + .5 * math.sin(math.atan2(p.y, p.x) * 13)), .95, 13, .018 * h, .06)
    f.ring(V((0, 0, .985)) * h, .25 * h, .032 * h, GOLD, "hips", squash=.97); f.orb(V((0, -.25, .985)) * h, V((.06, .025, .05)) * h, DARKGOLD, "hips", 2)
    f.save()


ALL = dict(shiva=shiva, sword=lambda: soldier("sword", "2f8a86", "9d2433", "8b5a2b", False), bow=lambda: soldier("bow", "5d4b94", "c77a22", "3f5a6b", True), brute=brute, gajasura=gajasura)
for n in ([a for a in ARGS if a in ALL] or ALL): ALL[n]()
