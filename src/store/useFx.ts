import { useCallback, useEffect, useMemo } from 'react'
import { useStore, useTable } from './StoreContext'
import { useRates } from './useRates'
import { BUILT_IN_FX, FX_TABLE, forgetFailures, fxOn, fxState, sortRates, syncRates, type FxLookup, type FxRate, type FxState } from '../lib/fx'

const todayLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface Fx {
  /** The rate for a day (that day's, else the nearest before it). */
  on: (day: string) => FxLookup
  rate: (day: string) => number
  /** Today's rate and where it came from. */
  today: FxLookup
  todayDay: string
  rows: FxRate[]
  fallback: number
  /** LIVE / TYPED / OLD / BUILT-IN, and a sentence with the rate's date. warn = fallback or old. */
  state: FxState
}

/** Colones per dollar by day. Every US$ on screen goes through this, at the record's own day. */
export function useFx(): Fx {
  const raw = useTable<FxRate>(FX_TABLE)
  const r = useRates()
  const rows = useMemo(() => sortRates(raw), [raw])
  const on = useCallback((day: string) => fxOn(day, rows, r.fx), [rows, r.fx])
  const todayDay = todayLocal()
  const today = on(todayDay)
  return { on, rate: (d) => on(d).rate, today, todayDay, rows, fallback: r.fx, state: fxState(today, todayDay, r.fx === BUILT_IN_FX) }
}

/** Mounted once for the whole app, under both faces (main.tsx). Until 1 Jan 2027 the daily fetch lived only in the
 *  Terminal, so on the Daily face (the default since 8 Dec 2026) today's rate was never fetched. */
export function FxSync() {
  useFxSync()
  return null
}

/** Fetch today's rate, and the rates of past days the screen shows, if they are missing. */
export function useFxSync(days: string[] = []) {
  const store = useStore()
  const key = [...new Set(days.map((d) => d.slice(0, 10)))].sort().join(',')
  useEffect(() => {
    const run = () => void syncRates(store, key ? key.split(',') : [], todayLocal())
    run()
    // The app can stay open for days on the farm computer: look again every hour (a new day fetches the new rate,
    // a day that already has its rate asks nothing), and straight away when the connection comes back.
    const back = () => (forgetFailures(), run())
    const hourly = window.setInterval(() => (forgetFailures(), run()), 60 * 60 * 1000)
    window.addEventListener('online', back)
    return () => (window.clearInterval(hourly), window.removeEventListener('online', back))
  }, [store, key])
}
