"""Where on Earth every Avium pixel's ground comes from, and how the overlay stretches it there.
-> work/place.npz: lat, lon (float32, a 3000x3000 grid: every 4th px of the 12000 one; NaN where the overlay has nothing),
   stretch (the longer over the shorter axis a real km takes up on the map), scale (real km per map px, geometric mean),
   river (1 along the real rivers as the georeference lays them, 0 from RIVER[1] px of the 12000 grid away: the ground
   that keeps the warp's own fine detail however stretched, colour.iso_weight)
The elevation and the imagery are cross-faded where two regions meet; a place cannot be, so each pixel takes the region
that weighs most there. Carried through relax.py's shift and the coast fit's (coastfit.py), as they are."""
import sys, pickle, time; sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *
from geo import *
from scipy import ndimage as ndi
OUT, K, D, STEP, F = 12000, 4, 6, 16, 4
RIVER = (6.0, 16.0)             # px of the 12000 grid from a real river: the warp's own detail whole within the first, none of it past the second
def river_corridor():
    """Where the cells laid true to scale stand back. A river's valley is fine relief; laid from a cell it stands a few
    km from the river, the tracer loses the water gaps and carve.py cuts gorges (measured 18 Dec 2026: river length
    reaching the sea 96% -> 87%, ground cut over 600 m three times as much). Beside a river the valley is the warp's."""
    import pickle
    on = np.zeros((6000, 6000), bool)
    for _, _, p in pickle.load(open(os.path.join(WORK, "river_lines_adj.pkl"), "rb")):
        n = int(np.hypot(*np.diff(p, axis=0).T).sum() * 2) + 2; t = np.linspace(0, len(p) - 1, n)
        x = np.interp(t, np.arange(len(p)), p[:, 0]).astype(int); y = np.interp(t, np.arange(len(p)), p[:, 1]).astype(int)
        m = (x >= 0) & (x < 6000) & (y >= 0) & (y < 6000); on[y[m], x[m]] = True
    d = ndi.distance_transform_edt(~on).astype(np.float32) * 2; t = np.clip((d - RIVER[0]) / (RIVER[1] - RIVER[0]), 0, 1)
    return (1 - t * t * (3 - 2 * t)).reshape(3000, 2, 3000, 2).mean(axis=(1, 3)).astype(np.float32)
if __name__ == "__main__":
    t0 = time.time()
    warps = pickle.load(open(os.path.join(WORK, "warps.pkl"), "rb")); own = np.load(os.path.join(WORK, "own.npy")); RX = Relax(WORK)
    n = OUT // F; best = np.zeros((n, n), np.float32); V = np.full((n, n, 3), np.nan, np.float32); objs = ndi.find_objects(own)
    for b, W in warps.items():
        sl = objs[b - 1]
        if sl is None: continue
        r0, r1 = max(sl[0].start - D - 1, 0), min(sl[0].stop + D + 1, 3000); c0, c1 = max(sl[1].start - D - 1, 0), min(sl[1].stop + D + 1, 3000)
        m = own[r0:r1, c0:c1] == b; wt = np.clip(1 - ndi.distance_transform_edt(~m) / D, 0, 1).astype(np.float32)     # own.npy is on the 3000 grid: so is this
        if wt.max() <= 0: continue
        h, w = (r1 - r0) * K, (c1 - c0) * K
        gy = np.arange(0, h + STEP, STEP); gx = np.arange(0, w + STEP, STEP); GX, GY = np.meshgrid(gx, gy)
        x6 = (c0 * K + GX + 0.5) / 2; y6 = (r0 * K + GY + 0.5) / 2
        lon, lat = W(x6, y6); lon, lat = Relax.apply(RX.region(b), lon, lat, x6, y6)
        lo = np.radians(lon); la = np.radians(lat); U = np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])
        py, px = np.meshgrid((np.arange(r1 - r0) * K + K / 2) / STEP, (np.arange(c1 - c0) * K + K / 2) / STEP, indexing="ij")
        v = np.stack([ndi.map_coordinates(U[k], [py, px], order=1, mode="nearest") for k in range(3)], -1)
        sub = (slice(r0, r1), slice(c0, c1)); take = wt > best[sub]
        V[sub][take] = v[take]; best[sub][take] = wt[take]
    # the coast fit's shift: the ground at a pixel is the ground that stood where the fit reads it from
    yy, xx = np.meshgrid(np.arange(n, dtype=np.float32) * F + F / 2, np.arange(n, dtype=np.float32) * F + F / 2, indexing="ij")
    sy, sx = MapShift().pull12(yy, xx); sy = sy / F - 0.5; sx = sx / F - 0.5
    ok = np.isfinite(V[..., 0]); _, (iy, ix) = ndi.distance_transform_edt(~ok, return_indices=True); Vf = V[iy, ix]
    Vn = np.stack([ndi.map_coordinates(Vf[..., k], [sy, sx], order=1, mode="nearest") for k in range(3)], -1)
    okn = ndi.map_coordinates(ok.astype(np.float32), [sy, sx], order=0, mode="nearest") > 0.5
    Vn /= np.maximum(np.linalg.norm(Vn, axis=-1, keepdims=True), 1e-9)
    lat = np.degrees(np.arcsin(np.clip(Vn[..., 2], -1, 1))); lon = np.degrees(np.arctan2(Vn[..., 1], Vn[..., 0]))
    # the stretch: how far apart on Earth neighbours on the map are, along the map's two axes
    R_ = 6371.0; dy = (Vn[2:, 1:-1] - Vn[:-2, 1:-1]) * R_ / (2 * F); dx = (Vn[1:-1, 2:] - Vn[1:-1, :-2]) * R_ / (2 * F)      # km per map px, 3-vectors
    a = (dx * dx).sum(-1); c = (dy * dy).sum(-1); bb = (dx * dy).sum(-1); tr = a + c; det = np.maximum(a * c - bb * bb, 0)
    s1 = np.sqrt(np.maximum(tr / 2 + np.sqrt(np.maximum(tr * tr / 4 - det, 0)), 1e-12)); s2 = np.sqrt(np.maximum(tr / 2 - np.sqrt(np.maximum(tr * tr / 4 - det, 0)), 1e-12))
    stretch = np.ones((n, n), np.float32); scale = np.full((n, n), 1.75, np.float32)
    stretch[1:-1, 1:-1] = np.clip(s1 / s2, 1, 50); scale[1:-1, 1:-1] = np.sqrt(s1 * s2)
    lat[~okn] = np.nan; lon[~okn] = np.nan
    np.savez(os.path.join(WORK, "place.npz"), lat=lat.astype(np.float32), lon=lon.astype(np.float32), stretch=stretch, scale=scale, river=river_corridor())
    land = np.load(os.path.join(WORK, "land12k.npy"))[F // 2::F, F // 2::F] & okn; s = stretch[land]; k = scale[land]
    print("place: %d s | stretch on land: median %.2f, over 1.5 on %.1f%%, over 2 on %.1f%%, over 3 on %.1f%% | km per px: median %.2f, 5-95%% %.2f-%.2f"
          % (time.time() - t0, np.median(s), 100 * (s > 1.5).mean(), 100 * (s > 2).mean(), 100 * (s > 3).mean(), np.median(k), np.percentile(k, 5), np.percentile(k, 95)))
