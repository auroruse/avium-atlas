// TOES data: the sheets as the Atlas holds them in memory, read from
// src/data/toes/ and written back there by Save. See scripts/toes.mjs for the
// file formats and for what is generated from them.
import sheetsJson from '../data/toes/sheets.json'
import landAreas from '../data/areas.json'
import waterAreas from '../data/water-areas.json'
import { talopediaSlug } from '../data/talopedia'

export type ColType = 'text' | 'number' | 'money' | 'percent' | 'select' | 'link' | 'computed' | 'donor'

export interface Col {
  key: string
  label: string
  type: ColType
  group: string
  width: number
  decimals?: number
  options?: string
  sheet?: string
  compute?: 'urban' | 'cityCount' | 'perCapita' | 'hdi' | 'hni' | 'density' | 'totalArea' | 'landArea' | 'waterArea'
  format?: 'number' | 'money' | 'percent'
  picture?: 'flag' | 'photo'
  go?: 'nation' | 'city' | 'capital' | 'university'
  // a link that also takes a name the other sheet lacks (a city not on the map), kept as typed
  free?: boolean
  // a number written without thousands separators (a year: 1882)
  plain?: boolean
  align?: 'left' | 'right'
  // what an empty cell says to a viewer, in grey (native script: "N/A")
  none?: string
  // a Talopedia page address (esu, great-ai): lowercase words joined by hyphens, no two rows alike
  address?: boolean
  // shown and searched for editors only (the public sheet leaves it out)
  editorOnly?: boolean
  // read from the row this one links to through the named link column, under
  // the same key, and never stored here: a city's Continent is its nation's
  // (user, 18 Dec 2026: "keep it aligned with nations")
  from?: string
}

export interface Option { value: string; color: string; icon: string }
// sort: the order the sheet opens in (user, 12 Dec 2026: GDP PPP, descending)
export interface SheetDef { key: string; title: string; columns: Col[]; sort?: { key: string; asc: boolean } }

export type Row = Record<string, string> & { id: string }

// b bold, i italic, m dimmed (a dependency's row), a alignment
export interface CellStyle { b?: 1; i?: 1; m?: 1; a?: 'l' | 'c' | 'r' }
export interface Rule { when: string; op: 'is' | 'is not' | 'above' | 'below' | 'contains'; value: string; apply: string[]; style: CellStyle }
export interface Format {
  order?: string[]                       // column keys, display order
  widths?: Record<string, number>        // column key -> px
  heights?: Record<string, number>       // row id -> px
  cells?: Record<string, CellStyle>      // "rowId:colKey" -> style
  cols?: Record<string, { type?: 'number' | 'money' | 'percent'; decimals?: number; a?: 'l' | 'c' | 'r' }>
  rules?: Rule[]
}

export const OPTIONS = (sheetsJson as { options: Record<string, Option[]> }).options
export const DEFS = (sheetsJson as { sheets: SheetDef[] }).sheets

const rawTsv = import.meta.glob('../data/toes/*.tsv', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>
const rawFmt = import.meta.glob('../data/toes/*.format.json', { eager: true, import: 'default' }) as Record<string, Format>

export class Sheet {
  def: SheetDef
  head: string[]          // the TSV's columns, in file order
  rows: Row[]
  fmt: Format
  saved: string           // what is on disk, to tell whether anything changed
  savedFmt: string

  constructor(def: SheetDef) {
    this.def = def
    const text = rawTsv[`../data/toes/${def.key}.tsv`] ?? 'id\n'
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.length)
    this.head = lines[0].split('\t')
    this.rows = lines.slice(1).map(l => {
      const v = l.split('\t')
      return Object.fromEntries(this.head.map((h, i) => [h, v[i] ?? ''])) as Row
    })
    this.fmt = structuredClone(rawFmt[`../data/toes/${def.key}.format.json`] ?? {})
    this.saved = this.tsv()
    this.savedFmt = JSON.stringify(this.fmt)
  }

  get key() { return this.def.key }
  get title() { return this.def.title }

  // Display order: the format's order, then any column it does not know yet
  get cols(): Col[] {
    const by = new Map(this.def.columns.map(c => [c.key, c]))
    const out: Col[] = []
    for (const k of this.fmt.order ?? []) { const c = by.get(k); if (c) { out.push(c); by.delete(k) } }
    for (const c of this.def.columns) if (by.has(c.key)) out.push(c)
    return out
  }

  width(c: Col) { return this.fmt.widths?.[c.key] ?? c.width }

  tsv(): string {
    const clean = (v: string | undefined) => String(v ?? '').replace(/[\t\r\n]+/g, ' ')
    return [this.head.join('\t'), ...this.rows.map(r => this.head.map(h => clean(r[h])).join('\t'))].join('\n') + '\n'
  }

  fmtJson(): string { return JSON.stringify(this.fmt, null, 2) + '\n' }
  get dirtyData() { return this.tsv() !== this.saved }
  get dirtyFmt() { return JSON.stringify(this.fmt) !== this.savedFmt }

  nextId(): string { return String(this.rows.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0) + 1) }

  byId(id: string) { return this.rows.find(r => r.id === id) }
}

