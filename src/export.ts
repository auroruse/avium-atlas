// Export: the map as it is on screen (its mode, its layers, its names) drawn
// again at several times the screen's resolution.
//
// It used to be html2canvas, a screenshot of the page's markup: tiles at screen
// resolution and upscaled, and none of what the map's look rests on (the outline
// round every name, masks, blend modes). This draws each part itself:
//   tile layers   fetched again at the zoom the output needs, up to each layer's
//                 deepest native level, with the layer's and its pane's opacity,
//                 CSS filter and blend mode
//   image layers  drawn from their own pictures
//   vector layers the SVG Leaflet renders, rasterised at the output's scale
//   markers       city dots drawn as circles, names as real text with their
//                 outline, and any SVG or picture inside a marker
// Everything is placed where it stands on screen, times k.
import L from 'leaflet'

type Ctx = CanvasRenderingContext2D

const MAX_PIXELS = 64e6 // well inside Chrome's canvas limit, and a file people can open
const MAX_SIDE = 16384

export function exportScale(map: L.Map, want: number): number {
  const { x: w, y: h } = map.getSize()
  return Math.max(1, Math.min(want, Math.sqrt(MAX_PIXELS / (w * h)), MAX_SIDE / Math.max(w, h)))
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => res(img)
    img.onerror = () => res(null)
    img.src = src
  })
}

// Opacity, filter and blend that an element and the panes it sits in apply
function effects(el: Element, stop: Element) {
  let alpha = 1
  const filters: string[] = []
  let blend = 'normal'
  for (let n: Element | null = el; n && n !== stop; n = n.parentElement) {
    const cs = getComputedStyle(n)
    alpha *= Number(cs.opacity) || 0
    if (cs.filter && cs.filter !== 'none') filters.unshift(cs.filter)
    if (blend === 'normal' && cs.mixBlendMode && cs.mixBlendMode !== 'normal') blend = cs.mixBlendMode
    if (cs.visibility === 'hidden' || cs.display === 'none') alpha = 0
  }
  return { alpha, filter: filters.join(' ') || 'none', blend }
}

function withEffects(ctx: Ctx, fx: { alpha: number; filter: string; blend: string }, draw: () => void) {
  if (fx.alpha <= 0.001) return
  ctx.save()
  ctx.globalAlpha = fx.alpha
  ctx.filter = fx.filter
  ctx.globalCompositeOperation = (fx.blend === 'normal' ? 'source-over' : fx.blend) as GlobalCompositeOperation
  draw()
  ctx.restore()
}

async function pool<T>(items: T[], n: number, fn: (t: T) => Promise<void>) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++])
  }))
}

async function drawTiles(ctx: Ctx, map: L.Map, layer: L.TileLayer, k: number, origin: DOMRect, mapEl: HTMLElement) {
  const opts = layer.options as L.TileLayerOptions & { maxNativeZoom?: number }
  const z = map.getZoom()
  const native = opts.maxNativeZoom ?? opts.maxZoom ?? 18
  const tz = Math.max(0, Math.min(native, Math.round(z + Math.log2(k))))
  const size = map.getSize()
  const tl = map.project(map.containerPointToLatLng([0, 0]), tz)
  const br = map.project(map.containerPointToLatLng([size.x, size.y]), tz)
  const n = 2 ** tz
  const x0 = Math.max(0, Math.floor(tl.x / 256)), x1 = Math.min(n - 1, Math.floor(br.x / 256))
  const y0 = Math.max(0, Math.floor(tl.y / 256)), y1 = Math.min(n - 1, Math.floor(br.y / 256))
  const url = (layer as unknown as { _url: string })._url
  const jobs: { x: number; y: number }[] = []
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push({ x, y })
  const scale = 2 ** (z - tz) * k
  const container = layer.getContainer()
  const fx = container ? effects(container, mapEl) : { alpha: 1, filter: 'none', blend: 'normal' }
  const pics: { img: HTMLImageElement; x: number; y: number }[] = []
  await pool(jobs, 12, async ({ x, y }) => {
    const img = await loadImage(L.Util.template(url, { x, y, z: tz, s: 'a' }))
    if (img) pics.push({ img, x, y })
  })
  withEffects(ctx, fx, () => {
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    for (const { img, x, y } of pics) {
      const p = map.latLngToContainerPoint(map.unproject([x * 256, y * 256], tz))
      // a hair over a tile, so no seam shows between neighbours
      ctx.drawImage(img, p.x * k - 0.25, p.y * k - 0.25, 256 * scale + 0.5, 256 * scale + 0.5)
    }
  })
  void origin
}

