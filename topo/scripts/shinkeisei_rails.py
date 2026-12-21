"""Shinkeisei's railways, modeled on Tokyo's (the user, 21 Dec 2026: "Model it on Tokyo's rail network, you pick the
lines ... creative differences that'd still have the railways be accurate and look good"; "Yeah the loop's fine, draw
the preview sheet"). LINES is the plan: each line's stops in order, a ward's name (its centre) or a placed station's
(src/data/landmarks.json), which the line runs through exactly.

Each leg is routed over the city's own ground (slopes and ridges dear, a river the price of a bridge), then the whole
line is smoothed into the wide curves a train needs, held to its placed stations. A line beside one laid before it runs
on its own track next to it. Nothing passes under the Palace of the Solar Halo.
  shinkeisei_rails.py [OUT.json]     writes src/data/shinkeisei-rails.json, drawn by city.ts; shinkeisei_railsheet.mjs
                                     draws preview sheets, shinkeisei_metromap.mjs the metro map."""
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy import ndimage as ndi, sparse
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import cKDTree
from shinkeisei_roads import ground, edges, thin, X0, Y0, K, KM, DATA
Z, SH = "Zenbonsakura Station", "Shinkeisei Station"
STEP = 0.05                                                    # px of 6000 between a line's points while it is worked on
PALACE_R = 0.62                                                # px (about 1.5 km) round the Palace no line enters
SERVED = 120000                                                # people in a ward before a plain stop is worth it
SIDE = 0.085                                                   # px (about 200 m) between tracks side by side
# key, name, kind (state, private, subway, funicular, freight), colour when lit, stops; a leading "=" means dead straight from the stop before
LINES = [
 ("loop", "Loop", "state", "#7bb661", [Z, "Kōgai", "Nijūrokuya", "Sanmagaya", SH, "Okakoi", "Meao", "Enshōba", "Idoyu", "Mukōjima", "Tokoyojima", "Ariake Station", Z]),
 ("kanagawa", "Kanagawa Main", "state", "#f08a3c", [Z, "Kōgai", "Nijūrokuya", "Tetsuhama", "Sagimi", "Kanagawa Station", "Nanae", "Rokusho", "Sōten Station", ">"]),
 ("taira", "Taira Main", "state", "#e8c63a", [Z, "Ariake Station", "Ōshio", "Yonbanze", "Minamidaira", "Taira Station", "Nishidaira", "Heitanmachi", "Sagantei", "Takoshuku", "Jibiki", "Kokonokaichiba", "Bakuto", "Inuhoe"]),
 ("sakitama", "Sakitama Main", "state", "#4aa3df", [Z, "Tsunohazu", "Fumizuka", "Tōrōmachi", "Enshōba", "Fuigo", "Shinkeisei South Station", "Himezuka", "Washinomiya", "Saeda", ">"]),
 ("sakitama-b", "Sakitama Main (branch)", "state", "#4aa3df", ["Shinkeisei South Station", "Otori", "Sakitama Station", "Minami-Sakitama", "Hyakuketsu", "Kamina", ">"]),
 ("central", "Central", "state", "#e5533d", [Z, "Tsunohazu", SH, "=Fuchūmachi", "=Hake", "=Sen'ninhara", "=Suigenrin", "Koseimori"]),
 ("western", "Western", "state", "#2c7a4b", ["Idoyu", "Onigahara", "Gozenna", "Shinkeisei West Station", "Nijisseiki", "Ukiyama", "Moromi", ">"]),
 ("arc", "Outer Arc", "state", "#c2703d", ["Kanagawa Station", "Edamachi Station", "Amagaki", "Fuchūmachi", "Kushiden", "Kawagoe", "Sakitama Station", "Otori", "Shinkeisei South Station", "Katsuragi", "Shibashiki", "Shinkeisei West Station", "Nomayoke", "Sandome", "Michiwake", "Taira Station"]),
 ("navy", "Navy Branch", "state", "#5b7fd0", ["Kanagawa Station", "Nishi-Kanagawa", "Fumikura", "Wanmon", "Seiryō", "Wanmon Naval Station"]),
 ("peninsula", "Peninsula", "state", "#4fb7c5", ["Taira Station", "Matsunashi", "Kushizuka", "Haratsuzumi", "Ama", "Hakken"]),
 ("eisho-nikaido", "Eishō Nikaidō", "private", "#e8749f", [SH, "Asagaya", "Onari", "Edamachi Station", "Takakura", "Kunizakai", "Nikaidō"]),
 ("eisho-goma", "Eishō Goma", "private", "#a86bd1", ["Shinkeisei West Station", "Shishigari", "Shirakaba", "Ryūkaku", "Goma"]),
 ("hanamichi", "Hanamichi", "private", "#c9485b", [SH, "Nunoda", "Amagaki", "=Ayuse", "Osamedachi", "Konohanasakuya Goshin'en", "Dai-Nichirin Meidō-kan Shrine"]),
 ("s-harbor", "Harbor", "subway", "#b5397f", ["Tekona", "Tokoyojima", "Kiyobe", "Shiomachi", "Kōgai", "Nijūrokuya", "Tetsuhama"]),
 ("s-uptown", "Uptown", "subway", "#12a19a", ["Ariake Station", "Shiomachi", "Tsunohazu", "Fumizuka", "Okakoi", "Asobijiro", "Jūsanri"]),
 ("s-northsouth", "North-South", "subway", "#7d8ea3", [Z, "Tsunohazu", "Fumizuka", "Tōrōmachi", "Idoyu", "Gozenna", "Shinkeisei West Station"]),
 ("s-crosstown", "Crosstown", "subway", "#5246a8", ["Asagaya", "Sanmagaya", SH, "Okakoi", "Meao", "Enshōba", "Onigahara", "Gozenna"]),
 ("f-koseimori", "Koseimori Funicular", "funicular", "#ffffff", ["Koseimori", "=East Koseimori National Park"]),
 ("f-soten", "Sōten Funicular", "funicular", "#ffffff", ["Sōten Station", "Kumanori", "=Sōtenroku"]),
]

