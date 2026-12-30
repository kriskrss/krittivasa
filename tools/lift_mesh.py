"""Turns a painted sheet (front and back, arms held out) and a side view into a solid painted figure, with TripoSR.

    TRIPOSR=folder python tools/lift_mesh.py name out.npz [detail]      then tools/rig_model.py in Blender

folder/code is github.com/VAST-AI-Research/TripoSR and folder/model holds its config.yaml and model.ckpt (MIT).
Runs offline. The front painting gives the shape; the paint is laid back on from the front and the back.
Head, hips and legs take art/sheets/name-side.jpg (facing left) on their sides; arms and flanks take TripoSR's colours. joints: pixels on a 900 x 600 sheet.
"""
import os, sys, types, json, time
os.environ["HF_HUB_OFFLINE"] = "1"
import numpy as np, torch, xatlas, fast_simplification
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from skimage import measure
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; T = os.environ["TRIPOSR"]; name, out = sys.argv[1:3]; RES = int(sys.argv[3]) if len(sys.argv) > 3 else 320
def J(c, hips, spine, chest, neck, head, top, sh, el, wr, fi, hip, kn, an, to):
    j = dict(hips=(c, hips), spine=(c, spine), chest=(c, chest), neck=(c, neck), head=(c, head), top=(c, top))
    for n, (l, r, y) in dict(shoulder=sh, elbow=el, wrist=wr, finger=fi, hip=hip, knee=kn, ankle=an, toe=to).items(): j[n + "L"], j[n + "R"] = (l, y), (r, y)
    return j
FIG = dict(
    shiva=dict(metres=1.95, faces=15000, back=.17, joints=J(159, 277, 243, 193, 133, 110, 22, (212, 106, 168), (257, 62, 235), (281, 36, 292), (287, 30, 345), (187, 131, 302), (197, 120, 440), (198, 117, 540), (205, 108, 572))),
    devotee=dict(metres=1.78, faces=13000, back=.17, joints=J(159, 277, 243, 193, 133, 110, 28, (212, 106, 168), (257, 62, 235), (281, 36, 292), (287, 30, 345), (187, 131, 302), (197, 120, 440), (198, 117, 540), (205, 108, 572))),
    sword=dict(metres=1.9, faces=9000, back=.2, joints=J(184, 290, 255, 205, 145, 120, 45, (235, 133, 170), (283, 85, 243), (325, 40, 305), (350, 12, 355), (212, 155, 310), (228, 140, 455), (235, 130, 540), (245, 118, 570))),
    bow=dict(metres=2.0, faces=9000, back=.24, joints=J(189, 290, 255, 205, 145, 122, 45, (240, 138, 185), (282, 90, 255), (318, 55, 318), (328, 45, 365), (215, 163, 310), (235, 145, 440), (240, 138, 535), (250, 125, 568))),
    brute=dict(metres=2.9, faces=10000, back=.24, joints=J(187, 320, 275, 215, 155, 135, 80, (268, 104, 190), (305, 68, 250), (330, 38, 310), (338, 28, 360), (230, 142, 340), (247, 132, 455), (245, 125, 520), (255, 115, 555))),
    gajasura=dict(metres=4.7, faces=15000, back=.24, joints=J(177, 320, 270, 210, 150, 130, 60, (256, 97, 200), (305, 52, 270), (335, 25, 320), (345, 12, 385), (218, 136, 350), (230, 125, 455), (240, 110, 530), (250, 95, 568))))[name]

