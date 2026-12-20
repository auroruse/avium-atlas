import L from 'leaflet'

// Shinkeisei's wards, and the Ward Placer that shapes them (?dev).
//
// The city is one unit in Avium, the Shinkeisei SAR; its wards are drawn on the
// map's own ground, not carried over from the real prefectures (the user, 19 Dec
// 2026: the warped real borders were "stretched as shit"). Each ward has a centre
// placed by hand ("I can place the ward centers by hand"), starting from none, and
// is named as it is placed ("start with no wards placed and no borders so I can
// build from scratch ... I'll add the names in myself as I place"). The wards are grown
// around the centres by topo/scripts/shinkeisei_wards.py: every piece of ground
// goes to the centre that reaches it first over rivers, ridges and uneven ground,
// so centres set close together make small wards and centres set apart make large
// ones. The borders come back as lines, each shared by the two wards it parts,
// and are drawn on one canvas straight from map coordinates: nothing here is
// painted into the tiled borders layer, so moving a ward never retiles anything
// ("without retiling the entire borders layer EVERY. SINGLE. TIME.").
//
// The dev server holds both files (vite.config.ts, /__wards): the page fetches
// them and posts the centres back, and a regrow (about two seconds) does not
// reload it.

import type { Centre, City, CityLayer } from './city'

// Names join the centres once a map px is this many screen px
const NAMES_FROM = 14
const CITY_VIEW: [number, number] = [2418, 676]
const CITY_BOX = [2366, 657, 2467, 697]

class WardCanvas extends L.Layer {
  private c = document.createElement('canvas')
  private corner: L.LatLng | null = null
  private drawnZoom = 0
  city: City = { wards: [], borders: [] }
  constructor(private scaleAt: (z: number) => number) {
    super()
  }
  onAdd(m: L.Map) {
    this.c.className = 'leaflet-zoom-animated'
    this.c.style.transformOrigin = '0 0'
    this.c.style.position = 'absolute'
    m.getPane('wards')!.appendChild(this.c)
    m.on('moveend zoomend resize', this.draw, this)
    m.on('zoom', this.follow, this)
    m.on('zoomanim', this.animate, this)
    this.draw()
    return this
  }
  onRemove(m: L.Map) {
    this.c.remove()
    m.off('moveend zoomend resize', this.draw, this)
    m.off('zoom', this.follow, this)
    m.off('zoomanim', this.animate, this)
    return this
  }
  animate(e: L.ZoomAnimEvent) {
    const m = this._map
    if (!m || !this.corner) return
    const scale = m.getZoomScale(e.zoom, this.drawnZoom)
    const at = (m as unknown as { _latLngToNewLayerPoint(l: L.LatLng, z: number, c: L.LatLng): L.Point })._latLngToNewLayerPoint(this.corner, e.zoom, e.center)
    L.DomUtil.setTransform(this.c, at, scale)
  }
  // a frame of the wheel zoom between redraws: the picture moved and scaled
  follow() {
    const m = this._map
    if (!m || !this.corner || (m as unknown as { _animatingZoom?: boolean })._animatingZoom) return
    L.DomUtil.setTransform(this.c, m.latLngToLayerPoint(this.corner), m.getZoomScale(m.getZoom(), this.drawnZoom))
  }
  draw() {
    const m = this._map
    if (!m) return
    const view = m.getSize()
    const padX = Math.round(view.x / 3), padY = Math.round(view.y / 3)
    const w = view.x + 2 * padX, h = view.y + 2 * padY
    const dpr = window.devicePixelRatio || 1
    const c = this.c
    if (c.width !== w * dpr || c.height !== h * dpr) {
      c.width = w * dpr
      c.height = h * dpr
      c.style.width = w + 'px'
      c.style.height = h + 'px'
    }
    const tl = m.containerPointToLayerPoint([-padX, -padY])
    this.corner = m.containerPointToLatLng([-padX, -padY])
    const z = m.getZoom()
    this.drawnZoom = z
    L.DomUtil.setTransform(c, tl, 1)
    const ctx = c.getContext('2d')!
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, c.width, c.height)
    const s = this.scaleAt(z)
    const o = m.getPixelOrigin()
    const ox = o.x + tl.x, oy = o.y + tl.y
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    const path = (outline: boolean) => {
      ctx.beginPath()
      for (const b of this.city.borders) {
        if (b.a <= 0 !== outline) continue
        const p = b.p
        ctx.moveTo(p[0] * s - ox, p[1] * s - oy)
        for (let k = 2; k < p.length; k += 2) ctx.lineTo(p[k] * s - ox, p[k + 1] * s - oy)
      }
    }
    // a light casing under a dark line: the lines read on every map mode
    for (const outline of [false, true]) {
      const wide = outline ? 2.2 : 1.1
      path(outline)
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'
      ctx.lineWidth = wide + 2
      ctx.stroke()
      ctx.strokeStyle = 'rgba(28,28,30,0.9)'
      ctx.lineWidth = wide
      ctx.stroke()
    }
  }
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const esc = (t: string) => t.replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!)
const PLUS = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>'
const BIN = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V4.5h6V7M6.500 7l1 13h9l1-13"/></svg>'.replace('6.500', '6.5')

