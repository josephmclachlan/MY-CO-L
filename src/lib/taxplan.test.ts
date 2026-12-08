import { describe, expect, it } from 'vitest'
import { ccssMonth, ccssScaleFor, goalTax, inHandFrom, incomeTax, taxPlan, TAX_ASSUMPTIONS } from './crtax'
import { whatIf, WEEKS_PER_MONTH, type WhatIfIn } from './money'

// Joseph's taxes in WHAT-IF (8 Dec 2026): own CCSS from the independent-worker scale, income tax, IVA (form 151).

describe('own CCSS, independent worker scale 2026', () => {
  it('each level takes its own percentage on the whole income', () => {
    expect(ccssMonth(300_000, 2026, null)).toMatchObject({ level: 1, pct: 7.05, base: 346_789 })
    expect(ccssMonth(300_000, 2026, null).month).toBeCloseTo(346_789 * 0.0705, 2)
    expect(ccssMonth(500_000, 2026, null)).toMatchObject({ level: 2, pct: 9.98 })
    expect(ccssMonth(500_000, 2026, null).month).toBeCloseTo(49_900, 2)
    expect(ccssMonth(1_000_000, 2026, null)).toMatchObject({ level: 3, pct: 13.77 })
    expect(ccssMonth(2_000_000, 2026, null)).toMatchObject({ level: 4, pct: 16 })
    expect(ccssMonth(3_000_000, 2026, null)).toMatchObject({ level: 5, pct: 19.11 })
  })
  it('level edges: the top of a level stays in it', () => {
    expect(ccssMonth(346_789, 2026, null).level).toBe(1)
    expect(ccssMonth(346_790, 2026, null).level).toBe(2)
    expect(ccssMonth(746_185, 2026, null).level).toBe(2)
    expect(ccssMonth(746_186, 2026, null).level).toBe(3)
    expect(ccssMonth(2_238_554, 2026, null).level).toBe(4)
    expect(ccssMonth(2_238_555, 2026, null).level).toBe(5)
  })
  it('a month with no profit still owes the minimum', () => {
    expect(ccssMonth(0, 2026, null).month).toBeCloseTo(24_448.62, 1)
    expect(ccssMonth(-500_000, 2026, null).month).toBeCloseTo(24_448.62, 1)
    expect(ccssMonth(Number.NaN, 2026, null).month).toBeCloseTo(24_448.62, 1)
  })
  it('a typed percentage wins and has no minimum', () => {
    const c = ccssMonth(1_000_000, 2026, 10)
    expect(c).toMatchObject({ auto: false, pct: 10, level: 0, month: 100_000 })
    expect(ccssMonth(-5, 2026, 10).month).toBe(0)
    expect(ccssMonth(1_000_000, 2026, 99).pct).toBe(60)
  })
  it('a year with no scale uses the newest and says so', () => {
    expect(ccssScaleFor(2027)).toMatchObject({ year: 2026, exact: false })
    expect(ccssMonth(500_000, 2027, null)).toMatchObject({ pct: 9.98, scaleExact: false })
  })
})

describe('taxPlan', () => {
  const base = { salesMonth: 2_000_000, suppliesMonth: 600_000, powerMonth: 300_000, fixedMonth: 100_000, year: 2026, ccssPct: null }
  it('one worked example by hand', () => {
    // Profit 1,000,000 a month -> level 3, CCSS 137,700. Taxable 12 x 862,300 = 10,347,600.
    // Tax: 10% of 2,085,000 = 208,500 + 15% of (10,347,600 - 8,329,000) = 302,790 -> 511,290 a year.
    // IVA: 13% of 2,000,000 = 260,000 less 1% of 600,000 + 13% of 300,000 = 45,000 -> 215,000 a month, 860,000 a return.
    const t = taxPlan({ ...base, profitMonth: 1_000_000 })
    expect(t.ccss.month).toBeCloseTo(137_700, 2)
    expect(t.taxableYear).toBeCloseTo(10_347_600, 2)
    expect(t.incomeTaxYear).toBeCloseTo(511_290, 2)
    expect(t.iva).toMatchObject({ charged: 260_000, credit: 45_000, month: 215_000, perReturn: 860_000 })
    expect(t.inHandMonth).toBeCloseTo(1_000_000 - 137_700 - 511_290 / 12, 2)
    expect(t.setAsideMonth).toBeCloseTo(137_700 + 511_290 / 12 + 215_000, 2)
    expect(t.effectivePct).toBeCloseTo(((137_700 + 511_290 / 12) / 1_000_000) * 100, 6)
  })
  it('a loss: no income tax, minimum CCSS, in hand below zero, no effective %', () => {
    const t = taxPlan({ ...base, profitMonth: -200_000 })
    expect(t.incomeTaxYear).toBe(0)
    expect(t.ccss.month).toBeCloseTo(24_448.62, 1)
    expect(t.inHandMonth).toBeLessThan(-200_000)
    expect(t.effectivePct).toBeNull()
  })
  it('IVA in your favour is not put aside', () => {
    const t = taxPlan({ ...base, salesMonth: 0, profitMonth: -1_000_000 })
    expect(t.iva.month).toBeLessThan(0)
    expect(t.setAsideMonth).toBeCloseTo(t.ccss.month, 6)
  })
  it('rates can be changed', () => {
    const t = taxPlan({ ...base, profitMonth: 1_000_000, iva: { suppliesPct: 13 } })
    expect(t.iva.credit).toBeCloseTo(600_000 * 0.13 + 300_000 * 0.13, 6)
  })
  it('inHandFrom matches taxPlan', () => {
    for (const p of [0, 400_000, 900_000, 1_800_000, 5_000_000]) expect(inHandFrom(p, 2026, null)).toBeCloseTo(taxPlan({ ...base, profitMonth: p }).inHandMonth, 6)
  })
  it('the accountant list is there', () => {
    expect(TAX_ASSUMPTIONS.length).toBeGreaterThanOrEqual(5)
  })
})

