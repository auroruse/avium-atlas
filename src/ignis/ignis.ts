// The Ignis System section: the 3D scene, the names that show in it under
// the cursor, and the dock under it. The page lends it a panel (the same
// one a city opens in) and the IC clock; everything else is here.
import './ignis.css'
import { BODIES, HOME, IgnisScene, bodyOf, type Light, type View } from './scene'
import { panelHtml } from './panel'
import aviumUrl from '../assets/ignis/avium.webp'
import surtaraUrl from '../assets/ignis/surtara.webp'
import reliefUrl from '../assets/ignis/surtara-relief.webp'
import baunerthUrl from '../assets/ignis/baunerth.webp'
import taureliaUrl from '../assets/ignis/taurelia.webp'
import kifuneUrl from '../assets/ignis/kifune.webp'
import kifuneReliefUrl from '../assets/ignis/kifune-relief.webp'
import iceUrl from '../assets/ignis/kifune-stream.webp'
import globesUrl from '../assets/ignis/globes.webp'

export interface Host {
  root: HTMLElement // where the scene goes
  lights: () => Light[] // the Atlas's cities, lit on Avium's night side
  icNow: () => number
  rate: () => number // IC seconds to a real second, for the pace of the moons
  openPanel: (html: string) => HTMLElement // shows the panel, returns it
  closePanel: () => void
  panelCover: () => number // px of the scene the open panel hides on the left
  changed?: (id: string | null) => void // for the address
}
// Where the Map stands: the map px at the middle of its box, that middle on the
// page, screen px to a map px, and how far it is turned (degrees)
export interface MapView { x: number; y: number; cx: number; cy: number; scale: number; turn: number }
const MAP_PX = 6000
export interface Ignis {
  open(id?: string | null, from?: () => MapView): void // from: curl the Map into Avium on the way in
  leave(to: () => MapView): Promise<void> // back to Avium, and flat into the Map
  warm(): void // get ready unseen
  close(): void; select(id: string | null): void; isOpen(): boolean; panelClosed(): void
}

// The dock: the bodies in order out from the star, each a picture of itself
// (globes.webp, eight tiles in this order) at a size that hints at its own
const GLOBES: [id: string, px: number][] = [['ignis-prime', 46], ['umbra-magna', 40], ['hephae', 17], ['surtara', 22], ['avium', 23], ['baunerth', 34], ['kifune', 34], ['celithea', 50]]
const icon = (d: string) => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const TOOLS: [id: string, name: string, svg: string][] = [
  ['reset', 'Reset View', icon('<path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/>')],
  ['above', 'Face-On View', icon('<circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="5.6"/><circle cx="12" cy="12" r="9.2"/>')],
  ['orbits', 'Orbits', icon('<circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><ellipse cx="12" cy="12" rx="9.8" ry="4.4"/><circle cx="20" cy="9.5" r="1.9" fill="currentColor" stroke="none"/>')],
  ['out', 'Zoom Out', icon('<path d="M5.5 12h13"/>')],
  ['in', 'Zoom In', icon('<path d="M12 5.5v13M5.5 12h13"/>')],
]

