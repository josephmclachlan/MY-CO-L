// TAX CALENDAR: Costa Rica tax returns and permits, with due dates (review, 6 Dec 2026).
//
// Built for the farm's registration as it stands in TRIBU-CR (Joseph's screens, 6 Dec 2026):
//   - a person with a business (persona fisica con actividad lucrativa), size "pequeno", fiscal year 1 Jan - 31 Dec;
//   - income tax: IMPUESTO SOBRE LAS UTILIDADES, general regime, one return a year (form 101);
//   - sales tax: IVA, REGIMEN ESPECIAL AGROPECUARIO, one return every four months (form 151 in TRIBU-CR);
//   - electronic invoices (emisor-receptor electronico) from 1 Sep 2026, the day the general regime started.
//   - no employees (Joseph, 6 Dec 2026): no employer CCSS payroll and no INS work-risk policy to file.
// No tax id, address or phone is kept in the code or the database: only the regime and its dates.
//
// Due dates (sources checked 6 Dec 2026: Hacienda notices and Costa Rican tax firms; see docs/REVIEW-2026-12-06.md):
//   - IVA agropecuario: periods Jan-Apr, May-Aug, Sep-Dec; due within the first 15 days of the next month.
//   - Utilidades (101): due 15 March of the next year.
//   - Pagos parciales (advance payments of income tax): last working day of June, September and December.
//     They may not apply to a first year or to farming only: marked CHECK.
// A date on a weekend or public holiday moves to the next working day ("last working day" moves back instead).
// Hacienda publishes the exact dates each year, so every rule that is not certain is marked CHECK and the screen
// says to confirm it with the accountant. This is a calendar, not tax advice.
//
// Pure functions, covered by compliance.test.ts.

import type { Row } from './store'

export type Sure = 'OK' | 'CHECK'

export interface Obligation {
  id: string
  name: string
  /** Spanish name and form, as TRIBU-CR shows it. */
  es: string
  authority: string
  every: string
  /** What to have ready. */
  prepare: string
  sure: Sure
  /** What to confirm with the accountant, when sure is CHECK. */
  check?: string
  /** A habit, not a legal filing: shown lighter and never "overdue" in red. */
  habit?: boolean
}

export const OBLIGATIONS: Obligation[] = [
  {
    id: 'iva-rea',
    name: 'IVA RETURN (FARM REGIME)',
    es: 'IVA REGIMEN ESPECIAL AGROPECUARIO, FORM 151, CUATRIMESTRAL',
    authority: 'HACIENDA (TRIBU-CR)',
    every: 'EVERY 4 MONTHS',
    prepare: 'SALES OF THE FOUR MONTHS (E-INVOICES), PURCHASES WITH IVA. FILE IT EVEN WITH NO SALES.',
    sure: 'CHECK',
    check: 'THE DUE DAY (15TH OF THE MONTH AFTER THE FOUR MONTHS) AND THE IVA RATE ON FRESH MUSHROOMS.',
  },
  {
    id: 'renta',
    name: 'INCOME TAX RETURN',
    es: 'IMPUESTO SOBRE LAS UTILIDADES, FORM 101, ANUAL',
    authority: 'HACIENDA (TRIBU-CR)',
    every: 'ONCE A YEAR',
    prepare: 'THE YEAR\'S SALES, COSTS WITH E-INVOICES, THE PROFIT AND LOSS FOR JAN-DEC.',
    sure: 'OK',
  },
  {
    id: 'parciales',
    name: 'INCOME TAX ADVANCE PAYMENT',
    es: 'PAGOS PARCIALES DEL IMPUESTO SOBRE LAS UTILIDADES',
    authority: 'HACIENDA (TRIBU-CR)',
    every: 'JUNE, SEPTEMBER, DECEMBER',
    prepare: 'THE AMOUNT HACIENDA SETS FROM LAST YEAR\'S TAX.',
    sure: 'CHECK',
    check: 'WHETHER ADVANCE PAYMENTS APPLY AT ALL: A FIRST YEAR AND FARMING-ONLY ACTIVITY CAN BE EXEMPT.',
  },
  {
    id: 'books',
    name: 'MONTH-END BOOKS',
    es: 'CIERRE MENSUAL: FACTURAS ELECTRONICAS',
    authority: 'YOUR OWN BOOKS',
    every: 'EVERY MONTH',
    prepare: 'MATCH THE MONTH\'S E-INVOICES TO THE SALES LOG, FILE SUPPLIER INVOICES, TYPE THE ICE BILL, CHECK MONEY OWED. COUNT THE CASH AND CHECK THE BANK BALANCE AGAINST CASH FLOW (6.2): IF THEY DIFFER, SOMETHING WAS NOT LOGGED. LOG WHAT YOU TOOK OUT FOR THE HOUSE AS OWNER\'S PAY IN SPENDING. MOVE THE MONTH\'S AMOUNT INTO THE REPLACEMENT FUND (6.11). MAKE A BACKUP (DATA VAULT 8.4).',
    sure: 'OK',
    habit: true,
  },
]
export const OB = new Map(OBLIGATIONS.map((o) => [o.id, o]))

