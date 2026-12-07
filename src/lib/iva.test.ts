// IVA: hand-worked numbers. Rules from Joseph, 6 Dec 2026: 13% on mushrooms; businesses pay the price plus IVA,
// the feria and private buyers pay one final price with the IVA inside.
import { describe, expect, it } from 'vitest'
import { checkIva, ivaModeFor, ivaOf, ivaPeriod, netOf, withIva } from './iva'
import { DEFAULT_MONEY, MONEY_ID, bookGet, bookMonth, books, mergeMoney, receiptText, type CashMove, type MoneyDb } from './money'
import { addMove } from './moneyActions'
import { deliverLine } from './ordersActions'
import type { OrderLine, StandingOrder } from './orders'
import { MemoryBackend, Store } from './store'
import { buyers, newSale, type Sale } from './trade'

Store.GROUP_MS = 0

describe('splitting a price', () => {
  it('adds IVA on top for a business: 13,000 a kilo becomes 14,690', () => {
    // 1 kg at 13,000 before IVA: IVA 13,000 x 0.13 = 1,690. Buyer pays 14,690. Farm keeps 13,000.
    expect(withIva(13000, 'top', 13)).toEqual({ total: 14690, iva: 1690, net: 13000 })
    // 5 kg: 65,000 + 8,450 = 73,450.
    expect(withIva(65000, 'top', 13)).toEqual({ total: 73450, iva: 8450, net: 65000 })
  })
  it('takes IVA out of a final price: of 13,000 paid, 1,496 is IVA', () => {
    // 13,000 x 13 / 113 = 1,495.58, rounded to 1,496. Farm keeps 11,504.
    expect(withIva(13000, 'inside', 13)).toEqual({ total: 13000, iva: 1496, net: 11504 })
    // A feria price of 15,000: 15,000 x 13 / 113 = 1,725.66 -> 1,726. Keeps 13,274.
    expect(withIva(15000, 'inside', 13)).toEqual({ total: 15000, iva: 1726, net: 13274 })
  })
  it('does nothing with no IVA, a rate of 0 or a bad number', () => {
    expect(withIva(13000, 'none', 13)).toEqual({ total: 13000, iva: 0, net: 13000 })
    expect(withIva(13000, 'top', 0)).toEqual({ total: 13000, iva: 0, net: 13000 })
    expect(withIva(NaN, 'top', 13)).toEqual({ total: 0, iva: 0, net: 0 })
    expect(withIva(-5, 'inside', 13).total).toBe(0)
  })
  it('a 1% farm input: of 50,500 paid, 500 is IVA', () => {
    expect(withIva(50500, 'inside', 1)).toEqual({ total: 50500, iva: 500, net: 50000 })
  })
  it('picks the way by channel: businesses plus IVA, everyone else a final price', () => {
    expect(ivaModeFor('restaurant')).toBe('top')
    expect(ivaModeFor('shop')).toBe('top')
    expect(ivaModeFor('market')).toBe('inside')
    expect(ivaModeFor('direct')).toBe('inside')
    expect(ivaModeFor('delivery')).toBe('inside')
    expect(ivaModeFor('restaurant', 0)).toBe('none')
  })
  it('old records with no IVA count as none, and IVA can never exceed the amount', () => {
    expect(ivaOf({ amount_crc: 13000 })).toBe(0)
    expect(netOf({ amount_crc: 13000, iva_crc: null })).toBe(13000)
    expect(netOf({ amount_crc: 14690, iva_crc: 1690 })).toBe(13000)
    expect(ivaOf({ amount_crc: 100, iva_crc: 500 })).toBe(100)
    expect(checkIva(1000, 1200)).toMatch(/MORE THAN/)
    expect(checkIva(1000, -1)).toMatch(/BELOW 0/)
    expect(checkIva(1000, null)).toBeNull()
    expect(checkIva(1000, 115)).toBeNull()
  })
})

