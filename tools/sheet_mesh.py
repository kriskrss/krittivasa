"""Turns a painted model sheet into a solid, painted figure.

    python tools/sheet_mesh.py sheet.png figure.json out.npz     then tools/rig_model.py in Blender

The sheet shows the figure from the front, the side (facing left) and the back at one scale. Row by
row, the outline from the front gives the widths and the outline from the side gives the depths; the
result is smoothed, and every face takes its paint from the view it looks towards.
"""
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from skimage import measure

sheet, spec, out = sys.argv[1:4]
F = json.load(open(spec)); img = Image.open(sheet).convert("RGB"); a = np.asarray(img).astype(float); H, W = a.shape[:2]
yy, xx = np.mgrid[0:H, 0:W]; rim = np.zeros((H, W), bool); rim[:22] = rim[:, :12] = rim[:, -12:] = True      # the grey is not quite even: fit it
fit = lambda y, x: np.stack([np.ones_like(x), x / W, y / H, (x / W) ** 2, (y / H) ** 2], -1).astype(float)
bg = fit(yy, xx) @ np.linalg.lstsq(fit(yy[rim], xx[rim]), a[rim], rcond=None)[0]
sat = a.max(2) - a.min(2)
fg = (np.abs(a - bg).max(2) > F.get("cut", 26)) & ~((sat < F.get("shadow", 9)) & (a.min(2) > F.get("shadowDark", 128)) & (np.arange(H)[:, None] > F["foot"] - 45))   # not the soft shadow on the ground
fg = nd.binary_fill_holes(nd.binary_opening(fg, iterations=1))
def view(name):
    x0, x1 = F["views"][name]; m = np.zeros_like(fg); m[F["head"] - 4:F["foot"] + 1, x0:x1] = fg[F["head"] - 4:F["foot"] + 1, x0:x1]
    l, n = nd.label(m); s = nd.sum(m, l, range(1, n + 1)); m = l == 1 + int(np.argmax(s))
    for bx0, by0, bx1, by1 in F.get("erase", {}).get(name, []): m[by0:by1, bx0:bx1] = False
    return m
front, side = view("front"), view("side")
cx, sx, k = F["cx"], F["sx"], F["metres"] / (F["foot"] - F["head"])                              # pixels to metres
STEP = F.get("step", 3); PAD = 6
zs = np.arange(F["head"] - 12, F["foot"] + 12, STEP); xs = np.arange(cx - F["half"], cx + F["half"], STEP); ys = np.arange(-F["deep"], F["deep"], STEP)
vol = np.zeros((len(zs), len(xs), len(ys)), np.float32)
wide = F.get("limb", 95)
for i, z in enumerate(zs):
    if not 0 <= z < H: continue
    row, sr = front[z], np.flatnonzero(side[z])
    if not row.any() or not len(sr): continue
    lo, hi = sr[0] - sx, sr[-1] - sx                                                             # front is negative
    for z0, z1, y0, y1 in F.get("depth", []):                                                    # rows where trunk or hair hides the body behind it
        if z0 <= z < z1: lo, hi = max(lo, y0), min(hi, y1)
    d = np.diff(np.r_[0, row.astype(int), 0]); runs = list(zip(np.flatnonzero(d == 1), np.flatnonzero(d == -1)))
    for x0, x1 in runs:
        w = (x1 - x0) / 2; c = (x0 + x1) / 2
        if w < 2: continue
        arm = abs(c - cx) > F["armFrom"] and z < F["armsEnd"]
        if arm: cy, dd = F["armY"], min(w * F.get("armRound", 1.0), wide / 2)
        else: cy, dd = (lo + hi) / 2, max((hi - lo) / 2, 3)
        if not arm and z < F["foot"] - F.get("ankle", 60) and z > F["armsEnd"] and len(runs) > 1: dd = min(dd, w * 1.25)
        X = np.abs((xs - c) / w); Y = np.abs((ys - cy) / dd); p = 2.0 if arm else F.get("square", 2.3)
        vol[i] = np.maximum(vol[i], 1.0 - (X[:, None] ** p + Y[None] ** p))
