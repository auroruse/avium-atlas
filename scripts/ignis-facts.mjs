// What the Ignis System's panels say of each planet, read from its Talopedia
// article (the source of record) into src/data/ignis-facts.json. Run it again
// when an article changes:
//   node scripts/ignis-facts.mjs
// The star, the black hole and the moons have no article of their own; theirs are
// written in src/ignis/panel.ts from the Ignis System, Avium and Baunerth articles.
import { readFileSync, writeFileSync } from 'node:fs'
const DIR = '../the-talopedia/src/content/articles/'
const plain = s => s.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[([^\]]*)\]\]/g, (_, a) => a[0].toUpperCase() + a.slice(1)).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*+/g, '').trim()
// The panel gives distance, year and radius at its head, so the lead does without them
const brief = s => {
  const n = s.replace(/, orbiting Ignis Prime and Umbra Magna at (?:a|an average) distance of [\d.]+ astronomical units?(?: every [\d,.]+ sidereal days)?/, '').replace(/With a (?:mean )?radius of (?:only )?[\d,]+ kilomet(?:er|re)s, (\w)/, (_, c) => c.toUpperCase()).replace(/ \([\d.]+ m\/s²\)/, '')
  if (n.length > s.length - 60 || /[\d.]+ astronomical unit|radius of/.test(n)) throw new Error('the lead has changed shape: ' + s.slice(0, 200))
  return n
}
const out = {}
for (const id of ['hephae', 'surtara', 'avium', 'baunerth', 'argentis', 'celithea']) {
  const [, head, ...rest] = readFileSync(DIR + id + '.md', 'utf8').split(/^---$/m)
  const facts = {}
  let key = null
  for (const l of head.split('\n')) {
    const one = l.match(/label: "([^"]+)", value: "([^"]+)"/), open = l.match(/^\s+- label: "([^"]+)"/), item = l.match(/^\s+- "([^"]+)"/)
    if (one) { facts[one[1]] = one[2]; key = null } else if (open) facts[(key = open[1])] = []
    else if (item && key) facts[key].push(item[1])
  }
  if (Object.keys(facts).length < 15) throw new Error(id + ': the infobox was not read')
  out[id] = { about: brief(plain(rest.join('---').trim().split('\n\n')[0])), facts }
}
writeFileSync('src/data/ignis-facts.json', JSON.stringify(out, null, 1) + '\n')
console.log(Object.entries(out).map(([k, v]) => k + ' ' + Object.keys(v.facts).length).join(', '))
