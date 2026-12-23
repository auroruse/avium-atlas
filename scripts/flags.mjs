#!/usr/bin/env node
// Writes src/assets/flags/<nation>.webp: every nation's flag, at most 1200px
// wide. A nation's panel washes it in behind the name and opens it whole when
// that is clicked, so one file serves both and has to be large enough for the
// second.
//
// The flags are the Talopedia's (../the-talopedia/public/assets/flags), found by
// the nation's name as the Talopedia spells its files. Run this again when the
// Talopedia gains or changes one:  node scripts/flags.mjs
//
// A nation with no flag of its own gets no file. Its panel shows its overlord's
// instead (flagFor in src/main.ts), so a colony follows whatever its overlord
// flies without a copy to fall out of step.
import sharp from 'sharp'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'fs'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TALOPEDIA = resolve(root, '../the-talopedia/public/assets/flags')
const OUT = join(root, 'src/assets/flags')
const WIDTH = 1200

// As talopediaUrl in src/data/talopedia.ts: no diacritics, lower case, hyphens
const slug = name =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

// Where the Talopedia's file is not the map's name for the nation
const ALIAS = {
  'e-s-u': 'esu',
  'baudelaire-islands': 'bonparterre-islands',
}

// The flag without see-through margins: a file with empty space down its sides
// (Axerfreditenshin's, 22 Dec 2026) would leave the banner empty there too. Two
// pixels more come off a side that was cut, for the drawing's own ragged edge.
async function trimmed(src) {
  const { data, info: { width: w, height: h } } = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let x0 = w, x1 = -1, y0 = h, y1 = -1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] < 128) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  // a pixel or two is a soft edge, not a margin
  const cut = gap => (gap > 2 ? gap + 2 : 0)
  const left = cut(x0), top = cut(y0), right = cut(w - 1 - x1), bottom = cut(h - 1 - y1)
  if (x1 < 0 || !(left || top || right || bottom)) return sharp(src)
  return sharp(src).extract({ left, top, width: w - left - right, height: h - top - bottom })
}

// node scripts/flags.mjs <nation's file name> redoes that one alone
const only = process.argv[2]
const lines = readFileSync(join(root, 'src/data/nations.tsv'), 'utf8').trim().split('\n')
const nameCol = lines[0].split('\t').map(s => s.trim()).indexOf('COMMON NAME')
const names = lines.slice(1).map(l => l.split('\t')[nameCol].trim()).filter(Boolean)
const have = new Map(readdirSync(TALOPEDIA).filter(f => /\.(png|jpe?g)$/i.test(f)).map(f => [f.replace(/\.[^.]+$/, ''), f]))

if (!only) rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const none = []
for (const name of names) {
  const s = slug(name)
  if (only && s !== only) continue
  const tal = have.get(ALIAS[s] ?? s)
  // a flag the Talopedia has not got yet is kept here in scripts/flags/
  const own = join(root, 'scripts/flags', s + '.png')
  const src = tal ? join(TALOPEDIA, tal) : existsSync(own) ? own : null
  if (!src) {
    none.push(name)
    continue
  }
  await (await trimmed(src)).resize({ width: WIDTH, withoutEnlargement: true }).webp({ quality: 90, effort: 6 }).toFile(join(OUT, s + '.webp'))
}
if (only) console.log(`flags: ${only}`)
else console.log(`flags: ${names.length - none.length} of ${names.length} nations`)
if (!only) console.log(`  none of their own (${none.length}): ${none.join(', ')}`)
