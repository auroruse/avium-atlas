"""Shinkeisei's built-up ground, drawn from its wards (the user, 20 Dec 2026: the city "is still kind of just in the
wilderness" and "looks out of place on satellite"; the real ground under it "doesn't match our topography"; of ground
drawn from the wards instead: "Sure, try that.").

How built-up a place is follows the wards placed by hand (work/shinkeisei_wards_placed.npy, shinkeisei_wards.py), each
as settled as its real-world parallel (ward_built, from shinkeisei_settlement.py; it went by ward size until 20 Dec 2026),
the steps between wards blurred out and broken up so no ward's shape shows. Hills and
rivers stay as they are. The colour is the real built-up plain's, read off the Satellite build from before real cities
were painted out (work/hybrid.before_urban.png), laid under the ground's own shading so the relief still reads.
The user, of the crop (workbench/avium-atlas/2026-12-19-shinkeisei/built-up-ground-from-wards-crop.png): "Yeah that
looks good. Put it in."
  shinkeisei_ground.py apply       lays it into layers/hybrid.png (the window 2340,635-2490,720 at 4 px per px of 6000)
                                   and writes src/assets/shinkeisei-ground.png, the same footprint for the Terrain map
                                   (city.ts). The window as it was before is kept in work/shinkeisei_ground_under.npy and
                                   laid from every time, so running it again after the wards change does not lay ground on
                                   ground. hybrid.py calls after_build() when it has written a new hybrid.png. Then
                                   `node scripts/tile.mjs hybrid`.
  shinkeisei_ground.py preview CUR.npy OUT.npy     the same on a crop of the Satellite; no layer is touched"""
import sys, os, json, math
import numpy as np
from scipy import ndimage as ndi
HERE = os.path.dirname(os.path.abspath(__file__)); WORK = os.path.join(HERE, "..", "work")
X0, Y0, X1, Y1 = 2340, 635, 2490, 720; KW = 20        # the wards' grid, cells per px of 6000
KM = (20003.93 / (6000 * 2 ** 0.5)) ** 2              # km2 per px2 of 6000
CORE, GRAIN = 0.92, 0.55                              # how much of the ground the densest fabric covers; how broken its edge is