// September to December 2026: the first period under the general regime.
const sale = (id: string, day: string, kg: number, mode: 'top' | 'inside' | 'none', extra: Partial<Sale> = {}): Sale => {
  const v = withIva(kg * 13000, mode, 13)
  return { ...newSale({ sold_on: day, channel: mode === 'top' ? 'restaurant' : 'market', kg, amount_crc: v.total }), id, buyer: mode === 'top' ? 'Soda Luz' : null, species_key: 'blue-oyster', iva_crc: v.iva || null, ...extra }
}
const SALES = [
  sale('s1', '2026-10-05', 10, 'top'), // 130,000 + 16,900 = 146,900
  sale('s2', '2026-10-10', 4, 'inside'), // 52,000 total, IVA 5,982 (52,000 x 13 / 113 = 5,982.3), net 46,018
  sale('s3', '2026-11-02', 2, 'top', { pay_status: 'owed', paid_on: null }), // 26,000 + 3,380 = 29,380, not paid yet
  sale('s4', '2026-10-20', 3, 'top', { pay_status: 'written_off', paid_on: '2026-11-30' }), // left out of IVA
  sale('s5', '2026-08-20', 5, 'top'), // before the period
  sale('s6', '2026-12-01', 1, 'none'), // 13,000 with no IVA: flagged
]
const MOVES: CashMove[] = [
  { id: 'm1', day: '2026-10-03', line: 'packaging', amount_crc: 113000, iva_crc: 13000, invoice_no: 'FE-1', who: 'BAGS SA', notes: null }, // 13% inside
  { id: 'm2', day: '2026-10-15', line: 'substrate', amount_crc: 50500, iva_crc: 500, who: 'ASERRADERO', notes: null }, // 1% farm input
  { id: 'm3', day: '2026-11-05', line: 'fuel', amount_crc: 20000, who: null, notes: null }, // no e-invoice: no IVA
  { id: 'm4', day: '2026-11-15', line: 'taxes', amount_crc: 9000, iva_crc: 999, who: 'HACIENDA', notes: null }, // IVA typed on a tax line never counts
  { id: 'm5', day: '2026-07-01', line: 'packaging', amount_crc: 22600, iva_crc: 2600, who: null, notes: null }, // before the period
]

describe('the four-month IVA figure', () => {
  it('is IVA charged on sales less IVA paid on purchases', () => {
    const v = ivaPeriod(SALES, MOVES, '2026-09-01', '2026-12-31')
    // Charged: 16,900 + 5,982 + 3,380 (owed still counts: IVA is due when invoiced) = 26,262.
    expect(v.charged).toBe(26262)
    // Paid: 13,000 + 500 = 13,500.
    expect(v.paid).toBe(13500)
    expect(v.due).toBe(12762)
    expect(v.salesNoIva).toBe(1)
  })
  it('can end in the farm\'s favour', () => {
    const v = ivaPeriod([], MOVES, '2026-09-01', '2026-12-31')
    expect(v.due).toBe(-13500)
  })
})

