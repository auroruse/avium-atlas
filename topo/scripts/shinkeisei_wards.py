"""Shinkeisei's wards drawn on Avium's own ground (the user, 19 Dec 2026: the warped real borders are "stretched as
shit"; "redraw the ward borders into actually realistic ones").

Kept from before: the city's outline (work/shinkeisei_labels.npy, shinkeisei.py fit) and, from the user's old drawing,
each ward's name, place and share of the city's area (workbench/avium-atlas/2026-12-19-shinkeisei/wards-from-old-map.json).
Each ward grows from its centre over a cost of crossing the ground: rivers and ridge crests are dear, and a field of
uneven ground (noise at several sizes) keeps the lines from running straight. Where two wards' fronts meet is the
border. A ward's head start is tuned until its area is its share; centres drift to the middle of their wards.
  shinkeisei_wards.py NAME [rough=0.8] [terrain=1.0] [wobble=0.35] [seed=1]     writes work/shinkeisei_wards_NAME.npy (40 px per px of 6000) and .json
  shinkeisei_wards.py centres     the wards grown from src/data/shinkeisei-centres.json (placed by hand in the app, ?dev, Ward Placer),
                                  no area targets: writes src/data/shinkeisei-wards.json (ward list, borders as shared lines, px of 6000)"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy import ndimage as ndi, sparse
from scipy.sparse.csgraph import dijkstra

HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.path.join(HERE, "..", "work")
BENCH = os.path.join(HERE, "..", "..", "..", "..", "workbench", "avium-atlas", "2026-12-19-shinkeisei")
X0, Y0, X1, Y1 = 2340, 635, 2490, 720
name = sys.argv[1] if len(sys.argv) > 1 else "centres"; kv = dict(a.split("=") for a in sys.argv[2:])
ROUGH = float(kv.get("rough", 1.1)); TERRAIN = float(kv.get("terrain", 1.0)); SEED = int(kv.get("seed", 1))
WOBBLE = float(kv.get("wobble", 0.35))                       # px of 6000 the largest bend shifts a line
FLOOR, POWER = 0.0016, 0.85                                  # no ward under about 15 km2; the drawing's size range drawn in a little

def fbm(shape, k, rng):
    """uneven ground: smooth noise at several sizes (px of 6000), unit variance"""
    f = np.zeros(shape, np.float32)
    for wave, amp in ((8, 1.0), (4, 0.8), (2, 0.6), (1, 0.45), (0.5, 0.3)):
        n = ndi.gaussian_filter(rng.standard_normal(shape).astype(np.float32), wave * k / 2.5); f += amp * n / n.std()
    return f / f.std()

def ground(k, rng):
    lab = np.load(os.path.join(WORK, "shinkeisei_labels.npy"))[::40 // k, ::40 // k]
    mu = json.load(open(os.path.join(WORK, "shinkeisei_muni.json"), encoding="utf-8"))
    city = np.array([False] + [m["inside"] for m in mu])[lab]
    h = np.load(os.path.join(WORK, "height.npy"), mmap_mode="r")[Y0 * 2:Y1 * 2, X0 * 2:X1 * 2].astype(np.float32)
    h = ndi.zoom(h, k / 2, order=3)[:city.shape[0], :city.shape[1]]
    ridge = np.clip(h - ndi.gaussian_filter(h, 2.5 * k), 0, None); ridge = np.clip(ridge / 60, 0, 3)       # crests stand over their surroundings
    riv = np.load(os.path.join(WORK, "shinkeisei_rivers.npy")); riv = ndi.zoom(riv.astype(np.float32), k / 2, order=1)[:city.shape[0], :city.shape[1]] > 0.35
    cost = np.exp(ROUGH * fbm(city.shape, k, rng)) * (1 + TERRAIN * ridge) * np.where(riv, 1 + 6 * TERRAIN, 1)
    return city, cost.astype(np.float64)

def graph(city, cost, k):
    idx = -np.ones(city.shape, np.int64); n = int(city.sum()); idx[city] = np.arange(n); r, c, w = [], [], []
    for dy, dx, ln in ((0, 1, 1), (1, 0, 1), (1, 1, 2 ** 0.5), (1, -1, 2 ** 0.5)):
        a = idx[max(0, -dy):city.shape[0] - max(0, dy), max(0, -dx):city.shape[1] - max(0, dx)]
        b = idx[max(0, dy):, max(0, dx):city.shape[1] + min(0, dx)] if dx >= 0 else idx[dy:, :dx]
        ca = cost[max(0, -dy):city.shape[0] - max(0, dy), max(0, -dx):city.shape[1] - max(0, dx)]
        cb = cost[max(0, dy):, max(0, dx):city.shape[1] + min(0, dx)] if dx >= 0 else cost[dy:, :dx]
        if dx < 0: a = idx[:city.shape[0] - dy, -dx:]; ca = cost[:city.shape[0] - dy, -dx:]
        m = (a >= 0) & (b >= 0); r.append(a[m]); c.append(b[m]); w.append(ln * (ca[m] + cb[m]) / 2 / k)
    return idx, n, np.concatenate(r), np.concatenate(c), np.concatenate(w)

def grow(n, r, c, w, seeds, head):
    """every cell to the ward whose front reaches it first; head = a ward's head start (cost units)"""
    off = head.max() - head + 1e-6; s = len(seeds)
    R = np.concatenate([r, c, np.full(s, n)]); C = np.concatenate([c, r, seeds]); Wt = np.concatenate([w, w, off])
    g = sparse.csr_matrix((Wt, (R, C)), shape=(n + 1, n + 1))
    d, pred = dijkstra(g, directed=True, indices=n, return_predecessors=True)
    p = pred.copy(); p[n] = n; own = -np.ones(n + 1, np.int64); own[seeds] = np.arange(s)
    p[seeds] = seeds
    for _ in range(40):
        q = p[p]
        if (q == p).all(): break
        p = q
    return own[p[:n]]

