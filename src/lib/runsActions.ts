// Writes for RUN TRENDS: the substrate mix log. Each function is ONE user action: screens call them inside
// store.action(label, ...) so a save is one UNDO step and one history line.

import { uuid, type Store } from './store'
import type { GrainRun } from './xeno'
import { MIX_TABLE, checkMix, type MixMethod, type Squeeze, type SubstrateMix } from './runs'

const nowIso = () => new Date().toISOString()
const clean = (s: string | null | undefined, max = 140) => (s ?? '').trim().replace(/\s+/g, ' ').slice(0, max) || null
const cleanWho = (s: string | null | undefined) => (s ?? '').trim().toUpperCase().slice(0, 4) || null
/** Supplier batch numbers: upper case, no spaces at the ends, 40 characters at most. */
export const cleanBatch = (s: string | null | undefined) => (s ?? '').trim().replace(/\s+/g, ' ').toUpperCase().slice(0, 40) || null
const round = (n: number | null, dp: number) => (n === null ? null : Math.round(n * 10 ** dp) / 10 ** dp)

export interface MixForm {
  id?: string | null
  mixed_on: string
  cook_run_id: string | null
  recipe: string | null
  dry_kg: number | null
  water_l: number | null
  measured_pct: number | null
  method: MixMethod | null
  squeeze: Squeeze | null
  batch_no?: string | null
  who: string | null
  notes: string | null
}

/** Save a new mix, or change one. Refused with plain words when the numbers make no sense. */
export async function saveMix(store: Store, f: MixForm, today: string): Promise<SubstrateMix> {
  const bad = checkMix({ mixed_on: f.mixed_on, dry_kg: f.dry_kg, water_l: f.water_l, measured_pct: f.measured_pct, method: f.method, squeeze: f.squeeze }, today)
  if (bad) throw new Error(bad)
  await store.ensure(MIX_TABLE)
  const old = f.id ? store.rows<SubstrateMix>(MIX_TABLE).find((m) => m.id === f.id) ?? null : null
  if (f.id && !old) throw new Error('THAT MIX IS NO LONGER ON FILE.')
  const now = nowIso()
  const row: SubstrateMix = {
    id: old?.id ?? uuid(),
    mixed_on: f.mixed_on,
    cook_run_id: f.cook_run_id || null,
    recipe: clean(f.recipe, 80)?.toUpperCase() ?? null,
    dry_kg: round(f.dry_kg, 2),
    water_l: round(f.water_l, 2),
    measured_pct: round(f.measured_pct, 1),
    method: f.measured_pct === null ? null : f.method,
    squeeze: f.squeeze,
    batch_no: cleanBatch(f.batch_no),
    who: cleanWho(f.who),
    notes: clean(f.notes, 300),
    created_at: old?.created_at ?? now,
    updated_at: now,
  }
  await store.put(MIX_TABLE, row)
  return row
}

export async function deleteMix(store: Store, id: string): Promise<void> {
  await store.ensure(MIX_TABLE)
  if (!store.rows<SubstrateMix>(MIX_TABLE).some((m) => m.id === id)) throw new Error('THAT MIX IS NO LONGER ON FILE.')
  await store.del(MIX_TABLE, id)
}

/** Grain hydration and batch on a grain run (own spawn). Blank = not recorded. Refused when out of range. */
export function grainRunInputs(g: GrainRun, p: { soak_hours?: number | null; simmer_min?: number | null; grain_batch?: string | null }): GrainRun {
  const next: GrainRun = { ...g }
  if (p.soak_hours !== undefined) {
    if (p.soak_hours !== null && !(p.soak_hours >= 0 && p.soak_hours <= 72)) throw new Error('SOAK HOURS MUST BE 0 TO 72.')
    next.soak_hours = round(p.soak_hours, 1)
  }
  if (p.simmer_min !== undefined) {
    if (p.simmer_min !== null && !(p.simmer_min >= 0 && p.simmer_min <= 180)) throw new Error('SIMMER MINUTES MUST BE 0 TO 180.')
    next.simmer_min = round(p.simmer_min, 0)
  }
  if (p.grain_batch !== undefined) next.grain_batch = cleanBatch(p.grain_batch)
  return next
}
