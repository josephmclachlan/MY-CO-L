// RUN TRENDS statistics: a straight-line fit, how strong a link is, and whether it could be chance.
// Pure maths, no farm data in here. Covered by runstats.test.ts against hand-worked and textbook values.
//
// Why the chance test is here: with a handful of runs, two columns of numbers very often seem to move
// together by luck alone. Every link the screens show is run through `linkOf`, which says TOO FEW RUNS
// under MIN_RUNS and NO CLEAR LINK when luck alone would give a line this steep more than 1 time in 10.

/** Runs needed before a trend, a link or the farm's own averages are trusted (Joseph, 6 Dec 2026: 5 per species). */
export const MIN_RUNS = 5
/** A group with fewer runs than this is shown, but marked FEW RUNS. */
export const MIN_GROUP = 3

export interface Pt {
  x: number
  y: number
}

export interface Fit {
  n: number
  /** y = intercept + slope * x. null when every x is the same (no line can be drawn). */
  slope: number | null
  intercept: number | null
  /** Pearson r, -1 to 1. null when x or y never changes. */
  r: number | null
  /** Chance of an r this far from 0 if there were no link at all (two-sided). null under 3 points or no r. */
  p: number | null
  meanX: number
  meanY: number
}

export const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null)

/** Sample standard deviation (n - 1). null under 2 values. */
export function sd(xs: number[]): number | null {
  if (xs.length < 2) return null
  const m = mean(xs) as number
  return Math.sqrt(xs.reduce((n, x) => n + (x - m) ** 2, 0) / (xs.length - 1))
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const h = s.length >> 1
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2
}

// ---- the t distribution, by the regularized incomplete beta function (continued fraction) ----

/** ln Γ(x), Lanczos approximation (g = 7, n = 9): good to about 1e-13 for x > 0. */
export function lnGamma(x: number): number {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x)
  x -= 1
  let a = c[0]
  const t = x + 7.5
  for (let i = 1; i < 9; i++) a += c[i] / (x + i)
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a)
}

function betaCf(a: number, b: number, x: number): number {
  const TINY = 1e-300
  let c = 1
  let d = 1 - ((a + b) * x) / (a + 1)
  if (Math.abs(d) < TINY) d = TINY
  d = 1 / d
  let h = d
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2))
    d = 1 + aa * d
    if (Math.abs(d) < TINY) d = TINY
    c = 1 + aa / c
    if (Math.abs(c) < TINY) c = TINY
    d = 1 / d
    h *= d * c
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1))
    d = 1 + aa * d
    if (Math.abs(d) < TINY) d = TINY
    c = 1 + aa / c
    if (Math.abs(c) < TINY) c = TINY
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < 1e-14) break
  }
  return h
}

/** Regularized incomplete beta I_x(a, b), 0 <= x <= 1. */
export function betaInc(a: number, b: number, x: number): number {
  if (!(x > 0)) return 0
  if (x >= 1) return 1
  const front = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x))
  return x < (a + 1) / (a + b + 2) ? (front * betaCf(a, b, x)) / a : 1 - (front * betaCf(b, a, 1 - x)) / b
}

/** Two-sided p of a t value with df degrees of freedom. */
export function tTwoSided(t: number, df: number): number {
  if (!(df > 0) || !Number.isFinite(t)) return Number.isFinite(t) ? 1 : 0
  return Math.min(1, Math.max(0, betaInc(df / 2, 0.5, df / (df + t * t))))
}

/** Two-sided p of a Pearson r from n pairs (the chance of an r this strong with no real link). */
export function pOfR(r: number, n: number): number | null {
  if (n < 3 || !Number.isFinite(r)) return null
  const a = Math.min(1, Math.abs(r))
  if (a >= 1) return 0
  return tTwoSided(a * Math.sqrt((n - 2) / (1 - a * a)), n - 2)
}

