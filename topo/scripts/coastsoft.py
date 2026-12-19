"""The nation fills with a smooth coast, for the map's tiles only (user, 18 Dec 2026: "Smooth edges on both, keep each mode's
water"). layers/borders.PNG stays flat colour, as the border lines, the areas and the regional fit read it; this writes
layers/borders-soft.png beside it, which tile.mjs tiles in its place. Round the land's edge (coastedge.py, the same edge
render.py gives the ground) each fill's colour is carried out a few px, each px taking one nation's colour and never a blend
of two, and its opacity is the edge's. Inland, and where two nations meet, nothing changes.
tile.mjs runs it whenever layers/borders.PNG is newer than layers/borders-soft.png."""
import sys, os, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy import ndimage as ndi
import coastedge
t0 = time.time()
B = read_png(os.path.join(LAYERS, "borders.PNG")); fill = B[..., 3] >= 200
a, zone, ground = coastedge.alpha(); del ground
key = np.where(fill, (B[..., 0].astype(np.int32) << 16 | B[..., 1].astype(np.int32) << 8 | B[..., 2]) + 1, 0)
have = fill.copy(); todo = zone & ~fill
for _ in range(coastedge.ZONE + 2):                                  # out from the fills, a ring at a time, one nation's colour each
    if not todo.any(): break
    nb = ndi.maximum_filter(np.where(have, key, 0), 3); got = todo & (nb > 0)
    key[got] = nb[got]; have |= got; todo &= ~got
m = zone & have
k = key[m] - 1; B[m, 0] = (k >> 16) & 255; B[m, 1] = (k >> 8) & 255; B[m, 2] = k & 255
B[m, 3] = np.round(a[m] * 255).astype(np.uint8)
tmp = os.path.join(LAYERS, "borders-soft.tmp.png"); write_png(tmp, B, 1); os.replace(tmp, os.path.join(LAYERS, "borders-soft.png"))
print("wrote layers/borders-soft.png: %d px of coast softened | %.0f s" % (int(m.sum()), time.time() - t0))