export function initWards(map: L.Map, scaleAt: (z: number) => number, cityLayer: CityLayer, tabButton: HTMLButtonElement | null, onOpen: () => void) {
  map.createPane('wards')
  map.getPane('wards')!.style.zIndex = '445' // over the border lines, under the markers
  map.getPane('wards')!.style.pointerEvents = 'none'
  const canvas = new WardCanvas(scaleAt)
  const markers = L.layerGroup()
  const status = document.createElement('div')
  status.id = 'wards-status'
  status.hidden = true
  document.body.appendChild(status)

  // The tool's column, where the placers' column stands: a box that finds a ward by
  // name or names a new one, and the wards placed so far
  const panel = document.createElement('div')
  panel.id = 'wards-panel'
  panel.hidden = true
  panel.innerHTML = `<div class="wp-head"><input id="wards-search" type="text" placeholder="Search" autocomplete="off" spellcheck="false"><button id="wards-add" class="pp-iconbtn" title="New Ward">${PLUS}</button></div><ul id="wards-list"></ul>`
  document.body.appendChild(panel)
  const search = panel.querySelector<HTMLInputElement>('#wards-search')!
  const addBtn = panel.querySelector<HTMLButtonElement>('#wards-add')!
  const list = panel.querySelector<HTMLUListElement>('#wards-list')!

  let on = false
  let centres: Centre[] = []
  let loaded = false
  let busy = false
  let again = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let selected: Centre | null = null
  let placing = false
  let removing: Centre | null = null
  const markerOf = new Map<Centre, L.Marker>()

  const zTop = () => map.getMaxZoom()
  const toLatLng = (x: number, y: number) => map.unproject(L.point(x * scaleAt(zTop()), y * scaleAt(zTop())), zTop())
  const toMap = (ll: L.LatLng) => {
    const p = map.project(ll, zTop())
    return [p.x / scaleAt(zTop()), p.y / scaleAt(zTop())] as [number, number]
  }
  const say = (text: string, bad = false) => {
    status.textContent = text
    status.hidden = !text
    status.classList.toggle('is-bad', bad)
  }
  const taken = (name: string, but?: Centre) => centres.some(c => c !== but && norm(c.name) === norm(name))
  // inside the city: a ray from the point crosses the outline an odd number of times
  const inCity = (x: number, y: number) => {
    let n = 0
    for (const b of canvas.city.borders) {
      if (b.a > 0) continue
      const p = b.p
      for (let k = 0; k + 3 < p.length; k += 2) {
        const y0 = p[k + 1], y1 = p[k + 3]
        if (y0 > y !== y1 > y && x < p[k] + ((y - y0) / (y1 - y0)) * (p[k + 2] - p[k])) n++
      }
    }
    return n % 2 === 1
  }
  const km2Of = (c: Centre) => canvas.city.wards.find(w => w.name === c.name)?.km2

  function drawMarkers() {
    markers.clearLayers()
    markerOf.clear()
    for (const c of centres) {
      const km2 = km2Of(c)
      const mk = L.marker(toLatLng(c.x, c.y), {
        draggable: true,
        icon: L.divIcon({ className: c === selected ? 'wc is-sel' : 'wc', iconSize: [14, 14], iconAnchor: [7, 7], html: `<i></i><b>${esc(c.name)}</b>` }),
        title: km2 == null ? c.name : `${c.name}, ${Math.round(km2).toLocaleString()} km²`,
        autoPan: true,
      })
      mk.on('dragend', () => {
        const [x, y] = toMap(mk.getLatLng())
        // dropped outside the city: back where it was
        if (!inCity(x, y)) { mk.setLatLng(toLatLng(c.x, c.y)); return say('Outside The City', true) }
        c.x = x
        c.y = y
        regrowSoon()
      })
      mk.on('click', () => select(c, false))
      mk.on('dblclick', e => {
        L.DomEvent.stop(e.originalEvent)
        rename(c)
      })
      markers.addLayer(mk)
      markerOf.set(c, mk)
    }
  }
  function rename(c: Centre) {
    const name = window.prompt('Ward Name', c.name)?.trim()
    if (!name || name === c.name) return
    if (taken(name, c)) return say('Name Taken', true)
    c.name = name
    drawMarkers()
    drawList()
    regrowSoon()
  }

  // The list: the wards by name, narrowed by the box. A row goes to its ward.
  function drawList() {
    const q = norm(search.value.trim())
    const rows = centres.filter(c => !q || norm(c.name).includes(q)).sort((a, b) => a.name.localeCompare(b.name))
    list.replaceChildren(
      ...rows.map(c => {
        const li = document.createElement('li')
        li.className = c === selected ? 'wp-row is-selected' : 'wp-row'
        const km2 = km2Of(c)
        const armed = removing === c
        li.innerHTML = `<b>${esc(c.name)}</b><span>${km2 == null ? '' : Math.round(km2).toLocaleString() + ' km²'}</span><button class="wp-del${armed ? ' is-armed' : ''}" title="Remove">${armed ? 'Confirm' : BIN}</button>`
        li.addEventListener('click', () => select(c, true))
        li.addEventListener('dblclick', () => rename(c))
        li.querySelector('button')!.addEventListener('click', e => {
          e.stopPropagation()
          if (removing !== c) { removing = c; return drawList() }
          removing = null
          centres.splice(centres.indexOf(c), 1)
          if (selected === c) selected = null
          drawMarkers()
          drawList()
          regrowSoon()
        })
        return li
      }),
    )
    addBtn.classList.toggle('is-on', placing)
  }
  function select(c: Centre | null, go: boolean) {
    selected = c
    removing = null
    drawMarkers()
    drawList()
    if (!c) return
    if (go) map.setView(toLatLng(c.x, c.y), Math.max(map.getZoom(), cityLayer.base + 1))
    else list.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' })
  }

  // Placing: a click on the map puts a ward down. With a name in the box it takes
  // that name and placing ends; with the box empty (the plus button alone) the name
  // is asked for at the click and placing stays on for the next ward.
  function setPlacing(next: boolean) {
    if (next && taken(search.value.trim())) return say('Name Taken', true)
    placing = next
    map.getContainer().classList.toggle('wc-placing', placing)
    say(placing ? `Place ${search.value.trim() || 'Ward'}` : '')
    drawList()
  }
  function onMapClick(e: L.LeafletMouseEvent) {
    if (!placing) return
    const [x, y] = toMap(e.latlng)
    if (!inCity(x, y)) return say('Outside The City', true)
    const typed = search.value.trim()
    const name = typed || window.prompt('Ward Name')?.trim()
    if (!name) return
    if (taken(name)) return say('Name Taken', true)
    const c = { name, x, y }
    centres.push(c)
    selected = c
    if (typed) {
      search.value = ''
      setPlacing(false)
      search.focus()
    } else {
      say('Place Ward')
      drawList()
    }
    drawMarkers()
    regrowSoon()
  }
  search.addEventListener('input', () => {
    removing = null
    if (placing) say(`Place ${search.value.trim() || 'Ward'}`)
    drawList()
  })
  search.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (placing) setPlacing(false)
      else { search.value = ''; drawList() }
      return
    }
    if (e.key !== 'Enter') return
    const name = search.value.trim()
    if (!name) return
    const q = norm(name)
    const hit = centres.find(c => norm(c.name) === q) ?? (taken(name) ? undefined : centres.filter(c => norm(c.name).includes(q)).length === 1 ? centres.find(c => norm(c.name).includes(q)) : undefined)
    if (hit) select(hit, true)
    else if (!taken(name)) setPlacing(true)
  })
  addBtn.addEventListener('click', () => setPlacing(!placing))
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && placing) setPlacing(false)
  }

  const syncNames = () => map.getContainer().classList.toggle('wc-names', on && scaleAt(map.getZoom()) >= NAMES_FROM)

  function regrowSoon() {
    clearTimeout(timer)
    timer = setTimeout(regrow, 700)
  }
  async function regrow() {
    if (busy) { again = true; return }
    busy = true
    if (!placing) say('Growing')
    try {
      const r = await fetch('/__wards', { method: 'POST', body: JSON.stringify({ centres }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? r.statusText)
      canvas.city = j.city
      canvas.draw()
      cityLayer.setCity(j.city)
      // the areas, in the tooltips and the list; a marker being dragged is left alone
      if (!again) drawMarkers()
      drawList()
      if (!placing) say('')
    } catch (err) {
      console.error('Ward Placer:', err)
      say('Regrow Failed', true)
    }
    busy = false
    if (again) { again = false; regrow() }
  }

  async function load() {
    const r = await fetch('/__wards')
    const j = await r.json()
    if (!r.ok) throw new Error(j.error ?? r.statusText)
    centres = j.centres
    canvas.city = j.city
    loaded = true
  }

  async function open() {
    if (on) return
    onOpen()
    on = true
    tabButton?.classList.add('is-on')
    try {
      if (!loaded) await load()
    } catch (err) {
      console.error('Ward Placer:', err)
      say('Wards Not Loaded', true)
      on = false
      tabButton?.classList.remove('is-on')
      return
    }
    // the city's own drawing stands down while the tool draws it, and the ceiling stays up
    cityLayer.hold(true)
    canvas.addTo(map)
    drawMarkers()
    markers.addTo(map)
    panel.hidden = false
    document.body.classList.add('placer-wards')
    drawList()
    map.on('zoomend', syncNames)
    map.on('click', onMapClick)
    document.addEventListener('keydown', onKey)
    // to the city, whole and clear of the column, unless the view is on it already
    const [cx, cy] = toMap(map.getCenter())
    if (Math.abs(cx - CITY_VIEW[0]) > 80 || Math.abs(cy - CITY_VIEW[1]) > 50) {
      const left = panel.getBoundingClientRect().right - map.getContainer().getBoundingClientRect().left
      map.fitBounds(L.latLngBounds(toLatLng(CITY_BOX[0], CITY_BOX[1]), toLatLng(CITY_BOX[2], CITY_BOX[3])), { paddingTopLeft: [Math.max(0, left) + 20, 20], paddingBottomRight: [20, 20], animate: false })
    }
    syncNames()
    search.focus()
  }
  function close() {
    if (!on) return
    on = false
    tabButton?.classList.remove('is-on')
    clearTimeout(timer)
    placing = false
    removing = null
    map.getContainer().classList.remove('wc-placing')
    map.off('zoomend', syncNames)
    map.off('click', onMapClick)
    document.removeEventListener('keydown', onKey)
    markers.remove()
    canvas.remove()
    panel.hidden = true
    document.body.classList.remove('placer-wards')
    cityLayer.hold(false)
    syncNames()
    say('')
  }
  return { open, close, toggle: () => (on ? close() : open()), isOn: () => on }
}
