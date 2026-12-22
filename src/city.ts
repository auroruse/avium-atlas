import L from 'leaflet'
import builtUpUrl from './assets/shinkeisei-ground.png'
import sharpUrl from './assets/shinkeisei-satellite.webp'
import wordmarkUrl from './assets/shinkeisei-wordmark.png'

// A city drawn from the inside: Shinkeisei's ground, its edge, its wards and their
// names, coming in as the map is zoomed onto it while its marker gives way (the
// user, 19 Dec 2026: "as you zoom into the city, the marker disappears and you go
// into the actual city"). Only Shinkeisei has one, maybe Mizuhara later.
//
// Everything is vector data (src/data/shinkeisei-wards.json, written by
// topo/scripts/shinkeisei_wards.py from the centres placed in the Ward Placer)
// drawn on two canvases: the ground under the rivers and the fills, the lines and
// names over them. Nothing is in the tiled borders layer. The names are laid out
// when the map comes to rest and scale with the picture in between, so a zoom
// never lays out a name ("must not lag the screen when loading in").

// native script and type come from the NICHIRIN session's list (workbench/avium-atlas/
// 2026-12-19-shinkeisei/ward-native-types.tsv); the Ward Placer carries them through
export type Centre = { name: string; x: number; y: number; native?: string; kana?: string; type?: string }
// pop: the city's people shared by built-up ground and type (shinkeisei_ground.py)
export type Ward = Centre & { lx: number; ly: number; km2: number; pop?: number }
// a line parts wards a and b; a 0 = the city's edge on other land, a -1 = its shore
export type Border = { a: number; b: number; p: number[] }
// waters: the city's limit out over the sea (shinkeisei_wards.py), drawn in its own long dash
export type City = { wards: Ward[]; borders: Border[]; waters?: number[][] }
export type CityMode = 'hybrid' | 'political' | 'terrain' | 'zones'

export const CITY = { name: 'Shinkeisei', nation: 'Nichirin', at: [2431, 681] as [number, number], box: [2366, 657, 2467, 697] }
// How far past the map's own ceiling the city can be entered: the smallest wards
// are about a map px across, which is eight screen px at the ceiling
// levels past the map's own ceiling over the city: 5 since 20 Dec 2026 (the user: "increase max zoom for Shinkeisei",
// then "we increase max zoom again and make these display later", of the landmarks). The Satellite picture is eight
// times enlarged at the top; the lines and names carry it there.
// 5.5 since 20 Dec 2026: readout 23, Leaflet 13.5 (the user: "Make max zoom higher. 25 for cities", then "Actually 23
// is more than enough"); the readout shows (z - 2) x 2. The Satellite picture is about eleven times enlarged there.
export const EXTRA_ZOOM = 5.5
// the window shinkeisei-ground.png covers, map px (shinkeisei_ground.py)
const BUILT_UP = [2340, 635, 2490, 720]
// Leaflet zoom levels. The edge and the ground come in as the marker's dot goes
// out, then the ward lines; the city's name holds where it stood until the wards'
// names come in, all of them together (the user, 20 Dec 2026: "The state where
// some ward names are loaded and others aren't doesn't look good").
const EDGE_IN: [number, number] = [6.5, 7.25]
const NAMES_IN: [number, number] = [9.75, 10.25]
// Shinkeisei's own Satellite picture (topo/scripts/shinkeisei_ground.py sharp): the window round the city, sea and
// country included, eight times finer than the tiles, in as the tiles stop getting finer (zoom 7)
const SHARP_IN: [number, number] = [7, 7.75]
// The roads by class (0 expressway, 1 national route, 2 prefectural road, 3 local street, 4 lane): the zoom each comes
// in over, and how each map draws it. Widths in screen px at the zoom it is fully in; they grow toward zoom 11.
const ROADS_IN: [number, number][] = [[7, 7.5], [7.5, 8], [8.25, 8.75], [9.25, 9.75], [9.25, 9.75]]
type RoadStyle = { fill: string; a: number; w: number; casing?: [string, number] }
const ROAD_LOOK: Partial<Record<CityMode, (RoadStyle | null)[]>> = {
  // the picture carries every road as a pale thread; over it only the greater ones, as Apple's hybrid map does
  hybrid: [
    { fill: '#f7c948', a: 0.9, w: 1.6, casing: ['#3a3020', 0.35] },
    { fill: '#ffffff', a: 0.75, w: 1.1 },
    { fill: '#ffffff', a: 0.35, w: 0.7 },
    null,
    null,
  ],
  terrain: [
    { fill: '#f4c35e', a: 1, w: 1.8, casing: ['#b08332', 0.9] },
    { fill: '#ffffff', a: 1, w: 1.4, casing: ['#bdb4a4', 0.9] },
    { fill: '#ffffff', a: 0.95, w: 0.9, casing: ['#cbc3b3', 0.7] },
    { fill: '#ffffff', a: 0.8, w: 0.55 },
    { fill: '#ffffff', a: 0.7, w: 0.5 },
  ],
  political: [
    { fill: '#ffd36b', a: 0.95, w: 1.6, casing: ['#000000', 0.18] },
    { fill: '#ffffff', a: 0.85, w: 1.2 },
    { fill: '#ffffff', a: 0.6, w: 0.75 },
    { fill: '#ffffff', a: 0.35, w: 0.5 },
    { fill: '#ffffff', a: 0.3, w: 0.45 },
  ],
}
// The railways (topo/scripts/shinkeisei_rails.py; the user, 21 Dec 2026: "Yeah, put the railways in the app"), drawn as
// Japanese maps draw them: a state line striped, a private one, a funicular or a freight spur a thin line with cross
// ticks, the subway dashed and only close in. No colour until a line is under the cursor or clicked: then it lights in
// its own and names its stops. On the Satellite the tracks are black where every road is pale (the user: "satellite just
// looks like roads right now") and the subway is left out.
type RailKind = 'state' | 'private' | 'subway' | 'funicular' | 'freight'
type RailStop = { n: string; x: number; y: number; placed: boolean }
type Rail = { k: string; name: string; kind: RailKind; c: string; p: number[]; stops: RailStop[] }
const RAILS_IN: Record<RailKind, [number, number]> = { state: [7.75, 8.25], private: [8.5, 9], funicular: [9, 9.5], freight: [9.5, 10], subway: [10, 10.5] }
const STOPS_IN: [number, number] = [9.75, 10.25]
type RailLook = { track: string; stripe: string; edge: string | null; subway: string | null; ring: string }
const RAIL_LOOK: Partial<Record<CityMode, RailLook>> = {
  hybrid: { track: '#0b0d0e', stripe: '#f4efe0', edge: 'rgba(233,228,212,0.6)', subway: null, ring: '#0b0d0e' },
  terrain: { track: '#4a443e', stripe: '#ffffff', edge: null, subway: '#8c7f70', ring: '#4a443e' },
  political: { track: '#2a1016', stripe: '#ffffff', edge: null, subway: 'rgba(255,233,238,0.8)', ring: '#2a1016' },
}
const RAIL_REACH = 6 // screen px off a line that still count as on it
const MOVING_REDRAW = 120
const SETTLE = 350
// the browser's idle moments (Safari has no requestIdleCallback: a short timer standing in)
const idle = (cb: (dl: IdleDeadline) => void) =>
  'requestIdleCallback' in window
    ? window.requestIdleCallback(cb, { timeout: 2000 })
    : setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 8 } as IdleDeadline), 40)
const ROAD_TILE = 6 // map px
// whether a line of points (x, y, x, y ...) passes through a box: each segment clipped to it
function crosses(p: number[], x0: number, y0: number, x1: number, y1: number): boolean {
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1], dx = p[i + 2] - ax, dy = p[i + 3] - ay
    let t0 = 0, t1 = 1
    for (const [d, lo, hi] of [[dx, x0 - ax, x1 - ax], [dy, y0 - ay, y1 - ay]]) {
      if (d === 0) { if (lo > 0 || hi < 0) t1 = -1; continue }
      t0 = Math.max(t0, Math.min(lo / d, hi / d))
      t1 = Math.min(t1, Math.max(lo / d, hi / d))
    }
    if (t0 <= t1) return true
  }
  return false
}
// The stretches of a line that a box holds, each with how far along the line it starts, so that a dash laid on it falls
// where it would on the whole line. A line dashed whole at the deepest zoom was some 20,000 dashes for the railways and
// 87,000 for the wards at every redraw, nearly all of them off the screen (counted 22 Dec 2026).
type View = [number, number, number, number]
function stretches(p: number[], v: View): { from: number; p: number[] }[] {
  const out: { from: number; p: number[] }[] = []
  let run: number[] | null = null, d = 0
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3]
    if (Math.max(ax, bx) < v[0] || Math.min(ax, bx) > v[2] || Math.max(ay, by) < v[1] || Math.min(ay, by) > v[3]) run = null
    else {
      if (!run) out.push({ from: d, p: (run = [ax, ay]) })
      run.push(bx, by)
    }
    d += Math.hypot(bx - ax, by - ay)
  }
  return out
}
// the canvas as a box in map px, `pad` screen px let out on every side
const viewOf = (ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number, pad: number): View => {
  const dpr = window.devicePixelRatio || 1
  return [(ox - pad) / s, (oy - pad) / s, (ox + ctx.canvas.width / dpr + pad) / s, (oy + ctx.canvas.height / dpr + pad) / s]
}
const ramp = (z: number, [a, b]: [number, number]) => Math.min(1, Math.max(0, (z - a) / (b - a)))

