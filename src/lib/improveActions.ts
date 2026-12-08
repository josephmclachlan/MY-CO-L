// Writes for IMPROVEMENTS. Each function is ONE user action: screens call them inside store.action(label, ...)
// so one tap is one UNDO step and one history line.

import { uuid, type Store } from './store'
import { IMPROVE_TABLE, checkImprovement, type ImproveArea, type ImproveWaste, type Improvement } from './improve'

const nowIso = () => new Date().toISOString()
const clean = (s: string | null | undefined, max = 600) => (s ?? '').trim().replace(/[ \t]+/g, ' ').slice(0, max) || null
const GONE = 'THAT IMPROVEMENT IS GONE.'

export interface ImproveInput {
  title: string
  area: ImproveArea
  waste: ImproveWaste
  measure: string | null
  cause: string | null
  change: string | null
  opened_on: string
  who: string | null
}

async function find(store: Store, id: string): Promise<Improvement> {
  await store.ensure(IMPROVE_TABLE)
  const prev = store.rows<Improvement>(IMPROVE_TABLE).find((x) => x.id === id)
  if (!prev) throw new Error(GONE)
  return prev
}

async function put(store: Store, row: Improvement, today: string): Promise<Improvement> {
  const bad = checkImprovement(row, today)
  if (bad) throw new Error(bad)
  await store.put(IMPROVE_TABLE, row)
  return row
}

/** Write a new idea down, or change the words of one already there (its status and days stay). */
export async function saveImprovement(store: Store, id: string | null, i: ImproveInput, today: string): Promise<Improvement> {
  await store.ensure(IMPROVE_TABLE)
  const prev = id ? await find(store, id) : null
  const now = nowIso()
  const row: Improvement = {
    id: id ?? uuid(),
    opened_on: i.opened_on,
    title: (clean(i.title, 200) ?? '') as string,
    area: i.area,
    waste: i.waste,
    measure: clean(i.measure),
    cause: clean(i.cause),
    change: clean(i.change),
    status: prev?.status ?? 'idea',
    started_on: prev?.started_on ?? null,
    check_on: prev?.check_on ?? null,
    closed_on: prev?.closed_on ?? null,
    result: prev?.result ?? null,
    who: clean(i.who, 40),
    created_at: prev?.created_at ?? now,
    updated_at: now,
  }
  return put(store, row, today)
}

/** Start trying the change (an idea), or keep trying it to a new check day (already trying), noting what the check found so far. */
export async function startTrying(store: Store, id: string, change: string | null, startOn: string, checkOn: string, today: string, found: string | null = null): Promise<Improvement> {
  const prev = await find(store, id)
  const keepGoing = prev.status === 'trying'
  return put(store, { ...prev, status: 'trying', change: clean(change) ?? prev.change, started_on: keepGoing ? prev.started_on : startOn, check_on: checkOn, closed_on: null, result: clean(found) ?? prev.result, updated_at: nowIso() }, today)
}

/** The check: keep the change (it becomes the standard) or drop it, with what was found. */
export async function decideImprovement(store: Store, id: string, kept: boolean, result: string | null, on: string, today: string): Promise<Improvement> {
  const prev = await find(store, id)
  if (prev.status === 'idea') throw new Error('START TRYING IT BEFORE DECIDING.')
  return put(store, { ...prev, status: kept ? 'kept' : 'dropped', result: clean(result) ?? prev.result, closed_on: on, updated_at: nowIso() }, today)
}

/** Put a kept or dropped change back to an idea, to try again. What the last check found stays in the record. */
export async function reopenImprovement(store: Store, id: string, today: string): Promise<Improvement> {
  const prev = await find(store, id)
  return put(store, { ...prev, status: 'idea', started_on: null, check_on: null, closed_on: null, updated_at: nowIso() }, today)
}

export async function deleteImprovement(store: Store, id: string): Promise<void> {
  await store.del(IMPROVE_TABLE, id)
}
