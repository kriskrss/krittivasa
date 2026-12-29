"""Gives a figure from lift_mesh.py its skeleton and writes the GLB.

    blender -b --python tools/rig_model.py -- name figure.npz faces [picture.png]
"""
import bpy, sys, json, math
import numpy as np
from mathutils import Vector, Matrix
from pathlib import Path
A = sys.argv[sys.argv.index("--") + 1:]; name, src, faces = A[0], A[1], int(A[2]); shot = A[3] if len(A) > 3 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
D = np.load(src); J = {k: Vector(v) for k, v in json.loads(str(D["joints"])).items()}; V, F, UV = D["v"], D["f"], D["uv"]
me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], F.tolist())
me.uv_layers.new(name="UVMap").data.foreach_set("uv", UV.reshape(-1)); body = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(body)
bpy.context.view_layer.objects.active = body; body.select_set(True)
if faces < len(F): m = body.modifiers.new("d", "DECIMATE"); m.ratio = faces / len(F); bpy.ops.object.modifier_apply(modifier="d")
for p in me.polygons: p.use_smooth = True

bones = [("hips", None, "hips", "spine"), ("spine", "hips", "spine", "chest"), ("chest", "spine", "chest", "neck"), ("neck", "chest", "neck", "head"), ("head", "neck", "head", "top")]
for s in "LR":
    bones += [(f"arm{s}", "chest", f"shoulder{s}", f"elbow{s}"), (f"fore{s}", f"arm{s}", f"elbow{s}", f"wrist{s}"), (f"hand{s}", f"fore{s}", f"wrist{s}", f"finger{s}"),
              (f"thigh{s}", "hips", f"hip{s}", f"knee{s}"), (f"shin{s}", f"thigh{s}", f"knee{s}", f"ankle{s}"), (f"foot{s}", f"shin{s}", f"ankle{s}", f"toe{s}")]
if "trunk0" in J:
    n = sum(k.startswith("trunk") for k in J); bones += [(f"trunk{i}", "head" if i == 0 else f"trunk{i-1}", f"trunk{i}", f"trunk{i+1}") for i in range(n - 1)]
arm = bpy.data.armatures.new("rig"); rig = bpy.data.objects.new("rig", arm); bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="EDIT")
for b, parent, a, c in bones:
    e = arm.edit_bones.new(b); e.head, e.tail = J[a], J[c]
    if parent: e.parent = arm.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")

# each point follows the bones nearest to it, but an arm's paint never follows a leg or the other side
seg = [(b, np.array(J[a]), np.array(J[c])) for b, _, a, c in bones]; P = np.array([v.co[:] for v in me.vertices]); R = json.loads(str(D["joints"]))
fat = {"hips": 1.7, "spine": 1.8, "chest": 2.1, "head": 2.0, "neck": 1.1, "thigh": 1.25}; dist = np.zeros((len(P), len(seg)))
for i, (b, a, c) in enumerate(seg):
    ab = c - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1); d = np.linalg.norm(P - a - t[:, None] * ab, axis=1) / fat.get(b.rstrip("LR"), 1)
    if b[-1] in "LR": d = np.where(P[:, 0] * (1 if b[-1] == "L" else -1) < -.015 * R["top"][2], 9, d)
    dist[:, i] = d
me.calc_loop_triangles(); E = np.array([e.vertices[:] for e in me.edges])
w = (dist.min(1)[:, None] / np.maximum(dist, 1e-5)) ** 6; w /= w.sum(1)[:, None]
for _ in range(10):                                                                               # spread along the skin, so joints bend softly
    s = np.zeros_like(w); c = np.zeros(len(w)); np.add.at(s, E[:, 0], w[E[:, 1]]); np.add.at(s, E[:, 1], w[E[:, 0]]); np.add.at(c, E[:, 0], 1); np.add.at(c, E[:, 1], 1)
    w = .5 * w + .5 * s / np.maximum(c, 1)[:, None]
