import { beforeAll, describe, expect, it } from 'vitest'

// A tiny browser history: entries with state, a pointer, popstate on back/forward. Enough to run the
// phone Back logic the way Chrome does (pushState adds above the pointer, back() fires popstate).
type Ev = { state: unknown }
const listeners: Record<string, ((e: Ev) => void)[]> = {}
const h = {
  entries: [{ state: null as unknown, site: 'before' }, { state: null as unknown, site: 'app' }],
  i: 1,
  get state() {
    return h.entries[h.i].state
  },
  pushState(state: unknown) {
    h.entries = h.entries.slice(0, h.i + 1)
    h.entries.push({ state, site: 'app' })
    h.i++
  },
  replaceState(state: unknown) {
    h.entries[h.i].state = state
  },
  back() {
    if (h.i === 0) return
    h.i--
    if (h.entries[h.i].site === 'app') listeners.popstate?.forEach((f) => f({ state: h.state }))
  },
}
const fire = (type: string) => listeners[type]?.forEach((f) => f({ state: null }))
const site = () => h.entries[h.i].site

let mod: typeof import('./backGesture')
beforeAll(async () => {
  ;(globalThis as unknown as { window: unknown }).window = {
    history: h,
    addEventListener: (t: string, f: (e: Ev) => void) => (listeners[t] ??= []).push(f),
    setTimeout: (f: () => void) => (f(), 0),
  }
  mod = await import('./backGesture')
})

describe('phone Back stays inside the app', () => {
  it('mock trial: pop-ups close first, then pages step back, then Back leaves the app', () => {
    const pages = ['today']
    const removeBase = mod.addBackBase(() => (pages.length > 1 ? (pages.pop(), true) : false))
    fire('pointerdown') // first tap adds the guard entry
    expect(h.entries.length).toBe(3)

    pages.push('grow', 'lots')
    let sheet = true
    const removeSheet = mod.addBackLayer(() => ((sheet = false), removeSheet()))
    expect(mod.openLayers()).toBe(1)

    h.back() // closes the sheet, stays on Lots
    expect(sheet).toBe(false)
    expect(pages.at(-1)).toBe('lots')
    expect(site()).toBe('app')

    h.back() // Lots -> Grow
    expect(pages.at(-1)).toBe('grow')
    h.back() // Grow -> Today
    expect(pages.at(-1)).toBe('today')
    expect(site()).toBe('app')

    h.back() // nothing left: leaves the app
    expect(site()).toBe('before')
    removeBase()
  })

  it('nested pop-ups close newest first', () => {
    h.entries = [{ state: null, site: 'before' }, { state: null, site: 'app' }]
    h.i = 1
    const closed: string[] = []
    const removeBase = mod.addBackBase(() => false)
    fire('keydown')
    const a = mod.addBackLayer(() => (closed.push('form'), a()))
    const b = mod.addBackLayer(() => (closed.push('picker'), b()))
    h.back()
    h.back()
    expect(closed).toEqual(['picker', 'form'])
    expect(site()).toBe('app')
    removeBase()
  })

  it('stress: 2,000 random opens, taps and Backs never strand a pop-up or leave early', () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
    h.entries = [{ state: null, site: 'before' }, { state: null, site: 'app' }]
    h.i = 1
    let depth = 0
    const removeBase = mod.addBackBase(() => (depth > 0 ? (depth--, true) : false))
    const open: (() => void)[] = []
    fire('pointerdown')
    for (let n = 0; n < 2000; n++) {
      const r = rnd()
      if (r < 0.3) {
        fire('pointerdown')
        depth++
      } else if (r < 0.5) {
        fire('pointerdown')
        const rm: () => void = mod.addBackLayer(() => (open.splice(open.indexOf(rm), 1), rm()))
        open.push(rm)
      } else {
        const had = open.length + depth
        h.back()
        if (had > 0) expect(site()).toBe('app')
        else break
        fire('pointerdown')
      }
      expect(mod.openLayers()).toBe(open.length)
    }
    removeBase()
  })
})
