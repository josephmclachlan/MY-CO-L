// The lab's working sums, shared by both faces (Terminal XENOGENETICS and Daily Lab pages):
// the age or due state of any culture, the list of age warnings, and the spawn planner's rows and totals.
import { bankAge, bankStatus, fit75x, isHeld, spareBlocks, type BankTest, type Practice, type ViabilityCheck } from './bank'
import { RATIO, cultureAge, grainAge, grainRemaining, isActiveCulture, planChain, shortfall, strainStock, todayIso, type AgeCheck, type BlockLot, type ChainPlan, type Culture, type GrainRun, type Shortfall, type Strain, type StrainStock } from './xeno'

export interface LabData {
  strains: Strain[]
  cultures: Culture[]
  runs: GrainRun[]
  lots: BlockLot[]
  tests: BankTest[]
  checks: ViabilityCheck[]
  practice: Practice
}

/** Age or due state of any culture: bank tubes follow the bank rules (t08 Our farm), the rest the textbook limits. */
export function ageOf(c: Culture, d: Pick<LabData, 'cultures' | 'checks' | 'tests' | 'practice'>, now = todayIso()): AgeCheck {
  return c.kind === 'slant' || c.kind === 'water' ? bankAge(c, d.cultures, d.checks, d.tests, d.practice, now) : cultureAge(c, now)
}

export interface LabWarning {
  /** c:<culture id> or g:<grain run id>, the same key the lineage uses. */
  key: string
  strain: Strain
  what: string
  age: AgeCheck
}

/** Everything live on the shelf that is near or past its age limit, oldest past-limit first. */
export function labWarnings(d: LabData, label: (c: Culture) => string, now = todayIso()): LabWarning[] {
  const out: LabWarning[] = []
  const byId = new Map(d.strains.map((s) => [s.id, s]))
  for (const c of d.cultures) {
    if (!isActiveCulture(c)) continue
    const s = byId.get(c.strain_id)
    if (!s) continue
    const a = ageOf(c, d, now)
    if (a.state === 'warn' || a.state === 'over') out.push({ key: `c:${c.id}`, strain: s, what: c.label ?? label(c), age: a })
  }
  for (const g of d.runs) {
    const s = byId.get(g.strain_id)
    if (!s || grainRemaining(g, d.runs, d.lots) <= 0) continue
    const a = grainAge(g, s.species_key, now)
    if (a.state === 'warn' || a.state === 'over') out.push({ key: `g:${g.id}`, strain: s, what: g.label ?? g.generation, age: a })
  }
  return out.sort((a, b) => (a.age.state === b.age.state ? b.age.days - a.age.days : a.age.state === 'over' ? -1 : 1))
}

/** Bank to-dos for every active strain, one line each. */
export function bankWarnings(d: LabData, now = todayIso()): { strain: Strain; what: string }[] {
  return d.strains.filter((s) => s.active).flatMap((s) => bankStatus(s, d.cultures, d.checks, d.tests, d.practice, now).warnings.map((what) => ({ strain: s, what })))
}

export interface SpawnPlanRow {
  key: string
  blocks: number
  /** Active strains of the species; the first is used unless one is picked. */
  options: Strain[]
  strain: Strain | null
  plan: ChainPlan
  stock: StrainStock
  sf: Shortfall
}

/**
 * The spawn planner: for each species on own spawn this knock (or with an active strain), work back from blocks to G2,
 * masters and plates with dates, against what is on the shelf. Blocks and strain can be set per species.
 */
export function spawnPlanRows(d: LabData, ownSplit: { key: string; bags: number }[], knock: string, pick: { blocks: Record<string, number>; strain: Record<string, string> }, now = todayIso()): SpawnPlanRow[] {
  const split = new Map(ownSplit.map((x) => [x.key, x.bags]))
  const keys = [...new Set([...ownSplit.map((x) => x.key), ...d.strains.filter((s) => s.active).map((s) => s.species_key)])]
  return keys.map((key) => {
    const blocks = pick.blocks[key] ?? split.get(key) ?? 0
    const options = d.strains.filter((s) => s.species_key === key && s.active)
    const strain = options.find((s) => s.id === pick.strain[key]) ?? options[0] ?? null
    const plan = planChain(key, blocks, knock, d.practice.smallLineRoute)
    const stock = strain ? strainStock(strain.id, key, d.cultures, d.runs, d.lots, now) : { plates: 0, g1: 0, g2: 0 }
    const sf: Shortfall = strain ? shortfall(plan, stock) : { level: plan.route === 'none' ? 'ok' : 'short', next: plan.route === 'none' ? 'NO BLOCKS PLANNED' : 'NO STRAIN ON FILE FOR THIS SPECIES: REGISTER ONE UNDER STRAINS' }
    return { key, blocks, options, strain, plan, stock, sf }
  })
}

/** Totals for the planner, the grain-day fit in the 75X and the spare blocks inside the plan. */
export function spawnPlanTotals(rows: SpawnPlanRow[], p: Practice) {
  const tot = rows.reduce((a, r) => ({ blocks: a.blocks + r.plan.blocks, g2: a.g2 + r.plan.g2, g1: a.g1 + r.plan.g1, plates: a.plates + r.plan.plates }), { blocks: 0, g2: 0, g1: 0, plates: 0 })
  // Steady week on the grain day: this plan's G2 plus its masters plus spares (t09-our-75x).
  const fit = fit75x(rows.map((r) => ({ key: r.key, blocks: r.plan.blocks, spare: 0, g2: r.plan.g2, g1: r.plan.route === 'fortnight' ? 0.5 : r.plan.g1 })), p)
  const spares = rows.reduce((n, r) => n + spareBlocks(r.plan.blocks, p.spareBlockPct), 0)
  return { ...tot, fit, spares }
}

