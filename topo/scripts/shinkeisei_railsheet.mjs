// preview of the railways (src/data/shinkeisei-rails.json): OUT key|political|satellite SCALE x0 y0 x1 y1 [lit line key]
//   key: every line in its own colour with a legend; political, satellite: as the app would draw it, one line lit
import sharp from '../../node_modules/sharp/lib/index.js'
import fs from 'fs'
const A = new URL('../../', import.meta.url).pathname
const [out, mode] = process.argv.slice(2), [s, x0, y0, x1, y1] = process.argv.slice(4, 9).map(Number), lit = process.argv[9]
const read = f => JSON.parse(fs.readFileSync(A + f, 'utf8'))
const { lines } = read('src/data/shinkeisei-rails.json'), wards = read('src/data/shinkeisei-wards.json'), marks = read('src/data/landmarks.json'), R = read('src/data/shinkeisei-roads.json')
const W = Math.round((x1 - x0) * s), H = Math.round((y1 - y0) * s), key = mode === 'key', sat = mode === 'satellite'
const X = v => ((v - x0) * s).toFixed(1), Y = v => ((v - y0) * s).toFixed(1)
const path = p => { let d = ''; for (let i = 0; i < p.length; i += 2) d += (i ? 'L' : 'M') + X(p[i]) + ' ' + Y(p[i + 1]); return d }
const esc = t => t.replace(/&/g, '&amp;').replace(/'/g, '&#39;')
const st = (d, c, w, o = 1, dash = '', cap = 'round') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}" ${dash && `stroke-dasharray="${dash}"`} stroke-linecap="${cap}" stroke-linejoin="round"/>`
const u = key ? 1 : 1.5 // the closer sheets are drawn for a 2x screen
const T = { key: { ink: '#4a443e', halo: '#f6f3ec', bound: '#8670c2' }, political: { ink: '#ffffff', halo: '#5c1226', bound: '#efe6ff' }, satellite: { ink: '#e8eef2', halo: '#0e1412', bound: '#cbbcff' } }[mode]
let g = ''
for (const b of wards.borders) g += b.a === 0 ? st(path(b.p), T.bound, 1.6 * u, 0.8) : b.a > 0 ? st(path(b.p), T.bound, 0.7 * u, key ? 0.4 : 0.4, `${4.5 * u} ${3.5 * u}`) : ''
if (!key) { // the roads, quiet, so the railways are judged beside them
  for (const [c, w, o] of [[2, 0.7, 0.28], [1, 1.1, 0.42], [0, 1.6, 0.5]]) g += st(R.roads.filter(r => r.c === c).map(r => path(r.p)).join(''), '#ffffff', w * u, o)
}
const ticks = (p, gap, len, c, w) => { // cross ticks along a line
  let d = '', left = gap / 2
  for (let i = 2; i < p.length; i += 2) {
    const ax = (p[i - 2] - x0) * s, ay = (p[i - 1] - y0) * s, bx = (p[i] - x0) * s, by = (p[i + 1] - y0) * s, L = Math.hypot(bx - ax, by - ay); let t = left
    while (t < L) { const f = t / L, x = ax + (bx - ax) * f, y = ay + (by - ay) * f, nx = -(by - ay) / L * len, ny = (bx - ax) / L * len; d += `M${(x - nx).toFixed(1)} ${(y - ny).toFixed(1)}L${(x + nx).toFixed(1)} ${(y + ny).toFixed(1)}`; t += gap }
    left = t - L
  }
  return st(d, c, w, 1, '', 'butt')
}
const draw = l => {
  const d = path(l.p), k = l.kind
  if (key) {
    if (k === 'subway') return st(d, '#fff', 4.2, 0.9) + st(d, l.c, 2.6, 1, '7 4.5', 'butt')
    if (k === 'funicular' || k === 'freight') return st(d, '#5a5148', 1.6) + ticks(l.p, 7, 3.2, '#5a5148', 1.4)
    if (k === 'private') return st(d, '#fff', 4.4, 0.9) + st(d, l.c, 2.2) + ticks(l.p, 11, 4, l.c, 1.6)
    return st(d, '#fff', 6.2, 0.9) + st(d, l.c, 4)
  }
  if (l.k === lit) return st(d, sat ? '#0e1412' : '#3a0c18', 6.4 * u, 0.55) + st(d, l.c, 3.8 * u)
  // dark where every road is pale: a black bed with a light edge, striped or cross-ticked as on the drawn maps
  if (sat) return k === 'subway' ? '' : k === 'state' ? st(d, '#e9e4d4', 4 * u, 0.6) + st(d, '#0b0d0e', 3 * u) + st(d, '#f4efe0', 1.3 * u, 0.95, `${6 * u} ${8 * u}`, 'butt')
    : st(d, '#e9e4d4', 2.5 * u, 0.5) + st(d, '#0b0d0e', 1.6 * u) + ticks(l.p, 8 * u, 3 * u, '#0b0d0e', 1.4 * u)
  if (k === 'subway') return st(d, '#ffe9ee', 1.5 * u, 0.75, `${5 * u} ${3.5 * u}`, 'butt')
  if (k === 'state') return st(d, '#2a1016', 3.4 * u, 0.95) + st(d, '#fff', 2.1 * u, 1, `${8 * u} ${8 * u}`, 'butt')
  return st(d, '#2a1016', 1.3 * u, 0.95) + ticks(l.p, 9 * u, 2.6 * u, '#2a1016', 1.1 * u)
}
const order = { subway: 0, freight: 1, funicular: 1, private: 2, state: 3 }
for (const l of [...lines].sort((a, b) => (a.k === lit) - (b.k === lit) || order[a.kind] - order[b.kind])) g += draw(l)
// stops: placed stations named and ringed, the others dots; a name goes in where it touches nothing named before
const boxes = [], seen = new Map()
const text = (t, x, y, size, weight, always) => {
  const w = t.length * size * 0.56, spots = [[9, 4], [-9 - w, 4], [-w / 2, -10], [-w / 2, 10 + size], ...(always ? [[-w - 4, -12], [6, -12], [-w / 2, -24], [6, 12 + size], [-w - 4, 12 + size], [-w / 2, -40]] : [])]
  for (const [dx, dy] of spots) {
    const b = [x + dx - 1, y + dy - size, x + dx + w + 1, y + dy + 3]
    if (boxes.some(q => q[0] < b[2] && b[0] < q[2] && q[1] < b[3] && b[1] < q[3])) continue
    boxes.push(b); return `<text x="${(x + dx).toFixed(1)}" y="${(y + dy).toFixed(1)}" font-family="SF Pro Text, Helvetica Neue, Arial" font-size="${size}" font-weight="${weight}" fill="${T.ink}" stroke="${T.halo}" stroke-width="${size / 3.6}" stroke-opacity="0.85" paint-order="stroke" stroke-linejoin="round">${esc(t)}</text>`
  }
  return ''
}
if (key) boxes.push([0, 0, 392, 470])
for (const l of lines) for (const q of l.stops) {
  if (sat && l.kind === 'subway') continue
  const e = seen.get(q.n); if (e) { e.at.push(q); e.c = '#fff' } else seen.set(q.n, { n: q.n, placed: q.placed, at: [q], kind: l.kind })
}
const inside = q => q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1
let dots = '', names = ''
for (const e of seen.values()) for (const q of e.at.filter(inside)) { const r = (e.placed ? 6 : 3) * u; boxes.push([+X(q.x) - r, +Y(q.y) - r, +X(q.x) + r, +Y(q.y) + r]) }
for (const e of [...seen.values()].sort((a, b) => b.placed - a.placed || b.at.length - a.at.length)) {
  const r = (e.placed ? 5 : 2.9) * u
  for (const q of e.at.filter((q, i) => e.at.findIndex(o => Math.hypot(o.x - q.x, o.y - q.y) * s < 7) === i || i === 0).filter(inside)) dots += `<circle cx="${X(q.x)}" cy="${Y(q.y)}" r="${r}" fill="#fff" stroke="#221c1a" stroke-width="${(e.placed ? 2 : 1.3) * u}"/>`
  const q = e.at[0]; if (inside(q)) names += text(e.n, +X(q.x), +Y(q.y), (e.placed ? 12.5 : 10) * u, e.placed ? 700 : 500, e.placed)
}
for (const m of marks.filter(m => ['Palace of the Solar Halo', "Konohanasakuya Goshin'en", 'IzuArena', 'Spartak Coliseum', 'Arena Tsukumo', 'Dai-Nichirin Meidō-kan Shrine', 'Shinkeisei Harbor'].includes(m.name) && inside(m))) {
  const x = +X(m.x), y = +Y(m.y), a = 4.5 * u; dots += `<rect x="${x - a}" y="${y - a}" width="${2 * a}" height="${2 * a}" transform="rotate(45 ${x} ${y})" fill="#e2b64a" stroke="#221c1a" stroke-width="${1.2 * u}"/>`; names += text(m.name, x + 2, y, 10.5 * u, 600)
}
let legend = ''
if (key) {
  legend = `<rect x="16" y="16" width="360" height="446" rx="10" fill="#fbf9f4" fill-opacity="0.96" stroke="#cfc7b8"/>`
  let y = 40; const head = t => { legend += `<text x="32" y="${y}" font-family="SF Pro Text, Helvetica Neue, Arial" font-size="13" font-weight="700" fill="#4a443e">${t}</text>`; y += 21 }
  const km = l => { let t = 0; for (let i = 2; i < l.p.length; i += 2) t += Math.hypot(l.p[i] - l.p[i - 2], l.p[i + 1] - l.p[i - 1]); return Math.round(t * 2.357) }
  for (const [kind, title] of [['state', 'State'], ['private', 'Private'], ['subway', 'Subway'], ['other', 'Funicular and Freight']]) {
    head(title); const L = lines.filter(l => (kind === 'other' ? ['funicular', 'freight'].includes(l.kind) : l.kind === kind) && !l.k.endsWith('-b'))
    L.forEach((l, i) => { const x = 32 + (i % 2) * 172, yy = y + Math.floor(i / 2) * 20, c = kind === 'other' ? '#5a5148' : l.c
      legend += `<path d="M${x} ${yy - 4}h24" stroke="${c}" stroke-width="${kind === 'state' ? 4.5 : 2.6}" ${kind === 'subway' ? 'stroke-dasharray="7 4"' : ''}/>` + (kind === 'private' ? `<path d="M${x + 6} ${yy - 8}v8M${x + 17} ${yy - 8}v8" stroke="${c}" stroke-width="1.6"/>` : '')
      legend += `<text x="${x + 31}" y="${yy}" font-family="SF Pro Text, Helvetica Neue, Arial" font-size="12" fill="#4a443e">${l.name.replace(' Funicular', '')}, ${km(l) + (l.k === 'sakitama' ? km(lines.find(q => q.k === 'sakitama-b')) : 0)} km</text>` })
    y += Math.ceil(L.length / 2) * 20 + 13
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${g}${dots}${names}${legend}</svg>`
const cut = k => ({ left: Math.round((x0 - 2340) * k), top: Math.round((y0 - 635) * k), width: Math.round((x1 - x0) * k), height: Math.round((y1 - y0) * k) })
let base
if (sat) base = sharp(A + 'src/assets/shinkeisei-satellite.webp').extract(cut(32)).resize(W, H).flatten({ background: '#1d3a52' })
else {
  const { data } = await sharp(A + 'topo/work/shinkeisei_mask40.png').extract(cut(40)).resize(W, H).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const [sea, out_, city] = key ? [[178, 205, 219], [222, 217, 205], [242, 238, 228]] : [[139, 178, 201], [172, 44, 78], [189, 48, 85]], b = Buffer.alloc(W * H * 3)
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) { const l = data[i * 3] / 255, m = data[i * 3 + 1] / 255, v = data[i * 3 + 2] / 255 * 0.55 * l, land = out_[c] * (1 - m) + city[c] * m, q = sea[c] * (1 - l) + land * l; b[i * 3 + c] = q * (1 - v) + sea[c] * v }
  base = sharp(b, { raw: { width: W, height: H, channels: 3 } })
}
await sharp(await base.png().toBuffer()).composite([{ input: Buffer.from(svg) }]).png().toFile(out)
console.log('wrote', out, W, H)
