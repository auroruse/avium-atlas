// TOES, the spreadsheet half of the Atlas. Everyone can read it; on localhost
// (?dev) it is edited in place and saved straight to src/data/toes/.
import './toes.css'
import {
  sheets, sheet, Sheet, OPTIONS, computed, cellOf, colType, decimals, isNumeric, sortValue, linkName, mergedNations, setMergeIds,
  formatNumber, parseNumber, flagOf, photoOf, bannerPos, fold, num,
  type Col, type Row, type CellStyle, type Rule,
} from './model'
import { preset, I } from './icons'
import { transition } from '../vt'

export interface ToesHost {
  editor: boolean
  banner: string
  // where the sheet list goes when the host has a rail of its own (the editor's);
  // without one TOES draws its own rail with the wordmark and the switch
  navHost?: HTMLElement
  goCity(name: string, nation: string): void
  goNation(name: string): void
  toMap(): void
  // TOES brought back from the map, by its own back button; the host updates its sidebar too
  reopen(): void
  changed(): void
}

interface Range { r0: number; c0: number; r1: number; c1: number }
// A filter is one column held above, below or between amounts, typed as the user wrote them ("250B"); a sheet's filters all have to hold
interface Filt { key: string; op: 'above' | 'below' | 'between'; a: string; b: string }
interface View { sortKey: string | null; asc: boolean; q: string; f: Filt[] }
interface Snap { rows: Row[]; fmt: string }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h >>> 0) }
const GUT = 46