# ---- the two views, cut out of the paper
def lift(path, sheet):
    a = np.asarray(Image.open(path).convert("RGB")).astype(float); H, W = a.shape[:2]; yy, xx = np.mgrid[0:H, 0:W]; rim = np.zeros((H, W), bool); rim[:22] = True
    if sheet: rim[:, W // 2 - 60:W // 2 + 20] = True
    else: rim[:, :40] = rim[:, -40:] = True
    fit = lambda y, x: np.stack([np.ones_like(x), x / W, y / H, (x / W) ** 2, (y / H) ** 2, x * y / W / H], -1).astype(float)
    bg = np.broadcast_to(np.median(a[rim], 0), a.shape)
    for near_ in (16, 12, 10):                   # the paper is not quite even: fit it again and again to whatever still looks like paper
        paper = (np.abs(a - bg).max(2) < near_) & (nd.uniform_filter(np.abs(a - bg).max(2), 9) < near_); bg = fit(yy, xx) @ np.linalg.lstsq(fit(yy[paper], xx[paper]), a[paper], rcond=None)[0]
    d = a - bg; grey = d - d.mean(2, keepdims=True)
    fg = (np.abs(d).max(2) > 26) & ~((np.abs(grey).max(2) < 9) & (yy > H * .90) & (d.mean(2) > -75)); return a, nd.binary_fill_holes(nd.binary_opening(fg))
a, fg = lift(ROOT / f"art/sheets/{name}-open.jpg", True); H, W = a.shape[:2]; q = W / 900
def cut(x0, x1):
    m = np.zeros_like(fg); m[:, x0:x1] = fg[:, x0:x1]; l, n = nd.label(m); m = l == 1 + int(np.argmax(nd.sum(m, l, range(1, n + 1)))); Y, X = np.nonzero(m); return m, Y.min(), Y.max() + 1, X.min(), X.max() + 1
mid = int(np.argmin(nd.gaussian_filter1d(fg.sum(0)[int(W * .35):int(W * .65)].astype(float), 25)) + W * .35); front, back = cut(0, mid), cut(mid, W)
def spread(m):                                   # paint pushed outwards past the outline, so an edge never takes the paper's grey
    inner = nd.binary_erosion(m, iterations=4); i = nd.distance_transform_edt(~inner, return_indices=True)[1]; return a[i[0], i[1]]
# ---- shape
def mc(level, iso): v, f, _, _ = measure.marching_cubes(level.cpu().numpy(), iso); return torch.from_numpy(v[:, ::-1].copy()).float(), torch.from_numpy(f.copy()).long()
sys.modules["torchmcubes"] = types.SimpleNamespace(marching_cubes=mc); sys.modules["rembg"] = types.SimpleNamespace(remove=None, new_session=None); sys.path.insert(0, T + "/code")
import tsr.models.tokenizers.image as ti
from transformers import ViTConfig
ti.hf_hub_download = lambda **k: None; ti.ViTModel.config_class.from_pretrained = classmethod(lambda c, *a, **k: ViTConfig())
from tsr.system import TSR
m, y0, y1, x0, x1 = front; s = round(max(y1 - y0, x1 - x0) / .85); al = nd.gaussian_filter(m.astype(float), .7)[..., None]; pic = np.full((s, s, 3), 127.5); oy, ox = (s - (y1 - y0)) // 2, (s - (x1 - x0)) // 2
pic[oy:oy + y1 - y0, ox:ox + x1 - x0] = (a * al + 127.5 * (1 - al))[y0:y1, x0:x1]; im = Image.fromarray(pic.astype("uint8")).resize((512, 512), Image.LANCZOS)
dev = "mps" if torch.backends.mps.is_available() else "cpu"; M = TSR.from_pretrained(T + "/model", config_name="config.yaml", weight_name="model.ckpt"); M.renderer.set_chunk_size(131072); M.to(dev)
with torch.no_grad(): g = M.extract_mesh(M([im], device=dev), True, resolution=RES)[0]
tv, tf, tc = np.asarray(g.vertices), np.asarray(g.faces), np.asarray(g.visual.vertex_colors)[:, :3].astype(float)
lab = measure.label  # keep the one big body, not the crumbs
import scipy.sparse as sp
n = len(tv); G = sp.coo_matrix((np.ones(len(tf) * 2), (np.r_[tf[:, 0], tf[:, 1]], np.r_[tf[:, 1], tf[:, 2]])), (n, n)); _, comp = sp.csgraph.connected_components(G, directed=False); big = np.bincount(comp).argmax(); keep = comp == big
idx = np.cumsum(keep) - 1; tf = idx[tf[keep[tf[:, 0]]]]; tv, tc = tv[keep], tc[keep]
# TripoSR looks along -x from 1.9 away with a 40 degree lens: undo that lens to land on the painting's pixels
f_ = .5 / np.tan(np.radians(20)); px = (tv[:, 1] * f_ / (1.9 - tv[:, 0]) + .5) * s - ox + x0; py = (.5 - tv[:, 2] * f_ / (1.9 - tv[:, 0])) * s - oy + y0
fitto = lambda p, lo, hi: (p - p.min()) / np.ptp(p) * (hi - lo) + lo
px, py = fitto(px, x0 + 1, x1 - 1), fitto(py, y0 + 1, y1 - 1); k = FIG["metres"] / (y1 - y0); cx = FIG["joints"]["hips"][0] * q; unit = np.ptp(tv[:, 2])
V = np.stack([(px - cx) * k, -(tv[:, 0] - np.median(tv[:, 0])) * FIG["metres"] / unit, (y1 - py) * k], 1); lim = FIG["back"] * FIG["metres"] / 1.95 * (1 if name != "gajasura" else .85)
V[:, 1] = np.where(V[:, 1] > lim, lim + (V[:, 1] - lim) * .08, V[:, 1])                            # hair and cloth lie against the back
A_ = sp.coo_matrix((np.ones(len(tf) * 6), (tf[:, [0, 1, 2, 1, 2, 0]].ravel(), tf[:, [1, 2, 0, 0, 1, 2]].ravel())), (len(V), len(V))).tocsr(); A_.data[:] = 1; deg = np.asarray(A_.sum(1)).ravel()[:, None]
for lam in (.5, -.52) * 6: V = V + lam * (A_ @ V / deg - V)
def normals(v, f): n = np.zeros_like(v); c = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]); [np.add.at(n, f[:, i], c) for i in range(3)]; return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
vol = np.einsum("ij,ij->i", V[tf[:, 0]], np.cross(V[tf[:, 1]], V[tf[:, 2]])).sum()
if vol < 0: tf = tf[:, ::-1]
v, f = fast_simplification.simplify(V.astype("f4"), tf.astype("i4"), target_count=FIG["faces"]); v = v.astype(float); nv = normals(v, f)
# ---- unwrap, then colour every point of the picture from where it sits on the body
SIZE = 1024 if name in ("sword", "bow", "brute") else 2048; at = xatlas.Atlas(); at.add_mesh(v.astype("f4"), f.astype("u4"), nv.astype("f4")); po = xatlas.PackOptions(); po.resolution = SIZE; po.padding = 5; po.bruteForce = False; at.generate(pack_options=po); vm, fi, uv = at[0]
if uv.max() > 1.001: uv = uv / uv.max()
pos = np.zeros((SIZE, SIZE, 3)); nor = np.zeros((SIZE, SIZE, 3)); hit = np.zeros((SIZE, SIZE), bool); P2 = uv * SIZE - .5
for t in fi:
    p = P2[t]; lo = np.maximum(np.floor(p.min(0)).astype(int) - 1, 0); hi = np.minimum(np.ceil(p.max(0)).astype(int) + 2, SIZE); X, Y = np.meshgrid(np.arange(lo[0], hi[0]), np.arange(lo[1], hi[1])); e1, e2 = p[1] - p[0], p[2] - p[0]; det = e1[0] * e2[1] - e1[1] * e2[0]
    if abs(det) < 1e-9: continue
    rx, ry = X - p[0, 0], Y - p[0, 1]; b1 = (rx * e2[1] - ry * e2[0]) / det; b2 = (e1[0] * ry - e1[1] * rx) / det; ok = (b1 > -.04) & (b2 > -.04) & (b1 + b2 < 1.04); B = np.stack([1 - b1 - b2, b1, b2], -1)[ok]; o = vm[t]; pos[Y[ok], X[ok]] = B @ v[o]; nor[Y[ok], X[ok]] = B @ nv[o]; hit[Y[ok], X[ok]] = True