/** The general regime and e-invoicing began on this day (TRIBU-CR). Periods that ended before it are not listed. */
export const REGIME_START = '2026-09-01'

// ---------- days ----------

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
const utc = (day: string) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)))
const fromUtc = (d: Date) => iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
export const addDaysIso = (day: string, n: number) => fromUtc(new Date(utc(day).getTime() + n * 86400000))
export const daysTo = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86400000)
const lastOfMonth = (y: number, m: number) => fromUtc(new Date(Date.UTC(y, m, 0)))
/** Move a day by whole months, keeping the day of the month where the month has it (31 Jan + 1 = 28 Feb). */
export function addMonthsIso(day: string, n: number): string {
  const y = +day.slice(0, 4)
  const m = +day.slice(5, 7) - 1 + n
  const d = +day.slice(8, 10)
  const ty = y + Math.floor(m / 12)
  const tm = ((m % 12) + 12) % 12
  const last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate()
  return iso(ty, tm + 1, Math.min(d, last))
}

/** Easter Sunday (Gregorian), for Holy Thursday and Good Friday. */
export function easter(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return iso(year, month, day)
}

/** Costa Rica's fixed public holidays (month-day), plus Holy Thursday and Good Friday. */
const FIXED = ['01-01', '04-11', '05-01', '07-25', '08-02', '08-15', '09-15', '12-25']
export function isHoliday(day: string): boolean {
  if (FIXED.includes(day.slice(5))) return true
  const e = easter(+day.slice(0, 4))
  return day === addDaysIso(e, -3) || day === addDaysIso(e, -2)
}
export const isWorkingDay = (day: string) => {
  const dow = utc(day).getUTCDay()
  return dow !== 0 && dow !== 6 && !isHoliday(day)
}
/** The day itself when it is a working day, else the next one (dir 1) or the one before (dir -1). */
export function roll(day: string, dir: 1 | -1 = 1): string {
  let d = day
  for (let k = 0; k < 15 && !isWorkingDay(d); k++) d = addDaysIso(d, dir)
  return d
}

// ---------- what is due ----------

export interface Due {
  /** obligation:period, e.g. iva-rea:2026-C3. */
  key: string
  obligation: Obligation
  period: string
  /** SEP-DEC 2026 */
  label: string
  /** First and last day the return covers. */
  from: string
  to: string
  /** The date the rule gives, and the working day it lands on. */
  nominal: string
  due: string
}

const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC']

