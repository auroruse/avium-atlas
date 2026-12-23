// The Atlas's entrance. It began as the Avium Anthology's (its src/scripts/intro.js;
// user, 12 Dec 2026: "Animation on first load: use the same one as Avium
// Anthology") and was cut down to a loading screen: black, the wordmark, and a
// progress bar under it that fills as the map's tiles arrive. It lasts as long
// as the map takes to load, never less than MIN_HOLD ("It just needs to be as
// fast as the page loading itself, with a minimum"); once loading finishes it
// waits DELAY and fades into the app ("Forget about the frame expand. Once
// loading finishes, have a short delay before fading into the app"). It plays on
// every public load. Not under ?dev, where every Save reloads the page.
import markUrl from './assets/wordmark.png'

// Seconds. A map slower than MAX_WAIT is shown as it stands.
const MIN_HOLD = 1.0, MAX_WAIT = 8, DELAY = 0.35, FADE = 0.45

export function startIntro(): { ready: () => void; progress: (v: number) => void } | null {
  const html = document.documentElement
  if (!html.classList.contains('intro')) return null
  const ui = document.createElement('div')
  ui.className = 'intro-ui'
  ui.innerHTML = `<div class="veil"></div><div class="logo"><img alt="Avium Atlas" src="${markUrl}"><div class="bar"><i></i></div></div>`
  document.body.appendChild(ui)
  html.classList.add('intro-up') // the stylesheet's own black, there since the first paint, gives way to this
  const mark = ui.querySelector('.logo img') as HTMLImageElement
  const fill = ui.querySelector('.bar i') as HTMLElement
  // the bar only moves forward: a layer switched on mid-load adds tiles, it does not take the bar back
  let shown = 0
  const progress = (v: number) => { if (v > shown) { shown = Math.min(1, v); fill.style.transform = `scaleX(${shown})` } }

  let over = false
  const finish = () => {
    if (over) return
    over = true
    ui.remove()
    html.classList.remove('intro', 'intro-up')
  }

  let readyNow: () => void = () => {}
  const built = new Promise<void>(r => (readyNow = () => { progress(1); r() }))
  setTimeout(() => readyNow(), MAX_WAIT * 1000)

  ;(async () => {
    try { await mark.decode() } catch { /* shown as it loads */ }
    mark.style.opacity = '1'
    await Promise.all([built, new Promise(r => setTimeout(r, MIN_HOLD * 1000))])
    if (over) return
    await new Promise(r => setTimeout(r, DELAY * 1000))
    if (over) return
    ui.style.transition = `opacity ${FADE}s ease`
    ui.style.opacity = '0'
    setTimeout(finish, FADE * 1000)
  })()

  // If the map is never ready, the entrance is over anyway
  setTimeout(finish, 12000)
  return { ready: () => readyNow(), progress }
}
