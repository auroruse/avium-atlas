"""Shinkeisei's roads, as vector lines, generated on Avium's own ground (the user, 20 Dec 2026: "Option 2. I meant a
vector, yeah. Show me."). After rings and radials were tried and dropped ("Forget about concentric rings"), the user:
"More roads, planned better (cmon), more smaller roads and etcetera. Stick to one design style though. Like Japanese
roads?" So one style, the Japanese hierarchy, four classes:

  0 expressway (kosoku): routed from downtown (Shiomachi) to the sub-centres (the commercial-core wards away from
    downtown) and the farthest ward in each direction, a ring through the sub-centres kept out of downtown, and links
    between outer points the land joins directly.
  1 national route (kokudo): the trunk roads, all starting from one point in Shiomachi as Japan's start at Nihonbashi
    (ORIGIN), routed along the flat out to the city's edge in every direction; and one route along the coast end to end.
  2 prefectural road: a mesh over all the land, a junction every 2 to 5 km (closer where it is built up) and along
    the city's edge, routed over the ground between junctions so it winds, bridging rivers, keeping off steep ground.
  3 local street: where the town is dense, each parcel's own grid, blocks about 300 m across downtown and 800 m in the
    suburbs; no bridges, no steep ground.
  4 lane: in the thinly built parcels, winding lanes between scattered junctions instead of a grid; none in the hills.
The prefectural junctions are spread at a spacing that follows how built up the ground is (shinkeisei_ground.density)
and joined by their Delaunay triangles with the longest side of most triangles left out. The land the roads of
classes 0 to 2 enclose makes the parcels, out to the shore; each parcel gets its own grid of local streets turned to
its long axis, so neighbourhoods differ in grain as Japanese ones do. Classes 0 and 1
are routed over the ground (dear up hills and over ridges, dearer across a river, cheap along a road of the same
class laid already, so they merge rather than run side by side), joined into one network and walked into lines.

  shinkeisei_roads.py     writes src/data/shinkeisei-roads.json: {"roads": [{"c": 0|1|2, "p": [x, y, ...]}],
                          "streets": [{"c": 3|4, "l": [[x, y, ...], ...]}]} (px of 6000; 4 a lane, out of town)
Run with topo/.venv/bin/python, after shinkeisei_wards.py centres (it reads the wards it wrote)."""
import sys, os, json, time, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy import ndimage as ndi, sparse
from scipy.sparse.csgraph import dijkstra
from scipy.spatial import Delaunay
HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.path.join(HERE, "..", "work"); DATA = os.path.join(HERE, "..", "..", "src", "data")
X0, Y0, X1, Y1 = 2340, 635, 2490, 720
K = 8                                   # routing cells per px of 6000 (about 300 m)
KM = 2.357                              # km per px of 6000, roughly
BRIDGE = 25.0                           # a river cell costs this much more than flat ground to a routed road
REUSE = 0.3                             # a cell on a road of the same class already costs this much of its own
PARALLEL = 2.0                          # routing cells (about 600 m): how far a national route runs off an expressway beside it
RING_OUT = 5.0                          # px of 6000: the expressway ring and the links between outer points keep this far out of downtown
FAR = 6                                 # expressways reach the farthest ward in each of this many directions
MESH = 30.0                             # px of 6000: outer points this close (and joined over land) get an expressway between them
ORIGIN = (2438.46, 677.45)              # kilometre zero, south Shiomachi by the Palace: every national route starts here
NATIONAL = 12                           # national routes out in this many directions
# spacing of junctions (px of 6000) by how built up (d, 0..1): (densest, thinnest, built-up level below which none)
PREF = (0.9, 2.1, 0.0)
LOCAL = (0.13, 0.34, 0.12)
STEEP = 140.0                           # m per km: no street up a slope steeper than this; a prefectural road twice it
DROP = 0.85                             # how often a triangle's longest side is left out
# Grids only where the town is dense: a parcel whose mean built-up level is under GRID_D gets lanes instead, scattered
# LANE times the street spacing apart, bent off their straight line (the user, 20 Dec 2026: "For the local roads, maybe
# it shouldn't be that structured outside of the built-up area?")
GRID_D = 0.22                           # under this, lanes only
FULL_D = 0.50                           # over this, a full grid; between, the grid loosens by degrees
CROSS = 1.3                             # cross streets this many times the main streets' spacing apart: blocks near square
CROSS_KEEP = 0.85                       # how much of a cross street runs between two mains
LANE = 1.6

