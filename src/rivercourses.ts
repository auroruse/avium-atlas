// Which river names go where. No Leaflet here: main.ts says what is already
// taken on the page and puts the names up; a preview page can run the same code.
//
// A river is named as a course: every line that goes by one name and meets
// another of them end to end is one river from source to mouth, so the Amur and
// the Heilong Jiang are one Kokuryu, and its names are spaced along the whole of
// it. Before 18 Dec 2026 each line of rivers.json was named by itself, once in
// its middle unless it was very long on screen (the user: "There's like one name
// per strand right now and it's quite hard to tell which rivers are which").
//
// What tells one river from another now:
// - a river carries its name from the zoom its rank and length bring it on at
//   (riverOn), once it is long enough on screen to carry it (ROOM times the name);
// - a name comes round again every RIVER_REPEAT screen px or so along the whole
//   course, so whatever stretch is on screen has one;
// - the greater rivers are set larger and heavier (three sizes, by rank), so a
//   trunk reads as the trunk where a tributary joins it;
// - the greater river takes its places first and a lesser one fits round it.

import { PathGeom, smoothPath, letters, textWidth, layOnPath, bendAt, letterBoxes, type Pt, type Laid } from './pathlabels'

// A line of rivers.json. One with no real name (a hand-drawn guide, an onward
// link) has a key for a name ("drawn@2879,749"), the city it is nearest, and no
// name on the map until the River Names tab gives it one.
export interface River { name: string; rank: number; pts: Pt[]; unnamed?: boolean; near?: string }

export interface RiverLine {
  r: River
  g: PathGeom
  // the rank its name comes on by (buildCourses)
  rank: number
}

export interface Course {
  name: string
  lines: RiverLine[]
  // where each line starts along the course, map px
  offs: number[]
  pts: Pt[]
  g: PathGeom
  // spots by level, as fractions of the course's length: level k holds the points
  // that arrive at k
  spots: number[][]
  // the course smoothed for reading at each scale, by smoothing level (courseGeomAt)
  smooth: PathGeom[]
  rank: number
  // 2 a great river, 1 a river, 0 a stream: its size and weight
  tier: 0 | 1 | 2
  // the zoom its name comes on at (riverOn)
  on: number
  // a shorter piece of the same river that meets a longer one partway along (a stub, a split channel, the IJssel off the
  // Ymir): it carries no name of its own, the river's name is on the longer one
  branch?: boolean
}

const TILE_GRID = 8192
const U = 256
export const scaleAt = (z: number) => (2 ** z * U) / TILE_GRID
const zoomAt = (scale: number) => Math.log2((scale * TILE_GRID) / U)

export const RIVER_FAMILY = "BlinkMacSystemFont, -apple-system, 'Inter', system-ui, sans-serif"
// Canvas font strings for measuring, by tier; they must match the stylesheet's
// .feat-river and .feat-river.rv-2
export const RIVER_FONT = [
  `italic 500 {size} ${RIVER_FAMILY}`,
  `italic 500 {size} ${RIVER_FAMILY}`,
  `italic 600 {size} ${RIVER_FAMILY}`,
]
// 0.9 of what it was, with the lines' 0.8 (user, 18 Dec 2026: "Scale names accordingly")
const BASE_SIZE = (z: number) => Math.min(10.8, 9 + Math.max(0, z - 5) * 0.45)
// Screen px, by tier and zoom
// Over the Satellite ground the rivers are drawn near their real width, so their names are set smaller while the
// lines are hairlines, back to full by zoom 8 (user, 22 Dec 2026: "Don't river names appear too large relative to river
// size in satellite mode?"). main.ts says which map is up.
let satellite = false
export const setRiverNamesSatellite = (on: boolean) => { satellite = on }
const fit = (z: number) => (satellite ? 0.82 + 0.18 * Math.max(0, Math.min(1, (z - 6) / 2)) : 1)
export const riverSize = (tier: number, z: number) => (BASE_SIZE(z) + [0, 0.65, 1.5][tier]) * fit(z)
// Spacing between letters, in em
export const RIVER_TRACK = 0.06
// Most two neighbouring letters may turn from each other, in radians
const RIVER_TURN = 0.4
// Screen px between two names on one river: a level of names comes on once they
// would stand no closer than CLOSEST of this, so they run from that to twice it
export const RIVER_REPEAT = 400
const CLOSEST = 0.7
// A course carries its name once it is this many times the name's length on screen
const ROOM = 1.6
// Two names of one course stand no closer than this share of the closest spacing, centre to centre
const APART = 0.85
// The closest spacing in lengths of the name itself
const GAP = 4
// The places tried for a name round its spot, in twelfths of the way to the next spot
const SLIDE = [0, 1, -1, 2, -2, 3, -3]
// The first name of a river goes further, up to seven twelfths either way, so a
// river whose middle will not take its name still has one
const SLIDE_FIRST = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7]
// Map px: ends this close are one river
const COURSE_JOIN = 3
// Map px: a course whose end is this close to a longer course of its name is a branch of it
const BRANCH_TOUCH = 4
const tierOf = (rank: number): 0 | 1 | 2 => (rank <= 3 ? 2 : rank <= 6 ? 1 : 0)

