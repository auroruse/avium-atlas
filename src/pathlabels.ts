// Text set along a line: the river names, and the region and archipelago names
// that follow a drawn curve. Geometry only. Everything here works in map px (the
// 6000 grid) for the path and in screen px for the letters, and knows nothing of
// Leaflet; main.ts decides what is shown and puts it on the page.
//
// A name is laid one letter at a time. Each letter's centre sits on the path at
// its own distance along it, turned to the path's direction there. That is what
// lets a name bend with a river where a single rotated block of text would cut
// across the bend.

export type Pt = [number, number]

// A polyline with its running length, for finding the point at a distance along it
export class PathGeom {
  readonly pts: Pt[]
  readonly cum: number[]
  readonly length: number

  constructor(pts: Pt[]) {
    this.pts = pts
    this.cum = [0]
    for (let i = 1; i < pts.length; i++) {
      this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    }
    this.length = this.cum[this.cum.length - 1]
  }

  // The segment holding distance s, by bisection
  private seg(s: number): number {
    let lo = 0
    let hi = this.cum.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (this.cum[mid] <= s) lo = mid
      else hi = mid
    }
    return lo
  }

  at(s: number): { x: number; y: number; a: number } {
    const n = this.pts.length
    if (n < 2) return { x: this.pts[0]?.[0] ?? 0, y: this.pts[0]?.[1] ?? 0, a: 0 }
    s = Math.max(0, Math.min(this.length, s))
    const i = Math.min(this.seg(s), n - 2)
    const [x0, y0] = this.pts[i]
    const [x1, y1] = this.pts[i + 1]
    const l = this.cum[i + 1] - this.cum[i] || 1
    const t = (s - this.cum[i]) / l
    return { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, a: Math.atan2(y1 - y0, x1 - x0) }
  }

  // The direction the line runs over a stretch, read from its two ends rather than
  // from one segment, so a kink under one letter does not turn the whole word
  chord(s0: number, s1: number): number {
    const a = this.at(s0)
    const b = this.at(s1)
    return Math.atan2(b.y - a.y, b.x - a.x)
  }
}

// A smooth curve through the points a placer clicked (centripetal Catmull-Rom,
// which neither overshoots between close points nor loops on sharp ones), as a
// polyline about `step` map px a piece
export function spline(ctrl: Pt[], step = 1.5): Pt[] {
  if (ctrl.length < 3) return ctrl.slice()
  const out: Pt[] = []
  const P = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]]
  const tj = (a: Pt, b: Pt) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-6
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]]
    const t1 = tj(p0, p1)
    const t2 = t1 + tj(p1, p2)
    const t3 = t2 + tj(p2, p3)
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const t = t1 + ((t2 - t1) * k) / n
      const lerp = (a: Pt, b: Pt, ta: number, tb: number): Pt => {
        const u = tb === ta ? 0 : (t - ta) / (tb - ta)
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
      }
      const a1 = lerp(p0, p1, 0, t1)
      const a2 = lerp(p1, p2, t1, t2)
      const a3 = lerp(p2, p3, t2, t3)
      const b1 = lerp(a1, a2, 0, t2)
      const b2 = lerp(a2, a3, t1, t3)
      out.push(lerp(b1, b2, t1, t2))
    }
  }
  return out
}