def ground():
    import glob
    z = np.load(sorted(glob.glob(os.path.join(WORK, "shinkeisei_fixed_20_*.npz")))[-1])
    city = ndi.zoom(z["city"].astype(np.float32), K / 20, order=1) > 0.5
    h = np.load(os.path.join(WORK, "height.npy"), mmap_mode="r")[Y0 * 2:Y1 * 2, X0 * 2:X1 * 2].astype(np.float32)
    h = ndi.zoom(h, K / 2, order=3)[:city.shape[0], :city.shape[1]]
    gy, gx = np.gradient(ndi.gaussian_filter(h, 0.8)); slope = np.hypot(gx, gy) * K / KM     # m per km, roughly
    ridge = np.clip((h - ndi.gaussian_filter(h, 2.5 * K)) / 60, 0, 3)
    riv = ndi.zoom(np.load(os.path.join(WORK, "shinkeisei_rivers.npy")).astype(np.float32), K / 2, order=1)[:city.shape[0], :city.shape[1]] > 0.35
    cost = (1 + (slope / 40) ** 2 + 0.8 * ridge) * np.where(riv, BRIDGE, 1.0)
    return city, cost.astype(np.float64), riv, slope

def edges(city):
    idx = -np.ones(city.shape, np.int64); n = int(city.sum()); idx[city] = np.arange(n); out = []
    H, W = city.shape
    for dy, dx, ln in ((0, 1, 1.0), (1, 0, 1.0), (1, 1, 2 ** 0.5), (1, -1, 2 ** 0.5)):
        ys, xs = np.mgrid[0:H - dy, max(0, -dx):W - max(0, dx)]
        a = idx[ys, xs]; b = idx[ys + dy, xs + dx]; m = (a >= 0) & (b >= 0)
        out.append((a[m], b[m], ln))
    return idx, n, out

def route_all(city, cost, pairs, avoid=None, cls0=None):
    """pairs: [(from cell, to cell, class, ring)], routed in order, each cheaper along a road of its own class laid
    already; a ring route keeps out of downtown (avoid)"""
    idx, n, E = edges(city); yy, xx = np.where(city); cls = np.full(n, 9) if cls0 is None else cls0.copy()
    r = np.concatenate([a for a, b, _ in E]); q = np.concatenate([b for a, b, _ in E]); ln = np.concatenate([np.full(len(a), l) for a, b, l in E])
    R = np.concatenate([r, q]); Q = np.concatenate([q, r]); c0 = cost[yy, xx]
    paths = []; lane = None
    for s, t, c, ring in pairs:
        cc = c0 * np.where(cls == c, REUSE, 1.0) * (avoid[yy, xx] if ring else 1.0)
        if c == 1:
            # beside an expressway a national route keeps a lane PARALLEL cells off it and runs along it, never on it
            # (the user, 20 Dec 2026: "make them run parallel instead of vaguely close together")
            if lane is None:
                ex = np.zeros(city.shape, bool); ex[yy[cls == 0], xx[cls == 0]] = True
                dd = ndi.distance_transform_edt(~ex)[yy, xx]
                lane = np.where(dd < PARALLEL - 0.6, 4.0, np.where(dd <= PARALLEL + 0.6, 0.35, 1.0))
            cc = cc * lane
        w = ln * (cc[r] + cc[q]) / 2
        g = sparse.csr_matrix((np.concatenate([w, w]), (R, Q)), shape=(n, n))
        lim = 8 * math.hypot(s[0] - t[0], s[1] - t[1]) + 250            # a long way round is no road
        d, pred = dijkstra(g, indices=idx[s], return_predecessors=True, limit=lim)
        j = idx[t]
        if not np.isfinite(d[j]): print("no way within reach: cell %s to %s" % (s, t)); continue
        p = [j]
        while p[-1] != idx[s]: p.append(pred[p[-1]])
        p = p[::-1]; cls[p] = np.minimum(cls[p], c); paths.append((p, c, d[j]))
    return yy, xx, paths, cls

def network(paths, cls):
    """the routes' cells as one graph, walked into lines from junction to junction"""
    nb = {}
    for p, c, _ in paths:
        for a, b in zip(p[:-1], p[1:]):
            nb.setdefault(a, set()).add(b); nb.setdefault(b, set()).add(a)
    junction = {v for v, e in nb.items() if len(e) != 2}
    seen = set(); lines = []
    def walk(a, b):
        line = [a, b]
        while line[-1] not in junction:
            nxt = [v for v in nb[line[-1]] if v != line[-2]]
            if not nxt: break
            line.append(nxt[0])
            if line[-1] == line[0]: break
        return line
    for a in list(junction) + list(nb):
        for b in nb[a]:
            if (a, b) in seen: continue
            line = walk(a, b)
            for u, v in zip(line[:-1], line[1:]): seen.add((u, v)); seen.add((v, u))
            lines.append(line)
    return [(l, int(min(cls[v] for v in l[1:-1])) if len(l) > 2 else int(max(cls[l[0]], cls[l[1]]))) for l in lines]

