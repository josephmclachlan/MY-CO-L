// BUYER LIST, MARKET DAYS, INCIDENTS and the EMERGENCY SHEET: hand-worked numbers. All names are made up.
import { describe, expect, it } from 'vitest'
import {
  buyerBook,
  checkBuyer,
  checkContact,
  checkMarket,
  followText,
  followUps,
  marketLines,
  marketSummary,
  sampleResult,
  type Buyer,
  type BuyerLog,
  type MarketDay,
} from './buyers'
import { BLANKS, checkIncident, emergencyGaps, emergencyText, incidentStats, mergeEmergency, STARTER_CONTACTS, type Incident } from './incidents'
import { DEFAULT_FACILITY, buildReminders } from './facility'
import type { Sale } from './trade'

const TODAY = '2026-12-06'
const buyer = (id: string, name: string, stage: Buyer['stage'] = 'active'): Buyer => ({ id, name, channel: 'restaurant', contact: null, phone: null, place: null, delivery_day: 5, stage, wants: null, notes: null })
const sale = (id: string, day: string, who: string | null, kg: number, extra: Partial<Sale> = {}): Sale =>
  ({ id, sold_on: day, buyer: who, channel: 'restaurant', species_key: 'blue-oyster', form: 'fresh', grade: null, kg, amount_crc: kg * 13000, lot_codes: null, notes: null, pay_status: 'paid', paid_on: day, ...extra }) as Sale
const entry = (id: string, buyerId: string, day: string, kind: BuyerLog['kind'], extra: Partial<BuyerLog> = {}): BuyerLog => ({ id, buyer_id: buyerId, day, kind, species_key: null, kg: null, lot_codes: null, text: null, follow_up_on: null, done: false, ...extra })

const BUYERS = [buyer('b1', 'Soda Luz'), buyer('b2', 'Hotel Mar', 'prospect'), buyer('b3', 'Casa Verde'), buyer('b4', 'Bar Sol', 'lost')]
const SALES = [
  sale('s1', '2026-12-04', 'soda  luz', 4), // 52,000, 2 days ago
  sale('s2', '2026-11-27', 'Soda Luz', 4), // 52,000
  sale('s3', '2026-10-20', 'Soda Luz', 8), // 104,000: 47 days ago, inside the 8-week rate window, outside the 28-day share window
  sale('s4', '2026-11-01', 'Casa Verde', 2), // 26,000: 35 days ago
  sale('s5', '2026-12-05', 'Ana', 1), // 13,000: not on the list
  sale('s6', '2026-12-05', null, 3, { channel: 'market' }), // 39,000: no name
  sale('s7', '2026-12-01', 'Soda Luz', 9, { pay_status: 'written_off' }), // never counted
]
const LOG = [
  entry('e1', 'b2', '2026-11-20', 'sample', { species_key: 'lions-mane', kg: 0.5, follow_up_on: '2026-12-04' }),
  entry('e2', 'b1', '2026-11-28', 'complaint', { text: 'SOFT CAPS', lot_codes: ['B1103'], follow_up_on: '2026-12-07' }),
  entry('e3', 'b1', '2026-10-01', 'sample', { species_key: 'blue-oyster', kg: 0.3 }),
  entry('e4', 'b3', '2026-12-01', 'visit', { text: 'CHEF AWAY', follow_up_on: '2026-12-20' }),
  entry('e5', 'b1', '2026-11-29', 'note', { text: 'CALLED BACK', follow_up_on: '2026-11-30', done: true }),
]

