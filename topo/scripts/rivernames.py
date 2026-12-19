"""work/rivers_final.pkl -> src/data/rivers.json: the traced rivers the map draws, as lines the app can set names along.

Pieces of one named river that meet end to end are joined, so a name can run across the seam; an onward link that
starts where a named river ends is that river and joins it. Lines with no real
name (the hand-drawn guides, the onward links, a few unnamed pieces) go out too, one by one, each under a key made
of its kind and its middle point ("drawn@2879,712") and with the nearest city, so the River Names tab can give one
a name; with none they show nothing. Each line is thinned
(Douglas-Peucker, 0.3 px of the 6000 grid) and rounded to a tenth of a pixel. `rank` is Natural Earth's scalerank:
0 is the biggest river. The Avium name a real river goes by is not here: it is src/data/river-names.json, which the
editor writes."""
import sys, os, json, pickle; sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from common import WORK, TOPO

OUT = os.path.join(TOPO, "..", "src", "data", "rivers.json")
SKIP = {"", "(drawn)", "(onward)"}
JOIN = 2.0   # px: ends this close are one river
TOL = 0.3    # px: thinning tolerance


def rdp(p, tol):
    keep = np.zeros(len(p), bool); keep[0] = keep[-1] = True; stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1: continue
        d = p[b] - p[a]; n = np.hypot(*d)
        seg = p[a + 1:b] - p[a]
        dist = np.abs(seg[:, 0] * d[1] - seg[:, 1] * d[0]) / n if n > 1e-9 else np.hypot(seg[:, 0], seg[:, 1])
        i = int(np.argmax(dist))
        if dist[i] > tol:
            keep[a + 1 + i] = True; stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[keep]


# One piece of a real line given another river's name by the user (topo/river-guides.json, rename): the piece of
# `from` nearest `at`, within 6 px
final = pickle.load(open(os.path.join(WORK, "rivers_final.pkl"), "rb"))
for rn in json.load(open(os.path.join(TOPO, "river-guides.json"), encoding="utf-8")).get("rename", []):
    at = np.asarray(rn["at"], float); best = None
    for k, (rank, name, xy) in enumerate(final):
        if name != rn["from"]: continue
        d = float(np.hypot(*(np.asarray(xy, float) - at).T).min())
        if d <= 6 and (best is None or d < best[0]): best = (d, k)
    if best is None: print("rename: no piece of %s near %s" % (rn["from"], rn["at"])); continue
    rank, name, xy = final[best[1]]; final[best[1]] = (rank, rn["to"], xy); print("renamed a piece of %s to %s (%d points)" % (rn["from"], rn["to"], len(xy)))

by = {}
loose = []
for rank, name, xy in final:
    if name in SKIP: loose.append((name, np.asarray(xy, np.float64)))
    else: by.setdefault(name, []).append([int(rank), np.asarray(xy, np.float64)])

# An onward line is a river led on to water after Pangaea closed its own sea: it is that river still. One that starts
# where a named river ends goes by that river's name (and so joins it below); the rest stay nameless.
moved = True; took = 0
while moved:
    moved = False
    for k, (nm, p) in enumerate(loose):
        if nm != "(onward)" or len(p) < 2: continue
        best = None
        for name, parts in by.items():
            for rank, q in parts:
                d = float(np.hypot(*(q[-1] - p[0])))
                if d <= JOIN and (best is None or d < best[0]): best = (d, name, rank)
        if best: by[best[1]].append([best[2], p]); loose.pop(k); moved = True; took += 1; break

import csv
cities = [(r["NAME"], r["NATION"], float(r["X"]), float(r["Y"])) for r in csv.DictReader(
    open(os.path.join(TOPO, "..", "src", "data", "coordinates.tsv"), encoding="utf-8"), delimiter="\t") if r["KIND"] == "city"]
cxy = np.array([[c[2], c[3]] for c in cities])

out = []
for name, parts in sorted(by.items()):
    # join pieces whose ends meet, either way round, until nothing more joins
    parts = [p for p in parts if len(p[1]) >= 2]
    joined = True
    while joined:
        joined = False
        for i in range(len(parts)):
            for j in range(len(parts)):
                if i == j: continue
                a, b = parts[i][1], parts[j][1]
                for fa, fb in ((False, False), (False, True), (True, False), (True, True)):
                    A = a[::-1] if fa else a; B = b[::-1] if fb else b
                    if np.hypot(*(A[-1] - B[0])) <= JOIN:
                        parts[i] = [min(parts[i][0], parts[j][0]), np.vstack([A, B[1:]])]; parts.pop(j); joined = True; break
                if joined: break
            if joined: break
    for rank, p in parts:
        q = rdp(p, TOL)
        if np.hypot(*np.diff(q, axis=0).T).sum() < 8: continue      # too short to carry a name at any zoom
        out.append({"name": name, "rank": rank, "pts": [[round(float(x), 1), round(float(y), 1)] for x, y in q]})

KIND = {"(drawn)": "drawn", "(onward)": "onward", "": "unnamed"}
for name, p in loose:
    if len(p) < 2: continue
    q = rdp(p, TOL)
    if np.hypot(*np.diff(q, axis=0).T).sum() < 8: continue
    mid = p[len(p) // 2]
    near = cities[int(np.argmin(np.hypot(*(cxy - mid).T)))]
    out.append({"name": "%s@%d,%d" % (KIND[name], round(mid[0]), round(mid[1])), "rank": 12, "unnamed": True,
                "near": "%s, %s" % (near[0], near[1]),
                "pts": [[round(float(x), 1), round(float(y), 1)] for x, y in q]})

with open(OUT, "w") as f:
    f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in out) + "\n]\n")
print("onward lines that took the name of the river they lead on: %d" % took)
print("rivers.json: %d lines (%d unnamed), %d names, %d points, %.0f KB" % (len(out), sum(1 for r in out if r.get("unnamed")), len({r['name'] for r in out if not r.get("unnamed")}), sum(len(r['pts']) for r in out), os.path.getsize(OUT) / 1024))
