// Costa Rica income tax for a person with a business (impuesto sobre las utilidades, persona fisica con actividad
// lucrativa), for PLANNING only. The accountant files the real return (form D-101).
//
// The bands change every year by decree. 2026 (Decreto 45333-H, fiscal year 1 Jan to 31 Dec 2026):
//   exempt up to 6,244,000 a year; 10% to 8,329,000; 15% to 10,414,000; 20% to 20,872,000; 25% above.
// Source: Ministerio de Hacienda decree as reported by Costa Rican tax firms (checked 6 Dec 2026). A year with no
// table here uses the newest one, and `bandsFor` says so, so the screen can show it.
//
// Not modelled: the small yearly credits for a spouse (31,080) and each child (20,520) in 2026, pagos parciales.
// CCSS (independent worker): the CCSS contribution scale below, unless a percentage is typed (CCSS can set its own).
// IVA: a four-monthly estimate for form 151 (Regimen Especial Agropecuario), see taxPlan.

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

// ---------- CCSS for an independent worker (trabajador independiente) ----------
// The CCSS charges the worker's share of health (SEM) + pension (IVM) at ONE percentage picked by the level the
// monthly income ("ingreso de referencia", net income) falls in, on the whole income, never below the minimum base.
// 2026 scale (worker's share, SEM + IVM): to 346,789: 7.05%; to 746,185: 9.98%; to 1,492,369: 13.77%;
// to 2,238,554: 16%; above: 19.11%. The State pays the rest. Sources: abogadotributario.cr (2026 table) and La Nacion
// 21 Aug 2026 (SEM 2.89%-10.69%, IVM 4.16%-8.42%, 7.05%-19.11% combined; first level = 346,789 or less).
// The 346,789 floor is used as the minimum base (base minima contributiva): CONFIRM WITH CCSS / THE ACCOUNTANT.

export interface CcssLevel {
  /** Monthly income up to this (colones). The last level has Infinity. */
  upTo: number
  /** Worker's share, SEM + IVM, % of the whole monthly income. */
  pct: number
}

export const CCSS_INDEPENDENT: Record<number, { minBase: number; levels: CcssLevel[] }> = {
  2026: {
    minBase: 346_789,
    levels: [
      { upTo: 346_789, pct: 7.05 },
      { upTo: 746_185, pct: 9.98 },
      { upTo: 1_492_369, pct: 13.77 },
      { upTo: 2_238_554, pct: 16 },
      { upTo: Infinity, pct: 19.11 },
    ],
  },
}

/** The CCSS scale for a year. `exact` is false when that year has no table and the newest one stands in. */
export function ccssScaleFor(year: number): { year: number; minBase: number; levels: CcssLevel[]; exact: boolean } {
  if (CCSS_INDEPENDENT[year]) return { year, ...CCSS_INDEPENDENT[year], exact: true }
  const newest = Math.max(...Object.keys(CCSS_INDEPENDENT).map(Number))
  return { year: newest, ...CCSS_INDEPENDENT[newest], exact: false }
}

export interface CcssMonth {
  /** CCSS to pay a month. */
  month: number
  /** The percentage used. */
  pct: number
  /** The income it is worked on (never below the minimum base on the scale). */
  base: number
  /** Level 1-5 on the scale; 0 when a typed percentage is used. */
  level: number
  /** True when the CCSS scale was used, false when a typed percentage was. */
  auto: boolean
  scaleYear: number
  scaleExact: boolean
}

/**
 * Own CCSS a month on a month's net profit. `typedPct` null = the CCSS scale (with its minimum base, so a month
 * with no profit still owes the minimum); a typed % is taken on the profit as it is (0 below zero).
 */
export function ccssMonth(profitMonth: number, year: number, typedPct: number | null): CcssMonth {
  const sc = ccssScaleFor(year)
  const p = Number.isFinite(profitMonth) ? profitMonth : 0
  if (typedPct !== null && Number.isFinite(typedPct)) {
    const pct = Math.min(60, Math.max(0, typedPct))
    const base = Math.max(0, p)
    return { month: (base * pct) / 100, pct, base, level: 0, auto: false, scaleYear: sc.year, scaleExact: sc.exact }
  }
  const base = Math.max(sc.minBase, p)
  const k = sc.levels.findIndex((l) => base <= l.upTo)
  const lv = sc.levels[k < 0 ? sc.levels.length - 1 : k]
  return { month: (base * lv.pct) / 100, pct: lv.pct, base, level: (k < 0 ? sc.levels.length - 1 : k) + 1, auto: true, scaleYear: sc.year, scaleExact: sc.exact }
}

