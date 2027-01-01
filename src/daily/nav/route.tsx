import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../../settings/AppContext'
import { setGoto } from '../../lib/face'
import { useBackBase } from '../../lib/backGesture'
import { pageByStation, sectionById, type Section, type SectionId } from './dailyMap'

// Where Daily is: a page id is a station id from src/nav/decks.ts ('lots', 'owed' ...) or a section
// landing page ('sec:grow'). Kept in sessionStorage so a reload stays on the same page.

export type FormKind = 'harvest' | 'sale' | 'newlot' | 'spend' | 'move' | 'payment'
export interface FormOpen {
  kind: FormKind
  /** A lot to start on (harvest, move). */
  lotId?: string
  /** A buyer to start on (payment). */
  buyer?: string
  /** A supplier's bill to start Spending on (after a delivery is booked). */
  bill?: { line: string; amount: number; who: string; notes: string }
}

interface Nav {
  page: string
  section: Section
  /** Open a page. `intent` tells the page what to do on arrival: 'add' opens its entry form, 'open:<id>' a record, 'tab:<id>' a tab. */
  go: (page: string, intent?: string) => void
  intent: string | null
  clearIntent: () => void
  /** Counts every go(): the page is drawn fresh on each visit, so an intent reaches it even on the page it is already on. */
  visit: number
  form: FormOpen | null
  open: (f: FormOpen | FormKind) => void
  close: () => void
  /** Switch this device to the Terminal, at a station. */
  toTerminal: (station?: string | null) => void
  /** Go back to the page before (the phone's Back). False when there is no page before. */
  back: () => boolean
}

const PAGE_KEY = 'mycol.daily.page'
const Ctx = createContext<Nav | null>(null)
export function useNav(): Nav {
  const n = useContext(Ctx)
  if (!n) throw new Error('useNav outside DailyNav')
  return n
}

export function sectionOfPage(page: string): SectionId {
  if (page.startsWith('sec:')) return page.slice(4) as SectionId
  return pageByStation(page)?.section ?? 'today'
}

export const isKnownPage = (page: string) => (page.startsWith('sec:') ? ['plan', 'grow', 'lab', 'stock', 'sell', 'money', 'farm', 'library', 'settings'].includes(page.slice(4)) : !!pageByStation(page))

/** The section a page shows under: its own, or the section you came from when the page is listed there too (`also`). */
export function sectionVia(page: string, from: SectionId | null): SectionId {
  const own = sectionOfPage(page)
  const p = page.startsWith('sec:') ? null : pageByStation(page)
  return from && p?.also?.includes(from) ? from : own
}

function firstPage(start: string | null): string {
  if (start && isKnownPage(start)) return start
  try {
    const saved = sessionStorage.getItem(PAGE_KEY)
    if (saved && isKnownPage(saved)) return saved
  } catch {
    /* storage blocked: start on Today */
  }
  return 'today'
}

export function DailyNav({ start, children }: { start: string | null; children: ReactNode }) {
  const { update } = useApp()
  const [page, setPage] = useState(() => firstPage(start))
  // The section the page is shown under (a page listed in two sections keeps the one you came from).
  const [sec, setSec] = useState<SectionId>(() => sectionOfPage(firstPage(start)))
  const [form, setForm] = useState<FormOpen | null>(null)
  const [intent, setIntent] = useState<string | null>(null)
  const [visit, setVisit] = useState(0)
  const clearIntent = useCallback(() => setIntent(null), [])
  // Pages visited before this one, for the phone's Back (newest last, capped).
  const trail = useRef<{ page: string; sec: SectionId }[]>([])
  const here = useRef({ page, sec })
  here.current = { page, sec }
  const show = useCallback((next: string, nextSec: SectionId | ((from: SectionId) => SectionId), why: string | null) => {
    setPage(next)
    setSec(nextSec)
    setIntent(why)
    setVisit((n) => n + 1)
    try {
      sessionStorage.setItem(PAGE_KEY, next)
    } catch {
      /* fine */
    }
    document.querySelector('.dly .d-scroll')?.scrollTo({ top: 0 })
  }, [])
  const go = useCallback(
    (p: string, why?: string) => {
      const next = isKnownPage(p) ? p : 'today'
      const cur = here.current
      // New sale / New block lot only open a form over their section (DailyApp FORM_PAGES): not a page to go back to.
      if (cur.page !== next && cur.page !== 'newlot' && cur.page !== 'sale') {
        trail.current.push(cur)
        if (trail.current.length > 60) trail.current.shift()
      }
      show(next, (from) => sectionVia(next, from), why ?? null)
    },
    [show],
  )
  const back = useCallback(() => {
    const prev = trail.current.pop()
    if (prev) {
      show(prev.page, prev.sec, null)
      return true
    }
    // Opened straight onto a page (a reload, a scanned label): Back goes to Today first, then leaves.
    if (here.current.page !== 'today') {
      show('today', 'today', null)
      return true
    }
    return false
  }, [show])
  useBackBase(back)
  const open = useCallback((f: FormOpen | FormKind) => setForm(typeof f === 'string' ? { kind: f } : f), [])
  const close = useCallback(() => setForm(null), [])
  const toTerminal = useCallback(
    (station?: string | null) => {
      setGoto(station && !station.startsWith('sec:') ? station : 'menu')
      update((s) => ({ ...s, face: 'TERMINAL' }))
    },
    [update],
  )
  const value = useMemo<Nav>(() => ({ page, section: sectionById(sec), go, intent, clearIntent, visit, form, open, close, toTerminal, back }), [page, sec, go, intent, clearIntent, visit, form, open, close, toTerminal, back])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

/** What the page was asked to do on arrival ('add', 'open:<id>', 'tab:<id>'), read once and then cleared. */
export function useIntent(): string | null {
  const nav = useNav()
  const first = useRef(nav.intent)
  useEffect(() => {
    if (nav.intent) nav.clearIntent()
  }, [nav])
  return first.current
}
