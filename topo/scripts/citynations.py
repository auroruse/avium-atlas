"""Every city dot in its own nation's land and out of the rivers (user, 18 Dec 2026, after the wide border fit: "Onto the SHORE
of a river, not INSIDE the river" and "In their own nation's closest land, not the closest land"; then "Run the cities refit now").

A city's own nation is its row in TOES (cities.json `nation`); a nation's land is the colour most of its cities stand on in the
fitted layers/borders-6000.PNG. A dot that stands on another colour, or in a river (its corner within 1 px of the river's line
on the 12000 grid), goes to the nearest px of its own nation's land that is clear of the river by CLEAR px (12000 grid), on
the base map's ground and not within APART px of another city. Nothing moves further than MAXMOVE px: those are listed and left.
  citynations.py          what would move
  citynations.py write    move it (src/data/places.json, cities.json), then run the TOES export (scripts/toes.mjs writeExports)
  --box x0,y0,x1,y1       only the cities inside that box (6000 grid): a regional fit (user, 18 Dec 2026: "run a REGIONAL city fit in Japan and Korea")"""
import sys, os, json; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from scipy import ndimage as ndi
MAXMOVE, CLEAR, APART, N = 60, 2.0, 2.0, 6000
path = os.path.join(MAP, "src", "data", "cities.json"); cities = json.loads(open(path, encoding="utf-8").read())
b = read_png(os.path.join(LAYERS, "borders-6000.PNG"))
lab = np.where(b[..., 3] >= 200, (b[..., 0].astype(np.int32) << 16) | (b[..., 1].astype(np.int32) << 8) | b[..., 2], -1); del b
base = read_png(os.path.join(LAYERS, "base.PNG"))[..., :3].astype(np.int16); ground = np.abs(base - np.array((180, 179, 191), np.int16)).max(-1) < 14; del base
fine = read_png(os.path.join(LAYERS, "rivers.PNG"))[..., 3] > 128
dist = np.zeros((2 * N, 2 * N), np.float32)
for y0 in range(0, 2 * N, 2000):
    a_, b_ = max(0, y0 - 64), min(2 * N, y0 + 2064); dist[y0:y0 + 2000] = np.minimum(ndi.distance_transform_edt(~fine[a_:b_]), 60)[y0 - a_:y0 - a_ + 2000]
del fine
def clear(y, x): return float(dist[max(0, 2 * y - 1):2 * y + 1, max(0, 2 * x - 1):2 * x + 1].min())
placed = [c for c in cities if c.get("x") is not None and c.get("y") is not None]
BOX = [float(v) for v in sys.argv[sys.argv.index("--box") + 1].split(",")] if "--box" in sys.argv else None
inbox = lambda c: BOX is None or (BOX[0] <= c["x"] <= BOX[2] and BOX[1] <= c["y"] <= BOX[3])
votes = {}
for c in placed:
    k = int(lab[int(c["y"]), int(c["x"])])
    if k >= 0: v = votes.setdefault(c["nation"], {}); v[k] = v.get(k, 0) + 1
colour = {n: max(v, key=v.get) for n, v in votes.items()}
pos = np.array([(c["y"], c["x"]) for c in placed], float)
offs = sorted(((dy, dx) for dy in range(-MAXMOVE, MAXMOVE + 1) for dx in range(-MAXMOVE, MAXMOVE + 1) if 0 < dy * dy + dx * dx <= MAXMOVE * MAXMOVE), key=lambda o: (o[0] ** 2 + o[1] ** 2, o))
moves, stuck = [], []
for i, c in enumerate(placed):
    y, x = int(c["y"]), int(c["x"]); want = colour.get(c["nation"])
    if want is None or not inbox(c): continue
    wrong = int(lab[y, x]) != want; wet = clear(y, x) < 1.0
    if not (wrong or wet): continue
    for dy, dx in offs:
        yy, xx = y + dy, x + dx
        if not (0 <= yy < N and 0 <= xx < N) or int(lab[yy, xx]) != want or not ground[yy, xx] or clear(yy, xx) < CLEAR: continue
        d = np.hypot(pos[:, 0] - yy, pos[:, 1] - xx); d[i] = 9e9
        if d.min() < APART: continue
        moves.append((c, x, y, xx, yy, float(np.hypot(dy, dx)), "in another nation's land" if wrong else "in the river")); pos[i] = (yy, xx); break
    else: stuck.append((c["name"], c["nation"], x, y, "in another nation's land" if wrong else "in the river"))
lines = ["Cities moved: %d of %d placed (%d out of another nation's land, %d out of a river)" % (len(moves), len(placed), sum(m[6].startswith("in another") for m in moves), sum(m[6] == "in the river" for m in moves))]
lines += ["  %s (%s): (%d, %d) -> (%d, %d), %.1f px, %s" % (m[0]["name"], m[0]["nation"], m[1], m[2], m[3], m[4], m[5], m[6]) for m in sorted(moves, key=lambda m: -m[5])]
lines += ["Left where they were, no spot within %d px: %d" % (MAXMOVE, len(stuck))] + ["  %s (%s) at (%d, %d), %s" % s for s in stuck]
print("\n".join(lines))
if "write" in sys.argv[1:]:
    at = {m[0]["id"]: (int(m[3]), int(m[4])) for m in moves}
    pp = os.path.join(MAP, "src", "data", "places.json"); pl = json.load(open(pp))
    for q in pl:
        if q["id"] in at: q["x"], q["y"] = at[q["id"]]
    open(pp + ".tmp", "w").write("[\n" + ",\n".join("  " + json.dumps(q, separators=(",", ":")) for q in pl) + "\n]\n"); os.replace(pp + ".tmp", pp)
    open(os.path.join(WORK, "citynations_report.txt"), "w").write("\n".join(lines) + "\n")
    print("places.json written; now run the TOES export")
