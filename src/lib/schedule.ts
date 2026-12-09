// THE FARM SCHEDULE (Joseph 8 Dec 2026): one set of rules for when the farm knocks and steams, saved once and
// shared by every device and both faces. Nothing about the week is fixed in code any more:
//
//   knockDays   the weekdays the pattern knocks on (1 = Monday ... 7 = Sunday). Tuesday by default; add a second
//               day and the week's bags are shared between them.
//   steamLead   days between a steam cook and its knock (1 = the day before: Monday steam, Tuesday knock).
//   checkLead   days between a ramp check and the first knock of the step it opens (4 = the Friday before).
//   steps       the production ramp: bags a week, knocks at that size, and the species split, step by step.
//   weekBags    one number for one week: 60, 0 or 150. Overrides the ramp for that week; the split keeps its shape.
//   weekLines   one week's own split (set in the run planner), shared by every device.
//   skip        single pattern knock days left out (when two knock days run and one week needs only one).
//   extra       one-off runs: a knock (and its steam cook) on any day, as many a week as wanted.
//
// The run planner is where knocks and cooks are added and the rules above are changed (both faces).
// src/lib/calendar.ts lays the knocks out; src/data/cropplan.ts weekLines() answers "what is knocked that week"
// for every other screen from the same rules.

import type { PlanLine } from '../data/spawnsources'
import { addDays } from './days'

export const SCHEDULE_ID = 'schedule'

export const DOW_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

export interface StepDef {
  /** Bags a week at this step. */
  bags: number
  /** Knock weeks at this size before the next step (the last step carries on, so its count only sets how long the plan table runs). */
  knocks: number
  /** White oyster, grey oyster, lion's mane, golden, pink. */
  split: [number, number, number, number, number]
}

export interface ExtraRun {
  id: string
  /** Knock day. */
  knock: string
  /** Steam cook day for these blocks (null = cooked with another run). */
  steam: string | null
  lines: PlanLine[]
  note: string
}

export interface FarmSchedule {
  knockDays: number[]
  steamLead: number
  checkLead: number
  steps: StepDef[]
  weekBags: Record<string, number>
  weekLines: Record<string, PlanLine[]>
  skip: string[]
  extra: ExtraRun[]
}

/** The ramp guide of 7 Dec 2026 (decided by Joseph: +30 a step, 4 knocks a step, 150 from 20 Apr 2027). */
export const DEFAULT_STEPS: StepDef[] = [
  { bags: 30, knocks: 3, split: [6, 6, 12, 3, 3] },
  { bags: 60, knocks: 4, split: [12, 12, 24, 6, 6] },
  { bags: 90, knocks: 4, split: [18, 18, 30, 12, 12] },
  { bags: 120, knocks: 4, split: [24, 24, 42, 15, 15] },
  { bags: 150, knocks: 5, split: [30, 30, 54, 18, 18] },
]

export const DEFAULT_SCHEDULE: FarmSchedule = {
  knockDays: [2],
  steamLead: 1,
  checkLead: 4,
  steps: DEFAULT_STEPS,
  weekBags: {},
  weekLines: {},
  skip: [],
  extra: [],
}

// ---------- reading a saved schedule (bad values fall back, nothing throws) ----------

const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const int = (v: unknown, d: number, lo: number, hi: number) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d
}

function cleanLines(v: unknown): PlanLine[] | null {
  if (!Array.isArray(v)) return null
  const out: PlanLine[] = []
  for (const x of v) {
    if (!x || typeof x !== 'object') continue
    const o = x as Partial<PlanLine>
    if (typeof o.id !== 'string' || typeof o.source !== 'string') continue
    const blocks = int(o.blocks, 0, 0, 5000)
    out.push({ id: o.id, source: o.source, blocks, weight: Number.isFinite(Number(o.weight)) ? Math.max(0, Number(o.weight)) : blocks })
  }
  return out
}

export function cleanSteps(v: unknown): StepDef[] {
  if (!Array.isArray(v) || !v.length) return DEFAULT_STEPS.map((s) => ({ ...s, split: [...s.split] as StepDef['split'] }))
  const out: StepDef[] = []
  for (const x of v.slice(0, 12)) {
    const o = (x && typeof x === 'object' ? x : {}) as Partial<StepDef>
    const split = (Array.isArray(o.split) ? o.split : []).slice(0, 5).map((n) => int(n, 0, 0, 2000))
    while (split.length < 5) split.push(0)
    // The split is the truth; a step with no split shares its bags like the full cart.
    const sum = split.reduce((a, b) => a + b, 0)
    const bags = sum || int(o.bags, 0, 0, 5000)
    out.push({ bags, knocks: int(o.knocks, 4, 1, 52), split: (sum ? split : spread(bags, DEFAULT_STEPS[DEFAULT_STEPS.length - 1].split)) as StepDef['split'] })
  }
  return out.length ? out : DEFAULT_STEPS
}