if "extra" in D and len(w) == len(V):                                                             # the trunk follows only its own bones, the tusks only the head
    names = [b for b, *_ in seg]
    trunk = [i for i, b in enumerate(names) if b.startswith("trunk")]
    if trunk: w[:, trunk] = 0; w /= w.sum(1)[:, None]
    for part, (a, b) in json.loads(str(D["extra"])).items():
        if part == "trunk":
            q = 1 / np.maximum(dist[a:b][:, trunk] * 1, 1e-4) ** 4; w[a:b] = 0; w[np.ix_(range(a, b), trunk)] = q / q.sum(1)[:, None]
        else: w[a:b] = 0; w[a:b, names.index("head")] = 1
top4 = np.argsort(-w, 1)[:, :4]; g = [body.vertex_groups.new(name=b) for b, *_ in seg]
for i, row in enumerate(top4):
    t = w[i, row].sum()
    for j in row:
        if w[i, j] / t > .02: g[j].add([i], float(w[i, j] / t), "REPLACE")

mat = bpy.data.materials.new("painted"); mat.use_nodes = True; nt = mat.node_tree; im = nt.nodes.new("ShaderNodeTexImage"); im.image = bpy.data.images.load(src.replace(".npz", ".png"))
p = nt.nodes["Principled BSDF"]; p.inputs["Roughness"].default_value = .85; nt.links.new(im.outputs[0], p.inputs["Base Color"]); me.materials.append(mat)
body.parent = rig; body.modifiers.new("rig", "ARMATURE").object = rig
if "arms" in D:                                                                                   # bring the arms down to where the moves expect them, and call that rest
    for s, want in json.loads(str(D["arms"])).items():
        d = J["elbow" + s] - J["shoulder" + s]; now = math.atan2(abs(d.x), -d.z); turn = (now - want) * (1 if s == "L" else -1) * (1 if d.x * (1 if s == "L" else -1) > 0 else -1); pb = rig.pose.bones["arm" + s]
        pb.matrix = Matrix.Translation(J["shoulder" + s]) @ Matrix.Rotation(turn, 4, "Y") @ Matrix.Translation(-J["shoulder" + s]) @ pb.bone.matrix_local; bpy.context.view_layer.update()
    bpy.context.view_layer.objects.active = body; bpy.ops.object.select_all(action="DESELECT"); body.select_set(True); bpy.ops.object.modifier_apply(modifier="rig")
    bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="POSE"); bpy.ops.pose.armature_apply(); bpy.ops.object.mode_set(mode="OBJECT"); body.modifiers.new("rig", "ARMATURE").object = rig
out = Path(__file__).resolve().parent.parent / "assets" / "models" / f"{name}.glb"
bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_animations=False, export_image_format="JPEG", export_image_quality=88)
print(f"MODEL {name}: {len(me.vertices)} points, {out.stat().st_size // 1024} KB")
if shot:
    s = bpy.context.scene; h = J["top"].z * 1.12
    for k, turn in enumerate((0, -.75, -1.57, math.pi)):
        o = body if k == 0 else body.copy()
        if k: bpy.context.collection.objects.link(o); o.modifiers.clear(); o.parent = None
        o.location.x, o.rotation_euler.z = (k - 1.5) * h * .64, turn
    s.world = bpy.data.worlds.new("w"); s.world.use_nodes = True; s.world.node_tree.nodes["Background"].inputs[0].default_value = (.5, .5, .55, 1)
    l = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); l.data.energy = 2.2; l.rotation_euler = (.8, .2, -.5); s.collection.objects.link(l)
    c = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); s.collection.objects.link(c); s.camera = c; c.data.type = "ORTHO"; c.data.ortho_scale = h * 2.6
    c.location = (0, -20, h * .47 + 3); c.rotation_euler = (math.pi / 2 - .15, 0, 0); s.render.engine = "BLENDER_EEVEE"; s.render.resolution_x, s.render.resolution_y = 1800, 760
    s.view_settings.view_transform = "Standard"; s.render.filepath = shot; bpy.ops.render.render(write_still=True)
