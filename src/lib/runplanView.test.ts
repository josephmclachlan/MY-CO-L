import { describe, expect, it } from 'vitest'
import { bookedToday, orderPull, runNote, runStock } from './runplanView'
import type { Item, Move } from './cargo'
import type { BlocksForOrders } from './orders'

const item = (id: string, code: string): Item => ({ id, code, name: code, category: null, unit: 'kg', reorder_point: null, lead_time_days: null, supplier: null, room: null } as Item)
const move = (item_id: string, qty: number, extra: Partial<Move> = {}): Move => ({ id: `${item_id}${qty}${extra.run_ref ?? ''}`, item_id, moved_at: '2026-12-01T10:00:00Z', qty, reason: 'delivery', run_ref: null, notes: null, ...extra } as Move)

describe('runStock', () => {
  it('gives on hand and after, and flags lines that go below zero', () => {
    const rows = runStock(
      [
        { code: 'SAW', qty: 100, book: 100, unit: 'kg', basis: '' },
        { code: 'SOY', qty: 70, book: 70, unit: 'kg', basis: '' },
        { code: 'GONE', qty: 1, book: 1, unit: 'bag', basis: '' },
      ],
      [item('a', 'SAW'), item('b', 'SOY')],
      [move('a', 150), move('b', 50), move('b', 10)],
    )
    expect(rows.map((r) => [r.code, r.hand, r.after, r.short])).toEqual([
      ['SAW', 150, 50, false],
      ['SOY', 60, -10, true],
      ['GONE', null, null, false],
    ])
    expect(rows[2].item).toBeNull()
  })
})

describe('bookedToday', () => {
  it('spots a run of the same size booked the same day only', () => {
    const moves = [move('a', -100, { run_ref: 'RUN-20261207-1', notes: runNote(130, [{ label: 'WHITE OYSTER', blocks: 130 }]) })]
    expect(bookedToday(moves, 130, '2026-12-07')).toBe(true)
    expect(bookedToday(moves, 60, '2026-12-07')).toBe(false)
    expect(bookedToday(moves, 130, '2026-12-08')).toBe(false)
  })
  it('writes the note in the same words the check reads', () => {
    expect(runNote(52, [{ label: 'WHITE OYSTER', blocks: 26 }, { label: 'PINK', blocks: 0 }, { label: 'GREY OYSTER', blocks: 26 }])).toBe('52 BAGS: WHITE OYSTER 26, GREY OYSTER 26')
  })
})

describe('orderPull', () => {
  it('sets the blocks orders need against the split, species by species', () => {
    const fo = [
      { species: 'lions-mane', kg: 30, need: { base: 40, withLoss: 42, spare: 4, total: 46 }, plan: 46, short: false },
      { species: 'pink-oyster', kg: 12, need: { base: 15, withLoss: 16, spare: 2, total: 18 }, plan: 16, short: true },
      { species: 'golden-oyster', kg: 5, need: null, plan: 16, short: false },
    ] as unknown as BlocksForOrders[]
    const rows = orderPull(fo, [{ key: 'lions-mane', bags: 40 }, { key: 'pink-oyster', bags: 20 }])
    expect(rows.map((r) => [r.species, r.need, r.inSplit, r.short])).toEqual([
      ['lions-mane', 46, 40, 6],
      ['pink-oyster', 18, 20, 0],
      ['golden-oyster', null, 0, 0],
    ])
  })
})
