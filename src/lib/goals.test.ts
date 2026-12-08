import { describe, expect, it } from 'vitest'
import { budgetSeed, incomeGoals } from './goals'
import { DEFAULT_HOUSEHOLD } from './household'
import { whatIf, type WhatIfIn } from './money'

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