Pt = pos[hit]; Nt = nor[hit]; Nt /= np.maximum(np.linalg.norm(Nt, axis=1, keepdims=True), 1e-9)
cell = FIG["metres"] / 110
def seen(sign):                                  # is anything in front of this point, from that side?
    key = lambda p: (np.round(p[:, 0] / cell).astype(int) + 400) * 1000 + np.round(p[:, 2] / cell).astype(int); z = np.full(1000 * 800, 1e9); np.minimum.at(z, key(V), V[:, 1] * sign); return np.clip(1.6 - (Pt[:, 1] * sign - z[key(Pt)]) / (cell * 3.2), 0, 1)
ss = lambda x, lo, hi: (lambda t: t * t * (3 - 2 * t))(np.clip((x - lo) / (hi - lo), 0, 1))
def look(tex, X, Y): return np.stack([nd.map_coordinates(tex[..., c], [Y, X], order=1, mode="nearest") for c in range(3)], 1)
# ---- joints: the depth of each is the middle of the body there
j = {}
for n_, (x, y) in FIG["joints"].items():
    X, Z = (x * q - cx) * k, (y1 - y * q) * k; near = np.hypot(V[:, 0] - X, V[:, 2] - Z) < FIG["metres"] * .03; Y = V[near, 1]; j[n_] = [X, float((Y.min() + Y.max()) / 2) if len(Y) else 0., Z]
