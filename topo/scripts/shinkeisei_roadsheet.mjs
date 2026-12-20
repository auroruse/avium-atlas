// preview: roads (and ward lines) over the Satellite window (topo/work/shinkeisei_satellite_window.png, 4 px per px), whole city or a crop
import sharp from '/Users/zli/Documents/NICHIRIN/programs/avium-atlas/node_modules/sharp/lib/index.js'
import fs from 'fs'
const A = '/Users/zli/Documents/NICHIRIN/programs/avium-atlas/'
const [out, s, x0, y0, x1, y1] = [process.argv[2], +process.argv[3], ...process.argv.slice(4).map(Number)]
const X0 = 2340, Y0 = 635
const file = JSON.parse(fs.readFileSync(A + 'src/data/shinkeisei-roads.json'))
const roads = file.roads, streets = file.streets ?? []
const wards = JSON.parse(fs.readFileSync(A + 'src/data/shinkeisei-wards.json'))
const W = Math.round((x1 - x0) * s), H = Math.round((y1 - y0) * s)
const X = v => ((v - x0) * s).toFixed(1), Y = v => ((v - y0) * s).toFixed(1)
const path = p => { let d = ''; for (let i = 0; i < p.length; i += 2) d += (i ? 'L' : 'M') + X(p[i]) + ' ' + Y(p[i + 1]); return d }
const segs = q => { let d = ''; for (let i = 0; i < q.length; i += 4) d += 'M' + X(q[i]) + ' ' + Y(q[i + 1]) + 'L' + X(q[i + 2]) + ' ' + Y(q[i + 3]); return d }
const z = Math.max(0.55, Math.min(1.4, s / 32)) // 1 at zoom 10
// class: [fill, opacity, width, casing]
const STYLE = { 0: ['#f7c948', 0.95, 2.6, 4.2], 1: ['#ffffff', 0.9, 1.7, 3.0], 2: ['#ffffff', 0.62, 1.0, 0], 3: ['#ffffff', 0.32, 0.6, 0], 4: ['#ffffff', 0.3, 0.6, 0] }
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`
const stroke = (d, c, cas) => `<path d="${d}" fill="none" stroke="${cas ? '#2b2b26' : STYLE[c][0]}" stroke-opacity="${cas ? 0.5 : STYLE[c][1]}" stroke-width="${((cas ? STYLE[c][3] : STYLE[c][2]) * z).toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"/>`
for (const c of [4, 3, 2]) for (const st of streets.filter(t => t.c === c)) svg += stroke(st.s ? segs(st.s) : st.l.map(path).join(''), c, false)
svg += stroke(roads.filter(r => r.c === 2).map(r => path(r.p)).join(''), 2, false)
for (const c of [1, 0]) {
  svg += stroke(roads.filter(r => r.c === c).map(r => path(r.p)).join(''), c, true)
  svg += stroke(roads.filter(r => r.c === c).map(r => path(r.p)).join(''), c, false)
}
svg += '</svg>'
const k = 4
const base = await sharp(A + 'topo/work/shinkeisei_satellite_window.png').extract({ left: Math.round((x0 - X0) * k), top: Math.round((y0 - Y0) * k), width: Math.round((x1 - x0) * k), height: Math.round((y1 - y0) * k) }).resize(W, H).flatten({ background: '#1d3a52' }).toBuffer()
await sharp(base).composite([{ input: Buffer.from(svg) }]).png().toFile(out)
console.log('wrote', out, W, H)