// Ward names as Apple Maps sets a district: condensed capitals, tracked out (the
// user, 20 Dec 2026, with Apple's SETAGAYA: "A condensed font of some sort,
// probably in our family"). The nation names' face, at the width they use.
const NAME_FACE = "BlinkMacSystemFont, -apple-system, 'Roboto Condensed', 'Arial Narrow', sans-serif"
// a name is as large as lies inside its ward, between these
const NAME_PX: [number, number] = [7.5, 11.5]
// Once the landmarks and the streets are in (Leaflet 11, readout 18), the ward names step down: smaller and lighter by
// the ceiling (the user, 20 Dec 2026: "Maybe the ward names need to be getting smaller as we zoom in?")
const NAMES_STEP: [number, number] = [11, 12]
const nameTop = (z: number) => NAME_PX[1] - 2 * ramp(z, NAMES_STEP)
// A name too long for its ward is narrowed, to this at most, before it is set smaller
const NARROWEST = 0.8
const NAME_TRACK = 0.12 // em between letters
const nameFont = (px: number) => `600 condensed ${px}px ${NAME_FACE}`

// `bound` is the boundaries' own colour, a lilac no road uses: the ward lines dashed in it, the city's edge a soft
// band of it inside a fine line (the user, 20 Dec 2026, of the borders lost among the roads: "keep it consistent and
// professional like the rest of the map")
type Look = { line: string; lineA: number; edgeA: number; bound: string; ground: string | null; groundA?: [number, number]; name: string; halo: string; shade: [string, number][] }
const LOOKS: Record<Exclude<CityMode, 'zones'>, Look> = {
  // over the photograph: the nation border's white, let down
  hybrid: { line: '#ffffff', lineA: 0.8, edgeA: 0.9, bound: '#cbbcff', ground: null, name: 'rgba(226,233,240,0.95)', halo: 'rgba(14,20,18,0.6)', shade: [] },
  // over the nation's fill: the wards as lighter and darker cuts of it
  political: {
    // The nation's fill is tiled from a coarser coast than the city's, and its pixels are
    // sixteen screen px each in here: the city lays its own ground in the fill's colour
    line: '#ffffff', lineA: 0.75, edgeA: 0.95, bound: '#efe6ff', ground: '#bd3055', groundA: [1, 1], name: 'rgba(255,255,255,0.95)', halo: 'rgba(40,10,14,0.45)',
    shade: [['#ffffff', 0.1], ['#000000', 0.07], ['#ffffff', 0.2], ['#000000', 0.14], ['#ffffff', 0.04]],
  },
  // the ground here is the built-up footprint (builtUp, below), not the whole city
  terrain: { line: '#5a5148', lineA: 0.8, edgeA: 0.9, bound: '#8670c2', ground: '#ece7dc', groundA: [0.8, 1], name: 'rgba(74,68,62,0.95)', halo: 'rgba(250,248,242,0.85)', shade: [] },
}

// One canvas a third of the view larger on each side, redrawn at rest and moved
// and scaled as a picture between (BorderCanvas in main.ts is the same thing)
class Sheet extends L.Layer {
  static redrewAt = NaN // the zoom of the frame in which a stretched sheet was last drawn again
  private c = document.createElement('canvas')
  private corner: L.LatLng | null = null
  private drawnZoom = 0
  private drawnAt = 0
  private empty = true // nothing on the canvas: no need to clear it again
  private shown = ''
  private settling = 0
  // `fade` is the picture's opacity at a zoom: written every frame of a zoom, so a
  // fade runs with the zoom and not in steps at each redraw (the user, 20 Dec 2026:
  // the transition "isn't really smooth enough")
  constructor(
    private paneName: string,
    private z: string,
    private scaleAt: (z: number) => number,
    private fade: (z: number) => number,
    private paint: (ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number, z: number, moving: boolean) => void,
    // drawn again every frame of a wheel zoom (the names, whose size follows the zoom); the rest are stretched as a
    // picture between redraws at most every MOVING_REDRAW ms (the user, 20 Dec 2026: "optimize city viewing
    // experience and reduce lag": six canvases of a third more than the view, redrawn whole every frame, were it)
    private live = false,
    // too dear to draw at its best at every pause of a quick zoom: drawn as when moving, and at its best once the map
    // has been still for SETTLE ms
    private slow = false,
  ) {
    super()
  }
  private dim(z: number) {
    const o = this.fade(z).toFixed(2)
    if (o !== this.shown) this.c.style.opacity = this.shown = o
    return +o
  }
  onAdd(m: L.Map) {
    this.c.className = 'leaflet-zoom-animated'
    this.c.style.transformOrigin = '0 0'
    this.c.style.position = 'absolute'
    this.c.style.zIndex = this.z
    m.getPane(this.paneName)!.appendChild(this.c)
    // not 'zoomend' as well: Leaflet fires 'moveend' straight after it, and every sheet was drawn twice at each pause
    m.on('moveend resize', this.rest, this)
    m.on('movestart', this.unsettle, this)
    m.on('zoom', this.follow, this)
    m.on('zoomanim', this.animate, this)
    this.draw()
    return this
  }
  onRemove(m: L.Map) {
    this.c.remove()
    m.off('moveend resize', this.rest, this)
    m.off('movestart', this.unsettle, this)
    this.unsettle()
    m.off('zoom', this.follow, this)
    m.off('zoomanim', this.animate, this)
    return this
  }
  animate(e: L.ZoomAnimEvent) {
    const m = this._map
    if (!m || !this.corner) return
    // Leaflet's own zoom (the buttons) runs as one stretch of the picture: the fade runs beside it
    this.c.style.transition = 'opacity 0.25s cubic-bezier(0, 0, 0.25, 1)'
    this.dim(e.zoom)
    const scale = m.getZoomScale(e.zoom, this.drawnZoom)
    const at = (m as unknown as { _latLngToNewLayerPoint(l: L.LatLng, z: number, c: L.LatLng): L.Point })._latLngToNewLayerPoint(this.corner, e.zoom, e.center)
    L.DomUtil.setTransform(this.c, at, scale)
  }
  follow() {
    const m = this._map
    if (!m || !this.corner || (m as unknown as { _animatingZoom?: boolean })._animatingZoom) return
    // A sheet that was clear when the zoom began has nothing to stretch, and came in whole when the map stopped (the
    // user, 20 Dec 2026: "still load in quite awkwardly"): that one, and the live ones, are drawn again; the rest are
    // stretched, and drawn again only now and then so their fades keep moving
    this.c.style.transition = ''
    if (this.live || this.empty) return this.draw(true)
    // At most one of the stretched sheets is drawn again in a frame: they came due together and were drawn in the same
    // frame, all four on top of the names (measured 20 Dec 2026). A frame is told by its zoom, which all of them share.
    const z = m.getZoom()
    if (performance.now() - this.drawnAt > MOVING_REDRAW && Sheet.redrewAt !== z) {
      Sheet.redrewAt = z
      return this.draw(true)
    }
    this.dim(m.getZoom())
    L.DomUtil.setTransform(this.c, m.latLngToLayerPoint(this.corner), m.getZoomScale(m.getZoom(), this.drawnZoom))
  }
  rest() {
    this.c.style.transition = ''
    this.unsettle()
    if (!this.slow) return this.draw()
    this.draw(true)
    if (!this.empty) this.settling = window.setTimeout(() => this.draw(), SETTLE)
  }
  private unsettle() {
    clearTimeout(this.settling)
  }
  // the fade alone, where only that has changed
  refade() {
    if (this._map) this.dim(this._map.getZoom())
  }
  draw(moving = false) {
    const m = this._map
    if (!m) return
    const view = m.getSize()
    const padX = Math.round(view.x / 3), padY = Math.round(view.y / 3)
    const w = view.x + 2 * padX, h = view.y + 2 * padY
    const dpr = window.devicePixelRatio || 1
    const c = this.c
    const tl = m.containerPointToLayerPoint([-padX, -padY])
    this.corner = m.containerPointToLatLng([-padX, -padY])
    const z = m.getZoom()
    this.drawnZoom = z
    L.DomUtil.setTransform(c, tl, 1)
    this.drawnAt = performance.now()
    const s = this.scaleAt(z)
    const o = m.getPixelOrigin()
    // nothing of the city within the canvas: at zooms 6.5 to 8 every one of these was painted wherever in the world the
    // map was
    const x0 = (o.x + tl.x) / s, y0 = (o.y + tl.y) / s
    const away = x0 > BUILT_UP[2] || y0 > BUILT_UP[3] || x0 + w / s < BUILT_UP[0] || y0 + h / s < BUILT_UP[1]
    // clear only well away from where it shows: a zoom that starts here may fade it in. Not during a wheel zoom, which
    // draws the sheet again the frame it comes in: the names drawn unseen every frame from zoom 8.25 to 9.75 cost about
    // 30 ms a frame (measured 20 Dec 2026)
    const none = (this.dim(z) <= 0 || away) && (away || moving || (this.fade(z + 1.5) <= 0 && this.fade(z - 1.5) <= 0))
    if (none && this.empty) return
    // sized only once there is something to draw: each is some 50 MB on a large screen
    if (c.width !== w * dpr || c.height !== h * dpr) {
      c.width = w * dpr
      c.height = h * dpr
      c.style.width = w + 'px'
      c.style.height = h + 'px'
    }
    const ctx = c.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, c.width, c.height)
    this.empty = none
    if (none) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    this.paint(ctx, s, o.x + tl.x, o.y + tl.y, z, moving)
  }
}

