#!/usr/bin/env node
// Panel-sized crops of the city photographs.
//
// The originals are 4-5MB each and the panel shows them in a 380px 16:9 frame,
// so opening any city pulled a full-resolution photograph down to fill a strip
// the size of a postcard. Only the full view needs the original now, and that is
// a click away rather than on every panel open.
//
// Generated, never committed: the deploy workflow runs `npm run build`, which
// runs this first, so the only city image in git is the one you maintain.
import sharp from 'sharp'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
import { basename, extname, join, resolve } from 'path'

const root = resolve(import.meta.dirname, '..')
const srcDir = join(root, 'src', 'assets', 'cities')
const outDir = join(root, 'src', 'assets', 'city-thumbs')
// A second, smaller set for Explore: the cards on the map are 120px wide and the
// gallery's tiles about 170, so 480px covers both at 2x for a fifth of the bytes.
const cardDir = join(root, 'src', 'assets', 'city-cards')

// Cropped to the frame's own ratio, so object-fit: cover has nothing left to
// throw away and no pixel in the file goes unused. 1000px covers the widest the
// frame gets (402px on a phone) at 2x and leaves room over.
const W = 1000
const H = Math.round((W * 9) / 16)
const QUALITY = 78

const IMAGE = /\.(png|jpe?g)$/i

const SETS = [
  { dir: outDir, w: W, h: H, q: QUALITY },
  { dir: cardDir, w: 480, h: 270, q: 72 },
]

const sources = readdirSync(srcDir).filter(f => IMAGE.test(f))
const wanted = new Set(sources.map(f => basename(f, extname(f)) + '.jpg'))

// A city whose photograph was removed or renamed would otherwise keep its old
// crop forever, and the panel would go on showing it
for (const { dir } of SETS) {
  mkdirSync(dir, { recursive: true })
  for (const f of readdirSync(dir)) {
    if (!wanted.has(f)) rmSync(join(dir, f), { recursive: true })
  }
}

// Two files for one city collapse to one crop, and the panel and the full view
// resolve the name through separate orderings — so they can disagree about which
// photograph that city has. Worth saying out loud rather than silently keeping
// whichever sorted last.
const byName = new Map()
for (const f of sources) {
  const k = basename(f, extname(f))
  byName.set(k, [...(byName.get(k) ?? []), f])
}
for (const [name, files] of byName) {
  if (files.length > 1) console.warn(`  ! ${name} has ${files.length} images: ${files.join(', ')}`)
}

let built = 0
let bytes = 0

for (const f of sources) {
  const from = join(srcDir, f)
  for (const { dir, w, h, q } of SETS) {
    const to = join(dir, basename(f, extname(f)) + '.jpg')
    // Rebuild only what changed: a full pass over 24 photographs is slow enough
    // to notice on every dev server start
    if (!existsSync(to) || statSync(to).mtimeMs < statSync(from).mtimeMs) {
      await sharp(from)
        .resize(w, h, { fit: 'cover', position: 'centre' })
        .jpeg({ quality: q, mozjpeg: true })
        .toFile(to)
      built++
    }
    if (dir === outDir) bytes += statSync(to).size
  }
}

const avg = sources.length ? bytes / sources.length / 1024 : 0
console.log(
  `${sources.length} city thumbs at ${W}x${H} (${built} rebuilt) — ` +
    `${avg.toFixed(0)}KB average, ${(bytes / 1024 / 1024).toFixed(1)}MB total`
)

// Where the skyline starts in each photograph, for the TOES banner strip, which
// shows only a band of the frame. Per row, the mean gradient of a small greyscale
// copy; sky is flat, a built-up area is not, so the skyline's top is the first
// row (below the top tenth) whose energy passes half the mean of the lower half.
// Written as a fraction of the frame's height, 0 at the top.
const focus = {}
for (const f of sources) {
  const name = basename(f, extname(f))
  const { data, info } = await sharp(join(cardDir, name + '.jpg')).greyscale().resize(120, 68, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true })
  const w = info.width, h = info.height
  const e = new Array(h).fill(0)
  for (let y = 1; y < h; y++) {
    let t = 0
    for (let x = 1; x < w; x++) t += Math.abs(data[y * w + x] - data[y * w + x - 1]) + Math.abs(data[y * w + x] - data[(y - 1) * w + x])
    e[y] = t / w
  }
  const sm = e.map((_, y) => (e[Math.max(0, y - 1)] + e[y] + e[Math.min(h - 1, y + 1)]) / 3)
  const lower = sm.slice(h >> 1).reduce((a, b) => a + b, 0) / (h - (h >> 1))
  let top = Math.floor(h * 0.1)
  while (top < h * 0.7 && sm[top] < lower * 0.5) top++
  // and where along it the skyline is densest: the centre of the edge energy in
  // the band below that line, squared so a cluster of towers outweighs scatter
  const col = new Array(w).fill(0)
  for (let y = top; y < Math.min(h, top + Math.round(h * 0.35)); y++)
    for (let x = 1; x < w; x++) col[x] += Math.abs(data[y * w + x] - data[y * w + x - 1]) + Math.abs(data[y * w + x] - data[(y - 1) * w + x])
  const cs = col.map((_, x) => (col[Math.max(0, x - 3)] + col[x] + col[Math.min(w - 1, x + 3)]) / 3)
  const mean = cs.reduce((a, b) => a + b, 0) / w
  let sw = 0, sx = 0
  cs.forEach((v, x) => { const k = Math.max(0, v - mean) ** 2; sw += k; sx += k * x })
  focus[name] = { y: +(top / h).toFixed(3), x: +((sw ? sx / sw : w / 2) / w).toFixed(3) }
}
writeFileSync(join(root, 'src', 'assets', 'city-focus.json'), JSON.stringify(focus))