def smooth(pts, rounds=3):
    """Chaikin, ends kept"""
    p = np.asarray(pts, float)
    for _ in range(rounds):
        if len(p) < 3: break
        q = np.empty((2 * (len(p) - 1), 2)); q[0::2] = 0.75 * p[:-1] + 0.25 * p[1:]; q[1::2] = 0.25 * p[:-1] + 0.75 * p[1:]
        p = np.vstack([p[:1], q, p[-1:]])
    return p

def thin(p, tol):
    """Douglas-Peucker"""
    if len(p) < 3: return p
    a, b = p[0], p[-1]; ab = b - a; L = np.hypot(*ab) or 1e-9
    v = p[1:-1] - a; d = np.abs(ab[0] * v[:, 1] - ab[1] * v[:, 0]) / L; i = int(np.argmax(d)) + 1
    if d[i - 1] > tol: return np.vstack([thin(p[:i + 1], tol)[:-1], thin(p[i:], tol)])
    return np.vstack([a, b])

def spread(spacing, rng):
    """points over a grid of spacings (px of 6000, inf where none, at 20 per px), none closer than 0.8 of the spacing
    where it falls, by darts thrown at random and kept where nothing is too near"""
    H, W = spacing.shape; fin = np.isfinite(spacing)
    if not fin.any(): return np.zeros((0, 2))
    smin = spacing[fin].min(); n = int((H * W / 400) / smin ** 2 * 2.0)     # over the whole window, where they fall
    cand = rng.random((n, 2)) * [W / 20, H / 20]                 # x, y within the window, px of 6000
    sp = spacing[np.clip((cand[:, 1] * 20).astype(int), 0, H - 1), np.clip((cand[:, 0] * 20).astype(int), 0, W - 1)]
    keep = np.isfinite(sp) & (rng.random(n) < (smin / np.where(np.isfinite(sp), sp, 1e9)) ** 2)
    cand, sp = cand[keep], sp[keep]
    cell = smin * 0.8; grid = {}; out = []
    for (x, y), s in zip(cand, sp):
        r = 0.8 * s; gx, gy = int(x / cell), int(y / cell); reach = int(math.ceil(r / cell)); ok = True
        for i in range(gx - reach, gx + reach + 1):
            for j in range(gy - reach, gy + reach + 1):
                for (u, v) in grid.get((i, j), ()):
                    if (u - x) ** 2 + (v - y) ** 2 < r * r: ok = False; break
                if not ok: break
            if not ok: break
        if ok: grid.setdefault((gx, gy), []).append((x, y)); out.append((x, y))
    return np.array(out) + [X0, Y0]

def blocks(pts, spacing_at, rng, ok_segment):
    """the points' Delaunay triangles with most longest sides left out: irregular blocks. Sides longer than twice the
    spacing where they are, or failing ok_segment, are left out too."""
    if len(pts) < 3: return np.zeros((0, 4)), None, set()
    dl = Delaunay(pts); tri = dl.simplices; drop = set(); keep = set()
    for t in tri:
        e = [(t[0], t[1]), (t[1], t[2]), (t[0], t[2])]; L = [np.hypot(*(pts[a] - pts[b])) for a, b in e]
        for (a, b) in e: keep.add((min(a, b), max(a, b)))
        if rng.random() < DROP: a, b = e[int(np.argmax(L))]; drop.add((min(a, b), max(a, b)))
    E = np.array(sorted(keep - drop)); A, B = pts[E[:, 0]], pts[E[:, 1]]
    mid = (A + B) / 2; L = np.hypot(*(B - A).T)
    E = E[L <= 2.0 * spacing_at(mid)]; A, B = pts[E[:, 0]], pts[E[:, 1]]
    good = ok_segment(A, B)
    return np.c_[A[good], B[good]], dl, {tuple(e) for e in E[good]}

