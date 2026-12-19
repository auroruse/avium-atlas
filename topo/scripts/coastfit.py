"""The coast fit: the last word on which piece of the real Earth lies under each map pixel.

The warps are fitted to the overlay's borders and carried through its printed cities. They do not look at the coast
Avium actually has: the overlay is a coarse picture (one of its pixels is about 16 km) and the painted coast is a hand
trace of it, so the real coast arrives a few px off the painted one almost everywhere and tens of px off where the
overlay is crudest. The user, 18 Dec 2026: "We need to make the warp match the Avium Map 1:1 ... Use all resources
available to you - the Pangaea overlay, the cities (note that some placements COULD be slightly inaccurate)"; and, told
that the 15 Nov stretch cap was what moved real ground up to 290 km off the overlay, chose the strict match: relax.py
now only repairs folds, and squeezed relief is dealt with by truescale.py.

This solves for one smooth shift of the map, u: the ground at map position p becomes the ground the georeference has
at p + u(p). It is the field that changes the georeference least while

  - the real coast lies on the painted coast, wherever the painted coast is a real one. Which shores those are is
    read from the evidence, not assumed:
      . the overlay says where the coast was traced (painted coast within TRACED px of the overlay's own coast); such a
        shore is matched to a real shore up to the level's capture distance away, any other only to one already close;
      . real water deep inside painted land is a sea Pangaea closed (the Sea of Japan between Japan and Russia, the
        seas between the Indonesian and the Canadian Arctic islands) and real land deep under a painted sea is a sea
        Avium made (the Sahara, the Amazon, Greenland) or a coast Pangaea tore open (India's north): neither is a
        coast, and the painted coast beside them is left alone;
      . an island or a lake on one map with nothing under it on the other is left alone (pairing them up by position
        and size was measured, 18 Dec 2026: 12 islands and one lake on the whole map, not worth a rule);
  - the overlay's printed cities stay near their dots, loosely: "I think that the printed cities can move to fit the
    accurate fit." A dot the warps themselves could not honour (over 15 px off) is not used;
  - every Avium city that stood on a drawn river has its real river pass through it (what nudge.py did, now in the
    same solve, so a river city at a river mouth and the coast beside it do not pull against each other). The Avium
    cities standing on their stat donor are not used: "Some cities aren't at their donor's exact location and are
    moved around" (they scatter about 25 km whatever the georeference).

Coarse to fine: at each level both coasts are compared as smooth as the level's nodes are far apart, so a broad offset
is taken up broadly and only what is left is matched finely. Every step is a least-squares solve (Gauss-Newton on the
coasts' signed distances, Tukey weights so a shore with no counterpart drops out, conjugate gradients with the
smoothness operator inverted by cosine transform). A step that would fold or crush the ground is cut back.

Measured 18 Dec 2026, share of the overlay-traced coast within 1 px of the real coast: the old capped georeference 28%,
this on the repaired warp about 68% (74% within 3 px); a tenth of that coast has no real coast behind it at all, and
most of the rest is archipelago the overlay closed up.

-> work/mapshift.npy (3000x3000x2 float32: x and y shift in px of the 6000 grid, at the centre of every 2x2 block)
   work/coastfit_report.json; --diag writes work/coastfit_diag.npz, the fitted coast px by px
shift.py then carries the rivers and the elevation through it."""
import sys, json, time, csv, pickle; sys.path.insert(0, __import__("os").path.dirname(__file__))
from common import *
from scipy import ndimage as ndi
from scipy.fft import dctn, idctn
from scipy.sparse import csr_matrix
from scipy.spatial import cKDTree

