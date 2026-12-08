import { describe, expect, it } from 'vitest'
import { budgetSeed, incomeGoals } from './goals'
import { DEFAULT_HOUSEHOLD } from './household'
import { WEEKS_PER_MONTH, bagsForProfit, whatIf, type WhatIfIn } from './money'

const input: WhatIfIn = { bagsPerWeek: 130, sellPct: 75, costPerBlock: 1500, powerAtPlan: 300000, planBags: 130, powerVariablePct: 60, fixedPerMonth: 0, lostPct: 5, species: [{ key: 'lions-mane', sharePct: 100, kgPerBlock: 0.78, pricePerKg: 10000 }] }

describe('incomeGoals', () => {
  it('works back from the home total to bags a week that clear it after tax', () => {
    const h = { ...DEFAULT_HOUSEHOLD, ccssPct: 10, lines: DEFAULT_HOUSEHOLD.lines.map((l, i) => (i === 0 ? { ...l, amounts: [500000, 0, 0] } : i === 1 ? { ...l, kind: 'farm' as const, amounts: [90000, 0, 0] } : l)) }
    const g = incomeGoals(h, input, 2026)
    expect(g).toHaveLength(3)
    expect(g[0].home).toBe(500000)
    expect(g[0].farm).toBe(90000)
    expect(g[0].tax!.beforeAllYear / 12).toBeGreaterThan(500000)
    const need = g[0].need!
    expect(whatIf({ ...input, bagsPerWeek: need.bags }).profitMonth).toBeGreaterThanOrEqual(g[0].tax!.beforeAllYear / 12)
    expect(whatIf({ ...input, bagsPerWeek: need.bags - 1 }).profitMonth).toBeLessThan(g[0].tax!.beforeAllYear / 12)
    expect(need.carts).toBe(Math.ceil(need.bags / 150))
    expect(g[1].tax).toBeNull()
    expect(g[1].need).toBeNull()
  })
})

describe('budgetSeed', () => {
  it('turns a plan week into a month (52/12 weeks)', () => {
    const s = budgetSeed(120000, 250000)
    expect(s.sales_fresh).toBeCloseTo(520000, 6)
    expect(s.electricity).toBe(250000)
  })
})

describe('profitCurve', async () => {
  const { profitCurve } = await import('./goals')
  it('steps from 0 to max and crosses zero at the break-even', () => {
    const c = profitCurve(input, 300, 50)
    expect(c.map((p) => p.bags)).toEqual([0, 50, 100, 150, 200, 250, 300])
    expect(c[0].profit).toBeLessThan(0)
    const be = whatIf(input).breakEvenBags!
    for (const p of c) expect(p.profit >= 0).toBe(p.bags >= be)
  })
})

describe('bags needed counts every cost (Joseph, 8 Dec 2026)', () => {
  const base: WhatIfIn = {
    bagsPerWeek: 100,
    species: [{ key: 'white', sharePct: 100, kgPerBlock: 0.8, pricePerKg: 13000 }],
    sellPct: 100,
    lostPct: 0,
    costPerBlock: 2000,
    powerAtPlan: 400000,
    planBags: 150,
    powerVariablePct: 60,
    fixedPerMonth: 50000,
  }
  it('the replacement fund is a fixed cost a month, and raises the bags needed', () => {
    const w = whatIf(base)
    const f = whatIf({ ...base, fundPerMonth: 370000 })
    expect(f.costMonth - w.costMonth).toBeCloseTo(370000, 4)
    expect(f.fundWeek * WEEKS_PER_MONTH).toBeCloseTo(370000, 6)
    // A bag sells 0.8 x 13,000 = 10,400, less 2,000 supplies, less 400,000 x 60% / 150 / 4.333 = 369.23 power.
    expect(f.marginPerBag).toBeCloseTo(10400 - 2000 - (400000 * 0.6) / 150 / WEEKS_PER_MONTH, 6)
    // Fixed: 40% of the ICE bill + overheads + fund.
    expect(f.fixedMonth).toBeCloseTo(160000 + 50000 + 370000, 6)
    expect(f.breakEvenBags! * f.marginPerBag * WEEKS_PER_MONTH).toBeCloseTo(f.fixedMonth, 4)
    const goal = 1_000_000
    const a = bagsForProfit(base, goal)!.bags
    const b = bagsForProfit({ ...base, fundPerMonth: 370000 }, goal)!.bags
    expect(b).toBeGreaterThan(a)
    // Bags needed = (fixed + goal) / (margin x weeks a month), rounded up.
    expect(b).toBe(Math.ceil((f.fixedMonth + goal) / (f.marginPerBag * WEEKS_PER_MONTH)))
  })
})
