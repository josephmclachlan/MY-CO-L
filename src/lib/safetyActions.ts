// Writes for SAFETY (incident log, pest log, emergency sheet). Each function is ONE user action: screens call
// them inside store.action(label, ...) so one tap is one UNDO step and one history line. Both faces (Terminal
// 7.9 SAFETY and Daily Farm > Safety) save through here.

import { uuid, type Store } from './store'
import { EMERGENCY_ID, checkIncident, mergeEmergency, type EmergencySheet, type Incident, type IncidentKind } from './incidents'
import { checkPest, type PestEntry, type PestHow, type PestKind } from './pests'

const nowIso = () => new Date().toISOString()
const clean = (s: string | null | undefined, max = 300) => (s ?? '').trim().replace(/\s+/g, ' ').slice(0, max) || null

// ---------- incidents ----------

export interface IncidentInput {
  day: string
  kind: IncidentKind
  room: string | null
  what: string
  action: string | null
  /** The day the cause was fixed; null = still open. */
  fixed: string | null
  who: string | null
}

export async function saveIncident(store: Store, id: string | null, i: IncidentInput, today: string): Promise<Incident> {
  const bad = checkIncident({ day: i.day, kind: i.kind, what: i.what, fixed: i.fixed }, today)
  if (bad) throw new Error(bad)
  await store.ensure('incidents')
  const prev = id ? store.rows<Incident>('incidents').find((x) => x.id === id) ?? null : null
  if (id && !prev) throw new Error('THAT INCIDENT IS GONE.')
  const now = nowIso()
  const row: Incident = { id: id ?? uuid(), day: i.day, kind: i.kind, room: i.room || null, what: clean(i.what) as string, action: clean(i.action), fixed_on: i.fixed, who: clean(i.who, 40), created_at: prev?.created_at ?? now, updated_at: now }
  await store.put('incidents', row)
  return row
}

/** Mark the cause fixed on a day, or reopen it (null). */
export async function setIncidentFixed(store: Store, id: string, day: string | null, today: string): Promise<void> {
  await store.ensure('incidents')
  const prev = store.rows<Incident>('incidents').find((x) => x.id === id)
  if (!prev) throw new Error('THAT INCIDENT IS GONE.')
  const bad = checkIncident({ day: prev.day, kind: prev.kind, what: prev.what, fixed: day }, today)
  if (bad) throw new Error(bad)
  await store.put('incidents', { ...prev, fixed_on: day, updated_at: nowIso() })
}

export async function deleteIncident(store: Store, id: string): Promise<void> {
  await store.del('incidents', id)
}

// ---------- pests ----------

export interface PestInput {
  day: string
  pest: PestKind
  how: PestHow
  room: string | null
  count: number | null
  traps: number | null
  action: string | null
  who: string | null
  notes: string | null
}

export async function savePest(store: Store, id: string | null, i: PestInput, today: string): Promise<PestEntry> {
  const traps = i.how === 'trap' ? i.traps : null
  const bad = checkPest({ day: i.day, pest: i.pest, how: i.how, count: i.count, traps }, today)
  if (bad) throw new Error(bad)
  await store.ensure('pest_log')
  const prev = id ? store.rows<PestEntry>('pest_log').find((x) => x.id === id) ?? null : null
  if (id && !prev) throw new Error('THAT ENTRY IS GONE.')
  const now = nowIso()
  const row: PestEntry = { id: id ?? uuid(), day: i.day, room: i.room || null, pest: i.pest, how: i.how, count: i.count, traps, action: clean(i.action), who: clean(i.who, 40), notes: clean(i.notes), created_at: prev?.created_at ?? now, updated_at: now }
  await store.put('pest_log', row)
  return row
}

export async function deletePest(store: Store, id: string): Promise<void> {
  await store.del('pest_log', id)
}

// ---------- emergency sheet ----------

export async function saveEmergency(store: Store, sheet: EmergencySheet): Promise<EmergencySheet> {
  const value = mergeEmergency(sheet)
  await store.put('app_settings', { id: EMERGENCY_ID, value, updated_at: nowIso() })
  return value
}