// The closed rings a set of lines makes, joined end to end
function rings(lines: number[][]): number[][] {
  const ends = new Map<string, number[]>()
  const key = (x: number, y: number) => x + ',' + y
  lines.forEach((p, i) => {
    for (const k of [key(p[0], p[1]), key(p[p.length - 2], p[p.length - 1])]) (ends.get(k) ?? ends.set(k, []).get(k)!).push(i)
  })
  const used = new Array(lines.length).fill(false)
  const out: number[][] = []
  for (let i = 0; i < lines.length; i++) {
    if (used[i]) continue
    used[i] = true
    const ring = lines[i].slice()
    for (;;) {
      const x = ring[ring.length - 2], y = ring[ring.length - 1]
      if (ring.length > 2 && x === ring[0] && y === ring[1]) break
      const next = ends.get(key(x, y))?.find(j => !used[j])
      if (next == null) break
      used[next] = true
      const p = lines[next]
      if (p[0] === x && p[1] === y) for (let k = 2; k < p.length; k++) ring.push(p[k])
      else for (let k = p.length - 4; k >= 0; k -= 2) ring.push(p[k], p[k + 1])
    }
    out.push(ring)
  }
  return out
}
function inRings(rs: number[][], x: number, y: number): boolean {
  let n = 0
  for (const p of rs) {
    for (let k = 0; k + 3 < p.length; k += 2) {
      const y0 = p[k + 1], y1 = p[k + 3]
      if (y0 > y !== y1 > y && x < p[k] + ((y - y0) / (y1 - y0)) * (p[k + 2] - p[k])) n++
    }
  }
  return n % 2 === 1
}
const trace = (path: Path2D, p: number[]) => {
  path.moveTo(p[0], p[1])
  for (let k = 2; k < p.length; k += 2) path.lineTo(p[k], p[k + 1])
}

type Geom = { inner: { box: View; p: number[] }[]; edge: number[][]; ground: Path2D; shades: Path2D[]; wardRings: number[][][]; byArea: number[]; middle: [number, number] }
function build(city: City): Geom {
  const inner: Geom['inner'] = [], edge: number[][] = [], ground = new Path2D()
  const own: number[][][] = city.wards.map(() => [])
  const near: Set<number>[] = city.wards.map(() => new Set())
  const outline: number[][] = []
  for (const b of city.borders) {
    if (b.a > 0) {
      const box: View = [Infinity, Infinity, -Infinity, -Infinity]
      for (let k = 0; k < b.p.length; k += 2) {
        box[0] = Math.min(box[0], b.p[k]); box[2] = Math.max(box[2], b.p[k])
        box[1] = Math.min(box[1], b.p[k + 1]); box[3] = Math.max(box[3], b.p[k + 1])
      }
      inner.push({ box, p: b.p })
      own[b.a - 1].push(b.p)
      near[b.a - 1].add(b.b - 1)
      near[b.b - 1].add(b.a - 1)
    } else {
      if (b.a === 0) edge.push(b.p)
      outline.push(b.p)
    }
    if (b.b > 0) own[b.b - 1]?.push(b.p)
  }
  // the middle of the city: its ground's centre of area
  let ar = 0, mx = 0, my = 0
  for (const r of rings(outline)) {
    trace(ground, r)
    ground.closePath()
    for (let k = 0; k + 3 < r.length; k += 2) {
      const c = r[k] * r[k + 3] - r[k + 2] * r[k + 1]
      ar += c
      mx += (r[k] + r[k + 2]) * c
      my += (r[k + 1] + r[k + 3]) * c
    }
  }
  const middle: [number, number] = ar ? [mx / (3 * ar), my / (3 * ar)] : CITY.at
  const wardRings = own.map(rings)
  // neighbours never share a shade: the ward with the most neighbours picks first
  const shade = new Array(city.wards.length).fill(-1)
  const order = city.wards.map((_, i) => i).sort((a, b) => near[b].size - near[a].size)
  for (const i of order) {
    const taken = new Set([...near[i]].map(j => shade[j]))
    let c = 0
    while (taken.has(c)) c++
    shade[i] = c
  }
  const shades: Path2D[] = []
  wardRings.forEach((rs, i) => {
    const path = (shades[shade[i]] ??= new Path2D())
    for (const r of rs) { trace(path, r); path.closePath() }
  })
  const byArea = city.wards.map((_, i) => i).sort((a, b) => city.wards[b].km2 - city.wards[a].km2)
  return { inner, edge, ground, shades, wardRings, byArea, middle }
}

export type CityLayer = ReturnType<typeof initCity>