async function drawSvg(ctx: Ctx, svg: SVGSVGElement, k: number, origin: DOMRect, mapEl: HTMLElement) {
  const box = svg.getBoundingClientRect()
  if (!box.width || !box.height) return
  const copy = svg.cloneNode(true) as SVGSVGElement
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', String(box.width * k))
  copy.setAttribute('height', String(box.height * k))
  if (!copy.getAttribute('viewBox')) {
    const vb = svg.viewBox?.baseVal
    copy.setAttribute('viewBox', vb && vb.width ? `${vb.x} ${vb.y} ${vb.width} ${vb.height}` : `0 0 ${box.width} ${box.height}`)
  }
  copy.style.transform = ''
  const img = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)))
  if (!img) return
  withEffects(ctx, effects(svg, mapEl), () => ctx.drawImage(img, (box.left - origin.left) * k, (box.top - origin.top) * k, box.width * k, box.height * k))
}

function cssPx(v: string) { return parseFloat(v) || 0 }

// A city dot: white, with a ring of the city's ink inside a white rim (.city-dot)
function drawDot(ctx: Ctx, el: HTMLElement, k: number, origin: DOMRect, mapEl: HTMLElement) {
  const box = el.getBoundingClientRect()
  const st = el.style
  const R = (box.width / 2) * k
  const rim = cssPx(st.getPropertyValue('--rim')) * k
  const ring = cssPx(st.getPropertyValue('--ring')) * k
  const ink = st.getPropertyValue('--ink') || '#000'
  const cx = (box.left - origin.left) * k + R, cy = (box.top - origin.top) * k + R
  const disc = (r: number, fill: string) => { if (r <= 0) return; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill() }
  withEffects(ctx, effects(el, mapEl), () => {
    disc(R, '#fff')
    disc(R - rim, ink)
    disc(R - ring, '#fff')
  })
}

function transformText(t: string, how: string) {
  if (how === 'uppercase') return t.toUpperCase()
  if (how === 'lowercase') return t.toLowerCase()
  if (how === 'capitalize') return t.replace(/(^|\s)\S/g, m => m.toUpperCase())
  return t
}

// Every line of text in a marker, in its own font, colour and outline
function drawText(ctx: Ctx, node: Text, k: number, origin: DOMRect, mapEl: HTMLElement) {
  const text = node.textContent?.replace(/\s+/g, ' ').trim()
  if (!text) return
  const el = node.parentElement!
  const cs = getComputedStyle(el)
  const range = document.createRange()
  range.selectNodeContents(node)
  const rects = [...range.getClientRects()].filter(r => r.width > 0)
  if (!rects.length) return
  const r = rects[0]
  const size = cssPx(cs.fontSize) * k
  const strokeW = cssPx(cs.getPropertyValue('-webkit-text-stroke-width')) * k
  const strokeC = cs.getPropertyValue('-webkit-text-stroke-color') || 'transparent'
  withEffects(ctx, effects(el, mapEl), () => {
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`
    ;(ctx as Ctx & { letterSpacing?: string }).letterSpacing = cs.letterSpacing === 'normal' ? '0px' : `${cssPx(cs.letterSpacing) * k}px`
    const s = transformText(text, cs.textTransform)
    const m = ctx.measureText(s)
    const x = (r.left - origin.left) * k
    const y = (r.top - origin.top) * k + (r.height * k) / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
    ctx.textBaseline = 'alphabetic'
    ctx.lineJoin = 'round'
    if (strokeW > 0) { ctx.strokeStyle = strokeC; ctx.lineWidth = strokeW; ctx.strokeText(s, x, y) }
    const shadow = cs.textShadow && cs.textShadow !== 'none' ? cs.textShadow : ''
    if (shadow && !strokeW) {
      const p = /(rgba?\([^)]*\)|#[0-9a-f]+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/i.exec(shadow)
      if (p) { ctx.shadowColor = p[1]; ctx.shadowOffsetX = +p[2] * k; ctx.shadowOffsetY = +p[3] * k; ctx.shadowBlur = +p[4] * k }
    }
    ctx.fillStyle = cs.color
    ctx.fillText(s, x, y)
  })
}

// One letter of a name set along a line (a river's, a region's): turned about its
// own centre, which is the centre of the box the page reports for it
function drawGlyph(ctx: Ctx, el: HTMLElement, k: number, origin: DOMRect, mapEl: HTMLElement) {
  if (el.closest('[hidden]')) return
  const cs = getComputedStyle(el)
  const box = el.getBoundingClientRect()
  if (!box.width) return
  const size = cssPx(cs.fontSize) * k
  const strokeW = cssPx(cs.getPropertyValue('-webkit-text-stroke-width')) * k
  const strokeC = cs.getPropertyValue('-webkit-text-stroke-color') || 'transparent'
  const text = el.textContent ?? ''
  withEffects(ctx, effects(el, mapEl), () => {
    ctx.translate((box.left + box.width / 2 - origin.left) * k, (box.top + box.height / 2 - origin.top) * k)
    ctx.rotate(Number(el.dataset.a) || 0)
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${size}px ${cs.fontFamily}`
    ctx.textAlign = 'center'
    const m = ctx.measureText(text)
    const y = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
    ctx.lineJoin = 'round'
    if (strokeW > 0) { ctx.strokeStyle = strokeC; ctx.lineWidth = strokeW; ctx.strokeText(text, 0, y) }
    ctx.fillStyle = cs.color
    ctx.fillText(text, 0, y)
  })
}