def run(k, seeds_xy, share, head=None, rounds=120, rng=None, drift=True):
    city, cost = ground(k, rng); idx, n, r, c, w = graph(city, cost, k); yy, xx = np.where(city)
    def cell(x, y):                                             # the city cell nearest a map position
        j = np.argmin((xx - (x - X0) * k) ** 2 + (yy - (y - Y0) * k) ** 2); return j
    seeds = np.array([cell(x, y) for x, y in seeds_xy]); s = len(seeds)
    for i in range(s):                                         # two centres on one cell: step the later one aside
        while (seeds[:i] == seeds[i]).any(): seeds[i] = (seeds[i] + 1) % n
    target = share / share.sum() * n; head = np.zeros(s) if head is None else head.copy(); cmid = float(np.median(cost[city]))
    for it in range(rounds):
        own = grow(n, r, c, w, seeds, head); area = np.bincount(own, minlength=s).astype(float)
        if it == rounds - 1: break
        head += (0.5 if it < rounds * 0.6 else 0.25) * cmid * (np.sqrt(target / np.pi) - np.sqrt(area / np.pi)) / k      # by the gap between the ward's radius and the one it should have
        if drift and it % 2 == 1 and it < rounds * 0.75:
            for i in range(s):
                m = own == i
                if m.sum() < 2: continue
                cx, cy = xx[m].mean(), yy[m].mean(); j = np.where(m)[0][np.argmin((xx[m] - cx) ** 2 + (yy[m] - cy) ** 2)]
                sx, sy = xx[seeds[i]], yy[seeds[i]]; tx, ty = sx + 0.5 * (xx[j] - sx), sy + 0.5 * (yy[j] - sy)
                seeds[i] = np.where(m)[0][np.argmin((xx[m] - tx) ** 2 + (yy[m] - ty) ** 2)]
    err = np.abs(area - target) / target
    print("K %d: %d cells, area off by median %.0f%% worst %.0f%% | smallest ward %.1f km2, largest %.0f km2" % (k, n, 100 * np.median(err), 100 * err.max(), area.min() / k / k * 5.556, area.max() / k / k * 5.556))
    out = np.zeros(city.shape, np.int16); out[yy, xx] = own + 1
    return out, np.stack([X0 + xx[seeds] / k, Y0 + yy[seeds] / k], 1), head

