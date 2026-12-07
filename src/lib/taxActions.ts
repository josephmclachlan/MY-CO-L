// Tax calendar figures and writes, shared by the Terminal (BURSAR > TAX CALENDAR) and Daily (Money > Tax calendar).
// Each write is ONE user action: screens call them inside store.action(label, ...).

import { uuid, type Store } from './store'
import { addMonths, bookMonth, monthOf, type Book } from './money'
import { incomeTax } from './crtax'
import { ivaPeriod, type IvaPeriod } from './iva'
import { REGIME_START, checkItem, completeItem, type CalendarRow, type ComplianceItem, type Filing } from './compliance'
import { addMove } from './moneyActions'

const nowIso = () => new Date().toISOString()
const clean = (s: string | null | undefined, max = 140) => (s ?? '').trim().replace(/\s+/g, ' ').slice(0, max) || null
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)

/** Months yyyy-mm from one day to another, inclusive. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = []
  for (let m = monthOf(from); m <= monthOf(to) && out.length < 36; m = addMonths(m, 1)) out.push(m)
  return out
}

export interface PeriodFigures {
  /** First and last month counted (yyyy-mm). */
  months: string[]
  /** True while the period is still running. */
  soFar: boolean
  sales: number
  costs: number
  profit: number
  /** Income tax on that profit (yearly return only), an estimate before own CCSS comes off. */
  incomeTax: number | null
  /** IVA charged and paid in the period (four-monthly IVA return only). */
  iva: IvaPeriod | null
}

/** What the books say for the period a return covers. Null when the row has no period (own dates, habits without one). */
export function periodFigures(
  r: Pick<CalendarRow, 'from' | 'to' | 'obligation'>,
  d: { pnl: Book; sales: Parameters<typeof ivaPeriod>[0]; moves: Parameters<typeof ivaPeriod>[1]; today: string },
): PeriodFigures | null {
  if (!r.from || !r.to) return null
  // The general regime began part-way through 2026, so earlier months are left out of the first periods.
  const from = r.from < REGIME_START && r.to >= REGIME_START ? REGIME_START : r.from
  const months = monthsBetween(from, r.to)
  const sales = months.reduce((t, m) => t + bookMonth(d.pnl, m, 'in', true), 0)
  const costs = months.reduce((t, m) => t + bookMonth(d.pnl, m, 'out', true), 0)
  const profit = sales - costs
  return {
    months,
    soFar: r.to > d.today,
    sales,
    costs,
    profit,
    incomeTax: r.obligation === 'renta' ? incomeTax(Math.max(0, profit), Number(r.to.slice(0, 4))) : null,
    iva: r.obligation === 'iva-rea' ? ivaPeriod(d.sales, d.moves, from, r.to) : null,
  }
}

export interface FileIn {
  day: string
  /** ₡ paid; null when left blank. */
  amount: number | null
  reference?: string | null
  notes?: string | null
  /** Also log the payment as spending on the taxes line. */
  asCash?: boolean
}

/** Mark a return or habit done. Logs the payment to Hacienda as spending when asked. */
export async function fileDue(store: Store, r: Pick<CalendarRow, 'obligation' | 'period' | 'due' | 'name' | 'label'>, i: FileIn, today: string): Promise<Filing> {
  if (!isDay(i.day)) throw new Error('PICK THE DAY IT WAS FILED.')
  if (i.day > today) throw new Error('THE DAY CANNOT BE IN THE FUTURE.')
  if (i.amount !== null && (!Number.isFinite(i.amount) || i.amount < 0)) throw new Error('THE AMOUNT MUST BE A NUMBER, 0 OR MORE.')
  const now = nowIso()
  const row: Filing = { id: uuid(), obligation: r.obligation, period: r.period, due_on: r.due, filed_on: i.day, amount_crc: i.amount, reference: clean(i.reference, 80), notes: clean(i.notes), who: null, created_at: now, updated_at: now }
  await store.put('tax_filings', row)
  if (i.asCash && i.amount && i.amount > 0) await addMove(store, { day: i.day, line: 'taxes', amount: i.amount, who: 'HACIENDA', notes: `${r.name} ${r.label}` })
  return row
}

/** Undo a filing (the spending line it logged stays: delete it under spending if it was wrong too). */
export async function unfile(store: Store, id: string): Promise<void> {
  await store.del('tax_filings', [id])
}

export interface DateIn {
  name: string
  authority?: string | null
  due: string
  /** Months between repeats; null = once. */
  repeat: number | null
  notes?: string | null
}

/** Add one of your own dates (permit, licence, renewal). */
export async function addDate(store: Store, i: DateIn): Promise<ComplianceItem> {
  const bad = checkItem(i.name, i.due, i.repeat)
  if (bad) throw new Error(bad)
  const now = nowIso()
  const row: ComplianceItem = { id: uuid(), name: clean(i.name, 80)!.toUpperCase(), authority: clean(i.authority, 60)?.toUpperCase() ?? null, due_on: i.due, repeat_months: i.repeat, notes: clean(i.notes), active: true, created_at: now, updated_at: now }
  await store.put('compliance_items', row)
  return row
}

/** Mark one of your own dates done: a repeating date moves on, a one-off is switched off. */
export async function doneDate(store: Store, it: ComplianceItem, today: string): Promise<void> {
  await store.put('compliance_items', { ...it, ...completeItem(it, today), updated_at: nowIso() })
}

export async function removeDate(store: Store, id: string): Promise<void> {
  await store.del('compliance_items', [id])
}

/** The four-month IVA period running on a day (farm regime, form 151), clipped to the regime start, and its return day. */
export function ivaPeriodOn(today: string): { from: string; to: string; firstMonth: string; lastMonth: string; dueOn: string } {
  const y = Number(today.slice(0, 4))
  const mth = Number(today.slice(5, 7))
  const first = mth <= 4 ? 1 : mth <= 8 ? 5 : 9
  const pad = (v: number) => String(v).padStart(2, '0')
  const start = `${y}-${pad(first)}-01`
  const lastMonth = `${y}-${pad(first + 3)}`
  return {
    from: start < REGIME_START ? REGIME_START : start,
    to: `${lastMonth}-31`,
    firstMonth: `${y}-${pad(first)}`,
    lastMonth,
    dueOn: first === 9 ? `${y + 1}-01-15` : first === 1 ? `${y}-05-15` : `${y}-09-15`,
  }
}