describe('the books with IVA', () => {
  const db: MoneyDb = { sales: SALES, moves: MOVES, bills: [], labour: [], stock: [], prices: [], budget: [], labourRate: 0, labourOn: false, settings: DEFAULT_MONEY }
  const bk = books(db, () => 500)
  it('profit and loss counts what the farm keeps', () => {
    // October income: s1 130,000 + s2 46,018 + s4 39,000 (earned, later written off) = 215,018.
    expect(bookGet(bk.pnl, '2026-10', 'sales_fresh')).toBe(215018)
    // October costs: packaging 100,000 + substrate 50,000.
    expect(bookGet(bk.pnl, '2026-10', 'packaging')).toBe(100000)
    expect(bookGet(bk.pnl, '2026-10', 'substrate')).toBe(50000)
    // The write-off in November is the 39,000 the farm would have kept.
    expect(bookGet(bk.pnl, '2026-11', 'bad_debt')).toBe(39000)
  })
  it('cash counts everything that moved', () => {
    // October cash in: s1 146,900 + s2 52,000 = 198,900. Out: 113,000 + 50,500.
    expect(bookGet(bk.cash, '2026-10', 'sales_fresh')).toBe(198900)
    expect(bookGet(bk.cash, '2026-10', 'packaging')).toBe(113000)
    expect(bookGet(bk.cash, '2026-10', 'substrate')).toBe(50500)
    // November: the owed sale brings no cash; the tax payment leaves cash but is not a cost.
    expect(bookGet(bk.cash, '2026-11', 'sales_fresh')).toBe(0)
    expect(bookGet(bk.cash, '2026-11', 'taxes')).toBe(9000)
    expect(bookMonth(bk.pnl, '2026-11', 'out', true)).toBe(20000 + 39000)
  })
  it('sales totals by buyer use what the farm keeps', () => {
    const luz = buyers(SALES.filter((s) => s.pay_status !== 'written_off'), () => 500).find((b) => b.name === 'Soda Luz')!
    // s1 130,000 + s3 26,000 + s5 65,000 = 221,000 (IVA left out).
    expect(luz.crc).toBe(221000)
  })
  it('a receipt shows the price, the IVA and the total', () => {
    const text = receiptText({ sale: { ...SALES[0], receipt_no: 'R2610-001', invoice_no: '00100001010000000012' }, farm: 'FARM', place: 'PLACE', speciesName: () => 'BLUE OYSTER', fx: 500 })
    expect(text).toContain('PRICE ₡130,000 + IVA ₡16,900')
    expect(text).toContain('TOTAL ₡146,900')
    expect(text).toContain('E-INVOICE 00100001010000000012')
  })
})

describe('saving', () => {
  it('spending keeps its IVA and invoice number, and refuses IVA above the amount', async () => {
    const st = new Store(new MemoryBackend())
    await st.ensure('cash_moves')
    const row = await addMove(st, { day: '2026-12-01', line: 'packaging', amount: 113000, iva: 13000, invoice: ' fe-22 ' })
    expect(row.iva_crc).toBe(13000)
    expect(row.invoice_no).toBe('fe-22')
    await expect(addMove(st, { day: '2026-12-01', line: 'packaging', amount: 1000, iva: 2000 })).rejects.toThrow(/MORE THAN/)
    expect((await addMove(st, { day: '2026-12-01', line: 'fuel', amount: 1000 })).iva_crc).toBeNull()
  })
  it('a standing order ticked off the pick list carries IVA by its channel and the saved rate', async () => {
    const st = new Store(new MemoryBackend())
    for (const t of ['sales', 'app_settings']) await st.ensure(t)
    const order = (channel: StandingOrder['channel'], id: string): StandingOrder => ({ id, buyer: `B ${id}`, channel, species_key: 'blue-oyster', form: 'fresh', kg: 4, price_crc_per_kg: 13000, day_of_week: 5, start_on: '2026-11-01', end_on: null, confirmed: true, prev_id: null, notes: null })
    const line = (o: StandingOrder): OrderLine => ({ order: o, kg: 4, deliveryOn: '2026-12-04', week: '2026-11-30' }) as unknown as OrderLine
    const r = await deliverLine(st, line(order('restaurant', 'o1')), [])
    // 4 kg x 13,000 = 52,000 + 13% 6,760 = 58,760.
    expect([r.amount_crc, r.iva_crc]).toEqual([58760, 6760])
    const m = await deliverLine(st, line(order('market', 'o2')), [])
    // Final price 52,000: IVA inside 5,982.
    expect([m.amount_crc, m.iva_crc]).toEqual([52000, 5982])
    // With the rate set to 0 there is no IVA at all.
    await st.put('app_settings', { id: MONEY_ID, value: { ...DEFAULT_MONEY, ivaPct: 0 } })
    const z = await deliverLine(st, line(order('restaurant', 'o3')), [])
    expect([z.amount_crc, z.iva_crc]).toEqual([52000, null])
  })
  it('the rate is a setting: 13 unless changed', () => {
    expect(mergeMoney(null).ivaPct).toBe(13)
    expect(mergeMoney({ ivaPct: 0 }).ivaPct).toBe(0)
    expect(mergeMoney({ ivaPct: 'x' }).ivaPct).toBe(13)
  })
})
