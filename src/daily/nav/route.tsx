import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { useApp } from '../../settings/AppContext'
import { setGoto } from '../../lib/face'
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
  go: (page: string) => void
  form: FormOpen | null
  open: (f: FormOpen | FormKind) => void
  close: () => void
  /** Switch this device to the Terminal, at a station. */
  toTerminal: (station?: string | null) => void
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

export const isKnownPage = (page: string) => (page.startsWith('sec:') ? ['grow', 'lab', 'stock', 'sell', 'money', 'farm', 'library', 'settings'].includes(page.slice(4)) : !!pageByStation(page))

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
  const [form, setForm] = useState<FormOpen | null>(null)
  const go = useCallback((p: string) => {
    const next = isKnownPage(p) ? p : 'today'
    setPage(next)
    try {
      sessionStorage.setItem(PAGE_KEY, next)
    } catch {
      /* fine */
    }
    document.querySelector('.dly .d-scroll')?.scrollTo({ top: 0 })
  }, [])
  const open = useCallback((f: FormOpen | FormKind) => setForm(typeof f === 'string' ? { kind: f } : f), [])
  const close = useCallback(() => setForm(null), [])
  const toTerminal = useCallback(
    (station?: string | null) => {
      setGoto(station && !station.startsWith('sec:') ? station : 'menu')
      update((s) => ({ ...s, face: 'TERMINAL' }))
    },
    [update],
  )
  const value = useMemo<Nav>(() => ({ page, section: sectionById(sectionOfPage(page)), go, form, open, close, toTerminal }), [page, go, form, open, close, toTerminal])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
