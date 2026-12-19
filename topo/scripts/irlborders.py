"""Which drawn borders are real-world international borders: those riverborders.py leaves where they were drawn.

For every pixel next to a border in layers/borders-drawn.PNG, the real place behind it is found through the georeference
(the region warps, relax.py's shift and the coast fit's shift, as colour.py reads them) and given the real country nearest
it (Natural Earth admin 0, 5 arcmin). A stretch of drawn border is a real border where the land a few px into each side comes
from two different real countries. A border drawn off a river that is itself the real border (the Kokuryu: the Amur is the
China-Russia border) has the same real country on both sides of its drawn line and is not held.
User, 18 Dec 2026, after the reach 32 fit moved the Tisza and Dnipro borders onto rivers: "Revert these spots. You completely
disrespected the IRL borders here. Come on. Should've been a rule for this. As well as other spots which were fine as IRL borders."
-> work/irl_lines.npy (6000 x 6000 bool: real international boundaries within BAND px of a drawn border, as the georeference
   places them; riverborders.py reads it), work/irl_border.npy (drawn border px on one, for the report), work/irl_border_report.txt"""
import sys, os, pickle, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from geo import Relax
from scipy import ndimage as ndi
import shapefile
from rasterio import features
from rasterio.transform import from_origin
t0 = time.time(); N = 6000
SIDE = 4            # px into each side of the border where the real country is read
BAND = 44           # px round the drawn borders where real boundaries are looked for (the georeference puts a real border up to
                    # 40 px off the line drawn on it: Belarus-Ukraine by the Dnipro, 18 Dec 2026)
SHARE = 0.6         # a border px counts as real when this share of the readings on each side agree on two different countries
b = read_png(os.path.join(LAYERS, "borders-drawn.PNG")); al = b[..., 3]
key = np.where(al >= 200, (b[..., 0].astype(np.int32) << 16) | (b[..., 1].astype(np.int32) << 8) | b[..., 2], -1); del b, al
bord = np.zeros((N, N), bool)
for dy, dx in ((0, 1), (1, 0)):
    e = np.zeros((N, N), bool); e[:N - dy, :N - dx] = (key[:N - dy, :N - dx] != key[dy:, dx:]) & (key[:N - dy, :N - dx] >= 0) & (key[dy:, dx:] >= 0)
    bord |= e | np.roll(e, (dy, dx), (0, 1))
band = (ndi.distance_transform_edt(~bord) <= BAND) & (key >= 0)
ys, xs = np.nonzero(band); print("px round the drawn borders: %d | %.0f s" % (len(ys), time.time() - t0), flush=True)
# the real place behind each of them
MS = MapShift(); px, py = MS.pull(xs + 0.5, ys + 0.5)
own = np.load(os.path.join(WORK, "own.npy")); warps = pickle.load(open(os.path.join(WORK, "warps.pkl"), "rb")); RX = Relax(WORK)
reg = own[np.clip((py / 2).astype(int), 0, 2999), np.clip((px / 2).astype(int), 0, 2999)]
lon = np.full(len(ys), np.nan); lat = np.full(len(ys), np.nan)
for k in np.unique(reg):
    if k == 0 or k not in warps: continue
    m = reg == k; lo, la = warps[k](px[m], py[m]); lo, la = Relax.apply(RX.region(k), lo, la, px[m], py[m]); lon[m] = lo; lat[m] = la
print("real places: %d of %d | %.0f s" % (int(np.isfinite(lon).sum()), len(ys), time.time() - t0), flush=True)
# the nearest real country, on a 5 arcmin grid
R = 12; W_, H_ = 360 * R, 180 * R
r = shapefile.Reader(os.path.join(DATA, "ne_countries", "ne_10m_admin_0_countries"), encoding="utf-8")
f = [x[0] for x in r.fields[1:]]; ia = f.index("ADM0_A3"); codes = {}; shapes = []
for sr in r.iterShapeRecords():
    c = sr.record[ia]; codes.setdefault(c, len(codes) + 1); shapes.append((sr.shape.__geo_interface__, codes[c]))
