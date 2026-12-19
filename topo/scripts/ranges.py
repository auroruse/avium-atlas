"""Mountain ranges as regions (the user, 18 Dec 2026: "Can you automatically add the mountain ranges as regions").

Natural Earth's named ranges (data/ne_regions, FEATURECLA Range/mtn) are filled with points about 5 km apart, carried
through the georeference (rivers.invert, then the coast fit's push) onto the Avium map, and laid down as a patch of
the 6000 grid. The largest connected patch is the range here. Its line is the longest route across the patch held to
its middle (shortest path weighted against the edge, between the two ends farthest apart), and the region gets 4 to
10 points spaced along it: guidance points, which the map smooths as it does the ones a placer clicks.
Skipped: ranges in Eivorie (fictional ground), ranges whose longest stretch on land is under half their line (the line is cut to that stretch), ranges whose line is under MINLEN map px, and ranges whose line runs
within NEAR px of a region already in src/data/features.json for 40 px or more of its length.
  ranges.py            what would be added, and work/ranges_preview.json for the preview sheet
  ranges.py write      append them to src/data/features.json"""
import sys, os, json, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np, shapefile
from scipy import ndimage as ndi
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
import rivers                                                     # its invert(); importing it builds the forward grid (about 30 s)
t0 = time.time(); MS = MapShift(); MINLEN, NEAR, STEP, TRIM = 30, 12, 0.05, 0.15
eiv = np.load(os.path.join(WORK, "eiv.npy")); land = np.load(os.path.join(WORK, "land12k.npy"))
ONLAND = 0.5                                                      # share of a range's line its longest stretch on land must keep
FEAT = os.path.join(MAP, "src", "data", "features.json"); feats = json.load(open(FEAT, encoding="utf-8"))

def tidy(rec):
    """Natural Earth's English name (its NAME is the label, in capitals and cut short), abbreviations written out"""
    name = (rec.get("NAME_EN") or rec["NAME"]).split("/")[0].replace("Mts .", "Mts.").strip()
    w = name.split()
    w = ["Mountains" if x in ("Mts.", "mountains") else "Range" if x == "Ra." else "Cordillera" if x == "Cord." else x for x in w]
    return " ".join(w)

def inside(lon, lat, ring):
    """even-odd test of points against one ring of lon/lat"""
    x, y = ring[:, 0], ring[:, 1]; x2, y2 = np.roll(x, -1), np.roll(y, -1); res = np.zeros(len(lon), bool)
    for a, b, c, d in zip(x, y, x2, y2):
        m = (b > lat) != (d > lat)
        if m.any(): res[m] ^= lon[m] < a + (lat[m] - b) * (c - a) / (d - b + 1e-12)
    return res

def spine(mask):
    """the longest route across a patch, kept to its middle: (n, 2) of x, y on the 6000 grid"""
    ys, xs = np.nonzero(mask); y0, x0 = ys.min(), xs.min(); sub = mask[y0:ys.max() + 1, x0:xs.max() + 1]
    dt = ndi.distance_transform_edt(np.pad(sub, 1))[1:-1, 1:-1]
    idx = -np.ones(sub.shape, np.int64); yy, xx = np.nonzero(sub); idx[yy, xx] = np.arange(len(yy)); I, J, C = [], [], []
    for dy, dx, ln in ((0, 1, 1.0), (1, 0, 1.0), (1, 1, 1.4142), (1, -1, 1.4142)):
        y2, x2 = yy + dy, xx + dx; ok = (y2 < sub.shape[0]) & (x2 >= 0) & (x2 < sub.shape[1])
        j = np.where(ok, idx[np.clip(y2, 0, sub.shape[0] - 1), np.clip(x2, 0, sub.shape[1] - 1)], -1); ok &= j >= 0
        c = ln / (dt[yy[ok], xx[ok]] + dt[y2[ok], x2[ok]]) * 2                     # cheap in the middle, dear by the edge
        I += [np.nonzero(ok)[0], j[ok]]; J += [j[ok], np.nonzero(ok)[0]]; C += [c, c]
    G = coo_matrix((np.concatenate(C), (np.concatenate(I), np.concatenate(J))), shape=(len(yy),) * 2).tocsr()
    # the two ends: the farthest from the deepest point, then the farthest from that, by plain length
    L = coo_matrix((np.concatenate([np.hypot(0, 0) + np.ones_like(c) for c in C]), (np.concatenate(I), np.concatenate(J))), shape=(len(yy),) * 2).tocsr()
    a = int(np.argmax(dijkstra(L, indices=int(np.argmax(dt[yy, xx])), limit=np.inf).clip(max=1e9)))
    b = int(np.argmax(dijkstra(L, indices=a).clip(max=1e9)))
    _, pred = dijkstra(G, indices=a, return_predecessors=True); path = [b]
    while path[-1] != a and pred[path[-1]] >= 0: path.append(pred[path[-1]])
    p = np.array([[xx[k] + x0 + 0.5, yy[k] + y0 + 0.5] for k in path[::-1]], float)
    return p

def length(p): return float(np.hypot(*np.diff(p, axis=0).T).sum()) if len(p) > 1 else 0.0
def spaced(p, n):
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.linspace(0, s[-1], n)
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]

# the regions already there, as lines, to leave alone the ranges they cover
have = []
for f in feats:
    if f.get("kind") == "region" and f.get("path") and len(f["path"]) >= 2:
        q = np.asarray(f["path"], float); have.append((f["name"], np.concatenate([np.linspace(a, b, 20) for a, b in zip(q[:-1], q[1:])])))

