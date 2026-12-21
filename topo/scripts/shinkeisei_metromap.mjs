// Shinkeisei's metro map: the railways of src/data/shinkeisei-rails.json on a schematic grid over a simplified map of the
// city (the user, 21 Dec 2026, with Shanghai's: "a metro map for Shinkeisei with properly aligned labels & stations, and
// IMPORTANT landmarks drawn as svg icons ... on an actual simplified map of Shinkeisei").
//   node shinkeisei_metromap.mjs OUT.svg [OUT.png]
// Stations are placed by hand (N), tracks run level, upright or at 45 degrees (E: the stretch between two stations, its
// bends, and which lane each line takes; + is to the right of travel). It refuses to draw if a line's stops here and in
// the data differ, and lists every label that touches a track, a station, an icon or another label.
import sharp from '../../node_modules/sharp/lib/index.js'
import fs from 'fs'
const A = new URL('../../', import.meta.url).pathname
const { lines } = JSON.parse(fs.readFileSync(A + 'src/data/shinkeisei-rails.json', 'utf8'))
const LINE = Object.fromEntries(lines.map(l => [l.k, l]))
const W = 3040, H = 2000, G = 13, TW = 11, R = 30
const INK = '#26313b', PAPER = '#f5f2ea', LAND = '#e6e1d4', SEA = '#b9d6e4', SHORE = '#93bacd'
const FONT = "'Avenir Next', 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif"