def street_grid(region, spacing_at, ok_point, rng, warp, on20, only=None, order=None):
    """each parcel's own streets (region: parcel id per cell at 20 per px, 0 none). A grid turned to the parcel's long
    axis, main streets every s and cross streets every 1.7 s (s by how built up it is at the parcel's middle), cross
    streets broken at random between mains so the blocks meet in T-junctions; kept only inside the parcel and where
    ok_point allows; bent a little by warp"""
    out = []; objs = ndi.find_objects(region)
    for f, sl in enumerate(objs, start=1):
        if sl is None or (only is not None and not only[f]): continue
        ry, rx = np.where(region[sl] == f)
        if len(ry) < 6: continue
        V = np.c_[X0 + (rx + sl[1].start + 0.5) / 20, Y0 + (ry + sl[0].start + 0.5) / 20]; mid = V.mean(0)
        s = float(spacing_at(mid[None])[0])
        if not np.isfinite(s): continue
        # how orderly: 1 a full grid; toward 0 the blocks grow, the streets bend more and break more often, until
        # below GRID_D there are only lanes (the user: "add some more gradient between grid and freeform roads")
        t = 1.0 if order is None else float(order[f]); loose = 1 - t
        s *= 1 + 0.6 * loose; bend = 1 + 5 * loose; keep_c = CROSS_KEEP - 0.35 * loose; keep_m = 1 - 0.35 * loose
        w, vec = np.linalg.eigh(np.cov((V - mid).T)); u = vec[:, 1]; v = np.array([-u[1], u[0]])   # the long axis
        pu, pv = V @ u, V @ v; step = 0.02
        # where the mains run (across v) and the cross streets (across u): a break in a street runs from one of
        # the other kind to the next, so every piece left ends at a junction
        first = {False: pv.min() + rng.random() * s, True: pu.min() + rng.random() * CROSS * s}
        for along, across, gap, cross in ((u, v, s, False), (v, u, CROSS * s, True)):
            lo_a, hi_a = (pu.min(), pu.max()) if not cross else (pv.min(), pv.max())
            lo_c, hi_c = (pv.min(), pv.max()) if not cross else (pu.min(), pu.max())
            other0, other_gap = (first[True], CROSS * s) if not cross else (first[False], s)
            for c0 in np.arange(first[cross], hi_c, gap):
                tt = np.arange(lo_a - step, hi_a + step, step)
                if len(tt) < 2: continue
                Q = tt[:, None] * along + c0 * across
                Q = Q + warp(Q) * bend
                g = (on20(region, Q[:, 0], Q[:, 1]) == f) & ok_point(Q)
                piece = np.floor((tt - other0) / other_gap).astype(int); piece -= piece.min()
                keep_piece = rng.random(piece.max() + 1) < (keep_c if cross else keep_m)
                g &= keep_piece[piece]
                ed = np.flatnonzero(np.diff(np.r_[0, g.astype(int), 0]))
                for a, b in zip(ed[::2], ed[1::2]):
                    if b - a >= 3: out.append(thin(Q[a:b], 0.004))
    return out

def resample(P, step=0.02):
    """a polyline's points every step (px of 6000) along it, ends kept"""
    P = np.asarray(P, float); seg = np.hypot(*np.diff(P, axis=0).T); L = np.r_[0, np.cumsum(seg)]
    if L[-1] == 0: return P[:1]
    t = np.r_[np.arange(0, L[-1], step), L[-1]]
    return np.c_[np.interp(t, L, P[:, 0]), np.interp(t, L, P[:, 1])]

def connected(runs, ngrid, anchors, touch=0.035, reach=0.1):
    """runs joined to one another where they touch (touch px) and to the anchor roads (reach px: a parcel stops a
    cell short of its road); only those whose group reaches an anchor are kept. -> kept runs (gridded first), gridded count"""
    from scipy.spatial import cKDTree
    pts = [resample(r) for r in runs]; owner = np.concatenate([np.full(len(p), i) for i, p in enumerate(pts)]); P = np.concatenate(pts)
    parent = np.arange(len(runs))
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for i, j in cKDTree(P).query_pairs(touch, output_type="ndarray"):
        a, b = find(owner[i]), find(owner[j])
        if a != b: parent[a] = b
    A = np.concatenate([resample(a) for a in anchors]); near = cKDTree(A).query(P, distance_upper_bound=reach)[0] < np.inf
    good = {find(owner[i]) for i in np.flatnonzero(near)}
    keep = [i for i in range(len(runs)) if find(i) in good]
    return [runs[i] for i in keep], sum(1 for i in keep if i < ngrid)

