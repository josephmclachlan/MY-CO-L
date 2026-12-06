// Costa Rica income tax for a person with a business (impuesto sobre las utilidades, persona fisica con actividad
// lucrativa), for PLANNING only. The accountant files the real return (form D-101).
//
// The bands change every year by decree. 2026 (Decreto 45333-H, fiscal year 1 Jan to 31 Dec 2026):
//   exempt up to 6,244,000 a year; 10% to 8,329,000; 15% to 10,414,000; 20% to 20,872,000; 25% above.
// Source: Ministerio de Hacienda decree as reported by Costa Rican tax firms (checked 6 Dec 2026). A year with no
// table here uses the newest one, and `bandsFor` says so, so the screen can show it.
//
// Not modelled: the small yearly credits for a spouse and children, pagos parciales (advance payments), IVA.
// CCSS (independent worker) is a typed percentage, because it depends on the income band CCSS sets.

export interface Band {
  /** Profit above this (colones a year) ... */
  from: number
  /** ... is taxed at this rate. */
  rate: number
}

export const PF_BANDS: Record<number, Band[]> = {
  2026: [
    { from: 0, rate: 0 },
    { from: 6_244_000, rate: 0.1 },
    { from: 8_329_000, rate: 0.15 },
    { from: 10_414_000, rate: 0.2 },
    { from: 20_872_000, rate: 0.25 },
  ],
}

/** The bands for a fiscal year. `exact` is false when that year has no table and the newest one stands in. */
export function bandsFor(year: number): { year: number; bands: Band[]; exact: boolean } {
  if (PF_BANDS[year]) return { year, bands: PF_BANDS[year], exact: true }
  const newest = Math.max(...Object.keys(PF_BANDS).map(Number))
  return { year: newest, bands: PF_BANDS[newest], exact: false }
}

/** Income tax on a year's net profit. */
export function incomeTax(profit: number, year: number): number {
  const { bands } = bandsFor(year)
  let tax = 0
  for (let k = 0; k < bands.length; k++) {
    const top = k + 1 < bands.length ? bands[k + 1].from : Infinity
    if (profit > bands[k].from) tax += (Math.min(profit, top) - bands[k].from) * bands[k].rate
  }
  return Math.max(0, tax)
}

/** The net profit a year that leaves `takeHome` after income tax (the inverse of incomeTax). */
export function profitForTakeHome(takeHome: number, year: number): number {
  if (!(takeHome > 0)) return 0
  const { bands } = bandsFor(year)
  let kept = 0 // take-home at the bottom of the band
  for (let k = 0; k < bands.length; k++) {
    const top = k + 1 < bands.length ? bands[k + 1].from : Infinity
    const keptAtTop = kept + (top - bands[k].from) * (1 - bands[k].rate)
    if (takeHome <= keptAtTop) return bands[k].from + (takeHome - kept) / (1 - bands[k].rate)
    kept = keptAtTop
  }
  return takeHome
}

export interface GoalTax {
  takeHomeYear: number
  /** Net profit a year before income tax. */
  profitYear: number
  incomeTaxYear: number
  /** CCSS a year at the typed percentage of what is left before it (0 when no percentage is typed). */
  ccssYear: number
  /** What the farm must clear a year before CCSS and income tax. */
  beforeAllYear: number
  /** Income tax + CCSS as a share of beforeAllYear, %. */
  effectivePct: number
  bandsYear: number
  bandsExact: boolean
}

/**
 * From a monthly take-home target to what the farm must clear before CCSS and income tax.
 * CCSS is taken as `ccssPct` % of the income before it, and as deductible: beforeAll x (1 - ccss) = profit.
 * A planning simplification: confirm both with the accountant.
 */
export function goalTax(takeHomePerMonth: number, ccssPct: number, year: number): GoalTax {
  const takeHomeYear = Math.max(0, takeHomePerMonth) * 12
  const profitYear = profitForTakeHome(takeHomeYear, year)
  const c = Math.min(60, Math.max(0, ccssPct)) / 100
  const beforeAllYear = profitYear / (1 - c)
  const b = bandsFor(year)
  return {
    takeHomeYear,
    profitYear,
    incomeTaxYear: profitYear - takeHomeYear,
    ccssYear: beforeAllYear - profitYear,
    beforeAllYear,
    effectivePct: beforeAllYear > 0 ? ((beforeAllYear - takeHomeYear) / beforeAllYear) * 100 : 0,
    bandsYear: b.year,
    bandsExact: b.exact,
  }
}
