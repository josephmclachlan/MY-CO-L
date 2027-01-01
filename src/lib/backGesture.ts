import { useEffect, useRef } from 'react'

// The phone's Back (swipe from the edge, or the Back button) steps back INSIDE the app instead of leaving it.
//
// How: the app keeps one spare browser history entry (the "guard") on top of the page's own entry. A Back
// press pops the guard, the browser fires `popstate`, and we do the app's own back step: close the top
// pop-up if one is open, else go back a page. Then the guard goes back on, ready for the next press.
// When there is nothing left to go back to, we let the press through and the browser leaves the app,
// as it would on any site.
//
// Chrome skips history entries a page adds without a tap or key ("history manipulation intervention"),
// so the guard is also (re)added on the first tap or key press after any Back. The URL never changes.

type Fn = () => void
type BaseFn = () => boolean

const layers: { id: number; close: Fn }[] = []
const bases: { id: number; back: BaseFn }[] = []
let nextId = 1
let installed = false
let guarded = false
let leaving = false

const GUARD = 'mycolBackGuard'

function isGuard(state: unknown): boolean {
  return !!state && typeof state === 'object' && (state as Record<string, unknown>)[GUARD] === true
}

function pushGuard() {
  if (guarded || leaving) return
  try {
    window.history.pushState({ [GUARD]: true }, '')
    guarded = true
  } catch {
    /* history blocked (sandboxed frame): Back just behaves as the browser's */
  }
}

/** One Back press: close the top pop-up, else the face's own back step. True when the app used it. */
export function backStep(): boolean {
  const top = layers[layers.length - 1]
  if (top) {
    top.close()
    return true
  }
  const base = bases[bases.length - 1]
  return base ? base.back() : false
}

function onPop(e: PopStateEvent) {
  if (isGuard(e.state)) {
    // Forward onto our own guard (after a Back): nothing to do, the guard is simply back on.
    guarded = true
    return
  }
  guarded = false
  if (leaving) return
  if (backStep()) {
    pushGuard()
    return
  }
  // Nothing to go back to: finish the Back the person asked for and leave.
  leaving = true
  window.history.back()
  window.setTimeout(() => (leaving = false), 1500)
}

function onTouch() {
  pushGuard()
}

function install() {
  if (installed || typeof window === 'undefined') return
  installed = true
  // A reload can land on our guard entry: treat it as the page's own entry and add a fresh guard on top.
  if (isGuard(window.history.state)) {
    try {
      window.history.replaceState(null, '')
    } catch {
      /* fine */
    }
  }
  window.addEventListener('popstate', onPop)
  window.addEventListener('pointerdown', onTouch, true)
  window.addEventListener('keydown', onTouch, true)
}

/** Register a pop-up that Back closes first (newest on top). Returns the remover. */
export function addBackLayer(close: Fn): () => void {
  install()
  const id = nextId++
  layers.push({ id, close })
  return () => {
    const i = layers.findIndex((l) => l.id === id)
    if (i >= 0) layers.splice(i, 1)
  }
}

/** Register a face's own back step. Returns the remover. */
export function addBackBase(back: BaseFn): () => void {
  install()
  const id = nextId++
  bases.push({ id, back })
  return () => {
    const i = bases.findIndex((b) => b.id === id)
    if (i >= 0) bases.splice(i, 1)
  }
}

/** While `open` is true, Back closes this pop-up (menu, sheet, picker, form) before anything else. */
export function useBackLayer(open: boolean, close: Fn) {
  const ref = useRef(close)
  ref.current = close
  useEffect(() => (open ? addBackLayer(() => ref.current()) : undefined), [open])
}

/** The face's own back step (the page before, the menu). Return false when there is nowhere to go, so Back leaves the app. */
export function useBackBase(back: BaseFn) {
  const ref = useRef(back)
  ref.current = back
  useEffect(() => addBackBase(() => ref.current()), [])
}

/** For tests: how many pop-ups are registered. */
export const openLayers = () => layers.length
