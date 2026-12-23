// The Ignis System in 3D: where everything is at a given moment, the camera, and
// the drawing (shaders.ts). It knows nothing of the page round it; ignis.ts puts
// the rings, the dock and the panel over it.
//
// Ignis Prime, the planets and the moons are to one scale, true to each other:
// the star is twelve Baunerths across and Baunerth twelve Aviums. Its own size is
// worked out from 1 L☉ and 7,650 K, 886,000 km. Umbra Magna alone is enlarged,
// to a speck: at its true 21 km it could not be seen. Distances are in the right order and lean the right way,
// but squeezed (AU to the power 0.6, show.a in src/data/ignis.json), or
// Celithea would be out of sight of everything else. Periods, tilts and the
// pair's 4.1 to 1 balance are the Talopedia's.
import data from '../data/ignis.json'
import { VERT, NOISE3, GALAXY, DUST, GROUNDS, bake, CLOUDS, SCENE, ROCK_VERT, ROCK_FRAG, ORBIT_VERT, ORBIT_FRAG, HAZE, HAZE_OVER, STREAM_VERT, STREAM_FRAG, STREAM_STEPS, STRANDS, JETS, SHEET_VERT, SHEET_FRAG, DOWN, UP, TONE, FINISH } from './shaders'

export interface Body {
  id: string; name: string; kind: string; type: string; of?: string
  au?: number; period?: number; km?: number; tilt?: number; day?: number; moons?: number; angle?: number
  orbit?: [ecc: number, tilt: number, node: number, near: number] // the last two, where it rises through the planets' plane and where it is nearest, are not on record; Surtara's node is where its transits of 1761, 1769 and 1963 need it; Celithea's has it close to the dust in the 1930s
  show?: { a: number; r: number }
}
export const BODIES = data.bodies as Body[]
export const bodyOf = (id: string) => BODIES.find(b => b.id === id)!
type V3 = [number, number, number]
const EPOCH = Date.parse(data.epoch), DAY = 86_400_000, TAU = Math.PI * 2, RAD = Math.PI / 180
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

const PLANETS = BODIES.filter(b => b.kind === 'planet')
// Each planet's path round the barycenter: which way its plane faces, the way to its
// nearest point, and where along it the planet is at a given day. Its ellipse has its
// true shape, at the size the squeezed distances give it
const PATHS = PLANETS.map(p => {
  const [e, tilt, node, near] = p.orbit!, o = node * RAD, i = tilt * RAD, N: V3 = [Math.cos(o), 0, -Math.sin(o)], M: V3 = [-Math.sin(o) * Math.cos(i), Math.sin(i), -Math.cos(o) * Math.cos(i)]
  const way = (long: number): V3 => { const u = long - o; return add([N[0] * Math.cos(u), N[1] * Math.cos(u), N[2] * Math.cos(u)], M, Math.sin(u)) }, size = p.show!.a * (1 - e * e)
  const v0 = (p.angle! - near) * RAD, E0 = 2 * Math.atan(Math.sqrt((1 - e) / (1 + e)) * Math.tan(v0 / 2)), M0 = E0 - e * Math.sin(E0)
  const at = (day: number): V3 => {
    const m = M0 + (day / p.period!) * TAU; let E = m; for (let k = 0; k < 4; k++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E))
    const v = 2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2)), w = way(v + near * RAD), r = size / (1 + e * Math.cos(v)); return [w[0] * r, w[1] * r, w[2] * r]
  }
  return { e, size, near: way(near * RAD), up: norm(cross(N, M)), at }
})
// Which way each axis leans. Avium's is set so the north leans from the star on
// 21 December; Celithea's so that its north leans
// away from the star between the equinoxes of 1925 and 1939, the most in mid-1932;
// the others are not on record.
const LEAN: Record<string, number> = { hephae: 0, surtara: 70, baunerth: 200, kifune: 130 }
{
  const a = bodyOf('avium')
  const c = bodyOf('celithea')
  LEAN.celithea = c.angle! + ((Date.parse('1932-06-01T00:00:00Z') - EPOCH) / DAY / c.period!) * 360
  LEAN.avium = a.angle! + ((Date.parse('1936-12-21T12:00:00Z') - EPOCH) / DAY / a.period!) * 360
}

// Kifune is two worlds going round each other: Hikoboshi is the planet as far as the
// shader is concerned, and Orihime stands among the moons. Where the two are
// measured from is the point they both go round. The Talopedia's lengths, in km
const KM = bodyOf('avium').show!.r / 6371
const PAIR = { apart: 8600 * KM, hikoboshi: 4122 * KM, orihime: 2600 * KM, reach: 6922 * KM }

// The moons on record, drawn: six have names, the rest are counted only and cannot be
// opened. Few sizes or distances are on record: Selene has our Moon's proportions,
// the Avellinian four those of Jupiter's, save Taurelia, which has Mars's size; Chione's
// distance and period are the Talopedia's (a and r in the planet's own radii, period in days).
// `level`: it keeps to the plane of its planet's equator, as one formed there does
interface Moon { id: string | null; planet: number; a: number; r: number; period: number; phase: number; tilt: number; node: number; tint: V3; level?: boolean }
const seed = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const MOONS: Moon[] = []
const ORBITS: Record<string, Partial<Moon>[]> = {
  avium: [{ id: 'selene', a: 60, r: 0.27, period: 27.3, phase: 0.93, tilt: 5, tint: [1, 1, 1] }],
  baunerth: [
    { id: 'virella', a: 6.5, r: 0.0245, period: 1.19, phase: 0.08, level: true },
    { id: 'corvessia', a: 10.3, r: 0.021, period: 2.39, phase: 0.42, level: true },
    { id: 'taurelia', a: 16.4, r: 0.0457, period: 4.77, phase: 0.8, level: true },
    { id: 'nuova-efricia', a: 26.3, r: 0.0325, period: 9.7, phase: 0.27, level: true },
    // thirteen of the 120 it has caught, most of them going round backward; drawn far nearer than they are
    ...Array.from({ length: 13 }, (_, k) => ({ a: 30 + 13 * seed(k + 40), r: 0.0009 + 0.0022 * seed(k + 60) ** 3, period: (k % 5 ? -1 : 1) * 0.0718 * (30 + 13 * seed(k + 40)) ** 1.5, tilt: (seed(k + 80) - 0.5) * 80 })),
  ],
  kifune: [{ id: 'orihime', a: PAIR.apart / bodyOf('kifune').show!.r, r: PAIR.orihime / bodyOf('kifune').show!.r, period: 9.07 / 24, phase: 0.3, level: true }],
  celithea: [
    { id: 'chione', a: 3.5, r: 0.0085, period: 0.842, phase: 0.62, level: true, tint: [1.5, 1.62, 1.72] },
    ...[[6.6, 0.0135], [10.4, 0.017], [16.8, 0.0115]].map(([a, r]) => ({ a, r, level: true })),
    ...[2.79, 2.95, 3.11].map(a => ({ a, r: 0.0014, level: true })), // between the rings
    ...[23, 26.5, 29, 33, 36].map((a, k) => ({ a, r: 0.0011 + 0.0008 * seed(k + 20), period: (k % 2 ? -1 : 1) * 0.1286 * a ** 1.5, tilt: (seed(k + 30) - 0.5) * 80 })),
  ],
}
const BOUND: [number, number, number][] = PLANETS.map((p, i) => {
  const from = MOONS.length, r = p.show!.r
  ;(ORBITS[p.id] ?? []).forEach((m, k) => {
    const s = (n: number) => seed(i * 100 + k * 10 + n)
    MOONS.push({ id: null, planet: i, phase: s(3), tilt: 0, node: s(5) * 360, tint: [0.85 + s(6) * 0.2, 0.85 + s(7) * 0.12, 0.8 + s(8) * 0.2], ...m, period: m.period ?? 0.1286 * m.a! ** 1.5, a: m.a! * r, r: m.r! * r })
  })
  const mine = MOONS.slice(from)
  return [from, mine.length, mine.length ? Math.max(...mine.map(m => m.a + m.r)) * 1.01 : 0]
})