// name: [x, y, label side, label lines]
const Z = 'Zenbonsakura Station', SH = 'Shinkeisei Station', WS = 'Shinkeisei West Station', SS = 'Shinkeisei South Station', KN = 'Konohanasakuya Goshin\'en', MK = 'Dai-Nichirin Meidō-kan Shrine', NP = 'East Koseimori National Park'
const N = {
  [Z]: [1480, 640, 'n', 'Zenbonsakura|Station'], 'Kōgai': [1620, 640, 'n'], 'Nijūrokuya': [1728, 640, 's'], 'Sanmagaya': [1880, 780, 'w'], [SH]: [1880, 900, 'sw', 'Shinkeisei|Station'],
  'Okakoi': [1790, 1150, 'e', , 24], 'Meao': [1640, 1240, 's'], 'Enshōba': [1480, 1240, 'se'], 'Idoyu': [1350, 1240, 'nw'], 'Mukōjima': [1190, 1150, 'sw'], 'Tokoyojima': [1100, 1000, 'nw'], 'Ariake Station': [1240, 640, 'n', 'Ariake|Station'],
  'Tetsuhama': [1985, 520, 's'], 'Kanagawa Station': [2200, 460, 'se', 'Kanagawa|Station'], 'Nanae': [2380, 460, 's'], 'Rokusho': [2610, 460, 's'], 'Sōten Station': [2760, 460, 'n', 'Sōten|Station'],
  'Ōshio': [1110, 640, 'n'], 'Yonbanze': [1000, 640, 's'], 'Minamidaira': [885, 640, 'n'], 'Taira Station': [700, 560, 'sw', 'Taira|Station'], 'Nishidaira': [570, 560, 'n'], 'Heitanmachi': [440, 560, 's'], 'Takoshuku': [310, 560, 'n'],
  'Jibiki': [180, 760, 'e'], 'Kokonokaichiba': [180, 900, 'e'], 'Bakuto': [180, 1040, 'e'], 'Inuhoe': [110, 1230, 'e'],
  'Tsunohazu': [1480, 900, 'se'], 'Fumizuka': [1480, 1000, 'w'], 'Tōrōmachi': [1480, 1110, 'e'], [SS]: [1480, 1560, 'se', 'Shinkeisei South|Station'], 'Washinomiya': [1480, 1690, 'e'], 'Saeda': [1480, 1790, 'e'],
  'Otori': [1640, 1560, 'n'], 'Sakitama Station': [1780, 1560, 'n', 'Sakitama|Station'], 'Minami-Sakitama': [1780, 1690, 'e'], 'Kamina': [1850, 1800, 'ne'],
  'Fuchūmachi': [2200, 900, 'se'], 'Hake': [2340, 900, 'n'], 'Koseimori': [2560, 1120, 'sw'], [NP]: [2760, 1120, 's', 'East Koseimori|National Park'],
  'Onigahara': [1280, 1440, 's'], 'Gozenna': [1150, 1440, 's'], [WS]: [960, 1440, 'n', 'Shinkeisei West|Station'], 'Nijisseiki': [960, 1560, 'e'], 'Ukiyama': [960, 1680, 'e'], 'Moromi': [860, 1800, 'se'],
  'Edamachi Station': [2200, 580, 'nw', 'Edamachi|Station'], 'Amagaki': [2200, 800, 'ne'], 'Kushiden': [2200, 1080, 'e'], 'Katsuragi': [1320, 1560, 'n'], 'Shibashiki': [1160, 1560, 'n'], 'Nomayoke': [820, 1440, 'n'], 'Sandome': [700, 1200, 'e'], 'Michiwake': [700, 960, 'e'],
  'Nishi-Kanagawa': [2200, 370, 'e'], 'Fumikura': [2200, 290, 'e'], 'Wanmon': [2310, 180, 'n'], 'Seiryō': [2430, 180, 'n'], 'Wanmon Naval Station': [2560, 180, 'n', 'Wanmon|Naval Station'],
  'Ama': [700, 380, 'w'], 'Hakken': [880, 200, 'n'],
  'Asagaya': [2000, 780, 'nw'], 'Onari': [2100, 680, 'nw'], 'Takakura': [2320, 580, 's'], 'Kunizakai': [2510, 420, 'nw'], 'Nikaidō': [2540, 300, 'e'],
  'Shirakaba': [740, 1600, 's'], 'Ryūkaku': [570, 1600, 's'], 'Goma': [410, 1600, 's'],
  'Nunoda': [2080, 800, 's'], [KN]: [2585, 800, 's', "Konohanasakuya|Goshin'en"], [MK]: [2740, 940, 'sw', 'Dai-Nichirin|Meidō-kan Shrine'],
  'Tekona': [960, 1000, 's'], 'Kiyobe': [1240, 910, 'w'], 'Shiomachi': [1380, 760, 'sw', , 24], 'Asobijiro': [1880, 1240, 'ne'], 'Jūsanri': [1930, 1370, 'e'], 'Sōtenroku': [2760, 680, 'w'],
  '>e': [2890, 460], '>s': [1480, 1890], '>k': [1940, 1890], '>m': [770, 1890],
}
const E = [
  ['Ariake Station', Z, { loop: 0, taira: -1 }], [Z, 'Kōgai', { loop: 0, kanagawa: -1 }], ['Kōgai', 'Nijūrokuya', { loop: 0, kanagawa: -1, 's-harbor': -2 }],
  ['Nijūrokuya', 'Sanmagaya', { loop: 0 }, [1792, 640], [1880, 728]], ['Nijūrokuya', 'Tetsuhama', { kanagawa: -1, 's-harbor': -2 }, [1792, 640], [1912, 520]],
  ['Tetsuhama', 'Kanagawa Station', { kanagawa: -1 }, [2080, 520], [2140, 460]], ['Kanagawa Station', 'Nanae', { kanagawa: -1 }], ['Nanae', 'Rokusho', { kanagawa: -1 }], ['Rokusho', 'Sōten Station', { kanagawa: -1 }], ['Sōten Station', '>e', { kanagawa: -1 }],
  ['Asagaya', 'Sanmagaya', { 's-crosstown': 0 }], ['Sanmagaya', SH, { loop: 0, 's-crosstown': -1 }], [SH, 'Okakoi', { loop: 0, 's-crosstown': -1 }, [1880, 1060]], ['Okakoi', 'Meao', { loop: 0, 's-crosstown': -1 }, [1700, 1240]], ['Meao', 'Enshōba', { loop: 0, 's-crosstown': -1 }],
  ['Enshōba', 'Idoyu', { loop: 0 }], ['Idoyu', 'Mukōjima', { loop: 0 }, [1280, 1240]], ['Mukōjima', 'Tokoyojima', { loop: 0 }, [1100, 1060]], ['Tokoyojima', 'Ariake Station', { loop: 0 }, [1100, 750], [1210, 640]],
  ['Ōshio', 'Ariake Station', { taira: -1 }], ['Yonbanze', 'Ōshio', { taira: -1 }], ['Minamidaira', 'Yonbanze', { taira: -1 }], ['Taira Station', 'Minamidaira', { taira: -1 }, [740, 560], [820, 640]], ['Nishidaira', 'Taira Station', { taira: -1 }], ['Heitanmachi', 'Nishidaira', { taira: -1 }], ['Takoshuku', 'Heitanmachi', { taira: -1 }],
  ['Jibiki', 'Takoshuku', { taira: -1 }, [180, 650], [270, 560]], ['Kokonokaichiba', 'Jibiki', { taira: -1 }], ['Bakuto', 'Kokonokaichiba', { taira: -1 }], ['Inuhoe', 'Bakuto', { taira: -1 }, [110, 1150], [180, 1080]],
  [Z, 'Tsunohazu', { 's-northsouth': 1, sakitama: 0, central: -1 }], ['Tsunohazu', 'Fumizuka', { 's-uptown': 2, 's-northsouth': 1, sakitama: 0 }], ['Fumizuka', 'Tōrōmachi', { 's-northsouth': 1, sakitama: 0 }], ['Tōrōmachi', 'Enshōba', { sakitama: 0 }], ['Enshōba', SS, { sakitama: 0 }], [SS, 'Washinomiya', { sakitama: 0 }], ['Washinomiya', 'Saeda', { sakitama: 0 }], ['Saeda', '>s', { sakitama: 0 }],
  ['Tōrōmachi', 'Idoyu', { 's-northsouth': 0 }], ['Idoyu', 'Gozenna', { 's-northsouth': 0 }], ['Gozenna', WS, { 's-northsouth': 1, western: 0 }],
  ['Idoyu', 'Onigahara', { western: 0 }, [1350, 1400], [1310, 1440]], ['Onigahara', 'Gozenna', { western: 0, 's-crosstown': 1 }], ['Enshōba', 'Onigahara', { 's-crosstown': 0 }],
  [SS, 'Otori', { arc: 0, 'sakitama-b': 1 }], ['Otori', 'Sakitama Station', { arc: 0, 'sakitama-b': 1 }], ['Sakitama Station', 'Minami-Sakitama', { 'sakitama-b': 0 }], ['Minami-Sakitama', 'Kamina', { 'sakitama-b': 0 }, [1780, 1730]], ['Kamina', '>k', { 'sakitama-b': 0 }],
  ['Tsunohazu', SH, { central: 0 }], [SH, 'Fuchūmachi', { central: 0 }], ['Fuchūmachi', 'Hake', { central: 0 }], ['Hake', 'Koseimori', { central: 0 }, [2430, 900], [2560, 1030]],
  ['Kanagawa Station', 'Edamachi Station', { arc: 0 }], ['Edamachi Station', 'Amagaki', { arc: 0 }], ['Amagaki', 'Fuchūmachi', { arc: 0 }], ['Fuchūmachi', 'Kushiden', { arc: 0 }], ['Kushiden', 'Sakitama Station', { arc: 0 }, [2200, 1300], [1940, 1560]],
  [SS, 'Katsuragi', { arc: 0 }], ['Katsuragi', 'Shibashiki', { arc: 0 }], ['Shibashiki', WS, { arc: 0 }, [1080, 1560]], [WS, 'Nomayoke', { arc: 0 }], ['Nomayoke', 'Sandome', { arc: 0 }, [780, 1440], [700, 1360]], ['Sandome', 'Michiwake', { arc: 0 }], ['Michiwake', 'Taira Station', { arc: 0 }],
  [WS, 'Nijisseiki', { western: 0 }], ['Nijisseiki', 'Ukiyama', { western: 0 }], ['Ukiyama', 'Moromi', { western: 0 }, [960, 1700]], ['Moromi', '>m', { western: 0 }],
  [WS, 'Shirakaba', { 'eisho-goma': 0 }, [800, 1600]], ['Shirakaba', 'Ryūkaku', { 'eisho-goma': 0 }], ['Ryūkaku', 'Goma', { 'eisho-goma': 0 }],
  ['Kanagawa Station', 'Nishi-Kanagawa', { navy: 0 }], ['Nishi-Kanagawa', 'Fumikura', { navy: 0 }], ['Fumikura', 'Wanmon', { navy: 0 }, [2200, 250], [2270, 180]], ['Wanmon', 'Seiryō', { navy: 0 }], ['Seiryō', 'Wanmon Naval Station', { navy: 0 }],
  ['Taira Station', 'Ama', { peninsula: 0 }], ['Ama', 'Hakken', { peninsula: 0 }, [700, 300], [800, 200]],
  [SH, 'Asagaya', { 'eisho-nikaido': 0 }], ['Asagaya', 'Onari', { 'eisho-nikaido': 0 }], ['Onari', 'Edamachi Station', { 'eisho-nikaido': 0 }], ['Edamachi Station', 'Takakura', { 'eisho-nikaido': 0 }], ['Takakura', 'Kunizakai', { 'eisho-nikaido': 0 }, [2350, 580]], ['Kunizakai', 'Nikaidō', { 'eisho-nikaido': 0 }, [2540, 390]],
  [SH, 'Nunoda', { hanamichi: 1 }, [1980, 800]], ['Nunoda', 'Amagaki', { hanamichi: 1 }], ['Amagaki', KN, { hanamichi: 1 }], [KN, MK, { hanamichi: 1 }, [2680, 800], [2740, 860]],
  ['Tekona', 'Tokoyojima', { 's-harbor': 0 }], ['Tokoyojima', 'Kiyobe', { 's-harbor': 0 }, [1190, 1000], [1240, 950]], ['Kiyobe', 'Shiomachi', { 's-harbor': 0 }, [1240, 800], [1280, 760]], ['Shiomachi', 'Kōgai', { 's-harbor': 0 }, [1500, 760]],
  ['Ariake Station', 'Shiomachi', { 's-uptown': 2 }, [1260, 640]], ['Shiomachi', 'Tsunohazu', { 's-uptown': 2 }, [1480, 860]], ['Fumizuka', 'Okakoi', { 's-uptown': 0 }, [1640, 1000]], ['Okakoi', 'Asobijiro', { 's-uptown': 0 }], ['Asobijiro', 'Jūsanri', { 's-uptown': 0 }, [1930, 1290]],
  ['Koseimori', NP, { 'f-koseimori': 0 }], ['Sōten Station', 'Sōtenroku', { 'f-soten': 0 }],
]
const EXIT = { kanagawa: '>e', sakitama: '>s', 'sakitama-b': '>k', western: '>m' }

