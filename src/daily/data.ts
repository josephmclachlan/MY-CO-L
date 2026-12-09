// The figures Daily's pages share, read from the same store hooks and lib functions the Terminal uses.
// Nothing here works out a number of its own: it only gathers what the Terminal already computes.

import { useMemo } from 'react'
import { useRecords } from '../store/useRecords'
import { useMoney } from '../store/useMoney'
import { useRates } from '../store/useRates'
import { useReminders } from '../store/useFacility'
import { useSensors } from '../store/useSensors'
import { board, type BoardRow } from '../lib/mission'
import { coldStore, dueGroups, pipeline, planKgPerWeek, weeklyKg, weeklySales } from '../lib/overview'
import { averageSplit, usePlan } from '../data/cropplan'
import type { Reminder } from '../lib/facility'
import { useTable } from '../store/StoreContext'
import { usePractice } from '../store/usePractice'
import { useFarmSchedule } from '../store/useFarmSchedule'
import { rampWeeks } from '../lib/ramp'
import { IMPROVE_KEY, IMPROVE_TABLE, improveReminders, type Improvement } from '../lib/improve'
import { pageByStation, type SectionId } from './nav/dailyMap'

/** Which Daily section a reminder belongs to, and the page that fixes it. */
export function reminderHome(r: Pick<Reminder, 'kind' | 'go' | 'key' | 'page'>): { section: SectionId; page: string; intent?: string } {
  // The calendar's jobs carry their own page (src/lib/calendar.ts routineFor).
  if (r.page) {
    const p = pageByStation(r.page.page)
    if (p) return { section: p.section, page: r.page.page, intent: r.page.intent }
  }
  if (r.key.startsWith(IMPROVE_KEY)) return { section: 'today', page: 'improve', intent: `open:${r.key.slice(IMPROVE_KEY.length)}` }
  if (r.go?.tab === 'PESTS') return { section: 'farm', page: 'safety', intent: 'tab:pests' }
  if (r.go?.tab === 'INCIDENTS') return { section: 'farm', page: 'safety', intent: 'tab:incidents' }
  switch (r.kind) {
    case 'POWER':
      return { section: 'farm', page: 'cuts' }
    case 'CLIMATE':
      return { section: 'farm', page: 'life', intent: 'tab:alarms' }
    case 'MOVE':
    case 'HARVEST':
      return { section: 'grow', page: 'lots' }
    case 'PLATES':
    case 'STORAGE':
      return { section: 'lab', page: 'bank' }
    case 'STOCK':
      return { section: 'stock', page: 'manifest' }
    case 'FILTER':
    case 'MAINT':
      return { section: 'farm', page: 'upkeep', intent: r.key.startsWith('maint:') ? `open:${r.key.slice(6)}` : undefined }
    case 'CLEAN':
      return { section: 'farm', page: 'upkeep', intent: r.key.startsWith('clean:') ? `clean:${r.key.slice(6)}` : 'tab:cleaning' }
    case 'WATER':
      return { section: 'farm', page: 'water' }
    case 'MONEY':
      if (r.go?.screen === 'TRADE') return { section: 'sell', page: 'buyers' }
      if (r.go?.tab === 'TAX' || r.key.startsWith('tax')) return { section: 'money', page: 'tax' }
      if (r.go?.tab === 'SAFETY') return { section: 'farm', page: 'safety' }
      return { section: 'sell', page: 'owed' }
    case 'CHECKLIST':
      return { section: 'today', page: 'checklists', intent: r.key.startsWith('chk:') ? `open:${r.key.slice(4)}` : undefined }
    case 'ROUTINE':
      return r.go?.tab === 'CHECKLISTS' ? { section: 'today', page: 'checklists' } : { section: 'today', page: 'reminders' }
    default:
      return { section: 'today', page: 'reminders' }
  }
}

/** Board rows that want something today: a move or a pick. */
export const wantsMove = (r: BoardRow) => r.move === 'DUE' || r.move === 'LATE'
export const wantsPick = (r: BoardRow) => r.harvestFlag === 'DUE' || r.harvestFlag === 'LATE' || r.harvestFlag === 'PICKING'

export function useFarm() {
  const rec = useRecords()
  const money = useMoney()
  const rt = useRates()
  const rem = useReminders()
  const sens = useSensors()
  const crop = usePlan()
  const improvements = useTable<Improvement>(IMPROVE_TABLE)
  const practice = usePractice()
  const sched = useFarmSchedule()
  const today = money.today
  return useMemo(() => {
    const rows = board(rec.lots, rec.losses, rec.harvests, today)
    const lostByLot = new Map<string, number>()
    for (const l of rec.losses) lostByLot.set(l.block_lot_id, (lostByLot.get(l.block_lot_id) ?? 0) + l.bag_count)
    const cold = coldStore(rec.harvests, rec.lots, money.sales, money.waste, today, rt.shelfDays)
    const kgWeeks = weeklyKg(rec.harvests, today, 26)
    const salesWeeks = weeklySales(money.sales, today, 26)
    // Daily's own reminders: a change being tried comes due on its check day (Today > Improvements).
    const due = dueGroups([...rem.reminders, ...improveReminders(improvements, today)], today)
    const plan = planKgPerWeek(averageSplit(crop))
    // Kilos the ramp plans to pick each week (the guide's column, moved with the start and the steps).
    const ramp = rampWeeks(practice.rampStart, rec.lots, rec.harvests, today)
    const rampMon = new Map(ramp.map((w) => [w.mon, w.kgPlanPicked]))
    const lastRamp = ramp[ramp.length - 1]
    const planKg = (week: string): number | null => (rampMon.has(week) ? rampMon.get(week)! : lastRamp && week > lastRamp.mon ? lastRamp.kgPlanPicked : week < (ramp[0]?.mon ?? week) ? 0 : plan)
    const pipe = pipeline(rec.lots, lostByLot, today, 90)
    // Jobs waiting per section, for the rail badges: overdue and today only (never a plain total).
    // The same jobs per page, so the section menu marks the exact page that needs you.
    const badges = new Map<SectionId, { n: number; alarm: boolean }>()
    const pageBadges = new Map<string, { n: number; alarm: boolean }>()
    const bump = <K,>(m: Map<K, { n: number; alarm: boolean }>, k: K, alarm: boolean) => {
      const b = m.get(k) ?? { n: 0, alarm: false }
      b.n++
      if (alarm) b.alarm = true
      m.set(k, b)
    }
    for (const r of [...due.overdue, ...due.today]) {
      const home = reminderHome(r)
      const alarm = r.kind === 'CLIMATE' || r.kind === 'POWER'
      bump(badges, home.section, alarm)
      bump(pageBadges, home.page, alarm)
    }
    return { today, rec, money, rt, rem, sens, rows, cold, kgWeeks, salesWeeks, due, plan, planKg, pipe, badges, pageBadges, lostByLot, crop, improvements, sched }
  }, [rec, money, rt, rem, sens, crop, improvements, today, practice.rampStart, sched])
}
export type Farm = ReturnType<typeof useFarm>
