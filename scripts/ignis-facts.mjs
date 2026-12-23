// What the Ignis System's panels say of the star, the black hole and each planet, read from its Talopedia
// article (the source of record) into src/data/ignis-facts.json. Run it again
// when an article changes:
//   node scripts/ignis-facts.mjs
// An article taken down to be rewritten keeps what was last read of it.
// The moons have no article of their own; theirs are written in src/ignis/panel.ts
// from their planets' articles.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const DIR = '../the-talopedia/src/content/articles/'
const plain = s => s.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[([^\]]*)\]\]/g, (_, a) => a[0].toUpperCase() + a.slice(1)).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*+/g, '').replace(/<(sup|sub)>(.*?)<\/\1>/g, (_, k, v) => [...v].map(c => (k === 'sup' ? '⁰¹²³⁴⁵⁶⁷⁸⁹⁻' : '₀₁₂₃₄₅₆₇₈₉')['0123456789-'.indexOf(c)]).join('')).trim()
// The panel gives distance, year and radius at its head, so the lead does without them
const brief = s => {
  const n = s.replace(/ The planet orbits the Ignian Barycenter every [\d.,]+ days at a distance of [\d.]+ AU\./, '').replace(/, orbiting the Ignian Barycenter every [\d.,]+ days at a distance of [\d.]+ AU/, '').replace(/ [A-Z]\w+ has a mean radius of [\d,]+ kilometers, approximately \d+% that of Avium, and /, ' The planet has ')
    .replace(/, orbiting Ignis Prime and Umbra Magna at (?:a|an average) distance of [\d.]+ astronomical units?(?: every [\d,.]+ sidereal days)?/, '').replace(/With a (?:mean )?radius of (?:only )?[\d,]+ kilomet(?:er|re)s, (\w)/, (_, c) => c.toUpperCase()).replace(/ \([\d.]+ m\/s²\)/, '')
    .replace(/, with a mean radius of [\d,]+ kilometers\./, '.').replace(/with a mean radius of [\d,]+ kilometers and /, 'with ').replace(/ has a mean radius of [\d,]+ kilometers and is /, ' is ').replace(/ every [\d.]+ hours\./, '.').replace(/ The mean radius of \w+ is [\d,]+ kilometers, and that of \w+ is [\d,]+ kilometers\./, '')
  if (n.length > s.length - 60 || /[\d.]+ (?:astronomical unit|AU)|radius of/.test(n)) throw new Error('the lead has changed shape: ' + s.slice(0, 200))
  return n
}
// the pair's mass and period stand among their figures
const pair = s => { const n = s.replace(/, a stellar black hole with a mass of [\d.]+ M☉/, ', a stellar black hole').replace(/, every 44 hours\./, '.'); if (/44 hours|M☉/.test(n)) throw new Error('the lead has changed shape: ' + s.slice(0, 200)); return n }
const out = JSON.parse(readFileSync('src/data/ignis-facts.json', 'utf8'))
for (const id of ['ignis-prime', 'umbra-magna', 'hephae', 'surtara', 'avium', 'baunerth', 'kifune', 'celithea']) {
  if (!existsSync(DIR + id + '.md')) { console.log(id + ': no article, kept as it was'); continue }
  const [, head, ...rest] = readFileSync(DIR + id + '.md', 'utf8').split(/^---$/m)
  const facts = {}
  let key = null, part = ''
  const name = k => (k in facts ? part + ': ' + k : k) // Kifune has two orbits: the second goes by its section's name
  for (const l of head.split('\n')) {
    const one = l.match(/label: "([^"]+)", value: "([^"]+)"/), open = l.match(/^\s+- label: "([^"]+)"/), item = l.match(/^\s+- "([^"]+)"/)
    part = l.match(/section: "([^"]+)"/)?.[1] ?? part
    if (one) { facts[name(one[1])] = plain(one[2]); key = null } else if (open) facts[(key = name(open[1]))] = []
    else if (item && key) facts[key].push(plain(item[1]))
  }
  if (Object.keys(facts).length < 12) throw new Error(id + ': the infobox was not read')
  out[id] = { about: (id.includes('-') ? pair : brief)(plain(rest.join('---').trim().split('\n\n')[0])), facts }
}
delete out.argentis // now Orihime, half of Kifune
writeFileSync('src/data/ignis-facts.json', JSON.stringify(out, null, 1) + '\n')
console.log(Object.entries(out).map(([k, v]) => k + ' ' + Object.keys(v.facts).length).join(', '))