// The shader follows light round Umbra Magna through empty space, for speed: the
// star has to stand clear of the hole's reach (15 of its horizons)
{
  const [s, b] = [bodyOf('ignis-prime').show!, bodyOf('umbra-magna').show!]
  if (s.a + b.a - s.r < b.r * 15) throw new Error("Ignis Prime stands within Umbra Magna's reach: the ray loop in SCENE must look for it again")
}

// Too far off to show a disc, a planet is a point of light in its own color
const GLINT = BODIES.filter(b => b.kind === 'planet' || b.kind === 'moon').map(b => ({ b, c: ({ hephae: [0.62, 0.58, 0.54], surtara: [1, 0.6, 0.22], avium: [0.3, 0.6, 1.1], baunerth: [0.94, 0.97, 1], kifune: [0.9, 0.95, 1.02], celithea: [0.16, 0.82, 0.62], chione: [0.85, 0.95, 1.05], virella: [0.72, 0.85, 0.3], corvessia: [0.36, 0.42, 0.52], taurelia: [0.34, 0.62, 0.78], 'nuova-efricia': [0.82, 0.7, 1] } as Record<string, number[]>)[b.id] ?? [0.8, 0.82, 0.86] }))

// which painted ground a moon has: the gray one, one of the Avellinian four, Orihime's own, or
// (unnamed) the gray one on a lump
const GROUND: Record<string, number> = { selene: 0, virella: 1, corvessia: 2, taurelia: 3, 'nuova-efricia': 4, chione: 5, orihime: 6 }

// which way each lump is longest
const LONG = MOONS.flatMap((_, i) => norm([seed(i * 3.1 + 900) - 0.5, seed(i * 3.1 + 901) - 0.5, seed(i * 3.1 + 902) - 0.5]))

export interface Pick { id: string; x: number; y: number; r: number; depth: number; hidden: boolean }
export interface View { target: V3; dist: number; yaw: number; pitch: number }
export const HOME: View = { target: [13.5, 0, -2.2], dist: 45, yaw: -8, pitch: 21 }
// the ground each planet is opened on: the Hadean Basin, the Surtaran Alps, the supercontinent, the largest storm
const SHOWN: Record<string, [number, number]> = { hephae: [31, 32], surtara: [-7, -2], avium: [12, 25], baunerth: [6, -8] }
const CRATER = 9
const DAY_SECONDS = 180
const FOV = 36
const MOON_STRIPS = 256
// the pictures the scene needs: Avium's ground, and its cities' lights by place
export interface Light { lat: number; lon: number; pop: number }
export interface Assets { avium: TexImageSource; surtara: TexImageSource; surtaraRelief: TexImageSource; baunerth: TexImageSource; taurelia: TexImageSource; kifune: TexImageSource; kifuneRelief: TexImageSource; ice: ImageBitmap; lights: Light[] }

