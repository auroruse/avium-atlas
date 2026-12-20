import { defineConfig, type Plugin } from 'vite'
import { readFileSync, writeFileSync, renameSync } from 'fs'
import { join, resolve } from 'path'
import { spawn } from 'child_process'
// @ts-expect-error plain Node script, no types
import { writeExports } from './scripts/toes.mjs'

// The placer's Save button writes straight into src/data instead of pushing three
// downloads through the browser. A page cannot write to disk on its own, so the
// dev server does it: Save POSTs the JSON here and this hands it to fs.
//
// Dev only — configureServer never runs for a build, so nothing like this exists
// in the deployed site. The filename is checked against a fixed list rather than
// joined straight onto a path, because the body of a POST is not something to
// hand to the filesystem on trust.
// TOES writes its sheets (toes/<sheet>.tsv, sent as text) and their formatting;
// the placers write where things stand. cities.json, nations.tsv, cities.tsv and
// coordinates.tsv are not on the list: they are written from these, below.
const SAVEABLE = new Set([
  'places.json', 'labels.json', 'stations.json', 'features.json', 'river-names.json',
  'toes/nations.tsv', 'toes/cities.tsv', 'toes/nations.format.json', 'toes/cities.format.json',
  'toes/universities.tsv', 'toes/universities.format.json',
])

function placerSave(): Plugin {
  const dir = resolve(import.meta.dirname, 'src/data')
  return {
    name: 'avium-placer-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__save', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          return res.end('POST only')
        }
        let body = ''
        req.on('data', chunk => (body += chunk))
        req.on('end', () => {
          try {
            // One Save is one request carrying every file. Each file written makes
            // Vite reload the page, so a save sent a file at a time could be cut off
            // by its own first reload with the rest still unsent.
            type Item = { file: string; data?: unknown; text?: string }
            const parsed = JSON.parse(body) as Item | { files: Item[] }
            const items = 'files' in parsed ? parsed.files : [parsed]
            for (const it of items) if (!SAVEABLE.has(it.file)) throw new Error(`refusing to write ${it.file}`)
            // every file goes beside its target and is checked before any is renamed
            // over the data, so a failure leaves all of them as they were
            const staged = items.map(it => {
              const out = typeof it.text === 'string' ? it.text : JSON.stringify(it.data, null, 2) + '\n'
              const path = join(dir, it.file)
              writeFileSync(path + '.tmp', out)
              if (readFileSync(path + '.tmp', 'utf8') !== out) throw new Error(`could not verify ${it.file}`)
              return path
            })
            for (const path of staged) renameSync(path + '.tmp', path)
            // nations.tsv, cities.tsv, cities.json and coordinates.tsv are written
            // from TOES and the placements, so they follow every save here rather
            // than being left for someone to remember
            writeExports(dir)
            res.setHeader('content-type', 'application/json')
            res.end(JSON.stringify({ ok: true, files: items.map(it => it.file) }))
          } catch (err) {
            res.statusCode = 400
            res.end(String(err))
          }
        })
      })
    },
  }
}

// The places table and the tile versions go out with the site, beside the page, for
// anything that draws on the map without running it: the football engine reads its
// Atlas and its editors' city list from here, so a city placed on the map reaches it
// with this deploy. The table is written again first, so what goes out is what
// cities.json and labels.json say now. cities.json goes too, as the map draws it: the
// engine's club books take each city's population and product from it when a season closes.
function publishPlaces(): Plugin {
  const dir = resolve(import.meta.dirname, 'src/data')
  return {
    name: 'avium-publish-places',
    apply: 'build',
    generateBundle() {
      writeExports(dir)
      for (const fileName of ['coordinates.tsv', 'tiles.json', 'cities.json'])
        this.emitFile({ type: 'asset', fileName, source: readFileSync(join(dir, fileName), 'utf8') })
    },
  }
}

// A photograph dropped into src/assets/cities gets its panel crop, card and skyline
// focus (scripts/thumbs.mjs, incremental) and the page reloads, so a city's
// banners follow the file without restarting the dev server. The same for a range's
// or a peak's picture (src/assets/ranges, src/assets/peaks) and their crops.json.
function cityPhotos(): Plugin {
  const dirs = ['cities', 'ranges', 'peaks'].map(d => resolve(import.meta.dirname, 'src/assets', d))
  return {
    name: 'avium-city-photos',
    apply: 'serve',
    configureServer(server) {
      server.watcher.add(dirs)
      let t: ReturnType<typeof setTimeout> | undefined
      let running = false
      let again = false
      const run = () => {
        if (running) { again = true; return }
        running = true
        spawn('node', ['scripts/thumbs.mjs'], { cwd: import.meta.dirname, stdio: 'inherit' }).on('close', () => {
          running = false
          if (again) { again = false; return run() }
          server.ws.send({ type: 'full-reload' })
        })
      }
      const hit = (f: string) => {
        if (!dirs.some(d => f.startsWith(d + '/')) || !/\.(png|jpe?g|webp)$|crops\.json$/i.test(f)) return
        clearTimeout(t)
        t = setTimeout(run, 600)
      }
      server.watcher.on('add', hit).on('change', hit).on('unlink', hit)
    },
  }
}

