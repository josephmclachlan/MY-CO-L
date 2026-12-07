// The actions both faces (Terminal and Daily) call to save a lot, a move and a sale. Daily has no maths of
// its own: these checks are what keep the two faces saving the same record.
import { describe, expect, it } from 'vitest'
import { MemoryBackend, Store } from './store'
import { moveToFruiting, newLotRow } from './recordsActions'
import { saleBase, saleRow } from './saleRow'
import { withIva } from './iva'
import type { BlockLot } from './xeno'

const base = { strainId: null, grainId: null, cookId: null, source: 'fl-lm', lots: [] as BlockLot[], strains: [], grain: [] }

describe('newLotRow', () => {
  it('builds the lot the Terminal builds', () => {
    const r = newLotRow({ ...base, code: 'l1207', species: 'lions-mane', knock: '2026-12-07', blocks: 46.7, cart: ' c-07 ', by: 'jmx9', notes: '  ', coreC: 31.26 })
    expect(r).toMatchObject({ lot_code: 'L1207', species_key: 'lions-mane', bag_count: 46, status: 'incubating', room: 'incubation', cart: 'C-07', knocked_by: 'JMX9', notes: null, knock_core_c: 31.3, spawn_source: 'fl-lm', g2_bags_used: null })
  })
  it('refuses a duplicate code on the same day, no blocks, or a core temperature that cannot be true', () => {
    const one = newLotRow({ ...base, code: 'L1207', species: 'lions-mane', knock: '2026-12-07', blocks: 10 })
    expect(() => newLotRow({ ...base, lots: [one], code: 'l1207', species: 'lions-mane', knock: '2026-12-07', blocks: 10 })).toThrow(/ALREADY EXISTS/)
    expect(() => newLotRow({ ...base, code: 'L1208', species: 'lions-mane', knock: '2026-12-07', blocks: 0 })).toThrow(/HOW MANY BLOCKS/)
    expect(() => newLotRow({ ...base, code: 'L1208', species: 'lions-mane', knock: '2026-12-07', blocks: 5, coreC: 80 })).toThrow(/5 TO 60/)
  })
})

describe('moveToFruiting', () => {
  it('moves the lot into the fruiting room once, keeping the first move day, and can be undone', async () => {
    const st = new Store(new MemoryBackend())
    const lot = newLotRow({ ...base, code: 'L1201', species: 'lions-mane', knock: '2026-12-01', blocks: 20 })
    await st.put('block_lots', lot)
    await st.action('MOVE', () => moveToFruiting(st, lot, '2026-12-15'))
    const moved = st.rows<BlockLot>('block_lots')[0]
    expect(moved).toMatchObject({ status: 'fruiting', room: 'fruiting', to_fruiting_on: '2026-12-15' })
    const again = await moveToFruiting(st, moved, '2026-12-20')
    expect(again.to_fruiting_on).toBe('2026-12-15')
    await st.undo()
    expect(st.rows<BlockLot>('block_lots')[0]).toMatchObject({ status: 'incubating', room: 'incubation' })
  })
})

describe('saleRow', () => {
  const s = { day: '2026-12-07', channel: 'restaurant' as const, species: 'lions-mane', form: 'fresh' as const, ivaPct: 13, existing: [] }
  it('business: list price plus 13% IVA on top', () => {
    const r = saleRow({ ...s, buyer: 'Café', kg: 2, pricePerKg: 13000, ivaMode: 'top' })
    expect(r.amount_crc).toBe(withIva(26000, 'top', 13).total)
    expect(r.amount_crc).toBe(29380)
    expect(r.iva_crc).toBe(3380)
    expect(r.pay_status).toBe('paid')
    expect(r.receipt_no).toMatch(/^R2612-/)
  })
  it('feria: one round price with the IVA inside', () => {
    const r = saleRow({ ...s, channel: 'market', kg: 1, pricePerKg: 13000, ivaMode: 'inside' })
    expect(r.amount_crc).toBe(13000)
    expect(r.iva_crc).toBe(withIva(13000, 'inside', 13).iva)
  })
  it('an unpaid sale needs a buyer name; kilos must be above zero', () => {
    expect(() => saleRow({ ...s, kg: 1, pricePerKg: 13000, ivaMode: 'top', owed: true })).toThrow(/BUYER/)
    expect(() => saleRow({ ...s, kg: 0, pricePerKg: 13000, ivaMode: 'top' })).toThrow(/KG/)
    expect(saleBase(1.5, 13000)).toBe(19500)
    expect(saleBase(1.5, 13000, 18000)).toBe(18000)
  })
})
