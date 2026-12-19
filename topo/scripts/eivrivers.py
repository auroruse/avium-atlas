"""Eivorie's hand-drawn rivers as lines (user, 18 Dec 2026: "make the hand-drawn rivers in Eivorie have the same width as
natural rivers as they're all extremely thick right now. You can grab some river names from this image.").
The drawn strokes (layers/rivers-drawn.PNG inside Eivorie, work/eiv.npy) are thinned to their middle (Zhang-Suen) and cut into
lines between their ends and forks. A river named in topo/eivorie-rivers.json is the way along the drawn rivers between the
cities it lists; a line that lies mostly on it takes its name, the rest go out nameless (the River Names tab can name them).
riverlayer.py draws these lines as wide as a traced river of the same rank, in place of the strokes.
-> work/eiv_lines.pkl: [(rank, name, xy on the 6000 grid)]"""
import sys, os, json, csv, pickle, heapq; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy import ndimage as ndi
eiv = np.load(os.path.join(WORK, "eiv.npy")); D = (read_png(os.path.join(LAYERS, "rivers-drawn.PNG"))[..., 3] > 0) & eiv
def thin(m):
    m = m.copy()
    while True:
        gone = False
        for step in (0, 1):
            P = np.pad(m, 1); n = [P[:-2, 1:-1], P[:-2, 2:], P[1:-1, 2:], P[2:, 2:], P[2:, 1:-1], P[2:, :-2], P[1:-1, :-2], P[:-2, :-2]]
            B = sum(v.astype(np.uint8) for v in n); A = sum((~n[i] & n[(i + 1) % 8]).astype(np.uint8) for i in range(8))
            c = (~(n[0] & n[2] & n[4]) & ~(n[2] & n[4] & n[6])) if step == 0 else (~(n[0] & n[2] & n[6]) & ~(n[0] & n[4] & n[6]))
            rm = m & (B >= 2) & (B <= 6) & (A == 1) & c
            if rm.any(): m &= ~rm; gone = True
        if not gone: return m
ys, xs = np.nonzero(D); r = slice(ys.min() - 2, ys.max() + 3); c = slice(xs.min() - 2, xs.max() + 3)
S = thin(D[r, c]); oy, ox = r.start, c.start
pix = {(int(y), int(x)) for y, x in zip(*np.nonzero(S))}
NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]
nbr = {p: [(p[0] + dy, p[1] + dx) for dy, dx in NB if (p[0] + dy, p[1] + dx) in pix] for p in pix}
# named rivers: the cheapest way along the skeleton between the cities, in order
city = {r_["NAME"]: (float(r_["Y"]) - oy, float(r_["X"]) - ox) for r_ in csv.DictReader(open(os.path.join(MAP, "src", "data", "coordinates.tsv"), encoding="utf-8"), delimiter="\t") if r_["KIND"] == "city" and r_["X"]}
P_ = np.array(sorted(pix)); 
def nearest(q): return tuple(P_[np.argmin(np.hypot(P_[:, 0] - q[0], P_[:, 1] - q[1]))])
def way(a, b):
    dist = {a: 0.0}; prev = {}; h = [(0.0, a)]
    while h:
        d, u = heapq.heappop(h)
        if u == b: break
        if d > dist[u]: continue
        for v in nbr[u]:
            nd = d + (1.4142 if v[0] != u[0] and v[1] != u[1] else 1.0)
            if nd < dist.get(v, 1e18): dist[v] = nd; prev[v] = u; heapq.heappush(h, (nd, v))
    if b not in dist: return None
    out = [b]
    while out[-1] != a: out.append(prev[out[-1]])
    return out[::-1]
spec = json.load(open(os.path.join(TOPO, "eivorie-rivers.json"), encoding="utf-8"))["rivers"]
named = {}
for name, legs in spec.items():
    for a_, b_ in legs:
        if a_ not in city or b_ not in city: print("  %s: no city %s or %s" % (name, a_, b_)); continue
        w = way(nearest(city[a_]), nearest(city[b_]))
        if w is None: print("  %s: no drawn river from %s to %s" % (name, a_, b_)); continue
        for p in w: named.setdefault(p, name)
        print("  %s: %d px of drawn river from %s to %s" % (name, len(w), a_, b_))
# the skeleton cut into lines between its ends and forks; a fork is a cluster of px with other than two neighbours (a thinned
# diagonal makes small ones), and every line runs from the edge of one to the edge of the next, so nothing is left out
node = {p for p in pix if len(nbr[p]) != 2}; used = set(); lines = []
for n in node:
    for q in nbr[n]:
        if q in node or q in used: continue
        ln = [n, q]; used.add(q)
        while ln[-1] not in node:
            nx_ = [v for v in nbr[ln[-1]] if v != ln[-2] and v not in used and v != ln[0]]
            if not nx_:
                nx_ = [v for v in nbr[ln[-1]] if v in node and v != ln[0]]
                if nx_: ln.append(nx_[0])
                break
            ln.append(nx_[0])
            if nx_[0] not in node: used.add(nx_[0])
        lines.append(ln)
lab = {}                                                            # fork clusters, so two forks side by side join up
for n in node:
    if n in lab: continue
    st = [n]; lab[n] = n
    while st:
        u = st.pop()
        for v in nbr[u]:
            if v in node and v not in lab: lab[v] = n; st.append(v)
for root in set(lab.values()):
    mem = [p for p in node if lab[p] == root]
    if len(mem) > 1:
        mem.sort(); lines.append(mem)                               # drawn as a short run so the cluster is covered
out = []
for ln in lines:
    if len(ln) < 2: continue
    votes = [named.get(p) for p in ln]; best = max(set(votes), key=votes.count)
    name = best if best and votes.count(best) >= 0.6 * len(votes) else "(drawn)"
    xy = np.array([(x + ox + 0.5, y + oy + 0.5) for y, x in ln], float)
    xy = ndi.gaussian_filter1d(xy, 1.0, axis=0, mode="nearest") if len(xy) > 4 else xy
    out.append((6, name, xy))
pickle.dump(out, open(os.path.join(WORK, "eiv_lines.pkl"), "wb"))
print("Eivorie: %d lines, %d named (%s) | %d px of middle line" % (len(out), sum(o[1] != "(drawn)" for o in out), ", ".join(sorted({o[1] for o in out if o[1] != "(drawn)"})), len(pix)))