// --- the tracks ---
const edgeOf = (a, b) => { const e = E.find(e => e[0] === a && e[1] === b); if (e) return { pts: [N[a], ...e.slice(3), N[b]], lanes: e[2], sign: 1 }; const r = E.find(e => e[0] === b && e[1] === a); return r && { pts: [N[a], ...r.slice(3).reverse(), N[b]], lanes: r[2], sign: -1 } }
const passes = {} // station: the points its lines go through
const used = new Set()
const tracks = []
for (const l of lines.filter(l => l.kind !== 'freight')) {
  // the stops as the data has them; a terminus of the Sakitama branch and the exits are the map's own
  const stops = l.stops.map(q => q.n); if (EXIT[l.k]) stops.push(EXIT[l.k])
  const segs = [], at = []
  for (let i = 1; i < stops.length; i++) {
    const e = edgeOf(stops[i - 1], stops[i])
    if (!e || !(l.k in e.lanes)) throw new Error(`${l.name}: no track from ${stops[i - 1]} to ${stops[i]}`)
    used.add(l.k + stops[i - 1] + stops[i]).add(l.k + stops[i] + stops[i - 1])
    at.push(segs.length)
    for (let k = 1; k < e.pts.length; k++) {
      const [ax, ay] = e.pts[k - 1], [bx, by] = e.pts[k], L = Math.hypot(bx - ax, by - ay); if (!L) continue
      const dx = (bx - ax) / L, dy = (by - ay) / L, o = e.lanes[l.k] * e.sign * G
      if (Math.abs(dx * dy) > 1e-6 && Math.abs(Math.abs(dx) - Math.abs(dy)) > 1e-3) console.log('not at 45 degrees:', stops[i - 1], stops[i], [ax, ay], [bx, by])
      segs.push({ a: [ax - dy * o, ay + dx * o], b: [bx - dy * o, by + dx * o], dx, dy, o })
    }
  }
  at.push(segs.length)
  const joint = i => { // between segment i-1 and i
    const p = segs[i - 1], q = segs[i]; if (!p) return [q.a]; if (!q) return [p.b]
    const c = p.dx * q.dy - p.dy * q.dx
    if (Math.abs(c) < 1e-6) return Math.abs(p.o - q.o) < 1e-6 ? [p.b] : [[p.b[0] - p.dx * 12, p.b[1] - p.dy * 12], [q.a[0] + q.dx * 12, q.a[1] + q.dy * 12]]
    const t = ((q.a[0] - p.b[0]) * q.dy - (q.a[1] - p.b[1]) * q.dx) / c; return [[p.b[0] + p.dx * t, p.b[1] + p.dy * t]]
  }
  const pts = []; for (let i = 0; i <= segs.length; i++) pts.push(...joint(i))
  stops.forEach((s, i) => { const j = joint(at[i]), p = j.length > 1 ? [(j[0][0] + j[1][0]) / 2, (j[0][1] + j[1][1]) / 2] : j[0]; if (!s.startsWith('>')) (passes[s] ??= []).push(p) })
  tracks.push({ l, pts })
}
for (const [a, b, lanes] of E) for (const k in lanes) if (!used.has(k + a + b)) throw new Error(`${k} does not run ${a} to ${b} in the data`)
for (const s in N) if (!s.startsWith('>') && !passes[s]) throw new Error(`${s} is not a station in the data`)
const round = pts => {
  let d = `M${pts[0].map(v => v.toFixed(1))}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, q, r] = [pts[i - 1], pts[i], pts[i + 1]], u = Math.hypot(q[0] - p[0], q[1] - p[1]), v = Math.hypot(r[0] - q[0], r[1] - q[1]), turn = (q[0] - p[0]) * (r[0] - q[0]) + (q[1] - p[1]) * (r[1] - q[1])
    // a square turn made inside a station stays under its marker
    const c = turn < 1 && Object.values(passes).some(a => a.length > 1 && a.some(o => Math.hypot(o[0] - q[0], o[1] - q[1]) < 1)) ? 2 : Math.min(R, u / 2, v / 2)
    if (c < 0.5) continue
    d += `L${(q[0] - (q[0] - p[0]) / u * c).toFixed(1)},${(q[1] - (q[1] - p[1]) / u * c).toFixed(1)}Q${q.map(n => n.toFixed(1))} ${(q[0] + (r[0] - q[0]) / v * c).toFixed(1)},${(q[1] + (r[1] - q[1]) / v * c).toFixed(1)}`
  }
  return d + `L${pts.at(-1).map(v => v.toFixed(1))}`
}
const stroke = (l, d) => {
  if (l.kind === 'funicular') return `<path d="${d}" stroke="${INK}" stroke-width="3"/><path d="${d}" stroke="${INK}" stroke-width="13" stroke-dasharray="3 9"/>`
  const w = l.kind === 'subway' ? 8 : TW
  return `<path d="${d}" stroke="${PAPER}" stroke-width="${w + 4}"/><path d="${d}" stroke="${l.c}" stroke-width="${w}"/>` + (l.kind === 'private' ? `<path d="${d}" stroke="#fff" stroke-width="2.6"/>` : '')
}

// --- the ground: the city's land in level, upright and 45 degree edges, its neighbours round it ---
const poly = (p, attr) => `<path d="M${p.map(q => q.join(',')).join('L')}Z" ${attr}/>`
const COAST = [[-40, 1190], [50, 1100], [50, 820], [90, 780], [90, 610], [240, 460], [560, 460], [590, 430], [590, 250], [730, 110], [960, 110], [1010, 160], [1010, 320], [870, 460], [870, 495], [910, 535], [1745, 535], [1860, 420], [2040, 420], [2110, 350], [2110, 210], [2220, 100], [2590, 100], [2640, 150], [2640, 300], [2690, 350], [2840, 350], [2900, 290], [2900, 120], [3080, -60]]
const CITY = [[-40, 1190], ...COAST.slice(1, -3), [2840, 350], [2840, 1210], [2620, 1210], [2440, 1390], [2180, 1650], [1980, 1850], [560, 1850], [400, 1690], [280, 1690], [280, 1500], [120, 1340], [-40, 1340]]
const TOMI = [[-40, 1340], [120, 1340], [280, 1500], [280, 1690], [400, 1690], [560, 1850], [1160, 1850], [1210, 1900], [1210, 2060]]

// --- the landmarks, drawn: [x, y, art, label lines, label side]; art is drawn round 0,0 about 80 across ---
const g = { roof: '#3d4a56', wall: '#f7f3e8', red: '#c23b2e', gold: '#dba73a', stone: '#c9c2b2', dark: '#26313b', green: '#5b8f5a', leaf: '#3f7147', blue: '#5c8fae' }
const r = (x, y, w, h, f, s = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${s}/>`, pa = (d, f, s = '') => `<path d="${d}" fill="${f}" ${s}/>`
const roof = (y, w, h, f = g.roof) => pa(`M${-w} ${y}Q${-w * 0.62} ${y - h * 0.25} ${-w * 0.5} ${y - h}H${w * 0.5}Q${w * 0.62} ${y - h * 0.25} ${w} ${y}Z`, f) // an upturned eave
const eachX = (a, b, step, f) => { let s = ''; for (let x = a; x <= b + 0.01; x += step) s += f(x); return s }
const ART = {
  palace: `<g stroke="${g.gold}" stroke-width="3" stroke-linecap="round">${Array.from({ length: 13 }, (_, i) => { const t = Math.PI * (1 + i / 12); return `<path d="M${(Math.cos(t) * 40).toFixed(1)} ${(Math.sin(t) * 40 - 2).toFixed(1)}L${(Math.cos(t) * (i % 2 ? 48 : 53)).toFixed(1)} ${(Math.sin(t) * (i % 2 ? 48 : 53) - 2).toFixed(1)}"/>` }).join('')}</g><circle cy="-2" r="35" fill="none" stroke="${g.gold}" stroke-width="4"/>` +
    pa('M-46 38L-40 20H40L46 38Z', g.stone) + r(-32, 6, 64, 15, g.wall) + eachX(-26, 22, 12, x => r(x, 10, 5, 11, g.red)) + roof(8, 42, 11) + r(-21, -13, 42, 11, g.wall) + eachX(-15, 11, 13, x => r(x, -10, 4, 8, g.red)) + roof(-11, 30, 10) + r(-11, -29, 22, 9, g.wall) + roof(-27, 20, 11) + r(-1.5, -46, 3, 9, g.gold),
  wall: pa('M-62 24V-10Q-62 -20 -50 -22L46 -34Q62 -35 62 -22V24Z', '#8e8a80') + pa('M-62 -4V-10Q-62 -20 -50 -22L46 -34Q62 -35 62 -22V-16Z', '#a8a499') + [[-52, -8, 18], [-28, -12, 22], [0, -14, 20], [26, -18, 28]].map(([x, y, w]) => r(x, y, w, 24 - y, '#d5cfc0') + eachX(x + 4, x + w - 6, 6, a => { let s = ''; for (let b = y + 4; b < 20; b += 7) s += r(a, b, 3, 4, g.dark); return s })).join('') + pa('M6 -32L12 -58L15 -57L13 -33ZM12 -56L36 -66L37 -63L14 -53Z', g.dark) + r(34, -66, 1.5, 14, g.dark) + pa('M-70 24Q-60 18 -50 24T-30 24T-10 24T10 24T30 24T50 24T70 24V32H-70Z', '#7fb0c6'),
  tower: r(-20, 28, 40, 10, g.stone) + r(-15, -14, 30, 44, g.wall) + eachX(-12, 10, 5.5, x => r(x, -12, 2.4, 40, g.roof)) + roof(30, 27, 8) + roof(-12, 23, 9) + r(-10, -32, 20, 12, g.wall) + eachX(-7, 5, 4.6, x => r(x, -31, 2.2, 10, g.roof)) + roof(-30, 17, 9) + r(-1.5, -54, 3, 16, g.gold),
  watch: pa('M-16 38L-6 -20H6L16 38H10L5 8H-5L-10 38Z', g.red) + `<path d="M-12 22L9 6M12 22L-9 6M-8 6L6 -8M8 6L-6 -8" stroke="${g.red}" stroke-width="2.4"/>` + r(-13, -30, 26, 10, g.wall) + r(-10, -28, 20, 5, g.dark) + roof(-30, 18, 9) + `<circle cy="-46" r="5" fill="${g.gold}"/>`,
  museum: r(-40, 28, 80, 8, g.stone) + r(-34, 0, 68, 28, g.wall) + eachX(-30, 25, 11, x => r(x, 2, 5, 26, g.stone)) + pa('M-42 0L0 -22L42 0Z', g.roof) + `<circle cy="-8" r="4.5" fill="${g.gold}"/>`,
  uni: r(-38, 6, 76, 30, '#b5674d') + eachX(-33, 28, 10, x => (Math.abs(x + 2.5) < 11 ? '' : r(x, 13, 5, 8, g.wall) + r(x, 25, 5, 8, g.wall))) + r(-41, 2, 82, 5, g.roof) + r(-10, -32, 20, 68, '#b5674d') + r(-5, 22, 10, 14, g.dark) + `<circle cy="-18" r="7" fill="${g.wall}" stroke="${g.dark}" stroke-width="1.5"/><path d="M0 -22V-18H3" stroke="${g.dark}" stroke-width="1.6" fill="none"/>` + pa('M-13 -32L0 -48L13 -32Z', g.roof),
  castle: pa('M-40 38L-30 14H30L40 38Z', g.stone) + `<path d="M-35 26H35M-22 14V26M2 14V26M20 26V38M-10 26V38" stroke="#a79f8d" stroke-width="1.6"/>` + r(-24, 0, 48, 14, '#fff') + roof(3, 34, 10) + r(-16, -18, 32, 11, '#fff') + roof(-15, 24, 9) + pa('M-10 -15L0 -25L10 -15Z', '#56677a') + r(-9, -34, 18, 9, '#fff') + roof(-32, 17, 11) + r(-1.5, -49, 3, 7, g.gold),
  ship: pa('M-62 6H58L66 2L54 22H-50Z', '#6d7b86') + pa('M-50 22H54L57 17H-54Z', g.red) + r(-14, -14, 26, 20, '#8c99a3') + r(-7, -28, 13, 14, '#8c99a3') + r(-2, -44, 2.5, 18, g.dark) + r(-8, -38, 14, 2, g.dark) + pa('M16 6V-10L26 -12V6Z', '#55626c') + [[-38, -1], [34, 1]].map(([x, s]) => r(x - 8, -3, 16, 9, '#8c99a3') + r(s < 0 ? x - 24 : x + 6, -1, 18, 2.6, g.dark)).join('') + pa('M-72 24Q-62 18 -52 24T-32 24T-12 24T8 24T28 24T48 24T68 24V32H-72Z', '#7fb0c6'),
  crane: r(-30, 26, 60, 6, g.stone) + `<path d="M-14 26L-8 -24L0 -34L14 26M-11 4H8M-9 -14H4" stroke="${g.red}" stroke-width="4" fill="none"/><path d="M-26 -22L38 -34M0 -34V-24" stroke="${g.red}" stroke-width="4.5"/><path d="M32 -33V-8" stroke="${g.dark}" stroke-width="2"/>` + r(26, -8, 13, 9, g.gold) + r(18, 16, 14, 10, g.blue),
  arena: pa('M-46 26Q-52 -12 -20 -16Q0 -10 20 -16Q52 -12 46 26Z', '#fff', `stroke="${INK}" stroke-width="2"`) + pa('M-38 -2Q-22 -10 -8 -4Q-20 2 -36 8Z', g.blue) + pa('M38 -2Q22 -10 8 -4Q20 2 36 8Z', g.blue) + `<path d="M-46 12Q0 0 46 12M-47 20Q0 8 47 20" stroke="${INK}" stroke-width="2" fill="none"/>` + pa('M-24 26Q0 14 24 26Z', g.green),
  coliseum: r(-46, -4, 92, 32, '#d8c9a6') + eachX(-40, 34, 12.3, x => pa(`M${x} 28V14a4 4 0 0 1 8 0V28ZM${x} 9V3a4 4 0 0 1 8 0V9Z`, '#6b5b45')) + r(-48, -8, 96, 5, '#b8a67e') + r(-40, -34, 11, 28, '#d8c9a6') + r(29, -34, 11, 28, '#d8c9a6') + r(-43, -38, 17, 5, '#b8a67e') + r(26, -38, 17, 5, '#b8a67e'),
  city: r(-18, -34, 36, 34, '#8b7f78') + r(-7, -46, 14, 12, '#8b7f78') + `<circle cy="-38" r="4" fill="${g.gold}"/>` + eachX(-14, 10, 8, x => r(x, -28, 4, 6, '#ffe9ad') + r(x, -17, 4, 6, '#ffe9ad')) + pa('M-46 0H46L36 28H-36Z', '#7a4f9c') + pa('M-26 12H26L22 26H-22Z', g.green) + `<path d="M-46 0V-20M46 0V-20M-50 -20H-38M38 -20H50" stroke="${INK}" stroke-width="3"/>`,
  goshin: pa('M-52 28V4H-22V28ZM22 28V4H52V28Z', '#e8d9c4') + eachX(-49, -25, 8, x => r(x, 6, 3, 22, g.red)) + eachX(25, 49, 8, x => r(x, 6, 3, 22, g.red)) + pa('M-58 6L-48 -10H-24L-16 6ZM58 6L48 -10H24L16 6Z', g.roof) + r(-14, -14, 5, 42, g.red) + r(9, -14, 5, 42, g.red) + r(-17, -6, 34, 4, g.red) + pa('M-24 -22Q0 -15 24 -22L22 -14Q0 -9 -22 -14Z', g.red) + pa('M-20 28H20L14 20H-14Z', g.green),
  shrine: r(-24, -18, 8, 54, g.red) + r(16, -18, 8, 54, g.red) + r(-28, 32, 16, 6, g.dark) + r(12, 32, 16, 6, g.dark) + r(-34, -8, 68, 7, g.red) + r(-4, -20, 8, 13, g.gold) + pa('M-44 -34Q0 -22 44 -34L40 -20Q0 -12 -40 -20Z', g.red) + pa('M-46 -39Q0 -26 46 -39L44 -33Q0 -21 -44 -33Z', g.dark),
  soten: pa('M-110 52Q-50 28 -18 -44Q0 -52 18 -44Q50 28 110 52Z', '#7d92a8') + pa('M-18 -44Q0 -52 18 -44Q28 -22 40 -4L28 -10L20 4L8 -8L-2 8L-12 -8L-24 2L-30 -8L-40 -2Q-28 -22 -18 -44Z', '#fff'),
  forest: [[-34, 6, 1], [30, 8, 0.95], [-2, 0, 1.3]].map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})">${r(-3, 14, 6, 12, '#7a5a3c') + pa('M0 -30L14 -8H7L18 10H-18L-7 -8H-14Z', s > 1 ? g.leaf : g.green)}</g>`).join('') + '',
}
const MARKS = [
  [1335, 888, 'palace', 'Palace of the|Solar Halo', 's', 1], [1400, 440, 'wall', 'The Harbor Wall', 's', 1.05], [1553, 818, 'tower', 'Tsukumo|Tower', 's', 0.88], [1168, 798, 'watch', 'Fushinban|Tower', 's', 0.85],
  [1330, 1095, 'museum', 'National Museum|of Nichirin', 's', 0.8], [1638, 1098, 'uni', 'University of|Shinkeisei', 's', 0.8], [990, 760, 'uni', 'Senpan University', 's', 0.8], [868, 288, 'castle', 'Fusehime Castle', 's', 0.9],
  [2745, 200, 'ship', '', 's', 0.95], [795, 480, 'crane', 'Port of Taira', 's', 0.8], [1955, 645, 'arena', 'Arena Tsukumo', 's', 0.75], [2300, 690, 'coliseum', 'Spartak Coliseum', 's', 0.75],
  [1668, 728, 'city', 'Tenshukaku Stadium|Kōgai', 's', 0.75], [2585, 745, 'goshin', '', 's', 0.95], [2800, 915, 'shrine', '', 's', 0.75], [2935, 800, 'soten', 'Mount Sōten|3,776 m', 's', 0.85], [2700, 1070, 'forest', '', 's', 0.9],
]
const EXTENT = { palace: [54, 56, 38], wall: [70, 66, 32], tower: [27, 54, 38], watch: [18, 51, 38], museum: [42, 22, 36], uni: [41, 48, 36], castle: [40, 49, 38], ship: [72, 44, 32], crane: [38, 36, 32], arena: [48, 18, 26], coliseum: [48, 38, 28], city: [50, 46, 28], goshin: [58, 24, 28], shrine: [46, 39, 38], soten: [110, 52, 52], forest: [48, 40, 34] }