export function mergeSchedule(v: unknown): FarmSchedule {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const d = DEFAULT_SCHEDULE
  const days = Array.isArray(o.knockDays) ? [...new Set(o.knockDays.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7))].sort() : d.knockDays
  const weekBags: Record<string, number> = {}
  if (o.weekBags && typeof o.weekBags === 'object') for (const [k, n] of Object.entries(o.weekBags as Record<string, unknown>)) if (isDay(k)) weekBags[k] = int(n, 0, 0, 5000)
  const weekLines: Record<string, PlanLine[]> = {}
  if (o.weekLines && typeof o.weekLines === 'object') for (const [k, ls] of Object.entries(o.weekLines as Record<string, unknown>)) {
    const c = cleanLines(ls)
    if (isDay(k) && c && c.length) weekLines[k] = c
  }
  const extra: ExtraRun[] = []
  if (Array.isArray(o.extra))
    for (const x of o.extra) {
      const r = (x && typeof x === 'object' ? x : {}) as Partial<ExtraRun>
      const lines = cleanLines(r.lines)
      if (typeof r.id !== 'string' || !isDay(r.knock) || !lines) continue
      extra.push({ id: r.id, knock: r.knock, steam: isDay(r.steam) ? r.steam : null, lines, note: typeof r.note === 'string' ? r.note.slice(0, 200) : '' })
    }
  return {
    knockDays: days.length ? days : d.knockDays,
    steamLead: int(o.steamLead, d.steamLead, 0, 7),
    checkLead: int(o.checkLead, d.checkLead, 0, 14),
    steps: cleanSteps(o.steps),
    weekBags,
    weekLines,
    skip: Array.isArray(o.skip) ? o.skip.filter(isDay) : [],
    extra: extra.sort((a, b) => a.knock.localeCompare(b.knock)),
  }
}

// ---------- the live schedule (set once at the top of the app, read by plain functions everywhere) ----------

let live: FarmSchedule = DEFAULT_SCHEDULE
let liveStart = '2027-01-05'
const subs = new Set<() => void>()
export const liveSchedule = () => live
export const liveRampStart = () => liveStart
/** Point the plain functions at the saved schedule. Returns true when it changed; call notifySchedule() after render. */
export function setLiveSchedule(s: FarmSchedule, rampStart: string): boolean {
  if (s === live && rampStart === liveStart) return false
  live = s
  liveStart = rampStart
  return true
}
/** Tell the screens that read the plan to draw again (from an effect, never during a render). */
export const notifySchedule = () => subs.forEach((f) => f())
/** Run `f` whenever the live schedule changes (the crop plan re-reads its weeks). */
export function onScheduleChange(f: () => void): () => void {
  subs.add(f)
  return () => subs.delete(f)
}

// ---------- weeks and days ----------

const dowOf = (day: string) => ((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7) + 1
/** The Monday of the week holding a day. */
export const mondayOfDay = (day: string) => addDays(day, -(dowOf(day) - 1))
export const dayOfWeek = dowOf

/** Shares `total` out in the proportions of `weights`, whole numbers that add up exactly (largest remainder). */
export function spread(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0)
  if (total <= 0 || sum <= 0) return weights.map(() => 0)
  const raw = weights.map((w) => (Math.max(0, w) / sum) * total)
  const out = raw.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1])
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k][1]]++
  return out
}

/** Lines scaled to a new total, keeping their shape. A line's weight carries the shape when its blocks are all 0. */
export function scaleLines(lines: PlanLine[], total: number): PlanLine[] {
  const have = lines.reduce((t, l) => t + l.blocks, 0)
  const w = have > 0 ? lines.map((l) => l.blocks) : lines.map((l) => l.weight || 1)
  const n = spread(total, w)
  return lines.map((l, i) => ({ ...l, blocks: n[i] }))
}

/** The ramp week (1-based) of the week holding `day`, counted in calendar weeks from the first knock's week; 0 = before. */
export function rampWeekOfDay(start: string, day: string): number {
  const d = Math.round((Date.parse(`${mondayOfDay(day)}T12:00:00Z`) - Date.parse(`${mondayOfDay(start)}T12:00:00Z`)) / 86400000)
  return d < 0 ? 0 : Math.floor(d / 7) + 1
}

/** Blocks the schedule knocks in the week holding `day` (pattern and one-off runs). */
export function weekPlanned(day: string, weekLines: (day: string) => PlanLine[], s: FarmSchedule = live, rampStart: string = liveStart): number {
  const mon = mondayOfDay(day)
  return knocksBetween(mon, addDays(mon, 6), weekLines, s, rampStart).reduce((t, k) => t + k.lines.reduce((a, l) => a + l.blocks, 0), 0)
}

/** The steam day for a knock. */
export const steamFor = (knock: string, s: FarmSchedule = live) => addDays(knock, -s.steamLead)

export interface PlannedKnock {
  id: string
  day: string
  steam: string | null
  lines: PlanLine[]
  /** A one-off run added by hand (not the weekly pattern). */
  extra: boolean
  note?: string
}