def resample(P, step=STEP):
    seg = np.hypot(*np.diff(P, axis=0).T); keep = np.r_[True, seg > 1e-9]; P = P[keep]; L = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
    t = np.linspace(0, L[-1], max(3, int(L[-1] / step) + 1)); return np.c_[np.interp(t, L, P[:, 0]), np.interp(t, L, P[:, 1])]

def ease(P, sig, ring):
    """smoothed along its length by sig px, ends held (a ring has none)"""
    s = sig / STEP
    if ring: return np.vstack([q := ndi.gaussian_filter1d(P[:-1], s, axis=0, mode="wrap"), q[:1]])
    n = int(4 * s); a = 2 * P[0] - P[1:n + 1][::-1]; b = 2 * P[-1] - P[-n - 1:-1][::-1]       # turned about the ends, which so stay put
    Q = np.vstack([a, P, b]); return ndi.gaussian_filter1d(Q, s, axis=0, mode="nearest")[len(a):len(a) + len(P)]

def pin(P, pts, wide, ring):
    """moved, by degrees over `wide` px of its length, so it runs through pts"""
    for _ in range(6):
        for q in pts:
            i = int(np.argmin(np.hypot(*(P - q).T))); d = np.abs(np.arange(len(P)) - i)
            if ring: d = np.minimum(d, len(P) - 1 - d)
            P = P + (q - P[i]) * np.exp(-0.5 * (d * STEP / wide) ** 2)[:, None]
    return P