N = 6000
KAPPA = 3.0                    # weight of the coast per px of its length (about 1/sigma^2 with sigma 0.6 px)
LAM1, BEND, LSCREEN, REACHN = 0.2, 0.45, 250.0, 12.0
# each level adds a correction of its own: stiff between neighbouring nodes (BEND), a membrane beyond, and forgotten
# past REACHN nodes or LSCREEN px, whichever is nearer. So a broad offset is taken up broadly by the coarse levels and
# what the fine levels add stays beside the coast it answers.
FACING = 0.3                   # a painted shore only answers to a real shore facing the same way (cosine between their normals)
TRACED, LOOSE = 12.0, 8.0      # px: a painted coast this near the overlay's coast was traced from it; any other coast is only matched this near
PRINTED = dict(w=1.0, tol=3.0, cut=15.0)      # overlay city dots: held loosely, to within the overlay's own pixel; one the warps left further off than cut is not used
RIVER = dict(w=20.0, tol=0.0, cut=25.0)       # a river through its city (nudge.py's REACH)
ON = 4.0                                       # px: a city this near a drawn river stood on it
LEVELS = [dict(h=40, s=4, sig=8.0, c=48.0, B=8.0, it=6), dict(h=20, s=2, sig=4.0, c=32.0, B=4.0, it=5), dict(h=10, s=1, sig=2.0, c=20.0, B=2.0, it=5),
          dict(h=5, s=1, sig=1.0, c=10.0, B=1.0, it=4), dict(h=2, s=1, sig=0.0, c=6.0, B=1.0, it=5)]        # h: px between nodes; s: px of the grid the coasts are compared on
SHAPE, AREA = 4.0, (0.25, 4.0)  # the fit may not pull the ground more than SHAPE times longer one way than the other, nor change its area past AREA
t0 = time.time()
def tick(s): print("[%5.0f s] %s" % (time.time() - t0, s), flush=True)

# ------------------------------------------------------------------ helpers
def sdf(m):
    """signed distance to the land/sea interface, in px of the mask: + on land"""
    return np.where(m, ndi.distance_transform_edt(m) - 0.5, 0.5 - ndi.distance_transform_edt(~m)).astype(np.float32)
