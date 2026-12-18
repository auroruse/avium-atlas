"""Carry the river-fitted borders to 12000 px, with every border that runs under a river put down the middle of it
(user, 12 Dec 2026: borders should fit "the 12000x12000 smooth rivers, not the 6000x6000 ones"; "Fitted output can be 12000").

riverborders.py fits the drawing (layers/borders-drawn.PNG) to the rivers on the 6000 grid, where a border can only run on a
6000 px edge. A thin river at 12000 is 2 or 3 px wide, so that edge lands on one side of it or the other and steps between the
two. Here the 6000 result is doubled, and then, wherever two holders meet at a river, each px of the river and of a
strip along its banks takes the holder of the nearest ground beyond that strip. Where the two banks are held by different
countries that is the line down the middle of the river (the strip is BANK px, as the 6000 line can stand up to 2 px
off the river and the ground it is read from has to be clear of that); where both banks are one country's, nothing changes. Only river
within GROW px (along the river) of a border is touched, so a river inside one country, or a border that never comes within a
couple of px of a river, is left exactly as fitted.

A patch that changed holder and lies anywhere more than MAXOFF px from the 6000 line is put back: that is a second channel
close by, not the river the border was fitted to. A city keeps its country: if the split would put a dot's px in another holder, that stretch is put back for KEEP px round it.

Reads work/borders_snapped.PNG (riverborders.py), layers/base.PNG, layers/rivers.PNG. Writes layers/borders.PNG (12000 px, what
the map tiles and traces its border lines from), layers/borders-6000.PNG (the 6000 fit, which areas.mjs and zones.mjs measure)
and work/borders12_report.txt. Run by `npm run borders` in the app folder (scripts/borderfit.mjs)."""
import sys, os, json, shutil, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy import ndimage as ndi

N = int(os.environ.get("FIT_N", 6000)); M = 2 * N
BANK = 3           # px (12000) of bank either side that the split decides too: the 6000 line can stand 2 px off the river
GROW = 12          # px (12000) along the river from a border that the split may reach
MAXOFF = 2.5       # px (12000): the furthest any px may lie from the 6000 line and still change holder
KEEP = 6           # px (12000) round a city put back if the split would move it
STRIP = 1500       # rows per strip for the nearest-ground search
PAD = 64           # rows of overlap: further than any river is wide
NONE, U = -9, -1
S8 = np.ones((3, 3), bool)
t0 = time.time()
def tick(s): print("[%4d s] %s" % (time.time() - t0, s), flush=True)

b = read_png(os.path.join(WORK, "borders_snapped.PNG")); al = b[..., 3]
base = read_png(os.path.join(LAYERS, "base.PNG"))[..., :3].astype(np.int16)
node = (np.abs(base - np.array((180, 179, 191), np.int16)).max(-1) < 14) & ~((al > 40) & (al < 200)); del base     # as riverborders.py
lab6 = np.where(al >= 200, (b[..., 0].astype(np.int32) << 16) | (b[..., 1].astype(np.int32) << 8) | b[..., 2], U).astype(np.int32)
lab6[~node] = NONE
up = lab6.repeat(2, 0).repeat(2, 1); land = up != NONE
river = read_png(os.path.join(LAYERS, "rivers.PNG"))[..., 3] > 128
tick("read")

# where two holders meet on the doubled grid
edge = np.zeros((M, M), bool)
d = (up[:, :-1] != up[:, 1:]) & land[:, :-1] & land[:, 1:]; edge[:, :-1] |= d; edge[:, 1:] |= d
d = (up[:-1] != up[1:]) & land[:-1] & land[1:]; edge[:-1] |= d; edge[1:] |= d; del d
wet = land & ndi.binary_dilation(river, S8, iterations=BANK)   # the river and BANK px of bank either side
seed = wet & ndi.binary_dilation(edge, S8, iterations=2)
var = ndi.binary_dilation(seed, S8, iterations=GROW, mask=wet)    # along the river from where a border meets it
del seed
feat = land & ~wet                                                # the ground the split is decided by
tick("%d px of river and bank near a border" % var.sum())

new = up.copy()
for y0 in range(0, M, STRIP):
    y1 = min(M, y0 + STRIP)
    if not var[y0:y1].any(): continue
    a_, b_ = max(0, y0 - PAD), min(M, y1 + PAD)
    iy, ix = ndi.distance_transform_edt(~feat[a_:b_], return_distances=False, return_indices=True)
    v = var[y0:y1]; ys, xs = np.nonzero(v)
    new[y0:y1][v] = up[a_:b_][iy[ys + y0 - a_, xs], ix[ys + y0 - a_, xs]]
    del iy, ix
tick("split down the middle")

