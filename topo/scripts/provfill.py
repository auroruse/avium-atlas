"""Colour whole provinces on layers/borders-drawn.PNG (the drawing; the fit to the rivers runs after), in the overlay's own frame.
usage: provfill.py [write] "Admin:Name,Name,..." #rrggbb  [more "Admin:Names" #colour pairs] ...
Real province polygons (data/ne_admin1, Natural Earth 10m admin-1) are carried onto the map through the raw overlay warp
(work/warps.pkl, region by work/own.npy), NOT work/place.npz: place.npz carries relax.py's and nudge.py's shifts, which
move the ground up to about 0.5 degree (25-50 px) off the overlay, and the borders were drawn on the overlay.
Land pixels (the base map's land colour, claimed or unclaimed) are painted opaque; sea and the white coast stroke are never touched.
Without `write` it only reports and writes work/provfill_preview.png (a 3x crop per group)."""
import sys, pickle; sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *
import shapefile
from rasterio.features import rasterize
from rasterio.transform import from_origin
from scipy import ndimage as ndi

REACH = 10

def raw_lonlat(warps, own, x0, x1, y0, y1):
    """lon, lat of every 6000-px pixel centre in the box, through the overlay warp of the region that owns it"""
    reg = own[(np.arange(y0, y1) // 2)[:, None], (np.arange(x0, x1) // 2)[None, :]]
    if (reg == 0).any():                                    # sea beside the coast: take the nearest region
        _, (iy, ix) = ndi.distance_transform_edt(own == 0, return_indices=True); full = own[iy, ix]
        reg = full[(np.arange(y0, y1) // 2)[:, None], (np.arange(x0, x1) // 2)[None, :]]
    lon = np.full(reg.shape, np.nan); lat = lon.copy(); X, Y = np.meshgrid(np.arange(x0, x1) + .5, np.arange(y0, y1) + .5)
    for b in np.unique(reg):
        k = reg == b; lo, la = warps[b](X[k], Y[k]); lon[k] = lo; lat[k] = la
    return lon, lat

def main(args):
    write = args and args[0] == "write"; args = args[1:] if write else args
    groups = list(zip(args[0::2], args[1::2]))
    sf = shapefile.Reader(os.path.join(DATA, "ne_admin1", "ne_10m_admin_1_states_provinces")); fl = [f[0] for f in sf.fields[1:]]
    recs = [(dict(zip(fl, sr.record)), sr.shape) for sr in sf.shapeRecords()]
    warps = pickle.load(open(os.path.join(WORK, "warps.pkl"), "rb")); own = np.load(os.path.join(WORK, "own.npy"))
    pl = np.load(os.path.join(WORK, "place.npz")); plat, plon = pl["lat"], pl["lon"]
    bp = os.path.join(LAYERS, "borders-drawn.PNG"); b = read_png(bp); base = read_png(os.path.join(LAYERS, "base.PNG"))[..., :3]
    land = ~((base == [62, 78, 111]).all(-1) | (base == [255, 255, 255]).all(-1)); fillable = land
    for spec, col in groups:
        col = col.lstrip("#"); rgb = [int(col[i:i + 2], 16) for i in (0, 2, 4)]
        shapes = []; boxes = []
        for item in spec.split("|"):
            admin, names = item.split(":"); names = [n.strip() for n in names.split(",")]
            got = set()
            for r, sh in recs:
                if r["admin"] == admin and r["name"] in names: shapes.append((sh.__geo_interface__, 1)); got.add(r["name"]); boxes.append(sh.bbox)
            miss = set(names) - got
            if miss: sys.exit("no such province in %s: %s" % (admin, sorted(miss)))
        w, s, e, n = min(x[0] for x in boxes), min(x[1] for x in boxes), max(x[2] for x in boxes), max(x[3] for x in boxes)
        res = 0.004; w, n = np.floor(w) - 1, np.ceil(n) + 1; e, s = np.ceil(e) + 1, np.floor(s) - 1
        H, W = int(round((n - s) / res)), int(round((e - w) / res))
        R = rasterize(shapes, out_shape=(H, W), transform=from_origin(w, n, res, res), fill=0, dtype="uint8")
        k = (plat > s) & (plat < n) & (plon > w) & (plon < e); ys, xs = np.nonzero(k)     # where on the map to look (loose: place.npz is only a finder)
        x0, x1, y0, y1 = max(xs.min() * 2 - 150, 0), min(xs.max() * 2 + 150, 6000), max(ys.min() * 2 - 150, 0), min(ys.max() * 2 + 150, 6000)
        lon, lat = raw_lonlat(warps, own, x0, x1, y0, y1)
        row = np.floor((n - lat) / res).astype(int); cl = np.floor((lon - w) / res).astype(int)
        inb = np.isfinite(lat) & (row >= 0) & (row < H) & (cl >= 0) & (cl < W)
        m = np.zeros(lat.shape, bool); m[inb] = R[row[inb], cl[inb]] > 0
        t = np.zeros((6000, 6000), bool); t[y0:y1, x0:x1] = m; t &= fillable
        # the real coast and Avium's drawn coast differ by a few px: a strip of the old colour is left between the province and the sea.
        # Take land that is within REACH px of both the province and the sea; nothing inland of that moves.
        ys, xs = np.nonzero(t); bx0, bx1, by0, by1 = max(xs.min() - 30, 0), min(xs.max() + 30, 6000), max(ys.min() - 30, 0), min(ys.max() + 30, 6000)
        ld = land[by0:by1, bx0:bx1]; tt = t[by0:by1, bx0:bx1]
        tt |= ld & (ndi.distance_transform_edt(~tt) <= REACH) & (ndi.distance_transform_edt(np.pad(ld, 1, constant_values=True))[1:-1, 1:-1] <= REACH)
        tt |= ndi.binary_fill_holes(tt | ~ld) & ld          # land the real province has as water (Hangzhou Bay) but the drawing has as land, and enclosed specks
        ys, xs = np.nonzero(t); print("%s -> #%s: %d px, bbox x %d-%d y %d-%d" % (spec, col, t.sum(), xs.min(), xs.max(), ys.min(), ys.max()))
        if write: b[t, 0], b[t, 1], b[t, 2], b[t, 3] = rgb + [255]
        cx0, cx1, cy0, cy1 = max(xs.min() - 40, 0), xs.max() + 40, max(ys.min() - 40, 0), ys.max() + 40
        cur = b if write else b.copy()
        if not write: cur[t, 0], cur[t, 1], cur[t, 2], cur[t, 3] = rgb + [255]
        a = cur[..., 3:4].astype(float) / 255; img = (base * (1 - a) + cur[..., :3] * a).astype(np.uint8)[cy0:cy1, cx0:cx1]
        write_png(os.path.join(WORK, "provfill_preview_%s.png" % col), np.repeat(np.repeat(img, 3, 0), 3, 1))
    if write: write_png(bp, b); print("wrote layers/borders-drawn.PNG; run npm run borders in the app folder, and import the layer back into ibis")

if __name__ == "__main__": main(sys.argv[1:])
