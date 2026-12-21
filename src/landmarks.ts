import L from 'leaflet'
import { preset, presetPaths } from './toes/icons'

// Landmarks: parks, stations, airports, ports, schools, landmarks, castles and
// company headquarters, each a point with a name and a kind (the user, 20 Dec
// 2026: "Add landmark placer", with those eight kinds). On the map each is a mark
// in its kind's colour with its kind's icon and its name beside it, from a zoom
// that suits the kind: an airport from far out, a school only close in.
//
// The file is src/data/landmarks.json. In ?dev the page fetches it from the dev
// server (vite.config.ts, /__landmarks) and posts it back whole after each change,
// so a save does not reload the page; a build carries it as a chunk of its own.

export type LandmarkKind = 'park' | 'station' | 'airport' | 'port' | 'school' | 'landmark' | 'castle' | 'hq' | 'shrine' | 'museum' | 'stadium' | 'government' | 'research'
export type Landmark = { name: string; kind: LandmarkKind; x: number; y: number }

// Apple Maps' point-of-interest colours, near enough; `from` is the Leaflet zoom a kind comes in at
export const LANDMARK_KINDS: { key: LandmarkKind; label: string; plural: string; icon: string; color: string; from: number }[] = [
  // the research stations at the poles, as the map drew them before they were landmarks: a flask
  // on indigo, from the zoom the nations are named at (the user, 20 Dec 2026: "Add Shrine, Museum,
  // Stadium, Government Buildings, and Research Stations")
  { key: 'research', label: 'Research Station', plural: 'Research Stations', icon: 'flask', color: '#5860be', from: 3.5 },
  { key: 'airport', label: 'Airport', plural: 'Airports', icon: 'plane', color: '#5e5ce6', from: 6 },
  { key: 'port', label: 'Port', plural: 'Ports', icon: 'anchor', color: '#0a84ff', from: 7 },
  { key: 'castle', label: 'Castle', plural: 'Castles', icon: 'castle', color: '#a2845e', from: 8 },
  { key: 'park', label: 'Park', plural: 'Parks', icon: 'tree', color: '#30d158', from: 8.5 },
  { key: 'landmark', label: 'Landmark', plural: 'Landmarks', icon: 'star', color: '#ff9f0a', from: 9 },
  { key: 'station', label: 'Train Station', plural: 'Train Stations', icon: 'train', color: '#64a0c8', from: 9 },
  { key: 'stadium', label: 'Stadium', plural: 'Stadiums', icon: 'stadium', color: '#40c8e0', from: 9 },
  { key: 'government', label: 'Government Building', plural: 'Government Buildings', icon: 'dome', color: '#d4a72c', from: 9 },
  { key: 'shrine', label: 'Shrine', plural: 'Shrines', icon: 'torii', color: '#ff453a', from: 9.5 },
  { key: 'museum', label: 'Museum', plural: 'Museums', icon: 'museum', color: '#ff6482', from: 9.5 },
  { key: 'school', label: 'School', plural: 'Schools', icon: 'cap', color: '#bf5af2', from: 9.5 },
  { key: 'hq', label: 'Company HQ', plural: 'Company HQs', icon: 'towers', color: '#8e8e93', from: 9.5 },
]
const KIND = new Map(LANDMARK_KINDS.map(k => [k.key, k]))
// Shinkeisei's box (city.ts CITY.box) and the Leaflet zoom its landmarks come in at, all together, after the ward
// names (the user, 20 Dec 2026, after trying them staged by kind at several zooms: "have them all load same time";
// the readout shows (z - 2) x 2, so this is 19, a level under the ceiling at 20)
const CITY_BOX = [2366, 657, 2467, 697]
const CITY_ZOOM = 11 // readout 18 (the user: "Make them show at Z = 18 but even smaller")
const FADE_Z = 0.4

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const esc = (t: string) => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
const PLUS = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
const BIN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/></svg>'

// The map's mark: the icon in white on a disc of the kind's colour
// The map's mark, as Apple Maps sets a place (the user, 20 Dec 2026, with one: "Shadows, with a gradient, clearly
// legible, and not too big and invasive"): a small disc in the kind's colour shaded top to bottom, its icon in white,
// and the name beside it in the kind's colour lightened, over a soft shadow, wrapped when long. Styles in style.css.
const mark = (k: LandmarkKind, name: string) =>
  `<span class="lm-in" style="--c:${KIND.get(k)!.color}"><i><svg viewBox="0 0 16 16" width="8" height="8" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${presetPaths(KIND.get(k)!.icon)}</svg></i>` +
  `<b>${esc(name)}</b></span>`