// ---------- the whole tax picture for a month of the what-if ----------

/** IVA rates for the four-monthly estimate. Sales of fresh mushrooms 13% (Joseph, 6 Dec 2026). */
export interface IvaRates {
  /** On sales, %. */
  salesPct: number
  /** Paid on supplies (blocks), % of their cost. PYMPA inputs on the MAG lists pay 1%: a GUESS that all do. */
  suppliesPct: number
  /** Paid on the ICE power bill, % of it. Business power pays 13%. */
  powerPct: number
  /** Paid on other fixed costs, % of them (an accountant's invoice has 13%, a permit none). GUESS 0. */
  fixedPct: number
}
export const IVA_RATES: IvaRates = { salesPct: 13, suppliesPct: 1, powerPct: 13, fixedPct: 0 }

export interface TaxIn {
  /** Profit a month before CCSS and income tax (sales net of IVA minus costs). */
  profitMonth: number
  /** Sales a month, net of IVA (what the farm keeps). */
  salesMonth: number
  suppliesMonth: number
  powerMonth: number
  fixedMonth: number
  year: number
  /** Typed CCSS % (household goal), or null for the CCSS scale. */
  ccssPct: number | null
  iva?: Partial<IvaRates>
}

export interface TaxPlan {
  ccss: CcssMonth
  /** Taxable profit a year: 12 x profit less own CCSS (taken as deductible: confirm with the accountant). */
  taxableYear: number
  incomeTaxYear: number
  incomeTaxMonth: number
  iva: {
    /** IVA charged on sales a month. */
    charged: number
    /** IVA paid on purchases a month (credit). */
    credit: number
    /** To pay a month (negative = in your favour). */
    month: number
    /** One form 151 return covers four months. */
    perReturn: number
    rates: IvaRates
  }
  /** CCSS + income tax a month: comes out of the profit. */
  taxesMonth: number
  /** In hand a month after CCSS and income tax. Negative when the farm loses money. */
  inHandMonth: number
  /** CCSS + income tax + IVA to pay, a month: the cash to put aside. */
  setAsideMonth: number
  /** CCSS + income tax as a share of the profit, % (null when there is no profit). */
  effectivePct: number | null
  bandsYear: number
  bandsExact: boolean
}

/** Every tax the what-if numbers lead to: own CCSS a month, income tax (D-101) and IVA (form 151). */
export function taxPlan(i: TaxIn): TaxPlan {
  const ccss = ccssMonth(i.profitMonth, i.year, i.ccssPct)
  const taxableYear = Math.max(0, i.profitMonth * 12 - ccss.month * 12)
  const incomeTaxYear = incomeTax(taxableYear, i.year)
  const rates = { ...IVA_RATES, ...(i.iva ?? {}) }
  const pos = (v: number) => Math.max(0, Number.isFinite(v) ? v : 0)
  const charged = (pos(i.salesMonth) * rates.salesPct) / 100
  const credit = (pos(i.suppliesMonth) * rates.suppliesPct + pos(i.powerMonth) * rates.powerPct + pos(i.fixedMonth) * rates.fixedPct) / 100
  const ivaMonth = charged - credit
  const taxesMonth = ccss.month + incomeTaxYear / 12
  const b = bandsFor(i.year)
  return {
    ccss,
    taxableYear,
    incomeTaxYear,
    incomeTaxMonth: incomeTaxYear / 12,
    iva: { charged, credit, month: ivaMonth, perReturn: ivaMonth * 4, rates },
    taxesMonth,
    inHandMonth: i.profitMonth - taxesMonth,
    setAsideMonth: taxesMonth + Math.max(0, ivaMonth),
    effectivePct: i.profitMonth > 0 ? (taxesMonth / i.profitMonth) * 100 : null,
    bandsYear: b.year,
    bandsExact: b.exact,
  }
}