def fill(roads, city, riv, slope, lab, d20, rng, redo=None):
    """the local streets and lanes (classes 3 and 4) of every parcel the roads leave; redo: a mask at 20 per px, only
    the parcels lying mostly in it. -> [streets, lanes], and where they were drawn (the parcels done, at 20 per px)"""
    H20, W20 = lab.shape; land20 = lab > 0; streets = []
    def on20(a, x, y): return a[np.clip(((y - Y0) * 20).astype(int), 0, H20 - 1), np.clip(((x - X0) * 20).astype(int), 0, W20 - 1)]
    def on8(a, x, y): return a[np.clip(((y - Y0) * K).astype(int), 0, a.shape[0] - 1), np.clip(((x - X0) * K).astype(int), 0, a.shape[1] - 1)]
    on_land = lambda x, y: on20(lab, x, y) > 0
    slope20 = ndi.zoom(slope, 20 / K, order=1)[:H20, :W20]
    # parcels: the land the roads of classes 0 to 2 enclose, out to the shore and the city's edge
    roadmask = np.zeros((H20, W20), bool)
    for r_ in roads:
        P = np.array(r_["p"]).reshape(-1, 2)
        for (ax, ay), (bx, by) in zip(P[:-1], P[1:]):
            m_ = max(2, int(math.hypot(bx - ax, by - ay) / 0.02))
            tx = np.linspace(ax, bx, m_); ty = np.linspace(ay, by, m_)
            roadmask[np.clip(((ty - Y0) * 20).astype(int), 0, H20 - 1), np.clip(((tx - X0) * 20).astype(int), 0, W20 - 1)] = True
    region, nreg = ndi.label(land20 & ~roadmask)
    # local streets: each parcel gridded on its own grain
    dense, thinnest, floor = LOCAL
    sp3 = np.where(land20 & (d20 >= floor) & (slope20 < STEEP), thinnest + (dense - thinnest) * np.clip((d20 - floor) / 0.6, 0, 1), np.inf)
    wr = np.random.default_rng(9); wn = [ndi.gaussian_filter(wr.standard_normal((H20, W20)).astype(np.float32), 30) for _ in range(2)]
    wn = [w_ / w_.std() * 0.03 for w_ in wn]                    # px of 6000: how far a street bends off its line
    warp = lambda Q: np.c_[on20(wn[0], Q[:, 0], Q[:, 1]), on20(wn[1], Q[:, 0], Q[:, 1])]
    def ok_point(Q):
        x, y = Q[:, 0], Q[:, 1]
        return on_land(x, y) & np.isfinite(on20(sp3, x, y)) & ~on8(riv, x, y)
    rd = np.r_[0, np.nan_to_num(ndi.mean(d20, region, np.arange(1, nreg + 1)))]
    todo = np.ones(nreg + 1, bool) if redo is None else np.r_[False, ndi.mean(redo, region, np.arange(1, nreg + 1)) > 0.5]
    gridded = (rd >= GRID_D) & todo
    order = np.clip((rd - GRID_D) / (FULL_D - GRID_D), 0, 1)
    runs = street_grid(region, lambda P: on20(sp3, P[:, 0], P[:, 1]), ok_point, rng, warp, on20, only=gridded, order=order)
    ngrid = len(runs)
    # lanes in the thin parcels: scattered junctions, joined inside their own parcel, each lane bent
    lanezone = (region > 0) & (todo & ~gridded)[region] & np.isfinite(sp3)
    spl = np.where(lanezone, sp3 * LANE, np.inf); fl = np.where(np.isfinite(spl), spl, LOCAL[1] * LANE)
    ptl = spread(spl, rng)
    def same_parcel(A, B):
        t = np.linspace(0, 1, 9)[None, :, None]; P = A[:, None] + (B - A)[:, None] * t
        reg = on20(region, P[..., 0], P[..., 1])
        return (reg == reg[:, :1]).all(1) & (reg[:, 0] > 0) & ok_point(P.reshape(-1, 2)).reshape(P.shape[:2]).all(1)
    segl, _, _ = blocks(ptl, lambda P: on20(fl, P[:, 0], P[:, 1]), rng, same_parcel)
    for x0_, y0_, x1_, y1_ in segl:
        A, B = np.array([x0_, y0_]), np.array([x1_, y1_]); d_ = B - A; L = np.hypot(*d_); nrm = np.array([-d_[1], d_[0]]) / (L or 1)
        P = np.array([A, A + d_ / 3 + nrm * L * rng.normal(0, 0.12), A + 2 * d_ / 3 + nrm * L * rng.normal(0, 0.12), B])
        P = smooth(P, 3); P = P + warp(P) * 2
        reg = on20(region, P[:, 0], P[:, 1])
        if (reg == reg[0]).all() and ok_point(P).all(): runs.append(thin(P, 0.004))
    print("lanes: %d junctions, %d lanes" % (len(ptl), len(runs) - ngrid))
    # nothing left hanging: a street or lane stays only if it joins, through other streets, a road of classes 0 to 2
    before = len(runs)
    runs, kept_grid = connected(runs, ngrid, [np.array(r_["p"]).reshape(-1, 2) for r_ in roads])
    print("connected: %d of %d streets and lanes kept" % (len(runs), before))
    ngrid = kept_grid
    streets.append(dict(c=3, l=[[round(float(v), 3) for v in r_.ravel()] for r_ in runs[:ngrid]]))
    streets.append(dict(c=4, l=[[round(float(v), 3) for v in r_.ravel()] for r_ in runs[ngrid:]]))
    print("local streets: %d parcels, %d gridded streets (%.0f km), %d lanes (%.0f km)" % (nreg, ngrid, sum(np.hypot(*np.diff(r_, axis=0).T).sum() for r_ in runs[:ngrid]) * KM, len(runs) - ngrid, sum(np.hypot(*np.diff(r_, axis=0).T).sum() for r_ in runs[ngrid:]) * KM))
    return streets, todo[region] & (region > 0)

