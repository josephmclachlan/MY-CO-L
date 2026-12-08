// The weekly crop plan: a list of spawn lines (species + supplier + blocks) that every screen follows.
//
// Joseph (3 Dec 2026, thread "Calculate spawn orders for test batch"): the 130-block batch is
// 26 white oyster (FungusLab) + 26 grey oyster (Biosmatter) side by side, 46 lion's mane,
// 16 golden, 16 pink. Coral (comb) tooth and phoenix are dropped from the default but stay pickable.
// This replaces the 5 Nov split (52 blue, 46 lion's mane, 16 comb tooth, 16 golden/phoenix slot).
//
// Joseph (3 Dec 2026): "a system that auto calculates different splits for me as I change species
// and cart loads, allowing me to add or subtract both species and amount of variety". The spawn
// calculator in PRODUCTION SEQUENCE (src/lib/spawncalc.ts) edits these lines.
//
// White and grey oyster are both Pleurotus ostreatus: the app's BLUE OYSTER species file
// (Catawba's blue is the grey type). Lines keep their own label and supplier; screens that work by
// species (Xenogenetics, Ledger, Mission...) see them merged as one species.
//
// The plan is saved per device (localStorage), like the other screen preferences.

import { useSyncExternalStore } from 'react'
import { SOURCES, type PlanLine } from './spawnsources'
import { liveRampStart, liveSchedule, mondayOfDay, nextPlannedKnock, onScheduleChange, setPlannedKnockResolver, rampWeekOfDay, scaleLines, withWeekLines, type FarmSchedule } from '../lib/schedule'
import { rampLines } from '../lib/ramp'

export type { PlanLine } from './spawnsources'

/** The standard weekly run (Joseph 5 Nov 2026). The calculator can set any other load. */
export const WEEKLY_BAGS = 130

const L = (id: string, source: string, blocks: number): PlanLine => ({ id, source, blocks, weight: blocks })
/** The decided 130-block split (Joseph, 3 Dec 2026). */
export const DEFAULT_LINES: PlanLine[] = [
  L('white', 'fl-white', 26),
  L('grey', 'bm-grey', 26),
  L('lm', 'fl-lm', 46),
  L('golden', 'fl-golden', 16),
  L('pink', 'fl-pink', 16),
]

/** `lines` runs every week; `weeks` holds a different split for single weeks, keyed by week index (see weekIndex). */
export interface CropPlan {
  lines: PlanLine[]
  weeks: Record<string, PlanLine[]>
}

/** Species key of a line (from its spawn source). */
export const lineSpecies = (l: PlanLine): string => SOURCES.find((s) => s.id === l.source)?.species ?? l.source

const cleanLines = (v: unknown): PlanLine[] | null => {
  if (!Array.isArray(v)) return null
  const out: PlanLine[] = []
  for (const x of v) {
    if (!x || typeof x !== 'object') continue
    const o = x as Partial<PlanLine>
    if (typeof o.id !== 'string' || typeof o.source !== 'string' || !SOURCES.some((s) => s.id === o.source)) continue
    const blocks = Math.max(0, Math.floor(Number(o.blocks) || 0))
    const weight = Number.isFinite(Number(o.weight)) && Number(o.weight) >= 0 ? Number(o.weight) : blocks
    out.push({ id: o.id, source: o.source, blocks, weight })
  }
  return out
}

/** Reads a saved plan; anything broken falls back to the decided split. */
export function parsePlan(raw: string | null): CropPlan {
  try {
    const v = JSON.parse(raw ?? 'null') as { lines?: unknown; weeks?: unknown } | null
    const lines = cleanLines(v?.lines)
    const weeks: Record<string, PlanLine[]> = {}
    if (v?.weeks && typeof v.weeks === 'object') {
      for (const [k, w] of Object.entries(v.weeks as Record<string, unknown>)) {
        const c = cleanLines(w)
        if (c && c.length && /^-?\d+$/.test(k)) weeks[k] = c
      }
    }
    return { lines: lines && lines.length ? lines : DEFAULT_LINES.map((x) => ({ ...x })), weeks }
  } catch {
    return { lines: DEFAULT_LINES.map((x) => ({ ...x })), weeks: {} }
  }
}