/** Every built-in due date of one calendar year's PERIODS (a period's due date can fall in the next year). */
export function duesOfYear(y: number): Due[] {
  const out: Due[] = []
  const add = (ob: string, period: string, label: string, from: string, to: string, nominal: string, dir: 1 | -1 = 1) => {
    const o = OB.get(ob)!
    out.push({ key: `${ob}:${period}`, obligation: o, period, label, from, to, nominal, due: roll(nominal, dir) })
  }
  add('iva-rea', `${y}-C1`, `JAN-APR ${y}`, iso(y, 1, 1), iso(y, 4, 30), iso(y, 5, 15))
  add('iva-rea', `${y}-C2`, `MAY-AUG ${y}`, iso(y, 5, 1), iso(y, 8, 31), iso(y, 9, 15))
  add('iva-rea', `${y}-C3`, `SEP-DEC ${y}`, iso(y, 9, 1), iso(y, 12, 31), iso(y + 1, 1, 15))
  add('renta', `${y}`, `YEAR ${y}`, iso(y, 1, 1), iso(y, 12, 31), iso(y + 1, 3, 15))
  add('parciales', `${y}-P1`, `1ST OF ${y}`, iso(y, 1, 1), iso(y, 6, 30), lastOfMonth(y, 6), -1)
  add('parciales', `${y}-P2`, `2ND OF ${y}`, iso(y, 7, 1), iso(y, 9, 30), lastOfMonth(y, 9), -1)
  add('parciales', `${y}-P3`, `3RD OF ${y}`, iso(y, 10, 1), iso(y, 12, 31), lastOfMonth(y, 12), -1)
  for (let m = 1; m <= 12; m++) {
    const next = m === 12 ? iso(y + 1, 1, 5) : iso(y, m + 1, 5)
    add('books', `${y}-${pad(m)}`, `${MON[m - 1]} ${y}`, iso(y, m, 1), lastOfMonth(y, m), next)
  }
  return out
}

/** Built-in due dates whose period ended on or after the regime start, due between two days (inclusive). */
export function duesBetween(from: string, to: string, started = REGIME_START): Due[] {
  const out: Due[] = []
  for (let y = +from.slice(0, 4) - 1; y <= +to.slice(0, 4); y++) for (const d of duesOfYear(y)) if (d.to >= started && d.due >= from && d.due <= to) out.push(d)
  return out.sort((a, b) => a.due.localeCompare(b.due) || a.key.localeCompare(b.key))
}

// ---------- filings and status ----------

export interface Filing extends Row {
  obligation: string
  period: string
  due_on: string | null
  filed_on: string
  amount_crc: number | null
  reference: string | null
  notes: string | null
  who: string | null
  created_at?: string
  updated_at?: string
}

export interface ComplianceItem extends Row {
  name: string
  authority: string | null
  due_on: string
  repeat_months: number | null
  notes: string | null
  active: boolean
  created_at?: string
  updated_at?: string
}

export type DueState = 'FILED' | 'OVERDUE' | 'TODAY' | 'SOON' | 'LATER'
export const filingOf = (filings: Filing[], obligation: string, period: string) => filings.find((f) => f.obligation === obligation && f.period === period) ?? null

/** Days before a due date when it starts to show as SOON (returns) or in the reminders. */
export const LEAD_DAYS = 21
export function stateOf(due: string, filed: boolean, today: string, lead = LEAD_DAYS): { state: DueState; left: number } {
  const left = daysTo(today, due)
  return { state: filed ? 'FILED' : left < 0 ? 'OVERDUE' : left === 0 ? 'TODAY' : left <= lead ? 'SOON' : 'LATER', left }
}

export interface CalendarRow {
  key: string
  name: string
  es: string | null
  authority: string
  label: string
  due: string
  /** The rule's date when a weekend or holiday moved it. */
  moved: string | null
  from: string | null
  to: string | null
  state: DueState
  left: number
  sure: Sure
  check: string | null
  prepare: string | null
  habit: boolean
  filing: Filing | null
  /** Set for a date Joseph added himself. */
  item: ComplianceItem | null
  obligation: string
  period: string
}

/**
 * The calendar: every built-in return due in the window (plus anything overdue and not filed since the regime
 * started), and every active date Joseph added. Unfiled first by date; filed ones are kept so they show as done.
 */
