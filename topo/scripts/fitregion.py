"""Fit the borders to the rivers in the part of the map that changed, not the whole of it.

The fit (riverborders.py, citybanks.py, borders12.py) is local: a border moves at most a few px, onto a river beside it. So
when the drawing changes in one place, only the ground round that place needs fitting. This takes the box the drawing changed
in (against work/fit_drawn_last.PNG, the drawing the last fit started from), adds a margin, runs the three scripts on a
cropped copy of their inputs, and pastes the middle of the result (the box and most of the margin) into layers/borders.PNG,
layers/borders-6000.PNG and work/borders_snapped.PNG. The fit's noise field is one cached field over the whole map, so a piece
gets the values the whole-map fit gives it. Dots citybanks moves are written back to cities.json and places.json.

Exit 0 when done; 4 when the drawing has not changed since the last fit (nothing written); 3 when a whole-map fit is needed instead (no snapshot of the last drawing, or the box is too large).
scripts/borderfit.mjs runs this by default and falls back to the whole map on 3; `npm run borders -- --full` forces the whole map.
Nothing here is correct unless the rivers (layers/rivers.png) are the ones the last fit used: borderfit.mjs checks that.
"""
import sys, os, json, time, shutil, subprocess; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

MARGIN = 160          # px (6000 grid) between the box the drawing changed in and the edge of the piece that is fitted
KEEP = 100            # px of that margin kept when the result is pasted back: the outer 60 px are where the cut sees an edge
MAXSIDE = 2600
N = 6000
t0 = time.time()
def tick(s): print("[%4d s] %s" % (time.time() - t0, s), flush=True)