r = shapefile.Reader(os.path.join(DATA, "ne_regions", "ne_10m_geography_regions_polys"), encoding="utf-8")
fl = [x[0] for x in r.fields[1:]]
out, skipped = [], []
for sr in r.iterShapeRecords():
    rec = dict(zip(fl, sr.record))
    if rec["FEATURECLA"] != "Range/mtn": continue
    name = tidy(rec); pts = np.array(sr.shape.points); parts = list(sr.shape.parts) + [len(pts)]
    rings = [pts[a:b] for a, b in zip(parts[:-1], parts[1:])]
    lo0, la0 = pts.min(0); lo1, la1 = pts.max(0)
    g = np.mgrid[la0:la1:STEP, lo0:lo1:STEP / max(0.2, np.cos(np.radians((la0 + la1) / 2)))]
    lat, lon = g[0].ravel(), g[1].ravel(); m = np.zeros(len(lat), bool)
    for ring in rings: m ^= inside(lon, lat, ring)
    if m.sum() < 4: skipped.append((name, "too small to sample")); continue
    x, y = rivers.invert(lon[m], lat[m]); ok = ~np.isnan(x)
    if ok.sum() < 4: skipped.append((name, "not on the map")); continue
    px_, py_ = MS.push(x[ok], y[ok])
    mask = np.zeros((6000, 6000), bool); xi = np.clip(px_.astype(int), 0, 5999); yi = np.clip(py_.astype(int), 0, 5999); mask[yi, xi] = True
    if eiv[yi, xi].mean() > 0.5: skipped.append((name, "Eivorie")); continue
    ys, xs = np.nonzero(mask); box = (slice(max(ys.min() - 4, 0), ys.max() + 5), slice(max(xs.min() - 4, 0), xs.max() + 5))
    sub = ndi.binary_closing(ndi.binary_dilation(mask[box], iterations=1), iterations=2)
    lab, n = ndi.label(sub)
    if n == 0: skipped.append((name, "empty")); continue
    big = lab == (np.argmax(np.bincount(lab.ravel())[1:]) + 1)
    full = np.zeros((6000, 6000), bool); full[box] = big
    sp = spine(full); L_ = length(sp)
    if L_ < MINLEN: skipped.append((name, "line %.0f px, under %d" % (L_, MINLEN))); continue
    # real mountains on ground this map made sea (the inland sea in the middle took a dozen): the line is cut to its
    # longest stretch on land, and the range goes if that keeps under half the line or under MINLEN
    on = land[np.clip((sp[:, 1] * 2).astype(int), 0, 11999), np.clip((sp[:, 0] * 2).astype(int), 0, 11999)]
    e = np.flatnonzero(np.diff(np.r_[0, on.astype(int), 0])); runs = list(zip(e[::2], e[1::2]))
    if not runs: skipped.append((name, "all at sea")); continue
    a_, b_ = max(runs, key=lambda r_: length(sp[r_[0]:r_[1]]))
    kept = length(sp[a_:b_])
    if kept < ONLAND * L_ or kept < MINLEN: skipped.append((name, "%.0f%% of its line at sea" % (100 * (1 - kept / L_)))); continue
    sp = sp[a_:b_]; L_ = kept
    dup = None
    for hn, hl in have:
        d = np.min(np.hypot(sp[:, None, 0] - hl[None, :, 0], sp[:, None, 1] - hl[None, :, 1]), 1)
        # a range the user drew any part of is theirs: theirs often take a piece each of a real one (the Alps)
        if (d < NEAR).sum() >= 40: dup = hn; break
    if dup: skipped.append((name, "covered by " + dup)); continue
    k = int(np.clip(round(L_ / 40), 4, 10))
    # the first and last points TRIM of the line in from its ends, so a name does not run the range edge to edge (user, 18 Dec 2026)
    c_ = np.r_[0, np.cumsum(np.hypot(*np.diff(sp, axis=0).T))]; keep_ = (c_ >= TRIM * L_) & (c_ <= (1 - TRIM) * L_)
    path = [[round(float(a), 1), round(float(b), 1)] for a, b in spaced(sp[keep_], k)]
    out.append(dict(name=name, kind="region", path=path, _len=float(L_), _rank=int(rec["SCALERANK"]), _patch=int(big.sum())))
print("ranges: %d to add, %d skipped | %.0f s" % (len(out), len(skipped), time.time() - t0))
for o in sorted(out, key=lambda o: -o["_len"]): print("  + %-34s line %4.0f px, %2d points, NE rank %d" % (o["name"], o["_len"], len(o["path"]), o["_rank"]))
for s in skipped: print("  - %-34s %s" % s)
json.dump(out, open(os.path.join(WORK, "ranges_preview.json"), "w"), ensure_ascii=False)
if "write" in sys.argv[1:]:
    feats += [dict({k: v for k, v in o.items() if not k.startswith("_")}, rank=o["_rank"]) for o in out]          # rank: when it arrives (main.ts regionIn)
    open(FEAT + ".tmp", "w", encoding="utf-8").write(json.dumps(feats, ensure_ascii=False, indent=2) + "\n"); os.replace(FEAT + ".tmp", FEAT)
    print("features.json: %d regions added (%d features in all)" % (len(out), len(feats)))
