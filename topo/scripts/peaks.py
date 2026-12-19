"""Notable mountain peaks as features (the user, 19 Dec 2026: "automatically adding mountain peaks, based on existing
mountain ranges as well as any peak outside of ranges (e.g. Mount Fuji). Select notable peaks only").

Natural Earth's named elevation points (data/ne_peaks, featurecla mountain) are carried through the georeference
(rivers.invert, then the coast fit's push) onto the 6000 grid and snapped to the highest pixel of height.npy within
SNAP px, so the mark sits on the map's own summit. Prominence (a peak's height over the highest saddle that joins it to
higher ground; sea cuts ground apart, so an island's peak counts in full) is measured on real Earth, ETOPO 60s pooled
to 4': the map's own relief is too flattened at the summits to carry it. The elevation written is Natural Earth's real figure.
Kept: in a range (within NEAR px of a range line in features.json, the app's PEAK_NEAR) the highest peak of each range,
and up to PER_RANGE more with prominence of PROM (1,500 m) or more; outside the ranges, prominence of OUTPROM (2,000 m) or more.
Names stay Natural Earth's in features.json; src/data/peak-names.json gives the Avium ones at load (main.ts applyRangeNames).
Skipped: Antarctica and the open sea, Eivorie, places off the map, summits on map sea.
  peaks.py [PROM] [PER_RANGE] [OUTPROM]   what would be added, work/peaks_preview.json and work/peaks_preview.png
  peaks.py ... write              append them to src/data/features.json"""
import sys, os, json, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np, shapefile
from scipy import ndimage as ndi
import rivers

t0 = time.time(); MS = MapShift()
args = [a for a in sys.argv[1:] if a != "write"]
PROM = float(args[0]) if args else 1500.0
PER_RANGE = int(args[1]) if len(args) > 1 else 2
OUTPROM = float(args[2]) if len(args) > 2 else 2000.0          # outside the ranges (the user, 19 Dec 2026: "2000")
NEAR, SNAP, CLIMB, RPOOL, STEP = 60, 4, 10, 4, 40                # px of 6000; snap radius; climb px of 12000; real heights pooled 4x (4'); saddle levels every STEP m
FEAT = os.path.join(MAP, "src", "data", "features.json"); feats = json.load(open(FEAT, encoding="utf-8"))
eiv = np.load(os.path.join(WORK, "eiv.npy")); land = np.load(os.path.join(WORK, "land12k.npy"))
H = np.load(os.path.join(WORK, "height.npy")).astype(np.float32); H[~land] = -1

# -- candidates
r = shapefile.Reader(os.path.join(DATA, "ne_peaks", "ne_10m_geography_regions_elevation_points"), encoding="utf-8")
cand, skipped = [], []
for sr in r.iterShapeRecords():
    rec = sr.record.as_dict()
    if rec["featurecla"] != "mountain": continue
    name = (rec.get("name_en") or rec["name"]).strip()
    if rec["region"] in ("Antarctica", "Seven seas (open ocean)"): skipped.append((name, rec["region"])); continue
    lon, lat = sr.shape.points[0]
    cand.append(dict(name=name, real=rec["name"], elev=int(rec["elevation"]), lon=lon, lat=lat, rank=int(rec["scalerank"])))