vol = np.clip(vol, -1, 1); solid = (vol > 0).astype(np.float32)
for q in F.get("tubes", []):                                                                     # trunk and tusks, in x, depth, row, radius
    P = np.array(q, float); P[:, 0] += cx
    for A, B in zip(P, P[1:]):
        for t in np.linspace(0, 1, 14):
            x, y, z, r = A + (B - A) * t
            solid = np.maximum(solid, (((zs[:, None, None] - z) ** 2 + (xs[None, :, None] - x) ** 2 + (ys[None, None] - y) ** 2) < r * r).astype(np.float32))
solid = np.pad(solid, PAD); soft = nd.gaussian_filter(solid, F.get("soft", 1.25))
v, f, n, _ = measure.marching_cubes(soft, .5, step_size=F.get("skip", 1))
v = v - PAD; px = np.c_[xs[0] + v[:, 1] * STEP, ys[0] + v[:, 2] * STEP, zs[0] + v[:, 0] * STEP]    # x, depth, row

# paint: carry the figure's own colours a little way past its outline, so no background shows
clean = nd.binary_erosion(fg & (np.abs(a - bg).max(2) > F.get("paintCut", 34)), iterations=F.get("shrink", 2))
near = nd.distance_transform_edt(~clean, return_distances=False, return_indices=True)
paint = a[near[0], near[1]]; dist = nd.distance_transform_edt(~fg); Image.fromarray(paint.astype(np.uint8)).save(out.replace(".npz", ".png"))

tri = px[f]; nn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); nn /= np.linalg.norm(nn, axis=1)[:, None] + 1e-9
mid = tri.mean(1)
if ((mid - px.mean(0)) * nn).sum() < 0: f = f[:, ::-1]; tri = px[f]; nn = -nn
adj = np.zeros_like(px)                                                                          # smooth the directions so seams run cleanly
for c in range(3): np.add.at(adj, f[:, c], nn)
for _ in range(F.get("seam", 14)):
    m = adj[f].mean(1); adj[:] = 0
    for c in range(3): np.add.at(adj, f[:, c], m)
sm = adj[f].mean(1); sm /= np.linalg.norm(sm, axis=1)[:, None] + 1e-9
bx = F["bx"]; which = np.where(np.abs(sm[:, 0]) > F.get("sideAt", .80), 1, np.where(sm[:, 1] < 0, 0, 2))
if "noSide" in F:
    for z0, z1 in F["noSide"]: which = np.where((which == 1) & (mid[:, 2] >= z0) & (mid[:, 2] < z1), np.where(sm[:, 1] < 0, 0, 2), which)
from scipy.sparse import coo_matrix
M = coo_matrix((np.ones(len(f) * 3), (np.repeat(np.arange(len(f)), 3), f.reshape(-1))), shape=(len(f), len(px))).tocsr()
for _ in range(F.get("calm", 25)):
    votes = np.stack([M @ (M.T @ (which == w).astype(float)) for w in range(3)], 1); which = votes.argmax(1)
uv = np.zeros((len(f), 3, 2))
for w, u in ((0, tri[..., 0]), (1, sx + tri[..., 1]), (2, bx - (tri[..., 0] - cx))): uv[which == w] = np.stack([u, tri[..., 2]], -1)[which == w]
uv = np.stack([uv[..., 0] / W, 1 - uv[..., 1] / H], -1)
world = np.c_[(px[:, 0] - cx) * k, px[:, 1] * k, (F["foot"] - px[:, 2]) * k]                         # Blender: -y is forward
joints = {n: [(x - cx) * k, y * k, (F["foot"] - z) * k] for n, (x, y, z) in F["joints"].items()}
f, uv = f[:, ::-1], uv[:, ::-1]                                                                   # rows count down and metres count up, which turns the faces over
np.savez_compressed(out, v=world, f=f, uv=uv, joints=json.dumps(joints))
print(f"{out}: {len(world)} points, {len(f)} faces, {k * 1000:.2f} mm to a pixel")