describe('goalTax with the CCSS scale', () => {
  it('round trip: clearing beforeAll leaves the take-home in hand', () => {
    for (const home of [100_000, 300_000, 600_000, 800_000, 1_200_000, 2_000_000, 3_000_000, 6_000_000]) {
      const g = goalTax(home, null, 2026)
      expect(g.ccssAuto).toBe(true)
      expect(inHandFrom(g.beforeAllYear / 12, 2026, null)).toBeGreaterThanOrEqual(home - 0.01)
      expect(inHandFrom(g.beforeAllYear / 12, 2026, null)).toBeCloseTo(home, 0)
      expect(g.ccssYear).toBeCloseTo(ccssMonth(g.beforeAllYear / 12, 2026, null).month * 12, 0)
      expect(g.incomeTaxYear).toBeCloseTo(incomeTax(g.profitYear, 2026), 0)
    }
  })
  it('it is the smallest profit that gets there (checked by a scan)', () => {
    for (const home of [250_000, 650_000, 1_300_000, 1_900_000]) {
      const g = goalTax(home, null, 2026)
      let first = Infinity
      for (let p = 0; p <= 4_000_000; p += 500) if (inHandFrom(p, 2026, null) >= home) { first = p; break }
      expect(Math.abs(g.beforeAllYear / 12 - first)).toBeLessThanOrEqual(500)
    }
  })
  it('a typed % keeps the old closed form; nothing needed, nothing owed', () => {
    expect(goalTax(3_000_000, 10, 2026).beforeAllYear).toBeCloseTo(49_473_851.85, 1)
    expect(goalTax(0, null, 2026).beforeAllYear).toBe(0)
  })
})

describe('mock trial: what-if numbers into taxes', () => {
  it('a 130-bag week at ₡13,000/kg gives sane taxes and never NaN', () => {
    const i: WhatIfIn = {
      bagsPerWeek: 130,
      species: [{ key: 'BO', sharePct: 100, kgPerBlock: 1.2, pricePerKg: 13_000 }],
      sellPct: 75,
      costPerBlock: 1_500,
      powerAtPlan: 350_000,
      planBags: 130,
      powerVariablePct: 60,
      fixedPerMonth: 80_000,
      lostPct: 5,
    }
    for (const bags of [0, 10, 60, 130, 300, 1000]) {
      const o = whatIf({ ...i, bagsPerWeek: bags })
      const t = taxPlan({ profitMonth: o.profitMonth, salesMonth: o.salesMonth, suppliesMonth: o.suppliesWeek * WEEKS_PER_MONTH, powerMonth: o.powerMonth, fixedMonth: i.fixedPerMonth, year: 2026, ccssPct: null })
      for (const v of [t.ccss.month, t.incomeTaxYear, t.iva.month, t.setAsideMonth, t.inHandMonth]) expect(Number.isFinite(v)).toBe(true)
      expect(t.inHandMonth).toBeLessThanOrEqual(o.profitMonth)
      expect(t.incomeTaxYear).toBeGreaterThanOrEqual(0)
    }
  })
})