lon = np.array([c["lon"] for c in cand]); lat = np.array([c["lat"] for c in cand])
x, y = rivers.invert(lon, lat); ok = ~np.isnan(x)
px_, py_ = np.full(len(cand), np.nan), np.full(len(cand), np.nan)
px_[ok], py_[ok] = MS.push(x[ok], y[ok])
peaks = []
for c, a, b in zip(cand, px_, py_):
    if np.isnan(a): skipped.append((c["name"], "not on the map")); continue
    gx, gy = int(a * 2), int(b * 2); R = SNAP * 2
    if not (R <= gx < 12000 - R and R <= gy < 12000 - R): skipped.append((c["name"], "at the map edge")); continue
    if eiv[min(int(b), 5999), min(int(a), 5999)]: skipped.append((c["name"], "Eivorie")); continue
    win = H[gy - R:gy + R + 1, gx - R:gx + R + 1]; yy, xx = np.mgrid[-R:R + 1, -R:R + 1]; w = np.where(yy ** 2 + xx ** 2 <= R * R, win, -9e9)
    k = np.unravel_index(np.argmax(w), w.shape); hy, hx = gy - R + k[0], gx - R + k[1]
    # then up the map's own slope to its top (a summit wider than the snap left the mark on its shoulder, and its
    # prominence read as nothing); at most CLIMB px of 12000
    for _ in range(CLIMB):
        nb = H[hy - 1:hy + 2, hx - 1:hx + 2]
        if nb.shape != (3, 3) or nb.max() <= H[hy, hx]: break
        k = np.unravel_index(np.argmax(nb), (3, 3)); hy, hx = hy + k[0] - 1, hx + k[1] - 1
    if H[hy, hx] <= 0: skipped.append((c["name"], "summit on map sea")); continue
    peaks.append(dict(c, gx=int(hx), gy=int(hy), x=round((hx + 0.5) / 2, 1), y=round((hy + 0.5) / 2, 1), mh=float(H[hy, hx])))
print("candidates %d placed, %d skipped | %.0f s" % (len(peaks), len(skipped), time.time() - t0))

