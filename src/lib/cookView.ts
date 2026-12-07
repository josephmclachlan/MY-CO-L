// Shared sums for the cook log, used by the Terminal (PROPULSION) and Daily (Steam cooks):
// the month summary, loss by verdict, the quick-add reading rows and the curve on an even time grid.

import { DEFAULT_ZONES, type CookKind } from '../data/cook'
import { cToF, crParts, crToMs, MIN, toPts, zoneNames, type CookReading, type CookRun, type RunAnalysis } from './cook'
import type { Energy } from './cook'
import { newReading } from './cookActions'
import type { Outcome } from './cookOutcome'

export interface RunInfo {
  an: RunAnalysis
  en: Energy
}

/** Runs, closed, passed, and this month's runs and kWh. `now` decides the month (Costa Rica time). */
export function cookSummary(runs: CookRun[], info: Map<string, RunInfo>, now: number) {
  const done = runs.filter((r) => (info.get(r.id)?.an.verdict ?? 'pending') !== 'pending')
  const passed = done.filter((r) => info.get(r.id)?.an.verdict === 'pass').length
  const month = crParts(now).date.slice(0, 7)
  const mRuns = runs.filter((r) => r.started_at && crParts(Date.parse(r.started_at)).date.startsWith(month))
  const mKwh = mRuns.reduce((n, r) => n + (info.get(r.id)?.en.kwh ?? 0), 0)
  const open = runs.filter((r) => !r.ended_at)
  return { runs: runs.length, closed: done.length, passed, failed: done.length - passed, passRate: done.length ? passed / done.length : null, month, monthRuns: mRuns.length, monthKwh: mKwh, open }
}

/** Blocks or bags loaded and lost, for runs that passed and runs that failed. Only runs with linked loads count. */
export function lossByVerdict(runs: CookRun[], info: Map<string, RunInfo>, of: (id: string) => Outcome) {
  const by = (v: 'pass' | 'fail') => {
    const rs = runs.filter((r) => info.get(r.id)?.an.verdict === v).map((r) => of(r.id)).filter((o) => o.loaded > 0)
    const loaded = rs.reduce((n, o) => n + o.loaded, 0)
    const lost = rs.reduce((n, o) => n + o.lost, 0)
    return { runs: rs.length, loaded, lost, share: loaded ? lost / loaded : null }
  }
  return { pass: by('pass'), fail: by('fail') }
}

/** The probes to offer for a run: the default ones for its kind, then any others already logged. */
export function zonesFor(kind: CookKind, mine: CookReading[]): string[] {
  const z = [...DEFAULT_ZONES[kind]]
  for (const n of zoneNames(mine)) if (!z.includes(n)) z.push(n)
  return z
}

/**
 * The reading rows for one quick add. `values` maps probe name to the typed text; GAUGE is psi, others are
 * degrees in `unit` (stored as F). `time` is HH:MM or empty for now; a time later than now means yesterday.
 * Returns the rows, or a plain sentence saying what is wrong.
 */
export function readingRows(runId: string, values: Record<string, string>, unit: 'F' | 'C', time: string, now: number = Date.now()): { rows: CookReading[]; at: number } | { err: string } {
  let at = now
  if (time.trim()) {
    at = crToMs(crParts(now).date, time)
    if (!Number.isFinite(at)) return { err: 'Type the time as HH:MM, like 14:30.' }
    if (at > now + 5 * MIN) at -= 24 * 3600000
  }
  const rows: CookReading[] = []
  for (const [zone, raw] of Object.entries(values)) {
    const name = zone.trim().toUpperCase()
    if (!name || raw.trim() === '') continue
    const v = Number(raw.replace(',', '.'))
    if (!Number.isFinite(v)) return { err: `${name}: that is not a number.` }
    if (name === 'GAUGE') {
      if (v < 0 || v > 40) return { err: `Gauge: ${v} psi looks wrong.` }
      rows.push(newReading(runId, at, 'GAUGE', null, v))
    } else {
      const f = unit === 'C' ? cToF(v) : v
      if (f < -40 || f > 400) return { err: `${name}: ${v} looks wrong for degrees ${unit}.` }
      rows.push(newReading(runId, at, name, Math.round(f * 10) / 10, null))
    }
  }
  if (!rows.length) return { err: 'Type at least one reading.' }
  return { rows, at }
}

/** When to close a run: the last reading if it is after the start, otherwise now. */
export const closeAt = (an: RunAnalysis, now: number = Date.now()) => (an.end && an.end > (an.origin ?? 0) ? an.end : now)

/**
 * Temperature curves on an even time grid, so a line chart can draw them. Each probe is drawn straight between
 * its own readings (as the Terminal curve does) and is empty outside its first and last reading. Degrees F.
 * About `points` steps, rounded to 5 minutes.
 */
export function curveGrid(readings: CookReading[], points = 60): { at: number[]; zones: { zone: string; values: (number | null)[] }[] } {
  const temp = readings.filter((r) => r.temp_f !== null)
  const zones = zoneNames(temp).map((zone) => ({ zone, pts: toPts(temp.filter((r) => r.zone === zone)) })).filter((z) => z.pts.length)
  if (!zones.length) return { at: [], zones: [] }
  const from = Math.min(...zones.map((z) => z.pts[0].t))
  const to = Math.max(...zones.map((z) => z.pts[z.pts.length - 1].t))
  const step = Math.max(5, Math.ceil((to - from) / MIN / Math.max(1, points - 1) / 5) * 5) * MIN
  const at: number[] = []
  for (let t = from; t <= to + 1; t += step) at.push(t)
  if (at[at.length - 1] < to) at.push(to)
  const valueAt = (pts: { t: number; f: number }[], t: number): number | null => {
    if (t < pts[0].t || t > pts[pts.length - 1].t) return null
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      if (p.t === t) return p.f
      if (p.t > t) {
        const q = pts[i - 1]
        return Math.round((q.f + ((p.f - q.f) * (t - q.t)) / (p.t - q.t)) * 10) / 10
      }
    }
    return pts[pts.length - 1].f
  }
  return { at, zones: zones.map((z) => ({ zone: z.zone, values: at.map((t) => valueAt(z.pts, t)) })) }
}