def noise(shape, wave, rng):
    step = max(1, int(wave / 4)); small = (shape[0] // step + 3, shape[1] // step + 3)
    n = ndi.zoom(ndi.gaussian_filter(rng.standard_normal(small).astype(np.float32), max(0.6, wave / step / 2.5)), step, order=1)[:shape[0], :shape[1]]
    return n / n.std()

# How built up a ward is, from how settled its real-world parallel is (shinkeisei_settlement.py writes "real", people
# per km2, on each ward; the user, 20 Dec 2026: "do it by parallel"). Until then it went by the ward's size alone, so
# Taira, whose wards were placed large, came out as countryside. Real density on a log scale between SETTLE (none)
# and BUILT (all); a business district is all buildings whoever sleeps there, a port nearly so.
SETTLE, BUILT = 250.0, 12000.0
FLOOR = {"central-business": 0.95, "commercial-core": 0.95, "port-industrial": 0.75}

def ward_built():
    cen = json.load(open(os.path.join(HERE, "..", "..", "src", "data", "shinkeisei-centres.json"), encoding="utf-8"))
    out = []
    for c in cen:
        r = c.get("real")
        b = float(np.clip(np.log(max(r, 1) / SETTLE) / np.log(BUILT / SETTLE), 0, 1)) if r else 0.5
        out.append(max(b, FLOOR.get(c.get("type"), 0.0)))
    return np.array(out, np.float32)

def density(k, lab=None):
    """built-up share of the ground, 0..1, on a grid of k cells per px of 6000 (lab: the wards at KW per px, else the
    last ones placed)"""
    if lab is None: lab = np.load(os.path.join(WORK, "shinkeisei_wards_placed.npy"))
    lab = np.maximum(lab.astype(np.int32), 0); f = KW // k
    d = np.r_[0.0, ward_built()][np.clip(lab, 0, None)]                               # per ward, by its parallel
    city = lab > 0
    d = ndi.gaussian_filter(d, 1.6 * KW) / np.maximum(ndi.gaussian_filter(city.astype(np.float32), 1.6 * KW), 0.35)   # the steps between wards gone
    d = (d * city)[f // 2::f, f // 2::f]; city = city[f // 2::f, f // 2::f]
    rng = np.random.default_rng(7)
    # broken up: the fabric thins in patches, at several sizes, more so where it is thin already
    n = sum(a * noise(d.shape, w * k, rng) for w, a in ((2.5, 0.6), (1.0, 0.7), (0.4, 0.6))); n /= n.std()
    d = np.clip(d + GRAIN * (0.25 + 0.75 * (1 - d)) * n * 0.35, 0, 1)
    # hills keep their forest, rivers their water
    h = np.load(os.path.join(WORK, "height.npy"), mmap_mode="r")[Y0 * 2:Y1 * 2, X0 * 2:X1 * 2].astype(np.float32)
    h = ndi.zoom(h, k / 2, order=1)[:d.shape[0], :d.shape[1]]; gy, gx = np.gradient(ndi.gaussian_filter(h, 0.6 * k)); slope = np.hypot(gx, gy) * k   # m per px of 6000
    d *= 1 - np.clip((slope - 90) / 260, 0, 1)
    # it lies in the valleys and on the flats and leaves the rises green: the ground's own grain, not a pattern of mine
    rise = h - ndi.gaussian_filter(h, 1.5 * k); d *= 0.5 + 0.5 * np.clip(0.5 - rise / 50, 0, 1) ** (1.2 - d)
    # it thins out toward the city's edge on land: the edge is a line on a map, not a wall
    import glob
    z = np.load(sorted(glob.glob(os.path.join(WORK, 'shinkeisei_fixed_20_*.npz')))[0]); out = (~z['city'] & ~z['sea'])[f // 2::f, f // 2::f]
    e = np.clip(ndi.distance_transform_edt(~out) / (3.5 * k), 0, 1); d *= e * e * (3 - 2 * e)
    f2 = os.path.join(WORK, "shinkeisei_rivers_alpha.npy")
    if os.path.exists(f2):
        r = np.load(f2).astype(np.float32); r = ndi.zoom(r, (d.shape[0] / r.shape[0], d.shape[1] / r.shape[1]), order=1) > 8; d[r] = 0
    return np.clip(d, 0, 1) * city, slope

# Who lives in each ward: the city's people shared out by built-up ground, weighted by what the ward is (the user,
# 20 Dec 2026: "based on share of city's built-up area. How can we account for business, residental districts, etc.";
# types from the NICHIRIN session, workbench/avium-atlas/2026-12-19-shinkeisei/ward-native-types.tsv). The weights are
# residents per km2 of built-up ground against a commuter town's, after Tokyo's own wards (Chiyoda against Nakano).
WEIGHT = {"central-business": 0.3, "commercial-core": 0.8, "inner-residential": 1.5, "suburban-residential": 1.0,
          "port-industrial": 0.25, "outer-semi-rural": 0.6}

def population(lab, types, total, k=4):
    """people per ward (list, in ward order), summing to total, rounded to the thousand; a ward with no type counts as
    a commuter town"""
    d, _ = density(k, lab); f = KW // k; n = len(types)
    l = np.maximum(lab[f // 2::f, f // 2::f], 0)[:d.shape[0], :d.shape[1]].astype(np.int64)
    built = np.bincount(l.ravel(), weights=d.ravel().astype(np.float64), minlength=n + 1)[1:n + 1]
    w = built * np.array([WEIGHT.get(t, 1.0) for t in types])
    exact = w / w.sum() * total / 1000; base = np.floor(exact).astype(np.int64)
    base[np.argsort(base - exact)[:int(round(total / 1000)) - base.sum()]] += 1      # largest remainders, so the sum holds
    return [int(v) * 1000 for v in base]

# The real plain's colour: the pale ground west of the bay head in the build from before real cities were painted out
# (work/hybrid.before_urban.png, px 300-330 x 150-175 of the window), let down by 0.78 because that build was lighter
# all over than today's (its forest by about 1.8), which keeps the plain as far above the forest as it was
TONE = np.array([88.0, 84.0, 51.0], np.float32); SPREAD = np.array([7.8, 8.6, 8.7], np.float32)

def lay(cur, k):
    d, slope = density(k); rng = np.random.default_rng(11); cur = cur.astype(np.float32)
    tone, spread = TONE, SPREAD
    # the ground's own light and shade, kept
    cl = cur @ np.array([0.30, 0.59, 0.11], np.float32); shade = np.clip(cl / np.maximum(ndi.gaussian_filter(cl, 3.0 * k), 1), 0.6, 1.5)
    # its grain: blocks and gaps a px or two across, and greener patches
    g = 0.6 * noise(d.shape, 0.35 * k, rng) + 0.4 * rng.standard_normal(d.shape).astype(np.float32)
    green = np.clip(0.5 + 0.5 * noise(d.shape, 1.2 * k, rng), 0, 1) * (1 - d) * 0.5
    # the densest fabric is greyer than the plain round it
    grey = tone.mean() * np.ones(3, np.float32); mix = (0.35 * d ** 2)[..., None]
    col = (tone[None, None] * (1 - mix) + grey[None, None] * mix) * (1 + 0.5 * (shade[..., None] - 1)) + g[..., None] * spread[None, None] * 0.6
    a = (CORE * d ** 0.6 * (1 - green))[..., None]
    out = cur * (1 - a) + col * a
    return np.clip(out, 0, 255).astype(np.uint8), d

LAYER = os.path.join(HERE, "..", "..", "layers", "hybrid.png"); UNDER = os.path.join(WORK, "shinkeisei_ground_under.npy")
STAMP = os.path.join(WORK, "shinkeisei_ground.json"); MASK = os.path.join(HERE, "..", "..", "src", "assets", "shinkeisei-ground.png")

def apply():
    import rasterio, time; from common import write_png
    t0 = time.time(); k = 4; win = (slice(Y0 * k, Y1 * k), slice(X0 * k, X1 * k))
    with rasterio.open(LAYER) as ds: img = np.moveaxis(ds.read(), 0, -1)
    assert img.shape[0] == 6000 * k, img.shape
    # ours already, if the layer is the one this wrote last: then the window is laid from what was under it
    mine = os.path.exists(STAMP) and os.path.exists(UNDER) and json.load(open(STAMP))["mtime"] == os.path.getmtime(LAYER)
    if mine: cur = np.load(UNDER)
    else: cur = img[win][..., :3].copy(); np.save(UNDER, cur)
    out, d = lay(cur, k); img[win][..., :3] = out
    write_png(LAYER + ".tmp.png", img, zlevel=1); os.replace(LAYER + ".tmp.png", LAYER); json.dump(dict(mtime=os.path.getmtime(LAYER)), open(STAMP, "w"))
    mask(d, k)
    for junk in (LAYER + ".aux.xml", LAYER + ".tmp.png.aux.xml"):
        if os.path.exists(junk): os.remove(junk)
    print("laid into hybrid.png (%s) and %s | built-up at half or more: %.0f km2 | %.0f s" % ("from the kept window" if mine else "window kept", os.path.basename(MASK), (d >= 0.5).sum() / k ** 2 * KM, time.time() - t0))

def mask(d, k):
    """Terrain's ground: one pale colour, built-up where the Satellite is. A drawn map, so the fabric's grain is smoothed
    away (as speckle it read as cloud on the first try), and it stops at Terrain's own coast, which lies up to 3 px
    inside the Satellite's along the north-west shore."""
    import rasterio; from common import write_png
    with rasterio.open(os.path.join(HERE, "..", "..", "layers", "terrain.png")) as ds:
        t = np.moveaxis(ds.read(window=rasterio.windows.Window(X0 * 2, Y0 * 2, (X1 - X0) * 2, (Y1 - Y0) * 2)), 0, -1).astype(np.int32)
    sea = ndi.zoom(((t[..., 2] > t[..., 1]) & (t[..., 2] > t[..., 0])).astype(np.float32), k / 2, order=1)[:d.shape[0], :d.shape[1]]
    a = ndi.gaussian_filter(d, 0.7 * k) ** 0.75 * (1 - np.clip(ndi.gaussian_filter(sea, 0.3 * k) * 2, 0, 1))
    m = np.zeros(d.shape + (4,), np.uint8); m[..., :3] = (226, 220, 206); m[..., 3] = np.clip(0.9 * a * 255, 0, 255).astype(np.uint8)
    os.makedirs(os.path.dirname(MASK), exist_ok=True); write_png(MASK, m)
    if os.path.exists(MASK + ".aux.xml"): os.remove(MASK + ".aux.xml")

# ---- the sharp ground: the Satellite's city at SK px per px of 6000, drawn from the road network (the user, 20 Dec
# 2026: of a first try made of random texture, "doesn't really read as sharper. Just noise."; of drawing it from the
# roads instead, "Do that next"). The tiles stop at 4 px per px and the city zooms to 64. It starts from the window as
# laid (the approved built-up ground) blown up smooth, then:
#   - the blocks between the roads and streets (shinkeisei_roads.py) each take one roof tone, greyer and closer to the
#     built fabric's own grey the denser the town; a few, more often out in the suburbs, are parks;
#   - the roads and streets are drawn in as pale threads, widest for an expressway, faintest for a local street, as a
#     road reads from orbit at about 75 m a pixel;
#   - outside the streets nothing is added: fields, forest and hills are the tiles' own.
# Drawn, not photographed. city.ts lays it over the Satellite from zoom 7. Run again whenever the roads change.
SK = 32
SHARP = os.path.join(HERE, "..", "..", "src", "assets", "shinkeisei-satellite.png")
ROADS = os.path.join(HERE, "..", "..", "src", "data", "shinkeisei-roads.json")
# per class (0 expressway .. 3 local): (width in px of this drawing, how much of the road colour it takes)
ROAD_LOOK = {0: (1.7, 0.80), 1: (1.3, 0.72), 2: (1.0, 0.55), 3: (0.7, 0.36), 4: (0.7, 0.30)}
ROAD_RGB = np.array([176.0, 174.0, 164.0], np.float32)          # asphalt and concrete in the sun, a little warm

def splat(lines, shape, k, width):
    """lines (lists of x, y in px of 6000) drawn soft into a 0..1 mask at k px per px, about `width` px wide"""
    acc = np.zeros(shape, np.float32); step = 0.35 / k
    for p in lines:
        P = np.asarray(p, np.float64).reshape(-1, 2)
        for (ax, ay), (bx, by) in zip(P[:-1], P[1:]):
            n = max(2, int(math.hypot(bx - ax, by - ay) / step) + 1)
            x = ((np.linspace(ax, bx, n) - X0) * k).astype(int); y = ((np.linspace(ay, by, n) - Y0) * k).astype(int)
            ok = (x >= 0) & (x < shape[1]) & (y >= 0) & (y < shape[0]); acc[y[ok], x[ok]] = 1.0
    sig = max(0.35, width / 2.6)
    m = ndi.gaussian_filter(acc, sig); top = ndi.gaussian_filter(np.pad(np.ones((1, 1), np.float32), 8), sig).max()
    return np.clip(m / top * 1.15, 0, 1)

FADE = 3.0                                                      # px of 6000 at the window's edge
HARBOUR = (2438.46, 677.45)                                     # due north of here (the Palace) to the shore
HARBOUR_R = 1.2                                                 # px of 6000: the Harbor Wall's reach (about 2.8 km)

def surroundings(laid, big, d, k, rng):
    """Everything round the town at the drawing's own detail (the user: "The coast needs to be a lot sharper, and make
    offshore a lot more detailed ... Realistic coasts, offshore stuff"). Returns the ground to build the town on, the
    crisp land mask, and a last pass (harbour works, ships, beaches) to lay over the finished town.
      - the coast: the tiles' own shore (water read off their colour), drawn crisp at this size with a little natural
        unevenness, so it still meets the rest of the map; land and sea colours each carried right up to it
      - the sea by its depth (height.npy): pale over the shallows and the shelf, a band of shallows along the shore,
        silt off the river mouths
      - the land outside the town: the relief at this size, forest grain on the slopes, paddy fields on the low flats
      - the harbours: quays and piers along the port wards' shores, breakwaters off them; ships in the bay"""
    import glob
    H, W = big.shape[:2]
    def up(a, order=1): return ndi.zoom(a.astype(np.float32), k / (a.shape[0] / (Y1 - Y0)), order=order)[:H, :W]
    def fbm(scales, seed):
        r = np.random.default_rng(seed); f = np.zeros((H, W), np.float32)
        for wv, a in scales:
            st = max(1, int(wv / 3)); sm = r.standard_normal((H // st + 3, W // st + 3)).astype(np.float32)
            n = ndi.zoom(ndi.gaussian_filter(sm, wv / st / 2.5), st, order=1)[:H, :W]; f += a * n / n.std()
        return f
    # --- the coast ---
    wet = ((laid[..., 2] > laid[..., 1]) & (laid[..., 2] > laid[..., 0])).astype(np.float32)
    field = up(ndi.gaussian_filter(1 - wet, 0.7), 3) + 0.06 * fbm(((40, 1.0), (12, 0.6), (4, 0.4)), 31)
    landc = np.clip((field - 0.5) * 2.5 + 0.5, 0, 1)                  # about one drawing px of antialiasing
    hard = landc > 0.5
    w32 = up(ndi.gaussian_filter(wet, 0.6))
    pure_sea, pure_land = w32 > 0.97, w32 < 0.03
    _, (iy, ix) = ndi.distance_transform_edt(~pure_sea, return_indices=True); sea = ndi.gaussian_filter(big[iy, ix], (4, 4, 0))
    _, (iy, ix) = ndi.distance_transform_edt(~pure_land, return_indices=True); land = np.where(pure_land[..., None], big, ndi.gaussian_filter(big[iy, ix], (3, 3, 0)))
    # --- the sea ---
    h = up(np.load(os.path.join(WORK, "height.npy"), mmap_mode="r")[Y0 * 2:Y1 * 2, X0 * 2:X1 * 2], 3)
    depth = np.clip(-h, 0, None)
    shelf = np.clip(1 - depth / 180, 0, 1) ** 1.5; shallow = np.clip(1 - depth / 25, 0, 1)
    dsea = ndi.distance_transform_edt(~hard)                         # drawing px from the shore, on the water
    band = np.exp(-dsea / 7.0) * ~hard
    teal = np.array([0.90, 1.04, 0.98], np.float32)                 # a bay by a city is green and dull, not clear blue
    sea = sea * (1 + 0.07 * shelf[..., None] + 0.08 * band[..., None]) * (1 + (teal - 1) * (0.5 * shallow + 0.5 * band)[..., None])
    sea *= 1 + 0.025 * fbm(((60, 1.0), (10, 0.5)), 32)[..., None]   # the water is never one colour
    riv = up(np.load(os.path.join(WORK, "shinkeisei_rivers_alpha.npy")), 1) > 8
    mouth = riv & ndi.binary_dilation(~hard, iterations=6)
    plume = np.clip(ndi.gaussian_filter(mouth.astype(np.float32), 22) * 60, 0, 1) * ~hard
    sea = sea * (1 - 0.35 * plume[..., None]) + np.array([118.0, 108.0, 74.0], np.float32) * (big.mean() / 70) * 0.35 * plume[..., None]
    # --- the land outside the town ---
    hs = lambda z: np.clip(0.75 + 0.25 * ((np.roll(z, 1, 1) - np.roll(z, -1, 1)) + (np.roll(z, 1, 0) - np.roll(z, -1, 0))) / 2 / 18, 0.4, 1.4)
    hr = h + 6 * fbm(((14, 1.0), (5, 0.5)), 33) * np.clip(h / 80, 0, 1)
    relief = hs(hr) / np.maximum(hs(ndi.gaussian_filter(hr, 10)), 0.3)
    gy, gx = np.gradient(ndi.gaussian_filter(h, 2)); slope = np.hypot(gx, gy) * k / math.sqrt(KM)    # m per km
    green = np.clip((land[..., 1] - land[..., 0]) / 25, 0, 1)
    canopy = 0.08 * fbm(((3, 1.0), (1.2, 0.8)), 34) * np.clip(slope / 120, 0.3, 1) * green
    # paddies: patches of their own grain on the low flats, each field its own green or brown
    flat = (h > 0) & (h < 140) & (slope < 45)
    sm = 2; hh, ww = H // sm + 1, W // sm + 1
    from scipy.spatial import cKDTree
    seeds = rng.random((int(hh * ww / (38 / sm) ** 2), 2)) * [hh, ww]; ang = rng.random(len(seeds)) * np.pi
    py, px = np.mgrid[:hh, :ww]; _, pid = cKDTree(seeds).query(np.c_[py.ravel(), px.ravel()], workers=-1); pid = pid.reshape(hh, ww)
    ca, sa = np.cos(ang)[pid], np.sin(ang)[pid]
    fu = np.floor((px * ca + py * sa) / (7 / sm)); fv = np.floor((-px * sa + py * ca) / (4 / sm))
    hsh = np.sin(fu * 12.9898 + fv * 78.233 + pid * 3.1) * 43758.5453; tone = (hsh - np.floor(hsh)) - 0.5
    tone = np.kron(tone, np.ones((sm, sm)))[:H, :W].astype(np.float32)
    seam = np.kron(((np.abs(np.diff(np.c_[fu, fu[:, -1:]], axis=1)) + np.abs(np.diff(np.r_[fv, fv[-1:]], axis=0))) > 0).astype(np.float32), np.ones((sm, sm)))[:H, :W]
    pad = flat * np.clip(1 - d * 4, 0, 1)
    land = land * (relief * (1 + canopy) * (1 + (0.12 * tone + 0.05 * seam) * pad))[..., None]
    land = land * (1 + np.array([-0.04, 0.05, -0.06], np.float32) * (tone > 0.15)[..., None] * pad[..., None])
    # land and sea are kept apart and joined at the coast only at the very end (sharp), so the town is built right up
    # to the shore on land colour alone (joined here first, an olive line of land and sea mixed ran along the shore)
    # --- the last pass: harbours, ships, beaches ---
    cen = json.load(open(os.path.join(HERE, "..", "..", "src", "data", "shinkeisei-centres.json"), encoding="utf-8"))
    lab = np.load(os.path.join(WORK, "shinkeisei_wards_placed.npy")); lab = ndi.zoom(np.maximum(lab, 0), k / KW, order=0)[:H, :W]
    portw = np.r_[False, [c.get("type") == "port-industrial" or c["name"] in ("Ariake", "Shiomachi", "Kanagawa", "Taira") for c in cen]]
    shore = hard & ~ndi.binary_erosion(hard)
    port_shore = shore & ndi.binary_dilation(portw[lab], iterations=4)
    sgy, sgx = np.gradient(ndi.gaussian_filter(landc, 4))             # points inland; the sea is the other way
    def last(img):
        out = img.copy()
        wl = hard.astype(np.float32)                                  # brightness of the land alone, not of land and sea
        local = ndi.gaussian_filter(img.mean(-1) * wl, 10) / np.maximum(ndi.gaussian_filter(wl, 10), 0.05)
        def rect(cx, cy, ux, uy, L, Wd, col, a=1.0):
            vx, vy = -uy, ux; R = int(L + Wd) + 2
            y0, y1, x0, x1 = max(0, int(cy) - R), min(H, int(cy) + R), max(0, int(cx) - R), min(W, int(cx) + R)
            if y0 >= y1 or x0 >= x1: return
            yy, xx = np.mgrid[y0:y1, x0:x1]; du = (xx - cx) * ux + (yy - cy) * uy; dv = (xx - cx) * vx + (yy - cy) * vy
            m = np.clip(0.5 + np.minimum(L / 2 - np.abs(du - L / 2), Wd / 2 - np.abs(dv)), 0, 1)[..., None] * a
            out[y0:y1, x0:x1] = out[y0:y1, x0:x1] * (1 - m) + col * m
        # Shinkeisei Harbor, the Shogunate Navy's, on the shore due north of the Palace (the user, 20 Dec 2026, with a
        # picture of it: "Make Shiomachi's offshore stuff match ref image"): the Harbor Wall curving out round the
        # naval basin with buildings along it ("civilian housing built directly against its exterior face", Talopedia),
        # warships at long piers inside, and three hexagonal forts off the entrance (the bay's "batteries")
        hx = (HARBOUR[0] - X0) * k
        col = hard[:, int(hx)]; hy0 = (HARBOUR[1] - Y0) * k
        hy = next((y for y in range(int(hy0), 0, -1) if not col[y]), int(hy0)) + 0.5      # the shore, north of the Palace
        g = np.array([sgx[int(hy) + 2, int(hx)], sgy[int(hy) + 2, int(hx)]]); nrm = -g / (np.hypot(*g) or 1)   # out to sea
        tan = np.array([-nrm[1], nrm[0]]); R = HARBOUR_R * k
        sx0, sy0 = hx, hy                                             # the shore the piers start from
        hx, hy = hx + nrm[0] * R * 0.45, hy + nrm[1] * R * 0.45      # the wall's middle out on the water: its arms come ashore
        def arc(t0, t1, r):
            t = np.radians(np.linspace(t0, t1, max(8, int(abs(t1 - t0) * r / 40))))
            return np.c_[hx + r * (np.cos(t) * tan[0] + np.sin(t) * nrm[0]), hy + r * (np.cos(t) * tan[1] + np.sin(t) * nrm[1])]
        def band(P, width, colr, a=1.0):
            wetp = ~hard[np.clip(P[:, 1].astype(int), 0, H - 1), np.clip(P[:, 0].astype(int), 0, W - 1)]
            wetp = ndi.binary_dilation(wetp, iterations=2)            # over the water, and a step onto the shore
            for (ax, ay), (bx, by), w_ in zip(P[:-1], P[1:], wetp[:-1] & wetp[1:]):
                if not w_: continue
                L_ = math.hypot(bx - ax, by - ay)
                if L_ > 0: rect(ax, ay, (bx - ax) / L_, (by - ay) / L_, L_ + width * 0.6, width, colr, a)
        quay = np.full(3, local[int(hy) + 4, int(hx)] * 1.25, np.float32)
        yy_, xx_ = np.mgrid[:H, :W]; basin = (np.hypot(xx_ - hx, yy_ - hy) < R) & ~hard
        out[basin] *= 0.9                                             # calm water inside the wall
        for t0, t1 in ((-12, 118), (138, 192)):                       # two arms, the entrance between them
            P = arc(t0, t1, R)
            band(arc(t0, t1, R + 3.2), 4.5, out[int(hy), int(hx)] * 0.5, 0.45)             # its shadow
            band(P, 3.0, quay * 1.05)                                                       # the wall
            rr = arc(t0, t1, R + 3.4); band(rr, 3.2, quay * 0.98)                           # the housing on its face
            for (bx, by) in rr[::2]: rect(bx, by, tan[0], tan[1], rng.uniform(1.5, 3), 2.6, quay * rng.uniform(0.8, 1.15))
        # the piers, out from the shore across the basin, a warship or two along each
        for j in range(-4, 5):
            px_, py_ = sx0 + tan[0] * j * 6.5, sy0 + tan[1] * j * 6.5
            k_ = 0
            while k_ < 40 and 0 <= int(py_) < H and 0 <= int(px_) < W and hard[int(py_), int(px_)]:   # from the water's edge
                px_, py_ = px_ + nrm[0], py_ + nrm[1]; k_ += 1
            L_ = R * rng.uniform(0.5, 0.75)
            rect(px_, py_, nrm[0], nrm[1], L_, 1.8, quay)
            for side in (-1, 1):
                if rng.random() < 0.75:
                    sl = rng.uniform(0.35, 0.8) * L_; off = rng.uniform(0.1, 0.9) * (L_ - sl)
                    sx_, sy_ = px_ + nrm[0] * off + tan[0] * side * 2.2, py_ + nrm[1] * off + tan[1] * side * 2.2
                    rect(sx_ + 0.6, sy_ + 0.6, nrm[0], nrm[1], sl, 1.8, out[int(hy), int(hx)] * 0.5, 0.5)
                    rect(sx_, sy_, nrm[0], nrm[1], sl, rng.uniform(1.3, 1.8), np.full(3, local[int(hy), int(hx)] * 0.95, np.float32))
        # the three forts off the entrance
        mid = np.radians(128); ex_, ey_ = hx + (R + 14) * (math.cos(mid) * tan[0] + math.sin(mid) * nrm[0]), hy + (R + 12) * (math.cos(mid) * tan[1] + math.sin(mid) * nrm[1])
        for f in (-1, 0, 1):
            fx, fy = ex_ + tan[0] * f * 11 + nrm[0] * abs(f) * -3, ey_ + tan[1] * f * 11 + nrm[1] * abs(f) * -3
            yy_, xx_ = np.mgrid[max(0, int(fy) - 8):min(H, int(fy) + 9), max(0, int(fx) - 8):min(W, int(fx) + 9)]
            ang = np.arctan2(yy_ - fy, xx_ - fx); rad = np.hypot(yy_ - fy, xx_ - fx)
            hexr = 4.2 * math.cos(math.pi / 6) / np.cos((ang % (math.pi / 3)) - math.pi / 6)   # a hexagon's edge at each bearing
            sub = out[yy_, xx_]
            sh = np.clip(hexr + 0.5 - np.hypot(yy_ - fy - 0.9, xx_ - fx - 0.9), 0, 1)[..., None] * 0.45
            sub = sub * (1 - sh) + sub * 0.5 * sh
            m = np.clip(hexr + 0.5 - rad, 0, 1)[..., None]; sub = sub * (1 - m) + quay * 1.08 * m
            m2 = np.clip(hexr * 0.5 + 0.5 - rad, 0, 1)[..., None]; sub = sub * (1 - m2) + quay * 0.7 * m2   # the courtyard
            out[yy_, xx_] = sub
        keep_off = lambda y, x: (y - hy) ** 2 + (x - hx) ** 2 > (R + 22) ** 2     # nothing generic in the harbour
        ys, xs = np.where(port_shore); order = rng.permutation(len(ys)); taken = []
        for i in order:
            y, x = ys[i], xs[i]
            if not keep_off(y, x): continue
            if any((y - a) ** 2 + (x - b) ** 2 < 6 ** 2 for a, b in taken): continue
            taken.append((y, x)); g = np.array([sgx[y, x], sgy[y, x]]); n = np.hypot(*g)
            if n < 1e-6: continue
            ox, oy = -g / n                                           # out to sea
            concrete = np.full(3, local[y, x] * 1.22, np.float32) * np.array([1.0, 0.99, 0.95], np.float32)
            if rng.random() < 0.75:                                   # a pier, its shadow on the water first
                L_, W_ = rng.uniform(3, 7), rng.uniform(1.2, 2.2)
                rect(x + 0.8, y + 0.8, ox, oy, L_, W_, out[y, x] * 0.55, 0.5); rect(x, y, ox, oy, L_, W_, concrete)
            else:                                                     # a quay on fill
                L_, W_ = rng.uniform(4, 8), rng.uniform(5, 9)
                rect(x + 0.8, y + 0.8, ox, oy, L_, W_, out[y, x] * 0.55, 0.5); rect(x, y, ox, oy, L_, W_, concrete * 0.96)
            if rng.random() < 0.35:                                   # a breakwater off it, along the shore
                bx, by = x + ox * rng.uniform(16, 26), y + oy * rng.uniform(16, 26)
                if 0 <= int(by) < H and 0 <= int(bx) < W and not hard[int(by), int(bx)]:
                    rect(bx - (-oy) * 15, by - ox * 15, -oy, ox, rng.uniform(18, 40), 1.2, concrete * 1.05)
        # ships in the bay and off the ports
        sea_ok = (~hard) & (dsea > 6) & (dsea < 60)
        ys, xs = np.where(sea_ok); ships = []
        for i in rng.permutation(len(ys))[:4000]:
            y, x = ys[i], xs[i]
            if len(ships) >= 45: break
            if not keep_off(y, x): continue
            if any((y - a) ** 2 + (x - b) ** 2 < 40 ** 2 for a, b in ships): continue
            ships.append((y, x)); t = rng.random() * np.pi * 2; ux, uy = np.cos(t), np.sin(t)
            rect(x - ux * 14, y - uy * 14, ux, uy, 14, 1.6, out[y, x] * 1.18, 0.5)    # the wake
            rect(x, y, ux, uy, rng.uniform(3, 6), rng.uniform(1.4, 2.0), np.full(3, min(230.0, float(out[y, x].mean()) * 2.6), np.float32))   # white against the water
        # beaches: a pale strip on the land side of a shore that is not a port or a town
        beach = (hard & (ndi.distance_transform_edt(hard) < 2.5)) & ~ndi.binary_dilation(portw[lab], iterations=4)
        sand = np.stack([local * 1.35, local * 1.28, local * 1.0], -1)
        bm = ndi.gaussian_filter(beach.astype(np.float32), 0.8)[..., None] * 0.55
        return out * (1 - bm) + sand * bm
    return land, sea, landc, last

def sharp(out=None, box=None):
    import rasterio, time, glob; from common import write_png
    t0 = time.time(); k = SK; rng = np.random.default_rng(23)
    with rasterio.open(LAYER) as ds:
        win = rasterio.windows.Window(X0 * 4, Y0 * 4, (X1 - X0) * 4, (Y1 - Y0) * 4)
        laid = np.moveaxis(ds.read((1, 2, 3), window=win), 0, -1).astype(np.float32)
    big = np.stack([ndi.zoom(laid[..., c], k / 4, order=3) for c in range(3)], -1)
    H, W = big.shape[:2]
    d20, _ = density(KW); d = np.clip(ndi.zoom(d20, k / KW, order=1), 0, 1)[:H, :W]
    land, sea, landc, extra = surroundings(laid, big, d, k, rng)
    onland = landc > 0.02                                             # land, its antialiased edge included
    z = np.load(sorted(glob.glob(os.path.join(WORK, "shinkeisei_fixed_20_*.npz")))[0])
    city = ndi.zoom(z["city"].astype(np.float32), k / KW, order=1)[:H, :W] > 0.5
    # the city's outline comes from a coarser coast than this picture's, and stops short of its shore in places: the
    # town may build out to the drawn shore wherever the outline is within about 1 km (else an olive band of bare
    # ground ran along the shore)
    city = (city | ndi.binary_dilation(city, iterations=14)) & onland
    R = json.load(open(ROADS, encoding="utf-8"))
    by = {c: [r["p"] for r in R["roads"] if r["c"] == c] for c in (0, 1, 2)}
    for c in (3, 4): by[c] = [l for st in R["streets"] if st["c"] == c for l in st["l"]]
    masks = {c: splat(by[c], (H, W), k, ROAD_LOOK[c][0]) for c in (0, 1, 2, 3, 4)}
    road = np.maximum.reduce([masks[c] for c in masks])
    # the town: where the gridded streets run (lanes are country, not town), spread a little so a block's middle counts
    core = np.clip(ndi.gaussian_filter(masks[3], 2.5) * 6, 0, 1) * city * onland
    # and its edge frayed: the town thins out into the fields over about 700 m, not a cut line round its parcels
    town = np.clip(ndi.gaussian_filter(core, 9) * 1.6, 0, 1) * core
    # and right out to the shore where it stands beside it (the street parcels stop a little short of the water)
    nearsea = ndi.distance_transform_edt(landc > 0.5) < 45
    reach = ndi.grey_dilation(town, size=(61, 61))                     # the town within about 2 km
    town = np.maximum(town, np.clip(ndi.gaussian_filter(reach, 6) * 1.2, 0, 1) * nearsea * onland * city)
    # that strip by the water gets streets of its own, a grid turned to the shore, so it breaks into blocks like the
    # rest of the town (without them it read as a plain grey strip)
    strip = (town > 0.25) & (ndi.gaussian_filter(masks[3], 3) * 6 < 0.3) & nearsea
    if strip.any():
        gy_, gx_ = np.gradient(ndi.gaussian_filter(landc, 20)); th = np.arctan2(gy_, gx_)
        yy_, xx_ = np.mgrid[:H, :W]; uu = xx_ * np.cos(th) + yy_ * np.sin(th); vv = -xx_ * np.sin(th) + yy_ * np.cos(th)
        grid = ((uu % 6.5) < 0.9) | ((vv % 8.5) < 0.9)
        masks[3] = np.maximum(masks[3], ndi.gaussian_filter((grid & strip).astype(np.float32), 0.4) * 1.6)
        road = np.maximum(road, masks[3])
    # blocks: what the roads and streets leave of the town, one tone each
    blk, nb = ndi.label((town > 0.25) & (road < 0.3))
    print("%d blocks | %.0f s" % (nb, time.time() - t0))
    bd = np.r_[0, ndi.mean(d, blk, np.arange(1, nb + 1))]; bd = np.nan_to_num(bd)
    tone = np.r_[0, rng.normal(0, 1, nb)].astype(np.float32)
    park = np.r_[False, rng.random(nb) < 0.025 + 0.10 * (1 - np.clip(bd[1:] * 1.4, 0, 1))]
    # toward the edge fewer blocks are built on: one goes with a chance that rises as the town thins
    bt = np.r_[0, np.nan_to_num(ndi.mean(town, blk, np.arange(1, nb + 1)))]
    built = np.r_[False, rng.random(nb) < np.clip(bt[1:] * 1.4, 0, 1) ** 1.5]
    inb = (blk > 0) & built[blk]
    img = land.copy()
    # the ground's own brightness here, smooth: roofs and roads are set against it, never against the window's
    # average, which the sea pulls down
    local = ndi.gaussian_filter(land.mean(-1), 6)[..., None]
    # roofs: concrete and tile, lighter and greyer the denser the town, each block lighter or darker by its tone
    mixg = ((0.35 + 0.45 * bd[blk]) * np.clip(town * 1.3, 0, 1))[..., None] * inb[..., None]
    roof = local * np.array([1.30, 1.28, 1.22], np.float32) * (1 + 0.25 * bd[blk])[..., None]
    img = img * (1 - mixg) + roof * mixg
    img *= 1 + (0.12 * tone[blk] * inb)[..., None]
    pk = (park[blk] & inb).astype(np.float32); pk = ndi.gaussian_filter(pk, 0.6)[..., None]
    img = img * (1 - 0.35 * pk) + pk * 0.35 * img * np.array([0.72, 1.05, 0.70], np.float32)
    # the roads, faintest first
    for c in (4, 3, 2, 1, 0):
        a = (masks[c] * ROAD_LOOK[c][1] * onland)[..., None]
        if c == 3: a = a * town[..., None]
        img = img * (1 - a) + np.minimum(local * 1.75, ROAD_RGB) * a
    img = img * landc[..., None] + sea * (1 - landc[..., None])          # the coast, at last
    img = extra(img)
    # the whole window, Shinkeisei's own unit of detail (the user: "Make Shinkeisei its own self-contained unit of
    # sharper detail throughout"), fading into the tiles only over the window's last FADE px
    yy, xx = np.mgrid[:H, :W]; edge = np.minimum.reduce([yy, xx, H - 1 - yy, W - 1 - xx]) / k
    alpha = np.clip(edge / FADE, 0, 1); alpha = alpha * alpha * (3 - 2 * alpha)
    if box:
        r0, r1, c0, c1 = [int(round((v - o) * k)) for v, o in zip(box, (Y0, Y0, X0, X0))]
        img, alpha = img[r0:r1, c0:c1], alpha[r0:r1, c0:c1]
    rgba = np.dstack([np.clip(img, 0, 255).astype(np.uint8), (alpha * 255).astype(np.uint8)])
    path = out or SHARP; write_png(path, rgba)
    print("wrote %s %dx%d | %.0f s" % (os.path.relpath(path), rgba.shape[1], rgba.shape[0], time.time() - t0))

def after_build():
    """a new hybrid.png (hybrid.py): what was kept of the old one is no use"""
    for f in (UNDER, STAMP):
        if os.path.exists(f): os.remove(f)
    apply()

if __name__ == "__main__":
    sys.path.insert(0, HERE)
    if sys.argv[1] == "apply": apply(); sys.exit(0)
    if sys.argv[1] == "sharp":                                 # sharp [OUT.png r0 r1 c0 c1]: the whole window, or a crop to look at
        sharp(*(sys.argv[2:3] or [None]), box=[float(v) for v in sys.argv[3:7]] or None); sys.exit(0)
    if sys.argv[1] == "mask": mask(density(4)[0], 4); print("wrote", os.path.basename(MASK)); sys.exit(0)       # Terrain's footprint alone
    if sys.argv[1] == "preview":
        cur = np.load(sys.argv[2]); out, d = lay(cur, cur.shape[1] // (X1 - X0)); np.save(sys.argv[3], out)
        print("built-up at half or more: %.0f km2" % ((d >= 0.5).sum() / 16 * KM))
