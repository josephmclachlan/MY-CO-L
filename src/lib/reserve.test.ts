import { describe, expect, it } from 'vitest'
import { SHEET_ASSETS, sheetCrc } from '../data/costsheets'
import { DEFAULT_RESERVE, SHEET_VERSION, STARTER_ASSETS, assetPerMonth, mergeReserve, newAsset, reserveTotals } from './reserve'

describe('replacement fund', () => {
  it("starts from Joseph's build and lab-order sheets, US$ at ₡446 (1 Jan 2027)", () => {
    const t = reserveTotals(DEFAULT_RESERVE, 563)
    // US$86,684.81 of equipment on the sheets (water treatment is not on them yet).
    const usd = SHEET_ASSETS.reduce((n, a) => n + a.usd, 0)
    expect(usd).toBeCloseTo(86684.81, 2)
    expect(t.replace).toBe(SHEET_ASSETS.reduce((n, a) => n + sheetCrc(a), 0))
    expect(t.replace).toBeGreaterThan(38_000_000)
    expect(t.replace).toBeLessThan(39_000_000)
    expect(t.unpriced).toBe(1) // water treatment
    // About ₡324,000 a month at the guessed lives.
    expect(t.perMonth).toBeGreaterThan(315_000)
    expect(t.perMonth).toBeLessThan(330_000)
    // The air conditioners: US$6,411.06 x 446 = ₡2,859,332.76 -> ₡2,859,000, over 8 years = ₡29,781.25 a month.
    const ac = DEFAULT_RESERVE.assets.find((a) => a.id === 'ac')!
    expect(ac.cost).toBe(2_859_000)
    expect(assetPerMonth(ac)).toBeCloseTo(29781.25, 2)
    expect(ac.note).toMatch(/BUILD SHEET/)
    // Nothing personal on the list.
    expect(SHEET_ASSETS.some((a) => /LAPTOP|CHILD|SUPPORT|TUITION/.test(a.label + a.note))).toBe(false)
  })
  it('a list saved before the sheets takes the sheet costs once, keeping typed costs', () => {
    const old = { assets: [{ id: 'ac', label: 'MINI-SPLIT AIR CONDITIONERS (ALL)', cost: 2_000_000, years: 6 }, { id: 'humidifier', label: 'ULTRASONIC HUMIDIFIER', cost: 0, years: 4 }, { id: 'mine', label: 'DEHYDRATOR', cost: 500_000, years: 5 }], saved: 7 }
    const r = mergeReserve(old)
    expect(r.sheet).toBe(SHEET_VERSION)
    expect(r.assets.find((a) => a.id === 'ac')).toMatchObject({ cost: 2_000_000, years: 6 })
    expect(r.assets.find((a) => a.id === 'humidifier')).toMatchObject({ cost: 1_395_000, label: 'HUMIDIFIER (TAC XL MISTING SYSTEM)' })
    expect(r.assets.find((a) => a.id === 'mine')?.cost).toBe(500_000)
    expect(r.assets.length).toBe(STARTER_ASSETS.length + 1)
    // Saved again with the version: a removed line stays removed.
    const again = mergeReserve({ ...r, assets: r.assets.filter((a) => a.id !== 'market') })
    expect(again.assets.some((a) => a.id === 'market')).toBe(false)
    // A list with none of the starter lines is left alone.
    expect(mergeReserve({ assets: [{ id: 'x', label: 'x', cost: 1, years: 1 }] }).assets.length).toBe(1)
  })
  it('a list saved at the old ₡510 figures moves to ₡446 once, keeping typed costs and removed lines', () => {
    // Version 1 list: air conditioners still at the ₡510 figure (US$6,411.06 x 510 = ₡3,269,640.60 -> ₡3,270,000),
    // humidifier typed over by hand, market line removed.
    const v1 = {
      sheet: 1,
      saved: 250_000,
      assets: STARTER_ASSETS.filter((a) => a.id !== 'market').map((a) => {
        const x = SHEET_ASSETS.find((y) => y.id === a.id)!
        return a.id === 'humidifier' ? { ...a, cost: 1_700_000 } : { ...a, cost: sheetCrc(x, 510) }
      }),
    }
    expect(v1.assets.find((a) => a.id === 'ac')!.cost).toBe(3_270_000)
    const r = mergeReserve(v1)
    expect(r.sheet).toBe(2)
    expect(r.assets.find((a) => a.id === 'ac')!.cost).toBe(2_859_000)
    expect(r.assets.find((a) => a.id === 'containers')!.cost).toBe(6_167_000) // 13,827.19 x 446 = 6,166,926.74
    expect(r.assets.find((a) => a.id === 'humidifier')!.cost).toBe(1_700_000) // typed: kept
    expect(r.assets.some((a) => a.id === 'market')).toBe(false) // removed: stays removed
    expect(r.assets.find((a) => a.id === 'water')!.cost).toBe(0)
    expect(r.saved).toBe(250_000) // money already set aside is never touched
    // Runs once: a version 2 list at a figure that happens to match is left alone.
    const typedAt510 = mergeReserve({ ...r, assets: r.assets.map((a) => (a.id === 'ac' ? { ...a, cost: 3_270_000 } : a)) })
    expect(typedAt510.assets.find((a) => a.id === 'ac')!.cost).toBe(3_270_000)
  })
  it('replacement cost spread over the life, per month and per block', () => {
    // 2,400,000 over 8 years = 300,000 a year = 25,000 a month. 600,000 over 4 years = 12,500 a month.
    const r = mergeReserve({ assets: [{ id: 'ac', label: 'ac', cost: 2_400_000, years: 8 }, { id: 'h', label: 'humidifier', cost: 600_000, years: 4 }], saved: 100000, sheet: SHEET_VERSION })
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
