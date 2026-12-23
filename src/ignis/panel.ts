// What a body's panel says, in the Atlas's own panel parts (style.css, .cp-*)
import facts from '../data/ignis-facts.json'
import { TALOPEDIA } from '../data/talopedia'
import { BODIES, bodyOf, type Body } from './scene'

type Facts = Record<string, string | string[]>
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const row = (l: string, v?: string) => (v ? `<div class="cp-row"><div class="cp-row-label">${l}</div><div class="cp-row-value">${v}</div></div>` : '')

const strip = (cells: [string, string][]) => `<div class="cp-strip">${cells.map(([l, v]) => `<div class="cp-cell"><div class="cp-cell-label">${l}</div><div class="cp-cell-value"><span>${set(v)}</span></div></div>`).join('')}</div>`
const link = (b: Body) => `<button class="cp-row ig-link" data-body="${b.id}"><span class="ig-dot" style="--c:${DOT[b.id] ?? '#b9bcc0'}"></span><span class="ig-link-name">${b.name}</span><span class="ig-link-go" aria-hidden="true">›</span></button>`
const links = (title: string, list: Body[]) => (list.length ? `<div class="cp-section">${title}</div><div class="cp-card">${list.map(link).join('')}</div>` : '')
// A figure with its powers and symbols set properly: digits raised as a run of the
// same face, not the font's odd little superscript characters, each cut differently
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹⁻', LOWERED = '₀₁₂₃₄₅₆₇₈₉'
const set = (v: string) =>
  v.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, m => `<sup>${[...m].map(c => '0123456789−'[RAISED.indexOf(c)]).join('')}</sup>`)
    .replace(/[₀-₉]+/g, m => `<sub>${[...m].map(c => LOWERED.indexOf(c)).join('')}</sub>`)
    .replace(/([ML])☉/g, '$1<sub>☉</sub>')
// A section of figures: up to three abreast, the name over the figure. `more` is
// what shows under the pointer
type Cell = [name: string, value: string | undefined, more?: [string, string][]]
const figures = (title: string, cells: Cell[]) => {
  const list = cells.filter(c => c[1])
  return list.length ? `<div class="cp-section">${title}</div><div class="cp-card ig-figs">${list.map(([l, v, more]) => `<div class="ig-fig${more ? ' has-more' : ''}"${more ? ' tabindex="0"' : ''}><span>${l}</span><b>${set(v!)}</b>${more ? `<div class="cp-row-more">${more.map(([a, b]) => row(a, b)).join('')}</div>` : ''}</div>`).join('')}</div>` : ''
}
const about = (text: string, slug: string) =>
  `<div class="cp-section cp-section-row">About<a class="cp-source" href="${TALOPEDIA}${slug}/" target="_blank" rel="noopener noreferrer">Talopedia<span aria-hidden="true">›</span></a></div>` +
  `<div class="cp-about"><p class="cp-about-text">${esc(text)}</p><button class="cp-more" hidden>More</button></div>`

// Each body's colour in the sidebar and the lists
export const DOT: Record<string, string> = {
  'ignis-prime': '#cfe2ff', 'umbra-magna': '#000', hephae: '#77736e', surtara: '#d9a04a', avium: '#4f8fe8', baunerth: '#e8eef4', kifune: '#dfe6ec', celithea: '#3fae86', selene: '#b9b7b3', virella: '#b5c24a', corvessia: '#3d4452', taurelia: '#1f6f7d', 'nuova-efricia': '#b79ae0', chione: '#dbe8ee',
}