// --- labels, with a check that none touches anything ---
const measure = (t, px) => [...t].reduce((a, c) => a + (/[il.'I|]/.test(c) ? 0.29 : /[frtj -]/.test(c) ? 0.36 : /[mwMW]/.test(c) ? 0.86 : /[A-Z]/.test(c) ? 0.68 : 0.56), 0) * px
const boxes = [], out = []
const esc = t => t.replace(/&/g, '&amp;')
function label(text, box, side, px, weight, fill, who, gap = 9) {
  const L = text.split('|'), lh = px * 1.12, w = Math.max(...L.map(t => measure(t, px))) * (weight > 600 ? 1.05 : 1), h = L.length * lh
  const [x0, y0, x1, y1] = box, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, diag = gap * 0.35
  const ax = side.includes('e') ? 'start' : side.includes('w') ? 'end' : 'middle'
  const two = side.length > 1, x = ax === 'start' ? x1 + (two ? diag : gap) : ax === 'end' ? x0 - (two ? diag : gap) : mx
  const top = side.includes('n') ? y0 - (two ? diag : gap) - h : side.includes('s') ? y1 + (two ? diag : gap) : my - h / 2
  const left = ax === 'start' ? x : ax === 'end' ? x - w : x - w / 2
  boxes.push({ who, b: [left, top + px * 0.14, left + w, top + h - px * 0.06] })
  L.forEach((t, i) => out.push(`<text x="${x.toFixed(1)}" y="${(top + i * lh + px * 0.9).toFixed(1)}" text-anchor="${ax}" font-size="${px}" font-weight="${weight}" fill="${fill}">${esc(t)}</text>`))
}
// an interchange where a line turns: its capsule stood upright (v), laid level (h), or a square over them all (r)
const SHAPE = { [Z]: 'r', [SH]: 'r', 'Kōgai': 'v', 'Gozenna': 'v', 'Onigahara': 'v', 'Enshōba': 'v', 'Tōrōmachi': 'h', 'Tsunohazu': 'h', 'Fumizuka': 'h', 'Sanmagaya': 'h' }
let marks = '', stations = ''; const solid = []
for (const s in passes) {
  const p = passes[s].filter((q, i, a) => a.findIndex(o => Math.hypot(o[0] - q[0], o[1] - q[1]) < 2) === i), many = passes[s].length > 1
  const rad = many ? 11 : 7.5, b = [Math.min(...p.map(q => q[0])) - rad, Math.min(...p.map(q => q[1])) - rad, Math.max(...p.map(q => q[0])) + rad, Math.max(...p.map(q => q[1])) + rad]
  if (p.length === 1) stations += `<circle cx="${p[0][0].toFixed(1)}" cy="${p[0][1].toFixed(1)}" r="${many ? 8.5 : 6}" fill="#fff" stroke="${INK}" stroke-width="${many ? 4 : 3}"/>`
  else { // an interchange: one white capsule over every track it joins
    if (SHAPE[s]) { const c = SHAPE[s]; if (c === 'v') { const y = p.map(q => q[1]); p.splice(0, 9, [N[s][0], Math.min(...y)], [N[s][0], Math.max(...y)]) } if (c === 'h') { const x = p.map(q => q[0]); p.splice(0, 9, [Math.min(...x), N[s][1]], [Math.max(...x), N[s][1]]) } if (c === 'r') p.splice(0, 9, ...[[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, j]) => [b[i] + (i ? -rad : rad), b[j] + (j > 1 ? -rad : rad)])) }
    let d = ''; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) d += `M${p[i].map(v => v.toFixed(1))}L${p[j].map(v => v.toFixed(1))}`
    const hull = p.length > 2 ? `M${[...p].sort((a, c) => Math.atan2(a[1] - (b[1] + b[3]) / 2, a[0] - (b[0] + b[2]) / 2) - Math.atan2(c[1] - (b[1] + b[3]) / 2, c[0] - (b[0] + b[2]) / 2)).map(q => q.map(v => v.toFixed(1))).join('L')}Z` : ''
    stations += `<g stroke-linecap="round" stroke-linejoin="round"><path d="${d + hull}" fill="${INK}" stroke="${INK}" stroke-width="21"/><path d="${d + hull}" fill="#fff" stroke="#fff" stroke-width="13"/></g>`
  }
  { const X = p.map(q => q[0]), Y = p.map(q => q[1]); b.splice(0, 4, Math.min(...X) - rad, Math.min(...Y) - rad, Math.max(...X) + rad, Math.max(...Y) + rad) }
  solid.push({ who: s, b }); const [, , side, text, gap] = N[s], major = /Station$/.test(s) && s !== 'Wanmon Naval Station'
  label(text ?? s, b, side, major ? 22 : 18.5, major ? 700 : 600, INK, s, gap)
}
const arts = []
for (const [x, y, a, text, side, k] of MARKS) {
  const [w, t, b] = EXTENT[a].map(v => v * k), box = [x - w, y - t, x + w, y + b]
  marks += `<g transform="translate(${x} ${y}) scale(${k})">${ART[a]}</g>`; arts.push({ who: a + ' icon', b: box })
  if (text) label(text, box, side, 16, 500, '#55616b', text, 5)
}
const hit = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3]
const faults = []
boxes.forEach((l, i) => {
  for (const m of boxes.slice(i + 1)) if (hit(l.b, m.b)) faults.push(`"${l.who}" on label "${m.who}"`)
  for (const m of [...solid, ...arts]) if (m.who !== l.who && hit(l.b, m.b)) faults.push(`"${l.who}" on ${m.who}`)
})
const near = (b, who) => { for (const t of tracks) for (let i = 1; i < t.pts.length; i++) { const [a, c] = [t.pts[i - 1], t.pts[i]], n = Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 3); for (let k = 0; k <= n; k++) { const x = a[0] + (c[0] - a[0]) * k / n, y = a[1] + (c[1] - a[1]) * k / n; if (x > b[0] - 6 && x < b[2] + 6 && y > b[1] - 6 && y < b[3] + 6) { faults.push(`${who} on the ${t.l.name} track`); i = 1e9; break } } } }
for (const l of boxes) near(l.b, `"${l.who}"`)
for (const a of arts) near(a.b, a.who)
for (const l of [...boxes, ...arts]) if (l.b[0] < 10 || l.b[1] < 10 || l.b[2] > W - 10 || l.b[3] > H - 10) faults.push(`${l.who} off the sheet`)
console.log(faults.length ? faults.join('\n') : 'no label or icon touches anything')

