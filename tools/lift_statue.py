"""Turns one painting of a statue into a solid model, with TripoSR.

    TRIPOSR=folder python tools/lift_statue.py name metres faces [turn | round]     art/sheets/statue-name.jpg -> assets/models/statue-name.glb

The front keeps the painting; the sides and back take stone from its darker parts. turn: degrees, for a three-quarter painting.
round: something made on a wheel, like an urn. Its outline is spun, and TripoSR is not needed.
See lift_mesh.py for the folder."""
import io, os, sys, types
os.environ["HF_HUB_OFFLINE"] = "1"
import numpy as np, torch, trimesh, fast_simplification
from PIL import Image
from scipy import ndimage as nd
import scipy.sparse as sp
from skimage import measure
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; T = os.environ.get("TRIPOSR", ""); name, metres, faces = sys.argv[1], float(sys.argv[2]), int(sys.argv[3]); ROUND = sys.argv[4:] == ["round"]; turn = np.radians(float(sys.argv[4]) if len(sys.argv) > 4 and not ROUND else 0)
a = np.asarray(Image.open(ROOT / f"art/sheets/statue-{name}.jpg").convert("RGB")).astype(float); H, W = a.shape[:2]; yy, xx = np.mgrid[0:H, 0:W]
fit = lambda y, x: np.stack([np.ones_like(x), x / W, y / H, (x / W) ** 2, (y / H) ** 2, x * y / W / H], -1).astype(float); rim = np.zeros((H, W), bool); rim[:14] = rim[:, :90] = rim[:, -90:] = True
bg = np.broadcast_to(np.median(a[rim], 0), a.shape)
for n in (18, 12, 9): paper = (np.abs(a - bg).max(2) < n) & (nd.uniform_filter(np.abs(a - bg).max(2), 9) < n); bg = fit(yy, xx) @ np.linalg.lstsq(fit(yy[paper], xx[paper]), a[paper], rcond=None)[0]
d = a - bg; soft = (np.abs(d - d.mean(2, keepdims=True)).max(2) < 6) & (d.mean(2) > -60)                          # the soft shadow on the paper is not stone
m = nd.binary_fill_holes(nd.binary_opening((np.abs(d).max(2) > 24) & ~soft, iterations=2)); l, n = nd.label(m); m = l == 1 + int(np.argmax(nd.sum(m, l, range(1, n + 1)))); Y, X = np.nonzero(m); y0, y1, x0, x1 = Y.min(), Y.max() + 1, X.min(), X.max() + 1
inner = nd.binary_erosion(m, iterations=4); i = nd.distance_transform_edt(~inner, return_indices=True)[1]; full = a[i[0], i[1]]
if ROUND:
    rows = np.linspace(y1 - 1, y0, faces // 80).round().astype(int); cx = (x0 + x1) / 2; k = metres / (y1 - y0); n = 40; r = np.maximum(nd.gaussian_filter1d(m[rows].sum(1) / 2, .6) * k, .002); t = np.arange(n + 1) * 2 * np.pi / n
    P = np.stack([(r[:, None] * np.sin(t)), np.broadcast_to(((y1 - 1 - rows) * k)[:, None], (len(rows), n + 1)), (r[:, None] * np.cos(t))], -1).reshape(-1, 3); g = np.arange(len(rows) - 1)[:, None] * (n + 1) + np.arange(n); f = np.concatenate([np.stack([g, g + 1, g + n + 2], -1).reshape(-1, 3), np.stack([g, g + n + 2, g + n + 1], -1).reshape(-1, 3)])
    uv = np.stack([np.clip(P[:, 0] / ((x1 - x0) * k) * .97 + .5, 0, 1), np.clip(P[:, 1] / metres, 0, 1)], 1)
def save(P, f, uv):
    tex = Image.fromarray(np.clip(full[y0:y1, x0:x1], 0, 255).astype("uint8")).resize((1024, 1024), Image.LANCZOS); jpg = io.BytesIO(); tex.save(jpg, "JPEG", quality=88); tex = Image.open(jpg)
    mat = trimesh.visual.material.PBRMaterial(baseColorTexture=tex, roughnessFactor=.9, metallicFactor=0); mesh = trimesh.Trimesh(P, f, visual=trimesh.visual.TextureVisuals(uv=uv, material=mat), process=False); mesh.vertex_normals
    out = ROOT / f"assets/models/statue-{name}.glb"; mesh.export(out); print(name, len(P), "points", len(f), "faces", P.min(0).round(2), P.max(0).round(2), out.stat().st_size // 1024, "KB")
if ROUND: save(P, f, uv); sys.exit()
def mc(level, iso): v, f, _, _ = measure.marching_cubes(level.cpu().numpy(), iso); return torch.from_numpy(v[:, ::-1].copy()).float(), torch.from_numpy(f.copy()).long()
sys.modules["torchmcubes"] = types.SimpleNamespace(marching_cubes=mc); sys.modules["rembg"] = types.SimpleNamespace(remove=None, new_session=None); sys.path.insert(0, T + "/code")
import tsr.models.tokenizers.image as ti
from transformers import ViTConfig
ti.hf_hub_download = lambda **k: None; ti.ViTModel.config_class.from_pretrained = classmethod(lambda c, *a, **k: ViTConfig())
from tsr.system import TSR
s = round(max(y1 - y0, x1 - x0) / .85); al = nd.gaussian_filter(m.astype(float), .7)[..., None]; pic = np.full((s, s, 3), 127.5); oy, ox = (s - (y1 - y0)) // 2, (s - (x1 - x0)) // 2
pic[oy:oy + y1 - y0, ox:ox + x1 - x0] = (a * al + 127.5 * (1 - al))[y0:y1, x0:x1]; im = Image.fromarray(pic.astype("uint8")).resize((512, 512), Image.LANCZOS)
dev = "mps" if torch.backends.mps.is_available() else "cpu"; M = TSR.from_pretrained(T + "/model", config_name="config.yaml", weight_name="model.ckpt"); M.renderer.set_chunk_size(131072); M.to(dev)
with torch.no_grad(): g = M.extract_mesh(M([im], device=dev), False, resolution=320)[0]
v, f = np.asarray(g.vertices).astype(float), np.asarray(g.faces)
G = sp.coo_matrix((np.ones(len(f)), (f[:, 0], f[:, 1])), (len(v), len(v))); _, c = sp.csgraph.connected_components(G, directed=False); keep = c == np.bincount(c).argmax(); idx = np.cumsum(keep) - 1; f = idx[f[keep[f[:, 0]]]]; v = v[keep]
fl = .5 / np.tan(np.radians(20)); px, py = v[:, 1] * fl / (1.9 - v[:, 0]), -v[:, 2] * fl / (1.9 - v[:, 0]); un = lambda p: (p - p.min()) / np.ptp(p)
A = sp.coo_matrix((np.ones(len(f) * 6), (f[:, [0, 1, 2, 1, 2, 0]].ravel(), f[:, [1, 2, 0, 0, 1, 2]].ravel())), (len(v), len(v))).tocsr(); A.data[:] = 1; deg = np.asarray(A.sum(1)).ravel()[:, None]
u, w = un(px), un(py); k = metres / (y1 - y0); P = np.stack([(u - .5) * (x1 - x0) * k, (1 - w) * metres, v[:, 0] * metres / np.ptp(v[:, 2])], 1)
for lam in (.5, -.52) * 5: P = P + lam * (A @ P / deg - P)
P, f = fast_simplification.simplify(P.astype("f4"), f.astype("i4"), target_count=faces); P = P.astype(float)
if np.einsum("ij,ij->i", P[f[:, 0]], np.cross(P[f[:, 1]], P[f[:, 2]])).sum() < 0: f = f[:, ::-1]
uv = np.stack([np.clip(P[:, 0] / ((x1 - x0) * k) + .5, 0, 1), np.clip(P[:, 1] / metres, 0, 1)], 1)
z = P[:, 2]; P[:, 2] -= (z.min() + z.max()) / 2; P[:, 1] -= P[:, 1].min(); R = np.array([[np.cos(turn), 0, np.sin(turn)], [0, 1, 0], [-np.sin(turn), 0, np.cos(turn)]]); P = P @ R.T
save(P, f, uv)
