// Tax calendar: every date below was checked by hand against a calendar.
import { describe, expect, it } from 'vitest'
import { addMonthsIso, alerts, calendar, checkItem, completeItem, duesBetween, duesOfYear, easter, isWorkingDay, LATE_FINE_CRC, LATE_FINE_SELF_CRC, LATE_TEXT, OB, roll, stateOf, type ComplianceItem, type Filing } from './compliance'

const filing = (obligation: string, period: string, filed_on = '2027-01-10'): Filing => ({ id: `${obligation}-${period}`, obligation, period, due_on: null, filed_on, amount_crc: null, reference: null, notes: null, who: null })
const item = (p: Partial<ComplianceItem> & { id: string; due_on: string }): ComplianceItem => ({ name: 'Patente', authority: 'Muni', repeat_months: 3, notes: null, active: true, ...p })

describe('working days', () => {
  it('Easter and Holy Week', () => {
    expect(easter(2027)).toBe('2027-03-28')
    expect(easter(2026)).toBe('2026-04-05')
    expect(isWorkingDay('2027-03-25')).toBe(false) // Holy Thursday
    expect(isWorkingDay('2027-03-26')).toBe(false) // Good Friday
    expect(isWorkingDay('2027-03-24')).toBe(true)
  })
  it('weekends and fixed holidays roll forward, "last working day" rolls back', () => {
    expect(roll('2027-05-15')).toBe('2027-05-17') // Saturday -> Monday
    expect(roll('2027-09-15')).toBe('2027-09-16') // Independence Day (a Wednesday) -> Thursday
    expect(roll('2027-01-15')).toBe('2027-01-15') // a Friday
    expect(roll('2028-09-30', -1)).toBe('2028-09-29') // Saturday -> Friday
    expect(roll('2027-12-25')).toBe('2027-12-27') // Christmas on a Saturday -> Monday
  })
  it('adds months without running past the end of a short month', () => {
    expect(addMonthsIso('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonthsIso('2026-12-15', 3)).toBe('2027-03-15')
    expect(addMonthsIso('2027-03-15', 120)).toBe('2037-03-15')
  })
})

describe('built-in due dates', () => {
  it('the first returns after the general regime began on 1 Sep 2026', () => {
    const d = duesBetween('2026-12-06', '2027-12-31').filter((x) => !x.obligation.habit)
    expect(d.map((x) => [x.key, x.due])).toEqual([
      ['iva-rea:2026-C3', '2027-01-15'], // Sep-Dec 2026, Friday
      ['renta:2026', '2027-03-15'], // Monday
      ['iva-rea:2027-C1', '2027-05-17'], // 15 May is a Saturday
      ['parciales:2027-P1', '2027-06-30'], // Wednesday
      ['iva-rea:2027-C2', '2027-09-16'], // 15 Sep is a holiday
      ['parciales:2027-P2', '2027-09-30'], // Thursday
      ['parciales:2027-P3', '2027-12-31'], // Friday
    ])
  })
  it('advance payments start in the second tax year; the first income tax return starts on the regime day', () => {
    expect(duesOfYear(2026).some((x) => x.obligation.id === 'parciales')).toBe(false)
    expect(duesOfYear(2027).filter((x) => x.obligation.id === 'parciales')).toHaveLength(3)
    expect(duesBetween('2027-01-01', '2027-12-31').find((x) => x.key === 'renta:2026')).toMatchObject({ from: '2026-09-01', to: '2026-12-31', due: '2027-03-15' })
    expect(duesBetween('2028-01-01', '2028-12-31').find((x) => x.key === 'renta:2027')).toMatchObject({ from: '2027-01-01', to: '2027-12-31', due: '2028-03-15' })
    // Sep-Dec 2027: 15 Jan 2028 is a Saturday
    expect(duesBetween('2028-01-01', '2028-12-31').find((x) => x.key === 'iva-rea:2027-C3')!.due).toBe('2028-01-17')
  })
  it('the late-filing fine: half a base salary, a fifth of that when filed and paid before Hacienda acts', () => {
    expect(LATE_FINE_CRC).toBe(231100)
    expect(LATE_FINE_SELF_CRC).toBe(46220)
    expect(LATE_TEXT).toContain('₡231,100')
    expect(LATE_TEXT).toContain('₡46,220')
    expect(OB.get('iva-rea')).toMatchObject({ sure: 'OK', late: LATE_TEXT })
    expect(OB.get('parciales')!.sure).toBe('CHECK')
  })
  it('periods that ended before the regime started are left out', () => {
    expect(duesBetween('2026-01-01', '2026-12-05').some((x) => x.obligation.id === 'iva-rea')).toBe(false)
    expect(duesOfYear(2026).find((x) => x.key === 'iva-rea:2026-C3')).toMatchObject({ from: '2026-09-01', to: '2026-12-31', label: 'SEP-DEC 2026' })
  })
  it('month-end books fall on the 5th of the next month, or the next working day', () => {
    const b = duesOfYear(2026).find((x) => x.key === 'books:2026-12')!
    expect(b.due).toBe('2027-01-05') // Tuesday
    expect(duesOfYear(2027).find((x) => x.key === 'books:2027-05')!.due).toBe('2027-06-07') // 5 June is a Saturday
  })
})

describe('status and the calendar', () => {
  it('states', () => {
    expect(stateOf('2027-01-15', false, '2026-12-06').state).toBe('LATER') // 40 days
    expect(stateOf('2027-01-15', false, '2026-12-25')).toEqual({ state: 'SOON', left: 21 })
    expect(stateOf('2027-01-15', false, '2027-01-15').state).toBe('TODAY')
    expect(stateOf('2027-01-15', false, '2027-01-16')).toEqual({ state: 'OVERDUE', left: -1 })
    expect(stateOf('2027-01-15', true, '2027-02-01').state).toBe('FILED')
  })
  it('an unfiled return stays on the list however late; a filed one shows as done', () => {
    const late = calendar({ today: '2027-06-01', filings: [], items: [] })
    expect(late.find((r) => r.key === 'iva-rea:2026-C3')).toMatchObject({ state: 'OVERDUE', left: -137 })
    const done = calendar({ today: '2027-02-01', filings: [filing('iva-rea', '2026-C3')], items: [] })
    expect(done.find((r) => r.key === 'iva-rea:2026-C3')!.state).toBe('FILED')
    // unfiled first
    expect(done[0].state).not.toBe('FILED')
  })
  it('a moved date says what the rule gave', () => {
    const c = calendar({ today: '2027-04-01', filings: [], items: [] })
    expect(c.find((r) => r.key === 'iva-rea:2027-C1')).toMatchObject({ due: '2027-05-17', moved: '2027-05-15' })
  })
  it('alerts: overdue and inside 21 days; a month-end habit only 3 days before', () => {
    const c = calendar({ today: '2026-12-28', filings: [], items: [item({ id: 'a', due_on: '2027-01-10' })] })
    const a = alerts(c).map((r) => r.key)
    expect(a).toContain('iva-rea:2026-C3') // 18 days
    expect(a).not.toContain('parciales:2026-P3') // no advance payments in the first tax year
    expect(a).toContain('item:a:2027-01-10')
    expect(a).not.toContain('books:2026-12') // 8 days away, a habit
    expect(alerts(calendar({ today: '2027-01-03', filings: [], items: [] })).map((r) => r.key)).toContain('books:2026-12')
  })
})

describe("Joseph's own dates", () => {
  it('a repeating date moves to its next day after today; a one-off is switched off', () => {
    expect(completeItem(item({ id: 'a', due_on: '2026-12-31', repeat_months: 3 }), '2026-12-20')).toEqual({ due_on: '2027-03-31' })
    expect(completeItem(item({ id: 'a', due_on: '2026-09-30', repeat_months: 3 }), '2027-01-05')).toEqual({ due_on: '2027-03-30' })
    expect(completeItem(item({ id: 'a', due_on: '2026-12-31', repeat_months: null }), '2026-12-20')).toEqual({ active: false })
  })
  it('checks the form', () => {
    expect(checkItem('', '2027-01-01', null)).toBe('TYPE WHAT IS DUE.')
    expect(checkItem('x', '', null)).toBe('PICK THE DAY IT IS DUE.')
    expect(checkItem('x', '2027-01-01', 0)).toMatch(/REPEAT/)
    expect(checkItem('x', '2027-01-01', 12)).toBeNull()
  })
})