// --- title and key ---
const wm = await sharp(A + 'src/assets/shinkeisei-wordmark.png').ensureAlpha().raw().toBuffer({ resolveWithObject: true })
for (let i = 0; i < wm.data.length; i += 4) { const [a, b, c] = wm.data.subarray(i, i + 3); if (Math.max(a, b, c) - Math.min(a, b, c) < 60) { wm.data[i] = 38; wm.data[i + 1] = 49; wm.data[i + 2] = 59 } } // the white letters in ink, the gold kept
const mark = (await sharp(wm.data, { raw: wm.info }).png().toBuffer()).toString('base64'), mw = 420, mh = mw * wm.info.height / wm.info.width
let key = '', ky = 1440; const kx = 2300
const row = (l, x, y) => `<g fill="none">${stroke(l, `M${x} ${y - 6}h44`)}</g><text x="${x + 58}" y="${y}" font-size="19" font-weight="600" fill="${INK}">${l.name}</text>`
for (const [kind, title] of [['state', 'State Railways'], ['private', 'Private Railways'], ['subway', 'Subway'], ['funicular', 'Funiculars']]) {
  key += `<text x="${kx}" y="${ky}" font-size="20" font-weight="700" fill="${INK}">${title}</text>`; ky += 32
  const L = lines.filter(l => l.kind === kind && !l.k.endsWith('-b')).map(l => ({ ...l, name: l.name.replace(' Funicular', '') }))
  L.forEach((l, i) => { key += row(l, kx + (i % 3) * 225, ky + Math.floor(i / 3) * 31) }); ky += Math.ceil(L.length / 3) * 31 + 20
}
key += `<circle cx="${kx + 9}" cy="${ky - 6}" r="6" fill="#fff" stroke="${INK}" stroke-width="3"/><text x="${kx + 28}" y="${ky}" font-size="19" font-weight="600" fill="${INK}">Station</text><g stroke-linecap="round"><path d="M${kx + 234} ${ky - 6}h22" stroke="${INK}" stroke-width="21"/><path d="M${kx + 234} ${ky - 6}h22" stroke="#fff" stroke-width="13"/></g><text x="${kx + 283}" y="${ky}" font-size="19" font-weight="600" fill="${INK}">Interchange</text>`
const place = (t, x, y, px, c, o = 'middle') => `<text x="${x}" y="${y}" font-size="${px}" font-weight="600" letter-spacing="${px * 0.16}" text-anchor="${o}" fill="${c}">${t}</text>`
const arrows = Object.entries(EXIT).map(([k]) => { const t = tracks.find(t => t.l.k === k), [a, b] = t.pts.slice(-2), an = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; return `<path d="M-4 -13L18 0L-4 13Z" fill="${t.l.c}" transform="translate(${b[0]} ${b[1]}) rotate(${an})"/>` }).join('')
const order = ['funicular', 'state', 'private', 'subway']
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}"><title>Shinkeisei Railway Map</title>
<rect width="${W}" height="${H}" fill="${SEA}"/>
<g id="land" stroke-linejoin="round">${poly([...COAST, [3080, 2060], [-40, 2060]], `fill="${LAND}" stroke="${SHORE}" stroke-width="5"`)}${poly(CITY, `fill="${PAPER}"`)}
<path d="M${CITY.slice(COAST.length - 3).map(q => q.join(',')).join('L')}" fill="none" stroke="#8670c2" stroke-width="3" stroke-dasharray="14 9" stroke-opacity="0.75"/>
<path d="M${COAST.map(q => q.join(',')).join('L')}" fill="none" stroke="${SHORE}" stroke-width="5"/>
<path d="M${TOMI.map(q => q.join(',')).join('L')}" fill="none" stroke="${SEA}" stroke-width="12"/></g>
<g id="places">${place('Senpan Bay', 1180, 400, 30, '#6f9fb8')}${place('Hyperborean Ocean', 1560, 130, 34, '#6f9fb8')}${place('Horinukida', 140, 1650, 26, '#a59c88')}${place('Tsukeno', 640, 1950, 26, '#a59c88')}${place('Futahashi', 2120, 1950, 26, '#a59c88')}${place('Hidamari', 2940, 620, 26, '#a59c88')}<text x="1236" y="1945" font-size="17" font-style="italic" fill="#6f9fb8">Tōmi River</text></g>
<g id="landmarks">${marks}</g>
<g id="lines" fill="none" stroke-linejoin="round">${order.flatMap(k => tracks.filter(t => t.l.kind === k)).map(t => `<g id="${t.l.k}">${stroke(t.l, round(t.pts))}</g>`).join('\n')}</g>${arrows}
<g id="stations">${stations}</g>
<g id="labels" paint-order="stroke">${out.join('\n')}</g>
<g id="title"><image href="data:image/png;base64,${mark}" x="60" y="56" width="${mw}" height="${mh.toFixed(1)}"/><text x="62" y="${(mh + 98).toFixed(0)}" font-size="30" font-weight="600" fill="${INK}">Railway Map</text></g>
<g id="key"><rect x="${kx - 32}" y="1392" width="${W - kx - 8}" height="${ky - 1392 + 28}" rx="14" fill="#fff" fill-opacity="0.9"/>${key}</g></svg>`
fs.writeFileSync(process.argv[2], svg)
if (process.argv[3]) await sharp(Buffer.from(svg), { density: 72 * 1.5 }).png().toFile(process.argv[3])
console.log(`${lines.length - 1} lines, ${Object.keys(passes).length} stations | ${(svg.length / 1024).toFixed(0)} KB`)