// One smooth curve fitted to the points a placer clicked: least squares, each of
// x and y a polynomial of up to the third degree in the distance along the
// clicks, so it bends at most twice and passes through none of them exactly. The
// clicks are guidance (the user, 18 Dec 2026: "do you expect me to place these
// in a perfect arc"). On eleven clicks along two ranges it misses the worst by
// 20 and 32 px with its sharpest bend 1.2 and 5.5 degrees in a sixtieth of the
// line; the curve through the clicks smoothed by a tenth of its length bent 7.2
// and 13.7 degrees there.
export function fitCurve(ctrl: Pt[], step = 1.5): Pt[] {
  if (ctrl.length < 3) return ctrl.slice()
  const deg = Math.min(3, ctrl.length - 1)
  const t = [0]
  for (let i = 1; i < ctrl.length; i++) t.push(t[i - 1] + Math.hypot(ctrl[i][0] - ctrl[i - 1][0], ctrl[i][1] - ctrl[i - 1][1]))
  const T = t[t.length - 1] || 1
  const u = t.map(v => (v / T) * 2 - 1) // -1 to 1 keeps the sums well conditioned
  const n = deg + 1
  const A: number[][] = Array.from({ length: n }, () => new Array(n).fill(0))
  const bx = new Array(n).fill(0), by = new Array(n).fill(0)
  u.forEach((v, i) => {
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) A[r][c] += v ** (r + c)
      bx[r] += v ** r * ctrl[i][0]
      by[r] += v ** r * ctrl[i][1]
    }
  })
  const solve = (b: number[]) => {
    const M = A.map((row, r) => [...row, b[r]])
    for (let c = 0; c < n; c++) {
      let p = c
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
      ;[M[c], M[p]] = [M[p], M[c]]
      for (let r = 0; r < n; r++) {
        if (r === c) continue
        const f = M[r][c] / M[c][c]
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
      }
    }
    return M.map((row, r) => row[n] / row[r])
  }
  const cx = solve(bx), cy = solve(by)
  const k = Math.max(2, Math.ceil(T / step))
  const out: Pt[] = []
  for (let i = 0; i <= k; i++) {
    const v = (i / k) * 2 - 1
    let x = 0, y = 0
    for (let r = 0; r < n; r++) { x += cx[r] * v ** r; y += cy[r] * v ** r }
    out.push([x, y])
  }
  return out
}

// --- Letters ---

// Advances measured once per font at 100px and scaled, so a name's width costs a
// lookup. Kerning is left out: over a spaced or curved name it is below a pixel.
const measureCtx = document.createElement('canvas').getContext('2d')!
const advCache = new Map<string, number>()
// A web font measured before it arrived measures as its fallback: forget them
export const clearAdvances = () => advCache.clear()

export function advance(ch: string, font: string): number {
  const key = font + '\u0000' + ch
  let w = advCache.get(key)
  if (w == null) {
    measureCtx.font = font.replace('{size}', '100px')
    w = measureCtx.measureText(ch).width / 100
    advCache.set(key, w)
  }
  return w
}

// The letters of a name with each one's advance at `size` px, in a font given as
// a canvas font string with {size} where the size goes ("italic 600 {size} Inter")
export function letters(text: string, font: string, size: number): { ch: string; w: number }[] {
  return [...text].map(ch => ({ ch, w: advance(ch, font) * size }))
}

export const textWidth = (ls: { w: number }[], gap: number) =>
  ls.reduce((m, l) => m + l.w, 0) + Math.max(0, ls.length - 1) * gap

// --- Laying a name on a path ---

export interface Laid {
  // Letter centres in screen px from the map's origin at this zoom, and each
  // letter's turn in radians
  x: number[]
  y: number[]
  a: number[]
}

