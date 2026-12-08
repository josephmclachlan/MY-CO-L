import { useEffect, useMemo, useRef } from 'react'
import { useStore, useTable } from './StoreContext'
import { usePractice } from './usePractice'
import type { SettingsRow } from './useRates'
import { SCHEDULE_ID, mergeSchedule, notifySchedule, setLiveSchedule, type FarmSchedule } from '../lib/schedule'
import { getPlan, registerScheduleSaver } from '../data/cropplan'
import type { Store } from '../lib/store'

// The farm schedule (src/lib/schedule.ts), saved as one shared settings row so every device and both faces
// plan the same knocks. ScheduleSync, mounted once at the top of the app, keeps the plain functions
// (cropplan weekLines, ramp steps, calendar) on the saved copy.

export function useFarmSchedule(): FarmSchedule {
  const rows = useTable<SettingsRow>('app_settings')
  const row = rows.find((r) => r.id === SCHEDULE_ID)
  return useMemo(() => mergeSchedule(row?.value), [row])
}

async function put(store: Store, next: FarmSchedule) {
  await store.put('app_settings', { id: SCHEDULE_ID, value: next, updated_at: new Date().toISOString() })
}

/** [schedule, save]: save takes the change as a function of the current schedule; one UNDO step per save. */
export function useFarmScheduleEditor(): [FarmSchedule, (change: (s: FarmSchedule) => FarmSchedule, label: string) => Promise<void>] {
  const store = useStore()
  const s = useFarmSchedule()
  const ref = useRef(s)
  ref.current = s
  return [s, async (change, label) => void (await store.action(label, () => put(store, mergeSchedule(change(ref.current)))))]
}

export function ScheduleSync() {
  const store = useStore()
  const s = useFarmSchedule()
  const practice = usePractice()
  setLiveSchedule(s, practice.rampStart)
  useEffect(() => notifySchedule(), [s, practice.rampStart])
  const ref = useRef(s)
  ref.current = s
  useEffect(() => {
    registerScheduleSaver((change, label) => void store.action(label, () => put(store, mergeSchedule(change(ref.current)))))
    return () => registerScheduleSaver(null)
  }, [store])
  // Splits for single weeks used to be kept on each device. Move any this device holds into the shared schedule once.
  useEffect(() => {
    const local = getPlan().weeks
    if (!Object.keys(local).length || store.placeholder) return
    // weekIndex 0 = Monday 1 Jan 2024.
    const monday = (k: string) => new Date(Date.UTC(2024, 0, 1) + Number(k) * 7 * 86400000).toISOString().slice(0, 10)
    const missing = Object.entries(local).filter(([k]) => !ref.current.weekLines[monday(k)])
    if (!missing.length) return
    const weekLines = { ...ref.current.weekLines }
    for (const [k, ls] of missing) weekLines[monday(k)] = ls
    void store.action('WEEK SPLITS SHARED', () => put(store, mergeSchedule({ ...ref.current, weekLines })), { undoable: false, via: 'system' })
  }, [store, store.placeholder])
  return null
}
