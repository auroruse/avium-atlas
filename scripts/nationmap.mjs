// No shebang, for the same reason as areas.mjs: tile.mjs imports it.
//
// Writes public/nations.png, a quarter-size lookup (1500 px, one byte a texel)
// of whose territory every point is, and src/data/nationmap.json, the names
// those bytes stand for (byte n is names[n - 1]; 0 is sea or unclaimed land).
// Derived from layers/borders-6000.png and the cities by territories() in
// areas.mjs, never hand-edited. The app reads it to say which nations a
// mountain range runs through (Geography, 19 Dec 2026).
import sharp from 'sharp'
import { writeFileSync } from 'fs'
import { join, resolve } from 'path'
import { territories } from './areas.mjs'

const CONTENT = 6000
const LOOKUP = 1500
const STEP = CONTENT / LOOKUP

export async function writeNationMap(root = resolve(import.meta.dirname, '..')) {
  const t = await territories(root)
  if (!t) return null
  const { W, label, comps } = t
  const names = [...new Set(comps.map(c => c.owner).filter(Boolean))].sort()
  if (names.length > 255) throw new Error(`nationmap: ${names.length} nations will not fit in a byte`)
  const idx = new Map(names.map((n, i) => [n, i + 1]))
  const look = Buffer.alloc(LOOKUP * LOOKUP)
  for (let j = 0; j < LOOKUP; j++) {
    for (let i = 0; i < LOOKUP; i++) {
      const l = label[Math.floor((j + 0.5) * STEP) * W + Math.floor((i + 0.5) * STEP)]
      const o = l >= 0 ? comps[l].owner : null
      look[j * LOOKUP + i] = o ? idx.get(o) : 0
    }
  }
  await sharp(look, { raw: { width: LOOKUP, height: LOOKUP, channels: 1 } }).png({ compressionLevel: 9 }).toFile(join(root, 'public', 'nations.png'))
  writeFileSync(join(root, 'src', 'data', 'nationmap.json'), JSON.stringify({ lookup: LOOKUP, names }) + '\n')
  return { nations: names.length }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await writeNationMap()
  console.log(r ? `nationmap — ${r.nations} nations` : 'nationmap — no borders-6000.png')
}
