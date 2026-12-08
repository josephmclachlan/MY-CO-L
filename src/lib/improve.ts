// IMPROVEMENTS: the farm's kaizen log (Daily, Today > Improvements). One small change at a time, the
// plan-do-check-act way: say what is wrong and how you will know it got better, try one change, check it on
// a set day, then keep it (and write it into a checklist so it becomes the standard) or drop it.
//
// The LEAN words are kept out of the screens: each waste has a plain name and one line of farm examples.

import type { Row } from './store'
import type { Reminder } from './facility'
import { addDays } from './xeno'

export const IMPROVE_TABLE = 'improvements'

export type ImproveStatus = 'idea' | 'trying' | 'kept' | 'dropped'
export const IMPROVE_STATUSES: ImproveStatus[] = ['idea', 'trying', 'kept', 'dropped']

/** The eight LEAN wastes (defects, overproduction, waiting, unused skills, transport, inventory, motion, extra processing), in farm words. */
export type ImproveWaste = 'defects' | 'overproduction' | 'waiting' | 'inventory' | 'transport' | 'motion' | 'extra_steps' | 'skills' | 'other'
export const WASTES: { id: ImproveWaste; label: string; what: string }[] = [
  { id: 'defects', label: 'Lost crop or work redone', what: 'Blocks lost to contamination, plates thrown out, picks below grade, a cook run again.' },
  { id: 'overproduction', label: 'Made more than sold', what: 'Kilos composted, given away or dried because no buyer took them.' },
  { id: 'waiting', label: 'Waiting', what: 'Lots late to move, the steam box or spawn not ready, waiting on a delivery or a buyer.' },
  { id: 'inventory', label: 'Stock sitting', what: 'Kilos ageing in the cold store, supplies bought far too early, cultures past their best.' },
  { id: 'transport', label: 'Carrying things', what: 'Carts, sacks and crates moved further or more often than they need to be.' },
  { id: 'motion', label: 'Walking and searching', what: 'Looking for tools, walking between rooms, awkward lifts and reaches.' },
  { id: 'extra_steps', label: 'Extra steps', what: 'Work the buyer or the mushroom does not need: writing things twice, weighing twice.' },
  { id: 'skills', label: 'Know-how not used', what: 'Something one of us knows that the other does not, or a better way never tried.' },
  { id: 'other', label: 'Something else', what: 'Safety, comfort, cost, or anything that does not fit above.' },
]
export const wasteLabel = (id: string | null | undefined) => WASTES.find((w) => w.id === id)?.label ?? 'Something else'

/** Where on the farm the change happens, in the order the work flows. */
export type ImproveArea = 'lab' | 'cook' | 'incubation' | 'fruiting' | 'picking' | 'cold' | 'supplies' | 'selling' | 'money' | 'upkeep' | 'other'
export const AREAS: { id: ImproveArea; label: string }[] = [
  { id: 'lab', label: 'Lab and spawn' },
  { id: 'cook', label: 'Mixing and steam' },
  { id: 'incubation', label: 'Incubation' },
  { id: 'fruiting', label: 'Fruiting' },
  { id: 'picking', label: 'Picking and packing' },
  { id: 'cold', label: 'Cold store' },
  { id: 'supplies', label: 'Supplies' },
  { id: 'selling', label: 'Selling and delivery' },
  { id: 'money', label: 'Money and paperwork' },
  { id: 'upkeep', label: 'Rooms and upkeep' },
  { id: 'other', label: 'Other' },
]
export const areaLabel = (id: string | null | undefined) => AREAS.find((a) => a.id === id)?.label ?? 'Other'

export interface Improvement extends Row {
  id: string
  /** The day the problem or idea was written down. */
  opened_on: string
  /** What is wrong or could be better, in one line. */
  title: string
  area: ImproveArea
  waste: ImproveWaste
  /** How we will know it got better, with the number now ("blocks lost, 90 days: 7%"). */
  measure: string | null
  /** Why it happens (ask why more than once). */
  cause: string | null
  /** The one change being tried. */
  change: string | null
  status: ImproveStatus
  started_on: string | null
  /** The day to look at the measure again and decide. */
  check_on: string | null
  /** The day it was kept or dropped. */
  closed_on: string | null
  /** What the check found, with the number after. */
  result: string | null
  /** Initials of whoever wrote it down. */
  who: string | null
  created_at?: string
  updated_at?: string
}

/** Days from starting a change to checking it, offered first. GUESS: two weeks shows a change in picking, packing or upkeep; a change to the mix or the rooms needs a whole crop (about 6 weeks), so 6 weeks is one tap away. */
export const CHECK_AFTER_DAYS = 14
export const CHECK_CHOICES = [7, 14, 28, 42]
export const TITLE_MAX = 140

