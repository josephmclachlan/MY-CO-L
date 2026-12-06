import { describe, expect, it } from 'vitest'
import { DEFAULT_RESERVE, assetPerMonth, mergeReserve, newAsset, reserveTotals } from './reserve'

describe('replacement fund', () => {
  it('starts with names and guessed lives, no costs', () => {
    const t = reserveTotals(DEFAULT_RESERVE, 563)
    expect(t).toMatchObject({ replace: 0, perMonth: 0, perBlock: 0, unpriced: DEFAULT_RESERVE.assets.length })
  })
  it('replacement cost spread over the life, per month and per block', () => {
    // 2,400,000 over 8 years = 300,000 a year = 25,000 a month. 600,000 over 4 years = 12,500 a month.
    const r = mergeReserve({ assets: [{ id: 'ac', label: 'ac', cost: 2_400_000, years: 8 }, { id: 'h', label: 'humidifier', cost: 600_000, years: 4 }], saved: 100000 })
    expect(assetPerMonth(r.assets[0])).toBe(25000)
    const t = reserveTotals(r, 130 * (52 / 12))
    expect(t.perMonth).toBe(37500)
    expect(t.perYear).toBe(450000)
    // 130 blocks a week = 563.33 a month: 37,500 / 563.33 = 66.57 a block.
    expect(t.perBlock).toBeCloseTo(66.57, 2)
    expect(t.replace).toBe(3_000_000)
    expect(reserveTotals(r, 0).perBlock).toBeNull()
  })
  it('a broken record is made safe', () => {
    expect(mergeReserve(null).assets.length).toBe(DEFAULT_RESERVE.assets.length)
    const r = mergeReserve({ assets: [{ id: 'a', label: 'x', cost: -4, years: 0 }, { id: 'a', label: 'dup' }, { label: 'no id' }], saved: 'q' })
    expect(r.assets).toEqual([{ id: 'a', label: 'X', cost: 0, years: 5 }])
    expect(r.saved).toBe(0)
    expect(newAsset('a').id).not.toBe(newAsset('a').id)
  })
})