/** Least-squares line through the points, with r and its chance value. Points with a non-finite x or y are dropped. */
export function linFit(points: Pt[]): Fit | null {
  const pts = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  const n = pts.length
  if (!n) return null
  const meanX = pts.reduce((s, p) => s + p.x, 0) / n
  const meanY = pts.reduce((s, p) => s + p.y, 0) / n
  let sxx = 0
  let syy = 0
  let sxy = 0
  for (const p of pts) {
    sxx += (p.x - meanX) ** 2
    syy += (p.y - meanY) ** 2
    sxy += (p.x - meanX) * (p.y - meanY)
  }
  // "No spread" is judged against the size of the numbers, so 60, 60, 60.0000001 does not count as a spread.
  const flatX = !(sxx > 1e-12 * n * Math.max(1, meanX * meanX))
  const flatY = !(syy > 1e-12 * n * Math.max(1, meanY * meanY))
  const slope = flatX ? null : sxy / sxx
  const intercept = slope === null ? null : meanY - slope * meanX
  const r = flatX || flatY ? null : Math.max(-1, Math.min(1, sxy / Math.sqrt(sxx * syy)))
  return { n, slope, intercept, r, p: r === null ? null : pOfR(r, n), meanX, meanY }
}

export type LinkLevel = 'TOO FEW' | 'FLAT' | 'NONE' | 'POSSIBLE' | 'LIKELY'
export interface Link {
  level: LinkLevel
  /** up = more x goes with more y. null when there is no link to speak of. */
  dir: 'up' | 'down' | null
  n: number
  r: number | null
  p: number | null
  /** How many more runs before the app will judge it (TOO FEW only). */
  need: number
}

/** P below this = LIKELY. */
export const P_LIKELY = 0.05
/** P below this (and not LIKELY) = POSSIBLE. */
export const P_POSSIBLE = 0.1

/** Plain reading of a fit: is there a link, which way, and can it be trusted yet. */
export function linkOf(fit: Fit | null, minRuns = MIN_RUNS): Link {
  const n = fit?.n ?? 0
  if (!fit || n < minRuns) return { level: 'TOO FEW', dir: null, n, r: fit?.r ?? null, p: fit?.p ?? null, need: Math.max(0, minRuns - n) }
  if (fit.r === null || fit.p === null) return { level: 'FLAT', dir: null, n, r: null, p: null, need: 0 }
  const dir = fit.r > 0 ? 'up' : fit.r < 0 ? 'down' : null
  if (fit.p < P_LIKELY) return { level: 'LIKELY', dir, n, r: fit.r, p: fit.p, need: 0 }
  if (fit.p < P_POSSIBLE) return { level: 'POSSIBLE', dir, n, r: fit.r, p: fit.p, need: 0 }
  return { level: 'NONE', dir: null, n, r: fit.r, p: fit.p, need: 0 }
}

/** "1 IN 20" style odds for a chance value, for people who do not read p values. */
export function oddsText(p: number | null): string {
  if (p === null) return '-'
  if (p >= 0.5) return 'MORE THAN 1 IN 2'
  if (p < 0.001) return 'UNDER 1 IN 1000'
  return `1 IN ${Math.max(2, Math.round(1 / p))}`
}

// ---- groups ----

export interface Group {
  key: string
  n: number
  mean: number | null
  min: number | null
  max: number | null
  sd: number | null
  /** Under MIN_GROUP runs: shown, but not to be leaned on. */
  few: boolean
}

/** Rows grouped by a key, with the average of one value in each group. Rows with no key or no value are left out. */
export function groupMeans<T>(rows: T[], keyOf: (r: T) => string | null, valOf: (r: T) => number | null): Group[] {
  const by = new Map<string, number[]>()
  for (const r of rows) {
    const k = keyOf(r)
    const v = valOf(r)
    if (k === null || k === '' || v === null || !Number.isFinite(v)) continue
    const a = by.get(k)
    if (a) a.push(v)
    else by.set(k, [v])
  }
  return [...by].map(([key, xs]) => ({ key, n: xs.length, mean: mean(xs), min: Math.min(...xs), max: Math.max(...xs), sd: sd(xs), few: xs.length < MIN_GROUP }))
}

/** The band a value falls in when a number is cut into equal steps: 58-60, 60-62 ... `lo` is the band's floor. */
export function bandOf(v: number, step: number): { lo: number; hi: number; key: string } {
  const s = step > 0 ? step : 1
  // Round away float dust first, so 60 with a step of 2 lands in 60-62 and never in 58-60.
  const lo = Math.floor(Math.round((v / s) * 1e6) / 1e6) * s
  const dp = s >= 1 ? 0 : s >= 0.1 ? 1 : 2
  const f = (n: number) => n.toFixed(dp)
  return { lo, hi: lo + s, key: `${f(lo)} TO ${f(lo + s)}` }
}
