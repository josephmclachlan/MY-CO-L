// Writes for LEDGER (ICE bills and hours worked), shared by the Terminal and Daily. Each is ONE user action:
// screens call them inside store.action(label, ...).

import { uuid, type Store } from './store'
import type { EnergyBill, LabourEntry } from './ledger'
import { TASK_LABEL, TASKS, toQuarter, type TaskId, type TaskTimer } from './tasks'

const nowIso = () => new Date().toISOString()

export interface BillIn {
  /** yyyy-mm */
  month: string
  kwh: number | null
  kw: number | null
  crc: number | null
}

/** Save the ICE bill of a month. A second bill for the same month replaces the first. */
export async function saveBill(store: Store, i: BillIn): Promise<EnergyBill> {
  if (!/^\d{4}-\d{2}$/.test(i.month)) throw new Error('PICK THE BILLED MONTH.')
  if (i.kwh === null || !Number.isFinite(i.kwh) || i.kwh < 0) throw new Error('TYPE THE KWH ON THE BILL.')
  if (i.crc === null || !Number.isFinite(i.crc) || i.crc <= 0) throw new Error('TYPE THE ₡ TOTAL ON THE BILL.')
  if (i.kw !== null && (!Number.isFinite(i.kw) || i.kw < 0)) throw new Error('THE BILLED KW MUST BE 0 OR MORE.')
  await store.ensure('energy_bills')
  const have = store.rows<EnergyBill>('energy_bills').find((b) => b.month.slice(0, 7) === i.month)
  const row: EnergyBill = { id: have?.id ?? uuid(), month: `${i.month}-01`, kwh: i.kwh, billed_kw: i.kw, total_crc: i.crc, notes: have?.notes ?? null, created_at: (have?.created_at as string | undefined) ?? nowIso() }
  await store.put('energy_bills', row)
  return row
}

export async function deleteBill(store: Store, id: string): Promise<void> {
  await store.del('energy_bills', id)
}

/** A task line as saved: the standard task's name, then any detail. */
export const taskText = (t: TaskId | '', detail: string) => (t ? `${TASK_LABEL[t]}${detail.trim() ? ` // ${detail.trim().toUpperCase()}` : ''}` : detail.trim().toUpperCase() || null)

export interface HoursIn {
  day: string
  person: string
  hours: number | null
  task: TaskId | ''
  detail?: string
  lot?: string | null
  notes?: string | null
}

/** Log hours worked, kept in quarter hours. */
export async function logHours(store: Store, i: HoursIn): Promise<LabourEntry> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.day)) throw new Error('PICK THE DAY.')
  if (!i.person.trim()) throw new Error('WHO WORKED?')
  if (i.hours === null || !Number.isFinite(i.hours) || i.hours <= 0) throw new Error('TYPE THE HOURS.')
  if (i.hours > 24) throw new Error('A DAY HAS 24 HOURS AT MOST.')
  if (!i.task && !(i.detail ?? '').trim()) throw new Error('PICK A TASK.')
  const row: LabourEntry = { id: uuid(), worked_on: i.day, person: i.person.trim(), hours: Math.max(0.25, toQuarter(i.hours)), task: taskText(i.task, i.detail ?? ''), block_lot_id: i.lot || null, notes: i.notes ?? null, created_at: nowIso() }
  await store.put('labour_entries', row)
  return row
}

export async function deleteHours(store: Store, id: string): Promise<void> {
  await store.del('labour_entries', id)
}

// ---------- the running timer: one per device, the same on both faces ----------

const TIMER_KEY = 'mycol.tasktimer.v1'
export function loadTimer(): TaskTimer | null {
  try {
    const v = JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null') as TaskTimer | null
    return v && typeof v.since === 'number' && TASKS.some((t) => t.id === v.task) ? v : null
  } catch {
    return null
  }
}
export function saveTimer(t: TaskTimer | null) {
  try {
    if (t) localStorage.setItem(TIMER_KEY, JSON.stringify(t))
    else localStorage.removeItem(TIMER_KEY)
  } catch {
    // A blocked store only loses the running timer, never a saved line.
  }
}
