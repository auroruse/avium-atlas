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
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs'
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

// Mountain ranges (src/assets/ranges/<name>.jpg, 19 Dec 2026): the Geography
// panel's banner at its 16:9 frame and the list row's strip, which the row shows
// as its ground at 5:1. Each is cut where sharp's attention strategy finds the
// most to look at (contrast, saturation, edges), so a ridge or a summit stays in
// the crop and a band of empty sky does not (the user: "automatically compute
// best banner crop"). Generated like the city crops, never committed.
// Peaks the same way (src/assets/peaks/<name>.jpg into peak-thumbs and
// peak-strips, hand crops in src/assets/peaks/crops.json), since 19 Dec 2026.
// The strip is cut to hold the ridge, not wherever attention lands: in the
// Parvateshwaras the busiest part of the picture is a hill town under the snow
// line, and the strip showed the town with no mountain in it (the user, 19 Dec
// 2026: "the Parvateshwaras crop doesnt even have the mountain"). The ridge is
// the row with the strongest step from calm above to busy below, both sides
// measured over a band (STEP_ABOVE, STEP_BELOW of the height), so a lone bright
// ring in the sky (Hyūga's eclipse) or scattered cloud (Caucasus) is not taken
// for it. The strip is placed with that row RIDGE_AT of the way down it. A
// picture with no clear step (RIDGE_MIN against the picture's mean, an aerial
// looking down) keeps the attention crop.
const RIDGE_AT = 0.22
const STEP_ABOVE = 0.12
const STEP_BELOW = 0.2
const RIDGE_MIN = 0.45
async function ridgeTop(file) {
  const { data, info } = await sharp(file).greyscale().resize(200, null).raw().toBuffer({ resolveWithObject: true })
  const w = info.width, h = info.height
  const e = new Array(h).fill(0)
  for (let y = 1; y < h; y++) {
    let t = 0
    for (let x = 1; x < w; x++) t += Math.abs(data[y * w + x] - data[y * w + x - 1]) + Math.abs(data[y * w + x] - data[(y - 1) * w + x])
    e[y] = t / w
  }
  e[0] = e[1]
  const cum = [0]
  for (let y = 0; y < h; y++) cum.push(cum[y] + e[y])
  const avg = (a, b) => (cum[b] - cum[a]) / Math.max(1, b - a)
  const mean = avg(0, h)
  const up = Math.max(2, Math.round(h * STEP_ABOVE)), down = Math.max(2, Math.round(h * STEP_BELOW))
  let best = -Infinity, at = -1
  for (let y = Math.max(up, Math.round(h * 0.06)); y < Math.min(h - down, Math.round(h * 0.75)); y++) {
    const step = avg(y, y + down) - avg(y - up, y)
    if (step > best) { best = step; at = y }
  }
  return at >= 0 && best > mean * RIDGE_MIN ? at / h : null
}
// Pictures the ridge crop misses are placed by hand in <folder>/crops.json:
// the strip's centre as a fraction of the picture's height
// A hand crop is a number (the strip's centre) or { strip, banner }
const handOf = (crops, from, key) => {
  const v = crops[basename(from, extname(from))]
  return typeof v === 'number' ? (key === 'strip' ? v : undefined) : v?.[key]
}
// The small 3:1 banner a peak's panel shows for its range (and a range's for its
// own, later): taken with its centre BANNER_AT down the picture, which keeps the
// sky and the summits and leaves the foreground (the user, 19 Dec 2026: "Hyuga
// missed the eclipse and Parvateshwaras missed the actual mountain"; the 16:9
// banner shown at 3:1 had kept the middle)
// A peak's picture is framed on the summit, lower than a range's ridge and sky:
// at 0.35 Mount Sōten's card had the halo and only the top of the mountain ("Mount
// Soten doesnt even have a lot of the mountain. Though the halo should be kept
// visible", 19 Dec 2026); at 0.5 it holds both, as it does the other two
const BANNER_AT = { range: 0.35, peak: 0.5 }
async function bannerCrop(from, w, h, crops, kind) {
  const meta = await sharp(from).metadata()
  const at = handOf(crops, from, 'banner') ?? BANNER_AT[kind]
  const ch = Math.min(meta.height, Math.round((meta.width * h) / w))
  const cw = ch < Math.round((meta.width * h) / w) ? Math.round((ch * w) / h) : meta.width
  const y0 = Math.max(0, Math.min(meta.height - ch, Math.round(at * meta.height - ch / 2)))
  return sharp(from).extract({ left: Math.round((meta.width - cw) / 2), top: y0, width: cw, height: ch }).resize(w, h)
}
async function stripCrop(from, w, h, crops) {
  const meta = await sharp(from).metadata()
  const hand = handOf(crops, from, 'strip')
  if (typeof hand === 'number') {
    const ch = Math.round((meta.width * h) / w)
    const y0 = Math.max(0, Math.min(meta.height - ch, Math.round(hand * meta.height - ch / 2)))
    return sharp(from).extract({ left: 0, top: y0, width: meta.width, height: ch }).resize(w, h)
  }
  const top = await ridgeTop(from)
  if (top == null || meta.width / meta.height > w / h) {
    return sharp(from).resize(w, h, { fit: 'cover', position: sharp.strategy.attention })
  }
  const ch = Math.round((meta.width * h) / w)
  const y0 = Math.max(0, Math.min(meta.height - ch, Math.round(top * meta.height - RIDGE_AT * ch)))
  return sharp(from).extract({ left: 0, top: y0, width: meta.width, height: ch }).resize(w, h)
}
// One kind of mountain picture: <kind>s/ into <kind>-thumbs/ (banner) and <kind>-strips/ (row)
async function mountainCrops(kind) {
  const src = join(root, 'src', 'assets', kind + 's')
  const sets = [
    { dir: join(root, 'src', 'assets', kind + '-thumbs'), w: W, h: H, q: QUALITY, strip: false },
    { dir: join(root, 'src', 'assets', kind + '-strips'), w: 800, h: 160, q: 74, strip: true },
    { dir: join(root, 'src', 'assets', kind + '-banners'), w: 900, h: 300, q: 78, banner: true },
  ]
  const cropsPath = join(src, 'crops.json')
  const crops = existsSync(cropsPath) ? JSON.parse(readFileSync(cropsPath, 'utf8')) : {}
  const log = []
  const files = existsSync(src) ? readdirSync(src).filter(f => /\.(png|jpe?g|webp)$/i.test(f)) : []
  const wanted = new Set(files.map(f => basename(f, extname(f)) + '.jpg'))
  let built = 0
  for (const { dir, w, h, q, strip, banner } of sets) {
    mkdirSync(dir, { recursive: true })
    for (const f of files) {
      const from = join(src, f)
      const to = join(dir, basename(f, extname(f)) + '.jpg')
      const handNewer = (strip || banner) && existsSync(cropsPath) && existsSync(to) && statSync(cropsPath).mtimeMs > statSync(to).mtimeMs
      if (existsSync(to) && statSync(to).mtimeMs >= statSync(from).mtimeMs && !handNewer) continue
      const img = strip ? await stripCrop(from, w, h, crops) : banner ? await bannerCrop(from, w, h, crops, kind) : sharp(from).resize(w, h, { fit: 'cover', position: sharp.strategy.attention })
      await img.jpeg({ quality: q, mozjpeg: true }).toFile(to)
      if (strip) log.push(`${basename(f, extname(f))}: ${handOf(crops, from, 'strip') != null ? 'by hand' : (await ridgeTop(from)) == null ? 'attention' : 'ridge'}`)
      built++
    }
    // Stale crops go only after the new ones are written: the dev server reloads
    // the page as the folder changes, and a crop deleted before its replacement
    // existed left the page importing a file that was gone (a renamed picture,
    // 19 Dec 2026)
    for (const f of readdirSync(dir)) if (!wanted.has(f)) rmSync(join(dir, f), { recursive: true })
  }
  console.log(`${files.length} ${kind} pictures (${built} crops rebuilt)${log.length ? ': ' + log.join(', ') : ''}`)
}
await mountainCrops('range')
await mountainCrops('peak')
