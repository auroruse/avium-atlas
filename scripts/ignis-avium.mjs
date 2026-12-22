// Avium's globe for the Ignis System: the Satellite map (layers/hybrid.png) taken
// off the Atlas's projection and laid out by latitude and longitude, 4096 x 2048,
// with open water in the alpha channel (for the sea's glint). Writes
// src/assets/ignis/avium.webp. Run again when the Satellite map changes:
//   node scripts/ignis-avium.mjs
import sharp from 'sharp'
import { mkdir } from 'node:fs/promises'

const S = 12000, W = 4096, H = 2048
const src = await sharp('layers/hybrid.png', { limitInputPixels: false }).resize(S, S, { kernel: 'cubic' }).removeAlpha().raw().toBuffer()
const out = Buffer.alloc(W * H * 4)
const O = S / 2, R = Math.hypot(O, O), Q = Math.SQRT1_2
// the same projection as fromGeo in src/main.ts
const at = (lat, lon) => {
  const v = (lat / 90) * R
  const u = (lon / 180) * (R - Math.abs(v))
  return [O + (u - v) * Q, O - (u + v) * Q]
}
for (let j = 0; j < H; j++) {
  const lat = 90 - ((j + 0.5) / H) * 180
  for (let i = 0; i < W; i++) {
    const lon = ((i + 0.5) / W) * 360 - 180
    const [x, y] = at(lat, lon)
    const x0 = Math.max(0, Math.min(S - 2, Math.floor(x - 0.5))), y0 = Math.max(0, Math.min(S - 2, Math.floor(y - 0.5)))
    const fx = Math.max(0, Math.min(1, x - 0.5 - x0)), fy = Math.max(0, Math.min(1, y - 0.5 - y0))
    const a = (y0 * S + x0) * 3, b = a + S * 3, o = (j * W + i) * 4
    for (let c = 0; c < 3; c++)
      out[o + c] = Math.round((src[a + c] * (1 - fx) + src[a + 3 + c] * fx) * (1 - fy) + (src[b + c] * (1 - fx) + src[b + 3 + c] * fx) * fy)
    const [r, g, bl] = [out[o], out[o + 1], out[o + 2]]
    // water: blue well over red. Never 0, or the encoder drops the color under it
    out[o + 3] = 128 + Math.round(127 * Math.max(0, Math.min(1, (bl - r - 14) / 26)) * (bl >= g ? 1 : 0.4))
  }
}
await mkdir('src/assets/ignis', { recursive: true })
const info = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 84, alphaQuality: 70 }).toFile('src/assets/ignis/avium.webp')
console.log('avium.webp', (info.size / 1024).toFixed(0) + ' KB')