// The zoom a course's name comes on at. By rank, ON_PER zoom a rank from ON_TOP;
// within one rank the longer course first, spread over the rank's whole step, so
// the names of a rank arrive a few at a time and not all on one step of the zoom.
// Room on screen alone (the rule of the morning of 18 Dec 2026) put 117 names up
// at zoom 3 and 350 at 4, map-wide (the user: "Rivers display too early and in
// batches too large, causing clutter and lag").
export const ON_TOP = 4.25
export const ON_PER = 0.32
const riverOn = (rank: number, length: number) => {
  const lenRank = 21.3 - 2 * Math.log2(Math.max(1, length))
  return ON_TOP + ON_PER * (rank + 0.95 * Math.max(0, Math.min(1, (lenRank - rank) / 4)))
}

// The courses, the greater river first. A river's rank is Natural Earth's or the
// one its length on this map earns, whichever is greater: Natural Earth grades
// Manshu's rivers as minor (the Songhua 6, the Nen 8) and a river the map runs
// short (the Rhine, 89 px) as major. The length is counted under the name the
// river goes by here, over every line of it. 800 px of river ranks 2, 400 ranks
// 4, 100 ranks 8 (the user, 18 Dec 2026: "Check Nichirin's rivers. A lot of them
// are unlabeled?").
export function buildCourses(lines: RiverLine[], nameOf: (r: River) => string): Course[] {
  const byName = new Map<string, RiverLine[]>()
  for (const rl of lines) {
    const n = nameOf(rl.r)
    if (!n) {
      rl.rank = rl.r.rank
      continue
    }
    const a = byName.get(n)
    if (a) a.push(rl)
    else byName.set(n, [rl])
  }
  const near = (u: Pt, v: Pt) => Math.hypot(u[0] - v[0], u[1] - v[1]) <= COURSE_JOIN
  const courses: Course[] = []
  for (const [name, group] of byName) {
    const total = group.reduce((m, l) => m + l.g.length, 0)
    const rank = Math.max(0, Math.min(Math.min(...group.map(l => l.r.rank)), 21.3 - 2 * Math.log2(total)))
    for (const rl of group) rl.rank = rank
    // the longest line first, then whatever meets either end of what it has grown into
    const left = group.slice().sort((a, b) => b.g.length - a.g.length)
    while (left.length) {
      const chain: { rl: RiverLine; rev: boolean }[] = [{ rl: left.shift()!, rev: false }]
      const end = (c: { rl: RiverLine; rev: boolean }, tail: boolean): Pt => {
        const p = c.rl.r.pts
        return tail !== c.rev ? p[p.length - 1] : p[0]
      }
      let grew = true
      while (grew) {
        grew = false
        const head = end(chain[0], false)
        const tail = end(chain[chain.length - 1], true)
        for (let i = 0; i < left.length; i++) {
          const p = left[i].r.pts
          const a = p[0]
          const b = p[p.length - 1]
          if (near(tail, a)) chain.push({ rl: left[i], rev: false })
          else if (near(tail, b)) chain.push({ rl: left[i], rev: true })
          else if (near(head, b)) chain.unshift({ rl: left[i], rev: false })
          else if (near(head, a)) chain.unshift({ rl: left[i], rev: true })
          else continue
          left.splice(i, 1)
          grew = true
          break
        }
      }
      const pts: Pt[] = []
      const offs: number[] = []
      let run = 0
      for (const c of chain) {
        const p = c.rev ? c.rl.r.pts.slice().reverse() : c.rl.r.pts
        offs.push(run)
        run += c.rl.g.length
        for (let i = pts.length ? 1 : 0; i < p.length; i++) pts.push(p[i])
      }
      const g = new PathGeom(pts)
      courses.push({ name, lines: chain.map(c => c.rl), offs, pts, g, spots: [], smooth: [], rank, tier: tierOf(rank), on: riverOn(rank, g.length) })
    }
  }
  // the greater river first, and the longer course of it
  courses.sort((a, b) => a.rank - b.rank || b.g.length - a.g.length)
  // A course that touches a longer course of the same name anywhere but at its end is a branch of it (user, 18 Dec 2026, on
  // the Karyoku and the IJssel: stray pieces merged into a river "still displaying like this meaninglessly")
  const segDist = (p: Pt, q: Pt[]) => {
    let best = Infinity
    for (let i = 1; i < q.length; i++) {
      const [ax, ay] = q[i - 1], [bx, by] = q[i]
      const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy
      const t = l2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2)) : 0
      best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy))
    }
    return best
  }
  const byNameC = new Map<string, Course[]>()
  for (const c of courses) byNameC.set(c.name, [...(byNameC.get(c.name) ?? []), c])
  for (const group of byNameC.values()) {
    if (group.length < 2) continue
    const longest = group.slice().sort((a, b) => b.g.length - a.g.length)
    for (let i = 1; i < longest.length; i++) {
      const c = longest[i], ends = [c.pts[0], c.pts[c.pts.length - 1]]
      if (longest.slice(0, i).some(o => !o.branch && ends.some(e => segDist(e, o.pts) <= BRANCH_TOUCH))) c.branch = true
    }
  }
  return courses
}