// ---------- the saved choice ----------

// v3 (3 Dec 2026): spawn lines. The old v2 key held the secondary-slot pick, which the new split replaces.
const KEY = 'mycol.crop.v3'
const listeners = new Set<() => void>()
const read = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
let current: CropPlan = parsePlan(read())

const save = (p: CropPlan) => {
  current = p
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* private mode: keep it for this session only */
  }
  listeners.forEach((l) => l())
}
export const getPlan = () => current
const copy = (ls: PlanLine[]) => ls.map((x) => ({ ...x }))
/** The split that runs every week. */
export function setLines(lines: PlanLine[]) {
  save({ ...current, lines: copy(lines) })
}
/**
 * Where one week's own split is saved: the shared farm schedule (every device sees it) once the app has started
 * and registered its saver (ScheduleSync); this device only before that, as it always was.
 */
let saveShared: ((next: (s: FarmSchedule) => FarmSchedule, label: string) => void) | null = null
export function registerScheduleSaver(f: typeof saveShared) {
  saveShared = f
}
/** A different split for one week only; null clears it (that week goes back to the ramp or the usual split). */
export function setWeekLines(iso: string, lines: PlanLine[] | null) {
  const weeks = { ...current.weeks }
  const w = String(weekIndex(iso))
  if (saveShared) {
    // The shared copy is the one that counts; drop any old copy kept on this device only.
    if (weeks[w]) {
      delete weeks[w]
      save({ ...current, weeks })
    }
    saveShared((s) => withWeekLines(s, mondayOfDay(iso), lines && lines.length ? copy(lines) : null), lines && lines.length ? 'WEEK SPLIT SET' : 'WEEK SPLIT CLEARED')
    return
  }
  if (!lines || !lines.length) delete weeks[w]
  else weeks[w] = copy(lines)
  save({ ...current, weeks })
}
// "The next knock" everywhere (xeno.nextKnockDay) is the next one with blocks in it.
setPlannedKnockResolver((from) => nextPlannedKnock(from, (d) => weekLines(d))?.day ?? null)
// When the shared schedule changes, every screen that reads the plan draws again.
onScheduleChange(() => {
  current = { ...current }
  listeners.forEach((l) => l())
})
/** Back to the decided split, no single-week changes. */
export function resetPlan() {
  save({ lines: copy(DEFAULT_LINES), weeks: {} })
}
export function usePlan(): CropPlan {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
    () => current,
  )
}

// ---------- weeks ----------

const ANCHOR = Date.UTC(2024, 0, 1) // a Monday

/** Whole weeks since the anchor Monday for an ISO date (YYYY-MM-DD). */
export function weekIndex(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return Math.floor((Date.UTC(y, m - 1, d) - ANCHOR) / (7 * 86400000))
}

/**
 * The spawn lines for the week holding this date: what the farm knocks that week, in all (Joseph 8 Dec 2026: the
 * ramp drives every planner). In order: the week's own split (run planner) or the ramp step for that week (nothing
 * before the ramp starts), then scaled to the week's bags when a number is set for it (60, 0, 150).
 */