def main():
    last = os.path.join(WORK, "fit_drawn_last.PNG"); cur = os.path.join(LAYERS, "borders-drawn.PNG")
    if not (os.path.exists(last) and os.path.exists(os.path.join(LAYERS, "borders.PNG")) and os.path.exists(os.path.join(WORK, "fit_noise.npy"))):
        print("no snapshot of the last fit: whole map"); return 3
    a, b = read_png(last), read_png(cur)
    d = (a != b).any(-1)
    if not d.any(): print("the drawing has not changed since the last fit"); return 4
    ys, xs = np.nonzero(d); bx0, bx1, by0, by1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    S = int(max(bx1 - bx0, by1 - by0) + 2 * MARGIN); S += S % 2
    if S > MAXSIDE: print("the drawing changed over %d px: whole map" % S); return 3
    cx, cy = (bx0 + bx1) // 2, (by0 + by1) // 2
    x0 = int(min(max(cx - S // 2, 0), N - S)); y0 = int(min(max(cy - S // 2, 0), N - S)); x0 -= x0 % 2; y0 -= y0 % 2
    tick("changed %d px in x %d-%d, y %d-%d; fitting a %d px piece at (%d, %d)" % (d.sum(), bx0, bx1, by0, by1, S, x0, y0))

    box = os.path.join(WORK, "fitregion"); shutil.rmtree(box, ignore_errors=True)
    lay, wrk, dat = os.path.join(box, "layers"), os.path.join(box, "work"), os.path.join(box, "src", "data")
    for p in (lay, wrk, dat): os.makedirs(p)
    cr = lambda arr, k=1: arr[y0 * k:(y0 + S) * k, x0 * k:(x0 + S) * k]
    write_png(os.path.join(lay, "borders-drawn.PNG"), cr(b))
    write_png(os.path.join(lay, "base.PNG"), cr(read_png(os.path.join(LAYERS, "base.PNG"))))
    write_png(os.path.join(lay, "rivers-drawn.PNG"), cr(read_png(os.path.join(LAYERS, "rivers-drawn.PNG"))))
    write_png(os.path.join(lay, "rivers.PNG"), cr(read_png(os.path.join(LAYERS, "rivers.PNG")), 2))
    np.save(os.path.join(wrk, "land12k.npy"), np.array(np.load(os.path.join(WORK, "land12k.npy"), mmap_mode="r")[2 * y0:2 * (y0 + S), 2 * x0:2 * (x0 + S)]))
    # the cities inside the piece, in the piece's own coordinates
    inside = lambda x, y: x is not None and y is not None and x0 <= x < x0 + S and y0 <= y < y0 + S
    import csv
    rows = list(csv.reader(open(os.path.join(MAP, "src", "data", "coordinates.tsv"), encoding="utf-8"), delimiter="\t"))
    head = rows[0]; ix, iy = head.index("X"), head.index("Y")
    keep = [head]
    for r in rows[1:]:
        if r[0] == "city" and r[ix] and inside(int(float(r[ix])), int(float(r[iy]))):
            r = list(r); r[ix] = str(int(float(r[ix])) - x0); r[iy] = str(int(float(r[iy])) - y0); keep.append(r)
    with open(os.path.join(dat, "coordinates.tsv"), "w", encoding="utf-8", newline="") as f: csv.writer(f, delimiter="\t", lineterminator="\n").writerows(keep)
    cpath = os.path.join(MAP, "src", "data", "cities.json"); craw = open(cpath, encoding="utf-8").read(); cities = json.loads(craw)
    assert json.dumps(cities, indent=2, ensure_ascii=False) + "\n" == craw, "cities.json is not in the form citybanks.py writes back"
    sub_c = []
    for c in cities:
        if inside(c.get("x"), c.get("y")): c = dict(c); c["x"] -= x0; c["y"] -= y0; sub_c.append(c)
    open(os.path.join(dat, "cities.json"), "w", encoding="utf-8").write(json.dumps(sub_c, indent=2, ensure_ascii=False) + "\n")
    ids = {c["id"] for c in sub_c}
    pl = [dict(q, x=q["x"] - x0, y=q["y"] - y0) for q in json.load(open(os.path.join(MAP, "src", "data", "places.json"))) if q["id"] in ids]
    open(os.path.join(dat, "places.json"), "w").write("[\n" + ",\n".join("  " + json.dumps(q, separators=(",", ":")) for q in pl) + "\n]\n")
    before = {c["id"]: (c["x"], c["y"]) for c in sub_c}
    tick("cropped the inputs (%d cities)" % len(sub_c))

    env = dict(os.environ, FIT_N=str(S), FIT_OFF="%d,%d" % (x0, y0), FIT_LAYERS=lay, FIT_WORK=wrk, FIT_MAP=box, FIT_NOISE=os.path.join(WORK, "fit_noise.npy"))
    for script, *args in (("riverborders.py",), ("citybanks.py", "write"), ("borders12.py",)):
        r = subprocess.run([sys.executable, "-I", os.path.join(os.path.dirname(os.path.abspath(__file__)), script), *args], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        if r.returncode: print(r.stdout[-3000:]); raise SystemExit("%s failed on the piece (exit %d); nothing was written" % (script, r.returncode))
        tick("%s done" % script)

    # the middle of the piece goes back; the margin is only there so the cut sees the ground round the changes
    lo_x = x0 + (KEEP if x0 > 0 else 0); hi_x = x0 + S - (KEEP if x0 + S < N else 0)
    lo_y = y0 + (KEEP if y0 > 0 else 0); hi_y = y0 + S - (KEEP if y0 + S < N else 0)

    # dots citybanks moved, back to the whole map: only those standing in the middle, whose borders are kept
    after = {c["id"]: (c["x"], c["y"]) for c in json.load(open(os.path.join(dat, "cities.json"), encoding="utf-8"))}
    kept = lambda i: lo_x <= before[i][0] + x0 < hi_x and lo_y <= before[i][1] + y0 < hi_y
    moved = {i: (after[i][0] + x0, after[i][1] + y0) for i in after if after[i] != before[i] and kept(i)}
    if moved:
        for c in cities:
            if c["id"] in moved: c["x"], c["y"] = moved[c["id"]]
        open(cpath + ".tmp", "w", encoding="utf-8").write(json.dumps(cities, indent=2, ensure_ascii=False) + "\n"); os.replace(cpath + ".tmp", cpath)
        pp = os.path.join(MAP, "src", "data", "places.json"); full = json.load(open(pp))
        for q in full:
            if q["id"] in moved: q["x"], q["y"] = moved[q["id"]]
        open(pp + ".tmp", "w").write("[\n" + ",\n".join("  " + json.dumps(q, separators=(",", ":")) for q in full) + "\n]\n"); os.replace(pp + ".tmp", pp)
    tick("%d city dots moved" % len(moved))

    def paste(dst, src, k):
        full = read_png(dst).copy(); piece = read_png(src)
        full[lo_y * k:hi_y * k, lo_x * k:hi_x * k] = piece[(lo_y - y0) * k:(hi_y - y0) * k, (lo_x - x0) * k:(hi_x - x0) * k]
        write_png(dst + ".tmp.png", full, 1); os.replace(dst + ".tmp.png", dst)
    paste(os.path.join(WORK, "borders_snapped.PNG"), os.path.join(wrk, "borders_snapped.PNG"), 1)
    paste(os.path.join(LAYERS, "borders-6000.PNG"), os.path.join(lay, "borders-6000.PNG"), 1)
    paste(os.path.join(LAYERS, "borders.PNG"), os.path.join(lay, "borders.PNG"), 2)
    shutil.copyfile(cur, last)
    # the three reports, for the piece: their (x, y) are in the piece, so each starts with where the piece lies
    head = ("Regional fit (fitregion.py): a %d px piece of the map at x %d, y %d (6000 grid); add those to every (x, y) below. "
            "Only x %d-%d, y %d-%d was pasted back.\n\n" % (S, x0, y0, lo_x, hi_x, lo_y, hi_y))
    for rep in ("riverborders_report.txt", "citybanks_report.txt", "borders12_report.txt"):
        src = os.path.join(wrk, rep)
        if os.path.exists(src): open(os.path.join(WORK, rep), "w").write(head + open(src).read())
    shutil.rmtree(box, ignore_errors=True)
    tick("pasted x %d-%d, y %d-%d back" % (lo_x, hi_x, lo_y, hi_y))
    return 0

if __name__ == "__main__":
    sys.exit(main())