def block(a, s):
    return a if s == 1 else a.reshape(a.shape[0] // s, s, a.shape[1] // s, s).mean(axis=(1, 3))
def upsample(a, m):
    """bilinear from the centres of an n x n grid to the centres of an m x m one over the same square, held constant past the outer nodes"""
    n = a.shape[0]
    if m == n: return a
    g = (np.arange(m) + 0.5) * n / m - 0.5; i0 = np.clip(np.floor(g).astype(int), 0, n - 2); t = np.clip(g - i0, 0, 1).astype(a.dtype)
    b = a[i0] * (1 - t)[:, None] + a[i0 + 1] * t[:, None]
    return b[:, i0] * (1 - t)[None] + b[:, i0 + 1] * t[None]
def lap(a):
    """graph Laplacian on the node grid, free edges (the cosine transform diagonalises it)"""
    out = np.zeros_like(a)
    d = a[1:] - a[:-1]; out[1:] += d; out[:-1] -= d
    d = a[:, 1:] - a[:, :-1]; out[:, 1:] += d; out[:, :-1] -= d
    return out
def tukey(r, c):
    q = np.clip(1 - (r / c) ** 2, 0, None); return q * q
def nodes(x, y, h, n):
    """bilinear weights of the four nodes round each point -> (node index, weight) x4"""
    gx = np.clip(x / h - 0.5, 0, n - 1); gy = np.clip(y / h - 0.5, 0, n - 1)
    j0 = np.clip(np.floor(gx).astype(np.int64), 0, n - 2); i0 = np.clip(np.floor(gy).astype(np.int64), 0, n - 2); tx = gx - j0; ty = gy - i0
    return [(i0 * n + j0, (1 - ty) * (1 - tx)), (i0 * n + j0 + 1, (1 - ty) * tx), ((i0 + 1) * n + j0, ty * (1 - tx)), ((i0 + 1) * n + j0 + 1, ty * tx)]
def at(u, x, y, h):
    n = u.shape[0]; out = np.zeros((len(x), 2))
    for k, b in nodes(x, y, h, n): out += u.reshape(-1, 2)[k] * b[:, None]
    return out
def strain(u, h):
    """what the shift does to the shape of each cell of the node grid (the worse of its two triangles):
    -> how much longer one way than the other, area kept (1 = unchanged, <= 0 = folded)"""
    a, b, c, d = u[:-1, :-1], u[:-1, 1:], u[1:, :-1], u[1:, 1:]; out = []
    for ex, ey in (((b - a) / h, (c - a) / h), ((d - c) / h, (d - b) / h)):
        f11 = 1 + ex[..., 0]; f12 = ey[..., 0]; f21 = ex[..., 1]; f22 = 1 + ey[..., 1]
        det = f11 * f22 - f12 * f21; q = f11 * f11 + f12 * f12 + f21 * f21 + f22 * f22
        disc = np.sqrt(np.maximum(q * q / 4 - det * det, 0)); s1 = np.sqrt(q / 2 + disc); s2 = np.sqrt(np.maximum(q / 2 - disc, 1e-12))
        out.append((np.where(det > 0, s1 / s2, np.inf), det))
    return np.maximum(out[0][0], out[1][0]), np.minimum(out[0][1], out[1][1]), np.maximum(out[0][1], out[1][1])
def sound(u, h):
    r, lo, hi = strain(u, h); return (r <= SHAPE) & (lo >= AREA[0]) & (hi <= AREA[1])
def limited(u, d, h):
    """the step, no node moving more than half a node spacing (2 px at least), and halved round any cell it would
    bend out of shape until it no longer does -> the step taken, the nodes that were cut back"""
    lim = max(0.5 * h, 2.0); d = d * np.minimum(1, lim / np.maximum(np.hypot(d[..., 0], d[..., 1]), 1e-9))[..., None]
    t = np.ones(u.shape[:2]); was = ~sound(u, h)                              # cells already past the limit (from a coarser level): not made worse
    def worse(un):
        r0, lo0, hi0 = strain(u, h); r1, lo1, hi1 = strain(un, h)
        return ~sound(un, h) & (~was | (r1 > r0 + 1e-6) | (lo1 < lo0 - 1e-6) | (hi1 > hi0 + 1e-6))
    for k in range(8):
        bad = worse(u + d * t[..., None])
        if not bad.any(): break
        nb = np.zeros(u.shape[:2], bool); nb[:-1, :-1] |= bad; nb[:-1, 1:] |= bad; nb[1:, :-1] |= bad; nb[1:, 1:] |= bad
        f = np.clip(ndi.gaussian_filter(ndi.binary_dilation(nb, iterations=2).astype(np.float64), 1.5) * 1.6, 0, 1)
        t *= 1 - (0.5 if k < 6 else 1.0) * f
    return d * t[..., None], t < 0.999

# ------------------------------------------------------------------ the two maps
A6 = read_png(os.path.join(LAYERS, "mono.png"))[:, :, 0] > 0
own = np.load(os.path.join(WORK, "own.npy")); flon = np.load(os.path.join(WORK, "fwd_lon.npy")); flat = np.load(os.path.join(WORK, "fwd_lat.npy"))
real = np.load(os.path.join(WORK, "real_unit.npy"), mmap_mode="r")
def real_land():
    """the georeference's real land at every px of the 6000 grid, and where it knows anything"""
    ok = np.isfinite(flon) & (own > 0); lo = np.radians(np.nan_to_num(flon)); la = np.radians(np.nan_to_num(flat))
    V = np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], -1).astype(np.float32)
    _, (iy, ix) = ndi.distance_transform_edt(~ok, return_indices=True); Vf = V[iy, ix]; del V
    seam = ndi.maximum_filter(own, 3) != ndi.minimum_filter(own, 3)             # two regions meet: no blending across
    g = (np.arange(N) + 0.5) / 2 - 0.5; out = np.zeros((N, N), bool); known = np.zeros((N, N), bool)
    for r0 in range(0, N, 1000):
        gy, gx = np.meshgrid(g[r0:r0 + 1000], g, indexing="ij")
        v = np.stack([ndi.map_coordinates(Vf[..., k], [gy, gx], order=1, mode="nearest") for k in range(3)], -1)
        sm = ndi.map_coordinates(seam.view(np.uint8), [gy, gx], order=0, mode="nearest") > 0
        if sm.any(): v[sm] = np.stack([ndi.map_coordinates(Vf[..., k], [gy[sm], gx[sm]], order=0, mode="nearest") for k in range(3)], -1)
        v /= np.linalg.norm(v, axis=-1, keepdims=True)
        r = np.clip(((90 - np.degrees(np.arcsin(np.clip(v[..., 2], -1, 1)))) * 60).astype(int), 0, 10799); c = np.clip(((np.degrees(np.arctan2(v[..., 1], v[..., 0])) + 180) * 60).astype(int), 0, 21599)
        out[r0:r0 + 1000] = real[r, c] > 0; known[r0:r0 + 1000] = ndi.map_coordinates(ok.view(np.uint8), [gy, gx], order=0, mode="nearest") > 0
    return out, known