# two names on one summit: the better known (lower scalerank, then higher) keeps it
peaks.sort(key=lambda p: (p["rank"], -p["elev"])); seen, kept = {}, []
for p in peaks:
    key = (p["gx"] // 3, p["gy"] // 3)
    if key in seen: skipped.append((p["name"], "same summit as " + seen[key])); continue
    seen[key] = p["name"]; kept.append(p)
peaks = kept

# -- prominence on real Earth (ETOPO 60s, work/dem60.npy, max-pooled RPOOL x RPOOL so summits survive). The map's
# own heights cannot carry it: squeezed relief flattened the summits (the map's Alps top out near 3,000 m and its
# Fuji stands 1,341 m where the real one projects), so every peak there read as a shoulder of something else.
D = np.load(os.path.join(WORK, "dem60.npy"), mmap_mode="r"); nr, nc = D.shape[0] // RPOOL, D.shape[1] // RPOOL
P = np.asarray(D[:nr * RPOOL, :nc * RPOOL]).reshape(nr, RPOOL, nc, RPOOL).max((1, 3)).astype(np.float32)
cy = np.clip(((90 - np.array([p["lat"] for p in peaks])) * 60 / RPOOL).astype(int), 0, nr - 1)
cx = np.clip(((np.array([p["lon"] for p in peaks]) + 180) * 60 / RPOOL).astype(int), 0, nc - 1)
for i in range(len(peaks)):                                        # onto the real top of the pooled grid, a few cells at most
    for _ in range(3):
        y0, x0 = max(cy[i] - 1, 0), max(cx[i] - 1, 0); nb = P[y0:cy[i] + 2, x0:cx[i] + 2]
        if nb.max() <= P[cy[i], cx[i]]: break
        k = np.unravel_index(np.argmax(nb), nb.shape); cy[i], cx[i] = y0 + k[0], x0 + k[1]
ch = P[cy, cx]; el = np.array([p["elev"] for p in peaks], np.float32)
# "higher" is judged by the listed peaks' own heights as well as the grid's: at 4' the grid ranks Monte Rosa's cell
# above Mont Blanc's and puts the Matterhorn in the same cell, so the grid alone gave them Mont Blanc's prominence
saddle = np.full(len(peaks), -1.0)                                    # highest level at which a higher point is still joined
for L in np.arange(0, ch.max(), STEP):
    live = np.nonzero(ch > L)[0]
    if not len(live): break
    lab, nl = ndi.label(P > L)
    ids = lab[cy[live], cx[live]]
    top = np.zeros(nl + 1, np.float32); u = np.unique(ids); top[u] = ndi.maximum(P, lab, u)
    best = np.full(nl + 1, -1.0, np.float32); np.maximum.at(best, ids, el[live])
    hi = (top[ids] > el[live]) | (best[ids] > el[live])
    saddle[live[hi]] = L
for p, s_ in zip(peaks, saddle): p["prom"] = float(p["elev"] if s_ < 0 else max(p["elev"] - s_ - STEP / 2, 0))
print("prominence measured | %.0f s" % (time.time() - t0))

# -- ranges
def dense(path):
    q = np.asarray(path, float); return np.concatenate([np.linspace(a, b, 30) for a, b in zip(q[:-1], q[1:])])
ranges = [(f["name"], dense(f["path"])) for f in feats if f.get("kind") == "region" and len(f.get("path") or []) >= 2]
have = [(f["name"], f.get("x"), f.get("y")) for f in feats if f.get("kind") == "peak"]
for p in peaks:
    best, bd = None, NEAR
    for rn, line in ranges:
        d = float(np.min(np.hypot(line[:, 0] - p["x"], line[:, 1] - p["y"])))
        if d <= bd: best, bd = rn, d
    p["range"] = best

out = []
byr = {}
for p in peaks:
    if any(hn == p["name"] or (hx is not None and np.hypot(hx - p["x"], hy - p["y"]) < 3) for hn, hx, hy in have): continue
    byr.setdefault(p["range"], []).append(p)
for rn, ps in byr.items():
    ps.sort(key=lambda p: -p["elev"])
    if rn is None: out += [dict(p, why="prominence") for p in ps if p["prom"] >= OUTPROM]; continue
    out.append(dict(ps[0], why="highest in range"))
    out += [dict(p, why="prominence") for p in [q for q in ps[1:] if q["prom"] >= PROM][:PER_RANGE]]
out.sort(key=lambda p: -p["elev"])
print("peaks: %d to add (prominence %d m in ranges, %d more per range, %d m outside) | %.0f s" % (len(out), PROM, PER_RANGE, OUTPROM, time.time() - t0))
for p in out:
    print("  + %-28s %5d m  prom %5.0f  %-26s %s" % (p["name"], p["elev"], p["prom"], p["range"] or "-", p["why"]))
left = [p for p in peaks if p not in out and not any(p["name"] == o["name"] for o in out)]
print("not chosen: %d (highest: %s)" % (len(left), ", ".join("%s %d/%.0f" % (p["name"], p["elev"], p["prom"]) for p in sorted(left, key=lambda p: -p["elev"])[:25])))
for s in skipped: print("  - %-28s %s" % s)
json.dump([{k: v for k, v in p.items()} for p in out], open(os.path.join(WORK, "peaks_preview.json"), "w"), ensure_ascii=False, indent=1)

# preview: the relief layer, 3000 px, dots
try:
    from PIL import Image, ImageDraw
    Image.MAX_IMAGE_PIXELS = None
    im = Image.open(os.path.join(LAYERS, "relief.png")).convert("RGB").resize((3000, 3000), Image.BILINEAR); d = ImageDraw.Draw(im)
    for rn, line in ranges: d.line([tuple(v / 2) for v in line[::10]], fill=(255, 255, 255), width=1)
    for p in out:
        X, Y = p["x"] / 2, p["y"] / 2; col = (230, 40, 40) if p["range"] else (40, 90, 230)
        d.ellipse([X - 4, Y - 4, X + 4, Y + 4], fill=col, outline=(0, 0, 0)); d.text((X + 6, Y - 6), p["name"], fill=(0, 0, 0))
    im.save(os.path.join(WORK, "peaks_preview.png"))
except Exception as e: print("no preview:", e)

if "write" in sys.argv[1:]:
    feats += [dict(name=p["name"], kind="peak", x=p["x"], y=p["y"], elevation=p["elev"]) for p in out]
    open(FEAT + ".tmp", "w", encoding="utf-8").write(json.dumps(feats, ensure_ascii=False, indent=2) + "\n"); os.replace(FEAT + ".tmp", FEAT)
    print("features.json: %d peaks added (%d features in all)" % (len(out), len(feats)))