describe('buyer list', () => {
  const book = buyerBook(BUYERS, LOG, SALES, TODAY)
  const line = (name: string) => book.find((l) => l.name === name)!
  it('joins sales to buyers by name, ignoring spaces and capitals, and leaves written-off sales out', () => {
    const luz = line('Soda Luz')
    expect(luz.sales).toBe(3)
    expect(luz.kg).toBe(16)
    expect(luz.crc).toBe(208000)
    expect(luz.first).toBe('2026-10-20')
    expect(luz.last).toBe('2026-12-04')
    expect(luz.quiet).toBe(2)
  })
  it('works kilos a week over 8 weeks and the share of the last 28 days', () => {
    // 8-week window starts 12 Oct: all three sales count. 16 kg / 8 = 2.0 kg a week.
    expect(line('Soda Luz').kgPerWeek).toBeCloseTo(2, 6)
    // Last 28 days (from 9 Nov): Soda Luz 104,000 + Ana 13,000 + no-name 39,000 = 156,000. Share 104 / 156 = 66.7%.
    expect(line('Soda Luz').sharePct).toBeCloseTo(66.67, 1)
    expect(line('Ana').sharePct).toBeCloseTo(8.33, 1)
    // Casa Verde sold 35 days ago: 2 kg / 8 = 0.25 a week, 0% of the last 28 days.
    expect(line('Casa Verde').kgPerWeek).toBeCloseTo(0.25, 6)
    expect(line('Casa Verde').sharePct).toBe(0)
  })
  it('flags a buying account that has gone quiet, but not a prospect or a lost one', () => {
    expect(line('Casa Verde').slipping).toBe(true) // 35 days, over 21
    expect(line('Soda Luz').slipping).toBe(false)
    expect(line('Hotel Mar').slipping).toBe(false)
    expect(line('Hotel Mar').last).toBeNull()
    expect(line('Bar Sol').slipping).toBe(false)
  })
  it('lists names from the sales log that are not on the list, and counts open follow-ups and complaints', () => {
    expect(line('Ana').buyer).toBeNull()
    expect(book.some((l) => l.name === '')).toBe(false)
    expect(line('Soda Luz').open).toBe(1) // e5 is done
    expect(line('Soda Luz').nextFollow).toBe('2026-12-07')
    expect(line('Soda Luz').complaints).toBe(1)
    expect(line('Soda Luz').sampleKg).toBeCloseTo(0.3)
    expect(line('Hotel Mar').sampleKg).toBeCloseTo(0.5)
  })
  it('puts a buyer with a follow-up due first, then buying accounts, prospects, unlisted, paused and lost', () => {
    expect(book.map((l) => l.name)).toEqual(['Hotel Mar', 'Soda Luz', 'Casa Verde', 'Ana', 'Bar Sol'])
  })
  it('lists follow-ups that are overdue or due within two days, most overdue first', () => {
    const due = followUps(BUYERS, LOG, TODAY)
    expect(due.map((f) => [f.buyer.name, f.left])).toEqual([['Hotel Mar', -2], ['Soda Luz', 1]])
    expect(followText(due[0])).toBe('HOTEL MAR: SAMPLE GIVEN FOLLOW-UP 2 D OVERDUE')
    expect(followText(due[1])).toBe('SODA LUZ: COMPLAINT FOLLOW-UP DUE 2026-12-07')
    // With no look-ahead only the overdue one shows.
    expect(followUps(BUYERS, LOG, TODAY, 0).length).toBe(1)
  })
  it('counts whether samples won buyers', () => {
    // Two buyers got a sample. Soda Luz bought after its sample (1 Oct); Hotel Mar has not bought. 0.8 kg given.
    expect(sampleResult(BUYERS, LOG, SALES)).toEqual({ given: 2, won: 1, kg: 0.8 })
  })
  it('checks what is typed', () => {
    expect(checkBuyer(' soda LUZ ', BUYERS)).toMatch(/ALREADY/)
    expect(checkBuyer('Soda Luz', BUYERS, 'b1')).toBeNull()
    expect(checkBuyer('  ', BUYERS)).toMatch(/NAME/)
    const ok = { day: TODAY, kind: 'sample', kg: 0.5, species: 'blue-oyster', text: '', follow: '2026-12-10' }
    expect(checkContact(ok, TODAY)).toBeNull()
    expect(checkContact({ ...ok, day: '2026-12-07' }, TODAY)).toMatch(/FUTURE/)
    expect(checkContact({ ...ok, kg: 0 }, TODAY)).toMatch(/MORE THAN 0/)
    expect(checkContact({ ...ok, species: null }, TODAY)).toMatch(/SPECIES/)
    expect(checkContact({ ...ok, follow: '2026-12-01' }, TODAY)).toMatch(/BEFORE/)
    expect(checkContact({ ...ok, kind: 'complaint', kg: null }, TODAY)).toMatch(/WRITE/)
    expect(checkContact({ ...ok, kind: 'complaint', kg: null, text: 'SOFT' }, TODAY)).toBeNull()
  })
})

