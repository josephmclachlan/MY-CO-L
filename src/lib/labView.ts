// The lab's working sums, shared by both faces (Terminal XENOGENETICS and Daily Lab pages):
// the age or due state of any culture, the list of age warnings, and the spawn planner's rows and totals.
import { bankAge, bankStatus, fit75x, spareBlocks, type BankTest, type Practice, type ViabilityCheck } from './bank'
import { cultureAge, grainAge, grainRemaining, isActiveCulture, planChain, shortfall, strainStock, todayIso, type AgeCheck, type BlockLot, type ChainPlan, type Culture, type GrainRun, type Shortfall, type Strain, type StrainStock } from './xeno'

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