/**
 * Every knock planned from `from` to `to`: the weekly pattern (the week's lines shared between its knock days)
 * and the one-off runs. `weekLines(monday)` is the week's full split (src/data/cropplan.ts weekLines).
 */
export function knocksBetween(from: string, to: string, weekLines: (day: string) => PlanLine[], s: FarmSchedule = live, rampStart: string = liveStart): PlannedKnock[] {
  const out: PlannedKnock[] = []
  for (let mon = mondayOfDay(from); mon <= to; mon = addDays(mon, 7)) {
    // Before the ramp's first knock nothing is planned, unless a number was typed for that week (a test run).
    const typed = s.weekBags[mon] !== undefined || !!s.weekLines[mon]
    const days = s.knockDays.map((k) => addDays(mon, k - 1)).filter((d) => d >= rampStart || typed)
    const live = days.filter((d) => !s.skip.includes(d))
    if (!live.length) continue
    const lines = weekLines(mon)
    const total = lines.reduce((t, l) => t + l.blocks, 0)
    if (!total) continue
    const shares = spread(total, live.map(() => 1))
    live.forEach((day, i) => {
      if (day < from || day > to || !shares[i]) return
      out.push({ id: `k:${day}`, day, steam: steamFor(day, s), lines: live.length === 1 ? lines : scaleLines(lines, shares[i]), extra: false })
    })
  }
  for (const r of s.extra) if (r.knock >= from && r.knock <= to && r.lines.some((l) => l.blocks > 0)) out.push({ id: `x:${r.id}`, day: r.knock, steam: r.steam, lines: r.lines, extra: true, note: r.note })
  return out.sort((a, b) => a.day.localeCompare(b.day) || Number(a.extra) - Number(b.extra))
}

/** The first planned knock on or after `from` (pattern or one-off), within a year; null = nothing planned. */
export function nextPlannedKnock(from: string, weekLines: (day: string) => PlanLine[], s: FarmSchedule = live, rampStart: string = liveStart): PlannedKnock | null {
  for (let a = from; a <= addDays(from, 371); a = addDays(a, 56)) {
    const k = knocksBetween(a, addDays(a, 55), weekLines, s, rampStart).find((x) => x.day >= from)
    if (k) return k
  }
  return null
}

// ---------- edits (each returns the new schedule; the store saves it) ----------

/** Set one week's bags (null = back to the ramp or the usual split). */
export function withWeekBags(s: FarmSchedule, monday: string, bags: number | null): FarmSchedule {
  const weekBags = { ...s.weekBags }
  if (bags === null) delete weekBags[mondayOfDay(monday)]
  else weekBags[mondayOfDay(monday)] = Math.max(0, Math.round(bags))
  return { ...s, weekBags }
}
export function withWeekLines(s: FarmSchedule, monday: string, lines: PlanLine[] | null): FarmSchedule {
  const weekLines = { ...s.weekLines }
  const k = mondayOfDay(monday)
  if (!lines || !lines.length) delete weekLines[k]
  else weekLines[k] = lines.map((l) => ({ ...l }))
  return { ...s, weekLines }
}
export function withExtra(s: FarmSchedule, run: ExtraRun): FarmSchedule {
  return { ...s, extra: [...s.extra.filter((r) => r.id !== run.id), run].sort((a, b) => a.knock.localeCompare(b.knock)) }
}
export const withoutExtra = (s: FarmSchedule, id: string): FarmSchedule => ({ ...s, extra: s.extra.filter((r) => r.id !== id) })
export function withSkip(s: FarmSchedule, day: string, skip: boolean): FarmSchedule {
  const set = new Set(s.skip)
  if (skip) set.add(day)
  else set.delete(day)
  return { ...s, skip: [...set].sort() }
}

/** A plain check of a one-off run before it is saved. */
export function checkExtra(r: Pick<ExtraRun, 'knock' | 'steam' | 'lines'>): string | null {
  if (!isDay(r.knock)) return 'Pick the knock day.'
  if (!r.lines.some((l) => l.blocks > 0)) return 'Type how many blocks.'
  if (r.steam && r.steam > r.knock) return 'The steam cook comes before the knock.'
  return null
}

// ---------- "the next knock", for every screen ----------

let plannedResolver: ((from: string) => string | null) | null = null
/** The crop plan registers how to find the next knock that really has blocks (src/data/cropplan.ts). */
export function setPlannedKnockResolver(f: typeof plannedResolver) {
  plannedResolver = f
}
/**
 * The next knock day on or after `from`: the first planned knock with blocks (pattern or one-off), else the next
 * pattern weekday. Replaces the old fixed "next Tuesday" (xeno.nextKnockDay calls this).
 */
export function nextKnockOn(from: string): string {
  const p = plannedResolver?.(from)
  if (p) return p
  for (let k = 0; k < 7; k++) {
    const d = addDays(from, k)
    if (live.knockDays.includes(dowOf(d))) return d
  }
  return from
}
/** The first pattern knock day in the week that starts on `monday`. */
export const firstKnockDayOf = (monday: string, s: FarmSchedule = live) => addDays(monday, Math.min(...s.knockDays) - 1)
