"""Shinkeisei's interior from real Greater Tokyo (the user, 19 Dec 2026: "Tokyo, Kanagawa, Chiba, and Saitama").

GADM 4.1 level 2 municipalities (data/gadm_jpn) of the four prefectures are carried through the georeference
(rivers.invert, then the coast fit's push) onto the 6000 grid. The far islands (Izu, Ogasawara) are left out.
Writes work/shinkeisei_muni.json: one entry per municipality with its rings in map px (6000 grid).
  shinkeisei.py            project and write work/shinkeisei_muni.json
  shinkeisei.py fit        lay them on the map's land, work/shinkeisei_labels.npy
  shinkeisei.py riverfit [write]   the city's landward edge laid on the Tomi where they run together (run after fit)"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
import numpy as np
import rivers

PREFS = ("Tokyo", "Kanagawa", "Chiba", "Saitama"); MS = MapShift()
AROUND = ("Ibaraki", "Tochigi", "Gunma", "Yamanashi", "Shizuoka", "Nagano")     # their ground is theirs, not a gap to fill
BOX = (2340, 635, 2490, 720); K = 40                                             # the window in px of 6000; fine px per px of 6000
REACH = 8                                                                        # land this far (px of 6000) past a municipality still joins the nearest
MUNI = os.path.join(WORK, "shinkeisei_muni.json")

def project():
    src = json.load(open(os.path.join(DATA, "gadm_jpn", "gadm41_JPN_2.json"), encoding="utf-8"))
    out, lost = [], 0
    for f in src["features"]:
        p = f["properties"]
        if p["NAME_1"] not in PREFS + AROUND: continue
        g = f["geometry"]; polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        rings = []
        for poly in polys:
            ring = np.array(poly[0], np.float64)                       # outer ring; holes are other municipalities
            if p["NAME_1"] == "Tokyo" and ring[:, 1].mean() < 34.85: continue      # Izu and Ogasawara islands
            x, y = rivers.invert(ring[:, 0], ring[:, 1], steady=True); ok = ~np.isnan(x); lost += int((~ok).sum())
            if ok.sum() < 3: continue
            px, py = MS.push(x[ok], y[ok]); rings.append(np.round(np.stack([px, py], 1), 2).tolist())
        if rings: out.append(dict(pref=p["NAME_1"], name=p["NAME_2"], native=p["NL_NAME_2"], kind=p["ENGTYPE_2"], inside=p["NAME_1"] in PREFS, rings=rings))
    json.dump(out, open(MUNI, "w", encoding="utf-8"), ensure_ascii=False)
    ins = [m for m in out if m["inside"]]; a = np.concatenate([np.array(r) for m in ins for r in m["rings"]])
    print("%d municipalities inside, %d around, %d points lost | x %.1f-%.1f y %.1f-%.1f" % (len(ins), len(out) - len(ins), lost, a[:, 0].min(), a[:, 0].max(), a[:, 1].min(), a[:, 1].max()))

def fit():
    """the municipalities laid on the map's own land: sea cut off, land the warp left between them and the coast given
    to the nearest one (REACH at most). work/shinkeisei_labels.npy: 0 none, i + 1 = municipality i of shinkeisei_muni.json"""
    from rasterio import features
    from scipy import ndimage as ndi
    mu = json.load(open(MUNI, encoding="utf-8")); x0, y0, x1, y1 = BOX; w, h = (x1 - x0) * K, (y1 - y0) * K
    shapes = [(dict(type="Polygon", coordinates=[[((x - x0) * K, (y - y0) * K) for x, y in r] + [((r[0][0] - x0) * K, (r[0][1] - y0) * K)]]), i + 1)
              for i, m in enumerate(mu) for r in m["rings"]]
    lab = features.rasterize(shapes, out_shape=(h, w), fill=0, dtype="int32")
    land = np.load(os.path.join(WORK, "land12k.npy"), mmap_mode="r")[y0 * 2:y1 * 2, x0 * 2:x1 * 2].astype(np.float32)
    land = ndi.zoom(land, K / 2, order=1) > 0.5                                  # the 12000 coast, its steps rounded
    dist, (iy, ix) = ndi.distance_transform_edt(lab == 0, return_indices=True)
    gap = land & (lab == 0) & (dist <= REACH * K); lab[gap] = lab[iy[gap], ix[gap]]
    left = int((land & (lab == 0)).sum()); lab[~land] = 0
    inside = np.array([0] + [m["inside"] for m in mu], bool)
    print("fine grid %dx%d | filled %.0f px of 6000, cut at sea, %d fine px of land left to nobody | city %.0f px of 6000 = %.0f km2" % (w, h, gap.sum() / K / K, left, inside[lab].sum() / K / K, inside[lab].sum() / K / K * (20003.93 / (6000 * 2 ** 0.5)) ** 2))
    np.save(os.path.join(WORK, "shinkeisei_labels.npy"), lab.astype(np.int16))

TOMI_TO = 2436.0          # east of this the Tomi turns south, away from the city, and the edge keeps its own line

def riverfit(reach=3.0):
    """the city's landward edge laid on the Tomi (the data's Tone) where the two run together (the user, 19 Dec 2026:
    "adjust the southern border of the Shinkeisei SAR to fit the Tomi River where appropriate"). The river is the one
    the map draws (work/shinkeisei_rivers.npy, rivers-fine in the window), picked out by rivers.json's Tone line. Where
    it runs within reach px of 6000 of the edge, ground inside that distance of it goes by which bank it is on."""
    from scipy import ndimage as ndi
    mu = json.load(open(MUNI, encoding="utf-8")); f = os.path.join(WORK, "shinkeisei_labels.npy"); lab = np.load(f).astype(np.int32)
    k = 20; L = lab[::2, ::2]; x0, y0, x1, y1 = BOX; inside = np.array([False] + [m["inside"] for m in mu]); city = inside[L]; land = L > 0
    riv = np.load(os.path.join(WORK, "shinkeisei_rivers_alpha.npy")) > 8                # rivers-fine's alpha in the window: faint reaches count
    riv = ndi.zoom(riv.astype(np.float32), k / 2, order=1)[:L.shape[0], :L.shape[1]] > 0.3
    tone = next(r for r in json.load(open(os.path.join(MAP, "src", "data", "rivers.json"), encoding="utf-8")) if r["name"] == "Tone")["pts"]
    near = np.zeros(L.shape, bool)                                     # the Tone's own pixels: the drawn rivers within 2.5 px of its line
    for (ax, ay), (bx, by) in zip(tone[:-1], tone[1:]):
        n = int(max(abs(bx - ax), abs(by - ay)) * k) + 1
        xs = np.clip(((np.linspace(ax, bx, n) - x0) * k).astype(int), 0, L.shape[1] - 1); ys = np.clip(((np.linspace(ay, by, n) - y0) * k).astype(int), 0, L.shape[0] - 1); near[ys, xs] = True
    cc, n = ndi.label(riv, np.ones((3, 3))); keep = np.unique(cc[ndi.binary_dilation(near, iterations=int(2.5 * k)) & riv]); river = np.isin(cc, keep[keep > 0])
    edge = city & ndi.binary_dilation(land & ~city, iterations=1)       # the city's edge against other land
    d_edge = ndi.distance_transform_edt(~edge); run = river & (d_edge <= reach * k)             # where river and edge run together
    band = (ndi.distance_transform_edt(~run) <= reach * k) & land & ~ndi.binary_dilation(river, iterations=1)
    _, (ry, rx) = ndi.distance_transform_edt(~river, return_indices=True); yy = np.mgrid[:L.shape[0], :L.shape[1]][0]
    north = yy < ry                                                    # the river runs west to east here: the city's bank is the north one
    xx = np.mgrid[:L.shape[0], :L.shape[1]][1]; east = (x0 + np.maximum(xx, rx) / k) > TOMI_TO; band &= ~east
    comp, n = ndi.label(band); new = city.copy()
    for i in range(1, n + 1):
        m = comp == i
        if m.sum() < 0.5 * k * k: continue                             # crumbs stay as they are
        new[m] = north[m].mean() > 0.5
    wet = ndi.binary_dilation(river, iterations=1) & land & ~east        # the river's own pixels: down the middle, each half to its bank
    _, (by, bx) = ndi.distance_transform_edt(~band, return_indices=True); near_band = np.hypot(by - yy, bx - xx) <= 1.5 * k
    m = wet & near_band; new[m] = new[by[m], bx[m]]
    gain = new & ~city; loss = city & ~new
    print("river %d cells, runs with the edge for %d | gained %.1f px of 6000 (%.0f km2), lost %.1f (%.0f km2)" % (river.sum(), run.sum(), gain.sum() / k / k, gain.sum() / k / k * 5.556, loss.sum() / k / k, loss.sum() / k / k * 5.556))
    if "write" not in sys.argv: np.save(os.path.join(WORK, "shinkeisei_riverfit_preview.npy"), np.stack([city, new, river])); return
    G = np.repeat(np.repeat(gain, 2, 0), 2, 1)[:lab.shape[0], :lab.shape[1]]; Lo = np.repeat(np.repeat(loss, 2, 0), 2, 1)[:lab.shape[0], :lab.shape[1]]
    ins = inside[lab]; _, (iy, ix) = ndi.distance_transform_edt(~ins, return_indices=True); lab[G] = lab[iy[G], ix[G]]            # gained ground joins the municipality beside it
    out = (lab > 0) & ~ins; _, (iy, ix) = ndi.distance_transform_edt(~out, return_indices=True); lab[Lo] = lab[iy[Lo], ix[Lo]]    # lost ground joins the neighbour beside it
    np.save(f + ".tmp.npy", lab.astype(np.int16)); os.replace(f + ".tmp.npy", f)

if __name__ == "__main__":
    if "riverfit" in sys.argv: riverfit()
    elif "fit" in sys.argv: fit()
    else: project()