export function mountIgnis(host: Host): Ignis {
  const phone = () => !matchMedia('(min-width: 900px)').matches
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const root = host.root
  root.classList.add('ig-root')
  root.innerHTML =
    `<canvas class="ig-canvas"></canvas><div class="ig-names"></div><div class="ig-load"><i></i></div>` +
    `<div class="ig-dock"><div class="ig-line">${GLOBES.map(([id, px], i) => `<button type="button" class="ig-globe" data-body="${id}" aria-label="${bodyOf(id).name}" style="--s:${px}px"><i style="background:url('${globesUrl}') ${(i / 7) * 100}% 0 / 800% 100%"></i><span class="ig-tag">${bodyOf(id).name}</span></button>`).join('')}</div>` +
    `<div class="ig-tools">${TOOLS.map(([id, name, svg]) => `<button type="button" class="ig-tool" data-tool="${id}" aria-label="${name}">${svg}<span class="ig-tag">${name}</span></button>`).join('')}</div></div>`
  const $ = <T extends HTMLElement>(q: string) => root.querySelector(q) as T
  const canvas = $<HTMLCanvasElement>('canvas'), names = $('.ig-names'), dock = $('.ig-dock'), load = $('.ig-load')

  // each body's name, shown while it is pointed at (or reached by Tab)
  const label = new Map(BODIES.map(b => {
    const el = document.createElement('button'); el.type = 'button'; el.className = 'ig-mark'; el.setAttribute('aria-label', b.name)
    el.innerHTML = `<span class="ig-tag">${b.name}</span>`
    el.addEventListener('click', () => select(b.id)); names.append(el); return [b.id, el] as const
  }))

  let scene: IgnisScene | null = null, opened = false, raf = 0, last = 0, clock = 0
  let ic = host.icNow() // the planets stand where the RP clock has them, and run at its pace
  let picked: string | null = null, hoverMap: string | null = null, hoverDock: string | null = null
  let quality = 1, slow = 0, fast = 0, failed = false

  const cap = () => { const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio || 1, 2); return Math.min(d, Math.sqrt((phone() ? 1.3e6 : 4.2e6) / (w * h))) * quality }
  const fit = () => { if (!scene || !canvas.clientWidth) return; const k = cap(); scene.resize(canvas.clientWidth * k, canvas.clientHeight * k) }

  function start() {
    if (scene || failed) return
    try { scene = new IgnisScene(canvas, phone()) } catch { failed = true; load.innerHTML = 'This Browser Cannot Show 3D'; load.classList.add('is-off'); return }
    fit()
    const bar = load.querySelector('i') as HTMLElement
    const pic = async (url: string) => createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none' })
    scene.load(Promise.all([aviumUrl, surtaraUrl, reliefUrl, baunerthUrl, taureliaUrl, kifuneUrl, kifuneReliefUrl, iceUrl].map(pic)).then(([avium, surtara, surtaraRelief, baunerth, taurelia, kifune, kifuneRelief, ice]) => ({ avium, surtara, surtaraRelief, baunerth, taurelia, kifune, kifuneRelief, ice, lights: host.lights() })), v => { bar.style.transform = `scaleX(${v})` }).then(() => {
      if (!scene) return
      if (opened) arrive()
    }).catch(e => { console.error('ignis', e); failed = true; load.textContent = 'Not Loaded'; load.classList.add('is-off') })
  }
  // Loaded and open: along the way from the Map, or straight to the view
  let coming: (() => MapView) | null = null, seen = false
  function arrive() {
    if (!scene) return
    scene.place(ic); fit(); frameHome()
    root.classList.add('is-ready')
    if (coming) {
      scene.shift = [0, rest()]; trip = { dir: 1, t: 0, map: coming, far: structuredClone(scene.goal), spin: null, end: () => {} }; coming = null
    } else {
      if (!seen) { scene.view = structuredClone(scene.goal); if (picked) goTo(picked); else if (!still) { scene.view.dist *= 1.5; scene.view.yaw += 26; scene.view.pitch += 12 } } else if (picked) goTo(picked)
    }
    if (!trip) moving(false)
    seen = true; run()
  }

  // The way between the Map and the whole system, one clock run forward or back:
  // the picture comes up over the Map with the Map's square laid in it just where
  // it was; the square draws back to show all of itself, curls into the globe, and
  // the eye backs away from Avium
  interface Trip { dir: 1 | -1; t: number; map: () => MapView; far: View; spin: number | null; end: () => void }
  let trip: Trip | null = null
  const LONG = 3100
  const rest = () => (phone() ? 0.16 : 0.04) // how far up the picture sits with no panel open
  function along(q: Trip) {
    const s = scene!, W = canvas.clientWidth, H = canvas.clientHeight / 2, ease = (a: number, b: number) => { const x = Math.max(0, Math.min(1, (q.t - a) / (b - a))); return x * x * (3 - 2 * x) }
    s.shift[0] *= 0.88; s.shift[1] += (rest() - s.shift[1]) * 0.12
    const big = s.fly(ease(1500, LONG), q.far, q.spin); s.whole = ease(1640, 1880); s.draw(clock)
    const m = q.map(), box = canvas.getBoundingClientRect(), a = ease(60, 1080), from = (m.scale * MAP_PX) / H, to = (0.86 * Math.min(W, H * 2)) / H, size = Math.exp(Math.log(from) * (1 - a) + Math.log(to) * a), w = Math.abs(from / to - 1) < 0.02 ? a : (1 / size - 1 / from) / (1 / to - 1 / from)
    const sx = (m.cx - box.left - W / 2) / H, sy = (H - (m.cy - box.top)) / H, turn = m.turn > 180 ? m.turn - 360 : m.turn
    const alpha = Math.max(0, Math.min(1, (big - 0.2) / 0.42))
    if (alpha > 0) s.sheet({ mx: (m.x / MAP_PX) * (1 - w) + 0.5 * w, my: (m.y / MAP_PX) * (1 - w) + 0.5 * w, sx: sx * (1 - a) + s.shift[0] * a, sy: sy * (1 - a) + s.shift[1] * a, size, turn: turn * (1 - a) }, Math.max(0, Math.min(1, (q.t - 640) / 1150)), ease(1250, 2300), alpha)
    canvas.style.opacity = String(Math.max(0, Math.min(1, q.t / 280)))
  }
  // once the picture covers the map, the map need not be drawn under it
  function moving(on: boolean) { root.classList.toggle('is-moving', on); document.body.classList.toggle('ignis-full', !on && opened && !!scene?.ready); if (!on) { canvas.style.opacity = ''; if (scene) scene.whole = 1 } }

  // the whole system in view whatever the window's shape
  let homeView: View = structuredClone(HOME) // the default view, as this window frames it
  function frameHome() { if (!scene) return; scene.go(null); const a = (canvas.clientWidth - host.panelCover()) / Math.max(1, canvas.clientHeight); if (a < 1.6) { const n = Math.min(1, (1.6 - a) / 1.1); scene.goal.dist = Math.min(110, scene.goal.dist * Math.min(2.2, 1.6 / a)); scene.goal.target = [13.5 - n * 2, 0, -2.2]; scene.goal.pitch += n * 13; scene.goal.yaw -= n * 34 }; homeView = structuredClone(scene.goal) }

  // a narrow window stands farther back, so the body fits its width
  function goTo(id: string) { scene!.go(id); const a = canvas.clientWidth / Math.max(1, canvas.clientHeight); if (a < 0.9) scene!.goal.dist *= Math.min(1.6, 0.9 / a) * (id === 'kifune' ? 1.12 : 0.72) } // Kifune's two stand side by side

  function run() { cancelAnimationFrame(raf); last = 0; raf = requestAnimationFrame(tick) }
  function tick(now: number) {
    if (!opened || !scene?.ready) return
    raf = requestAnimationFrame(tick)
    if (trip && !last) last = now // the first frame of a journey starts its clock
    const gap = last ? now - last : 16, dt = Math.min(0.1, gap / 1000); last = now; clock += dt
    // hold a steady rate: fewer pixels when frames run late, more when there is room
    // (a very late frame counts for more, but one alone, as after a hidden tab, is not enough)
    { slow = gap > 24 ? slow + Math.min(12, gap / 24) : Math.max(0, slow - 0.5); fast = gap < 18 ? fast + 1 : 0; if (slow > 24 && quality > 0.35) { quality = Math.max(0.35, quality * (gap > 80 ? 0.65 : 0.85)); slow = 0; fit() } else if (fast > 900 && quality < 1) { quality = Math.min(1, quality * 1.08); fast = 0; fit() } }
    ic = host.icNow()
    scene.place(ic, dt, host.rate() / 86400)
    if (trip) {
      const q = trip; q.t = Math.max(0, Math.min(LONG, q.t + q.dir * Math.min(gap, 50))); along(q)
      if (q.dir > 0 ? q.t >= LONG : q.t <= 0) { trip = null; if (q.dir > 0) moving(false); q.end() }
      return
    }
    scene.hover = hoverMap ?? hoverDock
    // slide the view clear of the panel, or above it on a phone
    const H = canvas.clientHeight || 1, wx = host.panelCover() / H, wy = phone() ? (picked ? 0.46 : rest()) : rest(), k = 1 - Math.exp(-dt * 6)
    scene.shift[0] += (wx - scene.shift[0]) * k; scene.shift[1] += (wy - scene.shift[1]) * k
    scene.move(dt); scene.draw(clock); layNames(); showDock()
    scene.paintOn() // never during a journey, which has no frame to spare
  }

  const wrote = new Map<string, string>()
  function layNames() {
    const s = scene!, f = s.focus ? bodyOf(s.focus) : null, home = f && (f.kind === 'moon' ? f.of : f.id), W = canvas.clientWidth, H = canvas.clientHeight
    for (const b of BODIES) {
      const el = label.get(b.id)!, p = s.spot(b.id), on = !p.hidden && p.x > host.panelCover() && p.x < W && p.y > 0 && p.y < H && (b.kind !== 'moon' || (home === b.of && s.apart(b, p))) && !(b.id === s.focus && p.r > 60)
      const now = on ? `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.r.toFixed(1)} ${b.id === s.hover}` : ''
      if (now === wrote.get(b.id)) continue // written only when it has changed
      wrote.set(b.id, now)
      el.classList.toggle('is-on', on); el.classList.toggle('is-lit', on && b.id === s.hover); el.tabIndex = on ? 0 : -1
      if (!on) continue
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`; el.style.setProperty('--foot', (p.r < 7 ? 14 : p.r + 9).toFixed(1) + 'px')
    }
  }
  // Reset View is lit only when there is something to put back
  let above = false, shownReset = true
  function showDock() {
    const g = scene!.goal, h = homeView, away = !!picked || above || Math.abs(Math.log(g.dist / h.dist)) > 0.02 || Math.abs(g.yaw - h.yaw) > 0.5 || Math.abs(g.pitch - h.pitch) > 0.5 || Math.hypot(...g.target.map((v, i) => v - h.target[i])) > 0.05
    if (away !== shownReset) { shownReset = away; dock.querySelector<HTMLButtonElement>('[data-tool="reset"]')!.disabled = !away }
  }
  const press = (tool: string, on: boolean) => dock.querySelector(`[data-tool="${tool}"]`)!.setAttribute('aria-pressed', String(on))
  function setAbove(on: boolean) { if (above === on) return; above = on; press('above', on) }
  press('above', false); press('orbits', false)
  const tools: Record<string, () => void> = {
    reset() { setAbove(false); select(null); frameHome() },
    above() {
      if (above) return tools.reset()
      if (picked) select(null)
      setAbove(true)
      const s = scene!, a = Math.min(1, canvas.clientWidth / Math.max(1, canvas.clientHeight)); s.look({ target: [0, 0, 0], dist: 158 / a, yaw: homeView.yaw, pitch: 86 })
    },
    orbits() { const on = scene!.lines === 1; scene!.lines = on ? 6 : 1; press('orbits', on) },
    out() { scene!.zoom(1.6) },
    in() { scene!.zoom(1 / 1.6) },
  }
  dock.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button'); if (!b || !scene?.ready || trip) return
    if (b.dataset.body) select(b.dataset.body === picked ? null : b.dataset.body); else tools[b.dataset.tool!]()
  })
  dock.addEventListener('pointerover', e => { hoverDock = ((e.target as HTMLElement).closest('[data-body]') as HTMLElement | null)?.dataset.body ?? null })
  dock.addEventListener('pointerleave', () => { hoverDock = null })

  function select(id: string | null) {
    if (id === picked || (id && trip)) return
    picked = id; if (id) setAbove(false)
    for (const r of dock.querySelectorAll<HTMLElement>('[data-body]')) { r.classList.toggle('is-on', r.dataset.body === id); r.setAttribute('aria-pressed', String(r.dataset.body === id)) }
    if (id) {
      const p = host.openPanel(panelHtml(id))
      for (const l of p.querySelectorAll<HTMLElement>('.ig-link')) l.addEventListener('click', () => select(l.dataset.body!))
      if (scene?.ready) goTo(id)
    } else { host.closePanel(); if (scene) scene.loose = true } // the view stays as it is: Reset View puts it back
    host.changed?.(id)
  }

  // drag to turn, wheel or pinch to zoom, click to open
  const down = new Map<number, { x: number; y: number }>()
  let moved = 0, pinch = 0
  const at = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); down.set(e.pointerId, at(e)); if (down.size === 1) moved = 0; pinch = 0 })
  canvas.addEventListener('pointermove', e => {
    const p = at(e), q = down.get(e.pointerId)
    if (!scene?.ready) return
    if (!q) { hoverMap = scene.hit(p.x, p.y); canvas.style.cursor = hoverMap ? 'pointer' : ''; return }
    if (down.size === 1) { const dx = p.x - q.x, dy = p.y - q.y; moved += Math.abs(dx) + Math.abs(dy); if (moved > 4) { setAbove(false); scene.drag(dx, dy); canvas.style.cursor = 'grabbing' } }
    down.set(e.pointerId, p)
    if (down.size === 2) { const [a, b] = [...down.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) scene.zoom(pinch / d, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch = d; moved = 99 }
  })
  const up = (e: PointerEvent) => {
    const had = down.delete(e.pointerId); pinch = 0; canvas.style.cursor = ''
    if (!had || down.size || moved > 4 || e.type === 'pointercancel' || !scene?.ready) return
    const p = at(e), id = scene.hit(p.x, p.y, e.pointerType !== 'mouse')
    if (id) select(id); else if (picked) select(null)
  }
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('pointerleave', () => { hoverMap = null })
  canvas.addEventListener('wheel', e => { e.preventDefault(); const r = canvas.getBoundingClientRect(); if (scene?.ready) scene.zoom(Math.exp(Math.max(-90, Math.min(90, e.deltaY * (e.deltaMode ? 16 : 1))) * (e.ctrlKey ? 0.014 : 0.0034)), e.clientX - r.left, e.clientY - r.top) }, { passive: false })
  // the graphics card may give up once; a second time it is not asked again
  let lost = 0
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); scene = null; root.classList.remove('is-ready'); if (++lost > 1) { failed = true; load.textContent = 'Not Loaded'; load.classList.add('is-off') } })
  canvas.addEventListener('webglcontextrestored', () => { if (opened) start() })
  addEventListener('keydown', e => { if (opened && e.key === 'Escape' && picked) select(null) })
  new ResizeObserver(fit).observe(canvas)

  return {
    open(id = null, from) {
      if (id && !bodyOf(id)) id = id === 'argentis' ? 'kifune' : null // an old address
      if (opened) { if (trip && trip.dir < 0) { trip.dir = 1; trip.end = () => {} } if (id) select(id); return }
      opened = true; root.hidden = false; coming = from && !still && !failed ? from : null; moving(!!coming)
      if (id) select(id)
      if (scene?.ready) arrive(); else start()
    },
    leave(to) {
      if (!scene?.ready || !opened || still) return Promise.resolve()
      if (trip) { trip.dir = -1; trip.map = to; return new Promise(end => { trip!.end = end }) } // turned round on the way
      const far = structuredClone(scene.view), spin = scene.aviumSpin
      setAbove(false)
      select(null); moving(true)
      return new Promise(end => { trip = { dir: -1, t: LONG, map: to, far, spin, end } })
    },
    warm() { if (!opened) start() },
    close() { opened = false; trip = null; coming = null; cancelAnimationFrame(raf); if (picked) select(null); moving(false); root.hidden = true },
    select, isOpen: () => opened,
    panelClosed() { if (picked) select(null) },
  }
}