// Lays `ls` centred on distance `mid` (map px) along `g`, at `scale` screen px
// per map px, `gap` screen px between letters. Null when the name runs off either
// end, or when two neighbouring letters would turn more than `maxTurn` from each
// other (a name round a hairpin cannot be read).
//
// A name always reads left to right. If the stretch it lies on runs right to
// left on screen, it is laid from the far end back.
export function layOnPath(
  g: PathGeom,
  mid: number,
  ls: { w: number }[],
  gap: number,
  scale: number,
  maxTurn = 0.5
): Laid | null {
  const total = textWidth(ls, gap) / scale
  const s0 = mid - total / 2
  const s1 = mid + total / 2
  if (s0 < 0 || s1 > g.length) return null
  const chord = g.chord(s0, s1)
  // Within about ten degrees of upright a name reads from the bottom up, whichever
  // way the line was drawn, as a printed map turns a name on a north-south river
  const c = Math.cos(chord)
  const flip = Math.abs(c) < 0.17 ? Math.sin(chord) > 0 : c < 0
  const x: number[] = []
  const y: number[] = []
  const a: number[] = []
  let run = 0
  for (let i = 0; i < ls.length; i++) {
    const off = (run + ls[i].w / 2) / scale
    run += ls[i].w + gap
    const s = flip ? s1 - off : s0 + off
    // The letter takes the direction of the line under its own width, not of the
    // single segment its centre lands on
    const h = ls[i].w / scale / 2
    const p = g.at(s)
    let ang = g.chord(Math.max(0, s - h), Math.min(g.length, s + h))
    if (flip) ang += Math.PI
    if (i > 0) {
      let d = ang - a[i - 1]
      while (d > Math.PI) d -= 2 * Math.PI
      while (d < -Math.PI) d += 2 * Math.PI
      if (Math.abs(d) > maxTurn) return null
    }
    x.push(p.x * scale)
    y.push(p.y * scale)
    a.push(ang)
  }
  return { x, y, a }
}

// How much a name laid at `mid` bends in all: the sum of the turns between its
// letters' directions along the line, sampled at `n` points. Lower is straighter.
export function bendAt(g: PathGeom, mid: number, half: number, n = 6): number {
  const s0 = mid - half
  const s1 = mid + half
  if (s0 < 0 || s1 > g.length) return Infinity
  let sum = 0
  let prev = g.chord(s0, s0 + (s1 - s0) / n)
  for (let k = 1; k < n; k++) {
    const a = g.chord(s0 + ((s1 - s0) * k) / n, s0 + ((s1 - s0) * (k + 1)) / n)
    let d = a - prev
    while (d > Math.PI) d -= 2 * Math.PI
    while (d < -Math.PI) d += 2 * Math.PI
    sum += Math.abs(d)
    prev = a
  }
  return sum
}

// The screen rectangle a turned letter covers, for the placement grid
export function letterBoxes(l: Laid, ls: { w: number }[], h: number): { x: number; y: number; w: number; h: number }[] {
  return l.x.map((cx, i) => {
    const c = Math.abs(Math.cos(l.a[i]))
    const s = Math.abs(Math.sin(l.a[i]))
    const w = ls[i].w * c + h * s
    const hh = ls[i].w * s + h * c
    return { x: cx - w / 2, y: l.y[i] - hh / 2, w, h: hh }
  })
}

// The same line with its wiggles below `sigma` map px taken out: resampled every
// half sigma and averaged with a Gaussian of that width, the two ends held where
// they are. A name follows the river's course at the scale it is read at, not
// every meander under it, as a printed map sets it.
export function smoothPath(pts: Pt[], sigma: number): Pt[] {
  if (sigma <= 0.3 || pts.length < 3) return pts
  const g = new PathGeom(pts)
  const step = Math.max(0.5, sigma / 2)
  const n = Math.max(2, Math.ceil(g.length / step) + 1)
  const xs = new Float64Array(n)
  const ys = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const p = g.at((g.length * i) / (n - 1))
    xs[i] = p.x
    ys[i] = p.y
  }
  const r = Math.ceil((2.5 * sigma) / step)
  const w: number[] = []
  for (let k = -r; k <= r; k++) w.push(Math.exp(-0.5 * ((k * step) / sigma) ** 2))
  const out: Pt[] = []
  for (let i = 0; i < n; i++) {
    // the window shrinks toward the ends, so the ends stay on the line
    const rr = Math.min(r, i, n - 1 - i)
    let sx = 0, sy = 0, sw = 0
    for (let k = -rr; k <= rr; k++) {
      const wk = w[k + r]
      sx += xs[i + k] * wk
      sy += ys[i + k] * wk
      sw += wk
    }
    out.push([sx / sw, sy / sw])
  }
  return out
}