R6, K6 = real_land(); tick("real land through the georeference: %.1f%% of the map known" % (100 * K6.mean()))
phiO = sdf((np.load(os.path.join(WORK, "region.npy")) > 0).repeat(2, 0).repeat(2, 1))        # the overlay's own coast

# ------------------------------------------------------------------ cities
def place_of(rows):
    """real place (region, lon, lat) -> where the georeference has it now, 6000 grid; nan if not on the map"""
    out = np.full((len(rows), 2), np.nan); la_ = np.radians(flat); lo_ = np.radians(flon)
    for b in np.unique(rows[:, 0]).astype(int):
        m = (own == b) & np.isfinite(flon); ii, jj = np.nonzero(m)
        if len(ii) < 4: continue
        P = np.stack([np.cos(la_[m]) * np.cos(lo_[m]), np.cos(la_[m]) * np.sin(lo_[m]), np.sin(la_[m])], 1).astype(np.float64)
        s = np.nonzero(rows[:, 0] == b)[0]; lo = np.radians(rows[s, 1]); la = np.radians(rows[s, 2]); q = np.stack([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)], 1)
        d, k = cKDTree(P).query(q); i = ii[k]; j = jj[k]
        def vec(i_, j_):
            i_ = np.clip(i_, 0, 2999); j_ = np.clip(j_, 0, 2999); good = m[i_, j_]
            return np.stack([np.cos(la_[i_, j_]) * np.cos(lo_[i_, j_]), np.cos(la_[i_, j_]) * np.sin(lo_[i_, j_]), np.sin(la_[i_, j_])], 1), good
        c0 = P[k]; (ax, gx1), (bx, gx0) = vec(i, j + 1), vec(i, j - 1); (ay, gy1), (by, gy0) = vec(i + 1, j), vec(i - 1, j)
        Jx = np.where((gx1 & gx0)[:, None], (ax - bx) / 2, np.where(gx1[:, None], ax - c0, np.where(gx0[:, None], c0 - bx, 0)))
        Jy = np.where((gy1 & gy0)[:, None], (ay - by) / 2, np.where(gy1[:, None], ay - c0, np.where(gy0[:, None], c0 - by, 0)))
        dq = q - c0; a11 = (Jx * Jx).sum(1); a12 = (Jx * Jy).sum(1); a22 = (Jy * Jy).sum(1); b1 = (Jx * dq).sum(1); b2 = (Jy * dq).sum(1); det = a11 * a22 - a12 * a12; okd = det > 1e-18
        da = np.clip(np.where(okd, (b1 * a22 - b2 * a12) / np.where(okd, det, 1), 0), -1.5, 1.5); db = np.clip(np.where(okd, (a11 * b2 - a12 * b1) / np.where(okd, det, 1), 0), -1.5, 1.5)
        near = d * 6371.0 < 8
        out[s[near]] = np.stack([2 * (j + da) + 1, 2 * (i + db) + 1], 1)[near]
    return out
lm = np.load(os.path.join(WORK, "landmarks.npy")); av = np.load(os.path.join(WORK, "avium_anchors.npy"))
def anchors(rows, name):
    q = place_of(rows[:, [0, 3, 4]]); ok = np.isfinite(q[:, 0]); pos = rows[ok, 1:3]; tgt = q[ok] - pos; d = np.hypot(*tgt.T)
    print("  %s: %d on the map | now off their mark by: median %.1f px, 90%% %.1f, over 15 px: %d" % (name, ok.sum(), np.median(d), np.percentile(d, 90), (d > 15).sum()))
    return pos, tgt
P_pos, P_tgt = anchors(lm, "printed cities"); D_pos, D_tgt = anchors(av, "Avium cities on their donor")
keep = np.hypot(*P_tgt.T) <= PRINTED["cut"]; P_far = (P_pos[~keep], P_tgt[~keep]); P_pos, P_tgt = P_pos[keep], P_tgt[keep]
drawn = read_png(os.path.join(LAYERS, "rivers-drawn.PNG" if os.path.exists(os.path.join(LAYERS, "rivers-drawn.PNG")) else "rivers.PNG"))[..., 3] > 0
ddr = ndi.distance_transform_edt(~drawn); del drawn
crow = [r for r in csv.DictReader(open(os.path.join(MAP, "src", "data", "coordinates.tsv"), encoding="utf-8"), delimiter="\t") if r["KIND"] == "city" and r["X"]]
cxy = np.array([[float(r["X"]), float(r["Y"])] for r in crow])
onriv = (ddr[np.clip(cxy[:, 1].round().astype(int), 0, N - 1), np.clip(cxy[:, 0].round().astype(int), 0, N - 1)] <= ON) & np.array([r["NATION"] != "Eivorie" for r in crow]); del ddr
lines = pickle.load(open(os.path.join(WORK, "river_lines.pkl"), "rb"))
def dense(p):
    k = int(max(np.hypot(np.diff(p[:, 0]), np.diff(p[:, 1])).sum() * 2, 2)); t = np.linspace(0, len(p) - 1, k)
    return np.stack([np.interp(t, np.arange(len(p)), p[:, 0]), np.interp(t, np.arange(len(p)), p[:, 1])], 1)