describe('market days', () => {
  const day = (id: string, d: string, p: Partial<MarketDay>): MarketDay => ({ id, day: d, place: 'FERIA', hours: null, kg_taken: null, kg_back: null, fee_crc: null, notes: null, ...p })
  const DAYS = [day('m1', '2026-12-05', { hours: 12, kg_taken: 10, kg_back: 2, fee_crc: 5000 }), day('m2', '2026-11-28', { hours: 10, kg_taken: 8, kg_back: 4, fee_crc: 5000 })]
  const S = [sale('a', '2026-12-05', null, 7, { channel: 'market' }), sale('b', '2026-12-05', 'Soda Luz', 4), sale('c', '2026-11-28', null, 4, { channel: 'market' })]
  it('works what a market pays for each hour of the whole day', () => {
    const [l1, l2] = marketLines(DAYS, S)
    // 5 Dec: market sales 7 kg x 13,000 = 91,000 (the restaurant sale that day is not market). Less the 5,000 fee = 86,000.
    // 86,000 / 12 h = 7,166.67 an hour. Took 10, brought back 2: 8 kg gone (80%), of which 7 in the sales log: 1 kg not logged.
    expect(l1.salesCrc).toBe(91000)
    expect(l1.netCrc).toBe(86000)
    expect(l1.perHour).toBeCloseTo(7166.67, 1)
    expect(l1.goneKg).toBe(8)
    expect(l1.gonePct).toBeCloseTo(80, 6)
    expect(l1.unloggedKg).toBe(1)
    // 28 Nov: 52,000 - 5,000 = 47,000 over 10 h = 4,700 an hour. Half came home.
    expect(l2.perHour).toBe(4700)
    expect(l2.gonePct).toBe(50)
    expect(l2.unloggedKg).toBe(0)
  })
  it('sums the last markets', () => {
    // 133,000 net over 22 h = 6,045.45 an hour. Took 18, brought back 6: 33.3% came home.
    const s = marketSummary(marketLines(DAYS, S))
    expect(s).toMatchObject({ days: 2, hours: 22, netCrc: 133000, takenKg: 18, backKg: 6 })
    expect(s.perHour).toBeCloseTo(6045.45, 1)
    expect(s.backPct).toBeCloseTo(33.33, 1)
    expect(marketSummary([]).perHour).toBeNull()
  })
  it('checks what is typed', () => {
    const ok = { day: TODAY, hours: 12, taken: 10, back: 2, fee: 5000 }
    expect(checkMarket(ok, TODAY)).toBeNull()
    expect(checkMarket({ ...ok, back: 11 }, TODAY)).toMatch(/MORE THAN YOU TOOK/)
    expect(checkMarket({ ...ok, hours: 30 }, TODAY)).toMatch(/24/)
    expect(checkMarket({ ...ok, taken: null }, TODAY)).toMatch(/KG TAKEN/)
    expect(checkMarket({ ...ok, hours: null, taken: null, back: null }, TODAY)).toMatch(/HOURS OR/)
    expect(checkMarket({ ...ok, day: '2026-12-07' }, TODAY)).toMatch(/FUTURE/)
  })
})