async function drawMarker(ctx: Ctx, el: HTMLElement, k: number, origin: DOMRect, mapEl: HTMLElement) {
  if (effects(el, mapEl).alpha <= 0.001) return
  const walk = async (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) return drawText(ctx, n as Text, k, origin, mapEl)
    if (!(n instanceof Element)) return
    if (n instanceof HTMLElement && n.classList.contains('city-dot')) return drawDot(ctx, n, k, origin, mapEl)
    if (n instanceof HTMLElement && n.classList.contains('pl-g')) return drawGlyph(ctx, n, k, origin, mapEl)
    if (n instanceof SVGSVGElement) return drawSvg(ctx, n, k, origin, mapEl)
    if (n instanceof HTMLImageElement) {
      const box = n.getBoundingClientRect()
      if (box.width && n.complete) withEffects(ctx, effects(n, mapEl), () => ctx.drawImage(n, (box.left - origin.left) * k, (box.top - origin.top) * k, box.width * k, box.height * k))
      return
    }
    for (const c of n.childNodes) await walk(c)
  }
  await walk(el)
}

export async function renderMap(map: L.Map, k: number): Promise<HTMLCanvasElement> {
  const mapEl = map.getContainer()
  const origin = mapEl.getBoundingClientRect()
  const size = map.getSize()
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(size.x * k)
  canvas.height = Math.round(size.y * k)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = getComputedStyle(mapEl).backgroundColor
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const tileLayers = new Map<Element, L.TileLayer>()
  map.eachLayer(l => { if (l instanceof L.TileLayer && l.getContainer()) tileLayers.set(l.getContainer()!, l) })

  // the panes, bottom to top, the way the page stacks them
  const panes = [...mapEl.querySelectorAll<HTMLElement>('.leaflet-pane')]
    .filter(p => p.parentElement?.classList.contains('leaflet-map-pane'))
    .map((p, i) => ({ p, i, z: Number(getComputedStyle(p).zIndex) || 0 }))
    .sort((a, b) => a.z - b.z || a.i - b.i)
  for (const { p } of panes) {
    if (effects(p, mapEl).alpha <= 0.001) continue
    for (const el of p.children) {
      const tl = tileLayers.get(el)
      if (tl) { await drawTiles(ctx, map, tl, k, origin, mapEl); continue }
      if (el instanceof HTMLImageElement && el.classList.contains('leaflet-image-layer')) {
        const box = el.getBoundingClientRect()
        if (box.width && el.complete) withEffects(ctx, effects(el, mapEl), () => ctx.drawImage(el, (box.left - origin.left) * k, (box.top - origin.top) * k, box.width * k, box.height * k))
        continue
      }
      if (el instanceof SVGSVGElement) { await drawSvg(ctx, el, k, origin, mapEl); continue }
      if (el instanceof HTMLCanvasElement) {
        const box = el.getBoundingClientRect()
        withEffects(ctx, effects(el, mapEl), () => ctx.drawImage(el, (box.left - origin.left) * k, (box.top - origin.top) * k, box.width * k, box.height * k))
        continue
      }
      if (el instanceof HTMLElement && (el.classList.contains('leaflet-marker-icon') || el.classList.contains('feat-label'))) await drawMarker(ctx, el, k, origin, mapEl)
    }
  }
  return canvas
}