export const sheets: Sheet[] = DEFS.map(d => new Sheet(d))
export const sheet = (key: string) => sheets.find(s => s.key === key)!

// --- values ---

export const num = (s: string | undefined) => (s === '' || s == null ? NaN : Number(s))

// Calculated columns are worked out from the stored ones every time they are
// read, never stored, so they cannot fall behind the numbers they come from
// HDI: the geometric mean of three indices, each held to 0..1: life expectancy
// over 20..85, literacy, and log GDP per capita over $100..$75,000. The user's
// own sheet formula (12 Dec 2026). scripts/toes.mjs holds the same arithmetic
// for the exports, so change both together.
export function hdiOf(gdp: number, pop: number, life: number, literacy: number): number {
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  const health = clamp((life - 20) / 65)
  const education = clamp(literacy / 100)
  const income = clamp((Math.log(gdp / pop) - Math.log(100)) / (Math.log(75000) - Math.log(100)))
  return Math.cbrt(health * education * income)
}

// Humboldt Index: ten measures, each turned into a score held to 0..1,
// weighted and summed to 0..100 (the user's formula, 12 Dec 2026). Log measures
// score (ln x - ln min) / (ln max - ln min), counts that can be zero use 1 + x;
// linear ones score x / max. Publications per faculty, budget per student and
// faculty per student come from the stored columns. The maximums sit a little
// above what Avium's best should reach, so the top lands around 75 to 85.
type Measure = [value: (r: Row) => number, scale: 'log' | 'log1' | 'linear', min: number, max: number, weight: number]
const HNI: Measure[] = [
  [r => num(r.publications), 'log', 1, 5000, 15],
  [r => num(r.publications) / num(r.faculty), 'linear', 0, 2, 15],
  [r => num(r.academicians), 'log1', 1, 151, 15],
  [r => num(r.doctorates), 'log1', 1, 601, 10],
  [r => num(r.budget) / num(r.enrolment), 'log', 5000, 500000, 10],
  [r => num(r.faculty) / num(r.enrolment), 'linear', 0, 0.2, 10],
  [r => num(r.endowment), 'log', 1e7, 5e10, 10],
  [r => num(r.library), 'log', 50000, 5000000, 5],
  [r => num(r.patents), 'log1', 1, 101, 5],
  [r => num(r.foreign), 'linear', 0, 25, 5],
]
export function hniOf(r: Row): number {
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  return HNI.reduce((t, [value, scale, min, max, weight]) => {
    const x = value(r)
    const score = scale === 'linear' ? x / max
      : scale === 'log1' ? (Math.log(1 + x) - Math.log(min)) / (Math.log(max) - Math.log(min))
      : (Math.log(x) - Math.log(min)) / (Math.log(max) - Math.log(min))
    return t + weight * clamp(score)
  }, 0)
}

// While dependencies are merged, a nation's row stands for its whole bloc, so
// its cities are the cities of every member. Set by the sheet around a render.
let mergeIds: Map<string, string[]> | null = null
export function setMergeIds(m: Map<string, string[]> | null) { mergeIds = m }