def place(wards, core):
    """a ward's place on the map: its place on the old drawing carried into the outline (x, y of the list), then moved
    so the drawing's dense middle sits on the city's marker; the move fades with distance from that middle"""
    MX, MY, FADE = 2431.0, 681.0, 16.0; xy = np.array([[w["x"], w["y"]] for w in wards], float)
    g = np.exp(-((xy[:, 0] - core[0]) ** 2 + (xy[:, 1] - core[1]) ** 2) / (2 * FADE ** 2))
    g *= 1 / (1 + np.exp(-(xy[:, 1] - (core[1] - 4)) / 1.5))        # only on the bay's south shore: wards on the lobe north-east of the bay stay there
    xy[:, 0] += g * (MX - core[0]); xy[:, 1] += g * (MY - core[1]); return xy

def wobble(lab, k, rng, amp):
    """the lines' small-scale character: the ward map read through an uneven shift (px of 6000 at several sizes), so
    every border bends the same hand-drawn way and none crosses another; the city's outline stays where it is"""
    h, w = lab.shape; yy, xx = np.mgrid[:h, :w].astype(np.float32)
    for wave, a in ((3.0, 1.0), (1.2, 0.5), (0.5, 0.25), (0.2, 0.12)):
        for arr in (yy, xx):
            n = ndi.gaussian_filter(rng.standard_normal((h, w)).astype(np.float32), wave * k / 2.5); arr += amp * a * k * n / n.std()
    yi = np.clip(np.round(yy).astype(int), 0, h - 1); xi = np.clip(np.round(xx).astype(int), 0, w - 1); out = lab[yi, xi]
    city = lab > 0; hole = city & (out == 0)
    if hole.any():
        _, (iy, ix) = ndi.distance_transform_edt(out == 0, return_indices=True); out[hole] = out[iy[hole], ix[hole]]
    out[~city] = 0
    # a ward keeps one piece: crumbs the shift tore off join the ward around them
    for i in np.unique(out[out > 0]):
        cc, n = ndi.label(out == i)
        if n > 1:
            sz = ndi.sum(out == i, cc, range(1, n + 1)); out[(cc > 0) & (cc != 1 + int(np.argmax(sz)))] = -1
    if (out == -1).any():
        _, (iy, ix) = ndi.distance_transform_edt(out == -1, return_indices=True); m = out == -1; out[m] = out[iy[m], ix[m]]
    return out

# ---- wards from centres placed by hand (the user, 19 Dec 2026: "I can place the ward centers by hand"; line character B)

DATA = os.path.join(HERE, "..", "..", "src", "data"); KC = 20; EASE = 2.0; NEAR = 1.2
# the lines' variety (centres mode): BAR, how dear the drawn-out barriers are that borders settle along (0 none);
# COR, how cheap the corridors a ward runs out along (1 none); CALM, how much the bending differs from place to place
# (0 the same everywhere); JOG, px of 6000 of square-cornered steps
# The user, 20 Dec 2026, of B (rough 0.8, no barriers) on all 144 wards: "too uniform and... not natural enough"; of the four shown: "D looks the best to me".
BAR = float(kv.get("bar", 5)); COR = float(kv.get("cor", 0.45)); CALM = float(kv.get("calm", 0.7)); JOG = float(kv.get("jog", 0)); OUT = kv.get("out"); CEN = kv.get("centres")

