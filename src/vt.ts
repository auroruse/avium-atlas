// Moving between the Atlas's full-screen views (Map, TOES, Time, and TOES's
// sheets) is animated with the browser's View Transitions, the way the Avium
// Anthology moves between its pages. `kind` names the move for the stylesheet
// (style.css, "Moving between views"). Where the browser has no View
// Transitions, or the reader asks for reduced motion, the change just happens.
export function transition(kind: string, change: () => void): void {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } }
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change()
  const root = document.documentElement
  root.dataset.vt = kind
  doc.startViewTransition(change).finished.finally(() => {
    if (root.dataset.vt === kind) delete root.dataset.vt
  })
}
