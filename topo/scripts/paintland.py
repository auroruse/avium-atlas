"""Paint a nation's land onto layers/borders-drawn.PNG from an outline, and show it before it is written.

usage: paintland.py [write] (--poly points.json | --mask mask.png) --colour #rrggbb [--layer path] [--reach 12] [--out preview.png]

The outline is where the land is meant to be, drawn loosely. This makes it exact:
  - land only (the base map's land), and never over another nation's paint
  - river and coast slivers inside the outline are filled
  - where the outline stops short of a river on its own side, the paint runs up to the river and down its middle,
    but never over to the far bank: the fill starts from paint that is NOT on a river and may not cross one
    (a river pixel in the seed let a fill spill to both banks, 18 Dec 2026)
  - a strip of land between the paint and the sea (a few px) is taken, as provfill.py does
Nothing is written without `write`; a copy of the layer goes to topo/work/ first. Writing does not run the fit:
run `npm run borders` in the app folder afterwards, once the preview is right (it fits only the part that changed,
about 10 s, and the whole map, about two minutes, when the change is over 2,600 px across).

--poly: JSON [[x, y], ...] in the 6000 px map grid (the x, y of coordinates.tsv). --mask: 6000 x 6000 PNG, any
non-zero alpha (or, without alpha, non-zero red) is inside. --out: where the preview goes (default
topo/work/paintland_preview.png): the new paint in its colour, river pixels still unpainted in red, other nations dim.
"""
import sys, json, shutil, time; sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *
from scipy import ndimage as ndi
from rasterio.features import rasterize

SEA, WHITE = (62, 78, 111), (255, 255, 255)


def region(args):
    if "--poly" in args:
        pts = json.load(open(args[args.index("--poly") + 1]))
        shape = {"type": "Polygon", "coordinates": [[[float(x), float(y)] for x, y in pts] + [[float(pts[0][0]), float(pts[0][1])]]]}
        return rasterize([(shape, 1)], out_shape=(6000, 6000), fill=0, dtype="uint8") > 0
    m = read_png(args[args.index("--mask") + 1])
    return (m[..., 3] > 0) if m.shape[-1] == 4 else (m[..., 0] > 0)


def paint(R, rgb, b, base, rv, reach=12):
    """-> boolean mask of every pixel to colour. b is the layer (H, W, 4)."""
    land = ~((base == SEA).all(-1) | (base == WHITE).all(-1))
    painted = b[..., 3] > 0
    own = painted & (b[..., :3] == rgb).all(-1)
    other = painted & ~own
    core = R & land & ~other
    # slivers inside the outline: a river line or a coast stroke that split it
    pad = np.pad(core, 10)
    closed = ndi.binary_closing(pad, structure=ndi.generate_binary_structure(2, 2), iterations=3)[10:-10, 10:-10]
    core = ndi.binary_fill_holes(core | closed) & land & ~other
    core |= own & land
    # up to the river, on this bank only
    river = rv[..., 3] > 0
    rdil = ndi.binary_dilation(river, iterations=1)
    seed = core & ~rdil
    free = land & ~other & ~core & ~rdil
    cur = seed.copy(); cand = np.zeros_like(core)
    for _ in range(reach):
        nxt = ndi.binary_dilation(cur) & free & ~cand
        cand |= nxt; cur |= nxt
    cand &= ndi.distance_transform_edt(~river) <= reach
    _, (iy, ix) = ndi.distance_transform_edt(~seed, return_indices=True)
    ys, xs = np.nonzero(cand); keep = np.zeros_like(cand)
    for y, x in zip(ys, xs):
        ty, tx = iy[y, x], ix[y, x]; n = int(max(abs(ty - y), abs(tx - x))) + 1
        keep[y, x] = not river[np.linspace(y, ty, n).round().astype(int), np.linspace(x, tx, n).round().astype(int)].any()
    pocket = keep
    # the river itself, down its middle: only the part touching this side
    bed = rdil & land & ~other & ndi.binary_dilation(pocket | seed, iterations=2)
    out = core | pocket | bed
    # land between the paint and the sea
    sea = ~land
    near = land & ~other & ~out & (ndi.distance_transform_edt(~out) <= 6) & (ndi.distance_transform_edt(~sea) <= 6)
    return out | near, dict(core=int(core.sum()), pocket=int(pocket.sum()), bed=int(bed.sum()), coast=int(near.sum()))