export interface IntakeStep {
  n: number
  text: string
  done: boolean
}

/** The intake steps for a new strain, in order (t08-proc-our-intake): master, P1 plate, bank batch, off-site copy, T/E test. */
export function intakeSteps(strain: Strain, d: Pick<LabData, 'cultures' | 'checks' | 'tests' | 'practice'>, now = todayIso()): { steps: IntakeStep[]; master: Culture | null; plates: Culture[]; done: boolean } {
  const mine = d.cultures.filter((c) => c.strain_id === strain.id)
  const master = mine.find((c) => isActiveCulture(c) && c.p_level === 0 && !c.bank_batch) ?? null
  // Bank from a plate made off the master (P1 at intake), never from the master itself.
  const plates = mine
    .filter((c) => c.kind === 'plate' && (c.p_level ?? 0) >= 1 && isActiveCulture(c) && !isHeld(c, d.cultures, d.tests))
    .sort((a, b) => (a.p_level ?? 9) - (b.p_level ?? 9) || b.made_on.localeCompare(a.made_on))
  const st = bankStatus(strain, d.cultures, d.checks, d.tests, d.practice, now)
  const steps: IntakeStep[] = [
    { n: 1, text: 'MASTER (P0) ON FILE: THE CULTURE AS RECEIVED', done: !!master || mine.some((c) => c.p_level === 0) },
    { n: 2, text: 'FIRST PLATE (P1), GROWN ONLY PARTWAY', done: mine.some((c) => c.kind === 'plate' && (c.p_level ?? 0) >= 1) },
    { n: 3, text: `BANK BATCH FROM THAT ONE PLATE: ${d.practice.bankSlants} SLANTS + ${d.practice.bankWater} WATER TUBES`, done: st.slants + st.offsiteSlants + st.water + st.offsiteWater > 0 },
    { n: 4, text: 'ONE SLANT AND ONE WATER TUBE OFF SITE', done: st.offsiteSlants > 0 && st.offsiteWater > 0 },
    { n: 5, text: 'T/E TEST PASSED BEFORE THE STRAIN FEEDS PRODUCTION', done: st.passed > 0 },
  ]
  return { steps, master, plates, done: steps.every((s) => s.done) }
}

export type SpawnStepKind = 'plates' | 'g1' | 'g2' | 'blocks'
export interface SpawnStep {
  key: string
  strain: Strain | null
  step: SpawnStepKind
  day: string
  /** What the plan needs at this step, and what is on the shelf now. */
  need: number
  have: number
  /** What still has to be made at this step once the shelf is used (0 = covered). */
  make: number
  /** covered: the shelf has it; todo: make it by the day; late: the day has passed and the shelf is short. */
  state: 'covered' | 'todo' | 'late' | 'knock'
}

/**
 * The planner as a dated to-do list, pulled back from the knock (LEAN pull): for each species, what to make at each
 * step after using what is on the shelf, the same walk as shortfall() in xeno.ts.
 */
export function spawnSteps(rows: SpawnPlanRow[], now = todayIso()): SpawnStep[] {
  const out: SpawnStep[] = []
  for (const r of rows) {
    const p = r.plan
    if (p.route === 'none' || p.blocks <= 0) continue
    const s = r.stock
    const makeG2 = Math.max(0, p.g2 - s.g2)
    const direct = p.route === 'direct'
    const needG1 = direct || makeG2 === 0 ? 0 : Math.max(1, Math.ceil(makeG2 / RATIO.g2PerG1))
    const makeG1 = Math.max(0, needG1 - s.g1)
    const needPlates = direct ? Math.ceil(makeG2 / RATIO.directPerPlate) : Math.ceil(makeG1 / RATIO.g1PerPlate)
    const makePlates = Math.max(0, needPlates - s.plates)
    const state = (make: number, day: string): SpawnStep['state'] => (make === 0 ? 'covered' : day < now ? 'late' : 'todo')
    const base = { key: r.key, strain: r.strain }
    out.push({ ...base, step: 'plates', day: p.plateBy, need: p.plates, have: s.plates, make: makePlates, state: state(makePlates, p.plateBy) })
    if (!direct && p.g1By) out.push({ ...base, step: 'g1', day: p.g1By, need: p.g1, have: s.g1, make: makeG1, state: state(makeG1, p.g1By) })
    out.push({ ...base, step: 'g2', day: p.g2By, need: p.g2, have: s.g2, make: makeG2, state: state(makeG2, p.g2By) })
    out.push({ ...base, step: 'blocks', day: p.knock, need: p.blocks, have: 0, make: p.blocks, state: 'knock' })
  }
  const order: Record<SpawnStepKind, number> = { plates: 0, g1: 1, g2: 2, blocks: 3 }
  return out.sort((a, b) => a.day.localeCompare(b.day) || order[a.step] - order[b.step] || a.key.localeCompare(b.key))
}