def noise(shape, wave, rng):
    """smooth noise of one size (wave, in cells), made small and stretched: quick at any size"""
    step = max(1, int(wave / 4)); small = (shape[0] // step + 3, shape[1] // step + 3)
    n = ndi.gaussian_filter(rng.standard_normal(small).astype(np.float32), wave / step / 2.5)
    n = ndi.zoom(n, step, order=1)[:shape[0], :shape[1]]; return n / n.std()

def fixed(k):
    """what does not change between regrows (the ground's cost, the lines' shift): made once, kept in work/"""
    f = os.path.join(WORK, "shinkeisei_fixed_%d_%s.npz" % (k, "_".join(str(v) for v in (ROUGH, WOBBLE, BAR, COR, CALM, JOG))))
    if os.path.exists(f) and os.path.getmtime(f) > max(os.path.getmtime(os.path.abspath(__file__)), os.path.getmtime(os.path.join(WORK, "shinkeisei_labels.npy"))):
        z = np.load(f); return z["city"], z["cost"], z["sy"], z["sx"], z["sea"], z["mod"]
    rng = np.random.default_rng(1); lab = np.load(os.path.join(WORK, "shinkeisei_labels.npy"))[::40 // k, ::40 // k]
    mu = json.load(open(os.path.join(WORK, "shinkeisei_muni.json"), encoding="utf-8")); city = np.array([False] + [m["inside"] for m in mu])[lab]
    h = np.load(os.path.join(WORK, "height.npy"), mmap_mode="r")[Y0 * 2:Y1 * 2, X0 * 2:X1 * 2].astype(np.float32)
    h = ndi.zoom(h, k / 2, order=3)[:city.shape[0], :city.shape[1]]
    ridge = np.clip((h - ndi.gaussian_filter(h, 2.5 * k)) / 60, 0, 3)
    riv = ndi.zoom(np.load(os.path.join(WORK, "shinkeisei_rivers.npy")).astype(np.float32), k / 2, order=1)[:city.shape[0], :city.shape[1]] > 0.35
    f5 = sum(a * noise(city.shape, w * k, rng) for w, a in ((8, 1.0), (4, 0.8), (2, 0.6), (1, 0.45), (0.5, 0.3))); f5 /= f5.std()
    cost = (np.exp(ROUGH * f5) * (1 + ridge) * np.where(riv, 7.0, 1.0)).astype(np.float32); mod = np.ones(city.shape, np.float32)
    if BAR: g = noise(city.shape, 3.0 * k, rng) + 0.5 * noise(city.shape, 1.2 * k, rng); mod *= 1 + BAR * np.exp(-(g / 0.12) ** 2)
    if COR < 1: g = noise(city.shape, 4.0 * k, rng) + 0.5 * noise(city.shape, 1.5 * k, rng); mod *= 1 - (1 - COR) * np.exp(-(g / 0.10) ** 2)
    sy = np.zeros(city.shape, np.float32); sx = np.zeros(city.shape, np.float32)
    for w, a in ((3.0, 1.0), (1.2, 0.5), (0.5, 0.25), (0.2, 0.12)):
        sy += WOBBLE * a * k * noise(city.shape, w * k, rng); sx += WOBBLE * a * k * noise(city.shape, w * k, rng)
    if CALM: m = np.exp(CALM * noise(city.shape, 6.0 * k, rng)); m /= m.mean(); sy *= m; sx *= m
    if JOG:
        b = int(0.7 * k); sh = (city.shape[0] // b + 1, city.shape[1] // b + 1)
        for a in (sy, sx): a += JOG * k * np.kron(rng.standard_normal(sh).astype(np.float32), np.ones((b, b), np.float32))[:city.shape[0], :city.shape[1]]
    # the sea, by the same coast the outline was cut at (shinkeisei.py fit): the city's edge along it is a shore, not a border
    land = np.load(os.path.join(WORK, "land12k.npy"), mmap_mode="r")[Y0 * 2:Y1 * 2, X0 * 2:X1 * 2].astype(np.float32)
    sea = ~(ndi.zoom(land, 20, order=1) > 0.5)[::40 // k, ::40 // k][:city.shape[0], :city.shape[1]] & ~city
    sea = ndi.binary_opening(sea, iterations=2) | (sea & ~ndi.binary_dilation(city, iterations=3))      # a speck of sea on the landward edge is no shore
    cc, nn = ndi.label(~city & ~sea); small = np.flatnonzero(ndi.sum(~city & ~sea, cc, range(1, nn + 1)) < k * k) + 1
    sea |= np.isin(cc, small)                                                                           # nor is a crumb of land on the shore a neighbour
    np.savez(f, city=city, cost=cost, sy=sy, sx=sx, sea=sea, mod=mod); return city, cost, sy, sx, sea, mod

def simplify(p, tol):
    """Douglas-Peucker, ends kept"""
    keep = np.zeros(len(p), bool); keep[[0, -1]] = True; stack = [(0, len(p) - 1)]
    while stack:
        i, j = stack.pop()
        if j - i < 2: continue
        d = p[j] - p[i]; n = np.hypot(*d); q = p[i + 1:j] - p[i]
        dist = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / n if n > 0 else np.hypot(q[:, 0], q[:, 1])
        m = int(np.argmax(dist))
        if dist[m] > tol: keep[i + 1 + m] = True; stack += [(i, i + 1 + m), (i + 1 + m, j)]
    return p[keep]

def arcs(L):
    """the borders as lines, each shared by the two wards it parts (0 = outside the city): [(a, b, points in cells)]"""
    h, w = L.shape; P = np.zeros((h + 2, w + 2), L.dtype); P[1:-1, 1:-1] = L; W1 = w + 2
    ys, xs = np.where(P[:-1, :] != P[1:, :]); eh = (ys + 1) * W1 + xs; ah, bh = P[ys, xs], P[ys + 1, xs]             # edge along x under row ys
    yv, xv = np.where(P[:, :-1] != P[:, 1:]); ev = yv * W1 + xv + 1; av, bv = P[yv, xv], P[yv, xv + 1]             # edge along y right of column xv
    U = np.concatenate([eh, ev]); V = np.concatenate([eh + 1, ev + W1]); A = np.concatenate([ah, av]); B = np.concatenate([bh, bv])
    pair = np.minimum(A, B).astype(np.int64) * 100000 + np.maximum(A, B); nb = {}
    for i, (u, v) in enumerate(zip(U.tolist(), V.tolist())): nb.setdefault(u, []).append(i); nb.setdefault(v, []).append(i)
    def junction(n): e = nb[n]; return len(e) != 2 or pair[e[0]] != pair[e[1]]
    used = np.zeros(len(U), bool); out = []
    def walk(n, e):
        pts = [n]
        while True:
            used[e] = True; n = int(V[e]) if int(U[e]) == n else int(U[e]); pts.append(n)
            if junction(n): break
            e2 = [x for x in nb[n] if not used[x]]
            if not e2: break
            e = e2[0]
        return pts, e
    for n in nb:
        if junction(n):
            for e in nb[n]:
                if not used[e]: pts, e1 = walk(n, e); out.append((int(pair[e1]), pts))
    for e in range(len(U)):                                                # rings with no junction on them
        if not used[e]: pts, e1 = walk(int(U[e]), e); out.append((int(pair[e1]), pts))
    res = []
    for pr, pts in out:
        p = np.array([[n % W1 - 1, n // W1 - 1] for n in pts], np.float64)
        if len(p) > 2: p = np.concatenate([p[:1], (p[:-1] + p[1:]) / 2, p[-1:]])     # through the middles of the steps: no staircase
        res.append((pr // 100000, pr % 100000, simplify(p, 0.4)))
    return res

def lines(L, sea, k):
    """arcs() for the file: a 0 = the city's edge on other land, a -1 = its shore; the coast beyond the city is left out"""
    S = int(L.max()) + 1; M = L.copy(); M[sea & (L == 0)] = S
    return [dict(a=-1 if b == S else int(a), b=int(a if b == S else b), p=np.round(np.stack([X0 + p[:, 0] / k, Y0 + p[:, 1] / k], 1), 3).ravel().tolist())
            for a, b, p in arcs(M) if not (a == 0 and b == S)]

WATERS = 6.0                                                     # px of 6000 (about 14 km): how far out the city's waters reach

def waters(city, sea, k):
    """The city's boundary carried out over the water (the user, 20 Dec 2026: "Have Shinkeisei's outline extend into
    the ocean albeit dashed"): its waters are the sea nearer its shore than anyone else's (a median line where it meets
    a neighbour's, starting where the land border meets the coast), out to WATERS. -> [flat x, y, ... lists], the
    limit over the water only"""
    land = ~sea
    dist, (iy, ix) = ndi.distance_transform_edt(~land, return_indices=True)
    ours = city[iy, ix]                                               # the nearest shore is the city's
    reach = ndi.gaussian_filter((dist <= WATERS * k).astype(np.float32), 1.2 * k) > 0.5   # the outer limit smoothed
    M = sea & ours & reach
    out = []
    for a, b, p in arcs((city | M).astype(np.int32)):
        cy_, cx_ = np.clip(np.round(p[:, 1]).astype(int), 0, city.shape[0] - 1), np.clip(np.round(p[:, 0]).astype(int), 0, city.shape[1] - 1)
        wet = sea[cy_, cx_] & ~ndi.binary_erosion(land, iterations=1)[cy_, cx_]
        run = []; last_dry = None
        for q, w_ in zip(p, wet):
            if not w_:
                if run: run.append(q); out.append(np.array(run)) if len(run) > 1 else None   # it runs onto the shore
                run = []; last_dry = q
            else:
                if not run and last_dry is not None: run.append(last_dry)                    # and off it
                run.append(q)
        if len(run) > 1: out.append(np.array(run))
    return [np.round(np.stack([X0 + r[:, 0] / k, Y0 + r[:, 1] / k], 1), 3).ravel().tolist() for r in out]

def from_centres():
    import time; t0 = time.time(); k = KC
    cen = json.load(open(CEN or os.path.join(DATA, "shinkeisei-centres.json"), encoding="utf-8")); city, cost, sy, sx, sea, mod = fixed(k)
    f = OUT or os.path.join(DATA, "shinkeisei-wards.json")
    if not cen:                                                          # nothing placed yet: the city's outline alone
        borders = lines(city.astype(np.int32), sea, k)
        json.dump(dict(wards=[], borders=borders), open(f + ".tmp", "w", encoding="utf-8"), separators=(",", ":")); os.replace(f + ".tmp", f)
        print("no wards placed: the outline alone, %d lines | %.1f s" % (len(borders), time.time() - t0)); return
    yy, xx = np.where(city); n = len(yy); seeds = []
    for q in cen:
        j = int(np.argmin((xx - (q["x"] - X0) * k) ** 2 + (yy - (q["y"] - Y0) * k) ** 2))
        while j in seeds: j = (j + 1) % n
        seeds.append(j)
    # barriers and corridors count for nothing at a centre and in full from NEAR px away: no ward is walled into a sliver
    at = np.ones(city.shape, bool); at[yy[seeds], xx[seeds]] = False; near = np.clip(ndi.distance_transform_edt(at) / (NEAR * k), 0, 1)
    idx, n, r, c, w = graph(city, cost.astype(np.float64) * mod.astype(np.float64) ** near, k)
    own = grow(n, r, c, w, np.array(seeds), np.zeros(len(seeds))); lab = np.zeros(city.shape, np.int32); lab[yy, xx] = own + 1
    # the lines' character: the ward map read through the kept shift; the outline stays, a ward keeps one piece
    gy, gx = np.mgrid[:city.shape[0], :city.shape[1]]
    # the shift fades to nothing at a centre and is whole from EASE px of 6000 away: a centre always stands in its own
    # ward, and where centres are packed close the lines bend less than out where the wards are wide
    at = np.ones(city.shape, bool); at[yy[seeds], xx[seeds]] = False; ease = np.clip(ndi.distance_transform_edt(at) / (EASE * k), 0, 1)
    out = lab[np.clip(np.round(gy + sy * ease).astype(int), 0, city.shape[0] - 1), np.clip(np.round(gx + sx * ease).astype(int), 0, city.shape[1] - 1)]
    out[~city] = 0; out[city & (out == 0)] = -1
    for i in range(1, len(seeds) + 1):
        m = out == i
        if not m.any(): continue
        cc, nn = ndi.label(m)
        if nn > 1:
            home = cc[yy[seeds[i - 1]], xx[seeds[i - 1]]] or 1 + int(np.argmax(ndi.sum(m, cc, range(1, nn + 1)))); out[m & (cc != home)] = -1
    if (out == -1).any():
        _, (iy, ix) = ndi.distance_transform_edt(out <= 0, return_indices=True); m = out == -1; out[m] = out[iy[m], ix[m]]; out[~city] = 0
    inner = np.ones(out.shape, bool); inner[:-1] &= out[:-1] == out[1:]; inner[1:] &= out[1:] == out[:-1]; inner[:, :-1] &= out[:, :-1] == out[:, 1:]; inner[:, 1:] &= out[:, 1:] == out[:, :-1]
    depth = ndi.distance_transform_edt(inner); ids = list(range(1, len(seeds) + 1)); area = np.bincount(out.ravel(), minlength=len(seeds) + 1)
    pos = ndi.maximum_position(depth, out, ids); km = (20003.93 / (6000 * 2 ** 0.5) / k) ** 2
    wards = [dict(name=q["name"], x=q["x"], y=q["y"], lx=round(X0 + (pos[i][1] + 0.5) / k, 2), ly=round(Y0 + (pos[i][0] + 0.5) / k, 2), km2=round(float(area[i + 1] * km), 1)) for i, q in enumerate(cen)]
    # the ward panel's own figures: native script and type as placed, people from the built-up ground (shinkeisei_ground.py)
    from shinkeisei_ground import population
    total = next(c["population"] for c in json.load(open(os.path.join(DATA, "cities.json"), encoding="utf-8")) if c["name"] == "Shinkeisei" and c["nation"] == "Nichirin")
    for w, q, p in zip(wards, cen, population(out, [q.get("type") for q in cen], total)):
        for key in ("native", "kana", "type", "real"):
            if q.get(key): w[key] = q[key]
        w["pop"] = p
    borders = lines(out, sea, k)
    # the water limit starts where the land border meets the coast: an end of it within 1.2 px of a land border's
    # end is joined to it (the run is cut a cell short of the shore)
    wl = waters(city, sea, k)
    ends = np.array([q for b_ in borders if b_["a"] == 0 for q in (b_["p"][:2], b_["p"][-2:])]) if borders else np.zeros((0, 2))
    for r in wl:
        for at in (0, -1):
            e = np.array(r[:2] if at == 0 else r[-2:])
            if not len(ends): break
            d_ = np.hypot(*(ends - e).T); i_ = int(np.argmin(d_))
            if d_[i_] < 1.2:
                if at == 0: r[:0] = list(ends[i_])
                else: r.extend(list(ends[i_]))
    json.dump(dict(wards=wards, borders=borders, waters=wl), open(f + ".tmp", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":")); os.replace(f + ".tmp", f)
    if not OUT: np.save(os.path.join(WORK, "shinkeisei_wards_placed.npy"), out.astype(np.int16))
    a = area[1:] * km; print("%d wards, %d border lines, %d points | smallest %.1f km2 (%s), largest %.0f | %.1f s" % (len(wards), len(borders), sum(len(b["p"]) // 2 for b in borders), a.min(), cen[int(a.argmin())]["name"], a.max(), time.time() - t0))

if __name__ == "__main__":
    if name == "centres": from_centres(); sys.exit()
    src = json.load(open(os.path.join(BENCH, "wards-from-old-map.json"), encoding="utf-8")); wards = src["wards"]
    xy = place(wards, src["core"]); share = np.array([w["share"] for w in wards]); share = np.maximum(share / share.sum(), FLOOR) ** POWER
    _, xy8, head = run(8, xy, share, rounds=220, rng=np.random.default_rng(SEED))
    out, xy20, _ = run(20, xy8, share, head=head, rounds=14, rng=np.random.default_rng(SEED), drift=False)
    out = wobble(np.repeat(np.repeat(out, 2, 0), 2, 1), 40, np.random.default_rng(SEED + 7), WOBBLE)
    np.save(os.path.join(WORK, "shinkeisei_wards_%s.npy" % name), out)
    a = np.bincount(out[out > 0], minlength=len(wards) + 1)[1:] / 1600 * 5.556
    print("after the wobble: smallest %.1f km2, median %.0f, largest %.0f" % (a.min(), np.median(a), a.max()))
    json.dump(dict(names=[w["name"] for w in wards], centres=np.round(xy20, 2).tolist(), km2=np.round(a, 1).tolist(), rough=ROUGH, terrain=TERRAIN, wobble=WOBBLE, seed=SEED), open(os.path.join(WORK, "shinkeisei_wards_%s.json" % name), "w", encoding="utf-8"), ensure_ascii=False)