export function calendar(i: { today: string; filings: Filing[]; items: ComplianceItem[]; aheadDays?: number; lead?: number }): CalendarRow[] {
  const ahead = i.aheadDays ?? 400
  const rows: CalendarRow[] = []
  for (const d of duesBetween(REGIME_START, addDaysIso(i.today, ahead))) {
    const filing = filingOf(i.filings, d.obligation.id, d.period)
    const st = stateOf(d.due, !!filing, i.today, i.lead)
    // A month-end habit that slipped more than a month ago is not worth a line; a tax return always is.
    if (d.obligation.habit && !filing && st.left < -31) continue
    if (filing && st.left < -120) continue
    rows.push({
      key: d.key, name: d.obligation.name, es: d.obligation.es, authority: d.obligation.authority, label: d.label, due: d.due, moved: d.due !== d.nominal ? d.nominal : null,
      from: d.from, to: d.to, state: st.state, left: st.left, sure: d.obligation.sure, check: d.obligation.check ?? null, prepare: d.obligation.prepare, habit: !!d.obligation.habit,
      filing, item: null, obligation: d.obligation.id, period: d.period,
    })
  }
  for (const it of i.items) {
    if (!it.active) continue
    const st = stateOf(it.due_on, false, i.today, i.lead)
    rows.push({
      key: `item:${it.id}:${it.due_on}`, name: it.name.toUpperCase(), es: null, authority: (it.authority ?? '').toUpperCase() || 'OTHER', label: it.repeat_months ? `EVERY ${it.repeat_months} MONTH${it.repeat_months > 1 ? 'S' : ''}` : 'ONCE',
      due: it.due_on, moved: null, from: null, to: null, state: st.state, left: st.left, sure: 'OK', check: null, prepare: it.notes, habit: false, filing: null, item: it, obligation: `item:${it.id}`, period: it.due_on,
    })
  }
  return rows.sort((a, b) => Number(a.state === 'FILED') - Number(b.state === 'FILED') || a.due.localeCompare(b.due) || a.key.localeCompare(b.key))
}

/** What marking one of Joseph's own dates done does to it: a repeating date moves on, a one-off is switched off. */
export function completeItem(it: ComplianceItem, today: string): Partial<ComplianceItem> {
  if (!it.repeat_months) return { active: false }
  let next = it.due_on
  for (let k = 0; k < 600 && next <= today; k++) next = addMonthsIso(next, it.repeat_months)
  if (next === it.due_on) next = addMonthsIso(it.due_on, it.repeat_months)
  return { due_on: next }
}

/** Rows for the reminder list and the deck alert: overdue, due today, or inside the lead time. Habits only when due. */
export function alerts(rows: CalendarRow[]): CalendarRow[] {
  return rows.filter((r) => r.state === 'OVERDUE' || r.state === 'TODAY' || (r.state === 'SOON' && (!r.habit || r.left <= 3)))
}

export const alertText = (r: CalendarRow) =>
  `${r.name}${r.item ? '' : ` ${r.label}`}: ${r.state === 'OVERDUE' ? `${-r.left} D OVERDUE` : r.state === 'TODAY' ? 'DUE TODAY' : `DUE ${r.due} (${r.left} D)`}`

export function checkItem(name: string, due: string, repeat: number | null): string | null {
  if (!name.trim()) return 'TYPE WHAT IS DUE.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return 'PICK THE DAY IT IS DUE.'
  if (repeat !== null && (!Number.isInteger(repeat) || repeat < 1 || repeat > 240)) return 'REPEAT MUST BE A WHOLE NUMBER OF MONTHS, 1 TO 240.'
  return null
}

