// Costa Rica income tax bands, hand worked (2026, Decreto 45333-H).
import { describe, expect, it } from 'vitest'
import { bandsFor, goalTax, incomeTax, profitForTakeHome } from './crtax'

describe('income tax on a year of profit, 2026 bands', () => {
  it('is zero up to the exempt band', () => {
    expect(incomeTax(0, 2026)).toBe(0)
    expect(incomeTax(6_244_000, 2026)).toBe(0)
  })
  it('adds each band', () => {
    // 10% x (8,329,000 - 6,244,000) = 208,500
    expect(incomeTax(8_329_000, 2026)).toBeCloseTo(208_500)
    // + 15% x 2,085,000 = 312,750 -> 521,250
    expect(incomeTax(10_414_000, 2026)).toBeCloseTo(521_250)
    // + 20% x 10,458,000 = 2,091,600 -> 2,612,850
    expect(incomeTax(20_872_000, 2026)).toBeCloseTo(2_612_850)
    // 30,000,000: + 25% x 9,128,000 = 2,282,000 -> 4,894,850
    expect(incomeTax(30_000_000, 2026)).toBeCloseTo(4_894_850)
  })
  it('a year with no table uses the newest one and says so', () => {
    expect(bandsFor(2031).exact).toBe(false)
    expect(incomeTax(30_000_000, 2031)).toBeCloseTo(4_894_850)
  })
})

describe('from take-home back to profit', () => {
  it('is the inverse of the tax', () => {
    for (const p of [1_000_000, 6_244_000, 7_000_000, 9_000_000, 15_000_000, 20_872_000, 47_952_595, 120_000_000]) {
      const net = p - incomeTax(p, 2026)
      expect(profitForTakeHome(net, 2026)).toBeCloseTo(p, 4)
    }
  })
  it('1,500,000 a month take-home needs 20,548,063 a year: in the 20% band', () => {
    // 18,000,000 a year. Kept at 10,414,000 = 9,892,750. The rest 8,107,250 / 0.8 = 10,134,062.5 -> 20,548,062.5.
    expect(profitForTakeHome(18_000_000, 2026)).toBeCloseTo(20_548_062.5, 1)
  })
  it('3,000,000 a month take-home is in the 25% band', () => {
    // 36,000,000 a year. Kept at 20,872,000 = 18,259,150. The rest 17,740,850 / 0.75 = 23,654,466.67 -> 44,526,466.67.
    const g = goalTax(3_000_000, 0, 2026)
    expect(g.profitYear).toBeCloseTo(44_526_466.67, 1)
    expect(g.incomeTaxYear).toBeCloseTo(8_526_466.67, 1)
    expect(g.ccssYear).toBe(0)
    expect(g.effectivePct).toBeCloseTo((8_526_466.67 / 44_526_466.67) * 100, 3)
  })
  it('CCSS at a typed percentage comes off before income tax', () => {
    // 10%: 44,526,466.67 / 0.9 = 49,473,851.85; CCSS = 4,947,385.19.
    const g = goalTax(3_000_000, 10, 2026)
    expect(g.beforeAllYear).toBeCloseTo(49_473_851.85, 1)
    expect(g.ccssYear).toBeCloseTo(4_947_385.19, 1)
  })
  it('nothing needed, nothing owed', () => {
    expect(goalTax(0, 10, 2026).beforeAllYear).toBe(0)
  })
})