const first = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v)?.replace(/\s*\(sidereal\)/, '')
const title = (v?: string) => v?.replace(/\b(days|hours|years)\b/g, m => m[0].toUpperCase() + m.slice(1))
// a figure to no more places than a reader wants
const round = (v: string | undefined, places: number) => v?.replace(/[\d,.]+/, n => (+n.replace(/,/g, '')).toLocaleString('en-US', { maximumFractionDigits: places }))
// "Average: 316.5 K (43.3 °C)" and its like, in whole degrees Celsius
const celsius = (v: string | string[] | undefined, k: string) => { const m = Array.isArray(v) && v.find(s => s.startsWith(k))?.match(/\(([-−]?[\d.]+)/); return m ? Math.round(+m[1].replace('−', '-')) : null }

// The gases of an atmosphere, each with its tile as on the periodic table: symbol,
// atomic number and the colour of its group. A compound has no place on the table,
// so it has its formula on a plain tile
const GAS: Record<string, [symbol: string, number: number | null, group: string]> = {
  hydrogen: ['H', 1, 'nonmetal'], helium: ['He', 2, 'noble'], nitrogen: ['N', 7, 'nonmetal'], oxygen: ['O', 8, 'nonmetal'], sodium: ['Na', 11, 'alkali'], magnesium: ['Mg', 12, 'earth'], argon: ['Ar', 18, 'noble'], potassium: ['K', 19, 'alkali'], calcium: ['Ca', 20, 'earth'],
  'carbon dioxide': ['CO₂', null, 'compound'], methane: ['CH₄', null, 'compound'], ammonia: ['NH₃', null, 'compound'], 'water vapor': ['H₂O', null, 'compound'], phosphine: ['PH₃', null, 'compound'], 'carbon monoxide': ['CO', null, 'compound'], 'hydrogen sulfide': ['H₂S', null, 'compound'],
}
function atmosphere(F: Facts): string {
  const share = new Map<string, number>()
  for (const a of (F['Atmospheric Composition'] as string[] | undefined) ?? []) {
    const m = a.match(/^([\d.]+)% (?:atomic |molecular )?(.+)$/)
    if (m && GAS[m[2]]) share.set(m[2], (share.get(m[2]) ?? 0) + +m[1])
  }
  // what there is a hundredth of or more, four at most
  const list = [...share].filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]).slice(0, 4)
  if (!list.length) return ''
  return (
    `<div class="cp-section">Atmosphere</div><div class="cp-card">` +
    list.map(([name, n]) => { const [sym, no, group] = GAS[name]; return `<div class="cp-row ig-gas"><span class="ig-el is-${group}${sym.length > 2 ? ' is-long' : ''}" aria-hidden="true">${no ? `<small>${no}</small>` : ''}<span>${set(sym)}</span></span><span class="ig-gas-name">${name.replace(/\b\w/g, c => c.toUpperCase())}</span><span class="cp-row-value">${n >= 10 ? Math.round(n) : +n.toFixed(1)}%</span></div>` }).join('') +
    `</div>`
  )
}

const TEXT: Record<string, string> = {
  virella: "Virella is the innermost of the four Avellinian moons and the most volcanically active body in the Ignis system. Tidal flexing induced by Baunerth's gravity heats the moon's interior, sustaining several hundred volcanic centers and lava lakes. Its surface is composed mainly of sulfur compounds and olivine-rich silicate rock, which produce its yellow and green coloration. The near absence of impact craters indicates continuous resurfacing by lava flows. Eruption plumes of sulfur dioxide reach altitudes of several hundred kilometers.",
  corvessia: 'Corvessia is the second of the four Avellinian moons by distance from Baunerth and has one of the lowest albedos of any body in the Ignis system. Its crust consists of water ice covered by a layer of dark carbon compounds and is inferred to overlie a global subsurface ocean. Tidal stress from Baunerth fractures the crust along linear features up to several thousand kilometers in length, through which liquid water rises and freezes as bright, relatively clean ice.',
  taurelia: 'Taurelia is the third of the four Avellinian moons by distance from Baunerth and the largest natural satellite of the planet. Taurelia, Corvessia, and Virella are in a 1:2:4 orbital resonance, which maintains the eccentricity of their orbits and causes tidal heating.',
  'nuova-efricia': "Nuova Efricia is the outermost of the four Avellinian moons. Its surface is covered by deposits of sodium chloride and other salts left by an ancient ocean, which froze and gradually sublimated into space due to the moon's weak gravity. Prolonged exposure to charged particles trapped in Baunerth's magnetosphere has discolored parts of the deposits, giving them a violet hue. The moon shows no evidence of recent geological activity, and most of its impact craters date to its early history.",
  chione: 'Chione is the innermost of the four largest natural satellites of Celithea and orbits within the outer ring. Tidal heating drives cryovolcanic eruptions of water vapor and ice grains, which supply the ring.',
  selene: "Selene, Avium's sole natural satellite, exerts regular tidal forces that drive oceanic tides, contribute to tidal dissipation in the planet's interior, and exchange angular momentum with the planet's rotation. Its presence increases the long-term stability of Avium's obliquity.",
}


// pounds per square inch, in atmospheres of Avium's own (14.7 psi)
const atm = (v?: string) => {
  const m = v?.match(/^([\d.]+)(?: [x×] 10[-⁻]([\d⁰¹²³⁴⁵⁶⁷⁸⁹]+))? psi$/)
  if (!m) return undefined
  const n = (+m[1] * 10 ** -(+(m[2] ?? '0').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, c => String(RAISED.indexOf(c))))) / 14.7
  if (n >= 0.01) return (n >= 10 ? n.toFixed(1) : +n.toFixed(2)) + ' atm'
  const e = Math.floor(Math.log10(n)), up = [...String(-e)].map(c => RAISED[+c]).join('')
  return `${+(n / 10 ** e).toFixed(1)} × 10⁻${up} atm`
}
const deg = (n: number | null) => `${String(n).replace('-', '−')} °C`