export function initLandmarks(
  map: L.Map,
  px: (x: number, y: number) => L.LatLngExpression,
  toPx: (ll: L.LatLng) => [number, number],
  opts: {
    shown: () => boolean; dev: boolean; tabButton: HTMLButtonElement | null; onOpen: () => void
    // screen px per map px at a zoom; where the shown marks are, for the ward names to give way (city.ts)
    scaleAt: (z: number) => number; block: (boxes: number[][], shown: Map<string, number>) => void
  },
) {
  let list: Landmark[] = []
  const layer = L.layerGroup().addTo(map)
  let on = false // the placer

  // --- the map ---
  // A landmark in Shinkeisei shows only inside the city, each kind from its own zoom past the city's threshold (8),
  // fading in over FADE_Z as the map comes in; elsewhere (the polar stations) a kind keeps its own zoom (the user,
  // 20 Dec 2026: "landmarks should only display INSIDE the city, and they need to have proper zoom handling too")
  const fromOf = (l: Landmark) =>
    l.x >= CITY_BOX[0] && l.x <= CITY_BOX[2] && l.y >= CITY_BOX[1] && l.y <= CITY_BOX[3] ? CITY_ZOOM : KIND.get(l.kind)!.from
  const shownM = new Map<Landmark, L.Marker>()
  function make(l: Landmark): L.Marker {
    const m = L.marker(px(l.x, l.y), {
      icon: L.divIcon({
        className: 'lm' + (l.kind === 'hq' ? ' lm-small' : '') + (l === selected ? ' is-sel' : ''),
        iconSize: l.kind === 'hq' ? [11, 11] : [13, 13], iconAnchor: l.kind === 'hq' ? [5.5, 5.5] : [6.5, 6.5], html: mark(l.kind, l.name),
      }),
      draggable: on,
      keyboard: false,
      autoPan: on,
    })
    if (on) {
      m.on('dragend', () => {
        ;[l.x, l.y] = toPx(m.getLatLng())
        saveSoon()
      })
      m.on('click', () => select(l, false))
      m.on('dblclick', e => {
        L.DomEvent.stop(e.originalEvent)
        rename(l)
      })
    }
    return m
  }
  // A mark's hit area, map px at scale s: two tight boxes, its disc and its label as drawn (the label to the right,
  // wrapped as style.css wraps it), each a pixel inside what shows. One box round both, at the disc's height, made
  // labels on neighbouring lines "touch" where nothing on screen did (the user, 20 Dec 2026: "labels were disappear
  // without visual overlap because of bad hitboxes")
  const probe = document.createElement('canvas').getContext('2d')!
  const widths = new Map<string, number>()
  function boxesOf(l: Landmark, s: number): number[][] {
    // a company HQ is a step smaller than the rest (style.css .lm-small): its own sizes here too
    const small = l.kind === 'hq', fs = small ? 8.5 : 9.5, lineH = small ? 9.5 : 10.5, max = small ? 92 : 100
    const half = small ? 5.5 : 6.5, left = small ? 14.5 : 17
    let w = widths.get(l.kind + l.name)
    if (w == null) {
      probe.font = `600 ${fs}px -apple-system, "SF Pro Text", "Helvetica Neue", sans-serif`
      widths.set(l.kind + l.name, (w = probe.measureText(l.name).width))
    }
    const lines = Math.max(1, Math.ceil(w / max)), lw = Math.min(max, w / lines), lh = lines * lineH
    const d = half - 1, x0 = left - half + 1                           // the disc's half, the label's left edge, less a px
    return [
      [l.x - d / s, l.y - d / s, l.x + d / s, l.y + d / s],
      [l.x + x0 / s, l.y - (lh / 2 - 1) / s, l.x + (x0 + lw - 2) / s, l.y + (lh / 2 - 1) / s],
    ]
  }
  // every frame of a zoom: marks come, go and fade without rebuilding the rest. Of two that would overlap, the lesser
  // kind gives way (LANDMARK_KINDS order); the ward names give way to all that show.
  const rank = (l: Landmark) => LANDMARK_KINDS.findIndex(k => k.key === l.kind)
  function sync() {
    const z = map.getZoom()
    const show = opts.shown() || on
    for (const l of list) {
      const op = !show ? 0 : on ? 1 : Math.min(1, Math.max(0, (z - (fromOf(l) - FADE_Z)) / FADE_Z))
      let m = shownM.get(l)
      if (op <= 0) {
        if (m) { layer.removeLayer(m); shownM.delete(l) }
        continue
      }
      if (!m) { m = make(l); layer.addLayer(m); shownM.set(l, m) }
      m.setOpacity(op)
    }
    // Of two whose disc or label actually touch, the lesser gives way: by kind, then one already showing over one that
    // is not (so a mark, once up, is not knocked out by its own kind as the map comes in; the user, 20 Dec 2026: "if a
    // certain landmark shows early then why is it getting overridden again by landmarks of the same tier"), then by
    // name, so the order never shifts frame to frame
    const s = opts.scaleAt(z), kept: number[][] = [], up = new Map<string, number>()
    const order = [...shownM.keys()].sort((a, b) =>
      rank(a) - rank(b) || Number(hidden.has(a)) - Number(hidden.has(b)) || a.name.localeCompare(b.name))
    const touch = (p: number[], q: number[]) => p[0] < q[2] && p[2] > q[0] && p[1] < q[3] && p[3] > q[1]
    for (const l of order) {
      const bs = boxesOf(l, s), m = shownM.get(l)!
      const hit = !on && bs.some(b => kept.some(k => touch(b, k)))
      m.getElement()?.classList.toggle('lm-off', hit)
      if (hit) hidden.add(l)
      else { hidden.delete(l); kept.push(...bs); up.set(l.name, m.options.opacity ?? 1) }
    }
    opts.block(on ? [] : kept, up)
  }
  const hidden = new Set<Landmark>()
  // all of them made again: a change of selection, of the placer, of the data
  function draw() {
    layer.clearLayers()
    shownM.clear()
    sync()
  }
  map.on('zoom zoomend', sync)

  const load: Promise<Landmark[]> = import.meta.env.DEV
    ? fetch('/__landmarks').then(r => r.json()).then(j => j.landmarks as Landmark[])
    : import('./data/landmarks.json').then(m => m.default as Landmark[])
  load.then(l => { list = l; draw() }).catch(err => console.error('Landmarks:', err))

  // --- the placer (?dev) ---
  let selected: Landmark | null = null
  let placing: LandmarkKind | null = null
  let removing: Landmark | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  if (!opts.dev) return { draw, open() {}, close() {}, toggle() {}, isOn: () => false }

  const status = document.createElement('div')
  status.id = 'lm-status'
  status.hidden = true
  document.body.appendChild(status)
  const panel = document.createElement('div')
  panel.id = 'lm-panel'
  panel.hidden = true
  panel.innerHTML =
    `<div class="wp-head"><input id="lm-search" type="text" placeholder="Search" autocomplete="off" spellcheck="false">` +
    `<button id="lm-add" class="pp-iconbtn" title="New Landmark">${PLUS}</button></div>` +
    `<div class="lm-menu" id="lm-menu" hidden>${LANDMARK_KINDS.map(k => `<button data-k="${k.key}">${preset(k.icon, k.color)}${k.label}</button>`).join('')}</div>` +
    `<ul id="lm-list"></ul>`
  document.body.appendChild(panel)
  const search = panel.querySelector<HTMLInputElement>('#lm-search')!
  const addBtn = panel.querySelector<HTMLButtonElement>('#lm-add')!
  const menu = panel.querySelector<HTMLDivElement>('#lm-menu')!
  const rows = panel.querySelector<HTMLUListElement>('#lm-list')!

  const say = (text: string, bad = false) => {
    status.textContent = text
    status.hidden = !text
    status.classList.toggle('is-bad', bad)
  }
  function saveSoon() {
    clearTimeout(timer)
    timer = setTimeout(save, 400)
  }
  async function save() {
    timer = undefined
    try {
      const r = await fetch('/__landmarks', { method: 'POST', body: JSON.stringify({ landmarks: list }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? r.statusText)
      if (!placing) say('')
    } catch (err) {
      console.error('Landmark Placer:', err)
      say('Save Failed', true)
    }
  }
  function rename(l: Landmark) {
    const name = window.prompt(`${KIND.get(l.kind)!.label} Name`, l.name)?.trim()
    if (!name || name === l.name) return
    l.name = name
    draw()
    drawList()
    saveSoon()
  }

  // The list: by kind, each kind's landmarks by name, narrowed by the box. A row
  // goes to its landmark; the selected one can change kind.
  function drawList() {
    const q = norm(search.value.trim())
    const out: HTMLElement[] = []
    for (const k of LANDMARK_KINDS) {
      const ls = list.filter(l => l.kind === k.key && (!q || norm(l.name).includes(q))).sort((a, b) => a.name.localeCompare(b.name))
      if (!ls.length) continue
      const h = document.createElement('li')
      h.className = 'lm-grp'
      h.textContent = k.plural
      out.push(h)
      for (const l of ls) {
        const li = document.createElement('li')
        li.className = 'wp-row lm-row' + (l === selected ? ' is-selected' : '')
        const armed = removing === l
        li.innerHTML =
          `${preset(k.icon, k.color)}<b>${esc(l.name)}</b>` +
          (l === selected
            ? `<select class="lm-kind" title="Kind">${LANDMARK_KINDS.map(o => `<option value="${o.key}"${o.key === l.kind ? ' selected' : ''}>${o.label}</option>`).join('')}</select>`
            : `<span></span>`) +
          `<button class="wp-del${armed ? ' is-armed' : ''}" title="Remove">${armed ? 'Confirm' : BIN}</button>`
        li.addEventListener('click', e => {
          if ((e.target as HTMLElement).closest('select, button')) return
          select(l, true)
        })
        li.addEventListener('dblclick', e => {
          if ((e.target as HTMLElement).closest('select, button')) return
          rename(l)
        })
        li.querySelector('select')?.addEventListener('change', e => {
          l.kind = (e.target as HTMLSelectElement).value as LandmarkKind
          draw()
          drawList()
          saveSoon()
        })
        li.querySelector('button')!.addEventListener('click', e => {
          e.stopPropagation()
          if (removing !== l) { removing = l; return drawList() }
          removing = null
          list.splice(list.indexOf(l), 1)
          if (selected === l) selected = null
          draw()
          drawList()
          saveSoon()
        })
        out.push(li)
      }
    }
    if (!out.length) {
      const li = document.createElement('li')
      li.className = 'lm-empty'
      li.textContent = list.length ? 'No Matches' : 'No Landmarks Yet'
      out.push(li)
    }
    rows.replaceChildren(...out)
    addBtn.classList.toggle('is-on', !!placing || !menu.hidden)
  }
  function select(l: Landmark | null, go: boolean) {
    selected = l
    removing = null
    draw()
    drawList()
    if (!l) return
    if (go) map.setView(px(l.x, l.y), Math.max(map.getZoom(), KIND.get(l.kind)!.from + 0.5))
    else rows.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' })
  }

  // Placing: the plus asks which kind; a click on the map then puts one down,
  // named from the box if something is typed there, else asked for at the click
  function setPlacing(k: LandmarkKind | null) {
    placing = k
    menu.hidden = true
    map.getContainer().classList.toggle('wc-placing', !!placing)
    say(placing ? `Place ${search.value.trim() || KIND.get(placing)!.label}` : '')
    drawList()
  }
  function onMapClick(e: L.LeafletMouseEvent) {
    if (!placing) return
    const k = placing
    const typed = search.value.trim()
    const name = typed || window.prompt(`${KIND.get(k)!.label} Name`)?.trim()
    if (!name) return
    const [x, y] = toPx(e.latlng)
    const l: Landmark = { name, kind: k, x, y }
    list.push(l)
    selected = l
    search.value = ''
    setPlacing(null)
    draw()
    saveSoon()
  }
  addBtn.addEventListener('click', () => {
    if (placing) return setPlacing(null)
    menu.hidden = !menu.hidden
    drawList()
  })
  menu.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-k]') as HTMLElement | null
    if (b) setPlacing(b.dataset.k as LandmarkKind)
  })
  search.addEventListener('input', () => {
    removing = null
    if (placing) say(`Place ${search.value.trim() || KIND.get(placing)!.label}`)
    drawList()
  })
  search.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return
    if (placing || !menu.hidden) setPlacing(null)
    else { search.value = ''; drawList() }
  })
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && (placing || !menu.hidden)) setPlacing(null)
  }

  function open() {
    if (on) return
    opts.onOpen()
    on = true
    opts.tabButton?.classList.add('is-on')
    panel.hidden = false
    document.body.classList.add('placer-landmarks')
    map.on('click', onMapClick)
    document.addEventListener('keydown', onKey)
    draw()
    drawList()
    search.focus()
  }
  function close() {
    if (!on) return
    on = false
    opts.tabButton?.classList.remove('is-on')
    if (timer) { clearTimeout(timer); save() } // a change still waiting goes now
    selected = null
    removing = null
    setPlacing(null)
    map.off('click', onMapClick)
    document.removeEventListener('keydown', onKey)
    panel.hidden = true
    document.body.classList.remove('placer-landmarks')
    draw()
    say('')
  }
  return { draw, open, close, toggle: () => (on ? close() : open()), isOn: () => on }
}