# The 6000 line is never more than 2 px off its river, so a patch that moved further than that took the wrong river (two
# channels close together, where the strip between them has no ground of its own to be read from): it goes back as fitted.
dE = np.zeros((M, M), np.float32)
for y0 in range(0, M, 2000):
    a_, b_ = max(0, y0 - 16), min(M, y0 + 2016); dE[y0:y0 + 2000] = np.minimum(ndi.distance_transform_edt(~edge[a_:b_]), 9)[y0 - a_:y0 - a_ + 2000]
del edge
ch = new != up; ys, xs = np.nonzero(ch); code = (up[ys, xs].astype(np.int64) << 32) | (new[ys, xs].astype(np.int64) & 0xffffffff)
far = []
for pr in np.unique(code):
    m = code == pr; y_, x_ = ys[m], xs[m]; y0, x0 = y_.min(), x_.min()
    sub_ = np.zeros((y_.max() - y0 + 1, x_.max() - x0 + 1), bool); sub_[y_ - y0, x_ - x0] = True
    lb, k = ndi.label(sub_, S8)
    worst = ndi.maximum(dE[y0:y0 + sub_.shape[0], x0:x0 + sub_.shape[1]], lb, np.arange(1, k + 1))
    for i in np.nonzero(np.atleast_1d(worst) > MAXOFF)[0]:
        yy, xx = np.nonzero(lb == i + 1); new[yy + y0, xx + x0] = up[yy + y0, xx + x0]; far.append((int(x0 + xx.mean()) // 2, int(y0 + yy.mean()) // 2, len(yy)))
del dE
tick("%d patches moved further than %.1f px from the fitted line, put back" % (len(far), MAXOFF))

# cities keep their country
cities = json.load(open(os.path.join(MAP, "src", "data", "cities.json"), encoding="utf-8")); kept = []
for c in cities:
    x, y = c.get("x"), c.get("y")
    if x is None or y is None or not (1 <= x < N and 1 <= y < N): continue
    home = lab6[y, x]                                             # the marker stands on the corner at (x, y)
    if home == NONE: continue
    w = np.s_[2 * y - 1:2 * y + 1, 2 * x - 1:2 * x + 1]
    if (new[w] == up[w]).all(): continue
    k = np.s_[max(0, 2 * y - KEEP):2 * y + KEEP, max(0, 2 * x - KEEP):2 * x + KEEP]
    new[k] = up[k]; kept.append(c["name"])
ch = new != up
tick("%d px changed holder at 12000; %d cities kept their stretch as fitted" % (ch.sum(), len(kept)))

# write: the 6000 fit doubled, with the px that moved painted their new holder (opaque) or cleared (unclaimed)
out = b.repeat(2, 0).repeat(2, 1)
m = ch & (new >= 0)
out[m, 0] = (new[m] >> 16) & 255; out[m, 1] = (new[m] >> 8) & 255; out[m, 2] = new[m] & 255; out[m, 3] = 255
out[ch & (new == U)] = 0
tmp = os.path.join(LAYERS, "borders.tmp.png"); write_png(tmp, out, 1); os.replace(tmp, os.path.join(LAYERS, "borders.PNG"))
shutil.copyfile(os.path.join(WORK, "borders_snapped.PNG"), os.path.join(LAYERS, "borders-6000.PNG"))

# how much of the border near a river now lies under it, before and after
def under(lb):
    tot = und = 0
    for e, r in (((lb[:, :-1] != lb[:, 1:]) & (lb[:, :-1] != NONE) & (lb[:, 1:] != NONE), river[:, :-1] & river[:, 1:]),
                 ((lb[:-1] != lb[1:]) & (lb[:-1] != NONE) & (lb[1:] != NONE), river[:-1] & river[1:])):
        e &= ndi.binary_dilation(river, S8, iterations=3)[:e.shape[0], :e.shape[1]]; tot += int(e.sum()); und += int((e & r).sum())
    return tot, und
t1, u1 = under(up); t2, u2 = under(new)
rep = ["Borders at 12000 px down the middle of the river.",
       "Px that changed holder: %d (river and bank within %d px of a border: %d)." % (int(ch.sum()), GROW, int(var.sum())),
       "Border within 3 px of a river, with both its sides in the river: before %d of %d (%.0f%%), now %d of %d (%.0f%%)."
       % (u1, t1, 100 * u1 / max(t1, 1), u2, t2, 100 * u2 / max(t2, 1)),
       "Cities whose stretch was put back as fitted: %d%s" % (len(kept), (" (" + ", ".join(kept) + ")") if kept else ""),
       "Patches put back because they lay more than %.1f px from the fitted line (two channels close together): %d" % (MAXOFF, len(far))] + \
      ["  near (%d, %d) on the 6000 grid, %d px" % f for f in sorted(far, key=lambda f: -f[2])[:40]]
open(os.path.join(WORK, "borders12_report.txt"), "w").write("\n".join(rep) + "\n"); print("\n".join(rep)); tick("done")