// Areas are measured off the map by scripts/areas.mjs, in km² under the nation's
// name: land without its lakes, and its share of the lakes and inland seas. A
// nation the map has not measured shows nothing.
function areaOf(from: Record<string, number>, r: Row): number {
  const ids = mergeIds?.get(r.id) ?? [r.id]
  return ids.reduce((t, id) => t + (from[sheet('nations').byId(id)?.name ?? ''] ?? NaN), 0)
}

export function computed(s: Sheet, c: Col, r: Row): number {
  if (c.compute === 'perCapita') return num(r.gdp) / num(r.population)
  if (c.compute === 'hdi') return hdiOf(num(r.gdp), num(r.population), num(r.life_expectancy), num(r.literacy))
  if (c.compute === 'hni') return hniOf(r)
  if (c.compute === 'totalArea') return areaOf(landAreas, r) + areaOf(waterAreas, r)
  if (c.compute === 'landArea') return areaOf(landAreas, r)
  if (c.compute === 'waterArea') return areaOf(waterAreas, r)
  if (c.compute === 'density') return num(r.population) / areaOf(landAreas, r)
  const cities = sheet('cities').rows
  const ids = mergeIds?.get(r.id) ?? [r.id]
  if (c.compute === 'cityCount') return cities.filter(x => ids.includes(x.nation)).length
  if (c.compute === 'urban') return cities.reduce((t, x) => t + (ids.includes(x.nation) ? num(x.population) || 0 : 0), 0)
  return NaN
}

// The nation a dependency answers to: the row that shares its Alpha-3 code and
// is not a colony. ELV is shared by Elvester and Noradia; Thule and New
// Celyddon belong to Elvester (user, 12 Dec 2026). A nation that is not a
// colony answers to nobody.
export function overlordOf(n: Row): Row | undefined {
  if (n.status !== 'Colony') return
  return sheet('nations').rows.find(r => r.alpha3 === n.alpha3 && r.status !== 'Colony' && (n.alpha3 !== 'ELV' || r.name === 'Elvester'))
}

// The nations sheet with every dependency folded into its overlord: population
// and GDP are summed, life expectancy and literacy are averaged by population,
// and HDI follows from those through the sheet's own formula. Everything else
// is the overlord's. Rows are copies; the sheet itself is never touched.
export function mergedNations(): { rows: Row[]; ids: Map<string, string[]> } {
  const all = sheet('nations').rows
  const deps = new Map<string, Row[]>()
  for (const n of all) {
    const lord = overlordOf(n)
    if (lord) deps.set(lord.id, [...(deps.get(lord.id) ?? []), n])
  }
  const ids = new Map<string, string[]>()
  const rows: Row[] = []
  for (const n of all) {
    if (n.status === 'Colony' && overlordOf(n)) continue
    const members = [n, ...(deps.get(n.id) ?? [])]
    ids.set(n.id, members.map(x => x.id))
    if (members.length === 1) { rows.push(n); continue }
    const sum = (k: string) => members.reduce((t, x) => t + (num(x[k]) || 0), 0)
    const weighted = (k: string) => {
      const have = members.filter(x => !isNaN(num(x[k])) && num(x.population) > 0)
      const w = have.reduce((t, x) => t + num(x.population), 0)
      return w ? have.reduce((t, x) => t + num(x[k]) * num(x.population), 0) / w : NaN
    }
    const life = weighted('life_expectancy'), lit = weighted('literacy')
    rows.push({
      ...n,
      population: String(sum('population')),
      gdp: String(sum('gdp')),
      life_expectancy: isNaN(life) ? '' : life.toFixed(1),
      literacy: isNaN(lit) ? '' : lit.toFixed(1),
    })
  }
  return { rows, ids }
}

export function colType(s: Sheet, c: Col): ColType | 'number' | 'money' | 'percent' {
  if (c.type === 'computed') return s.fmt.cols?.[c.key]?.type ?? c.format ?? 'number'
  if (c.type === 'number' || c.type === 'money' || c.type === 'percent') return s.fmt.cols?.[c.key]?.type ?? c.type
  return c.type
}

export function decimals(s: Sheet, c: Col): number {
  return s.fmt.cols?.[c.key]?.decimals ?? c.decimals ?? 0
}

