"""What really lives under a piece of the map: the land of a mask on the 6000 grid, read back through the georeference
(as irlborders.py does) to real ground, then GHS-POP 2025 summed over the real cells it covers, by real country and province.
The audit of 12 Dec 2026 counted this way; every change of territory changes a nation's figures by it (user, 30 Dec 2026).

  realground.py MASK.npy [MASK2.npy ...]     each a 6000 x 6000 bool; prints people by real country and province"""
import sys, os, pickle; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from geo import Relax
import shapefile, rasterio
from rasterio import features
from rasterio.transform import from_origin
SUB = 12                                                     # samples along each map px: finer than GHS's 30 arcsec
MS = MapShift(); own = np.load(os.path.join(WORK, "own.npy")); warps = pickle.load(open(os.path.join(WORK, "warps.pkl"), "rb")); RX = Relax(WORK)
R = 120; W_, H_ = 360 * R, 180 * R

def cells(mask):
    """the set of real 30 arcsec cells behind the mask, and the share of its px the georeference could place"""
    ys, xs = np.nonzero(mask); off = (np.arange(SUB) + 0.5) / SUB
    out = []; placed = 0
    for k in range(0, len(ys), 2000):
        x = (xs[k:k + 2000, None, None] + off[None, None, :] + 0 * off[None, :, None]).ravel()
        y = (ys[k:k + 2000, None, None] + off[None, :, None] + 0 * off[None, None, :]).ravel()
        px, py = MS.pull(x, y)
        reg = own[np.clip((py / 2).astype(int), 0, 2999), np.clip((px / 2).astype(int), 0, 2999)]
        for r in np.unique(reg):
            if r == 0 or r not in warps: continue
            m = reg == r; lo, la = warps[r](px[m], py[m]); lo, la = Relax.apply(RX.region(r), lo, la, px[m], py[m])
            ok = np.isfinite(lo) & np.isfinite(la); placed += int(ok.sum())
            out.append(np.unique(np.clip(((90 - la[ok]) * R).astype(np.int64), 0, H_ - 1) * W_ + (((lo[ok] + 180) * R).astype(np.int64) % W_)))
    c = np.unique(np.concatenate(out)) if out else np.zeros(0, np.int64)
    return c, placed / max(1, len(ys) * SUB * SUB)

def people(c):
    """{(country, province): people}"""
    if not len(c): return {}
    row, col = c // W_, c % W_
    from collections import defaultdict
    sf = shapefile.Reader(os.path.join(DATA, "ne_admin1", "ne_10m_admin_1_states_provinces"), encoding="utf-8")
    f = [x[0] for x in sf.fields[1:]]; names = [("?", "?")]; shapes = []
    res = defaultdict(float)
    with rasterio.open(os.path.join(DATA, "ghs_pop", "GHS_POP_E2025_GLOBE_R2023A_4326_30ss_V1_0.tif")) as ds:
        lon = -180 + (col + 0.5) / R; lat = 90 - (row + 0.5) / R
        r0, c0 = ds.index(lon.min(), lat.max()); r1, c1 = ds.index(lon.max(), lat.min())
        r0, c0 = max(r0 - 1, 0), max(c0 - 1, 0)
        a = ds.read(1, window=((r0, min(r1 + 2, ds.height)), (c0, min(c1 + 2, ds.width))))
        rr, cc = rasterio.transform.rowcol(ds.transform, lon, lat)
        v = a[np.clip(np.asarray(rr) - r0, 0, a.shape[0] - 1), np.clip(np.asarray(cc) - c0, 0, a.shape[1] - 1)]
    v = np.where(v > 0, v, 0)
    box = (lon.min() - 1, lat.min() - 1, lon.max() + 1, lat.max() + 1)
    for sr in sf.iterShapeRecords():
        b = sr.shape.bbox
        if b[2] < box[0] or b[0] > box[2] or b[3] < box[1] or b[1] > box[3]: continue
        names.append((sr.record[f.index("admin")], sr.record[f.index("name")])); shapes.append((sr.shape.__geo_interface__, len(names) - 1))
    w = int((box[2] - box[0]) * R) + 2; h = int((box[3] - box[1]) * R) + 2
    lab = features.rasterize(shapes, out_shape=(h, w), transform=from_origin(box[0], box[3], 1 / R, 1 / R), fill=0, dtype="int32")
    ids = lab[np.clip(((box[3] - lat) * R).astype(int), 0, h - 1), np.clip(((lon - box[0]) * R).astype(int), 0, w - 1)]
    tot = np.bincount(ids, weights=v, minlength=len(names))
    for i, t in enumerate(tot):
        if t > 0: res[names[i]] += float(t)
    return dict(res)

if __name__ == "__main__":
    for m in sys.argv[1:]:
        c, share = cells(np.load(m)); p = people(c)
        print("%s: %d real cells, %.0f%% placed, %.0f people" % (os.path.basename(m), len(c), 100 * share, sum(p.values())))
        for k, t in sorted(p.items(), key=lambda kv: -kv[1])[:8]: print("    %s, %s: %.0f" % (k[1], k[0], t))