def ward_streets(name, before):
    """one ward's streets again after its density changed, every other street and every road left as it is.
    before: density(20) as it was (.npy); the parcels redone are those where it moved by 0.04 or more"""
    from shinkeisei_ground import density
    f = os.path.join(DATA, "shinkeisei-roads.json"); R = json.load(open(f, encoding="utf-8"))
    lab = np.load(os.path.join(WORK, "shinkeisei_wards_placed.npy")); d20 = density(20)[0][:lab.shape[0], :lab.shape[1]]
    city, cost, riv, slope = ground(); moved = np.abs(d20 - np.load(before)[:lab.shape[0], :lab.shape[1]]) >= 0.04
    new, done = fill(R["roads"], city, riv, slope, lab, d20, np.random.default_rng(5), redo=moved)
    done = ndi.binary_dilation(done, iterations=1)
    def there(l):
        P = np.array(l).reshape(-1, 2); return done[np.clip(((P[:, 1] - Y0) * 20).astype(int), 0, lab.shape[0] - 1), np.clip(((P[:, 0] - X0) * 20).astype(int), 0, lab.shape[1] - 1)].mean() > 0.5
    for st, nw in zip(R["streets"], new):
        assert st["c"] == nw["c"]; n = len(st["l"]); st["l"] = [l for l in st["l"] if not there(l)]
        print("%s, class %d: %d taken out, %d put in" % (name, st["c"], n - len(st["l"]), len(nw["l"]))); st["l"] += nw["l"]
    json.dump(R, open(f + ".tmp", "w"), separators=(",", ":")); os.replace(f + ".tmp", f)