export function initCity(
  map: L.Map,
  scaleAt: (z: number) => number,
  opts: { mode: () => CityMode; flat: () => boolean; names: () => boolean; idle: () => boolean },
) {
  map.createPane('citylines')
  map.getPane('citylines')!.style.zIndex = '442' // over the border lines, under the markers
  map.getPane('citylines')!.style.pointerEvents = 'none'

  const base = map.getMaxZoom()
  const homeBounds = map.options.maxBounds
  let city: City | null = null
  let geom: Geom | null = null
  let held = false // the Ward Placer has the city: it draws its own

  const look = () => {
    const m = opts.mode()
    return m === 'zones' ? null : LOOKS[m]
  }
  const on = () => !!geom && !held && !!look()
  const z0 = () => map.getZoom()
  const mapSpace = (ctx: CanvasRenderingContext2D, s: number, ox: number, oy: number) => ctx.setTransform(ctx.getTransform().scale(s, s).translate(-ox / s, -oy / s))

  const builtUp = new Image()
  builtUp.onload = () => ground.draw()
  builtUp.src = builtUpUrl
  // the Satellite's picture: fetched the first time the city is near view on the Satellite (the user, 20 Dec 2026:
  // "Make Shinkeisei its own self-contained unit of sharper detail throughout")
  // decoded off the main thread (createImageBitmap) before its first draw, so that draw does not stall on it
  let sharp: ImageBitmap | HTMLImageElement | null = null
  let sharpAsked = false
  const sharpReady = () => !!sharp
  function wantSharp() {
    if (sharpAsked) return
    sharpAsked = true
    const fallback = () => {
      const img = new Image()
      img.src = sharpUrl
      img.decode().then(() => { sharp = img; ground.draw() }).catch(err => console.error('Satellite picture:', err))
    }
    if (!('createImageBitmap' in window)) return fallback()
    fetch(sharpUrl).then(r => r.blob()).then(b => createImageBitmap(b)).then(bm => { sharp = bm; ground.draw() }).catch(fallback)
  }

  // Four pictures, each drawn whole and faded by its own opacity. The ground goes in
  // with the tiled overlays, over the nations' fills (1) and under the rivers (3).
  const ground = new Sheet('overlayPane', '2', scaleAt,
    z => {
      const lk = look()
      if (on() && opts.mode() === 'hybrid') {
        if (z >= SHARP_IN[0] - 1) wantSharp()
        return sharpReady() ? ramp(z, SHARP_IN) : 0
      }
      if (!on() || !lk?.ground) return 0
      const [a0, a1] = lk.groundA ?? [0.5, 0.88]
      return ramp(z, EDGE_IN) * (a0 + (a1 - a0) * ramp(z, [7, 10]))
    },
    (ctx, s, ox, oy, _z, moving) => {
      mapSpace(ctx, s, ox, oy)
      if (opts.mode() === 'hybrid') {
        if (!sharpReady()) return
        // 'high' cost about 125 ms a redraw from zoom 10 in, 'low' about 24 (measured 20 Dec 2026), and a zoom redraws
        // every MOVING_REDRAW ms (the user, 20 Dec 2026: the map "gets extremely [laggy] in Shinkeisei at higher zoom
        // levels while zooming"): low while the map moves, high once it rests
        ctx.imageSmoothingQuality = moving ? 'low' : 'high'
        // only the part of it in view, on whole pixels of the picture and a few over
        const W = sharp!.width, H = sharp!.height, k = W / (BUILT_UP[2] - BUILT_UP[0]), v = viewOf(ctx, s, ox, oy, 0)
        const a0 = Math.max(0, Math.floor((v[0] - BUILT_UP[0]) * k) - 4), b0 = Math.max(0, Math.floor((v[1] - BUILT_UP[1]) * k) - 4)
        const a1 = Math.min(W, Math.ceil((v[2] - BUILT_UP[0]) * k) + 4), b1 = Math.min(H, Math.ceil((v[3] - BUILT_UP[1]) * k) + 4)
        if (a1 > a0 && b1 > b0) ctx.drawImage(sharp!, a0, b0, a1 - a0, b1 - b0, BUILT_UP[0] + a0 / k, BUILT_UP[1] + b0 / k, (a1 - a0) / k, (b1 - b0) / k)
        return
      }
      if (opts.mode() === 'terrain') {
        // Built-up ground as the Satellite has it (topo/scripts/shinkeisei_ground.py):
        // dense where the wards are small, thinning outward, off the hills. The user,
        // 20 Dec 2026, of the whole city laid pale: "still kind of just in the wilderness".
        if (builtUp.complete && builtUp.naturalWidth) ctx.drawImage(builtUp, BUILT_UP[0], BUILT_UP[1], BUILT_UP[2] - BUILT_UP[0], BUILT_UP[3] - BUILT_UP[1])
        return
      }
      ctx.fillStyle = opts.flat() ? '#bc002d' : look()!.ground!
      ctx.fill(geom!.ground, 'evenodd')
    }, false, true)
  const edge = new Sheet('citylines', '1', scaleAt, z => (on() ? ramp(z, EDGE_IN) : 0), (ctx, s, ox, oy, z) => {
    const lk = look()!
    mapSpace(ctx, s, ox, oy)
    const v = viewOf(ctx, s, ox, oy, 20), near = new Path2D()
    let any = false
    for (const p of geom!.edge) for (const r of stretches(p, v)) { trace(near, r.p); any = true }
    // a soft band of the boundary colour just inside the edge, then the edge itself fine on it
    if (any) {
      ctx.save()
      ctx.clip(geom!.ground, 'evenodd')
      ctx.lineJoin = 'round'
      ctx.strokeStyle = lk.bound
      ctx.globalAlpha = 0.22
      ctx.lineWidth = (9 + 5 * ramp(z, [8, 11])) / s
      ctx.stroke(near)
      ctx.globalAlpha = 0.18
      ctx.lineWidth = 4 / s
      ctx.stroke(near)
      ctx.restore()
      ctx.setLineDash([])
      ctx.strokeStyle = lk.bound
      ctx.globalAlpha = lk.edgeA
      ctx.lineWidth = (1.3 + 0.4 * ramp(z, [8, 10])) / s
      ctx.stroke(near)
    }
    // and out over the water, the city's waters: a long dash, lighter, unlike the wards' short one (the user, 20 Dec
    // 2026: "Have Shinkeisei's outline extend into the ocean albeit dashed ... just not the same as ward borders")
    ctx.lineCap = 'butt'
    ctx.strokeStyle = lk.bound
    ctx.globalAlpha = lk.edgeA * 0.7
    ctx.lineWidth = 1.1 / s
    ctx.setLineDash([11 / s, 6 / s])
    for (const p of city!.waters ?? []) for (const r of stretches(p, v)) {
      ctx.lineDashOffset = r.from
      const path = new Path2D()
      trace(path, r.p)
      ctx.stroke(path)
    }
    ctx.setLineDash([])
    ctx.lineDashOffset = 0
  })
  // The roads (topo/scripts/shinkeisei_roads.py): expressways, national routes, prefectural roads, local streets
  // and lanes, each class in from its own zoom. Fetched the first time the city comes near.
  // in square tiles of ROAD_TILE map px, each with its own path per class and the box its lines reach: only the
  // tiles in view are stroked (at zoom 11 about one street in twenty is on screen)
  type RoadTile = { box: [number, number, number, number]; paths: Path2D[] }
  let roadPaths: RoadTile[] | null = null
  let roadsAsked = false
  function wantRoads() {
    if (roadsAsked) return
    roadsAsked = true
    import('./data/shinkeisei-roads.json')
      .then(m => {
        const f = m.default as { roads: { c: number; p: number[] }[]; streets: { c: number; l: number[][] }[] }
        const tiles = new Map<string, RoadTile>()
        const add = (c: number, p: number[]) => {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
          for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]) }
          const key = Math.floor((x0 + x1) / 2 / ROAD_TILE) + ',' + Math.floor((y0 + y1) / 2 / ROAD_TILE)
          let t = tiles.get(key)
          if (!t) tiles.set(key, (t = { box: [x0, y0, x1, y1], paths: [0, 1, 2, 3, 4].map(() => new Path2D()) }))
          t.box = [Math.min(t.box[0], x0), Math.min(t.box[1], y0), Math.max(t.box[2], x1), Math.max(t.box[3], y1)]
          const P = t.paths[c]
          P.moveTo(p[0], p[1])
          for (let i = 2; i < p.length; i += 2) P.lineTo(p[i], p[i + 1])
        }
        // built in the browser's idle moments, a slice at a time, so the map does not stall on it
        const todo: [number, number[]][] = []
        for (const r of f.roads) todo.push([r.c, r.p])
        for (const st of f.streets) for (const l of st.l) todo.push([st.c, l])
        let at = 0
        const build = (dl: IdleDeadline) => {
          while (at < todo.length && dl.timeRemaining() > 2) for (const end = Math.min(todo.length, at + 200); at < end; at++) add(todo[at][0], todo[at][1])
          if (at < todo.length) return idle(build)
          roadPaths = [...tiles.values()]
          roads.draw()
        }
        idle(build)
      })
      .catch(err => console.error('Roads:', err))
  }
  const roads = new Sheet('citylines', '0', scaleAt,
    z => {
      if (!on() || opts.mode() === 'zones') return 0
      if (z >= ROADS_IN[0][0] - 1.5) wantRoads()                  // a level early: ready before they come in
      return roadPaths ? ramp(z, ROADS_IN[0]) : 0
    },
    (ctx, s, ox, oy, z) => {
      if (!roadPaths) return
      mapSpace(ctx, s, ox, oy)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      const style = ROAD_LOOK[opts.mode()] ?? ROAD_LOOK.political!
      // the tiles in view (the canvas, in map px)
      const cw = ctx.canvas.width / (window.devicePixelRatio || 1), ch = ctx.canvas.height / (window.devicePixelRatio || 1)
      const vx0 = ox / s, vy0 = oy / s, vx1 = (ox + cw) / s, vy1 = (oy + ch) / s
      const inView = roadPaths.filter(t => t.box[2] >= vx0 && t.box[0] <= vx1 && t.box[3] >= vy0 && t.box[1] <= vy1)
      // the least first, so the greater cross over them
      for (const c of [4, 3, 2, 1, 0]) {
        const st = style[c]
        if (!st) continue
        const a = ramp(z, ROADS_IN[c])
        if (a <= 0) continue
        const grow = 1 + ramp(z, [ROADS_IN[c][1], 11])            // wider as the map comes in
        if (st.casing) {
          ctx.globalAlpha = a * st.casing[1]
          ctx.strokeStyle = st.casing[0]
          ctx.lineWidth = (st.w * grow + 1.4) / s
          for (const t of inView) ctx.stroke(t.paths[c])
        }
        ctx.globalAlpha = a * st.a
        ctx.strokeStyle = st.fill
        ctx.lineWidth = (st.w * grow) / s
        for (const t of inView) ctx.stroke(t.paths[c])
      }
    })
  // --- the railways ---
  let rails: { line: Rail; path: Path2D; box: [number, number, number, number] }[] | null = null
  let railsAsked = false
  let railHover: string | null = null
  let railPinned: string | null = null
  const litLine = () => railPinned ?? railHover
  function wantRails() {
    if (railsAsked) return
    railsAsked = true
    import('./data/shinkeisei-rails.json')
      .then(m => {
        rails = (m.default as { lines: Rail[] }).lines.map(line => {
          const path = new Path2D(), p = line.p
          trace(path, p)
          const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity]
          for (let i = 0; i < p.length; i += 2) {
            box[0] = Math.min(box[0], p[i]); box[2] = Math.max(box[2], p[i])
            box[1] = Math.min(box[1], p[i + 1]); box[3] = Math.max(box[3], p[i + 1])
          }
          return { line, path, box }
        })
        railSheet.draw()
      })
      .catch(err => console.error('Railways:', err))
  }
  const railLook = () => RAIL_LOOK[opts.mode()] ?? RAIL_LOOK.political!
  const railShows = (k: RailKind, z: number) => (k === 'subway' && !railLook().subway ? 0 : ramp(z, RAILS_IN[k]))
  // a branch lights with its line: "Sakitama Main (branch)" is Sakitama Main
  const lineName = (l: Rail) => l.name.replace(/ \(.*/, '')
  function stopDot(ctx: CanvasRenderingContext2D, q: RailStop, s: number, r: number, ring: string) {
    ctx.beginPath()
    ctx.arc(q.x, q.y, r / s, 0, Math.PI * 2)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.strokeStyle = ring
    ctx.lineWidth = Math.max(1, r * 0.42) / s
    ctx.stroke()
  }
  const railSheet = new Sheet('citylines', '0', scaleAt,
    z => {
      if (!on()) return 0
      if (z >= RAILS_IN.state[0] - 1.5) wantRails()
      return rails ? ramp(z, RAILS_IN.state) : 0
    },
    (ctx, s, ox, oy, z) => {
      if (!rails) return
      mapSpace(ctx, s, ox, oy)
      ctx.lineJoin = 'round'
      const lk = railLook()
      const g = 0.6 + 0.4 * ramp(z, [8, 11]) // finer far out
      const v = viewOf(ctx, s, ox, oy, 12)
      const seen = new Map(rails.map(r => [r, stretches(r.line.p, v).map(q => { const path = new Path2D(); trace(path, q.p); return { from: q.from, path } })]))
      const go = (r: NonNullable<typeof rails>[number], color: string, w: number, dash: number[] = []) => {
        ctx.lineCap = dash.length ? 'butt' : 'round'
        ctx.setLineDash(dash.map(v => (v * g) / s))
        ctx.strokeStyle = color
        ctx.lineWidth = (w * g) / s
        for (const q of seen.get(r)!) {
          ctx.lineDashOffset = q.from
          ctx.stroke(q.path)
        }
      }
      for (const kind of ['subway', 'freight', 'funicular', 'private', 'state'] as RailKind[]) {
        const a = railShows(kind, z)
        if (a <= 0) continue
        ctx.globalAlpha = a
        const here = rails.filter(r => r.line.kind === kind && seen.get(r)!.length)
        if (kind === 'subway') for (const r of here) go(r, lk.subway!, 1.5, [5, 3.5])
        else if (kind === 'state') {
          if (lk.edge) for (const r of here) go(r, lk.edge, 4.4)
          for (const r of here) go(r, lk.track, 3.3)
          for (const r of here) go(r, lk.stripe, lk.edge ? 1.4 : 1.9, [7, 8])
        } else {
          // the ticks are the same line drawn wide in dashes a pixel long
          if (lk.edge) for (const r of here) go(r, lk.edge, 2.6)
          for (const r of here) go(r, lk.track, 1.4)
          for (const r of here) go(r, lk.track, 6, [1.2, 7.8])
        }
      }
      ctx.setLineDash([])
      ctx.lineDashOffset = 0
      const dots = ramp(z, STOPS_IN)
      if (dots > 0) {
        ctx.globalAlpha = dots
        const done = new Set<string>()
        for (const r of rails) {
          if (railShows(r.line.kind, z) < 0.5) continue
          for (const q of r.line.stops) {
            if (done.has(q.n)) continue
            done.add(q.n)
            if (q.x < v[0] || q.x > v[2] || q.y < v[1] || q.y > v[3]) continue
            stopDot(ctx, q, s, q.placed ? 3.4 : 2.3, lk.ring)
          }
        }
      }
      ctx.globalAlpha = 1
    })
  // The line under the cursor, or the one clicked, in its own colour over everything, its stops named where they fit
  const railLit = new Sheet('citylines', '5', scaleAt, z => (on() && rails && litLine() ? ramp(z, RAILS_IN.state) : 0), (ctx, s, ox, oy) => {
    const name = litLine()
    if (!rails || !name) return
    const lk = look()!
    const lines = rails.filter(r => lineName(r.line) === name)
    ctx.save()
    mapSpace(ctx, s, ox, oy)
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const [color, w, a] of [['#000000', 6.4, 0.4], [lines[0]?.line.c ?? '#ffffff', 3.8, 1]] as [string, number, number][]) {
      ctx.globalAlpha = a
      ctx.strokeStyle = color
      ctx.lineWidth = w / s
      for (const r of lines) ctx.stroke(r.path)
    }
    const stops = new Map<string, RailStop>()
    for (const r of lines) for (const q of r.line.stops) stops.set(q.n, q)
    for (const q of stops.values()) stopDot(ctx, q, s, q.placed ? 4.2 : 3.1, '#1b1b1b')
    ctx.restore()
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    // A stop's name keeps off the landmarks' icons and labels as well as the other stops, and a station whose landmark
    // is up is named by that alone, the two names crossfading as the landmark comes in (the user, 22 Dec 2026:
    // "Overlapping station labels when on a railway?")
    const taken: number[][] = [...stops.values()].map(q => [q.x * s - ox - 5, q.y * s - oy - 5, q.x * s - ox + 5, q.y * s - oy + 5])
    const marks = blockers.map(b => [b[0] * s - ox, b[1] * s - oy, b[2] * s - ox, b[3] * s - oy])
    const meets = (b: number[], t: number[]) => t[0] < b[2] && b[0] < t[2] && t[1] < b[3] && b[1] < t[3]
    const onLine = (b: number[]) => lines.some(r => crosses(r.line.p, (b[0] + ox) / s, (b[1] + oy) / s, (b[2] + ox) / s, (b[3] + oy) / s))
    for (const q of [...stops.values()].sort((a, b) => Number(b.placed) - Number(a.placed))) {
      const alpha = 1 - (marked.get(q.n) ?? 0)
      if (alpha <= 0.02) continue
      const px = q.placed ? 12 : 11
      ctx.font = `600 ${px}px -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif`
      const w = ctx.measureText(q.n).width, x = q.x * s - ox, y = q.y * s - oy
      const free = [[9, 0], [-9 - w, 0], [-w / 2, -14], [-w / 2, 14], [7, 11], [7, -11], [-7 - w, 11], [-7 - w, -11]]
        .map(([dx, dy]) => ({ dx, dy, b: [x + dx - 2, y + dy - px / 2 - 1, x + dx + w + 2, y + dy + px / 2 + 1] }))
        .filter(({ b }) => !taken.some(t => meets(b, t)) && (alpha < 1 || !marks.some(t => meets(b, t))))
      // to the right where that is free; pushed off it, a place clear of the line itself first
      const at = free[0]?.dx === 9 ? free[0] : free.find(f => !onLine(f.b)) ?? free[0]
      if (!at) continue
      taken.push(at.b)
      ctx.globalAlpha = alpha
      ctx.strokeStyle = lk.halo
      ctx.lineWidth = 3
      ctx.strokeText(q.n, x + at.dx, y + at.dy)
      ctx.fillStyle = lk.name
      ctx.fillText(q.n, x + at.dx, y + at.dy)
    }
    ctx.globalAlpha = 1
  })
  // the line within RAIL_REACH screen px of a point, the nearest of those drawn at this zoom
  function railUnder(ll: L.LatLng): Rail | null {
    const z = z0()
    if (!rails || !on() || !opts.idle() || z < RAILS_IN.state[1]) return null
    const p = map.project(ll, base), x = p.x / scaleAt(base), y = p.y / scaleAt(base)
    let best = RAIL_REACH / scaleAt(z), hit: Rail | null = null
    for (const r of rails) {
      if (r.line.kind === 'freight' || railShows(r.line.kind, z) < 0.5) continue
      if (x < r.box[0] - best || y < r.box[1] - best || x > r.box[2] + best || y > r.box[3] + best) continue
      const q = r.line.p
      for (let i = 0; i + 3 < q.length; i += 2) {
        const dx = q[i + 2] - q[i], dy = q[i + 3] - q[i + 1]
        const t = Math.min(1, Math.max(0, ((x - q[i]) * dx + (y - q[i + 1]) * dy) / (dx * dx + dy * dy || 1)))
        const d = Math.hypot(x - q[i] - t * dx, y - q[i + 1] - t * dy)
        if (d < best) { best = d; hit = r.line }
      }
    }
    return hit
  }
  // the line's name beside the cursor
  const railTip = document.createElement('div')
  railTip.id = 'rail-tip'
  railTip.hidden = true
  map.getContainer().appendChild(railTip)
  function tip(l: Rail | null, at?: L.Point) {
    railTip.hidden = !l
    if (!l || !at) return
    railTip.textContent = lineName(l) + (l.kind === 'state' || l.kind === 'private' ? ' Line' : l.kind === 'subway' ? ' Subway Line' : '')
    railTip.style.setProperty('--c', l.c)
    railTip.style.transform = `translate(${Math.round(at.x + 14)}px, ${Math.round(at.y + 14)}px)`
  }
  function relight() {
    railLit.draw()
    names.refade() // the ward names stand back while a line is lit: only their opacity, not every letter again
  }
  function setRailHover(l: Rail | null) {
    const n = l && lineName(l)
    if (n === railHover) return
    const was = litLine()
    railHover = n
    if (litLine() !== was) relight()
  }
  function pinRail(n: string | null) {
    const was = litLine()
    railPinned = n
    if (litLine() !== was) relight()
  }
  // the wards are the city's own drawing, not the nations' borders: the Borders switch leaves them
  // One ward lit: the one under the cursor, and the one whose panel is open (main.ts, focus): a light wash of the
  // boundary colour and its outline whole
  let hoverI = -1
  let focusName: string | null = null
  const wardPaths = new Map<number, Path2D>()
  const wardPath = (i: number) => {
    let p = wardPaths.get(i)
    if (!p) {
      p = new Path2D()
      for (const r of geom!.wardRings[i]) {
        p.moveTo(r[0], r[1])
        for (let k = 2; k < r.length; k += 2) p.lineTo(r[k], r[k + 1])
        p.closePath()
      }
      wardPaths.set(i, p)
    }
    return p
  }
  const lit = new Sheet('citylines', '2', scaleAt, z => (on() && (hoverI >= 0 || focusName) ? ramp(z, NAMES_IN) : 0), (ctx, s, ox, oy) => {
    if (!city || !geom) return
    const lk = look()!
    mapSpace(ctx, s, ox, oy)
    const fi = focusName ? city.wards.findIndex(w => w.name === focusName) : -1
    for (const [i, wash] of [[hoverI, 0.08], [fi, 0.14]] as [number, number][]) {
      if (i < 0) continue
      const p = wardPath(i)
      ctx.globalAlpha = wash
      ctx.fillStyle = lk.bound
      ctx.fill(p, 'evenodd')
      ctx.globalAlpha = 0.95
      ctx.strokeStyle = lk.bound
      ctx.lineJoin = 'round'
      ctx.lineWidth = 2 / s
      ctx.stroke(p)
    }
  })
  // the ward lines come in with the ward names, not before (the user, 20 Dec 2026, of a city at zoom 8 crossed by every
  // ward's dashes as well as its roads: "Doesnt this look really cluttered? Ward borders should fade in with the ward
  // names and be thinner")
  const wards = new Sheet('citylines', '3', scaleAt, z => (on() ? ramp(z, NAMES_IN) : 0), (ctx, s, ox, oy, z) => {
    const lk = look()!
    mapSpace(ctx, s, ox, oy)
    geom!.shades.forEach((path, i) => {
      const sh = lk.shade[i % Math.max(1, lk.shade.length)]
      if (!sh) return
      ctx.globalAlpha = sh[1]
      ctx.fillStyle = sh[0]
      ctx.fill(path, 'evenodd')
    })
    // the ward lines dashed in the boundary colour, the dash fixed on screen
    ctx.lineJoin = 'round'
    ctx.lineCap = 'butt'
    ctx.strokeStyle = lk.bound
    ctx.globalAlpha = lk.lineA
    ctx.lineWidth = (0.8 + 0.25 * ramp(z, [10, 12])) / s
    ctx.setLineDash([4.5 / s, 3.5 / s])
    const v = viewOf(ctx, s, ox, oy, 4), seen = new Path2D()
    for (const { box, p } of geom!.inner) if (box[2] >= v[0] && box[0] <= v[2] && box[3] >= v[1] && box[1] <= v[3]) trace(seen, p)
    ctx.stroke(seen)
    ctx.setLineDash([])
  })

  // A name set letter by letter, so the tracking is the same in every browser
  function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, track: number, stroke: boolean) {
    for (const ch of text) {
      if (stroke) ctx.strokeText(ch, x, y)
      else ctx.fillText(ch, x, y)
      x += ctx.measureText(ch).width + track
    }
  }
  const widthOf = (ctx: CanvasRenderingContext2D, text: string, track: number) => {
    let w = -track
    for (const ch of text) w += ctx.measureText(ch).width + track
    return w
  }
  // Every ward's name comes in at once, and a name's size follows the zoom: as
  // large as lies inside its ward, between the two sizes (the user, 20 Dec 2026:
  // "fade in SMOOTHLY, adjust size smoothly, all without lagging"). What lies
  // inside a ward is worked out once, as a height in map px; a frame of a zoom
  // only multiplies it. During a zoom each name is a picture made once and drawn
  // at its size, and the letters are set again when the map rests.
  let fits: Float32Array | null = null // per ward: the tallest its name can be, map px
  let aspect: Float32Array | null = null // per ward: its name's width over its height, narrowing counted
  let narrow: Float32Array | null = null // per ward: how far its name is narrowed (1 = not)
  let spot: Float32Array | null = null // per ward: where its name's middle goes, map px
  const probe = document.createElement('canvas').getContext('2d')!
  // No name is left out (the user, 20 Dec 2026, of Minami-Sakitama: "doesn't show.
  // Maybe if all of the ward names were centered in their ward properly and the
  // longer names were condensed more/displayed smaller they'd be fine?"). A name
  // goes where it can be largest inside its ward, tried over the ward's own box;
  // one that would still be under the least size when the names come in is narrowed.
  // It is a long search (every ward, about eighty places, three widths, ten steps each), and run at once it stalled the
  // map the first time the city came in (the user, 20 Dec 2026: "it's already sort of laggy when I first zoom into the
  // city"). So it runs a few wards at a time in the browser's idle moments from the moment the city loads, and
  // whatever is left when the names are wanted is finished then (`measured`).
  let mDone = 0
  let mFor: City | null = null
  function startMeasure() {
    if (!city || !geom) return
    const n = city.wards.length
    fits = new Float32Array(n)
    aspect = new Float32Array(n)
    narrow = new Float32Array(n)
    spot = new Float32Array(n * 2)
    mDone = 0
    mFor = city
    idle(measureSome)
  }
  function measureSome(dl: IdleDeadline) {
    if (!city || mFor !== city) return
    while (mDone < city.wards.length && dl.timeRemaining() > 2) measureOne(mDone++)
    if (mDone < city.wards.length) idle(measureSome)
    else pictures.clear()
  }
  // all wards measured, finishing here what idle time has not
  function measured(): boolean {
    if (!city || !geom) return false
    if (mFor !== city) startMeasure()
    if (mDone < city.wards.length) {
      while (mDone < city.wards.length) measureOne(mDone++)
      pictures.clear()
    }
    return true
  }
  function measureOne(i: number) {
    const wd = city!.wards[i]
    probe.font = nameFont(10)
    const enough = NAME_PX[0] / scaleAt(NAMES_IN[0])
    {
      const wide = widthOf(probe, wd.name.toUpperCase(), 10 * NAME_TRACK) / 10
      const rs = geom!.wardRings[i]
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const r of rs) {
        for (let k = 0; k < r.length; k += 2) {
          x0 = Math.min(x0, r[k]); x1 = Math.max(x1, r[k])
          y0 = Math.min(y0, r[k + 1]); y1 = Math.max(y1, r[k + 1])
        }
      }
      const at: [number, number][] = [[wd.lx, wd.ly]]
      for (let u = 1; u < 10; u++) for (let v = 1; v < 10; v++) at.push([x0 + ((x1 - x0) * u) / 10, y0 + ((y1 - y0) * v) / 10])
      let best = 0, bx = wd.lx, by = wd.ly, q = 1
      for (const tryQ of [1, 0.9, NARROWEST]) {
        const a = wide * tryQ
        const inside = (x: number, y: number, h: number) => [-1, -0.5, 0, 0.5, 1].every(u => [-1, 1].every(v => inRings(rs, x + u * (a * h * 0.5 + h * 0.3), y + v * h * 0.62)))
        let top = 0, tx = wd.lx, ty = wd.ly
        for (const [x, y] of at) {
          // worth a search only where it beats what is held by a margin: the first place tried is the ward's deepest point
          if (!inside(x, y, Math.max(top * 1.08, 0.02))) continue
          let lo = Math.max(top * 1.08, 0.02), hi = 4
          for (let k = 0; k < 10; k++) {
            const mid = (lo + hi) / 2
            if (inside(x, y, mid)) lo = mid
            else hi = mid
          }
          top = lo; tx = x; ty = y
        }
        if (top > best || tryQ === 1) { best = top; bx = tx; by = ty; q = tryQ }
        if (best >= enough) break
      }
      fits![i] = best
      narrow![i] = q
      aspect![i] = wide * q
      spot![i * 2] = bx
      spot![i * 2 + 1] = by
    }
  }
  // Where a ward's name goes now: its best place, or if a landmark covers that, the next clear one; if none is clear,
  // its best place all the same (a ward is never left unnamed). -> [x, y map px, size px]
  // A ward's name at its place and size now. -> [x, y map px, size px]
  function nameAt(i: number, s: number, z: number): [number, number, number] {
    return [spot![i * 2], spot![i * 2 + 1], Math.min(nameTop(z), Math.max(NAME_PX[0], fits![i] * s))]
  }
  // A name a landmark covers fades, with how much of it is covered, eased over FADE_MS so it never blinks; it never
  // moves (the user, 20 Dec 2026, after names that hid and then names that glided aside: "maybe the ward name just
  // needs to become translucent smoothly when it overlaps a landmark. The motion sucks.")
  const FADE_MS = 200
  const nameFade = new Map<number, { a: number; t: number }>()
  let fading = false
  function coveredShare(i: number, s: number, px: number): number {
    if (!blockers.length) return 0
    const w = aspect![i] * px, x = spot![i * 2], y = spot![i * 2 + 1]
    const x0 = x - w / 2 / s, y0 = y - px / 2 / s, x1 = x + w / 2 / s, y1 = y + px / 2 / s
    let a = 0
    for (const b of blockers) {
      const dw = Math.min(x1, b[2]) - Math.max(x0, b[0]), dh = Math.min(y1, b[3]) - Math.max(y0, b[1])
      if (dw > 0 && dh > 0) a += dw * dh
    }
    return Math.min(1, a / ((x1 - x0) * (y1 - y0)))
  }
  function nameAlpha(i: number, s: number, px: number, now: number): number {
    const c = coveredShare(i, s, px)
    const want = 1 - 0.75 * Math.min(1, Math.max(0, (c - 0.04) / 0.3)) // a sliver costs nothing, a third covered all
    let f = nameFade.get(i)
    if (!f) { nameFade.set(i, (f = { a: want, t: now })); return want }
    const k = 1 - Math.exp(-(now - f.t) / (FADE_MS / 3))
    f.a += (want - f.a) * Math.min(1, k)
    f.t = now
    if (Math.abs(want - f.a) > 0.01) fading = true
    else f.a = want
    return f.a
  }

  type Picture = { c: HTMLCanvasElement; w: number; h: number }
  const pictures = new Map<number, Picture>()
  let picturesOf = ''
  function picture(i: number, text: string, lk: Look): Picture {
    let p = pictures.get(i)
    if (p) return p
    const dpr = window.devicePixelRatio || 1
    const px = NAME_PX[1]
    const w = (aspect![i] / narrow![i]) * px + 8, h = px + 8
    const c = document.createElement('canvas')
    c.width = Math.ceil(w * dpr)
    c.height = Math.ceil(h * dpr)
    const ctx = c.getContext('2d')!
    ctx.scale(dpr, dpr)
    ink(ctx, text, 4, h / 2, px, lk)
    pictures.set(i, (p = { c, w, h }))
    return p
  }
  function ink(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, lk: Look) {
    ctx.font = nameFont(px)
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 2.2
    ctx.strokeStyle = lk.halo
    spaced(ctx, text, x, y, px * NAME_TRACK, true)
    ctx.fillStyle = lk.name
    spaced(ctx, text, x, y, px * NAME_TRACK, false)
  }
  // What the ward names give way to: the landmarks' icons and labels as drawn now, map px boxes (landmarks.ts sends
  // them every frame). A ward name one of them touches is not drawn (the user, 20 Dec 2026, of TSUNOHAZU printed
  // through Tsukumo Tower: "This is not good")
  let blockers: number[][] = []
  // the landmarks showing, by name, and how far each has faded in (0 to 1): a lit line leaves those stations' names to them
  let marked = new Map<string, number>()
  let zooming = false
  map.on('zoomstart', () => { zooming = true })
  map.on('zoomend viewreset', () => { zooming = false })
  const names = new Sheet('citylines', '4', scaleAt, z => (on() && opts.names() ? ramp(z, NAMES_IN) * (1 - 0.45 * ramp(z, NAMES_STEP)) * (litLine() ? 0.3 : 1) : 0), (ctx, s, ox, oy, z, moving) => {
    if (!city || !geom) return
    if (!measured()) return
    const lk = look()!
    if (picturesOf !== opts.mode()) {
      pictures.clear()
      picturesOf = opts.mode()
    }
    const view = map.getSize()
    const w1 = (view.x * 5) / 3, h1 = (view.y * 5) / 3
    const now = performance.now()
    fading = false
    for (let i = 0; i < city.wards.length; i++) {
      if (spot![i * 2] * s - ox < -200 || spot![i * 2] * s - ox > w1 + 200 || spot![i * 2 + 1] * s - oy < -100 || spot![i * 2 + 1] * s - oy > h1 + 100) continue
      const [nx, ny, px] = nameAt(i, s, z)
      const cx = nx * s - ox, cy = ny * s - oy
      ctx.globalAlpha = nameAlpha(i, s, px, now)
      const q = narrow![i]
      const w = aspect![i] * px
      const text = city.wards[i].name.toUpperCase()
      if (moving) {
        const p = picture(i, text, lk), k = px / NAME_PX[1]
        ctx.drawImage(p.c, cx - w / 2 - 4 * k * q, cy - (p.h * k) / 2, p.w * k * q, p.h * k)
      } else if (q === 1) ink(ctx, text, cx - w / 2, cy, px, lk)
      else {
        ctx.save()
        ctx.translate(cx, cy)
        ctx.scale(q, 1)
        ink(ctx, text, -w / q / 2, 0, px, lk)
        ctx.restore()
      }
    }
    ctx.globalAlpha = 1
    // a fade under way: the next frame
    if (fading && !fadeFrame) fadeFrame = requestAnimationFrame(() => {
      fadeFrame = 0
      names.draw(true)
      if (!fading) names.draw()                                           // the fade over: set sharp, not as a picture
    })
  }, true)
  let fadeFrame = 0
  const sheets = [ground, roads, railSheet, edge, lit, wards, names, railLit]

  // The city's marker gives way without leaving: its dot fades as the edge comes
  // in while its name slides to the middle of the city (the user, 20 Dec 2026:
  // "slowly and smoothly center itself in the SAR as the marker disappears"), and
  // the name goes as the wards' names come. Numbers on the marker itself, which
  // its rule reads (style.css); written only when they change.
  const markerPane = map.getPane('markerPane')!
  let marker: HTMLElement | null = null
  let wrote = ''
  let laid = '', lx0 = 0, ly0 = 0 // the name's own middle, from the marker's point
  function syncMarker() {
    if (!marker?.isConnected) {
      marker = markerPane.querySelector<HTMLElement>('.city-inside')
      wrote = laid = ''
    }
    if (!marker) return
    const z = z0()
    const t = on() ? ramp(z, EDGE_IN) : 0
    const gone = on() && opts.names() ? ramp(z, NAMES_IN) : 0
    let x = 0, y = 0
    const label = marker.lastElementChild as HTMLElement | null
    if (t > 0 && geom && label) {
      const key = label.style.cssText
      if (key !== laid) {
        laid = key
        lx0 = label.offsetLeft + label.offsetWidth / 2 - marker.offsetWidth / 2
        ly0 = label.offsetTop - marker.offsetHeight / 2
      }
      const s = scaleAt(z), e = t * t * (3 - 2 * t)
      x = e * ((geom.middle[0] - CITY.at[0]) * s - lx0)
      y = e * ((geom.middle[1] - CITY.at[1]) * s - ly0)
    }
    const next = `${(1 - t).toFixed(2)}|${(1 - gone).toFixed(2)}|${x.toFixed(1)}|${y.toFixed(1)}`
    if (next === wrote) return
    wrote = next
    marker.style.setProperty('--city-dot', (1 - t).toFixed(2))
    marker.style.setProperty('--city-name', (1 - gone).toFixed(2))
    marker.style.setProperty('--city-x', x.toFixed(1) + 'px')
    marker.style.setProperty('--city-y', y.toFixed(1) + 'px')
    marker.classList.toggle('city-inside-gone', gone >= 1)
  }
  map.on('zoom zoomend', syncMarker)

  // --- the ceiling ---
  // The map's zoom stops at its own ceiling everywhere but over the city. Past it
  // the view is kept on the city, so there is no leaving it for upscaled ground.
  let top = base
  let bound = false
  const toLatLng = (x: number, y: number) => map.unproject(L.point(x * scaleAt(base), y * scaleAt(base)), base)
  const cityBounds = () => L.latLngBounds(toLatLng(CITY.box[0] - 6, CITY.box[1] - 6), toLatLng(CITY.box[2] + 6, CITY.box[3] + 6))
  function overCity(): boolean {
    const p = map.project(map.getCenter(), base)
    const x = p.x / scaleAt(base), y = p.y / scaleAt(base)
    return x >= CITY.box[0] && x <= CITY.box[2] && y >= CITY.box[1] && y <= CITY.box[3]
  }
  function setTop(next: number) {
    if (next === top) return
    top = next
    map.eachLayer(l => {
      if (l instanceof L.TileLayer) (l.options as L.TileLayerOptions).maxZoom = top
    })
    if (map.getZoom() > top) map.setZoom(top, { animate: false })
    map.setMaxZoom(top)
  }
  function syncCeiling() {
    const past = z0() > base + 0.001
    setTop(held || past || (on() && overCity()) ? base + EXTRA_ZOOM : base)
    const want = past && !held
    if (want !== bound) {
      bound = want
      map.setMaxBounds(want ? cityBounds() : homeBounds!)
    }
    header.hidden = !bound
  }

  // Inside the city, its header at the top of the map: the city's wordmark and a round button back out (the user,
  // 20 Dec 2026: "provide a small header on the top of the map when in Shinkeisei, with a button that resets your zoom
  // so that you can leave"; with the wordmark: "Crop properly; no ugly box for the city header; just this and a round
  // logo'd exit button", "add shadows or something too to keep it legible"). The wordmark is the user's, its dark
  // ground cut away (workbench/avium-atlas/2026-12-19-shinkeisei/shinkeisei-wordmark-cut-full.png is the full cut).
  const header = document.createElement('div')
  header.id = 'city-header'
  header.hidden = true
  header.innerHTML =
    `<img class="ch-mark" src="${wordmarkUrl}" alt="${CITY.name}" draggable="false">` +
    `<button class="ch-leave" type="button" title="Leave City" aria-label="Leave City">` +
    `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4v6h6M10 20v-6H4M14 10l6.5-6.5M10 14l-6.5 6.5"/></svg>` +
    `</button>`
  document.body.appendChild(header)
  header.querySelector('button')!.addEventListener('click', () => {
    // out past the city's own levels to where its outline still shows, the view kept on it
    map.setView(map.getCenter(), base - 1, { animate: true })
  })
  // a map mode switched while the ceiling is up brings its own tile layers
  map.on('layeradd', e => {
    if (top > base && e.layer instanceof L.TileLayer) (e.layer.options as L.TileLayerOptions).maxZoom = top
  })
  map.on('moveend zoomend', syncCeiling)

  // A ward's name opens its panel (main.ts). The box is the name as drawn at this
  // zoom, in map px, a little padded; only while the names are in.
  function wardAt(ll: L.LatLng): Ward | null {
    if (!city || !on() || !opts.names() || !opts.idle() || ramp(z0(), NAMES_IN) < 0.5) return null
    if (!measured()) return null
    const s = scaleAt(z0())
    const p = map.project(ll, base)
    const x = p.x / scaleAt(base), y = p.y / scaleAt(base)
    for (let i = 0; i < city.wards.length; i++) {
      const [nx, ny, px] = nameAt(i, s, z0())
      const hw = (aspect![i] * px) / 2 + 3, hh = px / 2 + 3
      if (Math.abs(x - nx) * s <= hw && Math.abs(y - ny) * s <= hh) return city.wards[i]
    }
    return null
  }
  const container = map.getContainer()
  // the ward under the cursor, by its outline (boxes first)
  let boxes: Float32Array | null = null
  function wardUnder(ll: L.LatLng): number {
    if (!city || !on() || !opts.idle() || z0() < NAMES_IN[0]) return -1
    if (!boxes) {
      boxes = new Float32Array(city.wards.length * 4)
      geom!.wardRings.forEach((rs, i) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
        for (const r of rs) for (let k = 0; k < r.length; k += 2) { x0 = Math.min(x0, r[k]); x1 = Math.max(x1, r[k]); y0 = Math.min(y0, r[k + 1]); y1 = Math.max(y1, r[k + 1]) }
        boxes!.set([x0, y0, x1, y1], i * 4)
      })
    }
    const p = map.project(ll, base)
    const x = p.x / scaleAt(base), y = p.y / scaleAt(base)
    for (let i = 0; i < city.wards.length; i++) {
      if (x < boxes[i * 4] || y < boxes[i * 4 + 1] || x > boxes[i * 4 + 2] || y > boxes[i * 4 + 3]) continue
      if (inRings(geom!.wardRings[i], x, y)) return i
    }
    return -1
  }
  function setHover(i: number) {
    if (i === hoverI) return
    hoverI = i
    lit.draw()
  }
  map.on('mousemove', e => {
    const l = railUnder(e.latlng)
    setRailHover(l)
    tip(l, e.containerPoint)
    const i = l ? -1 : wardUnder(e.latlng)
    container.classList.toggle('ward-hover', !!l || i >= 0 || !!wardAt(e.latlng))
    setHover(i)
  })
  map.on('mouseout zoomstart', () => {
    container.classList.remove('ward-hover')
    setHover(-1)
    setRailHover(null)
    tip(null)
  })

  function redraw() {
    for (const sh of sheets) sh.draw()
    syncMarker()
    syncCeiling()
  }
  function setCity(next: City) {
    city = next
    geom = next.wards.length ? build(next) : null
    startMeasure()
    boxes = null
    wardPaths.clear()
    nameFade.clear()
    hoverI = -1
    redraw()
  }
  // The dev server hands the file over on request, so a regrow in the Ward Placer
  // never reloads the page; a build carries it as a chunk of its own
  const load: Promise<City> = import.meta.env.DEV
    ? fetch('/__wards').then(r => r.json()).then(j => j.city as City)
    : import('./data/shinkeisei-wards.json').then(m => m.default as City)
  const ready = load.then(c => {
    for (const sh of sheets) sh.addTo(map)
    setCity(c)
    return c
  })
  ready.catch(err => console.error('City:', err))

  return {
    base,
    // the city whose marker gives way
    is: (name: string, nation: string) => name === CITY.name && nation === CITY.nation,
    syncMarker,
    setCity,
    wardAt,
    // the ward a point is in, once the ward lines show: a click anywhere in a ward opens it (the user, 20 Dec 2026:
    // "make clicking on the ward (even without name) open its sidebar")
    wardIn(ll: L.LatLng): Ward | null {
      const i = wardUnder(ll)
      return i >= 0 ? city!.wards[i] : null
    },
    // a click on a railway keeps its line lit; one anywhere else, or on it again, lets it go. -> whether a line took it
    railClick(ll: L.LatLng): boolean {
      const l = railUnder(ll), n = l && lineName(l)
      pinRail(n === railPinned ? null : n)
      tip(l, map.latLngToContainerPoint(ll))
      return !!l
    },
    clearRail(): boolean {
      if (!railPinned) return false
      pinRail(null)
      return true
    },
    // the landmarks' boxes the ward names and a lit line's stop names give way to (map px), and which landmarks show
    block(boxes: number[][], shown: Map<string, number>) {
      const same = boxes.length === blockers.length && boxes.every((b, i) => b.every((v, k) => v === blockers[i][k])) &&
        shown.size === marked.size && [...shown].every(([n, a]) => marked.get(n) === a)
      if (same) return
      blockers = boxes
      marked = shown
      // during a zoom the boxes change every frame and the names are drawn every frame anyway: drawing them here as well
      // drew them twice a frame (measured 20 Dec 2026)
      if (zooming) return
      names.draw(true)                                                    // a name now covered starts its fade
      if (litLine()) railLit.draw(true)
    },
    // the ward whose panel is open, lit (null: none)
    focus(name: string | null) {
      if (name === focusName) return
      focusName = name
      lit.draw()
    },
    // the wards as they stand now (a regrow in the Ward Placer replaces them)
    wards: (): Ward[] => city?.wards ?? [],
    // the wards once loaded, for a #ward= address
    ready,
    redraw,
    hold(next: boolean) {
      if (held === next) return
      held = next
      redraw()
    },
  }
}
