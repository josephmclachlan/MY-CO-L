// THE ONE SCHEDULE (Joseph 8 Dec 2026: "everything dated should come from the calendar").
// Every dated job in both faces reads this hook: Daily's Calendar, Today's week strip and the day's routine
// reminders, the Terminal's FARM CALENDAR, and the phone calendar file. It gathers what src/lib/calendar.ts
// needs from the same store hooks every other screen uses; the dates themselves all come from that lib.

import { useMemo } from 'react'
import { useTable } from './StoreContext'
import { useLab } from './useLab'
import { useRecords } from './useRecords'
import { useFacility } from './useFacility'
import { useRole } from '../settings/RoleContext'
import { lineSpecies, usePlan, weekBagsSet, weekIsCustom, weekLines } from '../data/cropplan'
import { rampPlan } from '../lib/ramp'
import { knocksBetween, rampWeekOfDay, spread } from '../lib/schedule'
import { useFarmSchedule } from './useFarmSchedule'
import type { PlanLine } from '../data/spawnsources'
import { isOwnSource } from '../data/spawnsources'
import { bankAge, isBankTube } from '../lib/bank'
import { calendar as taxCalendar, type ComplianceItem, type Filing } from '../lib/compliance'
import { calendarEvents, lotSpans, mondayOf, type CalEvent, type CalInput, type CalKnock, type CalSpan, type KnockLine } from '../lib/calendar'
import { board } from '../lib/mission'
import { orderLines, type OrderWeek, type StandingOrder } from '../lib/orders'
import { IMPROVE_TABLE, type Improvement } from '../lib/improve'
import { addDays } from '../lib/xeno'
import type { CookRun } from '../lib/cook'
import type { Sale } from '../lib/trade'

const toKnockLines = (ls: PlanLine[]): KnockLine[] => ls.map((l) => ({ species: lineSpecies(l), blocks: l.blocks, own: isOwnSource(l.source), grey: l.source === 'bm-grey' }))

/**
 * Everything the calendar reads for the days `from` to `to`. `speciesName` lets each face name species its own
 * way (Daily: "Lion's mane"; Terminal: "LION'S MANE"); `text` turns stored names (machines, tax rows, written in
 * capitals) into the face's own wording (Daily: plain()).
 */
export function useScheduleInput(from: string, to: string, speciesName: (key: string) => string, text: (s: string) => string = (s) => s): CalInput {
  const lab = useLab()
  const rec = useRecords()
  const fac = useFacility()
  const role = useRole()
  const crop = usePlan()
  const sched = useFarmSchedule()
  const sales = useTable<Sale>('sales')
  const filings = useTable<Filing>('tax_filings')
  const items = useTable<ComplianceItem>('compliance_items')
  const improvements = useTable<Improvement>(IMPROVE_TABLE)
  const orders = useTable<StandingOrder>('standing_orders')
  const orderWeeks = useTable<OrderWeek>('order_weeks')
  const today = fac.today
  return useMemo(() => {
    const rows = board(rec.lots, rec.losses, rec.harvests, today)
    const tax = role.money
      ? taxCalendar({ today, filings, items, aheadDays: Math.max(60, Math.ceil((Date.parse(to) - Date.parse(today)) / 86400000) + 7) })
          .filter((r) => !r.filing && !r.habit)
          .map((r) => ({ key: r.key, day: r.due, text: text(`${r.name}${r.item ? '' : ` ${r.label}`}`) }))
      : []
    const bank = lab.cultures.filter(isBankTube).map((c) => ({ culture: c, due: bankAge(c, lab.cultures, lab.checks, lab.tests, lab.practice, today).due }))
    // Standing-order deliveries, week by week through the range.
    const deliveries: NonNullable<CalInput['deliveries']> = []
    for (let wk = mondayOf(from > today ? from : today); wk <= to; wk = addDays(wk, 7))
      for (const l of orderLines(orders, orderWeeks, wk)) if (!l.skipped) deliveries.push({ id: `${l.order.id}:${wk}`, day: l.deliveryOn, buyer: l.order.buyer, kg: l.kg, species: l.order.species_key })
    // Every planned knock (the farm schedule): pattern days and one-off runs, 10 weeks past the range for the lab chain.
    const knocks: CalKnock[] = knocksBetween(from < today ? today : from, addDays(to, 70), (d) => weekLines(d, crop, sched, lab.practice.rampStart), sched, lab.practice.rampStart).map((k) => {
      // A ramp week nobody changed keeps the guide's own-spawn phase-in (which lines wait on which check).
      const rw = rampWeekOfDay(lab.practice.rampStart, k.day)
      const plain = !k.extra && rw > 0 && !weekIsCustom(k.day, crop, sched) && weekBagsSet(k.day, sched) === null
      if (!plain) return { ...k, lines: toKnockLines(k.lines) }
      const guide = rampPlan(rw)
      const total = k.lines.reduce((t, l) => t + l.blocks, 0)
      const all = guide.reduce((t, l) => t + l.blocks, 0)
      if (total === all) return { ...k, lines: guide }
      const n = spread(total, guide.map((l) => l.blocks))
      return { ...k, lines: guide.map((l, idx) => ({ ...l, blocks: n[idx] })) }
    })
    return {
      today,
      from,
      to,
      speciesName,
      strains: lab.strains,
      cultures: lab.cultures,
      grain: lab.runs,
      cooks: rec.cooks as CookRun[],
      lots: rec.lots,
      rows,
      harvests: rec.harvests,
      sales,
      cleanLog: fac.cleanLog,
      cleanDue: fac.cleanDue,
      maintLog: fac.maintLog,
      maintNames: new Map(fac.maint.map((m) => [m.id, text(m.name)])),
      maintDue: fac.board.map((m) => ({ ...m, item: { ...m.item, name: text(m.item.name) } })),
      water: fac.water,
      waterDue: fac.waterDue,
      waterEvery: fac.settings.waterEvery,
      tax,
      bank,
      weekPlan: (day: string) => toKnockLines(weekLines(day, crop, sched, lab.practice.rampStart)),
      knocks,
      firstKnock: lab.practice.rampStart,
      route: lab.practice.smallLineRoute,
      rampStart: lab.practice.rampStart,
      improve: improvements.filter((x) => x.status === 'trying' && x.check_on).map((x) => ({ id: x.id, day: x.check_on as string, title: x.title })),
      deliveries,
    }
    // speciesName and text are plain functions per face; they never change which jobs the calendar holds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lab, rec, fac, role.money, crop, sched, sales, filings, items, improvements, orders, orderWeeks, from, to, today])
}

export interface Schedule {
  input: CalInput
  events: CalEvent[]
  spans: CalSpan[]
}

/** The calendar's jobs (done and planned) and the lots on the racks for `from` to `to`. */
export function useSchedule(from: string, to: string, speciesName: (key: string) => string, text?: (s: string) => string): Schedule {
  const input = useScheduleInput(from, to, speciesName, text)
  const events = useMemo(() => calendarEvents(input), [input])
  const spans = useMemo(() => lotSpans(input), [input])
  return { input, events, spans }
}