def crosses(new, seed, river):
    """new pixels whose straight line to the nearest seed pixel crosses a river (should be none)"""
    _, (iy, ix) = ndi.distance_transform_edt(~seed, return_indices=True)
    ys, xs = np.nonzero(new); bad = 0
    for y, x in zip(ys, xs):
        ty, tx = iy[y, x], ix[y, x]; n = int(max(abs(ty - y), abs(tx - x))) + 1
        if river[np.linspace(y, ty, n).round().astype(int), np.linspace(x, tx, n).round().astype(int)].any(): bad += 1
    return bad


def main(args):
    t0 = time.time()
    write = args and args[0] == "write"; args = args[1:] if write else args
    col = args[args.index("--colour") + 1].lstrip("#"); rgb = tuple(int(col[i:i + 2], 16) for i in (0, 2, 4))
    path = args[args.index("--layer") + 1] if "--layer" in args else os.path.join(LAYERS, "borders-drawn.PNG")
    reach = int(args[args.index("--reach") + 1]) if "--reach" in args else 12
    outp = args[args.index("--out") + 1] if "--out" in args else os.path.join(WORK, "paintland_preview.png")
    R = region(args)
    b = read_png(path); base = read_png(os.path.join(LAYERS, "base.PNG"))[..., :3]; rv = read_png(os.path.join(LAYERS, "rivers-ibis.PNG"))
    had = (b[..., 3] > 0) & (b[..., :3] == rgb).all(-1)
    mask, n = paint(R, rgb, b, base, rv, reach)
    added = mask & ~had
    river = rv[..., 3] > 0
    seed = (mask & ~ndi.binary_dilation(river, iterations=1)) & ~((b[..., 3] > 0) & ~had)
    print("%s: %d px painted (%d new); outline %d, pockets %d, river bed %d, coast %d; %.1fs" % (
        "#" + col, mask.sum(), added.sum(), n["core"], n["pocket"], n["bed"], n["coast"], time.time() - t0))
    rdil = ndi.binary_dilation(river, iterations=1)
    print("new pixels with a river between them and the paint they grew from: %d" % crosses(added & ~rdil & ~(R & ~rdil), seed, river))
    ys, xs = np.nonzero(mask); x0, x1, y0, y1 = max(xs.min() - 40, 0), xs.max() + 41, max(ys.min() - 40, 0), ys.max() + 41
    unr = river & ~mask & ~((b[..., 3] > 0) & ~had) & ndi.binary_dilation(mask, iterations=6)
    print("river pixels within 6 px of the paint and still unpainted: %d (the far bank, or a river the paint does not reach)" % unr[y0:y1, x0:x1].sum())
    a = (b[..., 3:4] > 0) & ~had[..., None]
    img = np.where(a, (base * 0.35 + b[..., :3] * 0.65), base).astype(np.uint8)
    img[mask] = rgb; img[river & ~mask] = (255, 60, 60)
    write_png(outp, np.repeat(np.repeat(img[y0:y1, x0:x1], 3, 0), 3, 1))
    print("preview:", outp)
    if write:
        stamp = time.strftime("%Y-%m-%d_%H%M")
        bak = os.path.join(WORK, "borders-drawn_%s_before_paintland.PNG" % stamp); shutil.copy(path, bak)
        b[mask, 0], b[mask, 1], b[mask, 2], b[mask, 3] = rgb[0], rgb[1], rgb[2], 255
        write_png(path + ".tmp.png", b); os.replace(path + ".tmp.png", path)
        print("wrote %s (backup %s); run npm run borders in the app folder" % (path, bak))


if __name__ == "__main__":
    main(sys.argv[1:])
