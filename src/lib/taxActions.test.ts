// Tax calendar writes and period figures, shared by both faces.
import { describe, expect, it } from 'vitest'
import { MemoryBackend, Store } from './store'
import { addDate, doneDate, fileDue, monthsBetween, periodFigures, removeDate, unfile } from './taxActions'
import type { ComplianceItem, Filing } from './compliance'
import type { CashMove } from './money'

const row = { obligation: 'iva-rea', period: '2026-09', due: '2027-01-15', name: 'IVA RETURN', label: 'SEP TO DEC 2026' }

describe('fileDue', () => {
  it('saves the filing and logs the payment on the taxes line, as one undo step', async () => {
    const st = new Store(new MemoryBackend())
    await st.action('FILED', () => fileDue(st, row, { day: '2027-01-10', amount: 45000, reference: ' 123 ', asCash: true }, '2027-01-12'))
    expect(st.rows<Filing>('tax_filings')[0]).toMatchObject({ obligation: 'iva-rea', period: '2026-09', filed_on: '2027-01-10', amount_crc: 45000, reference: '123', due_on: '2027-01-15' })
    expect(st.rows<CashMove>('cash_moves')[0]).toMatchObject({ line: 'taxes', amount_crc: 45000, who: 'HACIENDA', day: '2027-01-10' })
    await st.undo()
    expect(st.rows('tax_filings')).toHaveLength(0)
    expect(st.rows('cash_moves')).toHaveLength(0)
  })
  it('logs no spending for nothing paid, and refuses a future day or a negative amount', async () => {
    const st = new Store(new MemoryBackend())
    await fileDue(st, row, { day: '2027-01-10', amount: 0, asCash: true }, '2027-01-12')
    expect(st.rows('cash_moves')).toHaveLength(0)
    await expect(fileDue(st, row, { day: '2027-01-20', amount: null }, '2027-01-12')).rejects.toThrow(/FUTURE/)
    await expect(fileDue(st, row, { day: '2027-01-10', amount: -5 }, '2027-01-12')).rejects.toThrow(/0 OR MORE/)
    const f = st.rows<Filing>('tax_filings')[0]
    await unfile(st, f.id)
    expect(st.rows('tax_filings')).toHaveLength(0)
  })
})

describe('own dates', () => {
  it('adds, moves a repeating date on when done, switches a one-off off, and removes', async () => {
    const st = new Store(new MemoryBackend())
    const a = await addDate(st, { name: ' health permit ', authority: 'salud', due: '2026-12-01', repeat: 12 })
    expect(a).toMatchObject({ name: 'HEALTH PERMIT', authority: 'SALUD', active: true })
    await doneDate(st, a, '2026-12-07')
    expect(st.rows<ComplianceItem>('compliance_items')[0].due_on).toBe('2027-12-01')
    const b = await addDate(st, { name: 'trademark', due: '2026-12-20', repeat: null })
    await doneDate(st, b, '2026-12-07')
    expect(st.rows<ComplianceItem>('compliance_items').find((x) => x.id === b.id)?.active).toBe(false)
    await expect(addDate(st, { name: '', due: '2026-12-20', repeat: null })).rejects.toThrow(/TYPE WHAT/)
    await removeDate(st, b.id)
    expect(st.rows('compliance_items')).toHaveLength(1)
  })
})

describe('periodFigures', () => {
  it('counts months from the regime start and estimates income tax for the yearly return only', () => {
    expect(monthsBetween('2026-09-01', '2026-12-31')).toEqual(['2026-09', '2026-10', '2026-11', '2026-12'])
    const pnl = new Map([
      ['2026-09', new Map([['sales-fresh', 500000], ['substrate', 100000]])],
      ['2026-10', new Map([['sales-fresh', 700000], ['substrate', 120000]])],
    ])
    const f = periodFigures({ from: '2026-01-01', to: '2026-12-31', obligation: 'renta' }, { pnl, sales: [], moves: [], today: '2026-12-07' })!
    expect(f.months[0]).toBe('2026-09')
    expect(f.soFar).toBe(true)
    expect(f.iva).toBeNull()
    expect(f.incomeTax).not.toBeNull()
    expect(f.profit).toBe(f.sales - f.costs)
    expect(periodFigures({ from: null, to: null, obligation: 'x' }, { pnl, sales: [], moves: [], today: '2026-12-07' })).toBeNull()
  })
})

describe('ivaPeriodOn', () => {
  it('finds the four-month period and its return day', async () => {
    const { ivaPeriodOn } = await import('./taxActions')
    expect(ivaPeriodOn('2026-12-07')).toMatchObject({ from: '2026-09-01', to: '2026-12-31', dueOn: '2027-01-15' })
    expect(ivaPeriodOn('2027-02-01')).toMatchObject({ from: '2027-01-01', to: '2027-04-31', dueOn: '2027-05-15' })
    expect(ivaPeriodOn('2026-06-01').from).toBe('2026-09-01')
  })
})