export function weekLines(iso: string, plan: CropPlan = current, sched: FarmSchedule = liveSchedule(), rampStart: string = liveRampStart()): PlanLine[] {
  const mon = mondayOfDay(iso)
  const own = sched.weekLines[mon] ?? plan.weeks[String(weekIndex(iso))]
  const rw = rampWeekOfDay(rampStart, iso)
  const bags = sched.weekBags[mon]
  // Before the ramp's first knock nothing is knocked, unless a split or a number was set for that week by hand.
  const base = own ?? (rw > 0 ? rampLines(rw) : bags !== undefined ? plan.lines : [])
  return bags === undefined ? base : scaleLines(base, bags)
}
/** True when that week has its own split (set in the run planner). */
export const weekIsCustom = (iso: string, plan: CropPlan = current, sched: FarmSchedule = liveSchedule()) => !!(sched.weekLines[mondayOfDay(iso)] ?? plan.weeks[String(weekIndex(iso))])
/** The bags typed for that week (null = none: the ramp or the week's own split decides). */
export const weekBagsSet = (iso: string, sched: FarmSchedule = liveSchedule()): number | null => sched.weekBags[mondayOfDay(iso)] ?? null
/** Where a week's blocks come from, in words. */
export function weekSource(iso: string, plan: CropPlan = current, sched: FarmSchedule = liveSchedule(), rampStart: string = liveRampStart()): string {
  const b = weekBagsSet(iso, sched)
  const rw = rampWeekOfDay(rampStart, iso)
  const what = weekIsCustom(iso, plan, sched) ? 'its own split' : rw > 0 ? `ramp week ${rw}` : 'the usual split (before the ramp starts)'
  return b === null ? `From ${what}.` : b === 0 ? 'No knock this week (set to 0).' : `${b} bags set for this week, shared like ${what}.`
}

/** Lines merged by species, in first-seen order, zero-block species left out. */
export function bySpecies(lines: PlanLine[]): { key: string; bags: number }[] {
  const out: { key: string; bags: number }[] = []
  for (const l of lines) {
    if (l.blocks <= 0) continue
    const key = lineSpecies(l)
    const f = out.find((x) => x.key === key)
    if (f) f.bags += l.blocks
    else out.push({ key, bags: l.blocks })
  }
  return out
}

/** Whole bags per species for the week holding this date. */
export function weekSplit(iso: string, plan: CropPlan = current): { key: string; bags: number }[] {
  return bySpecies(weekLines(iso, plan))
}

/** A typical week, for monthly averages: the usual split. */
export function averageSplit(plan: CropPlan = current): { key: string; bags: number }[] {
  return bySpecies(plan.lines)
}

/** Blocks in the usual week. */
export const planTotal = (plan: CropPlan = current) => plan.lines.reduce((n, l) => n + l.blocks, 0)

const thisWeek = () => weekIndex(new Date().toISOString().slice(0, 10))
/** Single weeks from this week on whose own split uses this species. */
export function upcomingWeeks(key: string, plan: CropPlan = current): number {
  const now = thisWeek()
  return Object.entries(plan.weeks).filter(([w, ls]) => Number(w) >= now && bySpecies(ls).some((x) => x.key === key)).length
}

/** True when the species runs in the usual week. */
export const inUsual = (key: string, plan: CropPlan = current) => averageSplit(plan).some((x) => x.key === key)

/** Bags in a week the species runs (usual week first, then the first upcoming single week), or null if it is not in the plan. */
export function planBagsFor(key: string, plan: CropPlan = current): number | null {
  const u = averageSplit(plan).find((x) => x.key === key)
  if (u) return u.bags
  const now = thisWeek()
  const w = Object.entries(plan.weeks)
    .filter(([k]) => Number(k) >= now)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([, ls]) => bySpecies(ls).find((x) => x.key === key))
    .find(Boolean)
  return w ? w.bags : null
}

/** How often it runs, in words, or null. */
export function frequencyText(key: string, plan: CropPlan = current): string | null {
  if (inUsual(key, plan)) {
    const n = Object.entries(plan.weeks).filter(([w, ls]) => Number(w) >= thisWeek() && !bySpecies(ls).some((x) => x.key === key)).length
    return n ? `EVERY WEEK EXCEPT ${n} UPCOMING WEEK${n > 1 ? 'S' : ''} WITH THEIR OWN SPLIT` : 'EVERY WEEK'
  }
  const n = upcomingWeeks(key, plan)
  return n ? `${n} UPCOMING WEEK${n > 1 ? 'S' : ''} WITH THEIR OWN SPLIT` : null
}