/** Dates most Costa Rican farm businesses also track. Joseph picks the day; nothing is assumed. */
export const SUGGESTED: { name: string; authority: string; repeat: number | null; notes: string }[] = [
  { name: 'CCSS, MY OWN PAYMENT (INDEPENDENT WORKER)', authority: 'CCSS', repeat: 1, notes: 'YOUR OWN HEALTH AND PENSION PAYMENT. CONFIRM THE PAYMENT DAY WITH CCSS.' },
  { name: 'MUNICIPAL BUSINESS LICENCE (PATENTE)', authority: 'MUNICIPALIDAD DE TALAMANCA', repeat: 3, notes: 'PAID BY QUARTER. ASK THE MUNICIPALITY FOR THE DAYS AND THE YEARLY DECLARATION.' },
  { name: 'PROPERTY TAX (BIENES INMUEBLES)', authority: 'MUNICIPALIDAD DE TALAMANCA', repeat: 3, notes: 'PAID BY QUARTER, OR ONCE FOR THE YEAR.' },
  { name: 'HEALTH PERMIT (PERMISO SANITARIO DE FUNCIONAMIENTO)', authority: 'MINISTERIO DE SALUD', repeat: 12, notes: 'TYPE THE EXPIRY DAY ON THE PERMIT AND SET HOW OFTEN IT RENEWS.' },
  { name: 'FARM PRODUCER REGISTRATION (MAG, PYMPA)', authority: 'MAG', repeat: 24, notes: 'THE FARM REGIME FOR IVA AND THE 1% IVA ON FARM INPUTS REST ON IT. IT RUNS TWO YEARS: TYPE THE EXPIRY DAY SHOWN ON THE MAG PAGE AND RENEW A MONTH BEFORE.' },
  { name: 'VEHICLE: MARCHAMO', authority: 'INS', repeat: 12, notes: 'DUE BY 31 DECEMBER EACH YEAR.' },
  { name: 'VEHICLE: INSPECTION', authority: 'INSPECTION STATION', repeat: 12, notes: 'THE MONTH DEPENDS ON THE LAST DIGIT OF THE PLATE.' },
  { name: 'ACCOUNTANT: REVIEW BEFORE THE RETURN', authority: 'ACCOUNTANT', repeat: 4, notes: 'A WEEK BEFORE EACH IVA RETURN.' },
  { name: 'TRADEMARK RENEWAL', authority: 'REGISTRO NACIONAL', repeat: 120, notes: 'TEN YEARS FROM REGISTRATION.' },
]

/** Things only the accountant can settle. Shown on the screen until Joseph has answers. */
export const TO_CONFIRM = [
  'IVA ON MUSHROOMS IS 13% (YOUR ANSWER, 6 DEC 2026). STILL TO SETTLE: THE RATE ON DRIED MUSHROOMS, AND WHETHER YOUR ₡13,000 A KILO HOLDS THE IVA (YOU KEEP ₡11,504) OR IT GOES ON TOP (THE BUYER PAYS ₡14,690).',
  'THE EXACT DUE DAY OF THE FOUR-MONTHLY IVA RETURN (FORM 151). A HACIENDA NOTICE OF SEPTEMBER 2026 SHOWED 15 OCTOBER FOR FORM 151.',
  'WHETHER INCOME TAX ADVANCE PAYMENTS (PAGOS PARCIALES) APPLY IN THE FIRST YEAR AND TO FARMING ONLY.',
  'WHAT THE 2026 INCOME TAX RETURN COVERS: THE WHOLE YEAR, OR ONLY FROM 1 SEPTEMBER WHEN THE GENERAL REGIME BEGAN.',
  'YOUR OWN CCSS AS AN INDEPENDENT WORKER: THE PERCENTAGE, THE INCOME IT IS WORKED ON, AND THE PAYMENT DAY.',
  'ANY YEARLY INFORMATION RETURN THAT STILL APPLIES (FOR EXAMPLE A SUMMARY OF CLIENTS AND SUPPLIERS).',
  'WHICH FARM COSTS NEED AN ELECTRONIC INVOICE TO BE DEDUCTED, AND HOW TO RECORD FUEL AND VEHICLE USE.',
  'WHICH OF YOUR INPUTS ARE ON THE 1% IVA LISTS FOR REGISTERED PRODUCERS, AND WHICH NEED A REQUEST IN EXONET FIRST.',
  'THE BUILD AND EQUIPMENT WERE PAID IN CASH, MOSTLY WITHOUT ELECTRONIC INVOICES: CAN ANY OF IT BE DEPRECIATED, AND WHAT PAPERS WOULD THAT NEED.',
  'WHETHER MONEY YOU TAKE OUT FOR THE HOUSEHOLD NEEDS ANY RECORD BEYOND THE BOOKS (YOU ARE A PERSONA FISICA, SO IT IS NOT A SALARY).',
]