lab = features.rasterize(shapes, out_shape=(H_, W_), transform=from_origin(-180, 90, 1 / R, 1 / R), fill=0, dtype="int16")
_, (iy, ix) = ndi.distance_transform_edt(lab == 0, return_indices=True); near = lab[iy, ix]; del iy, ix
ok = np.isfinite(lon); rc = np.zeros(len(ys), np.int16)
rc[ok] = near[np.clip(((90 - lat[ok]) * R).astype(int), 0, H_ - 1), np.clip(((lon[ok] + 180) * R).astype(int) % W_, 0, W_ - 1)]
real = np.zeros((N, N), np.int16); real[ys, xs] = rc
print("real countries read | %.0f s" % (time.time() - t0), flush=True)
# a border px is real where each side's land, read SIDE px in, is mostly one real country and the two differ
by, bx = np.nonzero(bord & (key >= 0)); irl = np.zeros((N, N), bool)
offs = [(dy, dx) for dy in range(-SIDE, SIDE + 1) for dx in range(-SIDE, SIDE + 1) if 0 < dy * dy + dx * dx <= SIDE * SIDE]
for k0 in range(0, len(by), 200000):
    y0 = by[k0:k0 + 200000]; x0 = bx[k0:k0 + 200000]; me = key[y0, x0]
    votes_in, votes_out = [], []
    for dy, dx in offs:
        yy = np.clip(y0 + dy, 0, N - 1); xx = np.clip(x0 + dx, 0, N - 1); kk = key[yy, xx]; rr = real[yy, xx]
        votes_in.append(np.where((kk == me) & (rr > 0), rr, 0)); votes_out.append(np.where((kk != me) & (kk >= 0) & (rr > 0), rr, 0))
    vi = np.stack(votes_in, 1); vo = np.stack(votes_out, 1)
    def top(v):
        out = np.zeros(len(v), np.int16); sh = np.zeros(len(v))
        for i in range(len(v)):
            w = v[i][v[i] > 0]
            if len(w): c = np.bincount(w); out[i] = c.argmax(); sh[i] = c.max() / len(w)
        return out, sh
    ti, si = top(vi); to, so = top(vo)
    irl[y0, x0] = (ti > 0) & (to > 0) & (ti != to) & (si >= SHARE) & (so >= SHARE)
# the real boundaries themselves: px whose real country differs from a neighbour's (both read)
line = np.zeros((N, N), bool)
for dy, dx in ((0, 1), (1, 0)):
    e = np.zeros((N, N), bool); e[:N - dy, :N - dx] = (real[:N - dy, :N - dx] != real[dy:, dx:]) & (real[:N - dy, :N - dx] > 0) & (real[dy:, dx:] > 0)
    line |= e | np.roll(e, (dy, dx), (0, 1))
lb, n = ndi.label(line, np.ones((3, 3))); sz = np.bincount(lb.ravel()); line &= sz[lb] >= 12; sz[0] = 0
np.save(os.path.join(WORK, "irl_lines.npy"), line)
# lone flecks are not a border followed: keep runs of 6 px or more
lb, n = ndi.label(irl, np.ones((3, 3))); sz = np.bincount(lb.ravel()); irl &= sz[lb] >= 6
np.save(os.path.join(WORK, "irl_border.npy"), irl)
near = ndi.distance_transform_edt(~line) <= 40
rep = "drawn border px: %d | on a real international border (4 px): %d | with one within 40 px: %d (%.0f%%) | real boundary px: %d | %.0f s" % (int(bord.sum()), int(irl.sum()), int((bord & near).sum()), 100 * (bord & near).sum() / max(bord.sum(), 1), int(line.sum()), time.time() - t0)
open(os.path.join(WORK, "irl_border_report.txt"), "w").write(rep + "\n"); print(rep)