RIVP = np.concatenate([dense(l[2]) for l in lines]); RIVT = cKDTree(RIVP)
C_pos = cxy[onriv]; d0, _ = RIVT.query(C_pos); C_pos = C_pos[d0 <= RIVER["cut"]]; C_names = [f'{r["NAME"]} ({r["NATION"]})' for r, o in zip(crow, onriv) if o]
C_miss = [n for n, d in zip(C_names, d0) if d > RIVER["cut"]]
print("  river cities: %d stood on a drawn river, %d have a real river within %.0f px (median %.1f px off it)" % (onriv.sum(), len(C_pos), RIVER["cut"], np.median(d0[d0 <= RIVER["cut"]])))

def point_rows(u, h):
    """the printed cities' and the river cities' pulls at the current shift -> x, y, gx, gy, residual, weight"""
    X, Y, GX, GY, Rr, Ww = [], [], [], [], [], []
    e = at(u, P_pos[:, 0], P_pos[:, 1], h) - P_tgt; d = np.hypot(*e.T); live = d > PRINTED["tol"]; n_ = e[live] / d[live, None]
    X.append(P_pos[live, 0]); Y.append(P_pos[live, 1]); GX.append(n_[:, 0]); GY.append(n_[:, 1]); Rr.append(d[live] - PRINTED["tol"]); Ww.append(np.full(live.sum(), PRINTED["w"]))
    if len(C_pos):
        src = C_pos + at(u, C_pos[:, 0], C_pos[:, 1], h); d, k_ = RIVT.query(src); e = src - RIVP[k_]; live = (d > 0.05) & (d < RIVER["cut"]); n_ = e[live] / d[live, None]
        X.append(C_pos[live, 0]); Y.append(C_pos[live, 1]); GX.append(n_[:, 0]); GY.append(n_[:, 1]); Rr.append(d[live]); Ww.append(np.full(live.sum(), RIVER["w"]))
    return [np.concatenate(v) for v in (X, Y, GX, GY, Rr, Ww)]

# ------------------------------------------------------------------ one level
def registered(u, L, S):
    """the real land as the map has it under the shift u, on the level's image grid, cleared of what has no counterpart
    -> H (land), the shore px that were decided here and not read from the Earth, counts"""
    h, s, c = L["h"], L["s"], L["c"]; m = N // s
    ux = upsample(u[..., 0].astype(np.float32), m); uy = upsample(u[..., 1].astype(np.float32), m)
    g = (np.arange(m, dtype=np.float32) + 0.5)
    cy = g[:, None] + uy / s - 0.5; cx = g[None, :] + ux / s - 0.5; del ux, uy
    land = ndi.map_coordinates(S["Rf"], [cy, cx], order=1, mode="nearest", output=np.float32) > 0.5
    known = ndi.map_coordinates(S["Kf"], [cy, cx], order=1, mode="constant", cval=0.0, output=np.float32) > 0.98; del cy, cx
    As, phiA = S["As"], S["phiA"]
    H = np.where(known, land, As); del land
    sg = max(L["sig"], 0.6) / s
    H = ndi.gaussian_filter(H.astype(np.float32), sg) > 0.5
    fake = ~known
    # a sea Pangaea closed: real water deep inside painted land, and its mouth
    Uw = ~H & As; seed = Uw & (phiA > c)
    if seed.any(): f = Uw & (ndi.distance_transform_edt(~seed) * s <= c + 2); H |= f; fake |= f
    # a sea Avium made, or land Avium does not have: real land deep under painted sea, and its edge
    Ul = H & ~As; seed = Ul & (phiA < -c)
    if seed.any(): f = Ul & (ndi.distance_transform_edt(~seed) * s <= c + 2); H &= ~f; fake |= f
    del Uw, Ul, seed
    # real islands and real lakes the painted map has nothing under
    lab, k = ndi.label(H); cnt = np.bincount(lab.ravel(), minlength=k + 1); on = np.bincount(lab.ravel(), weights=As.ravel(), minlength=k + 1)
    bad = on < 0.2 * cnt; bad[0] = False; f = bad[lab]; H &= ~f; fake |= f; ni = int(bad.sum())
    lab, k = ndi.label(~H); cnt = np.bincount(lab.ravel(), minlength=k + 1); on = np.bincount(lab.ravel(), weights=(~As).ravel(), minlength=k + 1)
    bad = on < 0.2 * cnt; bad[0] = False; f = bad[lab]; H |= f; fake |= f; nl = int(bad.sum()); del lab, f
    # the shores that were decided here: where land meets water and either side is not read from the Earth
    shore = (H & ndi.binary_dilation(~H)) | (~H & ndi.binary_dilation(H))
    return H, shore & ndi.binary_dilation(fake), ni, nl

