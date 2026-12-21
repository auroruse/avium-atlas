"""How settled each Shinkeisei ward is, from its real-world parallel (the user, 20 Dec 2026, of a real settlement grid:
"Yeah, do it by parallel."). A settlement grid through the warp was tried first and put the wards on the wrong real
ground (Taira, Chiba's parallel, on rural Kisarazu; Sakitama, Saitama's, on Hanno), so each ward takes instead the real
population density of the municipalities its parallel names (workbench/avium-atlas/2026-12-19-shinkeisei/
ward-native-types.tsv, from the NICHIRIN session): GHS-POP 2025 (data/ghs_pop) over GADM 4.1 municipalities
(data/gadm_jpn). A parallel naming a city's own wards, "Yokohama (Tsurumi)", is read at the city's level.

  shinkeisei_settlement.py     writes "real" (people per km2) on every ward in src/data/shinkeisei-centres.json;
                               shinkeisei_ground.density reads it. Then shinkeisei_wards.py centres."""
import sys, os, json, re, csv, unicodedata
import numpy as np, rasterio, rasterio.mask
HERE = os.path.dirname(os.path.abspath(__file__)); DATA = os.path.join(HERE, "..", "data")
CEN = os.path.join(HERE, "..", "..", "src", "data", "shinkeisei-centres.json")
TSV = os.path.join(HERE, "..", "..", "..", "..", "workbench", "avium-atlas", "2026-12-19-shinkeisei", "ward-native-types.tsv")
PREFS = ("Tokyo", "Kanagawa", "Saitama", "Chiba", "Ibaraki", "Tochigi", "Gunma", "Yamanashi", "Shizuoka")
fold = lambda s: unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower().replace("-", "").replace(" ", "")
# set by the user against the parallel (21 Dec 2026: "reclassify Josai Ward in Shinkeisei to outer semi-rural"): Inage's
# 3,329 made it a dense town; the middle value of the other outer semi-rural wards instead
SET = {"Jōsai": 388}
ALIAS = {"sammu": "sanmu"}                                              # the parallel's spelling: GADM's

def municipalities():
    src = json.load(open(os.path.join(DATA, "gadm_jpn", "gadm41_JPN_2.json"), encoding="utf-8"))
    out = {}
    with rasterio.open(os.path.join(DATA, "ghs_pop", "GHS_POP_E2025_GLOBE_R2023A_4326_30ss_V1_0.tif")) as ds:
        for f in src["features"]:
            p = f["properties"]
            if p["NAME_1"] not in PREFS: continue
            a, tr = rasterio.mask.mask(ds, [f["geometry"]], crop=True, nodata=-1, filled=True); a = a[0]
            inside = a >= 0
            lat = tr.f + (np.arange(a.shape[0]) + 0.5) * tr.e
            cell = (6371.0 * np.radians(1 / 120)) ** 2 * np.cos(np.radians(lat))[:, None] * np.ones(a.shape)
            out.setdefault(fold(p["NAME_2"]), []).append((p["NAME_1"], float(np.where(inside, a, 0).sum()), float((cell * inside).sum())))
    return out

def main():
    mun = municipalities()
    par = {r["name"]: r["parallel"] for r in csv.DictReader(open(TSV, encoding="utf-8"), delimiter="\t")}
    cen = json.load(open(CEN, encoding="utf-8")); missing = []
    for c in cen:
        text = par.get(c["name"], "")
        pref = None
        m = re.search(r"\(([^)]*)\)", text)
        if m and m.group(1) in PREFS: pref = m.group(1)            # "Ichinomiya (Chiba)": which Ichinomiya
        base = re.sub(r"\([^)]*\)", "", text)
        pop = area = 0.0; found = []
        for name in [n.strip() for n in base.split(",") if n.strip()]:
            hits = [h for h in mun.get(ALIAS.get(fold(name), fold(name)), []) if pref is None or h[0] == pref]
            if not hits: missing.append((c["name"], name)); continue
            h = max(hits, key=lambda h: h[0] in ("Tokyo", "Kanagawa", "Saitama", "Chiba"))  # in the four first
            pop += h[1]; area += h[2]; found.append(name)
        c["real"] = round(pop / area) if area else None
        if c["name"] in SET: c["real"] = SET[c["name"]]
    s = json.dumps(cen, ensure_ascii=False, separators=(",", ":"))
    open(CEN + ".tmp", "w", encoding="utf-8").write(s); assert json.load(open(CEN + ".tmp", encoding="utf-8")) == cen; os.replace(CEN + ".tmp", CEN)
    for w, n in missing: print("no municipality called %s (ward %s)" % (n, w))
    v = sorted((c["real"] or 0, c["name"]) for c in cen)
    print("%d wards; %d with no density | least %s, most %s" % (len(cen), sum(c["real"] is None for c in cen), v[:3], v[-3:]))

if __name__ == "__main__":
    main()