describe('incidents and the emergency sheet', () => {
  const inc = (id: string, day: string, kind: Incident['kind'], fixed: string | null = null): Incident => ({ id, day, kind, room: null, what: 'X', action: null, fixed_on: fixed, who: null })
  const LIST = [inc('i1', '2026-11-01', 'injury', '2026-11-03'), inc('i2', '2026-11-20', 'near_miss'), inc('i3', '2026-12-05', 'equipment'), inc('i4', '2026-08-01', 'near_miss', '2026-08-02')]
  it('counts open incidents and the days since an injury', () => {
    const s = incidentStats(LIST, TODAY)
    expect(s.open.map((i) => i.id)).toEqual(['i2', 'i3'])
    expect(s.oldestOpen).toBe(16) // 20 Nov to 6 Dec
    expect(s.sinceInjury).toBe(35) // 1 Nov to 6 Dec
    // Last 90 days starts 8 Sep: the August near miss is out.
    expect(s.last90).toEqual([{ kind: 'injury', n: 1 }, { kind: 'near_miss', n: 1 }, { kind: 'equipment', n: 1 }])
    expect(incidentStats([], TODAY)).toEqual({ open: [], sinceInjury: null, last90: [], oldestOpen: null })
  })
  it('checks what is typed', () => {
    expect(checkIncident({ day: TODAY, kind: 'near_miss', what: 'HOT CART SLID', fixed: null }, TODAY)).toBeNull()
    expect(checkIncident({ day: TODAY, kind: 'near_miss', what: ' ', fixed: null }, TODAY)).toMatch(/WHAT HAPPENED/)
    expect(checkIncident({ day: TODAY, kind: 'x', what: 'ABC', fixed: null }, TODAY)).toMatch(/KIND/)
    expect(checkIncident({ day: '2026-12-01', kind: 'injury', what: 'ABC', fixed: '2026-11-30' }, TODAY)).toMatch(/BEFORE/)
  })
  it('starts the emergency sheet with only 911 filled in, and counts the blanks left', () => {
    const s = mergeEmergency(null)
    expect(s.contacts.filter((c) => c.phone).map((c) => c.phone)).toEqual(['911'])
    expect(emergencyGaps(s)).toEqual({ contacts: STARTER_CONTACTS.length - 1, blanks: BLANKS.length, total: STARTER_CONTACTS.length - 1 + BLANKS.length })
    const filled = mergeEmergency({ contacts: [{ id: 'a', label: 'electrician', name: ' Ana ', phone: '8888-0000' }, 'junk'], blanks: { fuel: '2 CYLINDERS', nope: 'X' } })
    expect(filled.contacts).toEqual([{ id: 'a', label: 'ELECTRICIAN', name: 'Ana', phone: '8888-0000' }])
    expect(filled.blanks).toEqual({ fuel: '2 CYLINDERS' })
    const text = emergencyText(filled, 'FARM')
    expect(text).toContain('ELECTRICIAN: Ana 8888-0000')
    expect(text).toContain('GENERATOR FUEL ON HAND, AND THE HOURS IT RUNS THE EMERGENCY LIST: 2 CYLINDERS')
    expect(text).toContain('WHO HOLDS A KEY AND A BREAKER MAP: ________')
  })
})

describe('reminders', () => {
  it('shows buyer follow-ups and old open incidents with where to fix them', () => {
    const base = { today: TODAY, settings: DEFAULT_FACILITY, todayItems: [], bankWarnings: [], maint: [], water: [], clean: [], checks: [], owed: [], custom: [], openCut: null, now: Date.parse(`${TODAY}T18:00:00Z`) }
    const out = buildReminders({
      ...base,
      follow: [{ key: 'e1', text: 'HOTEL MAR: SAMPLE GIVEN FOLLOW-UP 2 D OVERDUE', warn: true, due: '2026-12-04' }],
      incidents: [{ key: 'i2', text: 'NEAR MISS OF 2026-11-20 IS STILL OPEN', due: '2026-11-20' }],
    })
    const f = out.find((r) => r.key === 'follow:e1')!
    expect(f.go).toEqual({ screen: 'TRADE', tab: 'BUYERS' })
    expect(f.warn).toBe(true)
    expect(out.find((r) => r.key === 'incident:i2')!.go).toEqual({ screen: 'FACILITY', tab: 'INCIDENTS' })
  })
})