for n_ in ("top", "head", "neck", "chest", "spine", "hips"): j[n_][1] = j["hips"][1] * .5 + j["neck"][1] * .5
for s_ in "LR": j["toe" + s_][1] = j["ankle" + s_][1] - .055 * FIG["metres"]
def flank():                                     # the side view, stretched row by row to the depth the body has at that height
    sa, sf = lift(ROOT / f"art/sheets/{name}-side.jpg", False); l, n = nd.label(sf); sf = l == 1 + int(np.argmax(nd.sum(sf, l, range(1, n + 1)))); Y = np.nonzero(sf.any(1))[0]; t0, t1 = Y.min(), Y.max() + 1; i = nd.distance_transform_edt(~nd.binary_erosion(sf, iterations=4), return_indices=True)[1]; paint = sa[i[0], i[1]]
    def far(P, chain): return np.min([np.linalg.norm(P - a_ - np.clip((P - a_) @ (b_ - a_) / ((b_ - a_) @ (b_ - a_)), 0, 1)[:, None] * (b_ - a_), axis=1) for a_, b_ in [(np.array(j[c]), np.array(j[d_])) for c, d_ in chain]], axis=0)
    arm = lambda P: far(P, [(a_ + s_, b_ + s_) for s_ in "LR" for a_, b_ in (("shoulder", "elbow"), ("elbow", "wrist"), ("wrist", "finger"))]) < .8 * far(P, [("hips", "chest"), ("chest", "head"), ("head", "top")] + [(a_ + s_, b_ + s_) for s_ in "LR" for a_, b_ in (("hip", "knee"), ("knee", "ankle"))])
    N_ = 160; Vb = V[~arm(V)]; b_ = np.clip((Vb[:, 2] / FIG["metres"] * N_).astype(int), 0, N_ - 1); lo, hi = np.full(N_, 1e9), np.full(N_, -1e9); np.minimum.at(lo, b_, Vb[:, 1]); np.maximum.at(hi, b_, Vb[:, 1]); ok = hi > lo; lo, hi = (nd.gaussian_filter1d(np.interp(np.arange(N_), np.arange(N_)[ok], e[ok]), 1.2) for e in (lo, hi))
    rows = np.arange(t0, t1); pl = nd.gaussian_filter1d(np.array([np.argmax(sf[r]) for r in rows], float), 5); pr = nd.gaussian_filter1d(np.array([sf.shape[1] - np.argmax(sf[r][::-1]) for r in rows], float), 5)
    h = np.clip(Pt[:, 2] / FIG["metres"], 0, 1); at_ = lambda e: np.interp(h * N_ - .5, np.arange(N_), e); u = np.clip((Pt[:, 1] - at_(lo)) / (at_(hi) - at_(lo)), .03, .97); r = (1 - h) * (t1 - t0 - 1); X_ = np.interp(r, np.arange(len(rows)), pl); X_ += u * (np.interp(r, np.arange(len(rows)), pr) - X_)
    sh, fi_ = j["shoulderL"][2] / FIG["metres"], .40; clear = np.maximum(ss(h, sh + .005, sh + .04), ss(h, fi_ + .03, fi_ - .02)); return ss(np.abs(Nt[:, 0]), .35, .7) * clear * ~arm(Pt), look(paint, X_, r + t0)