def setup(L):
    h, s = L["h"], L["s"]; m = N // s
    S = dict(Rf=block(R6.astype(np.float32), s), Kf=block(K6.astype(np.float32), s))
    As = block(A6.astype(np.float32), s)
    As = (ndi.gaussian_filter(As, L["sig"] / s) if L["sig"] > 0 else As) > 0.5
    dl, il = ndi.distance_transform_edt(As, return_indices=True); dw, iw = ndi.distance_transform_edt(~As, return_indices=True)
    phiA = (np.where(As, dl - 0.5, 0.5 - dw) * s).astype(np.float32); del dl, dw
    band = np.abs(phiA) <= L["B"]; bi, bj = np.nonzero(band)
    labL, kl = ndi.label(As); labW, kw = ndi.label(~As)
    # each band px: the painted land piece and the painted water piece that meet at it
    pl = np.where(As[bi, bj], labL[bi, bj], labL[iw[0][bi, bj], iw[1][bi, bj]]); pw = np.where(As[bi, bj], labW[il[0][bi, bj], il[1][bi, bj]], labW[bi, bj]); del il, iw
    traced = np.abs(phiO[s // 2::s, s // 2::s][bi, bj]) <= TRACED
    gay, gax = np.gradient(phiA, s); S.update(nax=gax[bi, bj].astype(np.float64), nay=gay[bi, bj].astype(np.float64)); del gay, gax
    S.update(As=As, phiA=phiA, bi=bi, bj=bj, labL=labL, labW=labW, aL=np.bincount(labL.ravel(), minlength=kl + 1), aW=np.bincount(labW.ravel(), minlength=kw + 1), pl=pl, pw=pw,
             traced=traced, cap=np.where(traced, L["c"], min(L["c"], LOOSE)), x=(bj + 0.5) * s, y=(bi + 0.5) * s, pa=phiA[bi, bj], w0=KAPPA * s * s / (2 * L["B"]))
    return S

def coast_rows(u, L, S):
    h, s = L["h"], L["s"]; bi, bj = S["bi"], S["bj"]
    H, fake, ni, nl = registered(u, L, S)
    onL = np.bincount(S["labL"].ravel(), weights=H.ravel(), minlength=len(S["aL"])); onW = np.bincount(S["labW"].ravel(), weights=(~H).ravel(), minlength=len(S["aW"]))
    badL = onL < 0.2 * S["aL"]; badW = onW < 0.2 * S["aW"]                           # painted islands and lakes with nothing real under them
    psi = sdf(H) * s; gy, gx = np.gradient(psi, s)
    dfake = (ndi.distance_transform_edt(~fake)[bi, bj] * s) if fake.any() else np.full(len(bi), 1e9)
    p = psi[bi, bj]; r = p - S["pa"]; gx_ = gx[bi, bj].astype(np.float64); gy_ = gy[bi, bj].astype(np.float64)
    live = ~(badL[S["pl"]] | badW[S["pw"]]) & (dfake > np.abs(p) + 1.5 * s)        # the nearest real shore is a real one
    facing = (gx_ * S["nax"] + gy_ * S["nay"]) / np.maximum(np.hypot(gx_, gy_) * np.hypot(S["nax"], S["nay"]), 1e-9) >= FACING
    w = S["w0"] * tukey(r, S["cap"]) * live * facing
    S["dbg"] = dict(x=S["x"], y=S["y"], pa=S["pa"], r=r, w=w / S["w0"], unmatched_piece=badL[S["pl"]] | badW[S["pw"]], not_a_coast=dfake <= np.abs(p) + 1.5 * s, facing=facing, traced=S["traced"])
    stat = dict(real_islands_dropped=ni, real_lakes_dropped=nl, painted_islands_unmatched=int(badL.sum()), painted_lakes_unmatched=int(badW.sum()))
    return (S["x"], S["y"], gx_, gy_, r.astype(np.float64), w.astype(np.float64)), live, stat

def solve(v, rows, h):
    """one Gauss-Newton step: the change that best answers the residuals, smoothness counted on the level's whole correction v"""
    n = v.shape[0]; x, y, gx, gy, r, w = rows; k = w > 0; x, y, gx, gy, r, w = x[k], y[k], gx[k], gy[k], r[k], w[k]; M = len(r)
    ri, ci, vv = [], [], []
    for node, b in nodes(x, y, h, n):
        ri += [np.arange(M), np.arange(M)]; ci += [2 * node, 2 * node + 1]; vv += [b * gx, b * gy]
    J = csr_matrix((np.concatenate(vv), (np.concatenate(ri), np.concatenate(ci))), shape=(M, 2 * n * n)); Jt = J.T.tocsr()
    c1, c2, c3 = LAM1, BEND, LAM1 * (h / min(LSCREEN, REACHN * h)) ** 2
    def reg(a): l = lap(a); return c1 * l + c2 * lap(l) + c3 * a
    dg = np.asarray(Jt.multiply(Jt).dot(w)).ravel().reshape(n, n, 2); has = ndi.binary_dilation(dg.sum(-1) > 0, iterations=3)
    def op(a): return reg(a) + Jt.dot(w * J.dot(a.ravel())).reshape(n, n, 2)
    rhs = -(Jt.dot(w * r).reshape(n, n, 2) + reg(v))
    kk = np.arange(n); mu = (2 - 2 * np.cos(np.pi * kk / n))[:, None] + (2 - 2 * np.cos(np.pi * kk / n))[None, :]
    den = c1 * mu + c2 * mu * mu + c3 + float(dg[has].mean()) / 2
    def pre(a): return np.stack([idctn(dctn(a[..., k_], norm="ortho", workers=-1) / den, norm="ortho", workers=-1) for k_ in range(2)], -1)
    xk = np.zeros_like(v); rk = rhs.copy(); zk = pre(rk); pk = zk.copy(); rz = float((rk * zk).sum()); b0 = float(np.sqrt((rhs * rhs).sum())); it = 0
    for it in range(1, 301):
        Ap = op(pk); al = rz / float((pk * Ap).sum()); xk += al * pk; rk -= al * Ap
        if np.sqrt((rk * rk).sum()) <= 1e-3 * b0: break
        zk = pre(rk); rz2 = float((rk * zk).sum()); pk = zk + (rz2 / rz) * pk; rz = rz2
    return xk, it

report = {"levels": []}
u = np.zeros((N // LEVELS[0]["h"],) * 2 + (2,))
if "--diag" in sys.argv:
    # the finished fit's coast, px by px, for look sheets: work/coastfit_diag.npz
    u = np.load(os.path.join(WORK, "mapshift.npy")).astype(np.float64); L = LEVELS[-1]; S = setup(L); coast_rows(u, L, S)
    np.savez(os.path.join(WORK, "coastfit_diag.npz"), P_pos=P_pos, P_tgt=P_tgt, P_far_pos=P_far[0], P_far_tgt=P_far[1], D_pos=D_pos, D_tgt=D_tgt, C_pos=C_pos, **S["dbg"]); sys.exit()
for li, L in enumerate(LEVELS):
    h = L["h"]; n = N // h
    if u.shape[0] != n: u = np.stack([upsample(u[..., k], n) for k in range(2)], -1)
    S = setup(L); tick("level %d: nodes every %d px, coasts compared at %d px smooth, capture %d px | %d band px" % (li, h, L["sig"], L["c"], len(S["bi"])))
    v = np.zeros_like(u); u0 = u; held = np.zeros((n, n), bool)
    for it in range(L["it"]):
        crow_, live, stat = coast_rows(u, L, S); prow = point_rows(u, h)
        rows = [np.concatenate([a, b]) for a, b in zip(crow_, prow)]
        d, cg = solve(v, rows, h); step = float(np.hypot(d[..., 0], d[..., 1]).max())
        d, hold = limited(u, d, h); held |= hold; v = v + d; u = u0 + v
        r, w = crow_[4], crow_[5]; inl = w > 0.05 * S["w0"]
        tick("  step %d: coast px matched %d of %d live | their offset: median %.2f px, 90%% %.2f | asked %.1f px, taken %.1f | cg %d | worst shape %.2f, least area %.2f, nodes cut back %d | %s"
             % (it, inl.sum(), live.sum(), np.median(np.abs(r[inl])) if inl.any() else 0, np.percentile(np.abs(r[inl]), 90) if inl.any() else 0, step, float(np.hypot(d[..., 0], d[..., 1]).max()), cg, *(lambda q: (float(np.max(q[0][np.isfinite(q[0])])), float(q[1].min())))(strain(u, h)), hold.sum(), stat))
    crow_, live, stat = coast_rows(u, L, S); r, w = crow_[4], crow_[5]; inl = w > 0.05 * S["w0"]
    report["levels"].append(dict(h=h, band=len(r), live=int(live.sum()), matched=int(inl.sum()), median=float(np.median(np.abs(r[inl]))), p90=float(np.percentile(np.abs(r[inl]), 90)),
                                 held_nodes=int(held.sum()), **stat))
    np.save(os.path.join(WORK, "coastfit_level%d.npy" % li), u.astype(np.float32))
np.save(os.path.join(WORK, "mapshift.npy"), u.astype(np.float32))
mag = np.hypot(u[..., 0], u[..., 1]); land3 = block(A6.astype(np.float32), 2) > 0.5
e = at(u, P_pos[:, 0], P_pos[:, 1], 2) - P_tgt; dp = np.hypot(*e.T); e = at(u, D_pos[:, 0], D_pos[:, 1], 2) - D_tgt; dd = np.hypot(*e.T)
dr, _ = RIVT.query(C_pos + at(u, C_pos[:, 0], C_pos[:, 1], 2))
report.update(shift_px=dict(median_on_land=float(np.median(mag[land3])), p90=float(np.percentile(mag[land3], 90)), p99=float(np.percentile(mag[land3], 99)), max=float(mag.max()), moved_over_1px=float((mag[land3] > 1).mean())),
              shape=dict(limit=SHAPE, area=AREA, cells_past_shape_limit=float((strain(u, 2)[0] > SHAPE + 0.02).mean()), least_area=float(strain(u, 2)[1].min())),
              printed_cities=dict(n=len(dp), before_median=float(np.median(np.hypot(*P_tgt.T))), after_median=float(np.median(dp)), after_p90=float(np.percentile(dp, 90)), after_over_15=int((dp > 15).sum())),
              donor_cities=dict(n=len(dd), before_median=float(np.median(np.hypot(*D_tgt.T))), after_median=float(np.median(dd)), after_p90=float(np.percentile(dd, 90))),
              river_cities=dict(on_a_drawn_river=int(onriv.sum()), calibrated=len(C_pos), within_1px=int((dr <= 1).sum()), within_3px=int((dr <= 3).sum()), no_real_river_within_reach=C_miss))
json.dump(report, open(os.path.join(WORK, "coastfit_report.json"), "w"), ensure_ascii=False, indent=1)
tick("shift on land: median %.1f px, 90%% %.1f, 99%% %.1f, max %.1f | least area %.2f" % (report["shift_px"]["median_on_land"], report["shift_px"]["p90"], report["shift_px"]["p99"], report["shift_px"]["max"], report["shape"]["least_area"]))
print("printed cities off their mark: median %.1f -> %.1f px (90%% %.1f) | Avium cities off their donor: median %.1f -> %.1f px | river cities within 1 px of their river: %d of %d"
      % (report["printed_cities"]["before_median"], report["printed_cities"]["after_median"], report["printed_cities"]["after_p90"], report["donor_cities"]["before_median"], report["donor_cities"]["after_median"], (dr <= 1).sum(), len(dr)))
