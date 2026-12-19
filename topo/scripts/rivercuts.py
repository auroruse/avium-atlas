"""River pieces the user had taken off the finished map (topo/river-guides.json `cuts`), applied to a list of (rank, name, xy on
the 6000 grid): riverlayer.py runs it on its lines before drawing, and it can be run on work/rivers_final.pkl directly.
A cut finds the line of `name` (or the nameless one) passing nearest `at` (within 6 px): `drop` takes the whole line away;
`keep: before` or `keep: after` keeps only the part before or after `at`, and `rename` gives the kept part another name.
User, 18 Dec 2026: "1. Stray Donau? ... 3. Whatever that is? Fix these and PLEASE for the LOVE OF GOD don't rebuild the whole fucking thing"."""
import os, json, numpy as np
def apply(lines, guides_path):
    cuts = json.load(open(guides_path, encoding="utf-8")).get("cuts", [])
    out = [(r, n, np.asarray(xy, float)) for r, n, xy in lines]; gone = []; log = []
    for c in cuts:
        at = np.asarray(c["at"], float); best = None
        for i, (r, n, xy) in enumerate(out):
            if n != c["name"] or len(xy) < 2: continue
            d = np.hypot(*(xy - at).T); k = int(np.argmin(d))
            if d[k] <= 6 and (best is None or d[k] < best[0]): best = (d[k], i, k)
        if best is None: log.append("cut: no %r near %s" % (c["name"], c["at"])); continue
        _, i, k = best; r, n, xy = out[i]
        if c.get("drop"): gone.append(xy); out[i] = (r, n, xy[:0]); log.append("cut: dropped %r (%d pts)" % (n, len(xy))); continue
        keep, lose = (xy[:k + 1], xy[k:]) if c.get("keep") == "before" else (xy[k:], xy[:k + 1])
        gone.append(lose); out[i] = (r, c.get("rename", n), keep); log.append("cut: %r kept %d pts %s, %d gone" % (n, len(keep), c.get("keep"), len(lose)))
    return [(r, n, xy) for r, n, xy in out if len(xy) >= 2], gone, log

if __name__ == "__main__":
    # Run after riverlayer.py, before install_rivers.py: applies the cuts to work/rivers_final.pkl and erases the cut pieces from
    # work/rivers12000.png (and layers/rivers.PNG, so it also works on a map already installed), sparing every line that stays
    import sys, pickle; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from common import WORK, LAYERS, TOPO, read_png, write_png
    from scipy import ndimage as ndi
    F = pickle.load(open(os.path.join(WORK, "rivers_final.pkl"), "rb"))
    new, gone, log = apply(F, os.path.join(TOPO, "river-guides.json")); print("\n".join(log))
    def dense(p):
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; t = np.linspace(0, s[-1], int(s[-1] * 4) + 2); return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]
    for path in (os.path.join(WORK, "rivers12000.png"), os.path.join(LAYERS, "rivers.PNG")):
        if not os.path.exists(path) or not gone: continue
        img = read_png(path)
        for g in gone:
            q = dense(g * 2); x0, y0 = int(q[:, 0].min()) - 12, int(q[:, 1].min()) - 12; x1, y1 = int(q[:, 0].max()) + 13, int(q[:, 1].max()) + 13
            G = np.zeros((y1 - y0, x1 - x0), bool); G[(q[:, 1] - y0).astype(int), (q[:, 0] - x0).astype(int)] = True; K = np.zeros_like(G)
            for r, n, xy in new:
                k = dense(np.asarray(xy) * 2); m = (k[:, 0] >= x0) & (k[:, 0] < x1) & (k[:, 1] >= y0) & (k[:, 1] < y1); K[(k[m, 1] - y0).astype(int), (k[m, 0] - x0).astype(int)] = True
            er = (ndi.distance_transform_edt(~G) <= 4.5) & ((ndi.distance_transform_edt(~K) > 3.5) if K.any() else True); img[y0:y1, x0:x1, 3][er] = 0
        write_png(path + ".tmp.png", img, 1); os.replace(path + ".tmp.png", path)
    pickle.dump(new, open(os.path.join(WORK, "rivers_final.pkl"), "wb")); print("rivers_final.pkl: %d lines" % len(new))
