import { describe, expect, it } from 'vitest'
import { checkTrip, tripStats, type Trip } from './trips'

const trip = (id: string, day: string, km: number, purpose: Trip['purpose']): Trip => ({ id, day, km, purpose, route: null, notes: null, who: null })

describe('trip log', () => {
  const T = [trip('a', '2026-12-04', 42, 'delivery'), trip('b', '2026-12-05', 30, 'market'), trip('c', '2026-12-07', 120, 'supplies'), trip('d', '2027-01-02', 42, 'delivery')]
  it('adds December by purpose and costs it per kilo sold', () => {
    // December: 42 + 30 + 120 = 192 km. Selling trips 72 km. At 150 a km: 28,800 in all, 10,800 selling.
    // 90 kg sold in December: 10,800 / 90 = 120 a kilo.
    const s = tripStats(T, '2026-12-01', '2026-12-31', 150, 90)
    expect(s).toMatchObject({ trips: 3, km: 192, cost: 28800, sellKm: 72, sellCost: 10800, perKgSold: 120 })
    expect(s.byPurpose.map((x) => [x.purpose, x.km])).toEqual([['delivery', 42], ['market', 30], ['supplies', 120]])
  })
  it('no cost per km: kilometres only', () => {
    const s = tripStats(T, '2026-12-01', '2026-12-31', null, 90)
    expect([s.km, s.cost, s.perKgSold]).toEqual([192, null, null])
    expect(tripStats(T, '2026-12-01', '2026-12-31', 150, 0).perKgSold).toBeNull()
  })
  it('checks the form', () => {
    expect(checkTrip({ day: '2026-12-06', km: 40, purpose: 'delivery' }, '2026-12-06')).toBeNull()
    expect(checkTrip({ day: '2026-12-07', km: 40, purpose: 'delivery' }, '2026-12-06')).toMatch(/FUTURE/)
    expect(checkTrip({ day: '2026-12-06', km: 0, purpose: 'delivery' }, '2026-12-06')).toMatch(/KILOMETRES/)
    expect(checkTrip({ day: '2026-12-06', km: 9000, purpose: 'delivery' }, '2026-12-06')).toMatch(/5,000/)
    expect(checkTrip({ day: '2026-12-06', km: 5, purpose: 'x' }, '2026-12-06')).toMatch(/PICK/)
  })
})
