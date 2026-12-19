"""Relief the overlay squeezes, laid true to scale.

The warps follow the overlay exactly (18 Dec 2026: "We need to make the warp match the Avium Map 1:1"), and the overlay
squeezes parts of the world two- and threefold (Guandong, Nichirin's north, the peninsulas). Followed exactly, real
ridges come out there as streaks; the stretch cap that used to prevent it moved the ground itself up to 290 km and was
given up for the exact match. So the squeeze is dealt with where it shows, the way colour.py deals with it in the
imagery and from the same cells:

  - everything broader than SPLIT px stays where the warp puts it: ranges, plateaus, basins and the great valleys are
    1:1 with the overlay, and so are the coast and the rivers' courses;
  - everything finer comes from the real relief round the same place laid on the map unstretched, in ragged cells
    about 110 km across (colour.cells: each has one rigid placement, turned as the warp turns there). Only the
    relief's fine band is read there, and it is taken off the real elevation on the Earth's own grid, so a cell carries
    no level of its own and two cells meet without a step. A cell laid true to scale on a narrow land (Japan) runs
    off the real coast: out to REACH km it reads the land's relief mirrored across that shore, as assemble.py reads
    elevation there; past that it has nothing to give and the warp's own fine band stays;
  - by how much: nothing below a stretch of 1.7, all of it from 2.2 (colour.ISO_FROM, ISO_FULL), so the imagery's
    forests stand on the ridges this lays.

Beside a real river nothing is laid from a cell (place.py's river corridor, through colour.iso_weight): a valley and
the gap a river cuts through a ridge are fine relief, and laid from a cell they stand a few km from the river. The
first build without the corridor showed it: river length reaching the sea fell from 96% to 87% and carve.py cut three
times as much deep gorge. So along its rivers squeezed ground keeps the warp's own relief, valley under river.

-> work/ereal_ts.npy (float32 m, 12000x12000): ereal_adj.npy with the squeezed ground's fine band replaced. Real sea
   (under 2 m) is left as it is, and land stays land. terrain.py reads it."""
import sys, time; sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *
from scipy import ndimage as ndi
import colour as C
OUT = 12000
SPLIT = 8.0                     # px: relief broader than this follows the warp; finer comes from the cells
FEATHER = 5.0                   # px either side of a seam over which two cells' relief cross-fades
KM = 1.75                       # real km per map px where the cells are laid (colour.cells holds each to 1.2-2.3)
REACH = float(os.environ.get("TS_REACH", 150.0))                   # km off a real shore to which a cell reads the land's relief mirrored across it
BAND = 240                      # rows of the 60s grid smoothed at a time, each with its own latitude's east-west spacing

