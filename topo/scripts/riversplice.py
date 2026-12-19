"""New Korean/Japanese rivers inside BOX, the 21:20 rivers (as tiled) everywhere else."""
import sys, pickle, numpy as np; sys.path.insert(0, "scripts")
from common import read_png, write_png
B = "work/before_korea_japan_2026-12-18"
BOX = (2100, 450, 3000, 1000)   # 6000 grid
inb = lambda xy: BOX[0] <= np.asarray(xy)[:, 0].mean() <= BOX[2] and BOX[1] <= np.asarray(xy)[:, 1].mean() <= BOX[3]
new = pickle.load(open("work/rivers_final.pkl", "rb")); old = pickle.load(open(B + "/rivers_final.pkl", "rb"))
out = [l for l in old if not inb(l[2])] + [l for l in new if inb(l[2])]
# lines that straddle the box edge must be the same in both
edge = lambda L: sorted((n, tuple(np.round(np.asarray(x)[[0, -1]].ravel(), 1))) for _, n, x in L
                        if any(BOX[0] <= p[0] <= BOX[2] and BOX[1] <= p[1] <= BOX[3] for p in x) != all(BOX[0] <= p[0] <= BOX[2] and BOX[1] <= p[1] <= BOX[3] for p in x))
print("straddling lines identical:", edge(new) == edge(old), len(edge(old)))
Rn = read_png("work/rivers12000.png"); Ro = read_png(B + "/rivers.PNG")
x0, y0, x1, y1 = [2 * v for v in BOX]
ring = np.zeros(Rn.shape[:2], bool); ring[y0 - 3:y1 + 3, x0 - 3:x1 + 3] = True; ring[y0 + 3:y1 - 3, x0 + 3:x1 - 3] = False
print("raster differs on the box edge: %d px" % (Rn[ring] != Ro[ring]).any(-1).sum())
print("raster differs outside box: %d px, inside: %d px" % ((Rn != Ro).any(-1)[~ring].sum() - (Rn[y0:y1, x0:x1] != Ro[y0:y1, x0:x1]).any(-1).sum(), (Rn[y0:y1, x0:x1] != Ro[y0:y1, x0:x1]).any(-1).sum()))
if "write" in sys.argv:
    R = Ro.copy(); R[y0:y1, x0:x1] = Rn[y0:y1, x0:x1]; write_png("work/rivers12000.png", R)
    pickle.dump(out, open("work/rivers_final.pkl", "wb")); print("spliced:", len(out), "lines")