export const IMPROVE_GUESSES = [
  'A change is checked 2 weeks after it starts unless you pick another day (1, 2, 4 or 6 weeks offered). A change to the mix, the cook or the rooms needs a whole crop, about 6 weeks, before the yield shows it.',
  'The waste list is the usual LEAN eight (lost work, making too much, waiting, unused know-how, carrying, stock sitting, walking, extra steps) put in farm words, plus "something else".',
]

export interface ImproveCheckIn {
  title: string
  opened_on: string
  status: ImproveStatus
  started_on: string | null
  check_on: string | null
  closed_on: string | null
}

/** Null when the record can be saved, else the reason in capitals (the app's error style). */
export function checkImprovement(i: ImproveCheckIn, today: string): string | null {
  const t = i.title.trim()
  if (!t) return 'SAY WHAT IS WRONG OR COULD BE BETTER.'
  if (t.length > TITLE_MAX) return `KEEP THE TITLE TO ${TITLE_MAX} LETTERS. PUT THE REST UNDER WHY IT HAPPENS.`
  if (!IMPROVE_STATUSES.includes(i.status)) return 'UNKNOWN STATUS.'
  if (i.opened_on > today) return 'THE DAY WRITTEN DOWN CANNOT BE IN THE FUTURE.'
  if (i.status !== 'idea') {
    if (!i.started_on) return 'SAY WHEN THE CHANGE STARTED.'
    if (i.started_on < i.opened_on) return 'THE CHANGE CANNOT START BEFORE THE DAY IT WAS WRITTEN DOWN.'
    if (i.started_on > today) return 'THE START DAY CANNOT BE IN THE FUTURE.'
  }
  if (i.status === 'trying') {
    if (!i.check_on) return 'PICK A DAY TO CHECK IT.'
    if (i.check_on < i.started_on!) return 'THE CHECK DAY CANNOT BE BEFORE THE START.'
  }
  if (i.status === 'kept' || i.status === 'dropped') {
    if (!i.closed_on) return 'SAY WHEN IT WAS DECIDED.'
    if (i.closed_on < (i.started_on ?? i.opened_on)) return 'IT CANNOT BE DECIDED BEFORE IT STARTED.'
    if (i.closed_on > today) return 'THE DECISION DAY CANNOT BE IN THE FUTURE.'
  }
  return null
}

export interface ImproveSummary {
  ideas: Improvement[]
  trying: Improvement[]
  /** Kept and dropped, newest decision first. */
  done: Improvement[]
  /** Trying, with the check day today or past: oldest check first. */
  due: Improvement[]
  keptThisYear: number
  droppedThisYear: number
}

/** The board's columns and counts. Ideas newest first; trying by check day. */
export function improveSummary(list: Improvement[], today: string): ImproveSummary {
  const year = today.slice(0, 4)
  const ideas = list.filter((x) => x.status === 'idea').sort((a, b) => b.opened_on.localeCompare(a.opened_on) || a.title.localeCompare(b.title))
  const trying = list.filter((x) => x.status === 'trying').sort((a, b) => (a.check_on ?? '9').localeCompare(b.check_on ?? '9') || a.title.localeCompare(b.title))
  const done = list.filter((x) => x.status === 'kept' || x.status === 'dropped').sort((a, b) => (b.closed_on ?? '').localeCompare(a.closed_on ?? '') || a.title.localeCompare(b.title))
  const due = trying.filter((x) => !!x.check_on && x.check_on <= today)
  const inYear = (x: Improvement) => (x.closed_on ?? '').slice(0, 4) === year
  return { ideas, trying, done, due, keptThisYear: done.filter((x) => x.status === 'kept' && inYear(x)).length, droppedThisYear: done.filter((x) => x.status === 'dropped' && inYear(x)).length }
}

/** Reminder key of an improvement's check. */
export const IMPROVE_KEY = 'imp:'

/** A reminder for every change being tried: due on its check day, late (warn) once that day has passed. */
export function improveReminders(list: Improvement[], today: string): Reminder[] {
  return list
    .filter((x) => x.status === 'trying' && !!x.check_on)
    .map((x) => ({
      key: `${IMPROVE_KEY}${x.id}`,
      kind: 'CUSTOM' as const,
      text: `CHECK THE CHANGE: ${x.title.trim()} // TRYING SINCE ${x.started_on}. KEEP IT OR DROP IT?`,
      warn: x.check_on! < today,
      due: x.check_on,
      go: null,
    }))
}

/** The check day offered when a change starts. */
export const defaultCheck = (start: string) => addDays(start, CHECK_AFTER_DAYS)