/** In hand a month from a month's profit, after own CCSS (scale or typed %) and income tax. */
export function inHandFrom(profitMonth: number, year: number, ccssPct: number | null): number {
  const c = ccssMonth(profitMonth, year, ccssPct)
  const taxable = Math.max(0, profitMonth * 12 - c.month * 12)
  return profitMonth - c.month - incomeTax(taxable, year) / 12
}

export interface GoalTax {
  takeHomeYear: number
  /** Net profit a year before income tax. */
  profitYear: number
  incomeTaxYear: number
  /** Own CCSS a year: the CCSS scale, or the typed percentage of the income before it. */
  ccssYear: number
  /** What the farm must clear a year before CCSS and income tax. */
  beforeAllYear: number
  /** Income tax + CCSS as a share of beforeAllYear, %. */
  effectivePct: number
  bandsYear: number
  bandsExact: boolean
  /** The CCSS percentage that applies at that profit, and whether it came from the CCSS scale. */
  ccssPct: number
  ccssAuto: boolean
}

/**
 * From a monthly take-home target to what the farm must clear before CCSS and income tax.
 * CCSS: `ccssPct` % of the income before it, or (null) the CCSS scale for independent workers; taken as deductible.
 * A planning simplification: confirm both with the accountant.
 */
export function goalTax(takeHomePerMonth: number, ccssPct: number | null, year: number): GoalTax {
  const takeHomeYear = Math.max(0, takeHomePerMonth) * 12
  const profitYear = profitForTakeHome(takeHomeYear, year)
  const b = bandsFor(year)
  let beforeAllYear: number
  if (ccssPct !== null) {
    const c = Math.min(60, Math.max(0, ccssPct)) / 100
    beforeAllYear = profitYear / (1 - c)
  } else if (!(takeHomeYear > 0)) {
    beforeAllYear = 0
  } else {
    // The CCSS scale: try each level. Level 1 has a fixed payment (minimum base); the others a percentage of the
    // whole income. The smallest monthly profit that lands inside its own level wins.
    const sc = ccssScaleFor(year)
    const need = profitYear / 12 // what must be left a month after CCSS
    let best = Infinity
    sc.levels.forEach((lv, k) => {
      const lo = k === 0 ? -Infinity : sc.levels[k - 1].upTo
      const c = lv.pct / 100
      const p = k === 0 ? Math.max(need + sc.minBase * c, need) : need / (1 - c)
      const base = Math.max(sc.minBase, p)
      if (base > lo && base <= lv.upTo && p < best) best = p
    })
    if (!Number.isFinite(best)) best = need / (1 - sc.levels[sc.levels.length - 1].pct / 100)
    beforeAllYear = best * 12
  }
  const c = ccssMonth(beforeAllYear / 12, year, ccssPct)
  return {
    takeHomeYear,
    profitYear,
    incomeTaxYear: profitYear - takeHomeYear,
    ccssYear: beforeAllYear - profitYear,
    beforeAllYear,
    effectivePct: beforeAllYear > 0 ? ((beforeAllYear - takeHomeYear) / beforeAllYear) * 100 : 0,
    bandsYear: b.year,
    bandsExact: b.exact,
    ccssPct: c.pct,
    ccssAuto: c.auto,
  }
}

/** What the what-if tax figures take for granted: each one is for the accountant to confirm. */
export const TAX_ASSUMPTIONS = [
  "Own CCSS: the 2026 scale for independent workers on the month's profit, never below ₡346,789. CCSS sets your real income and level when you sign up.",
  'Own CCSS is taken off the profit before income tax (deductible).',
  'Income tax on a full year of profit at the persona física bands. The 2027 bands are not out yet (they move with inflation), so 2026 stands in. Spouse and child credits are left out.',
  'Farming-only income may pay income tax once, with the March return, instead of three pagos parciales (Ley 7092 art. 22).',
  'IVA: 13% on every sale, less the IVA on purchases with an e-invoice. Supplies at 1% (PYMPA list inputs) and power at 13% are guesses; other fixed costs are taken as carrying no IVA.',
  'IVA is not a cost: the buyer pays it and you hand it on every four months (form 151, due 15 January, 15 May and 15 September). Keep it aside.',
]