FX, FY = Pt[:, 0] / k + cx, y1 - Pt[:, 2] / k; pf = look(spread(front[0]), FX, FY); ws, side = flank(); wf = ss(-Nt[:, 1], .12 + .2 * ws, .42 + .22 * ws) * seen(1)
mb, by0, by1, bx0, bx1 = back; u = (FX - x0) / (x1 - x0); pb = look(spread(mb), bx1 - u * (bx1 - bx0), (FY - y0) / (y1 - y0) * (by1 - by0) + by0); wb = ss(Nt[:, 1], .10 + .2 * ws, .4 + .22 * ws) * seen(-1)
dist, near = cKDTree(V).query(Pt, 6, workers=4); w = 1 / (dist + 1e-4); own = (tc[near] * w[..., None]).sum(1) / w.sum(1)[:, None]
good = wf > .9
for c in range(3): own[:, c] = (own[:, c] - own[good, c].mean()) * min(1.25, pf[good, c].std() / own[good, c].std()) + pf[good, c].mean()
own = np.clip(own, 0, 255); own = own * (1 - ws[:, None]) + side * ws[:, None]; rest = 1 - np.maximum(wf, wb); col = (pf * wf[:, None] + pb * wb[:, None] + own * rest[:, None]) / (wf + wb + rest)[:, None]
if name == "devotee":                            # the pale border between his legs stretches when he runs: make it the cloth's own orange
    pale = (np.abs(Pt[:, 0]) < .13) & (Pt[:, 2] > .2) & (Pt[:, 2] < .92); g_ = ss(col[:, 2], 60, 120)[:, None] * pale[:, None]; col = col * (1 - g_) + np.array([176, 58, 26.]) * (col.mean(1, keepdims=True) / 170) * g_
