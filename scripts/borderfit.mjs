// No shebang: tile.mjs imports this, and esbuild will not bundle a module that
// starts with one.
//
// Fits the borders as drawn to the rivers. layers/borders-drawn.PNG is the
// drawing, exported from ibis at 6000px, and nothing here writes to it; the map's
// layers/borders.PNG (12000px) and layers/borders-6000.PNG are made from it:
//
//   topo/scripts/riverborders.py   the drawn line onto any river within 3px, on the 6000 grid
//   topo/scripts/citybanks.py      dots left in a river, or across one, onto their own bank
//   scripts/toes.mjs               the city exports, if a dot moved
//   topo/scripts/borders12.py      at 12000px, down the middle of the river
//
// tile.mjs runs this whenever the drawing differs from the one the fit was last
// made from, so exporting the layer from ibis and starting the app is the whole
// of it. `npm run borders` runs it regardless and tiles the borders after: it fits
// the part of the map the drawing changed in (topo/scripts/fitregion.py), and the
// whole map when the drawing has not changed, so dots moved into a river still go
// back onto their bank.
import { spawnSync } from 'child_process'
import { createHash } from 'crypto'
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'
import { writeExports } from './toes.mjs'

const root = resolve(import.meta.dirname, '..')
const drawnPath = join(root, 'layers', 'borders-drawn.png')
const fitPath = join(root, 'layers', 'borders.png')
const stampPath = join(root, '.borderfit.json')
const topo = join(root, 'topo')
const python = join(topo, '.venv', 'bin', 'python')

// The drawing and the rivers both decide the fit, so a new river layer refits too
function riversSig() {
  const rivers = join(root, 'layers', 'rivers.png')
  return existsSync(rivers) ? createHash('sha256').update(readFileSync(rivers)).digest('hex').slice(0, 16) : ''
}

function signature() {
  const h = createHash('sha256').update(readFileSync(drawnPath))
  const rivers = join(root, 'layers', 'rivers.png')
  if (existsSync(rivers)) h.update(readFileSync(rivers))
  return h.digest('hex').slice(0, 16)
}

export function fitNeeded() {
  if (!existsSync(drawnPath)) return false
  if (!existsSync(fitPath)) return true
  const stamp = existsSync(stampPath) ? JSON.parse(readFileSync(stampPath, 'utf8')) : {}
  return stamp.sig !== signature()
}

function run(script, ...args) {
  console.log(`  ${script} ${args.join(' ')}`)
  const r = spawnSync(python, ['-I', join(topo, 'scripts', script), ...args], { cwd: join(topo, 'scripts'), stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`${script} failed (exit ${r.status}); layers/borders.PNG left as it was`)
}

export function fitBorders({ always = false } = {}) {
  if (!existsSync(drawnPath)) {
    console.log('skip border fit — layers/borders-drawn.PNG not found')
    return false
  }
  if (!existsSync(python)) {
    console.log('skip border fit — topo/.venv not set up; layers/borders.PNG left as it was')
    return false
  }
  const t = Date.now()
  const lastDrawn = join(topo, 'work', 'fit_drawn_last.PNG')
  const stamp = existsSync(stampPath) ? JSON.parse(readFileSync(stampPath, 'utf8')) : {}
  if (!process.argv.includes('--full') && stamp.rsig && stamp.rsig === riversSig()) {
    console.log('fitting the changed part of the map (npm run borders -- --full for all of it)...')
    const r = spawnSync(python, ['-I', join(topo, 'scripts', 'fitregion.py')], { cwd: join(topo, 'scripts'), stdio: 'inherit' })
    // 4: the drawing has not changed since the last fit. From tile.mjs that is the end of it; `npm run borders` asked
    // for a fit, so it gets the whole map (the dots in rivers are the only thing left that can need one)
    if (r.status === 4 && !always) {
      writeFileSync(stampPath, JSON.stringify({ sig: signature(), rsig: riversSig() }, null, 2) + '\n')
      return true
    }
    if (r.status === 0) {
      run('citynations.py', 'write')
      const w = writeExports()
      console.log(`  exports written: ${w.cities} cities (${w.placed} placed)`)
      writeFileSync(stampPath, JSON.stringify({ sig: signature(), rsig: riversSig() }, null, 2) + '\n')
      console.log(`  fitted (${((Date.now() - t) / 1000).toFixed(0)}s); reports for the piece in topo/work/riverborders_report.txt, citybanks_report.txt, borders12_report.txt`)
      return true
    }
    if (r.status === 4) console.log('  the drawing has not changed: fitting the whole map')
    else if (r.status === 3) console.log('  falling back to the whole map')
    else throw new Error(`fitregion.py failed (exit ${r.status}); layers/borders.PNG left as it was`)
  }
  console.log('fitting the borders to the rivers...')
  run('riverborders.py')
  run('citybanks.py', 'write')
  // every city in its own TOES nation's land, out of the rivers (user, 18 Dec 2026), after citybanks.py, which goes by the drawing
  run('citynations.py', 'write')
  const r = writeExports()
  console.log(`  exports written: ${r.cities} cities (${r.placed} placed)`)
  run('borders12.py')
  copyFileSync(drawnPath, lastDrawn)
  writeFileSync(stampPath, JSON.stringify({ sig: signature(), rsig: riversSig() }, null, 2) + '\n')
  console.log(`  fitted (${((Date.now() - t) / 1000).toFixed(0)}s); reports in topo/work/riverborders_report.txt, citybanks_report.txt, borders12_report.txt`)
  return true
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  fitBorders({ always: true })
  const r = spawnSync(process.execPath, [join(root, 'scripts', 'tile.mjs'), 'borders'], { stdio: 'inherit' })
  process.exit(r.status ?? 1)
}