def main(out):
    city, cost, riv, slope = ground()
    W = {w["name"]: (w["x"], w["y"]) for w in json.load(open(os.path.join(DATA, "shinkeisei-wards.json"), encoding="utf-8"))["wards"]}
    L = {l["name"]: (l["x"], l["y"]) for l in json.load(open(os.path.join(DATA, "landmarks.json"), encoding="utf-8"))}
    pal = np.array(L["Palace of the Solar Halo"]); idx, n, E = edges(city); yy, xx = np.where(city)
    C = np.c_[X0 + (xx + 0.5) / K, Y0 + (yy + 0.5) / K]; tree = cKDTree(C)
    r = np.concatenate([a for a, b, _ in E]); q = np.concatenate([b for a, b, _ in E]); ln = np.concatenate([np.full(len(a), l) for a, b, l in E])
    dp = np.hypot(*(C - pal).T); hole = np.where(dp < PALACE_R + 0.15, 400.0, 1.0)
    base = {"state": np.minimum(cost[yy, xx], 12), "subway": np.ones(n)}
    # land's edge, off which an outbound line runs into the next prefecture
    from shinkeisei_ground import WORK
    import glob
    sea = ndi.zoom(np.load(sorted(glob.glob(os.path.join(WORK, "shinkeisei_fixed_20_*.npz")))[-1])["sea"].astype(np.float32), K / 20, order=1)[:city.shape[0], :city.shape[1]] > 0.5
    rim = (city & ndi.binary_dilation(~city & ~ndi.binary_dilation(sea, iterations=3)))[yy, xx]
    stn = {l["name"] for l in json.load(open(os.path.join(DATA, "landmarks.json"), encoding="utf-8")) if l["kind"] == "station"}
    done = []; res = []; hub = {}                                 # hub: where the first line through a stop put it; later lines come to it
    for key, name, kind, col, stops in LINES:
        at = []; pins = []; names = []; straight = []
        for s in stops:
            if s == ">":
                v = at[-1] - at[-2]; v /= np.hypot(*v); d = C[rim] - at[-1]; m = np.hypot(*d.T); ok = (d @ v) > 0.75 * m
                at.append(C[rim][ok][np.argmin(m[ok])] if ok.any() else at[-1] + v * 0.5); names.append(None); straight.append(False); continue
            st = s.startswith("="); s = s.lstrip("="); p = np.array(hub.get(s) or L.get(s) or W[s]); at.append(p); names.append(s); straight.append(st)
            if s in stn or s in hub: pins.append(p)
        c0 = base["subway" if kind == "subway" else "state"] * hole; w = ln * (c0[r] + c0[q]) / 2
        g = sparse.csr_matrix((np.concatenate([w, w]), (np.concatenate([r, q]), np.concatenate([q, r]))), shape=(n, n))
        P = [at[0][None]]; nod = tree.query(np.array(at))[1]
        for i in range(1, len(at)):
            if not straight[i]:
                d, pred = dijkstra(g, indices=nod[i - 1], return_predecessors=True, limit=1e5); p = [nod[i]]
                assert np.isfinite(d[nod[i]]), (name, names[i])
                while p[-1] != nod[i - 1]: p.append(pred[p[-1]])
                P.append(C[p[::-1]][1:-1])
            P.append(at[i][None])
        ring = names[0] == names[-1]; sig = {"state": 0.75, "private": 0.55, "subway": 0.4, "funicular": 0.2}[kind]
        P = resample(np.vstack(P)); P = ease(P, sig, ring); P = pin(P, pins, 1.2 * sig, ring); P = ease(P, 0.12, ring)
        # beside a line laid before it: its own track, always on the one side for as long as they run together
        if done and kind not in ("subway", "funicular"):
            for O in done:
                T = cKDTree(O); d, j = T.query(P); tp = np.gradient(P, axis=0); tp /= np.hypot(*tp.T)[:, None] + 1e-9; t = np.gradient(O, axis=0); t /= np.hypot(*t.T)[:, None] + 1e-9; nr = np.c_[-t[:, 1], t[:, 0]]
                run, k = ndi.label(ndi.binary_closing(np.pad((d < 0.38) & (np.abs((tp * t[j]).sum(1)) > 0.85), 12), iterations=10)[12:-12])
                for a in range(1, k + 1):
                    m = run == a
                    if m.sum() * STEP < (0.8 if kind == "state" else 1.5): continue                                       # they only cross
                    side = np.sign(((P - O[j]) * nr[j])[m].sum()) or 1.0; m2 = m
                    along = ndi.gaussian_filter1d(m.astype(float), 0.25 / STEP, mode="nearest"); wgt = np.clip(along * 2 - 0.5, 0, 1)
                    P = P * (1 - wgt[:, None]) + (O[j] + nr[j] * side * SIDE) * wgt[:, None]
            P = resample(ease(P, 0.15, ring))
        # and none enters the Palace's ground, whatever the smoothing did
        v = P - pal; m = np.hypot(*v.T); push = np.maximum(m, PALACE_R + 0.05 * np.exp(-((m - PALACE_R) / 0.1) ** 2)); P = pal + v / m[:, None] * push[:, None]
        if kind != "subway": done.append(P)
        S = []
        for s, p in zip(names, at):
            if s is None: continue
            i = int(np.argmin(np.hypot(*(P - p).T))); S.append(dict(n=s, x=round(float(P[i, 0]), 3), y=round(float(P[i, 1]), 3), placed=s in stn, off=round(float(np.hypot(*(P[i] - p))), 2)))
        for q_ in S: hub.setdefault(q_["n"], (q_["x"], q_["y"]))
        km = np.hypot(*np.diff(P, axis=0).T).sum() * KM
        cy, cx = np.clip(((P[:, 1] - Y0) * K).astype(int), 0, city.shape[0] - 1), np.clip(((P[:, 0] - X0) * K).astype(int), 0, city.shape[1] - 1)
        print("%-24s %-9s %4.0f km  %2d stops | over the sea %.1f km | nearest the Palace %.1f km | farthest stop off its ward's centre %.1f km" % (name, kind, km, len(S), sea[cy, cx].sum() * STEP * KM, np.hypot(*(P - pal).T).min() * KM, max(s["off"] for s in S) * KM))
        res.append(dict(k=key, name=name, kind=kind, c=col, p=[round(float(v), 3) for v in (np.vstack([thin(P[:len(P) // 2 + 1], 0.002), thin(P[len(P) // 2:], 0.002)[1:]]) if ring else thin(P, 0.002)).ravel()], stops=S))
    # not every ward it runs through needs a stop (the user, 21 Dec 2026: "Is one in every single ward necessary?"): a
    # plain ward keeps its stop only if lines meet or end there, it is a commercial core, or SERVED people live in it
    info = {w["name"]: w for w in json.load(open(os.path.join(DATA, "shinkeisei-wards.json"), encoding="utf-8"))["wards"]}
    calls = {}
    for l in res:
        for i, q_ in enumerate(l["stops"]): calls.setdefault(q_["n"], []).append((l["name"].split(" (")[0], i in (0, len(l["stops"]) - 1)))
    def worth(s): return s in L or len({a for a, _ in calls[s]}) > 1 or any(e for _, e in calls[s]) or info[s]["type"] == "commercial-core" or info[s]["pop"] >= SERVED
    for l in res: l["stops"] = [q_ for q_ in l["stops"] if worth(q_["n"])]
    print("%d stations; run through without stopping: %s" % (sum(map(worth, calls)), ", ".join(s for s in calls if not worth(s))))
    # the naval spur: off the main line at Kōgai to the shore and out along the Harbor Wall's long arm (measured
    # off the Satellite picture, where shinkeisei_ground.surroundings draws it) to its entrance; freight, no stops
    mid = np.array([2438.24, 675.13]); t = np.radians(np.linspace(0, 116, 60)); arc = mid + 1.23 * np.c_[np.cos(t), -np.sin(t)]
    main_ = next(np.array(l["p"]).reshape(-1, 2) for l in res if l["k"] == "kanagawa"); main_ = resample(main_)
    j = int(np.argmin(np.hypot(*(main_ - (2439.15, 676.0)).T))); lead = np.array([arc[0] + (-0.03, 0.4)])
    P = resample(np.vstack([main_[j][None], lead, arc])); P = ease(P, 0.12, False)
    res.append(dict(k="spur", name="Harbor Wall Spur", kind="freight", c="#8c8c8c", p=[round(float(v), 3) for v in thin(P, 0.004).ravel()], stops=[]))
    print("Harbor Wall Spur: %.1f km" % (np.hypot(*np.diff(P, axis=0).T).sum() * KM))
    json.dump(dict(lines=res), open(out, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":")); print("wrote", out, os.path.getsize(out) // 1024, "KB")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(DATA, "shinkeisei-rails.json"))
