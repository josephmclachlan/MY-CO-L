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
/** A different split for one week only; null clears it (that week goes back to the usual split). */
export function setWeekLines(iso: string, lines: PlanLine[] | null) {
  const weeks = { ...current.weeks }
  const w = String(weekIndex(iso))
  if (!lines || !lines.length) delete weeks[w]
  else weeks[w] = copy(lines)
  save({ ...current, weeks })
}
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

/** The spawn lines for the week holding this date. */
export function weekLines(iso: string, plan: CropPlan = current): PlanLine[] {
  return plan.weeks[String(weekIndex(iso))] ?? plan.lines
}
/** True when that week has its own split. */
export const weekIsCustom = (iso: string, plan: CropPlan = current) => !!plan.weeks[String(weekIndex(iso))]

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
