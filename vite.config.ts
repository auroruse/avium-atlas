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

export default defineConfig({
  base: './',
  build: { outDir: 'dist' },
  plugins: [placerSave(), publishPlaces(), cityPhotos()],
})