// The Ward Placer (?dev) keeps Shinkeisei's ward centres in src/data/shinkeisei-centres.json
// and has the wards grown around them by topo/scripts/shinkeisei_wards.py, which writes
// src/data/shinkeisei-wards.json (about two seconds). GET hands the page both files; POST
// takes the centres, writes them, regrows and hands back the new wards. The page fetches
// them here instead of importing them, so a regrow does not reload it.
function wardPlacer(): Plugin {
  const dir = resolve(import.meta.dirname, 'src/data')
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), 'utf8'))
  let running: Promise<string> = Promise.resolve('')
  const grow = () =>
    new Promise<string>((done, fail) => {
      let log = ''
      const py = spawn('topo/.venv/bin/python', ['topo/scripts/shinkeisei_wards.py', 'centres'], { cwd: import.meta.dirname })
      py.stdout.on('data', d => (log += d))
      py.stderr.on('data', d => (log += d))
      py.on('error', fail)
      py.on('close', code => (code === 0 ? done(log.trim()) : fail(new Error(log.trim() || `exit ${code}`))))
    })
  return {
    name: 'avium-ward-placer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__wards', (req, res) => {
        const send = (code: number, body: unknown) => {
          res.statusCode = code
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(body))
        }
        if (req.method === 'GET') {
          try { return send(200, { centres: read('shinkeisei-centres.json'), city: read('shinkeisei-wards.json') }) }
          catch (err) { return send(500, { error: String(err) }) }
        }
        if (req.method !== 'POST') return send(405, { error: 'GET or POST' })
        let body = ''
        req.on('data', chunk => (body += chunk))
        req.on('end', () => {
          let centres: { name: string; x: number; y: number; [k: string]: unknown }[]
          try {
            centres = JSON.parse(body).centres
            const ok = Array.isArray(centres) && centres.length <= 400 &&
              centres.every(c => typeof c.name === 'string' && c.name.trim() && Number.isFinite(c.x) && Number.isFinite(c.y))
            if (!ok) throw new Error('centres: a list of { name, x, y }')
          } catch (err) { return send(400, { error: String(err) }) }
          // one regrow at a time, each on the centres as they stood when it began
          running = running.catch(() => '').then(() => {
            // fields the placer does not edit (native script, type) ride through as they came
            const out = JSON.stringify(centres.map(c => ({ ...c, name: c.name.trim(), x: +c.x.toFixed(2), y: +c.y.toFixed(2) })), null, 1) + '\n'
            const path = join(dir, 'shinkeisei-centres.json')
            writeFileSync(path + '.tmp', out)
            renameSync(path + '.tmp', path)
            return grow()
          })
          running.then(log => send(200, { ok: true, log, city: read('shinkeisei-wards.json') }), err => send(500, { error: String(err.message ?? err) }))
        })
      })
    },
  }
}

// The Landmark Placer (?dev) keeps the landmarks in src/data/landmarks.json. GET hands the page
// the file, POST writes it whole; the page fetches it here instead of importing it, so a save
// does not reload it.
const LANDMARK_KINDS = ['park', 'station', 'airport', 'port', 'school', 'landmark', 'castle', 'hq', 'shrine', 'museum', 'stadium', 'government', 'research']
function landmarkPlacer(): Plugin {
  const path = resolve(import.meta.dirname, 'src/data/landmarks.json')
  return {
    name: 'avium-landmark-placer',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__landmarks', (req, res) => {
        const send = (code: number, body: unknown) => {
          res.statusCode = code
          res.setHeader('content-type', 'application/json')
          res.end(JSON.stringify(body))
        }
        if (req.method === 'GET') {
          try { return send(200, { landmarks: JSON.parse(readFileSync(path, 'utf8')) }) }
          catch (err) { return send(500, { error: String(err) }) }
        }
        if (req.method !== 'POST') return send(405, { error: 'GET or POST' })
        let body = ''
        req.on('data', chunk => (body += chunk))
        req.on('end', () => {
          try {
            const list = JSON.parse(body).landmarks as { name: string; kind: string; x: number; y: number; [k: string]: unknown }[]
            const ok = Array.isArray(list) && list.length <= 5000 && list.every(l =>
              typeof l.name === 'string' && l.name.trim() && LANDMARK_KINDS.includes(l.kind) && Number.isFinite(l.x) && Number.isFinite(l.y))
            if (!ok) throw new Error('landmarks: a list of { name, kind, x, y }')
            const out = JSON.stringify(list.map(l => ({ ...l, name: l.name.trim(), x: +l.x.toFixed(2), y: +l.y.toFixed(2) })), null, 1) + '\n'
            writeFileSync(path + '.tmp', out)
            renameSync(path + '.tmp', path)
            send(200, { ok: true })
          } catch (err) { send(400, { error: String(err) }) }
        })
      })
    },
  }
}

// The Landmark Placer and the Ward Placer write their files while the page runs, and the page reads them through
// /__landmarks and /__wards, never as modules. But the build's own `import()` of them (landmarks.ts, city.ts) puts them
// in Vite's module graph, so every save reloaded the page (the user, 20 Dec 2026: "Why does the map reload every time
// I place a landmark in Shinkeisei"). The dev server leaves changes to them alone.
function placerFilesStay(): Plugin {
  const files = ['landmarks.json', 'shinkeisei-wards.json', 'shinkeisei-centres.json'].map(f => resolve(import.meta.dirname, 'src/data', f))
  return {
    name: 'avium-placer-files-stay',
    apply: 'serve',
    handleHotUpdate({ file }) {
      if (files.includes(resolve(file))) return []
    },
  }
}

export default defineConfig({
  base: './',
  build: { outDir: 'dist' },
  plugins: [placerSave(), publishPlaces(), cityPhotos(), wardPlacer(), landmarkPlacer(), placerFilesStay()],
})
