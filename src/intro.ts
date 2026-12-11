// The Atlas's entrance, the Avium Anthology's (its src/scripts/intro.js) brought
// across (user, 12 Dec 2026: "Animation on first load: use the same one as Avium
// Anthology"). The screen is black and the wordmark is drawn on; when the map is
// ready a hairline opens into a small frame and the frame grows to the window,
// with the map already finished inside it. The black is a veil with a hole cut
// in it, so it sits over whatever the page is showing.
//
// The Anthology tweens with GSAP; the Atlas has no animation library, so the
// same timings and curves run on requestAnimationFrame here. It plays on every
// public load. Not under ?dev, where every Save reloads the page.
import markUrl from './assets/wordmark.png'

type Ease = (t: number) => number
const ease: Record<string, Ease> = {
  'power1.in': t => t * t,
  'power2.in': t => t * t * t,
  'power2.out': t => 1 - (1 - t) ** 3,
  'power2.inOut': t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2),
  'power3.inOut': t => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2),
  'power4.inOut': t => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2),
  'expo.out': t => (t >= 1 ? 1 : 1 - 2 ** (-10 * t)),
}

// A track runs `step` from 0 to 1 over its duration, starting at `at` seconds
interface Track { at: number; dur: number; ease: Ease; step: (v: number) => void }
function play(tracks: Track[], stop: () => boolean): Promise<void> {
  return new Promise(done => {
    const t0 = performance.now()
    const end = Math.max(...tracks.map(t => t.at + t.dur))
    const frame = (now: number) => {
      if (stop()) return done()
      const s = (now - t0) / 1000
      for (const t of tracks) if (s >= t.at) t.step(t.ease(Math.min(1, (s - t.at) / t.dur)))
      if (s >= end) return done()
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
}
const lerp = (a: number, b: number, v: number) => a + (b - a) * v

export function startIntro(): { ready: () => void } | null {
  const html = document.documentElement
  if (!html.classList.contains('intro')) return null
  const ui = document.createElement('div')
  ui.className = 'intro-ui'
  ui.innerHTML = `<div class="veil"></div><div class="logo"><img alt="Avium Atlas" src="${markUrl}"></div><div class="frame"></div>`
  document.body.appendChild(ui)
  const veil = ui.querySelector('.veil') as HTMLElement
  const logo = ui.querySelector('.logo') as HTMLElement
  const mark = logo.querySelector('img') as HTMLImageElement
  const frameEl = ui.querySelector('.frame') as HTMLElement

  let over = false
  const finish = () => {
    if (over) return
    over = true
    ui.remove()
    html.classList.remove('intro')
  }

  // One size drives the frame's line and the hole in the veil, so the line is
  // always exactly the hole's edge
  const box = { w: 0, h: 1, r: 4 }
  const apply = () => {
    const w = innerWidth, h = innerHeight, x = (w - box.w) / 2, y = (h - box.h) / 2
    const r = Math.max(0, Math.min(box.r, box.w / 2, box.h / 2))
    veil.style.clipPath = `path(evenodd, 'M0 0H${w}V${h}H0Z M${x + r} ${y}H${x + box.w - r}A${r} ${r} 0 0 1 ${x + box.w} ${y + r}V${y + box.h - r}A${r} ${r} 0 0 1 ${x + box.w - r} ${y + box.h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + box.h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z')`
    Object.assign(frameEl.style, { left: `${x}px`, top: `${y}px`, width: `${box.w}px`, height: `${box.h}px`, borderRadius: `${r}px` })
  }
  apply()

  let readyNow: () => void = () => {}
  const built = new Promise<void>(r => (readyNow = r))
  // never more than a few seconds of waiting on the map
  setTimeout(() => readyNow(), 3000)

  ;(async () => {
    // The wordmark is one picture, wiped on left to right under a single soft
    // edge, so AVIUM and Atlas arrive together at one pace; it settles out of a
    // slight blur and scale
    try { await mark.decode() } catch { /* shown as it loads */ }
    mark.style.opacity = '1'
    const draw = play([
      { at: 0.1, dur: 1.35, ease: ease['power2.inOut'], step: v => mark.style.setProperty('--p', String(lerp(0, 114, v))) },
      { at: 0.1, dur: 1.2, ease: ease['power2.out'], step: v => { mark.style.filter = `blur(${lerp(6, 0, v)}px)`; mark.style.transform = `scale(${lerp(0.97, 1, v)})` } },
    ], () => over)
    // never taken away before it has been seen whole, however quickly the map is ready
    await Promise.all([draw, built, new Promise(r => setTimeout(r, 1800))])
    if (over) return

    const W = innerWidth, H = innerHeight
    const small = { w: Math.min(320, W * 0.64), h: Math.min(200, H * 0.3) }
    let w0 = 0, h0 = 1
    // The wordmark goes, a hairline is drawn where it was, and opens into a small
    // frame with the map in it; then it grows to the window
    await play([
      { at: 0, dur: 0.45, ease: ease['power2.in'], step: v => { logo.style.opacity = String(1 - v); logo.style.transform = `translateY(${-10 * v}px)` } },
      { at: 0.3, dur: 0.01, ease: t => t, step: () => { frameEl.style.opacity = '1' } },
      { at: 0.3, dur: 0.55, ease: ease['expo.out'], step: v => { box.w = lerp(0, small.w, v); apply() } },
      { at: 0.7, dur: 0.6, ease: ease['power3.inOut'], step: v => { box.h = lerp(1, small.h, v); apply() } },
      { at: 1.4, dur: 0.01, ease: t => t, step: () => { w0 = box.w; h0 = box.h } },
      { at: 1.41, dur: 1.25, ease: ease['power4.inOut'], step: v => { box.w = lerp(w0, W, v); box.h = lerp(h0, H, v); box.r = lerp(4, 0, v); apply() } },
      { at: 2.15, dur: 0.5, ease: ease['power1.in'], step: v => { frameEl.style.opacity = String(1 - v) } },
    ], () => over)
    finish()
  })()

  // If the map is never ready, the entrance is over anyway
  setTimeout(finish, 12000)
  return { ready: () => readyNow() }
}