export function panelHtml(id: string): string {
  const b = bodyOf(id)
  const head = `<button class="cp-close" aria-label="Close">✕</button><div class="cp-name">${b.name}</div><div class="cp-native">${b.type}</div>`
  if (b.kind === 'moon') {
    const [period, distance] = ({ virella: ['1.2 Days'], 'nuova-efricia': ['9.7 Days'], chione: ['20.2 Hours', '140,000 km'] } as Record<string, string[]>)[id] ?? []
    // Nuova Efricia was known before the telescope, as a star that kept Baunerth company
    return head + about(TEXT[id], b.of!) + figures('Orbit', [['Period', period], ['Distance', distance]]) + (['virella', 'corvessia', 'taurelia'].includes(id) ? figures('Observation', [['Discovered', '1628']]) : '') + links('Planet', [bodyOf(b.of!)])
  }
  const { about: text, facts: F } = (facts as unknown as Record<string, { about: string; facts: Facts }>)[id], s = (k: string) => first(F[k])
  if (b.kind === 'star') return head + strip([['Class', s('Spectral Type')!], ['Mass', '1 M☉'], ['Temperature', '7,650 K']]) + about(text, id) + figures('Physical', [['Luminosity', '1 L☉'], ['Radius', s('Radius')]]) + figures('Orbit', [['Period', title(s('Orbital Period'))], ['Separation', '0.0293 AU'], ['Speed', '287 km/s']]) + links('Companion', [bodyOf('umbra-magna')])
  if (b.kind === 'hole') return head + strip([['Mass', '4.1 M☉'], ['Radius', s('Schwarzschild Radius')!], ['Orbit', title(s('Orbital Period'))!]]) + about(text, id) + figures('Orbit', [['Separation', '0.0293 AU'], ['Speed', '70 km/s']]) + links('Companion', [bodyOf('ignis-prime')])
  if (id === 'kifune') {
    // two worlds: what they share once, then each on its own
    const of = (k: string, who: string) => (F[k] as string[]).find(v => v.startsWith(who + ': '))?.slice(who.length + 2), warm = (k: string, who: string) => of(k, who)?.match(/\((-?\d+) °C\)/)?.[1]
    const world = (who: string) => figures(who, [['Mass', round(of('Mass', who), 2)], ['Density', of('Mean Density', who)], ['Gravity', of('Surface Gravity', who)], ['Radius', of('Mean Radius', who)], ['Temperature', deg(+warm('Average Temperature', who)!), [['Highest', deg(+warm('Maximum Temperature', who)!)], ['Lowest', deg(+warm('Minimum Temperature', who)!)]]], ['Albedo', of('Albedo', who)]])
    return head + strip([['Distance', s('Semi-Major Axis')!], ['Year', round(title(s('Orbital Period')), 0)!], ['Separation', s('Separation')!]]) + about(text, id) + figures('Orbit And Rotation', [['Orbital Speed', round(s('Average Orbital Speed'), 1)], ['Mutual Orbit', title(s('Mutual Orbit: Orbital Period'))], ['Axial Tilt', s('Axial Tilt')]]) + world('Orihime') + world('Hikoboshi') + atmosphere(F) +
      figures('Observation', [['Magnitude', s('Magnitude')!.replace(/ \(.*/, ''), [['In Eclipse', (F.Magnitude as string[])[1].replace(/ \(.*/, '')]]], ['Hikoboshi Discovered', '1808']])
  }
  const moons = BODIES.filter(m => m.of === id), T = F['Surface Temperature'], [avg, low, high] = ['Average', 'Minimum', 'Maximum'].map(k => celsius(T, k)), turn = F['Rotational Period']
  return (
    head +
    strip([['Distance', s('Semi-Major Axis')!.replace(/(\.\d)0 /, '$1 ')], ['Year', round(title(s('Orbital Period')), 0)!.replace('~', '')], ['Radius', s('Mean Radius')!]]) +
    about(text, id) +
    figures('Orbit And Rotation', [['Orbital Speed', round(s('Average Orbital Speed'), 1)], ['Day', round(title((Array.isArray(turn) ? turn[1] : turn)?.replace(' (synodic)', '')), 1)], ['Axial Tilt', s('Axial Tilt')]]) +
    figures('Physical', [['Mass', round(s('Mass'), 2)], ['Density', round(s('Mean Density'), 2)], ['Gravity', round(s('Surface Gravity'), 2)]]) +
    // a giant has no ground: its figures are taken at the cloud tops
    figures(b.type.includes('Giant') ? 'Cloud Tops' : 'Surface', [['Temperature', avg == null ? undefined : deg(avg), [['Highest', deg(high)], ['Lowest', deg(low)]]], ['Pressure', atm(s('Surface Pressure'))], ['Albedo', s('Albedo')]]) +
    atmosphere(F) +
    figures('Observation', [['Magnitude', Array.isArray(F.Magnitude) ? F.Magnitude[0].replace(/ \(.*/, '').replace('-', '−') : undefined], ['Known Moons', (n => (n && n !== moons.length ? String(n) : undefined))(parseInt(s('Satellites') ?? ''))]]) +
    links('Moons', moons)
  )
}
