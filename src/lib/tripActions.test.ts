import { describe, expect, it } from 'vitest'
import { MemoryBackend, Store } from './store'
import { addTrip, deleteTrip, saveReserve } from './tripActions'
import { tripMonths, type Trip } from './trips'
import { DEFAULT_RESERVE, RESERVE_ID } from './reserve'

describe('trips', () => {
  it('saves a trip rounded to 0.1 km, refuses a bad one, deletes, and counts months against kilos sold', async () => {
    const st = new Store(new MemoryBackend())
    const t = await addTrip(st, { day: '2026-12-05', km: 23.46, purpose: 'delivery', route: ' Puerto Viejo ' }, '2026-12-07')
    expect(t).toMatchObject({ km: 23.5, route: 'Puerto Viejo' })
    await expect(addTrip(st, { day: '2026-12-09', km: 5, purpose: 'delivery' }, '2026-12-07')).rejects.toThrow(/FUTURE/)
    await addTrip(st, { day: '2026-11-20', km: 10, purpose: 'supplies' }, '2026-12-07')
    const m = tripMonths(st.rows<Trip>('trips'), [{ sold_on: '2026-12-05', kg: 10 }, { sold_on: '2026-11-02', kg: 4 }], '2026-12-07', 100)
    expect(m.map((x) => x.month)).toEqual(['2026-12', '2026-11', '2026-10'])
    expect(m[0]).toMatchObject({ kg: 10 })
    expect(m[0].s.perKgSold).toBeCloseTo(235, 6)
    expect(m[1].s.sellKm).toBe(0)
    await deleteTrip(st, t.id)
    expect(st.rows('trips')).toHaveLength(1)
  })
  it('saves the replacement fund as one settings record', async () => {
    const st = new Store(new MemoryBackend())
    await saveReserve(st, { ...DEFAULT_RESERVE, saved: 50000 })
    expect(st.rows<{ id: string; value: { saved: number } }>('app_settings')[0]).toMatchObject({ id: RESERVE_ID, value: { saved: 50000 } })
  })
})