// The line of a course a name at `frac` of its length lies on
export function lineAt(c: Course, frac: number): RiverLine {
  const d = frac * c.g.length
  let i = 0
  while (i + 1 < c.offs.length && c.offs[i + 1] <= d) i++
  return c.lines[i]
}

// How smooth a line a name follows at a scale: about two thirds of a letter's
// height on screen, so a bend tighter than a letter is read straight through. In
// levels of doubling from a quarter of a map px, so each smoothed line is built
// once and shared by every zoom near it.
const RIVER_SMOOTH = 0.7
export function courseGeomAt(c: Course, z: number): PathGeom {
  const sigma = (RIVER_SMOOTH * BASE_SIZE(z)) / scaleAt(z)
  const lvl = Math.max(0, Math.min(10, Math.round(Math.log2(sigma / 0.25))))
  return (c.smooth[lvl] ??= lvl === 0 ? c.g : new PathGeom(smoothPath(c.pts, 0.25 * 2 ** lvl)))
}

// A name's spots on a course are fixed points along it, not worked out afresh at
// each zoom, so a name already on screen stays where it is as the map zooms. The
// middle of the course comes first; each level of zoom that doubles the room adds
// the points halfway between the ones already there. Each point is moved, once,
// to the straightest stretch near it, judged for the name as long as it is at the
// zoom that point arrives; no further than a third of the way to its neighbour,
// so two names never close up on each other.
function courseSpots(c: Course, level: number): number[] {
  while (c.spots.length <= level) {
    const k = c.spots.length
    const L = c.g.length
    const fresh: number[] = []
    for (let j = 1; j < 2 ** (k + 1); j += 2) fresh.push((L * j) / 2 ** (k + 1))
    // the zoom this level arrives at
    const spacing = L / 2 ** (k + 1)
    const zArr = zoomAt((CLOSEST * RIVER_REPEAT) / spacing)
    const fs = riverSize(c.tier, zArr)
    const half = textWidth(letters(c.name, RIVER_FONT[c.tier], fs), RIVER_TRACK * fs) / 2 / scaleAt(zArr)
    const reach = spacing / 3
    // judged on the line as smooth as it is read at that zoom
    const g = courseGeomAt(c, zArr)
    const f = g.length / L
    c.spots.push(
      fresh.map(s0 => {
        let best = s0
        let bestBend = Infinity
        for (let t = -reach; t <= reach; t += reach / 6) {
          const b = bendAt(g, (s0 + t) * f, half) + Math.abs(t) / (reach * 8)
          if (b < bestBend) {
            bestBend = b
            best = s0 + t
          }
        }
        return best / L
      })
    )
  }
  return c.spots[level]
}

