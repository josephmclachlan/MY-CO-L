// Shared picks for RUN TRENDS, used by the Terminal (screens/Runs.tsx) and Daily (pages/RunTrends.tsx):
// which runs go into a trend line, and how runs are grouped and ranked on COMPARE.

import { addDays, daysBetween } from './xeno'
import { MIN_RUNS, bandOf, groupMeans, linFit, linkOf, type Fit, type Group, type Link } from './runstats'
import { RUN_DIM, RUN_VAR, runValue, runValueSoFar, type Run, type RunVar } from './runs'

const DAY0 = '2020-01-01'
/** A knock day as a number, so time can sit on a chart axis. */
export const dayNum = (d: string) => daysBetween(DAY0, d)
export const numDay = (n: number) => addDays(DAY0, Math.round(n))

export interface TrendDot {
  key: string
  x: number
  y: number
  /** Still growing: shown hollow, left out of the line. */
  open: boolean
}

/**
 * The dots for one column (y) over time (x = 'date') or against another column. Only runs whose growing is over
 * go into the best-fit line; runs still going show with their figure so far.
 */
export function trendDots(runs: Run[], xId: string, yId: string): { dots: TrendDot[]; fit: Fit | null; link: Link; x: RunVar | null; y: RunVar } {
  const yv = RUN_VAR.get(yId) ?? RUN_VAR.get('be')!
  const xv = xId === 'date' ? null : RUN_VAR.get(xId) ?? null
  const xOf = (r: Run, final: boolean) => (xv ? (final ? runValue(r, xv) : runValueSoFar(r, xv)) : dayNum(r.startDay))
  const done: TrendDot[] = []
  const open: TrendDot[] = []
  for (const r of runs) {
    const yf = runValue(r, yv)
    const xf = xOf(r, true)
    if (r.final && yf !== null && xf !== null) {
      done.push({ key: r.id, x: xf, y: yf, open: false })
      continue
    }
    const ys = runValueSoFar(r, yv)
    const xs = xOf(r, false)
    if (ys !== null && xs !== null) open.push({ key: r.id, x: xs, y: ys, open: true })
  }
  const fit = linFit(done)
  return { dots: [...done, ...open], fit, link: linkOf(fit), x: xv, y: yv }
}

export interface Compared {
  groups: Group[]
  /** The best group (highest, or lowest where low is good), once two groups have enough runs. */
  top: Group | null
  band: RunVar | null
  metric: RunVar
}

/**
 * Finished runs grouped by what they were (a RUN_DIMS id) or by a number cut into bands ('band:<column>'), with the
 * average of one column in each group. Bands sort low to high, other groups best first.
 */
export function compareRuns(runs: Run[], dimId: string, metricId: string, speciesName: (k: string) => string = (k) => k): Compared {
  const metric = RUN_VAR.get(metricId) ?? RUN_VAR.get('be')!
  const band = dimId.startsWith('band:') ? RUN_VAR.get(dimId.slice(5)) ?? null : null
  const dim = band ? null : RUN_DIM.get(dimId) ?? RUN_DIM.get('species')!
  const keyOf = (r: Run): string | null => {
    if (band) {
      const v = runValueSoFar(r, band)
      return v === null ? null : bandOf(v, band.step).key
    }
    const k = dim!.get(r)
    return k && dim!.id === 'species' ? speciesName(k) : k
  }
  const lo = (k: string) => Number(k.split(' ')[0])
  const groups = groupMeans(runs, keyOf, (r) => (r.final ? runValue(r, metric) : null)).sort((a, b) => (band ? lo(a.key) - lo(b.key) : metric.good === 'low' ? (a.mean ?? 0) - (b.mean ?? 0) : (b.mean ?? 0) - (a.mean ?? 0)))
  const firm = groups.filter((g) => !g.few && g.mean !== null)
  const top = firm.length >= 2 ? [...firm].sort((a, b) => (metric.good === 'low' ? (a.mean as number) - (b.mean as number) : (b.mean as number) - (a.mean as number)))[0] : null
  return { groups, top, band, metric }
}

export { MIN_RUNS }