export function isNumeric(s: Sheet, c: Col) {
  const t = colType(s, c)
  return t === 'number' || t === 'money' || t === 'percent'
}

// A cell's stored text, or for a column read through a link, the linked row's
export function cellOf(s: Sheet, c: Col, r: Row): string {
  if (!c.from) return r[c.key] ?? ''
  const link = s.def.columns.find(x => x.key === c.from)
  return (link?.sheet && sheet(link.sheet).byId(r[c.from])?.[c.key]) || ''
}

// The value a column sorts and filters on
export function sortValue(s: Sheet, c: Col, r: Row): number | string {
  if (c.from) return cellOf(s, c, r)
  if (c.type === 'computed') return computed(s, c, r)
  if (c.type === 'link') return linkName(c, r[c.key])
  // a cell that shows the column's word for none sorts as that, when it is a number
  if (isNumeric(s, c)) { const v = num(r[c.key]); return isNaN(v) && c.none && !isNaN(Number(c.none)) ? Number(c.none) : v }
  return r[c.key] ?? ''
}

export function linkName(c: Col, id: string | undefined): string {
  if (!c.sheet || !id) return ''
  const t = sheet(c.sheet).byId(id)
  return t ? t.name : c.free && !/^\d+$/.test(id) ? id : ''
}

export function formatNumber(v: number, type: string, dec: number, plain = false): string {
  if (!isFinite(v)) return ''
  const s = v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: !plain })
  return type === 'money' ? '$' + s : type === 'percent' ? s + '%' : s
}

// What a person typed into a number cell, as the plain value the TSV keeps:
// "160,210,000", "$9.7", "92.7%" all become digits. NaN means it was not a number.
export function parseNumber(text: string): number {
  const t = text.trim().replace(/[$,%\s]/g, '')
  if (t === '') return NaN
  return /^-?\d*\.?\d+(e-?\d+)?$/i.test(t) ? Number(t) : NaN
}

// --- pictures ---

const flagUrls = new Map<string, string>()
for (const [p, url] of Object.entries(import.meta.glob('../assets/flags/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>))
  flagUrls.set(p.slice(p.lastIndexOf('/') + 1, -5), url)

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const photoUrls = new Map<string, string>()
for (const [p, url] of Object.entries(import.meta.glob('../assets/city-cards/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>))
  photoUrls.set(fold(p.slice(p.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '')), url)

// A nation's own flag, or its overlord's: the row that shares its Alpha-3 code
// and is not a colony. ELV is shared by Elvester and Noradia; Thule and New
// Celyddon fly Elvester's (user, 12 Dec 2026), written here so that row order
// never decides it.
export function flagOf(nationId: string | undefined): string | undefined {
  if (!nationId) return
  const nations = sheet('nations').rows
  const n = nations.find(r => r.id === nationId)
  if (!n) return
  const own = flagUrls.get(talopediaSlug(n.name))
  if (own) return own
  const lord = nations.find(r => r.alpha3 === n.alpha3 && r.status !== 'Colony' && (n.alpha3 !== 'ELV' || r.name === 'Elvester'))
  return lord ? flagUrls.get(talopediaSlug(lord.name)) : undefined
}

// Where each photograph's skyline starts (scripts/thumbs.mjs), as a fraction of its height
const focusOf = new Map<string, { y: number; x: number }>()
for (const m of Object.values(import.meta.glob('../assets/city-focus.json', { eager: true, import: 'default' }) as Record<string, Record<string, { y: number; x: number }>>))
  for (const [k, v] of Object.entries(m)) focusOf.set(fold(k), v)
// background-position (percent) for a banner. Cover on a strip about 2.3:1 keeps 79% of a 16:9 frame's height,
// so the only choice is how much to trim off the top: the sky above the skyline, with a margin. Capped at 40% (8% of the frame):
// the detector reads the dense city, not a spire or a statue's head, and must not cut those off
export function bannerPos(name: string): string {
  const f = focusOf.get(fold(name))
  if (!f) return '50% 26%'
  return `50% ${Math.round(Math.min(40, Math.max(0, ((f.y - 0.03) / 0.21) * 100)))}%`
}
export function photoOf(name: string): string | undefined {
  return photoUrls.get(fold(name))
}

export { fold }