export interface Box { x: number; y: number; w: number; h: number }

// The letters of a course's name at a zoom, and their spacing
export function courseLetters(c: Course, z: number) {
  const fs = riverSize(c.tier, z)
  return { ls: letters(c.name, RIVER_FONT[c.tier], fs), fs, gap: RIVER_TRACK * fs }
}

// A name of a course laid at `frac` of its length, at zoom z on the line as it is
// read at the step `zStep`; null if it runs off an end
export function layCourse(c: Course, frac: number, z: number, zStep = z, maxTurn = RIVER_TURN): { ls: { ch: string; w: number }[]; fs: number; gap: number; laid: Laid } | null {
  const { ls, fs, gap } = courseLetters(c, z)
  const g = courseGeomAt(c, zStep)
  const laid = layOnPath(g, frac * g.length, ls, gap, scaleAt(z), maxTurn)
  return laid ? { ls, fs, gap, laid } : null
}

// Where the names of every course go at a zoom step: each spot whose name fits
// there without touching what is already taken (`hits`), which then takes its
// own room (`add`). The courses must be in buildCourses' order.
// `within`, map px [x0, y0, x1, y1]: only the spots a name there could reach into
export function placeRiverNames(courses: Course[], z: number, hits: (b: Box) => boolean, add: (b: Box) => void, within?: [number, number, number, number]): { course: Course; mid: number }[] {
  const out: { course: Course; mid: number }[] = []
  const s = scaleAt(z)
  for (const c of courses) {
    if (z < c.on || c.branch) continue
    const { ls, fs, gap } = courseLetters(c, z)
    const len = c.g.length * s
    if (textWidth(ls, gap) * ROOM > len) continue
    // a course that comes nowhere near `within` is passed over before its spots are worked out
    if (within) {
      const r = textWidth(ls, gap) / s
      if (!c.pts.some(([x, y]) => x >= within[0] - r && x <= within[2] + r && y >= within[1] - r && y <= within[3] + r)) continue
    }
    // the deepest level whose names still stand CLOSEST of the repeat apart, and a long name further: with less than
    // its own length and a half of bare river between two of them a name reads as a chain
    const closest = Math.max(CLOSEST * RIVER_REPEAT, GAP * textWidth(ls, gap))
    const top = Math.max(0, Math.min(9, Math.floor(Math.log2(len / closest)) - 1))
    const g = courseGeomAt(c, z)
    // where this course's names already stand, as fractions of its length
    const mine: number[] = []
    const apart = (APART * closest) / len
    for (let k = 0; k <= top; k++) {
      // a spot that will not take the name (a bend too tight at this zoom, a city's name across it) is tried a
      // little either way along the river before it is given up
      const step = 1 / (12 * 2 ** (k + 1))
      for (const frac of courseSpots(c, k)) {
        for (const n of k ? SLIDE : SLIDE_FIRST) {
          const at = frac + n * step
          if (within) {
            const p = g.at(at * g.length), r = textWidth(ls, gap) / s
            if (p.x < within[0] - r || p.x > within[2] + r || p.y < within[1] - r || p.y > within[3] + r) continue
          }
          if (mine.some(q => Math.abs(q - at) < apart)) continue
          const laid = layOnPath(g, at * g.length, ls, gap, s, RIVER_TURN)
          if (!laid) continue
          const boxes = letterBoxes(laid, ls, fs * 0.9)
          if (boxes.some(hits)) continue
          boxes.forEach(add)
          mine.push(at)
          out.push({ course: c, mid: at })
          break
        }
      }
    }
  }
  return out
}