def fine_band():
    """the real relief finer than SPLIT px of the map, on the 60s grid: land only, zero at sea and at its own mean;
    and how far each place can be read for it (1 inland, 0 at sea and on the last of the shore)"""
    f = os.path.join(WORK, "dem60_fine_%g.npy" % SPLIT); fa = os.path.join(WORK, "dem60_fine_%g_on.npy" % SPLIT)
    if os.path.exists(f) and os.path.exists(fa): return np.load(f, mmap_mode="r"), np.load(fa, mmap_mode="r")
    dem = np.load(os.path.join(WORK, "dem60.npy")).astype(np.float32); L = (dem > 0).astype(np.float32); out = np.zeros_like(dem); on = np.zeros(dem.shape, np.uint8)
    sr = SPLIT * KM / 1.8532; pad = int(4 * sr) + 2
    for r0 in range(0, 10800, BAND):
        a0, a1 = max(r0 - pad, 0), min(r0 + BAND + pad, 10800); lat = 90 - (r0 + BAND / 2) / 60.0
        sg = (sr, sr / max(np.cos(np.radians(lat)), 0.08)); d = dem[a0:a1] * L[a0:a1]
        num = ndi.gaussian_filter(d, sg, mode=("nearest", "wrap")); den = ndi.gaussian_filter(L[a0:a1], sg, mode=("nearest", "wrap"))
        o = slice(r0 - a0, r0 - a0 + BAND); k = L[r0:r0 + BAND] * C._ss((den[o] - 0.25) / 0.35)
        out[r0:r0 + BAND] = (dem[r0:r0 + BAND] - num[o] / np.maximum(den[o], 0.05)) * k; on[r0:r0 + BAND] = np.round(k * 255)
    # off the real shore: the land's fine band mirrored across it (the mirror point from the smooth distance field, as in assemble.py)
    SD = np.load(os.path.join(WORK, "seadist.npy")); n = int(REACH / 1.8532)
    for r0 in range(0, 10800, 1200):
        a0, a1 = max(r0 - 2, 0), min(r0 + 1202, 10800); sd = SD[a0:a1]; gr, gc = np.gradient(sd)
        rr, cc = np.nonzero((sd[r0 - a0:r0 - a0 + 1200] > 0) & (sd[r0 - a0:r0 - a0 + 1200] <= n)); rl = rr + r0 - a0
        d = sd[rl, cc]; g = np.maximum(np.hypot(gr[rl, cc], gc[rl, cc]), 1e-6); step = 2.0 * d + 1.5
        mr = np.clip(rr + r0 - gr[rl, cc] / g * step, 0, 10799); mc = (cc - gc[rl, cc] / g * step) % 21600
        fade = 1 - C._ss((d * 1.8532 - 0.6 * REACH) / (0.4 * REACH))
        out[rr + r0, cc] = ndi.map_coordinates(out, [mr, mc], order=1, mode="grid-wrap") * fade
        on[rr + r0, cc] = np.round(ndi.map_coordinates(on, [mr, mc], order=1, mode="grid-wrap") * fade)
    np.save(f, out); np.save(fa, on); return out, on

if __name__ == "__main__":
    t0 = time.time()
    def tick(s): print("  [%4.0f s] %s" % (time.time() - t0, s), flush=True)
    E = np.load(os.path.join(WORK, "ereal_adj.npy")); has = np.load(os.path.join(WORK, "ehas_adj.npy"))
    land = ndi.gaussian_filter((read_png(os.path.join(LAYERS, "mono.png"))[:, :, 0] > 0).repeat(2, 0).repeat(2, 1).astype(np.float32), 1.8) > 0.5      # as terrain.py
    ys, xs, p1, p2, mix, w = C.cells(land, has, feather=FEATHER, offshore=False); tick("cells: %.1f%% of the land with real elevation is squeezed past %.1f" % (100 * len(ys) / (land & has).sum(), C.ISO_FROM))
    hp, on = fine_band(); tick("the real relief's fine band")
    smp = lambda a, q: ndi.map_coordinates(a, [np.clip(q[0], 0, 10799), q[1]], order=1, mode="grid-wrap", output=np.float32)
    a1 = mix * smp(on, p1) / 255.0; a2 = (1 - mix) * smp(on, p2) / 255.0; got = a1 + a2          # how much of the pixel a cell can give relief to
    fine = (a1 * smp(hp, p1) + a2 * smp(hp, p2)) / np.maximum(got, 0.05); got = C._ss(got / 0.6); del hp, on, a1, a2; tick("read in the cells")
    # the broad relief, as the warp has it: smoothed over ground that is real land, so the sea does not pull a coast down
    m = (land & has & (E >= 2.0)).astype(np.float32)
    broad = ndi.gaussian_filter(E * m, SPLIT)[ys, xs] / np.maximum(ndi.gaussian_filter(m, SPLIT)[ys, xs], 0.05); tick("the broad relief")
    k = m[ys, xs] > 0; e0 = E[ys, xs]
    new = np.where(k, np.maximum(e0 + w * got * (broad + fine - e0), 2.0), e0)
    E[ys, xs] = new; np.save(os.path.join(WORK, "ereal_ts.npy"), E)
    full = k & (w * got > 0.98); ch = np.abs(new - e0)[k]
    print("truescale: %d s | squeezed ground %.1f%% of real land (all of its fine band from the cells: %.1f%%) | height changed by: median %.0f m, 90%% %.0f, 99%% %.0f"
          % (time.time() - t0, 100 * k.sum() / m.sum(), 100 * full.sum() / m.sum(), np.median(ch), np.percentile(ch, 90), np.percentile(ch, 99)))