export class IgnisScene {
  gl: WebGL2RenderingContext
  view: View = structuredClone(HOME)
  goal: View = structuredClone(HOME)
  focus: string | null = null
  hover: string | null = null
  loose = false // its panel is closed: still followed, until zoomed well away from
  lines = 1 // how plainly the orbits are drawn, and that as it stands on the way there
  private drawn = 1
  private thin = 0 // how far the dust round the disc has drawn back from an open body
  shift: [number, number] = [0, 0] // moves the picture off center, in half-heights, to clear the sidebar
  scale = 1
  ready = false
  private pos = new Map<string, V3>()
  private moonPos: V3[] = []
  private moonAng = MOONS.map(m => m.phase * TAU)
  private moonTurn = MOONS.map((m, i) => (m.id === 'orihime' ? 0 : i))
  private spin = PLANETS.map((_, i) => i * 1.3)
  private lit = new Float32Array(6)
  private prog: Record<string, { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }> = {}
  private tex: Record<string, WebGLTexture> = {}
  private fb: { f: WebGLFramebuffer; t: WebGLTexture; w: number; h: number; d?: WebGLTexture }[] = []
  private haze!: { f: WebGLFramebuffer; t: WebGLTexture; w: number; h: number; over: WebGLFramebuffer } // the dust round the disc, and the picture without its depth, to lay it on
  private rocks!: { vao: WebGLVertexArrayObject; n: number; count: number }
  private w = 0; private h = 0
  private vao: WebGLVertexArrayObject
  private eye: V3 = [0, 0, 0]; private cam: [V3, V3, V3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  private small: boolean

  constructor(public canvas: HTMLCanvasElement, small = false) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' })
    if (!gl || !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('WebGL 2 is not available')
    this.gl = gl; this.small = small; this.vao = gl.createVertexArray()!
  }

  private build(name: string, vs: string, fs: string) {
    const gl = this.gl, p = gl.createProgram()!
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const h = gl.createShader(t)!; gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); (p as any)['s' + t] = h }
    gl.linkProgram(p); this.prog[name] = { p, u: {} }
  }
  // Wait until the graphics card has done all it was given, the page free meanwhile
  private async settled() {
    const gl = this.gl, s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    if (s) while (!gl.isContextLost() && gl.getSyncParameter(s, gl.SYNC_STATUS) !== gl.SIGNALED) await new Promise<void>(r => setTimeout(r, 4))
    gl.deleteSync(s)
  }
  // Wait for them all without holding the page up, then see that they are sound.
  // Firefox cannot say whether a program is ready (no KHR_parallel_shader_compile),
  // and asking for its link status there locks the page until it is: a fence behind
  // them says it instead
  private async built() {
    const gl = this.gl, side = gl.getExtension('KHR_parallel_shader_compile')
    if (side) while (Object.values(this.prog).some(q => !gl.getProgramParameter(q.p, side.COMPLETION_STATUS_KHR))) await new Promise<void>(r => setTimeout(r, 8))
    else await this.settled()
    for (const [name, { p }] of Object.entries(this.prog)) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(name + ': ' + gl.getProgramInfoLog(p) + '\n' + gl.getShaderInfoLog((p as any)['s' + gl.VERTEX_SHADER]) + '\n' + gl.getShaderInfoLog((p as any)['s' + gl.FRAGMENT_SHADER]))
  }
  private use(name: string) { const q = this.prog[name], gl = this.gl; gl.useProgram(q.p); return (n: string) => (n in q.u ? q.u[n] : (q.u[n] = gl.getUniformLocation(q.p, n))) }
  private texture(fmt: number, w: number, h: number, mips: boolean, repeatT = false) {
    const gl = this.gl, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texStorage2D(gl.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, fmt, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeatT || mips ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, repeatT ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    return t
  }
  private target(w: number, h: number, fmt: number, depth = false) {
    const gl = this.gl, t = this.texture(fmt, w, h, false), f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    let d: WebGLTexture | undefined
    if (depth) { d = this.texture(gl.DEPTH_COMPONENT24, w, h, false); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, d, 0) }
    return { f, t, w, h, d }
  }
  private tri() { this.gl.bindVertexArray(this.vao); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3) }

  // Everything painted once. In steps, a breath between them, so the page never
  // stalls while the section opens.
  async load(assets: Promise<Assets>, progress: (v: number) => void = () => {}) {
    const gl = this.gl, rest = () => this.settled(), strip = (s: number) => (s % 4 === 3 ? rest() : new Promise<void>(r => { gl.flush(); setTimeout(r, 0) })) // four strips at a time, so a slow card is never far behind
    this.build('noise', VERT, NOISE3); this.build('galaxy', VERT, GALAXY); this.build('dust', VERT, DUST); for (const g of GROUNDS) this.build(g, VERT, bake(g)); this.build('clouds', VERT, CLOUDS)
    this.build('scene', VERT, SCENE); this.build('rock', ROCK_VERT, ROCK_FRAG); this.build('orbit', ORBIT_VERT, ORBIT_FRAG); this.build('stream', STREAM_VERT, STREAM_FRAG); this.build('haze', VERT, HAZE); this.build('over', VERT, HAZE_OVER); this.build('sheet', SHEET_VERT, SHEET_FRAG); this.build('down', VERT, DOWN); this.build('up', VERT, UP); this.build('tone', VERT, TONE); this.build('finish', VERT, FINISH)
    await this.built(); progress(0.15); await rest()
    const f = gl.createFramebuffer()!, N = this.small ? 64 : 128
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND)
    const n3 = this.tex.noise = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_3D, n3); gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, N, N, N)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT], [gl.TEXTURE_WRAP_R, gl.REPEAT]] as const) gl.texParameteri(gl.TEXTURE_3D, k, v)
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, N, N); let u = this.use('noise')
    for (let z = 0; z < N; z++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, n3, 0, z); gl.uniform1f(u('uZ'), (z + 0.5) / N); this.tri() }
    const D = this.small ? 1024 : 2048, dust = this.tex.dust = this.texture(gl.RGBA8, D, D, true, true)
    const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dust, 0); gl.viewport(0, 0, D, D); this.use('dust'); this.tri(); gl.generateMipmap(gl.TEXTURE_2D)
    // the galaxy, six faces
    const cube = this.tex.gal = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.RGBA16F, 640, 640)
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_CUBE_MAP, k, v)
    gl.viewport(0, 0, 640, 640); u = this.use('galaxy'); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, n3); gl.uniform1i(u('tN'), 0)
    ;[[0, 0, -1, 0, -1, 0, 1, 0, 0], [0, 0, 1, 0, -1, 0, -1, 0, 0], [1, 0, 0, 0, 0, 1, 0, 1, 0], [1, 0, 0, 0, 0, -1, 0, -1, 0], [1, 0, 0, 0, -1, 0, 0, 0, 1], [-1, 0, 0, 0, -1, 0, 0, 0, -1]].forEach((m, i) => { gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, cube, 0); gl.uniformMatrix3fv(u('uFace'), false, m); this.tri() })
    progress(0.3); await rest()
    const paint = async (prog: string, w: number, names: string[], strips = w > 3072 ? 32 : 16) => {
      const h = w / 2, c = this.texture(gl.RGBA8, w, h, true), n = names[1] ? this.texture(gl.RGBA8, w, h, true) : null
      for (let s = 0; s < strips; s++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, n, 0)
        gl.drawBuffers(n ? [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1] : [gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST)
        const u = this.use(prog); gl.uniform2f(u('uSize'), w, h)
        gl.enable(gl.SCISSOR_TEST); gl.scissor(0, (h / strips) * s, w, h / strips); this.tri(); gl.disable(gl.SCISSOR_TEST); await strip(s)
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, null, 0); gl.drawBuffers([gl.COLOR_ATTACHMENT0])
      for (const [i, t] of [c, n].entries()) if (t) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); this.tex[names[i]] = t }
    }
    await paint('hephae', this.small ? 2048 : 4096, ['hep', 'hepN']) // finer than the rest: it is there to be explored
    progress(0.45)
    progress(0.6)
    progress(0.72)
    const a = await assets
    const put = (img: TexImageSource, w: number, h: number) => { const t = this.texture(gl.RGBA8, w, h, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); return t }
    this.tex.tau = put(a.taurelia, (a.taurelia as any).width, (a.taurelia as any).height); this.tex.bau = put(a.baunerth, (a.baunerth as any).width, (a.baunerth as any).height)
    {
      // Kifune's two grounds, packed one to a layer, and the ice between them
      const w = this.small ? 1024 : 2048, t = this.tex.kif = gl.createTexture()!, pic = [a.kifune, a.kifuneRelief].map(p => put(p, (p as any).width, (p as any).height)); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(w) + 1, gl.RGBA8, w, w / 2, 2)
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v)
      const u = this.use('kifune'); await rest(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.drawBuffers([gl.COLOR_ATTACHMENT0]); gl.viewport(0, 0, w, w / 2); gl.disable(gl.DEPTH_TEST); this.use('kifune'); gl.uniform2f(u('uSize'), w, w / 2)
      pic.forEach((p, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, p); gl.uniform1i(u(['uGround', 'uRelief'][i]), i) })
      for (let k = 0; k < 2; k++) { gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, t, 0, k); gl.uniform1f(u('uWhich'), k); this.tri() }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); for (const p of pic) gl.deleteTexture(p)
      const [X, Y, Z] = [80, 72, 56], c = document.createElement('canvas'); c.width = 640; c.height = 1008; const g = c.getContext('2d')!; g.drawImage(a.ice, 0, 0); const px = g.getImageData(0, 0, 640, 1008).data, d = new Uint8Array(X * Y * Z * 2)
      for (let z = 0, o = 0; z < Z; z++) for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) for (const down of [0, 504]) d[o++] = px[(((z >> 3) * Y + y + down) * 640 + (z & 7) * X + x) * 4]
      this.tex.ice = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_3D, this.tex.ice); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, X, Y, Z, 0, gl.RG, gl.UNSIGNED_BYTE, d); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_3D, k, v)
      await rest()
    }
    // the moons, in layers of one picture; the four with ground of their own are
    // painted once the section is up (paintOn), so they do not hold it back
    const Mo = this.small ? 1024 : 2048, layers = () => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(Mo) + 1, gl.RGBA8, Mo, Mo / 2, 6); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v); return t }
    this.tex.moo = layers(); this.tex.mooN = layers()
    const mf = gl.createFramebuffer()!, moonStrip = (layer: number, s: number, of: number) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, mf); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.tex.moo, 0, layer); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, this.tex.mooN, 0, layer); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1])
        gl.viewport(0, 0, Mo, Mo / 2); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); const u = this.use(GROUNDS[3 + layer]); gl.uniform2f(u('uSize'), Mo, Mo / 2)
        if (layer === 3) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.tau); gl.uniform1i(u('uGround'), 0) }
        gl.enable(gl.SCISSOR_TEST); gl.scissor(0, (Mo / 2 / of) * s, Mo, Mo / 2 / of); this.tri(); gl.disable(gl.SCISSOR_TEST)
    }
    const moonMips = (all = [this.tex.moo, this.tex.mooN]) => { for (const t of all) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.generateMipmap(gl.TEXTURE_2D_ARRAY) } }
    for (let s = 0; s < 16; s++) { moonStrip(0, s, 16); await strip(s) }
    // a program's first use holds the whole browser up while the card gets it ready,
    // so each is used once here, with a breath between, and not first on a journey
    for (let k = 1; k < 6; k++) { moonStrip(k, 0, MOON_STRIPS); await rest() }
    moonMips()
    for (let k = 1; k < 6; k++) for (let s = 1; s < MOON_STRIPS; s++) this.toPaint.push(() => moonStrip(k, s, MOON_STRIPS))
    this.toPaint.push(() => moonMips([this.tex.moo]), () => moonMips([this.tex.mooN]), () => { gl.deleteFramebuffer(mf); this.moonsUp = true })
    await paint('clouds', this.small ? 1024 : 2048, ['cld']); progress(0.85)
    {
      // Surtara's ground, from its two pictures, held only while it is laid out
      const pic = [a.surtara, a.surtaraRelief].map(p => put(p, (p as any).width, (p as any).height)), u = this.use('surtara'); await rest()
      pic.forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u(['uGround', 'uRelief'][i]), i) })
      gl.activeTexture(gl.TEXTURE2); await paint('surtara', this.small ? 2048 : 4096, ['sur', 'surN'], 1); gl.activeTexture(gl.TEXTURE0); for (const t of pic) gl.deleteTexture(t)
    }
    gl.deleteFramebuffer(f)
    this.tex.avi = put(a.avium, (a.avium as any).width, (a.avium as any).height)
    this.tex.city = put(this.cityLights(a.lights), 2048, 1024)
    this.makeRocks(); await rest()
    // and the whole picture once, unseen, for the same reason
    if (!this.w) this.resize(64, 64)
    this.place(EPOCH); this.move(0); this.draw(0); await rest()
    this.sheet({ mx: 0.5, my: 0.5, sx: 0, sy: 0, size: 1, turn: 0 }, 0, 0, 0); await rest()
    this.ready = true; progress(1)
  }

  // Avium by night: every city on the Atlas, as bright as it is large
  private cityLights(all: Assets['lights']) {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 1024; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 1024); g.globalCompositeOperation = 'lighter'
    for (const p of all) { const x = ((p.lon + 180) / 360) * 2048, y = ((90 - p.lat) / 180) * 1024, r = 0.9 + Math.min(4.2, Math.sqrt(p.pop / 1e6) * 1.1), k = Math.min(1, 0.28 + Math.log10(Math.max(p.pop, 1e4) / 1e4) * 0.24)
      const q = g.createRadialGradient(x, y, 0, x, y, r * 1.7); q.addColorStop(0, `rgba(255,255,255,${k})`); q.addColorStop(0.35, `rgba(255,255,255,${k * 0.5})`); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(x - 9, y - 9, 18, 18) }
    return c
  }

  private makeRocks() {
    const gl = this.gl, t = (1 + Math.sqrt(5)) / 2
    const vs = ([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]] as V3[]).map(norm)
    let fs = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]].map(f => f.map(i => vs[i]))
    fs = fs.flatMap(([a, b, c]) => { const m = norm(add(a, b)), n = norm(add(b, c)), o = norm(add(c, a)); return [[a, m, o], [m, b, n], [o, n, c], [m, n, o]] })
    const lump = (v: V3): V3 => { const k = 1 + 0.26 * Math.sin(v[0] * 4.1 + 1) * Math.sin(v[1] * 3.7 + 2) + 0.20 * Math.sin(v[2] * 5.3 + v[0] * 3) + 0.1 * Math.sin(v[1] * 9 + v[2] * 7); return [v[0] * k, v[1] * k, v[2] * k] }
    // each corner once, and the triangles by number: a sixth of the work
    const corner = new Map<string, number>(), at: V3[] = [], T = fs.flat().map(v => { const k = v.map(n => n.toFixed(5)).join(); let i = corner.get(k); if (i == null) { corner.set(k, (i = at.length)); at.push(v) } return i })
    const P = new Float32Array(at.flatMap(lump)), count = this.small ? 1800 : 6500, I = new Float32Array(count * 8)
    for (let i = 0; i < count; i++) {
      const s = (n: number) => seed(i * 9 + n + 5000)
      // loose drifts, thicker on some rings than others, and never a hard belt
      let r = 1.9 + s(1) ** 0.8 * 13.5; const drift = Math.sin(r * 2.1 + 0.6) * 0.5 + Math.sin(r * 4.7) * 0.3; if (s(2) > 0.55 + drift * 0.5) r = 1.9 + s(3) * 13.5
      const a = s(4) * TAU + (s(5) > 0.55 ? Math.sin(r * 5) * 0.4 : 0), size = 0.0045 + 0.027 * s(6) ** 7 + (s(12) > 0.985 ? 0.022 : 0)
      I.set([r, a, (s(7) - 0.5) * 0.22 * (0.4 + s(8)), size, 0.75 + s(9) * 0.6, 0.6 + s(10) * 0.5, 0.8 + s(11) * 0.5, s(12) * 10], i * 8)
    }
    const vao = gl.createVertexArray()!; gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, I, gl.STATIC_DRAW)
    for (let k = 0; k < 2; k++) { gl.enableVertexAttribArray(1 + k); gl.vertexAttribPointer(1 + k, 4, gl.FLOAT, false, 32, k * 16); gl.vertexAttribDivisor(1 + k, 1) }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(T), gl.STATIC_DRAW)
    gl.bindVertexArray(null); this.rocks = { vao, n: T.length, count }
  }

  // Put every body where it stands at an IC moment. dt is real seconds since the last
  // frame: planets turn and moons go round on one clock of their own, a day of
  // theirs in three minutes, forward or back as `rate` goes; the shader's ice and storms keep to it
  place(ic: number, dt = 0, rate = 0) {
    const d = (ic - EPOCH) / DAY
    const ring = (b: Body): V3 => { const a = b.angle! * RAD + (d / b.period!) * TAU; return [Math.cos(a) * b.show!.a, 0, -Math.sin(a) * b.show!.a] }
    for (const b of BODIES) if (b.show) this.pos.set(b.id, b.kind === 'planet' ? PATHS[PLANETS.indexOf(b)].at(d) : ring(b))
    const days = (dt * (rate < 0 ? -1 : 1)) / DAY_SECONDS
    PLANETS.forEach((p, i) => { this.spin[i] = (this.spin[i] + (days * 24 / p.day!) * TAU) % TAU })
    MOONS.forEach((m, i) => { this.moonAng[i] = (this.moonAng[i] + (days / m.period) * TAU) % TAU })
    // Kifune's two keep one face to each other, Hikoboshi as far on its side of the middle as it is heavy
    { const i = PLANETS.findIndex(p => p.id === 'kifune'); this.spin[i] = this.moonAng[BOUND[i][0]]; this.hikoboshi = add(this.at('kifune'), this.stand(i)[0], -PAIR.hikoboshi) }
    const level = PLANETS.map((_, i) => this.stand(i, 0))
    this.moonPos = MOONS.map((m, i) => {
      const c = this.solid(PLANETS[m.planet].id), a = this.moonAng[i], n = m.node * RAD, t = m.tilt * RAD, x = Math.cos(a), z = -Math.sin(a), y = z * Math.sin(t), zz = z * Math.cos(t), [X, , Z] = level[m.planet]
      const q: V3 = m.level ? add(add(c, X, x * m.a), Z, z * m.a) : [c[0] + (x * Math.cos(n) + zz * Math.sin(n)) * m.a, c[1] + y * m.a, c[2] + (-x * Math.sin(n) + zz * Math.cos(n)) * m.a]
      if (m.id) this.pos.set(m.id, q)
      return q
    })
  }
  private hikoboshi: V3 = [0, 0, 0]
  // where the ball the shader draws for a body is
  private solid(id: string): V3 { return id === 'kifune' ? this.hikoboshi : this.at(id) }
  // How a planet stands: its axis, and the directions its prime meridian and the
  // point 90 degrees west of it face
  private stand(i: number, s = this.spin[i]): [V3, V3, V3] {
    const p = PLANETS[i], l = LEAN[p.id] * RAD, t = p.tilt! * RAD, ax: V3 = [Math.sin(t) * Math.cos(l), Math.cos(t), -Math.sin(t) * Math.sin(l)]
    const x = norm(cross(ax, [0.01, 0.02, 1])), z = cross(x, ax), X = add([x[0] * Math.cos(s), x[1] * Math.cos(s), x[2] * Math.cos(s)], z, -Math.sin(s))
    return [X, ax, cross(X, ax)]
  }
  // Turn a planet so a place on it is in view and in daylight
  private face(id: string, lat: number, lon: number, yaw: number) {
    const i = PLANETS.findIndex(p => p.id === id), p = this.at(id), L = norm(add(this.at('ignis-prime'), p, -1)), v: V3 = [Math.sin(yaw * RAD), 0.2, Math.cos(yaw * RAD)], w = norm(add(v, L, 0.55))
    const q: V3 = [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.sin(lat * RAD), -Math.cos(lat * RAD) * Math.sin(lon * RAD)]
    let best = -2, at = 0
    for (let s = 0; s < TAU; s += 0.03) { const [X, Y, Z] = this.stand(i, s), k = dot(add(add([X[0] * q[0], X[1] * q[0], X[2] * q[0]], Y, q[1]), Z, q[2]), w); if (k > best) { best = k; at = s } }
    this.spin[i] = at
  }

  at(id: string): V3 { return this.pos.get(id)! }
  sizeOf(id: string): number { const b = bodyOf(id); return id === 'kifune' ? PAIR.reach : b.show ? b.show.r * (b.kind === 'hole' ? 2.6 : 1) : MOONS.find(m => m.id === id)!.r }

  // Go to a body and stay with it, seen from its lit side
  go(id: string | null, close = 5.2) {
    const other = !!this.focus && this.focus !== id
    this.focus = id; this.hold = null; this.loose = false
    if (!id) { this.goal = structuredClone(HOME); this.unwind(); return }
    const p = this.at(id), s = this.at('ignis-prime'), r = this.sizeOf(id), k = bodyOf(id).kind
    let yaw = (Math.atan2(p[0] - s[0], p[2] - s[2]) / RAD) + 180 + (id === 'celithea' ? 52 : -52) // Celithea from the side its north leans to, or the crown is out of sight
    // the pair side on, Umbra Magna to the right; and
    // the hole with the star beyond it, far enough back to see how small it is
    if (k === 'star' || k === 'hole') { const h = this.at('umbra-magna'); yaw = Math.atan2(h[0] - s[0], h[2] - s[2]) / RAD - (k === 'star' ? 72 : 36) }
    const away = other || this.view.dist > r * 12 || len(add(this.view.target, p, -1)) > r * 12 // come from elsewhere: it may be turned unseen
    if (SHOWN[id] && away) this.face(id, ...SHOWN[id], yaw)
    // Taurelia with its crater in view and in daylight (CRATER, its longitude)
    if (id === 'taurelia' && away) { const i = MOONS.findIndex(m => m.id === id), L = norm(add(s, p, -1)), w = add([Math.sin(yaw * RAD), 0, Math.cos(yaw * RAD)], L, 0.45); this.moonTurn[i] = CRATER * RAD - Math.atan2(-w[2], w[0]) + this.moonAng[i] }
    if (away) {
      const y = yaw * RAD, side: V3 = [Math.cos(y), 0, -Math.sin(y)], turn = (i: number, f: (X: V3) => number) => { let best = -9, at = 0; for (let s = 0; s < TAU; s += 0.03) { const k = f(this.stand(i, s)[0]); if (k > best) { best = k; at = s } } return at }
      // Kifune with both in view side by side, Orihime to the right and a little nearer; Celithea with the crown, and so the outer ring, leaning to one side
      if (id === 'kifune') { const i = PLANETS.findIndex(b => b.id === id); this.moonAng[BOUND[i][0]] = turn(i, X => dot(X, side) + 0.25 * dot(X, [Math.sin(y), 0, Math.cos(y)])) }
      // Chione with its rifts at the sunlit edge, so the jets stand against the dark
      if (id === 'chione') { const i = MOONS.findIndex(m => m.id === id), L = norm(add(s, p, -1)), v: V3 = [Math.sin(y), 0, Math.cos(y)], w = add(norm(add(L, v, -dot(L, v))), v, 0.12); this.moonTurn[i] = -Math.atan2(-w[2], w[0]) + this.moonAng[i] }
      if (id === 'celithea') { const i = PLANETS.findIndex(b => b.id === id); this.spin[i] = turn(i, X => -dot(X, side) + 0.3 * dot(X, [Math.sin(y), 0, Math.cos(y)])) }
    }
    this.goal = { target: [...p] as V3, dist: r * (k === 'hole' ? 66 : k === 'star' ? 11.5 : id === 'baunerth' ? 7.5 : id === 'kifune' ? 4.4 : id === 'celithea' ? 10 : id === 'hephae' ? 4.6 : close * 1.25), yaw, pitch: k === 'hole' ? 12 : k === 'star' ? 22 : id === 'avium' ? 8 : id === 'taurelia' ? 26 : id === 'celithea' ? 4 : 13 }
    this.unwind()
  }
  private unwind() { while (this.goal.yaw - this.view.yaw > 180) this.goal.yaw -= 360; while (this.goal.yaw - this.view.yaw < -180) this.goal.yaw += 360 }
  // Turn and move to a view of the whole, with nothing followed
  look(v: View) { this.focus = null; this.hold = null; this.goal = structuredClone(v); this.unwind() }
  // the view goes the way the hand does: down to look from lower, left to go round to the left
  drag(dx: number, dy: number) { this.hold = null; this.goal.yaw += dx * 0.28; this.goal.pitch = Math.max(-80, Math.min(86, this.goal.pitch - dy * 0.22)) }
  // Nearer or farther. With nothing opened, what is under the pointer stays under
  // it: a body there, else the spot on the planets' plane. It is held for as long
  // as the same turn of the wheel goes on
  private hold: { id: string | null; p: V3; dir: V3; x: number; y: number; at: number } | null = null
  zoom(k: number, x?: number, y?: number) {
    const g = this.goal, v = this.view, now = performance.now()
    if (this.loose && this.focus && g.dist > this.sizeOf(this.focus) * 40) this.focus = null
    if (this.focus || x == null || y == null) this.hold = null
    else if (this.hold && now - this.hold.at < 700 && Math.hypot(x - this.hold.x, y - this.hold.y) < 10) this.hold.at = now
    else {
      const id = this.hit(x, y), p = id ? this.at(id) : this.under(x, y), d = p && add(v.target, p, -1)
      this.hold = d ? { id, p: [...p!] as V3, dir: [d[0] / v.dist, d[1] / v.dist, d[2] / v.dist], x, y, at: now } : null
    }
    const min = this.focus ? this.sizeOf(this.focus) * 2.1 : this.hold?.id ? this.sizeOf(this.hold.id) * 4 : 0.03
    g.dist = Math.max(min, Math.min(175, g.dist * k))
  }
  private under(x: number, y: number): V3 | null {
    const H = this.canvas.clientHeight, W = this.canvas.clientWidth, f = Math.tan((FOV * RAD) / 2), a = ((x - W / 2) / (H / 2) - this.shift[0]) * f, b = ((H / 2 - y) / (H / 2) - this.shift[1]) * f, [X, Y, Z] = this.cam
    const d: V3 = [X[0] * a + Y[0] * b - Z[0], X[1] * a + Y[1] * b - Z[1], X[2] * a + Y[2] * b - Z[2]], t = -this.eye[1] / d[1]
    return t > 0 && t < this.view.dist * 3 ? add(this.eye, d, t) : null
  }
  private last: V3 | null = null
  private lastId: string | null = null
  // ease the camera toward where it is wanted; a followed body carries it along
  move(dt: number) {
    if (this.focus) { const p = this.at(this.focus); if (this.last && this.lastId === this.focus) { const m = add(p, this.last, -1); this.view.target = add(this.view.target, m) } this.goal.target = [...p] as V3; this.last = [...p] as V3; this.lastId = this.focus } else { this.last = null; this.lastId = null }
    const k = dt <= 0 ? 1 : 1 - Math.exp(-dt * 4.2), v = this.view, g = this.goal
    if (this.hold) {
      const q = this.hold, p = q.id ? this.at(q.id) : q.p, put = (d: number): V3 => { const t = add(p, q.dir, d), l = len(t); return l > 46 ? [(t[0] * 46) / l, (t[1] * 46) / l, (t[2] * 46) / l] : t }
      v.dist *= Math.exp(Math.log(g.dist / v.dist) * (dt <= 0 ? 1 : 1 - Math.exp(-dt * 9))); v.target = put(v.dist); g.target = put(g.dist)
    } else {
    // a long flight to something small rises first, so it stays in view all the way in
    const gap = add(g.target, v.target, -1), far = len(gap), want = Math.max(g.dist, far * 1.1)
    v.dist = dt <= 0 ? g.dist : v.dist * Math.exp(Math.max(-9, Math.min(9, Math.log(want / v.dist) * 4.6)) * dt)
    v.target = far < 1e-9 || dt <= 0 ? ([...g.target] as V3) : add(v.target, gap, Math.min(k, (v.dist * 5 * dt) / far))
    }
    v.yaw += (g.yaw - v.yaw) * k; v.pitch += (g.pitch - v.pitch) * k
    const y = v.yaw * RAD, p = v.pitch * RAD, back: V3 = [Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)], right = norm(cross([0, 1, 0], back)), up = cross(back, right)
    this.eye = add(v.target, back, v.dist); this.cam = [right, up, back]
    // never inside anything
    for (const b of BODIES) if (b.show) { const c = this.at(b.id), o = add(this.eye, c, -1), l = len(o), m = this.sizeOf(b.id) * 1.3; if (l < m) this.eye = add(c, l > 1e-9 ? norm(o) : back, m) }
    PLANETS.forEach((b, i) => { const want = this.hover === b.id || this.focus === b.id ? 1 : 0; this.lit[i] += (want - this.lit[i]) * (dt <= 0 ? 1 : 1 - Math.exp(-dt * 9)) })
  }

  // Toward a body from the eye, as it is seen: one beyond Umbra Magna shows
  // farther out from the hole than it is (the rocks' vertex shader does the same)
  private bent(id: string): V3 {
    const e = add(this.at(id), this.eye, -1), b = bodyOf('umbra-magna').show!, bd = add(this.at('umbra-magna'), this.eye, -1), dl = len(bd), zb = dot(e, bd) / dl
    if (id === 'umbra-magna' || zb <= dl) return e
    const o = add([e[0] * dl / zb, e[1] * dl / zb, e[2] * dl / zb], bd, -1), be = len(o) || 1e-6, th = (be + Math.sqrt(be * be + (8 * b.r * dl * (zb - dl)) / zb)) / 2, u = Math.max(0, Math.min(1, (be / b.r - 8) / 7)), k = 1 + (th / be - 1) * (1 - u * u * (3 - 2 * u))
    return add([bd[0] * zb / dl, bd[1] * zb / dl, bd[2] * zb / dl], o, (k * zb) / dl)
  }
  // Where a body is on the page, in CSS px, and whether another stands before it
  spot(id: string): Pick {
    const c = this.canvas, H = c.clientHeight, W = c.clientWidth, foc = 1 / Math.tan((FOV * RAD) / 2), e = this.bent(id), z = -dot(e, this.cam[2]), r = this.sizeOf(id)
    const x = (dot(e, this.cam[0]) * foc) / z + this.shift[0], y = (dot(e, this.cam[1]) * foc) / z + this.shift[1], D = len(e), dir = norm(e)
    let hidden = z < 0.01
    for (const b of BODIES) { if (b.id === id || !b.show || hidden) continue; const q = add(this.at(b.id), this.eye, -1), t = dot(q, dir); if (t > 0 && t < D - r && len(add(q, dir, -t)) < this.sizeOf(b.id) * 0.96) hidden = true }
    return { id, x: W / 2 + (x * H) / 2, y: H / 2 - (y * H) / 2, r: ((r * foc) / z) * (H / 2), depth: D, hidden }
  }
  // a moon can be told from its planet once they stand clear of each other
  apart(b: Body, s: Pick) { const p = this.spot(b.of!); return Math.hypot(p.x - s.x, p.y - s.y) > p.r + 12 }
  hit(x: number, y: number, touch = false): string | null {
    let best: Pick | null = null, score = Infinity
    for (const b of BODIES) { const s = this.spot(b.id); if (s.hidden || (b.kind === 'moon' && !this.apart(b, s))) continue; const d = Math.hypot(x - s.x, y - s.y) - s.r; if (d > (touch ? 24 : 15)) continue; const k = Math.max(0, d) * 10 + s.depth * 0.01 + (d < 0 ? s.r * 0.001 : 0); if (k < score) { score = k; best = s } }
    return best?.id ?? null
  }

  // --- between the Map and here ---
  private moonsUp = false // every moon has its ground
  private toPaint: (() => void)[] = [] // what is left of that, in pieces small enough to share a frame with the picture
  // one a frame, or a few when Baunerth, Celithea or a moon of theirs is open and they are wanted
  paintOn() { const f = this.focus && bodyOf(this.focus); for (let n = f && [f.id, f.of].some(x => x === 'baunerth' || x === 'celithea') ? 4 : 1; n > 0; n--) this.toPaint.shift()?.() }
  whole = 1 // how much of Avium's own globe is drawn: none while the Map's square is still curling round it
  private near = false // close to Avium on the way, so the dust before it thins
  private sheetMesh: { vao: WebGLVertexArrayObject; n: number } | null = null
  // Avium faced so that its north leans left as the Map's does (the Map is turned
  // 45 degrees for the same tilt) and the Map's middle is nearest the eye
  private stance() {
    const l = LEAN.avium * RAD, b: V3 = [-Math.sin(l), 0, -Math.cos(l)], i = PLANETS.findIndex(p => p.id === 'avium'), [x, , ] = this.stand(i, 0), [z] = this.stand(i, -Math.PI / 2)
    return { i, yaw: Math.atan2(b[0], b[2]) / RAD, spin: Math.atan2(-dot(b, z), dot(b, x)) }
  }
  get aviumSpin() { return this.spin[PLANETS.findIndex(p => p.id === 'avium')] }
  // Stand on the way between Avium, faced so (e 0), and another view (e 1)
  fly(e: number, far: View, spin: number | null) {
    const p = this.at('avium'), s = this.stance(), foc = 1 / Math.tan((FOV * RAD) / 2), near = (bodyOf('avium').show!.r * foc) / (0.72 * Math.min(1, (this.w / this.h) * 0.95))
    const turn = (a: number, full: number) => a - full * Math.round(a / full), gap = len(add(far.target, p, -1)), hump = Math.max(0, Math.log((gap * 1.1) / far.dist))
    if (spin != null) this.spin[s.i] = s.spin + turn(spin - s.spin, TAU) * e; else this.spin[s.i] = s.spin
    const dist = Math.exp(Math.log(near) * (1 - e) + Math.log(far.dist) * e + hump * Math.sin(Math.PI * e)), w = hump ? e * e * (3 - 2 * e) : (dist - near) / (far.dist - near)
    this.focus = null; this.hold = null; this.near = dist < 3
    this.view = { target: add(p, add(far.target, p, -1), w), dist, yaw: far.yaw + turn(s.yaw - far.yaw, 360) * (1 - e), pitch: far.pitch * e }
    this.goal = structuredClone(this.view); this.move(0)
    if (e >= 1) this.near = false
    return near / dist // how large Avium stands: 1 at the start of the way
  }
  // Lay the Map's square over the picture just drawn. `flat` is where the Map has
  // it: the map point (0 to 1) at a point of the picture (half-heights from its
  // middle), the square's size and its turn
  sheet(flat: { mx: number; my: number; sx: number; sy: number; size: number; turn: number }, k: number, lit: number, alpha: number) {
    const gl = this.gl, foc = 1 / Math.tan((FOV * RAD) / 2)
    if (!this.sheetMesh) {
      const N = 180, P = new Float32Array((N + 1) * (N + 1) * 2), I = new Uint32Array(N * N * 6)
      for (let j = 0, o = 0; j <= N; j++) for (let i = 0; i <= N; i++) { P[o++] = i / N; P[o++] = j / N }
      for (let j = 0, o = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; I.set([a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1], o); o += 6 }
      const vao = gl.createVertexArray()!; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); this.sheetMesh = { vao, n: I.length }
    }
    const [X, Y, Z] = this.cam, inEye = (v: V3): V3 => [dot(v, X), dot(v, Y), dot(v, Z)], p = this.at('avium'), i = PLANETS.findIndex(b => b.id === 'avium')
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.w, this.h); gl.depthMask(true); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    const u = this.use('sheet'), a = (flat.turn * Math.PI) / 180
    gl.uniform4f(u('uF'), flat.mx, flat.my, flat.sx, flat.sy); gl.uniform3f(u('uG'), flat.size, Math.cos(a), Math.sin(a)); gl.uniform3fv(u('uC'), inEye(add(p, this.eye, -1))); gl.uniformMatrix3fv(u('uM'), false, this.stand(i).flatMap(inEye))
    gl.uniform3fv(u('uL'), inEye(norm(add(this.at('ignis-prime'), p, -1)))); gl.uniform1f(u('uR'), bodyOf('avium').show!.r); gl.uniform1f(u('uK'), k); gl.uniform1f(u('uFoc'), foc); gl.uniform1f(u('uAsp'), this.w / this.h); gl.uniform2fv(u('uShift'), this.shift); gl.uniform1f(u('uLit'), lit); gl.uniform1f(u('uAlpha'), alpha)
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.avi); gl.uniform1i(u('t'), 0)
    gl.bindVertexArray(this.sheetMesh.vao); gl.drawElements(gl.TRIANGLES, this.sheetMesh.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST)
  }

  resize(w: number, h: number) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (w === this.w && h === this.h) return
    const gl = this.gl; for (const x of this.fb) { gl.deleteFramebuffer(x.f); gl.deleteTexture(x.t); if (x.d) gl.deleteTexture(x.d) } if (this.haze) { gl.deleteFramebuffer(this.haze.f); gl.deleteTexture(this.haze.t); gl.deleteFramebuffer(this.haze.over) }
    this.w = w; this.h = h; this.canvas.width = w; this.canvas.height = h
    this.fb = [this.target(w, h, gl.RGBA16F, true), this.target(w, h, gl.RGBA8)]
    for (let i = 0, a = w, b = h; i < 7; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.fb.push(this.target(a, b, gl.RGBA16F)) }
    const over = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, over); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fb[0].t, 0)
    this.haze = { ...this.target(Math.ceil(w / 2), Math.ceil(h / 2), gl.RGBA16F), over }
  }

  draw(time: number) {
    const gl = this.gl, { w, h, eye, cam } = this, foc = 1 / Math.tan((FOV * RAD) / 2), near = Math.max(0.0004, Math.min(0.05, this.view.dist * 0.02)), far = 400, pix = 2 / h / foc
    const bind = (u: (n: string) => WebGLUniformLocation | null, name: string, t: WebGLTexture, k: number, kind: number = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(kind, t); gl.uniform1i(u(name), k) }
    const v4 = (id: string) => [...this.solid(id), bodyOf(id).show!.r * (id === 'avium' ? Math.max(1e-5, this.whole) : 1)]
    const share = (u: (n: string) => WebGLUniformLocation | null) => { gl.uniform3fv(u('uEye'), eye); gl.uniformMatrix3fv(u('uCam'), false, cam.flat()); gl.uniform1f(u('uFoc'), foc); gl.uniform1f(u('uTime'), time); gl.uniform1f(u('uNear'), near); gl.uniform1f(u('uFar'), far); gl.uniform2fv(u('uShift'), this.shift); gl.uniform4fv(u('uS'), v4('ignis-prime')); gl.uniform4fv(u('uB'), v4('umbra-magna')); gl.uniform4fv(u('uP'), PLANETS.flatMap(p => v4(p.id))) }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb[0].f); gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.ALWAYS); gl.depthMask(true)
    const dust = this.near ? Math.max(0, Math.min(1, (this.view.dist - 0.04) / 0.35)) : 1, focus = this.focus && !['star', 'hole'].includes(bodyOf(this.focus).kind) || this.near ? this.view.dist : 0
    const paths = (u: (n: string) => WebGLUniformLocation | null) => { gl.uniform4fv(u('uPath'), PATHS.flatMap(q => [...q.up, q.e])); gl.uniform4fv(u('uNearest'), PATHS.flatMap(q => [...q.near, q.size])) }
    this.drawn += (this.lines - this.drawn) * 0.14
    let u = this.use('scene'); share(u); gl.uniform2f(u('uRes'), w, h); gl.uniform1f(u('uPix'), pix); gl.uniform1i(u('uSteps'), this.small ? 70 : 90); gl.uniform1f(u('uDust'), dust); // clear space round Avium on the way to and from the Map
     gl.uniform1f(u('uFocus'), focus); gl.uniform3f(u('uAir'), Math.max(this.spot('virella').r, this.spot('taurelia').r) > 1.5 ? 1 : 0, (this.spot('celithea').r > 1.5 ? 1 : 0) + (this.spot('chione').r > 4 ? 2 : 0), this.spot('kifune').r > 3 ? 1 : 0); paths(u)
    const rot: number[] = []; let aur: V3 = [0, 1, 0], tip: V3 = [0, 1, 0], axis: V3 = [0, 1, 0]
    PLANETS.forEach((p, i) => { const [X, ax, Z] = this.stand(i); rot.push(X[0], ax[0], Z[0], X[1], ax[1], Z[1], X[2], ax[2], Z[2]); if (p.id === 'celithea') { axis = ax; aur = norm(add(ax, X, Math.tan(30 * RAD))); tip = norm(add(ax, X, Math.tan(20 * RAD))) } }) // the magnetic pole, 30 degrees from the pole, and the outer ring's axis, 20
    gl.uniformMatrix3fv(u('uR'), false, rot); gl.uniform3fv(u('uAur'), aur); gl.uniform3fv(u('uTip'), tip); gl.uniform3fv(u('uFace'), norm(add(this.at('umbra-magna'), this.at('ignis-prime'), -1))); gl.uniform3fv(u('uBound'), BOUND.flat()); gl.uniform4fv(u('uPe'), PLANETS.flatMap(p => [...add(this.solid(p.id), eye, -1), v4(p.id)[3]])); gl.uniform4fv(u('uMe'), MOONS.flatMap((m, i) => [...add(this.moonPos[i], eye, -1), m.r]))
    const k = h / Math.max(1, this.canvas.clientHeight), G = GLINT.flatMap(({ b }) => { const s = this.spot(b.id), on = !s.hidden && (b.kind !== 'moon' || this.apart(b, s)), v = Math.max(0, Math.min(1, (2.6 - s.r) / 1.4)); return [s.x * k, h - s.y * k, on ? v * (b.kind === 'moon' ? 0.5 : 1.15) : 0, (b.kind === 'moon' ? 1.3 : 2.2) * k] })
    gl.uniform4fv(u('uG'), G); gl.uniform3fv(u('uGc'), GLINT.flatMap(g => g.c)); gl.uniform4fv(u('uM'), MOONS.flatMap((m, i) => [...this.moonPos[i], m.r])); gl.uniform4fv(u('uMt'), MOONS.flatMap((m, i) => [...m.tint, -this.moonAng[i] + this.moonTurn[i]]))
    bind(u, 'tN', this.tex.noise, 0, gl.TEXTURE_3D); ['D:dust', 'Hep:hep', 'HepN:hepN', 'Sur:sur', 'SurN:surN', 'Avi:avi', 'Cld:cld', 'City:city'].forEach((s, i) => { const [a, b] = s.split(':'); bind(u, 't' + a, this.tex[b], i + 1) })
    bind(u, 'tBau', this.tex.bau, 15); bind(u, 'tGal', this.tex.gal, 12, gl.TEXTURE_CUBE_MAP); gl.uniform3fv(u('uLong'), LONG); bind(u, 'tMoo', this.tex.moo, 13, gl.TEXTURE_2D_ARRAY); bind(u, 'tMooN', this.tex.mooN, 14, gl.TEXTURE_2D_ARRAY); bind(u, 'tKif', this.tex.kif, 10, gl.TEXTURE_2D_ARRAY); bind(u, 'tIce', this.tex.ice, 11, gl.TEXTURE_3D); gl.uniform1fv(u('uMk'), MOONS.map(m => (m.id ? (this.moonsUp || m.id === 'orihime' ? GROUND[m.id] : 0) : m.r > 0.0004 ? 0 : -1)))
    this.tri()
    gl.depthFunc(gl.LESS); u = this.use('rock'); share(u); gl.uniform1f(u('uAsp'), w / h); bind(u, 'tN', this.tex.noise, 0, gl.TEXTURE_3D); gl.bindVertexArray(this.rocks.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.rocks.n, gl.UNSIGNED_SHORT, 0, this.rocks.count)
    if (this.drawn > 0.01) {
      u = this.use('orbit'); share(u); paths(u); gl.uniform1f(u('uAsp'), w / h); gl.uniform1f(u('uPix'), pix); gl.uniform1f(u('uLines'), this.drawn); gl.uniform1f(u('uFocus'), focus); gl.uniform1f(u('uDust'), dust); gl.uniform1fv(u('uLit'), this.lit)
      gl.bindVertexArray(this.vao); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * 2049, 6); gl.disable(gl.BLEND); gl.depthMask(true)
    }
    if (len(add(this.at('celithea'), eye, -1)) < bodyOf('celithea').show!.r * 300) { // near it, even with the planet itself behind the eye
      u = this.use('stream'); share(u); gl.uniform1f(u('uAsp'), w / h); gl.uniform1f(u('uPix'), pix); gl.uniform3fv(u('uAxis'), axis); gl.uniform3fv(u('uTip'), tip); const m = MOONS.findIndex(m => m.id === 'chione'), a = this.moonAng[m] - this.moonTurn[m]; gl.uniform3fv(u('uJet'), JETS.flatMap(([x, y, z]) => [x * Math.cos(a) + z * Math.sin(a), y, -x * Math.sin(a) + z * Math.cos(a)])); gl.uniform3fv(u('uOff'), add(this.at('celithea'), eye, -1)); gl.uniform4fv(u('uChione'), [...add(this.at('chione'), this.at('celithea'), -1), this.sizeOf('chione')]); bind(u, 'tN', this.tex.noise, 0, gl.TEXTURE_3D)
      gl.bindVertexArray(this.vao); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * (STREAM_STEPS + 1), STRANDS); gl.disable(gl.BLEND); gl.depthMask(true)
    }
    gl.disable(gl.DEPTH_TEST)
    this.thin += ((focus ? 1 : 0) - this.thin) * 0.06
    if (dust > 0) {
      const q = this.haze; gl.bindFramebuffer(gl.FRAMEBUFFER, q.f); gl.viewport(0, 0, q.w, q.h); u = this.use('haze'); share(u); paths(u); gl.uniform1f(u('uAsp'), w / h); gl.uniform1f(u('uFocus'), focus); gl.uniform1f(u('uDust'), dust); gl.uniform1f(u('uThin'), this.thin); gl.uniform1i(u('uSteps'), this.small ? 9 : 11); bind(u, 'tD', this.tex.dust, 0); bind(u, 'tZ', this.fb[0].d!, 1); this.tri()
      gl.bindFramebuffer(gl.FRAMEBUFFER, q.over); gl.viewport(0, 0, w, h); u = this.use('over'); bind(u, 't', q.t, 0); bind(u, 'tZ', this.fb[0].d!, 1); gl.uniform1f(u('uNear'), near); gl.uniform1f(u('uFar'), far); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.SRC_ALPHA); gl.colorMask(true, true, true, false); this.tri(); gl.colorMask(true, true, true, true); gl.disable(gl.BLEND)
    }
    const pass = (name: string, src: WebGLTexture, dst: { f: WebGLFramebuffer; w: number; h: number } | null, set: (u: (n: string) => WebGLUniformLocation | null) => void = () => {}) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.f : null); gl.viewport(0, 0, dst ? dst.w : w, dst ? dst.h : h); const u = this.use(name); bind(u, 't', src, 0); set(u); this.tri() }
    const B = this.fb.slice(2); B.forEach((b, i) => pass('down', i ? B[i - 1].t : this.fb[0].t, b, u => gl.uniform1f(u('uFirst'), i ? 0 : 1)))
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = B.length - 1; i > 0; i--) pass('up', B[i].t, B[i - 1], u => gl.uniform1f(u('uK'), 0.86)); gl.disable(gl.BLEND)
    pass('tone', this.fb[0].t, this.fb[1], u => { bind(u, 'tB', B[0].t, 1); gl.uniform1f(u('uBloom'), 0.085) })
    pass('finish', this.fb[1].t, null, u => { gl.uniform1f(u('uTime'), time); bind(u, 'tS', this.fb[0].t, 1) })
  }
}