tex = np.zeros((SIZE, SIZE, 3)); tex[hit] = col; i = nd.distance_transform_edt(~hit, return_indices=True)[1]; tex = tex[i[0], i[1]]
UV = np.stack([uv[fi][..., 0], 1 - uv[fi][..., 1]], -1); v, f = v, vm[fi]; extra = {}
if name == "gajasura":                           # the trunk and the tusks: tapering tubes with paint of their own in a strip under the picture
    face = V[(np.abs(V[:, 0]) < .12) & (np.abs(V[:, 2] - (y1 - 150 * q) * k) < .12), 1].min(); z0 = (y1 - 146 * q) * k; strip = 256; h2 = SIZE + strip; sk = np.array([92, 80, 92.]); rng = np.random.default_rng(3)
    ty, txx = np.mgrid[0:strip, 0:SIZE]; band = np.zeros((strip, SIZE, 3)); tr = txx < 1400; wob = nd.gaussian_filter(rng.standard_normal((strip, SIZE)), (14, 5)); wob /= wob.std(); fine = nd.gaussian_filter(rng.standard_normal((strip, SIZE)), 1.5); fine /= fine.std()
    line = np.abs(np.sin((txx * (1 + txx / 2800) / 13. + wob * .5))) ** .35; band[:] = sk * (.56 + .50 * line + .05 * fine)[..., None]; under = np.cos((ty / strip) * 2 * np.pi)[..., None]; band *= 1 + .10 * under
    iv = np.array([236, 218, 182.]) * (1 + .04 * wob + .02 * fine)[..., None]; gold = np.array([214, 158, 58.]) * (.8 + .35 * np.abs(np.sin(ty / 7.)))[..., None]; tt = (txx - 1400) / (SIZE - 1400); g_ = ((tt > .10) & (tt < .20)) | ((tt > .34) & (tt < .39)); iv = iv * (1 - .35 * np.clip(.12 - tt, 0, .12)[..., None] / .12); band = np.where(tr[..., None], band, np.where(g_[..., None], gold, iv))
    tex = np.concatenate([tex, band]); UV[..., 1] = 1 - (1 - UV[..., 1]) * SIZE / h2; nv_ = [v]; nf_ = [f]; nu_ = [UV]; bone_of = {}
    def tube(pts, rad, n, ring, u0, u1, puff=0):
        base = sum(map(len, nv_)); pts = np.array(pts); s_ = np.linspace(0, len(pts) - 1, n); C = np.stack([nd.map_coordinates(pts[:, c], [s_], order=3, mode="nearest") for c in range(3)], 1); r = np.interp(s_, np.arange(len(rad)), rad); D = np.gradient(C, axis=0); D /= np.linalg.norm(D, axis=1)[:, None]; side = np.array([1., 0, 0]); vs = []
        for a_, dd, rr, i_ in zip(C, D, r, range(n)):
            e = side - dd * (side @ dd); e /= np.linalg.norm(e); o = np.cross(dd, e); rr *= 1 + puff * (i_ % 2); vs += [a_ + rr * (np.cos(t_) * e + np.sin(t_) * o) for t_ in np.arange(ring) * 2 * np.pi / ring]
        fs, us = [], []; U = lambda i_, r_: (np.interp(i_ / (n - 1), [0, 1], [u0, u1]) / SIZE, 1 - (SIZE + 4 + (strip - 8) * r_ / ring) / h2)
        for i_ in range(n - 1):
            for r_ in range(ring): A, B, C_, D_ = i_ * ring + r_, i_ * ring + (r_ + 1) % ring, (i_ + 1) * ring + (r_ + 1) % ring, (i_ + 1) * ring + r_; fs += [(A, B, C_), (A, C_, D_)]; us += [(U(i_, r_), U(i_, r_ + 1), U(i_ + 1, r_ + 1)), (U(i_, r_), U(i_ + 1, r_ + 1), U(i_ + 1, r_))]
        c_ = len(vs); vs.append(C[-1] + D[-1] * r[-1] * .5); [(fs.append(((n - 1) * ring + r_, (n - 1) * ring + (r_ + 1) % ring, c_)), us.append((U(n - 1, r_), U(n - 1, r_ + 1), U(n - 1, r_ + .5)))) for r_ in range(ring)]
        vs = np.array(vs); fs = np.array(fs); cen = vs.mean(0); 
        nv_.append(vs); nf_.append(fs + base); nu_.append(np.array(us)); return base, base + len(vs)
    y = face; path = [(0, y + .22, z0 + .10), (0, y - .06, z0 - .12), (0, y - .22, z0 - .46), (0, y - .28, z0 - .84), (.03, y - .30, z0 - 1.18), (.12, y - .42, z0 - 1.46), (.20, y - .62, z0 - 1.55)]
    extra["trunk"] = tube(path, [.27, .245, .20, .165, .135, .11, .09], 44, 18, 0, 1390, .025)
    for sd in (-1, 1): extra["tusk" + ("L" if sd > 0 else "R")] = tube([(sd * .24, y + .20, z0 - .06), (sd * .33, y - .16, z0 - .30), (sd * .40, y - .50, z0 - .46), (sd * .40, y - .84, z0 - .42), (sd * .32, y - 1.08, z0 - .20)], [.095, .10, .085, .058, .012], 18, 12, 1408, SIZE - 8)
    v, f, UV = np.concatenate(nv_), np.concatenate(nf_), np.concatenate(nu_)
    for i_, p_ in enumerate(path[:6]): j[f"trunk{i_}"] = list(map(float, p_))
    j["trunk6"] = list(map(float, path[6]))
old = json.load(open(ROOT / f"art/figures/{name}.json"))["joints"]                                 # the moves were drawn for arms that hung a little closer
Image.fromarray(np.clip(tex, 0, 255).astype("uint8")).save(out.replace(".npz", ".png")); np.savez_compressed(out, v=v, f=f, uv=UV, joints=json.dumps(j), extra=json.dumps(extra), arms=json.dumps({s_: float(np.arctan2(abs(old["elbow" + s_][0] - old["shoulder" + s_][0]), old["elbow" + s_][2] - old["shoulder" + s_][2])) for s_ in "LR"}))
print(name, "points", len(v), "faces", len(f), "deep", V[:, 1].min().round(2), V[:, 1].max().round(2), "painted front/back/own", wf.mean().round(2), wb.mean().round(2), rest.mean().round(2))
