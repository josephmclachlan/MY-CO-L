// Block cost sheet: hand-worked against Joseph's own batch cost spreadsheet (6 Dec 2026).
import { describe, expect, it } from 'vitest'
import { DEFAULT_LINES } from '../data/cropplan'
import { blockSheet } from './blockcost'
import { DEFAULT_LEDGER_PREFS, planWeek } from './ledger'
import { DEFAULT_SETTINGS } from './spawncalc'

const item = (id: string, code: string, name: string) => ({ id, code, name, category: null, unit: 'kg', reorder_point: null, lead_time_days: null, supplier: null, room: null, use_per_week: null, notes: null })
const items = [item('saw', 'SAWDUST', 'Sawdust'), item('soy', 'SOY-HULL', 'Soy hulls'), item('bag', 'BAG-10', 'Grow bags')]
// Joseph's sheet: wood pellets 373 a kg, soy pellets 331 a kg, Unicorn bags 394 each.
const prices = [
  { id: 'p1', item_id: 'saw', priced_on: '2026-12-01', price_crc: 373, supplier: null },
  { id: 'p2', item_id: 'soy', priced_on: '2026-12-01', price_crc: 331, supplier: null },
  { id: 'p3', item_id: 'bag', priced_on: '2026-12-01', price_crc: 394, supplier: null },
]
const S = { ...DEFAULT_SETTINGS, prices: {} }

describe('block cost sheet', () => {
  const plan = planWeek({ items, prices, prefs: DEFAULT_LEDGER_PREFS }, '2026-12-08')
  const sheet = blockSheet({ lines: DEFAULT_LINES, items, prices, plan, soyShare: 0.5, settings: S, salePerKg: 13000 })
  const line = (k: string) => sheet.lines.find((l) => l.key === k)!

  it('substrate at 50:50 is 0.907 kg of each a block (4 lb dry), as in the spreadsheet (0.9 kg)', () => {
    // 4 lb dry x 0.4536 = 1.814 kg, half each = 0.907 kg. 0.907 x 373 = 338.4; 0.907 x 331 = 300.3.
    expect(line('SAWDUST').qty).toBeCloseTo(0.907, 3)
    expect(line('SAWDUST').crc).toBeCloseTo(338.4, 0)
    expect(line('SOY-HULL').crc).toBeCloseTo(300.3, 0)
    expect(line('BAG-10').crc).toBeCloseTo(394)
  })
  it('bought spawn is 176,075 over 130 blocks = 1,354 a block; no grain or spawn bags on an all-bought week', () => {
    expect(line('SPAWN').crc).toBeCloseTo(176075 / 130, 6)
    expect(line('SPAWN').qty).toBeCloseTo(23 / 130, 6)
    expect(sheet.lines.some((l) => l.key === 'GRAIN' || l.key === 'SPAWN-BAG')).toBe(false)
  })
  it('energy comes from the plan week, and the total adds every line', () => {
    expect(line('cook').crc).toBeCloseTo(plan.all.parts.cook.crc / 130, 6)
    expect(line('room').crc).toBeCloseTo(plan.all.parts.room.crc / 130, 6)
    expect(sheet.total).toBeCloseTo(sheet.lines.reduce((n, l) => n + (l.crc ?? 0), 0), 6)
    // About 3,080 a block: 338 + 300 + 394 + 1,354 + 43 + 650.
    expect(sheet.total).toBeGreaterThan(3000)
    expect(sheet.total).toBeLessThan(3150)
    expect(sheet.unpriced).toEqual([])
  })
  it('yield is Catawba kilos, not 1 kg a bag: 101.6 kg over 130 blocks = 0.78 kg, 10,163 colones of sales', () => {
    expect(sheet.kgPerBlock).toBeCloseTo(101.63 / 130, 3)
    expect(sheet.salePerBlock).toBeCloseTo(10163, -1)
    expect(sheet.netPerBlock).toBeCloseTo(sheet.salePerBlock - sheet.total, 6)
    expect(sheet.costPerKg).toBeCloseTo(sheet.total / sheet.kgPerBlock, 6)
  })
  it('a week on own spawn shows grain and spawn bags instead, and flags what has no price', () => {
    const own = [{ id: 'a', source: 'own-blue-oyster', blocks: 52, weight: 52 }, { id: 'b', source: 'own-lions-mane', blocks: 46, weight: 46 }]
    const s = blockSheet({ lines: own, items, prices, plan, soyShare: 0.5, settings: S, salePerKg: 13000 })
    expect(s.lines.some((l) => l.key === 'SPAWN')).toBe(false)
    expect(s.lines.find((l) => l.key === 'GRAIN')!.crc).toBeNull()
    expect(s.unpriced).toEqual(['GRAIN', 'SPAWN-BAG'])
  })
})
