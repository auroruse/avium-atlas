"""Carry the rivers and the elevation through the coast fit (coastfit.py's work/mapshift.npy).
The real rivers arrive where the relaxed georeference puts them; the fit moves each to where its ground now stands,
so a river reaches the painted coast at its real mouth and passes the Avium cities that stood on it. The elevation
moves by the same field, so a valley moves with its river. colour.py, place.py and hybrid.py read the same field.
-> work/river_lines_adj.pkl, river_cities.npy, ereal_adj.npy, ehas_adj.npy, nudge_report.json (names kept from nudge.py, which this replaces)"""
import sys, pickle, csv, json, time; sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
t0 = time.time(); MS = MapShift(); ON, REACH = 4.0, 25.0
assert MS.U is not None, "run coastfit.py first"
lines = pickle.load(open(os.path.join(WORK, "river_lines.pkl"), "rb"))
P = np.concatenate([l[2] for l in lines]); px, py = MS.push(P[:, 0], P[:, 1]); cut = np.cumsum([len(l[2]) for l in lines])[:-1]
bx, by = MS.pull(px, py); miss = np.hypot(bx - P[:, 0], by - P[:, 1])
adj = [(l[0], l[1], q) for l, q in zip(lines, np.split(np.stack([px, py], 1), cut))]
pickle.dump(adj, open(os.path.join(WORK, "river_lines_adj.pkl"), "wb"))
mv = np.hypot(px - P[:, 0], py - P[:, 1])
print("rivers: %d vertices moved by median %.1f px, 90%% %.1f, max %.1f | the move undone lands back within %.3f px (worst)" % (len(P), np.median(mv), np.percentile(mv, 90), mv.max(), miss.max()))
# the cities that stood on a drawn river, and how near their river now passes
src = "rivers-drawn.PNG" if os.path.exists(os.path.join(LAYERS, "rivers-drawn.PNG")) else "rivers.PNG"
do = ndi.distance_transform_edt(~(read_png(os.path.join(LAYERS, src))[..., 3] > 0))
rows = [r for r in csv.DictReader(open(os.path.join(MAP, "src", "data", "coordinates.tsv"), encoding="utf-8"), delimiter="\t") if r["KIND"] == "city" and r["X"]]
cxy = np.array([[float(r["X"]), float(r["Y"])] for r in rows])
on = (do[np.clip(cxy[:, 1].round().astype(int), 0, 5999), np.clip(cxy[:, 0].round().astype(int), 0, 5999)] <= ON) & np.array([r["NATION"] != "Eivorie" for r in rows]); del do
def dense(p):
    k = int(max(np.hypot(np.diff(p[:, 0]), np.diff(p[:, 1])).sum() * 2, 2)); t = np.linspace(0, len(p) - 1, k)
    return np.stack([np.interp(t, np.arange(len(p)), p[:, 0]), np.interp(t, np.arange(len(p)), p[:, 1])], 1)
C = cxy[on]; names = [f'{r["NAME"]} ({r["NATION"]})' for r, o in zip(rows, on) if o]
d0, _ = cKDTree(np.concatenate([dense(l[2]) for l in lines])).query(C); d1, _ = cKDTree(np.concatenate([dense(l[2]) for l in adj])).query(C); use = d0 <= REACH
np.save(os.path.join(WORK, "river_cities.npy"), C[use])
print("river cities %d | with a real river within %.0f px: %d | off it before: median %.1f px | after: median %.2f px, within 1.5 px: %d, within 3 px: %d"
      % (on.sum(), REACH, use.sum(), np.median(d0[use]), np.median(d1[use]), (d1[use] <= 1.5).sum(), (d1[use] <= 3).sum()))
json.dump({"river_cities": int(on.sum()), "calibrated": int(use.sum()), "median_before_px": float(np.median(d0[use])), "median_after_px": float(np.median(d1[use])),
           "no_real_river_within_reach": [n for n, u in zip(names, use) if not u]}, open(os.path.join(WORK, "nudge_report.json"), "w"), ensure_ascii=False, indent=1)
# the elevation, read where its ground stood
E = np.load(os.path.join(WORK, "ereal.npy")); has = np.load(os.path.join(WORK, "ehas.npy"))
Eo = np.empty_like(E); Ho = np.empty_like(has)
for r0 in range(0, 12000, 1500):
    yy, xx = np.meshgrid(np.arange(r0, r0 + 1500, dtype=np.float32), np.arange(12000, dtype=np.float32), indexing="ij")
    sy, sx = MS.pull12(yy, xx)
    Eo[r0:r0 + 1500] = ndi.map_coordinates(E, [sy, sx], order=1, mode="nearest")
    Ho[r0:r0 + 1500] = ndi.map_coordinates(has.view(np.uint8), [sy, sx], order=0, mode="nearest") > 0
np.save(os.path.join(WORK, "ereal_adj.npy"), Eo); np.save(os.path.join(WORK, "ehas_adj.npy"), Ho)
print("elevation carried through the fit | %d s" % (time.time() - t0))