export function initToes(host: ToesHost) {
  const editor = host.editor
  let cur: Sheet = sheets[0]
  let mode: 'edit' | 'view' = editor ? 'edit' : 'view'
  const views = new Map<string, View>(sheets.map(s => [s.key, { sortKey: s.def.sort?.key ?? null, asc: s.def.sort?.asc ?? true, q: '', f: [] }]))
  const undo = new Map<string, Snap[]>(sheets.map(s => [s.key, []]))
  const redo = new Map<string, Snap[]>(sheets.map(s => [s.key, []]))
  let vis: Row[] = []
  let placeOf = new Map<string, number>()
  let cols: Col[] = []
  let ranges: Range[] = []
  let act = { r: 0, c: 0 }
  let editing: { r: number; c: number; input: HTMLInputElement } | null = null
  let open = false
  // Nations only, and only in Preview: an edit has to land on a real row
  let mergeOn = false
  // and not on a phone (user, 12 Dec 2026)
  const merging = () => mergeOn && mode === 'view' && cur.key === 'nations' && !narrow()

  // ---------- journal: unsaved edits survive a reload ----------
  const JKEY = (s: Sheet) => `toes-journal-${s.key}`
  const base = (s: Sheet) => hash(s.saved + s.savedFmt)
  function journal(s: Sheet) {
    if (!editor) return
    if (!s.dirtyData && !s.dirtyFmt) { localStorage.removeItem(JKEY(s)); return }
    localStorage.setItem(JKEY(s), JSON.stringify({ base: base(s), tsv: s.tsv(), fmt: s.fmt }))
  }
  let dropped = 0
  if (editor) for (const s of sheets) {
    const raw = localStorage.getItem(JKEY(s))
    if (!raw) continue
    try {
      const j = JSON.parse(raw)
      // Laid back over the sheet only if it was made against what is on disk now.
      // A journal from before a pull or a hand edit would write old values over new ones.
      if (j.base === base(s)) {
        const lines = String(j.tsv).split('\n').filter(Boolean)
        const head = lines[0].split('\t')
        s.rows = lines.slice(1).map(l => { const v = l.split('\t'); return Object.fromEntries(head.map((h, i) => [h, v[i] ?? ''])) as Row })
        s.fmt = j.fmt ?? {}
      } else { localStorage.removeItem(JKEY(s)); dropped++ }
    } catch { localStorage.removeItem(JKEY(s)) }
  }

  // ---------- DOM ----------
  const root = document.createElement('div')
  root.id = 'toes'
  root.className = 'tz-root' + (host.navHost ? ' tz-hosted' : '') + (editor ? ' tz-editor' : '')
  root.hidden = true
  root.innerHTML = `
    <aside class="tz-rail">
      <button class="tz-tomap" data-to="map">${I.caretDown.replace('tz-car', 'tz-car tz-left')}Map</button>
      <div class="tz-nav"></div>
    </aside>
    <section class="tz-main">
      <div class="tz-bar">
        <div class="tz-titlebar">
          <h1 class="tz-title"></h1>
          <button class="tz-merge" aria-pressed="false" hidden>${I.merge}Merge Dependencies</button>
        </div>
        <span class="tz-grow"></span>
        <input class="tz-search" type="search" placeholder="Search" autocomplete="off">
        <button class="tz-filterbtn" aria-haspopup="menu"></button>
        <button class="tz-sortbtn" aria-haspopup="menu"></button>
        <button class="tz-ib tz-dl" title="Download TSV">${I.download}</button>
        ${editor ? `<div class="tz-seg tz-mode"><button data-m="edit">Edit</button><button data-m="view">Preview</button></div>` : ''}
      </div>
      ${editor ? `<div class="tz-tools">
        <button class="tz-ib" data-t="undo" title="Undo">${I.undo}</button>
        <button class="tz-ib" data-t="redo" title="Redo">${I.redo}</button>
        <span class="tz-sep"></span>
        <button class="tz-ib" data-t="b" title="Bold"><b>B</b></button>
        <button class="tz-ib" data-t="i" title="Italic"><i>I</i></button>
        <button class="tz-ib" data-t="m" title="Grey Out"><span class="tz-grey">A</span></button>
        <span class="tz-sep"></span>
        <button class="tz-ib" data-t="al" title="Align Left">${I.alignL}</button>
        <button class="tz-ib" data-t="ac" title="Align Center">${I.alignC}</button>
        <button class="tz-ib" data-t="ar" title="Align Right">${I.alignR}</button>
        <span class="tz-sep"></span>
        <button class="tz-ib" data-t="number" title="Number">123</button>
        <button class="tz-ib" data-t="percent" title="Percent">%</button>
        <button class="tz-ib" data-t="money" title="Money">$</button>
        <button class="tz-ib" data-t="dec-" title="Fewer Decimals">.0</button>
        <button class="tz-ib" data-t="dec+" title="More Decimals">.00</button>
        <span class="tz-sep"></span>
        <button class="tz-ib" data-t="row+" title="Add Row">${I.rowAdd}</button>
        <button class="tz-ib" data-t="del" title="Delete Rows">${I.trash}</button>
        <div class="tz-sum" hidden></div>
      </div>` : ''}
      <div class="tz-wrap" tabindex="0"><table class="tz-grid"></table></div>
      <ul class="tz-list"></ul>
    </section>
    <div class="tz-menu" hidden></div>
    <div class="tz-toast"></div>`
  document.body.appendChild(root)
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector(sel) as T
  // The host's sidebar carries the sheet list on a desktop; on a phone the
  // sidebar is a sheet at the bottom, so TOES's own top bar carries it too
  const navs = [$('.tz-nav'), ...(host.navHost ? [host.navHost] : [])]
  const wrap = $<HTMLDivElement>('.tz-wrap')
  const table = $<HTMLTableElement>('.tz-grid')
  const list = $<HTMLUListElement>('.tz-list')
  const menu = $<HTMLDivElement>('.tz-menu')
  const search = $<HTMLInputElement>('.tz-search')
  const back = document.createElement('button')
  back.className = 'tz-back'
  back.hidden = true
  document.body.appendChild(back)

  let toastT = 0
  function toast(msg: string) {
    const t = $('.tz-toast'); t.textContent = msg; t.classList.add('on')
    clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove('on'), 1800)
  }
  if (dropped) setTimeout(() => toast('Unsaved Edits Dropped'), 600)

  // ---------- sheet list ----------
  function drawNav() {
    const html = sheets.map(s =>
      `<button class="tz-sheet${s === cur ? ' on' : ''}" data-s="${s.key}"><span class="tz-ico">${s.key === 'cities' ? I.city : s.key === 'universities' ? I.university : I.globe}</span>` +
      `<span class="tz-lbl">${esc(s.title)}</span></button>`).join('')
    for (const n of navs) n.innerHTML = html
  }
  for (const nav of navs) nav.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-s]') as HTMLElement | null
    if (!b) return
    const next = sheet(b.dataset.s!)
    // already on this sheet, from the map: the host brings TOES forward
    if (next === cur && open) return
    commitEdit()
    const down = sheets.indexOf(next) > sheets.indexOf(cur)
    transition(down ? 'sheet-down' : 'sheet-up', () => {
      if (menu.classList.contains('tz-filtermenu')) closeMenu()
      cur = next
      ranges = []; act = { r: 0, c: 0 }
      search.value = views.get(cur.key)!.q
      setHash()
      drawNav(); render()
      wrap.scrollTo(0, 0)
      if (editor) wrap.focus()
    })
  })
  $('.tz-tomap').addEventListener('click', () => host.toMap())

  // ---------- values ----------
  const view = () => views.get(cur.key)!
  const cellKey = (r: Row, c: Col) => `${r.id}:${c.key}`

  function ruleHit(rule: Rule, r: Row): boolean {
    const c = cur.def.columns.find(x => x.key === rule.when)
    if (!c) return false
    const v = sortValue(cur, c, r)
    if (rule.op === 'is') return String(v) === rule.value
    if (rule.op === 'is not') return String(v) !== rule.value
    if (rule.op === 'contains') return fold(String(v)).includes(fold(rule.value))
    const n = Number(rule.value)
    return typeof v === 'number' && (rule.op === 'above' ? v > n : v < n)
  }
  function styleOf(r: Row, c: Col): CellStyle {
    const st: CellStyle = {}
    for (const rule of cur.fmt.rules ?? []) if (rule.apply.includes(c.key) && ruleHit(rule, r)) Object.assign(st, rule.style)
    const colA = cur.fmt.cols?.[c.key]?.a
    if (colA) st.a = colA
    Object.assign(st, cur.fmt.cells?.[cellKey(r, c)] ?? {})
    return st
  }

  function display(c: Col, r: Row): string {
    if (c.type === 'computed') return formatNumber(computed(cur, c, r), colType(cur, c), decimals(cur, c))
    if (isNumeric(cur, c)) {
      const v = num(r[c.key])
      // a value equal to the column's word for none (Expansion Points' 0) is grey too
      if (!isNaN(v) && c.none !== undefined && v === Number(c.none)) return `<span class="tz-none">${formatNumber(v, colType(cur, c), decimals(cur, c))}</span>`
      if (!isNaN(v)) return formatNumber(v, colType(cur, c), decimals(cur, c), c.plain)
      // anything that is not a number ("CAPPED", "-") reads as the column's word for none
      return mode === 'view' && c.none ? `<span class="tz-none">${esc(c.none)}</span>` : esc(r[c.key])
    }
    if (c.type === 'select') {
      const v = cellOf(cur, c, r)
      const o = OPTIONS[c.options!]?.find(o => o.value === v)
      return o ? `<span class="tz-opt" style="--c:${o.color}">${preset(o.icon, o.color)}${esc(o.value)}</span>` : esc(v)
    }
    if (c.type === 'link') {
      const name = linkName(c, r[c.key])
      // a name the other sheet lacks (a city not on the map): grey, and going nowhere
      if (name && !sheet(c.sheet!).byId(r[c.key])) return `<span class="tz-none">${esc(name)}</span>`
      const f = c.sheet === 'nations' ? flagOf(r[c.key]) : undefined
      return (f ? `<span class="tz-flg" style="background-image:url('${f}')"></span>` : '') + `<a class="tz-go" data-go="link">${esc(name)}</a>${I.jump}`
    }
    if (c.type === 'donor') {
      const m = /^(.*), ([A-Z]{2,3})$/.exec(r[c.key] ?? '')
      return m && mode === 'view' ? `${esc(m[1])}<span class="tz-sub">${esc(m[2])}</span>` : esc(r[c.key])
    }
    if (c.go === 'university' && !sheet('cities').byId(r.city)) return esc(r[c.key])
    if (c.go) return `<a class="tz-go" data-go="${c.go}">${esc(r[c.key])}</a>${I.jump}`
    // the sheet's way of writing "none" reads as empty to a viewer, or as the
    // column's own word for it in grey
    if (mode === 'view' && (!r[c.key] || r[c.key] === '-' || r[c.key] === 'N/A')) return c.none ? `<span class="tz-none">${esc(c.none)}</span>` : ''
    return esc(r[c.key])
  }

  // ---------- filters ----------
  // 1,500,000  $2.5B  900m  12%  all read as numbers; blank or unreadable is NaN
  function amount(s: string): number {
    const m = s.trim().replace(/[$,%\s]/g, '').match(/^(-?\d*\.?\d+)([kmbt])?$/i)
    if (!m) return NaN
    const unit: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 }
    return parseFloat(m[1]) * (unit[(m[2] ?? '').toLowerCase()] ?? 1)
  }
  // a filter with nothing typed yet does not hide anything
  const live = (f: Filt) => !isNaN(amount(f.a)) || (f.op === 'between' && !isNaN(amount(f.b)))
  function passes(f: Filt, r: Row): boolean {
    const c = cur.def.columns.find(x => x.key === f.key)
    if (!c) return true
    const x = sortValue(cur, c, r)
    if (typeof x !== 'number' || isNaN(x)) return false
    const a = amount(f.a), b = amount(f.b)
    if (f.op === 'above') return x >= a
    if (f.op === 'below') return x <= a
    return (isNaN(a) || x >= a) && (isNaN(b) || x <= b)
  }

  // ---------- rows in view ----------
  function rowsInView(): Row[] {
    const v = view()
    let rows = cur.rows.slice()
    if (merging()) { const m = mergedNations(); rows = m.rows.slice(); setMergeIds(m.ids) } else setMergeIds(null)
    const pin = pins.get(cur.key)!
    if (v.sortKey) {
      const c = cur.def.columns.find(x => x.key === v.sortKey)
      if (c) rows.sort((a, b) => {
        const x = sortValue(cur, c, a), y = sortValue(cur, c, b)
        const d = typeof x === 'number' && typeof y === 'number'
          ? (isNaN(x) ? Infinity : x) - (isNaN(y) ? Infinity : y) || 0
          : String(x).localeCompare(String(y))
        return v.asc ? d : -d
      })
      for (const [id, below] of pin) {
        const r = rows.find(x => x.id === id), b = rows.find(x => x.id === below)
        if (!r || !b) continue
        rows.splice(rows.indexOf(r), 1)
        rows.splice(rows.indexOf(b) + 1, 0, r)
      }
    }
    // the gutter number is the row's place in the whole sheet, so a search
    // shows where a row ranks rather than where it falls among the matches
    placeOf = new Map(rows.map((r, i) => [r.id, i + 1]))
    if (v.q) {
      const q = fold(v.q)
      const textCols = cur.def.columns.filter(c => !isNumeric(cur, c) && c.type !== 'computed' && (editor || !c.editorOnly))
      rows = rows.filter(r => pin.has(r.id) || textCols.some(c => fold(String(sortValue(cur, c, r))).includes(q)))
    }
    const fs = v.f.filter(live)
    if (fs.length) rows = rows.filter(r => pin.has(r.id) || fs.every(f => passes(f, r)))
    return rows
  }

  // ---------- render ----------
  const groupEnd = (i: number) => i < cols.length - 1 && cols[i + 1].group !== cols[i].group
  const alignOf = (c: Col) => (isNumeric(cur, c) || c.type === 'computed' || c.align === 'right' ? 'r' : 'l')

  function render() {
    root.classList.toggle('tz-edit', mode === 'edit')
    root.querySelectorAll('.tz-mode button').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.m === mode))
    $('.tz-title').textContent = cur.title
    const mg = $<HTMLButtonElement>('.tz-merge')
    mg.hidden = cur.key !== 'nations'
    mg.setAttribute('aria-pressed', String(merging()))
    mg.disabled = mode === 'edit'
    mg.title = mode === 'edit' ? 'Preview Only' : ''
    vis = rowsInView()
    cols = cur.cols.filter(c => editor || !c.editorOnly)
    drawSortBtn()
    drawFilterBtn()
    // a redraw can take rows away (undo, a filter, a delete); the selection never
    // points past what is shown
    const lastR = vis.length - 1, lastC = cols.length - 1
    ranges = ranges
      .filter(g => Math.min(g.r0, g.r1) <= lastR && Math.min(g.c0, g.c1) <= lastC)
      .map(g => ({ r0: Math.min(g.r0, lastR), r1: Math.min(g.r1, lastR), c0: Math.min(g.c0, lastC), c1: Math.min(g.c1, lastC) }))
    act = { r: Math.max(0, Math.min(act.r, lastR)), c: Math.max(0, Math.min(act.c, lastC)) }
    if (!vis.length) ranges = []
    const v = view()
    const w = cols.reduce((t, c) => t + cur.width(c), GUT)
    let h = `<colgroup><col style="width:${GUT}px">${cols.map(c => `<col style="width:${cur.width(c)}px">`).join('')}</colgroup>`
    // group row: one cell per run of a group; the frozen first column keeps its
    // group's name in a cell of its own so it can stay put without splitting it
    h += `<thead><tr class="tz-grp"><th class="tz-gut"></th>`
    for (let i = 0; i < cols.length;) {
      if (i === 0) { h += `<th class="tz-name${groupEnd(0) ? ' tz-gend' : ' tz-gcont'}">${esc(cols[0].group)}</th>`; i++; continue }
      let j = i; while (j < cols.length && cols[j].group === cols[i].group) j++
      h += `<th colspan="${j - i}" class="tz-gend">${cols[i - 1].group !== cols[i].group ? esc(cols[i].group) : ''}</th>`
      i = j
    }
    h += `</tr><tr class="tz-head"><th class="tz-gut"></th>`
    cols.forEach((c, i) => {
      // the sort caret hangs outside the label (after it, or before a right-aligned
      // one), so sorting never moves the label off its column's edge
      const sorted = v.sortKey === c.key ? (v.asc ? I.caretUp : I.caretDown) : ''
      h += `<th data-c="${i}" class="tz-${alignOf(c)}${i === 0 ? ' tz-name' : ''}${groupEnd(i) ? ' tz-gend' : ''}${c.type === 'computed' || c.from ? ' tz-comp' : ''}">` +
        `<span class="tz-hl">${esc(c.label)}${sorted}</span><span class="tz-cr"></span></th>`
    })
    h += `</tr></thead>`
    // where each row starts, so the body can be drawn a window at a time
    offs = [0]
    for (const r of vis) offs.push(offs[offs.length - 1] + (cur.fmt.heights?.[r.id] ?? ROW))
    table.innerHTML = h + `<tbody>${bodyHtml()}</tbody>`
    fitLast()
    paintSel()
    markLong()
    if (narrow()) { listShown = LIST_STEP; drawList() }
  }

  // ---------- drawing only the rows on screen ----------
  // Cities is two thousand rows. Only those in view, and a screen's worth either
  // side, are in the page; spacer rows above and below keep the scrollbar true.
  const ROW = 32, HEAD = 60, BUF = 480
  let offs: number[] = [0]
  let win = { a: 0, b: 0 }
  // the last row whose top is at or above y
  function rowAt(y: number): number {
    let lo = 0, hi = vis.length - 1
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (offs[mid] <= y) lo = mid; else hi = mid - 1 }
    return Math.max(0, lo)
  }
  function windowNow() {
    const top = Math.max(0, wrap.scrollTop - HEAD)
    const a = rowAt(top - BUF)
    const b = Math.min(vis.length, rowAt(top + (wrap.clientHeight || 900) + BUF) + 1)
    return { a, b }
  }
  function rowHtml(r: Row, ri: number): string {
    const ht = cur.fmt.heights?.[r.id]
    let h = `<tr data-r="${ri}"${ht ? ` style="height:${ht}px"` : ''}><td class="tz-gut">${placeOf.get(r.id) ?? ri + 1}<span class="tz-rr"></span></td>`
    cols.forEach((c, ci) => {
      const st = styleOf(r, c)
      const a = st.a ?? alignOf(c)
      let cls = `tz-${a}${st.b ? ' tz-b' : ''}${st.i ? ' tz-i' : ''}${st.m ? ' tz-m' : ''}${groupEnd(ci) ? ' tz-gend' : ''}${c.type === 'computed' || c.from ? ' tz-comp' : ''}${c.type === 'select' && !c.from ? ' tz-dd' : ''}`
      let pic = ''
      if (ci === 0) {
        cls += ' tz-name'
        // a nation's own flag, or on a sheet of things in nations (universities) the flag of the row's nation
        const url = c.picture === 'flag' ? flagOf('nation' in r ? r.nation : r.id) : c.picture === 'photo' ? photoOf(r.name) : undefined
        if (url) { cls += c.picture === 'photo' ? ' tz-pic tz-photo' : ' tz-pic'; pic = ` style="--pic:url('${url}')${c.picture === 'photo' ? `;--pp:${bannerPos(r.name)}` : ''}"` }
      }
      h += `<td class="${cls}"${pic}><span class="tz-v">${display(c, r)}</span>${c.type === 'select' && !c.from ? I.caretDown : ''}</td>`
    })
    return h + `</tr>`
  }
  const spacer = (px: number) => (px > 0 ? `<tr class="tz-sp" aria-hidden="true"><td colspan="${cols.length + 1}" style="height:${px}px"></td></tr>` : '')
  // The sheet runs to the right edge of the window: the last column takes
  // whatever width the others leave, and never less than its own
  function fitLast() {
    const colEls = table.querySelectorAll('col')
    if (!cols.length || colEls.length < cols.length + 1) return
    const rest = cols.slice(0, -1).reduce((t, c) => t + cur.width(c), GUT)
    const last = Math.max(cur.width(cols[cols.length - 1]), wrap.clientWidth - rest)
    ;(colEls[cols.length] as HTMLTableColElement).style.width = last + 'px'
    table.style.width = rest + last + 'px'
  }
  window.addEventListener('resize', () => { if (open) fitLast() })
  function bodyHtml(): string {
    win = windowNow()
    let h = spacer(offs[win.a])
    for (let i = win.a; i < win.b; i++) h += rowHtml(vis[i], i)
    return h + spacer(offs[vis.length] - offs[win.b])
  }
  function drawBody() {
    const body = table.tBodies[0]
    if (!body) return
    body.innerHTML = bodyHtml()
    paintSel()
    markLong()
  }
  // A value wider than its column fades out at the edge rather than being cut;
  // hovering it shows the whole of it over the cell
  function markLong() {
    for (const td of table.querySelectorAll<HTMLTableCellElement>('tbody td.tz-l')) {
      const v = td.querySelector('.tz-v') as HTMLElement | null
      if (v) td.classList.toggle('tz-long', v.scrollWidth > td.clientWidth - 20)
    }
  }
  const hoverBox = document.createElement('div')
  hoverBox.className = 'tz-hover'
  hoverBox.hidden = true
  root.appendChild(hoverBox)
  table.addEventListener('mouseover', e => {
    const td = (e.target as HTMLElement).closest('td.tz-long') as HTMLTableCellElement | null
    if (!td || drag || editing) return void (hoverBox.hidden = true)
    const box = td.getBoundingClientRect()
    hoverBox.className = 'tz-hover ' + [...td.classList].filter(c => c === 'tz-b' || c === 'tz-m' || c === 'tz-i' || c === 'tz-name').join(' ')
    hoverBox.innerHTML = (td.querySelector('.tz-v') as HTMLElement).innerHTML
    Object.assign(hoverBox.style, { left: box.left + 'px', top: box.top + 'px', minWidth: box.width + 'px', height: box.height + 'px' })
    hoverBox.hidden = false
  })
  table.addEventListener('mouseleave', () => { hoverBox.hidden = true })
  wrap.addEventListener('scroll', () => { hoverBox.hidden = true })
  let scrollRaf = 0
  wrap.addEventListener('scroll', () => {
    if (scrollRaf) return
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0
      const w = windowNow()
      if (w.a !== win.a || w.b !== win.b) drawBody()
    })
  })
  const rowEl = (r: number) => table.tBodies[0]?.querySelector<HTMLTableRowElement>(`tr[data-r="${r}"]`) ?? null
  // Brings a row into view (drawing it if it was off the page) and returns its cell
  function cellEl(r: number, c: number, center = false): HTMLTableCellElement | null {
    if (r < 0 || r >= vis.length) return null
    const top = HEAD + offs[r], bottom = HEAD + offs[r + 1]
    if (center) wrap.scrollTop = top - wrap.clientHeight / 2
    else if (top < wrap.scrollTop + HEAD) wrap.scrollTop = top - HEAD
    else if (bottom > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = bottom - wrap.clientHeight
    const w = windowNow()
    if (w.a !== win.a || w.b !== win.b || !rowEl(r)) drawBody()
    return (rowEl(r)?.cells[c + 1] as HTMLTableCellElement | undefined) ?? null
  }

  // Phones get the list the map's browser used to be: picture, name, one figure
  const narrow = () => window.matchMedia('(max-width: 899px)').matches
  const LIST_STEP = 150
  let listShown = LIST_STEP
  list.addEventListener('scroll', () => {
    if (listShown < vis.length && list.scrollTop + list.clientHeight > list.scrollHeight - 600) { listShown += LIST_STEP; drawList() }
  })
  function drawList() {
    const v = view()
    const stat = cur.def.columns.find(c => c.key === v.sortKey && (isNumeric(cur, c) || c.type === 'computed')) ?? cur.def.columns.find(c => c.key === 'population')
    list.innerHTML = vis.slice(0, listShown).map(r => {
      const url = cur.key === 'nations' ? flagOf(r.id) : cur.key === 'universities' ? flagOf(r.nation) : photoOf(r.name)
      const sub = cur.key === 'nations' ? r.official : linkName(cur.def.columns.find(c => c.key === 'nation')!, r.nation)
      return `<li data-id="${r.id}"${url ? ` class="tz-pic" style="--pic:url('${url}')"` : ''}><span class="tz-ln"><b>${esc(r.name)}</b><span>${esc(sub)}</span></span>` +
        `<span class="tz-ls">${stat ? display(stat, r) : ''}</span></li>`
    }).join('')
  }
  list.addEventListener('click', e => {
    const li = (e.target as HTMLElement).closest('li') as HTMLElement | null
    if (!li) return
    const r = cur.byId(li.dataset.id!)
    if (r) go(cur.key === 'nations' ? 'nation' : cur.key === 'universities' ? 'university' : 'city', r, cur.def.columns[0])
  })

  // ---------- selection ----------
  const norm = (g: Range) => ({ r0: Math.min(g.r0, g.r1), r1: Math.max(g.r0, g.r1), c0: Math.min(g.c0, g.c1), c1: Math.max(g.c0, g.c1) })
  const inSel = (r: number, c: number) => ranges.some(g => { const n = norm(g); return r >= n.r0 && r <= n.r1 && c >= n.c0 && c <= n.c1 })
  // The sum and average of the numbers under the selection, at the right of the
  // toolbar. Shown for two or more numbers; text cells in the range are skipped.
  // One column's cells are written the way that column writes them ($, %, its
  // decimals); a mix is plain numbers.
  const sumEl = editor ? $<HTMLDivElement>('.tz-sum') : null
  function paintSum() {
    if (!sumEl) return
    const vals: number[] = []
    const types = new Set<string>()
    let dec = 0
    const take = (ri: number, ci: number) => {
      const r = vis[ri], c = cols[ci]
      if (!r || !c) return
      const v = c.type === 'computed' ? computed(cur, c, r) : isNumeric(cur, c) ? num(r[c.key]) : NaN
      if (!isFinite(v)) return
      vals.push(v); types.add(colType(cur, c)); dec = Math.max(dec, decimals(cur, c))
    }
    if (mode === 'edit' && ranges.length === 1) {
      const g = norm(ranges[0])
      for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) take(r, c)
    } else if (mode === 'edit') for (const x of selCells()) take(x.r, x.c)
    if (vals.length < 2) { sumEl.hidden = true; return }
    const sum = vals.reduce((a, b) => a + b, 0)
    const avg = sum / vals.length
    const type = types.size === 1 ? [...types][0] : 'number'
    const d = types.size === 1 ? dec : vals.some(v => !Number.isInteger(v)) ? 2 : 0
    const dAvg = Math.max(d, Math.abs(avg) < 100 ? 1 : 0)
    sumEl.title = vals.length + ' numbers'
    sumEl.innerHTML = `<span>Sum<b>${formatNumber(sum, type, d)}</b></span><span>Average<b>${formatNumber(avg, type, dAvg)}</b></span>`
    sumEl.hidden = false
  }
  function paintSel() {
    paintCells()
    paintSum()
  }
  function paintCells() {
    const body = table.tBodies[0]
    if (!body) return
    table.querySelectorAll('.tz-s,.tz-a,.tz-rs').forEach(el => el.classList.remove('tz-s', 'tz-a', 'tz-rs'))
    table.querySelectorAll('th.tz-cs').forEach(el => el.classList.remove('tz-cs'))
    if (mode !== 'edit') return
    for (const g of ranges.map(norm)) {
      const wholeRows = g.c0 === 0 && g.c1 === cols.length - 1
      const wholeCols = g.r0 === 0 && g.r1 === vis.length - 1
      for (let r = Math.max(g.r0, win.a); r <= g.r1 && r < win.b; r++) {
        const tr = rowEl(r)
        if (!tr) continue
        if (wholeRows) tr.cells[0].classList.add('tz-rs')
        for (let c = g.c0; c <= g.c1; c++) tr.cells[c + 1]?.classList.add('tz-s')
      }
      if (wholeCols) for (let c = g.c0; c <= g.c1; c++) table.querySelector(`.tz-head th[data-c="${c}"]`)?.classList.add('tz-cs')
    }
    rowEl(act.r)?.cells[act.c + 1]?.classList.add('tz-a')
  }
  function selCells(): { r: number; c: number }[] {
    const out = new Map<string, { r: number; c: number }>()
    for (const g of ranges.map(norm)) for (let r = g.r0; r <= g.r1; r++) for (let c = g.c0; c <= g.c1; c++) out.set(r + ':' + c, { r, c })
    return [...out.values()]
  }
  const selRows = () => [...new Set(selCells().map(x => x.r))].sort((a, b) => a - b)
  const selCols = () => [...new Set(selCells().map(x => x.c))].sort((a, b) => a - b)

  // ---------- history ----------
  const snap = (fmt = JSON.stringify(cur.fmt)): Snap => ({ rows: cur.rows.map(r => ({ ...r })), fmt })
  function snapshot() {
    undo.get(cur.key)!.push(snap())
    if (undo.get(cur.key)!.length > 200) undo.get(cur.key)!.shift()
    redo.set(cur.key, [])
  }
  function restore(from: Map<string, Snap[]>, to: Map<string, Snap[]>) {
    const s0 = from.get(cur.key)!.pop()
    if (!s0) return
    to.get(cur.key)!.push(snap())
    cur.rows = s0.rows; cur.fmt = JSON.parse(s0.fmt)
    changed()
  }
  function changed() {
    journal(cur)
    render(); drawNav(); host.changed()
  }

  // ---------- editing ----------
  const editable = (c: Col) => c.type !== 'computed' && !c.from
  // Why the last refused value was refused, for the toast
  let refused = ''
  function setValue(r: Row, c: Col, text: string): boolean {
    if (!editable(c)) return false
    let v = text.trim()
    refused = ''
    if (c.address && v !== '') {
      if (!/^[a-z]+(-[a-z]+)*$/.test(v)) { refused = 'Not A Page Address'; return false }
      if (cur.rows.some(x => x !== r && x[c.key] === v)) { refused = 'Address Taken'; return false }
    }
    if (isNumeric(cur, c) && v !== '') {
      const n = parseNumber(v)
      // Percent columns keep the figure as written (92.7 for 92.7%)
      if (isNaN(n)) return false
      v = String(n)
    }
    if (c.type === 'select' && v !== '' && !OPTIONS[c.options!]?.some(o => o.value === v)) return false
    if (c.type === 'link' && v !== '') {
      const hits = sheet(c.sheet!).rows.filter(x => x.id === v || fold(x.name) === fold(v))
      // two cities of one name: the one in this row's nation
      const own = c.sheet === 'cities' && r.nation ? hits.find(x => x.nation === r.nation) : undefined
      // a free link takes a city of that name only in the row's own nation; otherwise it keeps the name as typed
      const target = c.free && c.sheet === 'cities' && r.nation ? own : own ?? hits[0]
      if (target) v = target.id
      else if (!c.free) return false
    }
    r[c.key] = v
    return true
  }

  function startEdit(seed?: string) {
    if (mode !== 'edit') return
    const r = vis[act.r], c = cols[act.c]
    if (!r || !c || !editable(c)) return
    if (c.type === 'select') return openOptions(r, c)
    if (c.type === 'link') return openLinkPicker(r, c, seed)
    const td = cellEl(act.r, act.c)
    if (!td) return
    const box = td.getBoundingClientRect()
    const input = document.createElement('input')
    input.className = 'tz-input tz-' + alignOf(c)
    input.value = seed ?? (isNumeric(cur, c) ? r[c.key] : r[c.key] ?? '')
    Object.assign(input.style, { left: box.left + 'px', top: box.top + 'px', width: Math.max(box.width, 120) + 'px', height: box.height + 'px' })
    document.body.appendChild(input)
    input.focus()
    if (seed === undefined) input.select()
    editing = { r: act.r, c: act.c, input }
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); commitEdit(); move(e.shiftKey ? -1 : 1, 0) }
      else if (e.key === 'Tab') { e.preventDefault(); commitEdit(); move(0, e.shiftKey ? -1 : 1) }
      else if (e.key === 'Escape') { e.preventDefault(); cancelEdit() }
    })
    input.addEventListener('blur', () => commitEdit())
  }
  function commitEdit() {
    if (!editing) return
    const { r, c, input } = editing
    editing = null
    input.remove()
    const row = vis[r], col = cols[c]
    if (!row || !col) return
    if (input.value === (row[col.key] ?? '')) return wrap.focus()
    snapshot()
    if (!setValue(row, col, input.value)) { undo.get(cur.key)!.pop(); toast(refused || 'Not A ' + (isNumeric(cur, col) ? 'Number' : 'Valid Value')) }
    changed()
    wrap.focus()
  }
  function cancelEdit() { if (!editing) return; editing.input.remove(); editing = null; wrap.focus() }

  function move(dr: number, dc: number, extend = false) {
    const r = Math.max(0, Math.min(vis.length - 1, act.r + dr)), c = Math.max(0, Math.min(cols.length - 1, act.c + dc))
    if (extend && ranges.length) { const g = ranges[ranges.length - 1]; g.r1 = r; g.c1 = c }
    else ranges = [{ r0: r, c0: c, r1: r, c1: c }]
    act = { r, c }
    cellEl(r, c)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    paintSel()
  }

  // ---------- menus ----------
  function placeMenu(anchor: DOMRect, minWidth = 200) {
    menu.style.minWidth = Math.max(minWidth, anchor.width) + 'px'
    menu.style.left = Math.min(anchor.left, window.innerWidth - Math.max(minWidth, anchor.width) - 8) + 'px'
    menu.style.top = Math.min(anchor.bottom + 4, window.innerHeight - 320) + 'px'
    menu.hidden = false
  }
  const closeMenu = () => { menu.hidden = true; menu.innerHTML = ''; menu.classList.remove('tz-sortmenu', 'tz-filtermenu'); menu.onclick = null; menu.oninput = null; menu.onchange = null }
  // The mousedown that opens a menu also reaches the page's click-outside check;
  // it is remembered here so that check lets it through
  let opening: Event | null = null

  function openOptions(r: Row, c: Col) {
    const td = cellEl(act.r, act.c)
    if (!td) return
    menu.innerHTML = (OPTIONS[c.options!] ?? []).map(o =>
      `<button data-v="${esc(o.value)}"><span class="tz-opt" style="--c:${o.color}">${preset(o.icon, o.color)}${esc(o.value)}</span>${o.value === r[c.key] ? `<span class="tz-ck">${I.check}</span>` : ''}</button>`).join('')
    placeMenu(td.getBoundingClientRect())
    menu.onclick = e => {
      const b = (e.target as HTMLElement).closest('[data-v]') as HTMLElement | null
      if (!b) return
      const targets = selCells().filter(x => cols[x.c] === c).map(x => vis[x.r])
      snapshot()
      for (const row of targets.length ? targets : [r]) row[c.key] = b.dataset.v!
      closeMenu(); changed(); wrap.focus()
    }
  }

  function openLinkPicker(r: Row, c: Col, seed = '') {
    const td = cellEl(act.r, act.c)
    if (!td) return
    const pool = sheet(c.sheet!).rows.slice().sort((a, b) => a.name.localeCompare(b.name))
    menu.innerHTML = `<input class="tz-msearch" placeholder="Search" value="${esc(seed)}"><div class="tz-mlist"></div>`
    const inp = menu.querySelector('input') as HTMLInputElement
    const box = menu.querySelector('.tz-mlist') as HTMLElement
    const draw = () => {
      const q = fold(inp.value.trim())
      box.innerHTML = pool.filter(x => !q || fold(x.name).includes(q)).map(x => {
        const f = c.sheet === 'nations' ? flagOf(x.id) : undefined
        return `<button data-v="${x.id}">${f ? `<span class="tz-flg" style="background-image:url('${f}')"></span>` : ''}${esc(x.name)}${x.id === r[c.key] ? `<span class="tz-ck">${I.check}</span>` : ''}</button>`
      }).join('')
      // a free link offers what was typed, when no city of this nation has that name
      const typed = inp.value.trim()
      if (c.free && typed && !pool.some(x => fold(x.name) === fold(typed) && (!r.nation || x.nation === r.nation)))
        box.innerHTML += `<button data-free="${esc(typed)}"><span class="tz-none">${esc(typed)}</span><span class="tz-sub">Not On Map</span></button>`
    }
    draw()
    placeMenu(td.getBoundingClientRect(), 240)
    inp.focus()
    menu.oninput = draw
    inp.addEventListener('keydown', e => {
      if (e.key === 'Escape') { closeMenu(); wrap.focus() }
      if (e.key === 'Enter') (box.querySelector('button') as HTMLElement | null)?.click()
    })
    menu.onclick = e => {
      const b = (e.target as HTMLElement).closest('[data-v], [data-free]') as HTMLElement | null
      if (!b) return
      snapshot(); r[c.key] = b.dataset.v ?? b.dataset.free!; closeMenu(); changed(); wrap.focus()
    }
  }

  // Descending, ascending, off (user, 12 Dec 2026): the only sort there is, and it never touches the file
  function cycleSort(ci: number) {
    pins.get(cur.key)!.clear()
    const v = view(), k = cols[ci].key
    if (v.sortKey !== k) { v.sortKey = k; v.asc = false } else if (!v.asc) v.asc = true; else v.sortKey = null
    ranges = []
    render()
  }

  // Phones have no header to tap: a Sort button lists the sheet's columns.
  // A new column sorts descending, as a header's first press does; the sorted
  // column again flips it.
  const sortBtn = $<HTMLButtonElement>('.tz-sortbtn')
  function drawSortBtn() {
    const v = view()
    const c = cur.def.columns.find(x => x.key === v.sortKey)
    sortBtn.innerHTML = `${I.sort}<span>${c ? esc(c.label) : 'Sort'}</span>`
  }
  function openSortMenu() {
    const v = view()
    let h = '', group = ''
    for (const c of cols) {
      if (c.group !== group) { group = c.group; h += `<div class="tz-mhead">${esc(group)}</div>` }
      const on = v.sortKey === c.key
      h += `<button data-k="${c.key}"${on ? ' class="on"' : ''}>${esc(c.label)}${on ? `<span class="tz-ck">${v.asc ? I.caretUp : I.caretDown}</span>` : ''}</button>`
    }
    menu.innerHTML = h
    menu.classList.add('tz-sortmenu')
    placeMenu(sortBtn.getBoundingClientRect(), 220)
    menu.onclick = e => {
      const b = (e.target as HTMLElement).closest('[data-k]') as HTMLElement | null
      if (!b) return
      pins.get(cur.key)!.clear()
      if (v.sortKey === b.dataset.k) v.asc = !v.asc
      else { v.sortKey = b.dataset.k!; v.asc = false }
      closeMenu()
      render()
      list.scrollTo(0, 0)
    }
  }
  sortBtn.addEventListener('click', () => {
    if (!menu.hidden && menu.classList.contains('tz-sortmenu')) return closeMenu()
    openSortMenu()
  })

  // ---------- filter ----------
  // Above, Below or Between on any numeric column, as many as wanted, all of
  // which have to hold. Typed amounts take K, M, B and T. Rows keep their place
  // in the whole sheet, as under a search.
  const filterBtn = $<HTMLButtonElement>('.tz-filterbtn')
  function drawFilterBtn() {
    const n = view().f.filter(live).length
    filterBtn.classList.toggle('on', n > 0)
    filterBtn.innerHTML = `${I.filter}<span>Filter</span>${n ? `<b class="tz-fn">${n}</b>` : ''}`
    setHash()
  }
  const numericCols = () => cols.filter(c => cur.rows.some(r => { const x = sortValue(cur, c, r); return typeof x === 'number' && !isNaN(x) }))
  const labelOf = (k: string) => cur.def.columns.find(c => c.key === k)?.label ?? k
  const OPS: Filt['op'][] = ['above', 'below', 'between']
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

  function openFilterMenu() {
    const v = view()
    menu.classList.add('tz-filtermenu')
    const draw = () => {
      menu.innerHTML = v.f.map((f, i) => `<div class="tz-frow" data-i="${i}">` +
        `<button class="tz-fcol" data-a="col">${esc(labelOf(f.key))}${I.caretDown}</button>` +
        `<button class="tz-fx" data-a="del" title="Remove">${I.close}</button>` +
        `<div class="tz-fop">${OPS.map(o => `<button data-o="${o}"${f.op === o ? ' class="on"' : ''}>${cap(o)}</button>`).join('')}</div>` +
        `<div class="tz-fvals"><input data-v="a" value="${esc(f.a)}" placeholder="${f.op === 'between' ? 'Min' : 'Amount'}" autocomplete="off" spellcheck="false">` +
        (f.op === 'between' ? `<span class="tz-fto">To</span><input data-v="b" value="${esc(f.b)}" placeholder="Max" autocomplete="off" spellcheck="false">` : '') +
        `</div></div>`).join('') +
        `<div class="tz-ffoot"><button data-a="add">Add Filter</button>${v.f.length ? '<button data-a="clear">Clear</button>' : ''}</div>`
      menu.querySelector<HTMLInputElement>('input')?.focus()
    }
    const pick = (i: number) => {
      let h = '', group = ''
      for (const c of numericCols()) {
        if (c.group !== group) { group = c.group; h += `<div class="tz-mhead">${esc(group)}</div>` }
        const on = v.f[i].key === c.key
        h += `<button data-k="${c.key}"${on ? ' class="on"' : ''}>${esc(c.label)}${on ? `<span class="tz-ck">${I.check}</span>` : ''}</button>`
      }
      menu.innerHTML = h
      menu.onclick = e => {
        const b = (e.target as HTMLElement).closest('[data-k]') as HTMLElement | null
        if (!b) return
        v.f[i].key = b.dataset.k!
        menu.onclick = onClick
        draw(); ranges = []; render()
      }
    }
    const onClick = (e: MouseEvent) => {
      const el = e.target as HTMLElement
      const row = el.closest('.tz-frow') as HTMLElement | null
      const i = row ? Number(row.dataset.i) : -1
      const o = el.closest('[data-o]') as HTMLElement | null
      const a = (el.closest('[data-a]') as HTMLElement | null)?.dataset.a
      if (o && i >= 0) { v.f[i].op = o.dataset.o as Filt['op']; draw(); ranges = []; render(); return }
      if (a === 'col' && i >= 0) return pick(i)
      if (a === 'del' && i >= 0) { v.f.splice(i, 1); draw(); ranges = []; render(); return }
      if (a === 'clear') { v.f = []; closeMenu(); ranges = []; render(); return }
      if (a === 'add') {
        const nc = numericCols()
        const key = (nc.find(c => c.key === v.sortKey) ?? nc[0])?.key
        if (!key) return
        v.f.push({ key, op: 'above', a: '', b: '' })
        draw(); drawFilterBtn()
      }
    }
    menu.onclick = onClick
    menu.oninput = e => {
      const el = e.target as HTMLInputElement
      const row = el.closest('.tz-frow') as HTMLElement | null
      if (!row || !el.dataset.v) return
      v.f[Number(row.dataset.i)][el.dataset.v as 'a' | 'b'] = el.value
      ranges = []; render()
    }
    if (!v.f.length) v.f.push({ key: (numericCols().find(c => c.key === v.sortKey) ?? numericCols()[0])?.key ?? '', op: 'above', a: '', b: '' })
    draw()
    placeMenu(filterBtn.getBoundingClientRect(), 340)
  }
  filterBtn.addEventListener('click', () => {
    if (!menu.hidden && menu.classList.contains('tz-filtermenu')) return closeMenu()
    openFilterMenu()
  })

  document.addEventListener('mousedown', e => {
    if (e === opening) return
    if (!menu.hidden && !menu.contains(e.target as Node) && !(e.target as HTMLElement).closest('.tz-sortbtn, .tz-filterbtn')) closeMenu()
  })

  // ---------- toolbar ----------
  function styleCells(patch: (st: CellStyle) => void) {
    const cells = selCells()
    if (!cells.length) return
    snapshot()
    const all = (cur.fmt.cells ??= {})
    for (const { r, c } of cells) {
      const k = cellKey(vis[r], cols[c])
      const st = { ...(all[k] ?? {}) }
      patch(st)
      if (Object.keys(st).length) all[k] = st; else delete all[k]
    }
    changed()
  }
  function toolbar(t: string) {
    const cells = selCells()
    if (t === 'undo') return restore(undo, redo)
    if (t === 'redo') return restore(redo, undo)
    if (t === 'b' || t === 'i' || t === 'm') {
      const on = cells.length > 0 && cells.every(({ r, c }) => styleOf(vis[r], cols[c])[t])
      return styleCells(st => { if (on) delete st[t]; else st[t] = 1 })
    }
    if (t === 'al' || t === 'ac' || t === 'ar') return styleCells(st => { st.a = t[1] as CellStyle['a'] })
    if (t === 'number' || t === 'percent' || t === 'money' || t === 'dec-' || t === 'dec+') {
      const targets = selCols().map(i => cols[i]).filter(c => isNumeric(cur, c) || c.type === 'computed')
      if (!targets.length) return toast('Select A Number Column')
      snapshot()
      for (const c of targets) {
        const f = ((cur.fmt.cols ??= {})[c.key] ??= {})
        if (t === 'dec-') f.decimals = Math.max(0, decimals(cur, c) - 1)
        else if (t === 'dec+') f.decimals = Math.min(6, decimals(cur, c) + 1)
        else f.type = t
      }
      return changed()
    }
    if (t === 'row+') return addRow()
    if (t === 'del') return deleteRows()
  }

  // ---------- adding and deleting rows ----------
  // A new row goes below the selection and stays there while the sheet is
  // sorted, pinned under the row it was added below until the sort changes or
  // the sheet is saved
  const pins = new Map<string, Map<string, string>>(sheets.map(s => [s.key, new Map()]))
  function addRow() {
    const below = vis[Math.max(...(selRows().length ? selRows() : [act.r]))]
    snapshot()
    const row = Object.fromEntries(cur.head.map(h => [h, ''])) as Row
    row.id = cur.nextId()
    const at = below ? cur.rows.indexOf(below) + 1 : cur.rows.length
    cur.rows.splice(at, 0, row)
    if (below) pins.get(cur.key)!.set(row.id, below.id)
    changed()
    const r = vis.indexOf(row)
    if (r >= 0) { act = { r, c: 0 }; ranges = [{ r0: r, c0: 0, r1: r, c1: 0 }]; paintSel(); startEdit('') }
  }
  // The rows of whatever is selected
  function deleteRows() {
    const btn = $('.tz-tools [data-t=del]')
    const rows = selRows().map(i => vis[i]).filter(Boolean)
    if (!rows.length) return toast('Select Rows')
    if (!arm(btn, rows.length)) return
    snapshot()
    const gone = new Set(rows)
    cur.rows = cur.rows.filter(r => !gone.has(r))
    ranges = []
    changed()
  }
  // The first press arms the button; a second inside the time deletes
  function arm(btn: HTMLElement, n: number): boolean {
    if (btn.classList.contains('armed')) { btn.classList.remove('armed'); btn.title = 'Delete Rows'; return true }
    btn.classList.add('armed'); btn.title = `Confirm Delete ${n}`
    toast(`Confirm Delete ${n}`)
    setTimeout(() => { btn.classList.remove('armed'); btn.title = 'Delete Rows' }, 2500)
    return false
  }
  root.querySelector('.tz-tools')?.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-t]') as HTMLElement | null
    if (b) { commitEdit(); toolbar(b.dataset.t!); if (!editing && menu.hidden) wrap.focus() }
  })
  root.querySelector('.tz-mode')?.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-m]') as HTMLElement | null
    if (!b) return
    commitEdit(); closeMenu()
    mode = b.dataset.m as 'edit' | 'view'
    render()
    wrap.focus()
  })
  $('.tz-merge').addEventListener('click', () => {
    mergeOn = !mergeOn
    ranges = []; act = { r: 0, c: 0 }
    render()
    wrap.scrollTo(0, 0)
  })
  search.addEventListener('input', () => { view().q = search.value.trim(); ranges = []; setHash(); render() })
  $('.tz-dl').addEventListener('click', () => {
    const head = cols.map(c => c.label)
    const lines = vis.map(r => cols.map(c => {
      if (c.type === 'computed') { const v = computed(cur, c, r); return isFinite(v) ? String(Math.round(v * 1000) / 1000) : '' }
      if (c.type === 'link') return linkName(c, r[c.key])
      return cellOf(cur, c, r)
    }).join('\t'))
    const blob = new Blob([[head.join('\t'), ...lines].join('\n') + '\n'], { type: 'text/tab-separated-values' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${cur.key}.tsv`
    a.click()
    URL.revokeObjectURL(a.href)
  })

  // ---------- going to the map ----------
  function go(kind: string, r: Row, c: Col) {
    commitEdit(); closeMenu()
    back.innerHTML = `${I.caretDown.replace('tz-car', 'tz-car tz-left')}${esc(cur.title)}`
    if (kind === 'city') host.goCity(r.name, linkName(cur.def.columns.find(x => x.key === 'nation')!, r.nation))
    else if (kind === 'nation') host.goNation(r.name)
    else if (kind === 'capital') host.goCity(r.capital, r.name)
    else if (kind === 'link' && c.sheet === 'nations') host.goNation(linkName(c, r[c.key]))
    else if (kind === 'link' && c.sheet === 'cities') goCityOf(r[c.key])
    // a university goes to the city it stands in
    else if (kind === 'university') goCityOf(r.city)
    back.hidden = false
  }
  function goCityOf(cityId: string | undefined) {
    const city = cityId ? sheet('cities').byId(cityId) : undefined
    if (city) host.goCity(city.name, sheet('nations').byId(city.nation)?.name ?? '')
  }
  back.addEventListener('click', () => transition('half', () => { back.hidden = true; host.reopen() }))

  // ---------- pointer ----------
  const cellAt = (el: Element | null) => {
    const td = el?.closest('td') as HTMLTableCellElement | null
    if (!td || !table.contains(td)) return null
    const tr = td.parentElement as HTMLTableRowElement
    if (tr.dataset.r === undefined) return null
    return { r: Number(tr.dataset.r), c: td.cellIndex - 1, td }
  }

  table.addEventListener('click', e => {
    const t = e.target as HTMLElement
    const at = cellAt(t)
    if (!at || at.c < 0) return
    const goEl = t.closest('.tz-go'), jump = t.closest('.tz-jump')
    if ((goEl && mode === 'view') || jump) {
      const c = cols[at.c]
      go(goEl ? (goEl as HTMLElement).dataset.go! : c.type === 'link' ? 'link' : c.go!, vis[at.r], c)
    }
  })
  table.addEventListener('dblclick', e => {
    const at = cellAt(e.target as Element)
    if (at && at.c >= 0 && mode === 'edit') { act = { r: at.r, c: at.c }; startEdit() }
  })

  let drag: null | { kind: 'cells' | 'rows' | 'cols' | 'moveRows' | 'moveCols' | 'sizeCol' | 'sizeRow' | 'head'; start: number; startX?: number; startY?: number; key?: string; base?: number; over?: number; wasSel?: boolean } = null

  table.addEventListener('mousedown', e => {
    const t = e.target as HTMLElement
    if (e.button !== 0) return
    commitEdit()
    // header
    const th = t.closest('.tz-head th[data-c]') as HTMLElement | null
    if (th) {
      const ci = Number(th.dataset.c)
      if (t.closest('.tz-cr')) { if (mode === 'edit') { e.preventDefault(); drag = { kind: 'sizeCol', start: ci, startX: e.clientX, key: cols[ci].key, base: cur.width(cols[ci]) } } return }
      if (mode !== 'edit') return cycleSort(ci)
      e.preventDefault()
      const full = (c0: number, c1: number): Range => ({ r0: 0, r1: Math.max(0, vis.length - 1), c0, c1 })
      const colSelected = ranges.some(g => { const n = norm(g); return n.r0 === 0 && n.r1 === vis.length - 1 && ci >= n.c0 && ci <= n.c1 })
      // A plain click sorts, as in Preview (user, 12 Dec 2026); dragging from the header selects columns, or moves them
      // when the column was already selected. Shift and Cmd still select at once.
      if (!e.shiftKey && !e.metaKey) { drag = { kind: 'head', start: ci, startX: e.clientX, wasSel: colSelected }; return }
      if (e.shiftKey && ranges.length) { ranges[ranges.length - 1].c1 = ci; ranges[ranges.length - 1].r0 = 0; ranges[ranges.length - 1].r1 = vis.length - 1 }
      else if (e.metaKey) ranges.push(full(ci, ci))
      else ranges = [full(ci, ci)]
      act = { r: 0, c: ci }
      drag = { kind: 'cols', start: ci }
      return paintSel()
    }
    const at = cellAt(t)
    if (!at || mode !== 'edit') return
    e.preventDefault()
    wrap.focus()
    if (at.c < 0) {
      // the row number: select rows, drag a selected row to move it, drag its foot to size it
      if (t.closest('.tz-rr')) { drag = { kind: 'sizeRow', start: at.r, startY: e.clientY, key: vis[at.r].id, base: at.td.parentElement!.getBoundingClientRect().height }; return }
      const last = cols.length - 1
      const rowSelected = ranges.some(g => { const n = norm(g); return n.c0 === 0 && n.c1 === last && at.r >= n.r0 && at.r <= n.r1 })
      if (rowSelected && !e.shiftKey && !e.metaKey) { drag = { kind: 'moveRows', start: at.r }; return }
      if (e.shiftKey && ranges.length) { const g = ranges[ranges.length - 1]; g.r1 = at.r; g.c0 = 0; g.c1 = last }
      else if (e.metaKey) ranges.push({ r0: at.r, r1: at.r, c0: 0, c1: last })
      else ranges = [{ r0: at.r, r1: at.r, c0: 0, c1: last }]
      act = { r: at.r, c: 0 }
      drag = { kind: 'rows', start: at.r }
      return paintSel()
    }
    const c = cols[at.c]
    if ((c.type === 'select' || c.type === 'link') && t.closest('.tz-car, .tz-v') && ranges.length === 1 && act.r === at.r && act.c === at.c) {
      opening = e
      return startEdit()
    }
    if (e.shiftKey && ranges.length) { const g = ranges[ranges.length - 1]; g.r1 = at.r; g.c1 = at.c }
    else if (e.metaKey) ranges.push({ r0: at.r, c0: at.c, r1: at.r, c1: at.c })
    else ranges = [{ r0: at.r, c0: at.c, r1: at.r, c1: at.c }]
    act = { r: at.r, c: at.c }
    drag = { kind: 'cells', start: at.r }
    paintSel()
  })

  const dropLine = document.createElement('div')
  dropLine.className = 'tz-drop'
  dropLine.hidden = true
  root.appendChild(dropLine)

  window.addEventListener('mousemove', e => {
    if (!drag) return
    if (drag.kind === 'sizeCol') {
      const w = Math.max(48, Math.round(drag.base! + e.clientX - drag.startX!))
      ;(cur.fmt.widths ??= {})[drag.key!] = w
      const col = table.querySelectorAll('col')[drag.start + 1] as HTMLTableColElement
      if (col) col.style.width = w + 'px'
      fitLast()
      return
    }
    if (drag.kind === 'sizeRow') {
      const h = Math.max(24, Math.round(drag.base! + e.clientY - drag.startY!))
      const rows = selRows().includes(drag.start) ? selRows() : [drag.start]
      for (const r of rows) { (cur.fmt.heights ??= {})[vis[r].id] = h; const tr = rowEl(r); if (tr) tr.style.height = h + 'px' }
      return
    }
    if (drag.kind === 'head') {
      if (Math.abs(e.clientX - drag.startX!) < 4) return
      const ci = drag.start
      if (drag.wasSel) drag = { kind: 'moveCols', start: ci }
      else { ranges = [{ r0: 0, r1: Math.max(0, vis.length - 1), c0: ci, c1: ci }]; act = { r: 0, c: ci }; drag = { kind: 'cols', start: ci }; paintSel() }
    }
    const el = document.elementFromPoint(e.clientX, e.clientY)
    if (drag.kind === 'cols' || drag.kind === 'moveCols') {
      const th = el?.closest('.tz-head th[data-c]') as HTMLElement | null
      if (!th) return
      const ci = Number(th.dataset.c)
      if (drag.kind === 'cols') { const g = ranges[ranges.length - 1]; g.c1 = ci; paintSel() }
      else {
        const box = th.getBoundingClientRect()
        drag.over = e.clientX > box.left + box.width / 2 ? ci + 1 : ci
        const x = drag.over < cols.length ? (table.querySelector(`.tz-head th[data-c="${drag.over}"]`) as HTMLElement).getBoundingClientRect().left : box.right
        Object.assign(dropLine.style, { left: x - 1 + 'px', top: wrap.getBoundingClientRect().top + 'px', width: '2px', height: wrap.clientHeight + 'px' })
        dropLine.hidden = false
      }
      return
    }
    const at = cellAt(el)
    if (!at) return
    if (drag.kind === 'cells' && at.c >= 0) { const g = ranges[ranges.length - 1]; g.r1 = at.r; g.c1 = at.c; act = { r: at.r, c: at.c }; paintSel() }
    if (drag.kind === 'rows') { const g = ranges[ranges.length - 1]; g.r1 = at.r; paintSel() }
    if (drag.kind === 'moveRows') {
      const box = at.td.parentElement!.getBoundingClientRect()
      drag.over = e.clientY > box.top + box.height / 2 ? at.r + 1 : at.r
      const y = e.clientY > box.top + box.height / 2 ? box.bottom : box.top
      Object.assign(dropLine.style, { left: wrap.getBoundingClientRect().left + 'px', top: y - 1 + 'px', width: wrap.clientWidth + 'px', height: '2px' })
      dropLine.hidden = false
    }
  })

  window.addEventListener('mouseup', () => {
    if (!drag) return
    const d = drag
    drag = null
    dropLine.hidden = true
    if (d.kind === 'head') return cycleSort(d.start)
    if (d.kind === 'sizeCol' || d.kind === 'sizeRow') { snapshotAfter(); if (d.kind === 'sizeRow') render(); return }
    if (d.kind === 'moveRows' && d.over !== undefined) {
      const v = view()
      if (v.sortKey || v.q) return toast('Clear Sort And Search')
      const moving = selRows().map(i => vis[i])
      const target = vis[d.over] ?? null
      if (target && moving.includes(target)) return
      snapshot()
      const rest = cur.rows.filter(r => !moving.includes(r))
      const at = target ? rest.indexOf(target) : rest.length
      rest.splice(at, 0, ...moving)
      cur.rows = rest
      const first = rest.indexOf(moving[0])
      ranges = [{ r0: first, r1: first + moving.length - 1, c0: 0, c1: cols.length - 1 }]
      act = { r: first, c: 0 }
      return changed()
    }
    if (d.kind === 'moveCols' && d.over !== undefined) {
      const moving = selCols().map(i => cols[i])
      const target = cols[d.over] ?? null
      if (target && moving.includes(target)) return
      // the frozen first column stays first
      if (moving.includes(cols[0]) || d.over === 0) return toast('First Column Stays')
      snapshot()
      const rest = cols.filter(c => !moving.includes(c))
      const at = target ? rest.indexOf(target) : rest.length
      rest.splice(at, 0, ...moving)
      cur.fmt.order = rest.map(c => c.key)
      const first = rest.indexOf(moving[0])
      ranges = [{ r0: 0, r1: vis.length - 1, c0: first, c1: first + moving.length - 1 }]
      return changed()
    }
  })
  // Sizes are written while the mouse moves; the undo step is taken once it lets go
  let sizeBase: string | null = null
  table.addEventListener('mousedown', () => { sizeBase = JSON.stringify(cur.fmt) }, true)
  function snapshotAfter() {
    if (sizeBase === null || sizeBase === JSON.stringify(cur.fmt)) return
    undo.get(cur.key)!.push(snap(sizeBase))
    redo.set(cur.key, [])
    sizeBase = null
    journal(cur); host.changed()
  }

  // ---------- keyboard and clipboard ----------
  document.addEventListener('keydown', e => {
    if (!open || mode !== 'edit' || editing || !menu.hidden) return
    const t = e.target as HTMLElement
    if (t !== wrap && t !== document.body) return
    const meta = e.metaKey || e.ctrlKey
    if (meta && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? restore(redo, undo) : restore(undo, redo) }
    if (meta && e.key.toLowerCase() === 'y') { e.preventDefault(); return restore(redo, undo) }
    if (meta && e.key.toLowerCase() === 'b') { e.preventDefault(); return toolbar('b') }
    if (meta && e.key.toLowerCase() === 'i') { e.preventDefault(); return toolbar('i') }
    if (meta && e.key.toLowerCase() === 'a') { e.preventDefault(); ranges = [{ r0: 0, c0: 0, r1: vis.length - 1, c1: cols.length - 1 }]; return paintSel() }
    if (meta) return
    const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    if (arrows[e.key]) { e.preventDefault(); return move(...arrows[e.key], e.shiftKey) }
    if (e.key === 'Tab') { e.preventDefault(); return move(0, e.shiftKey ? -1 : 1) }
    // Enter adds a row below the selection and starts on its name (user, 12 Dec 2026);
    // F2, a double-click or typing edit the cell itself
    if (e.key === 'Enter') { e.preventDefault(); return addRow() }
    if (e.key === 'F2') { e.preventDefault(); return startEdit() }
    if (e.key === 'Escape') { ranges = []; return paintSel() }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault()
      const cells = selCells().filter(({ c }) => editable(cols[c]))
      if (!cells.length) return
      snapshot()
      for (const { r, c } of cells) vis[r][cols[c].key] = ''
      return changed()
    }
    if (e.key.length === 1 && ranges.length) { e.preventDefault(); return startEdit(e.key) }
  })

  document.addEventListener('copy', e => {
    if (!open || mode !== 'edit' || editing || !ranges.length || document.activeElement !== wrap) return
    const g = norm(ranges[ranges.length - 1])
    const lines: string[] = []
    for (let r = g.r0; r <= g.r1; r++) {
      const row = vis[r]
      lines.push(cols.slice(g.c0, g.c1 + 1).map(c => c.type === 'computed' ? String(computed(cur, c, row)) : c.type === 'link' ? linkName(c, row[c.key]) : cellOf(cur, c, row)).join('\t'))
    }
    e.clipboardData?.setData('text/plain', lines.join('\n'))
    e.preventDefault()
  })
  document.addEventListener('paste', e => {
    if (!open || mode !== 'edit' || editing || !ranges.length || document.activeElement !== wrap) return
    const text = e.clipboardData?.getData('text/plain')
    if (!text) return
    e.preventDefault()
    let grid = text.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map(l => l.split('\t'))
    const top = norm(ranges[ranges.length - 1])
    // A first line naming the sheet's columns is a header: each pasted column then
    // goes to the column of its name, wherever it sits, and one the sheet does not
    // have (Rank, Alpha-3) is dropped. Without one, columns land in order from the
    // selected cell.
    const key = (t: string) => fold(t).replace(/[^a-z0-9]/g, '')
    const byLabel = new Map(cur.def.columns.flatMap(c => [[key(c.label), c], [key(c.key), c]] as [string, Col][]))
    const named = grid[0].filter(t => t.trim() !== '')
    const header = named.length >= 2 && named.filter(t => byLabel.has(key(t))).length * 2 >= named.length
    let target: (Col | undefined)[]
    if (header) { target = grid[0].map(t => byLabel.get(key(t))); grid = grid.slice(1) }
    else target = grid[0].map((_, j) => cols[top.c0 + j])
    if (!grid.length) return
    snapshot()
    // a link to cities is read after the row's nation, so a shared name finds the right city
    const order = target.map((c, j) => j).sort((a, b) => Number(target[a]?.sheet === 'cities') - Number(target[b]?.sheet === 'cities'))
    let bad = 0, made = 0
    let prev = vis[top.r0 - 1] ?? vis[vis.length - 1]
    const rows: Row[] = []
    grid.forEach((line, i) => {
      let row = vis[top.r0 + i]
      if (!row) {
        // past the last row: a new row, kept in paste order under the one before it
        row = Object.fromEntries(cur.head.map(h => [h, ''])) as Row
        row.id = cur.nextId()
        cur.rows.splice(prev ? cur.rows.indexOf(prev) + 1 : cur.rows.length, 0, row)
        if (prev) pins.get(cur.key)!.set(row.id, prev.id)
        made++
      }
      rows.push(row); prev = row
      for (const j of order) {
        const col = target[j], val = line[j] ?? ''
        // calculated columns work themselves out: whatever was pasted there is dropped
        if (!col || col.type === 'computed' || col.from) continue
        if (!setValue(row, col, val)) bad++
      }
    })
    changed()
    const r0 = vis.indexOf(rows[0]), r1 = vis.indexOf(rows[rows.length - 1])
    const cis = target.map(c => (c ? cols.indexOf(c) : -1)).filter(i => i >= 0)
    if (r0 >= 0 && r1 >= 0 && cis.length) {
      act = { r: r0, c: Math.min(...cis) }
      ranges = [{ r0, c0: Math.min(...cis), r1, c1: Math.max(...cis) }]
      paintSel()
    }
    if (made || bad) toast([made ? `${made} Rows Added` : '', bad ? `${bad} Skipped` : ''].filter(Boolean).join(' · '))
  })

  // ---------- open, close, save ----------
  function setHash() {
    if (!open) return
    const v = view()
    // each filter is key:op:a:b, parts percent-encoded so a comma or colon in an amount cannot split it
    const f = v.f.filter(x => x.a || x.b).map(x => [x.key, x.op, x.a, x.b].map(encodeURIComponent).join(':')).join(',')
    history.replaceState(null, '', `#toes=${cur.key}${v.q ? '&q=' + encodeURIComponent(v.q) : ''}${f ? '&f=' + f : ''}`)
  }
  // rowId opens the sheet on that row, lit, clearing whatever would hide it
  function openToes(key?: string, rowId?: string, q?: string) {
    if (key) { const s = sheets.find(x => x.key === key); if (s) cur = s }
    if (q !== undefined) view().q = q
    open = true
    root.hidden = false
    back.hidden = true
    document.body.classList.add('toes-open')
    if (rowId && !rowsInView().some(r => r.id === rowId)) { view().q = ''; view().f = []; search.value = '' }
    search.value = view().q
    setHash()
    drawNav(); render()
    if (rowId) {
      const r = vis.findIndex(x => x.id === rowId)
      if (r >= 0) {
        act = { r, c: 0 }
        ranges = [{ r0: r, c0: 0, r1: r, c1: cols.length - 1 }]
        cellEl(r, 0, true)
        paintSel()
      }
    }
    if (editor) wrap.focus()
  }
  function closeToes() {
    commitEdit(); closeMenu()
    open = false
    root.hidden = true
    document.body.classList.remove('toes-open')
    setHash()
  }
  // crossing the phone width turns the merge on or off, so the rows are taken again
  let wasNarrow = narrow()
  window.addEventListener('resize', () => {
    if (!open) return
    if (narrow() !== wasNarrow) { wasNarrow = narrow(); closeMenu(); if (mergeOn) return render() }
    if (narrow()) drawList()
  })

  // What Save has to write for TOES. The host sends these in the same request as
  // its own files: a save reloads the page, so it has to be one request or none.
  function pending(): { file: string; text: string }[] {
    commitEdit()
    const out: { file: string; text: string }[] = []
    for (const s of sheets) {
      if (s.dirtyData) out.push({ file: `toes/${s.key}.tsv`, text: s.tsv() })
      if (s.dirtyFmt) out.push({ file: `toes/${s.key}.format.json`, text: s.fmtJson() })
    }
    return out
  }
  // The journals step aside while the request is out (the reload it causes would
  // otherwise lay them over the files they were just written to) and come back if
  // it fails
  let held: (readonly [string, string | null])[] = []
  function beforeSave() {
    held = sheets.map(s => [JKEY(s), localStorage.getItem(JKEY(s))] as const)
    for (const s of sheets) localStorage.removeItem(JKEY(s))
  }
  function afterSave(ok: boolean) {
    if (!ok) { for (const [k, v] of held) if (v) localStorage.setItem(k, v); toast('Save Failed') }
    else for (const s of sheets) { s.saved = s.tsv(); s.savedFmt = JSON.stringify(s.fmt); pins.get(s.key)!.clear() }
    held = []
    host.changed()
  }

  function dirtyCount(): number {
    return sheets.reduce((t, s) => t + (s.dirtyData ? 1 : 0) + (s.dirtyFmt ? 1 : 0), 0)
  }
  function revert() { for (const s of sheets) localStorage.removeItem(JKEY(s)) }

  const wanted = /^#toes=(\w+)/.exec(location.hash)?.[1]
  const wantedQ = /[&?]q=([^&]*)/.exec(location.hash)?.[1]
  // filters in the link go back onto their sheet; a column or word the sheet lacks is dropped
  const wantedF = /[&?]f=([^&]*)/.exec(location.hash)?.[1]
  const wantedSheet = wanted ? sheets.find(s => s.key === wanted) : undefined
  if (wantedF && wantedSheet) {
    try {
      views.get(wantedSheet.key)!.f = wantedF.split(',').map(x => x.split(':').map(decodeURIComponent)).flatMap(([key, op, a = '', b = '']) =>
        wantedSheet.def.columns.some(c => c.key === key) && (op === 'above' || op === 'below' || op === 'between') ? [{ key, op, a, b } as Filt] : [])
    } catch { /* a hand-edited link with a stray % */ }
  }
  drawNav()
  return {
    open: openToes,
    close: closeToes,
    isOpen: () => open,
    pending,
    beforeSave,
    afterSave,
    dirtyCount,
    revert,
    wantedAtLoad: wanted ?? null,
    // a hand-edited link with a stray % would throw; the box is then just empty
    queryAtLoad: wantedQ ? (() => { try { return decodeURIComponent(wantedQ) } catch { return null } })() : null,
    hideBack: () => { back.hidden = true },
  }
}

export type Toes = ReturnType<typeof initToes>
