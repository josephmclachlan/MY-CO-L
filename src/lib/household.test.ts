import { describe, expect, it } from 'vitest'
import { incomeTax } from './crtax'
import { DEFAULT_HOUSEHOLD, houseTotals, mergeHousehold, newLine, perMonth, STARTER_LINES, takeHomeFrom } from './household'

describe('household budget', () => {
  it('starts with names only: every amount is zero', () => {
    expect(STARTER_LINES.every((l) => l.amounts.every((a) => a === 0))).toBe(true)
    expect(new Set(STARTER_LINES.map((l) => l.id)).size).toBe(STARTER_LINES.length)
    expect(houseTotals(DEFAULT_HOUSEHOLD, 0)).toEqual({ home: 0, farm: 0, filled: 0 })
  })
  it('farm lines are shown but not added to the take-home need; yearly lines are spread over 12 months', () => {
    const h = mergeHousehold({
      lines: [
        { id: 'a', label: 'groceries', kind: 'home', per: 'month', amounts: [400000, 200000, 150000] },
        { id: 'b', label: 'marchamo', kind: 'home', per: 'year', amounts: [240000, 240000, 240000] },
        { id: 'c', label: 'farm power', kind: 'farm', per: 'month', amounts: [350000, 350000, 300000] },
      ],
    })
    // 400,000 + 240,000 / 12 = 420,000 home; 350,000 farm.
    expect(houseTotals(h, 0)).toEqual({ home: 420000, farm: 350000, filled: 3 })
    expect(houseTotals(h, 2).home).toBe(170000)
    expect(perMonth(h.lines[1], 0)).toBe(20000)
    expect(h.lines[0].label).toBe('GROCERIES')
  })
  it('a broken record falls back to the starter list, and bad figures to zero', () => {
    expect(mergeHousehold(null).lines.length).toBe(STARTER_LINES.length)
    expect(mergeHousehold('x').names).toEqual(['HIGH', 'MID', 'WORST CASE'])
    const h = mergeHousehold({ names: ['a', '', 7], ccssPct: 'x', lines: [{ id: 'a', label: 'x', amounts: [-5, 'q', 1e20] }, { id: 'a', label: 'dup' }, { label: 'no id' }] })
    expect(h.names).toEqual(['A', 'MID', 'WORST CASE'])
    expect(h.ccssPct).toBeNull()
    expect(h.lines).toHaveLength(1)
    expect(h.lines[0].amounts).toEqual([0, 0, 1e11])
  })
  it('keeps the CCSS percentage when it is a real number', () => {
    expect(mergeHousehold({ ccssPct: 12.5 }).ccssPct).toBe(12.5)
    expect(mergeHousehold({ ccssPct: 0 }).ccssPct).toBeNull()
  })
  it('what a profit leaves in hand: CCSS first, then the tax bands', () => {
    // 2,000,000 a month = 24,000,000 a year. CCSS 10% -> 21,600,000. Tax: 2,612,850 + 25% x 728,000 = 2,794,850.
    // In hand: 18,805,150 a year = 1,567,095.83 a month.
    expect(takeHomeFrom(2_000_000, 10, (p) => incomeTax(p, 2026))).toBeCloseTo(1_567_095.83, 1)
    expect(takeHomeFrom(-5, 10, (p) => incomeTax(p, 2026))).toBe(0)
  })
  it('new lines get their own id', () => {
    expect(newLine('a').id).not.toBe(newLine('a').id)
    expect(newLine('  rent ').label).toBe('RENT')
  })
})