def main():
    t0 = time.time(); rng = np.random.default_rng(5)
    city, cost, riv, slope = ground()
    W = json.load(open(os.path.join(DATA, "shinkeisei-wards.json"), encoding="utf-8"))
    wards = W["wards"]; yy, xx = np.where(city)
    def cell(x, y):
        j = int(np.argmin((xx - (x - X0) * K) ** 2 + (yy - (y - Y0) * K) ** 2)); return (yy[j], xx[j])
    at = [cell(w["x"], w["y"]) for w in wards]
    lab = np.load(os.path.join(WORK, "shinkeisei_wards_placed.npy")); H20, W20 = lab.shape    # 20 per px: the wards, 0 off the city
    def on20(a, x, y): return a[np.clip(((y - Y0) * 20).astype(int), 0, H20 - 1), np.clip(((x - X0) * 20).astype(int), 0, W20 - 1)]
    def on8(a, x, y): return a[np.clip(((y - Y0) * K).astype(int), 0, a.shape[0] - 1), np.clip(((x - X0) * K).astype(int), 0, a.shape[1] - 1)]
    on_land = lambda x, y: on20(lab, x, y) > 0

    # --- 0 expressways ---
    cbd = [i for i, w in enumerate(wards) if w.get("type") == "central-business"]
    hx = np.mean([wards[i]["x"] for i in cbd]); hy = np.mean([wards[i]["y"] for i in cbd]); hub = cbd[0]
    dist = lambda i: math.hypot(wards[i]["x"] - hx, wards[i]["y"] - hy)
    ang = lambda i: math.atan2(wards[i]["y"] - hy, wards[i]["x"] - hx)
    subs = [i for i, w in enumerate(wards) if w.get("type") == "commercial-core" and dist(i) > 4]
    far = []
    for k in range(FAR):
        lo = -math.pi + 2 * math.pi * k / FAR; hi = lo + 2 * math.pi / FAR
        cand = [i for i in range(len(wards)) if lo <= ang(i) < hi and dist(i) > 12]
        if cand and max(cand, key=dist) not in subs: far.append(max(cand, key=dist))
    pairs = [(at[hub], at[i], 0, 0) for i in subs + far]
    ring = sorted(subs, key=ang)
    done = {frozenset((ring[k], ring[(k + 1) % len(ring)])) for k in range(len(ring))} if len(ring) > 2 else set()
    pairs += [(at[a], at[b], 0, 1) for a, b in (tuple(e) for e in done)]
    outer = subs + far; xy = np.array([[wards[i]["x"], wards[i]["y"]] for i in outer]); mesh = set()
    for tri in Delaunay(xy).simplices:
        for u, v in ((0, 1), (1, 2), (0, 2)):
            a, b = outer[tri[u]], outer[tri[v]]; e = frozenset((a, b))
            if e in done or e in mesh: continue
            p0, p1 = np.array([wards[a]["x"], wards[a]["y"]]), np.array([wards[b]["x"], wards[b]["y"]])
            if np.hypot(*(p1 - p0)) > MESH: continue
            line = p0 + np.linspace(0, 1, 200)[:, None] * (p1 - p0)
            if on_land(line[:, 0], line[:, 1]).mean() < 0.8: continue                  # across the bay or the sea: no
            mesh.add(e)
    pairs += [(at[a], at[b], 0, 1) for a, b in (tuple(e) for e in mesh)]
    gy, gx = np.mgrid[:city.shape[0], :city.shape[1]]
    avoid = 1 + 8 * np.clip(2 - np.hypot(X0 + gx / K - hx, Y0 + gy / K - hy) / RING_OUT, 0, 1)

    # --- 1 national routes: from kilometre zero out to the farthest ground in each direction ---
    ox, oy = ORIGIN; origin = cell(ox, oy)
    cx, cy = X0 + (xx + 0.5) / K, Y0 + (yy + 0.5) / K; ca = np.arctan2(cy - oy, cx - ox); cd = np.hypot(cx - ox, cy - oy)
    nat = 0
    for k in range(NATIONAL):
        a0 = -math.pi + 2 * math.pi * k / NATIONAL; m = ((ca - a0) % (2 * math.pi) < 2 * math.pi / NATIONAL) & (cd > 6)
        if m.any(): j = int(np.flatnonzero(m)[np.argmax(cd[m])]); pairs.append((origin, (yy[j], xx[j]), 1, 0)); nat += 1
    print("expressways: %d spokes (%d sub-centres, %d far ends), %d ring links, %d links between outer points; %d national routes" % (len(subs + far), len(subs), len(far), len(done), len(mesh), nat))
    yy, xx, paths, cls = route_all(city, cost, pairs, avoid)
    # and the coastal one, end to end, held to the shore
    import glob
    z = np.load(sorted(glob.glob(os.path.join(WORK, "shinkeisei_fixed_20_*.npz")))[-1])
    sea = ndi.zoom(z["sea"].astype(np.float32), K / 20, order=1)[:city.shape[0], :city.shape[1]] > 0.5
    shore = city & ndi.binary_dilation(sea, iterations=2); sy, sx = np.where(shore)
    w_, e_ = int(np.argmin(sx)), int(np.argmax(sx))
    near = ndi.distance_transform_edt(~sea) / K
    _, _, cp, ccls = route_all(city, cost * (1 + 6 * np.clip(near / 1.0, 0, 1) ** 2), [((sy[w_], sx[w_]), (sy[e_], sx[e_]), 1, 0)], cls0=cls)      # joining the national routes laid already
    lines = network(paths + cp, np.minimum(cls, ccls))
    roads = []
    for l, c in lines:
        p = np.c_[X0 + (xx[l] + 0.5) / K, Y0 + (yy[l] + 0.5) / K]
        roads.append(dict(c=c, p=[round(float(v), 3) for v in smooth(thin(p, 0.22), 3).ravel()]))   # one smoothing, so pairs stay parallel

    # --- 2 prefectural roads and 3 local streets: points by how built up, joined into irregular blocks ---
    from shinkeisei_ground import density
    d20, _ = density(20); d20 = d20[:H20, :W20]
    slope20 = ndi.zoom(slope, 20 / K, order=1)[:H20, :W20]
    land20 = lab > 0
    def spacing(spec, steep):
        dense, thinnest, floor = spec; t = np.clip((d20 - floor) / 0.6, 0, 1)
        sp = thinnest + (dense - thinnest) * t
        return np.where(land20 & (d20 >= floor) & (slope20 < steep), sp, np.inf) if floor > 0 else np.where(land20 & (slope20 < steep), sp, np.inf)
    def check(steep, bridges):
        def ok(A, B):
            t = np.linspace(0, 1, 9)[None, :, None]; P = A[:, None] + (B - A)[:, None] * t
            x, y = P[..., 0], P[..., 1]
            good = on_land(x, y).all(1) & (on8(slope, x, y).max(1) < steep)
            if not bridges: good &= ~on8(riv, x, y).any(1)
            return good
        return ok
    # prefectural roads: the mesh over all the land
    sp2 = spacing(PREF, 2 * STEEP); pts2 = spread(sp2, rng); fin2 = np.where(np.isfinite(sp2), sp2, PREF[1])
    # junctions along the city's edge too, so the parcels reach the shore (else the waterfront had no streets)
    edge = land20 & ~ndi.binary_erosion(land20, iterations=2); ey, ex = np.where(edge)
    ep = np.c_[X0 + (ex + 0.5) / 20, Y0 + (ey + 0.5) / 20]; pick = []
    for i in rng.permutation(len(ep)):
        q = ep[i]; s_ = on20(fin2, q[None, 0], q[None, 1])[0]
        if all((q[0] - u) ** 2 + (q[1] - v) ** 2 > (0.8 * s_) ** 2 for u, v in pick): pick.append(tuple(q))
    near_edge = np.array(pick); far_from = np.min(np.hypot(*(pts2[:, None] - near_edge[None]).transpose(2, 0, 1)), axis=1) > 0.4 * PREF[0]
    pts2 = np.vstack([pts2[far_from], near_edge])
    seg2, dl, kept = blocks(pts2, lambda P: on20(fin2, P[:, 0], P[:, 1]), rng, check(2 * STEEP, True))
    # routed over the ground, so they wind (the user, of straight ones reading as polygons: "Yup"): dear up slopes and
    # over ridges and rivers as the trunk roads are, with an uneven ground of its own so a road wanders a little
    nz = sum(a * ndi.gaussian_filter(rng.standard_normal(city.shape).astype(np.float32), w * K / 2.5) for w, a in ((1.2, 1.0), (0.5, 0.6)))
    pcost = cost * np.exp(0.5 * nz / nz.std())
    idx, n, E = edges(city); yy2, xx2 = np.where(city)
    r = np.concatenate([a for a, b, _ in E]); q = np.concatenate([b for a, b, _ in E]); ln = np.concatenate([np.full(len(a), l) for a, b, l in E])
    c0 = pcost[yy2, xx2]; w = ln * (c0[r] + c0[q]) / 2
    g = sparse.csr_matrix((np.concatenate([w, w]), (np.concatenate([r, q]), np.concatenate([q, r]))), shape=(n, n))
    def near_cell(x, y):
        cy_, cx_ = int(np.clip((y - Y0) * K, 0, city.shape[0] - 1)), int(np.clip((x - X0) * K, 0, city.shape[1] - 1))
        if city[cy_, cx_]: return idx[cy_, cx_]
        j_ = int(np.argmin((xx2 - (x - X0) * K) ** 2 + (yy2 - (y - Y0) * K) ** 2)); return idx[yy2[j_], xx2[j_]]
    ends = {}; ppaths = []
    for x0_, y0_, x1_, y1_ in seg2:
        a = ends.setdefault((x0_, y0_), near_cell(x0_, y0_)); b = ends.setdefault((x1_, y1_), near_cell(x1_, y1_))
        if a == b: continue
        lim = 6 * K * math.hypot(x1_ - x0_, y1_ - y0_) + 30
        d_, pred = dijkstra(g, indices=a, return_predecessors=True, limit=lim)
        if not np.isfinite(d_[b]): continue
        p_ = [b]
        while p_[-1] != a: p_.append(pred[p_[-1]])
        ppaths.append((p_[::-1], 2, d_[b]))
    pcls = np.full(n, 2)
    for l, c in network(ppaths, pcls):
        p = np.c_[X0 + (xx2[l] + 0.5) / K, Y0 + (yy2[l] + 0.5) / K]
        roads.append(dict(c=2, p=[round(float(v), 3) for v in smooth(thin(p, 0.18), 3).ravel()]))
    km2 = sum(sum(math.hypot(r_["p"][i + 2] - r_["p"][i], r_["p"][i + 3] - r_["p"][i + 1]) for i in range(0, len(r_["p"]) - 2, 2)) for r_ in roads if r_["c"] == 2) * KM
    print("prefectural roads: %d junctions, %d routed of %d, %.0f km" % (len(pts2), len(ppaths), len(seg2), km2))
    streets, _ = fill(roads, city, riv, slope, lab, d20, rng)
    f = os.path.join(DATA, "shinkeisei-roads.json")
    json.dump(dict(roads=roads, streets=streets), open(f + ".tmp", "w"), separators=(",", ":")); os.replace(f + ".tmp", f)
    km = lambda c: sum(sum(math.hypot(r["p"][i + 2] - r["p"][i], r["p"][i + 3] - r["p"][i + 1]) for i in range(0, len(r["p"]) - 2, 2)) for r in roads if r["c"] == c) * KM
    print("expressway %.0f km, national %.0f km | %d KB | %.0f s" % (km(0), km(1), os.path.getsize(f) // 1024, time.time() - t0))

if __name__ == "__main__":
    if sys.argv[1:2] == ["ward"]: ward_streets(*sys.argv[2:4]); sys.exit()      # ward NAME DENSITY_BEFORE.npy
    main()
