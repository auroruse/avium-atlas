// TOES, the Talonian Office of Enumeration and Statistics: the spreadsheet half of
// the Atlas. Its sheets live in src/data/toes/, one TSV per sheet, written by the
// Atlas itself:
//
//   sheets.json   which sheets exist, their columns and types, the dropdown presets
//   <sheet>.tsv   the rows: a permanent id first, then plain values (160210000,
//                 never "160,210,000"); calculated columns are not stored
//   places.json   (one level up, in src/data) where each city stands, by city id
//
// Everything else that used to be the data is now written from these, by
// writeExports below, on every save:
//
//   nations.tsv, cities.tsv   the old sheet exports, byte for byte the format the
//                             Talopedia, the Anthology and the season preview read
//   cities.json               what the map draws and the engine's books read
//   coordinates.tsv           every placed city and label with its position
//
// nations.tsv is also the one list of Avium nations for the other apps (user, 18 Dec
// 2026): its last three columns are the nation's Talopedia page address (SLUG, empty
// for a colony with no page), ADJECTIVE and the Talopedia's FLAG path. They are stored
// in toes/nations.tsv but are not TOES columns yet.
//
// So none of those four is ever edited by hand. Edit in TOES, or here.
//
// No shebang: vite.config.ts imports this for the Save route.
import { readFileSync, writeFileSync, renameSync, existsSync } from 'fs'
import { join, resolve } from 'path'
import { writeCoords } from './coords.mjs'

export const DATA = resolve(import.meta.dirname, '..', 'src', 'data')

export function parseTsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => l.length)
  const head = lines[0].split('\t')
  return lines.slice(1).map(l => {
    const v = l.split('\t')
    return Object.fromEntries(head.map((h, i) => [h, v[i] ?? '']))
  })
}

export function toTsv(head, rows) {
  const clean = v => String(v ?? '').replace(/[\t\r\n]+/g, ' ')
  return [head.join('\t'), ...rows.map(r => head.map(h => clean(r[h])).join('\t'))].join('\n') + '\n'
}

// Written beside the target and renamed over it, so a crash mid-write never
// leaves half a file where the data was
export function writeSafe(path, text) {
  writeFileSync(path + '.tmp', text)
  if (readFileSync(path + '.tmp', 'utf8') !== text) throw new Error(`could not verify ${path}`)
  renameSync(path + '.tmp', path)
}

export function readSheet(dir, key) {
  return parseTsv(readFileSync(join(dir, 'toes', `${key}.tsv`), 'utf8'))
}

export function readPlaces(dir) {
  const p = join(dir, 'places.json')
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : []
}

// One city a line: the file is diffed far more often than it is read
export function placesJson(places) {
  return '[\n' + places.map(p => '  ' + JSON.stringify(p)).join(',\n') + '\n]\n'
}

const n = s => (s === '' || s == null ? NaN : Number(s))

// HDI is calculated, never stored: the same arithmetic as hdiOf in src/toes/model.ts
function hdiOf(gdp, pop, life, literacy) {
  const clamp = x => Math.min(1, Math.max(0, x))
  const health = clamp((life - 20) / 65)
  const education = clamp(literacy / 100)
  const income = clamp((Math.log(gdp / pop) - Math.log(100)) / (Math.log(75000) - Math.log(100)))
  return Math.cbrt(health * education * income)
}
const hdiText = r => {
  const v = hdiOf(n(r.gdp), n(r.population), n(r.life_expectancy), n(r.literacy))
  return isNaN(v) ? '' : v.toFixed(3)
}
const thousands = v => (isNaN(v) ? '' : Math.round(v).toLocaleString('en-US'))

export function writeExports(dir = DATA) {
  const nations = readSheet(dir, 'nations')
  const cities = readSheet(dir, 'cities')
  const nationName = new Map(nations.map(r => [r.id, r.name]))
  const at = new Map(readPlaces(dir).map(p => [String(p.id), p]))

  // The old exports were CRLF with no newline at the end, and kept that way:
  // every reader of them was written against it
  const crlf = (head, rows) => [head.join('\t'), ...rows.map(r => r.join('\t'))].join('\r\n')

  writeSafe(join(dir, 'nations.tsv'), crlf(
    ['COMMON NAME', 'OFFICIAL NAME', 'POPULATION', 'GDP PPP ($)', 'REAL GDP P/C ($)', 'LIFE EXPECTANCY',
      'LITERACY RATE', 'HDI', 'CAPITAL', 'ALPHA-3 CODE', 'STATUS', 'EXPANSION POINTS', 'CONTINENT',
      'SLUG', 'ADJECTIVE', 'FLAG'],
    nations.map(r => [
      r.name, r.official, thousands(n(r.population)), thousands(n(r.gdp)),
      thousands(n(r.gdp) / n(r.population)), r.life_expectancy, r.literacy === '' ? '' : r.literacy + '%',
      hdiText(r), r.capital, r.alpha3, r.status, r.expansion_points, r.continent,
      r.slug, r.adjective, r.flag,
    ])
  ))

  writeSafe(join(dir, 'cities.tsv'), crlf(
    ['CITY', 'NATION', 'POPULATION', 'GRDP PPP ($)', 'REAL GRDP P/C ($)', 'NATIVE SCRIPT', 'STAT DONOR', 'ALPHA-3 CODE'],
    cities.map(r => [
      r.name, nationName.get(r.nation) ?? '', thousands(n(r.population)), thousands(n(r.gdp)),
      thousands(n(r.gdp) / n(r.population)), r.native_script, r.stat_donor, r.alpha3,
    ])
  ))

  // The sheet's two ways of writing "there isn't one" are the empty string here,
  // so the map never renders a city modelled on the letters N slash A
  const none = s => (s === '-' || s === 'N/A' ? '' : s)
  const json = cities.map(r => {
    const p = at.get(r.id)
    return {
      id: Number(r.id),
      name: r.name,
      nation: nationName.get(r.nation) ?? '',
      population: n(r.population) || 0,
      gdp: n(r.gdp) || 0,
      gdpPerCapita: Math.round(n(r.gdp) / n(r.population)) || 0,
      nativeScript: none(r.native_script),
      irlParallel: none(r.stat_donor),
      alpha3: r.alpha3,
      x: p ? p.x : null,
      y: p ? p.y : null,
    }
  })
  writeSafe(join(dir, 'cities.json'), JSON.stringify(json, null, 2) + '\n')

  writeCoords(dir)
  return { nations: nations.length, cities: cities.length, placed: json.filter(c => c.x != null).length }
}

if (process.argv[1] === import.meta.filename) {
  const r = writeExports()
  console.log(`exports written: ${r.nations} nations, ${r.cities} cities (${r.placed} placed)`)
}
