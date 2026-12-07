import { describe, expect, it } from 'vitest'
import { MemoryBackend, Store } from './store'
import { addCultures, addGrainRun, newStrain } from './xenoActions'
import { DEFAULT_PRACTICE } from './bank'
import { addDays, type Culture, type GrainRun } from './xeno'
import { intakeSteps, labWarnings, spawnPlanRows, spawnPlanTotals, spawnSteps, type LabData } from './labView'

const NOW = '2026-12-07'

async function lab(): Promise<LabData> {
  const st = new Store(new MemoryBackend())
  const bo = newStrain({ species_key: 'blue-oyster', code: 'BO-01' })
  await st.put('strains', bo)
  const [master] = await addCultures(st, { strain: bo, parent: null, kind: 'plate', count: 1, p_level: 0, made_on: addDays(NOW, -30), existing: [] })
  const [old] = await addCultures(st, { strain: bo, parent: master, kind: 'plate', count: 1, made_on: addDays(NOW, -95), existing: st.rows<Culture>('cultures') })
  await addCultures(st, { strain: bo, parent: master, kind: 'plate', count: 2, made_on: addDays(NOW, -5), existing: st.rows<Culture>('cultures') })
  await addGrainRun(st, { strain: bo, generation: 'G1', parentCulture: old, parentRun: null, bags: 2, inoculated_on: addDays(NOW, -10), existing: st.rows<GrainRun>('grain_runs') })
  return { strains: [bo], cultures: st.rows('cultures'), runs: st.rows('grain_runs'), lots: [], tests: [], checks: [], practice: DEFAULT_PRACTICE }
}

describe('labWarnings', () => {
  it('lists the plate past 90 days and nothing fresh', async () => {
    const d = await lab()
    const w = labWarnings(d, () => 'PLATE', NOW)
    expect(w).toHaveLength(1)
    expect(w[0].age.state).toBe('over')
    expect(w[0].key.startsWith('c:')).toBe(true)
  })
})

describe('spawnPlanRows', () => {
  it('works back from blocks to G2, masters and plates and reads the shelf', async () => {
    const d = await lab()
    const rows = spawnPlanRows(d, [{ key: 'blue-oyster', bags: 130 }], '2026-12-29', { blocks: {}, strain: {} }, NOW)
    expect(rows).toHaveLength(1)
    const r = rows[0]
    expect(r.plan.g2).toBe(7) // 130 / 20 rounded up
    expect(r.plan.g1).toBe(1)
    expect(r.stock.g1).toBe(2)
    expect(r.stock.plates).toBe(2) // the old plate is past its limit
    expect(r.sf.level).toBe('ok')
    const t = spawnPlanTotals(rows, DEFAULT_PRACTICE)
    expect(t.blocks).toBe(130)
    expect(t.fit.g2).toBe(7)
  })
  it('a typed block count wins, and a species with no strain is short', async () => {
    const d = await lab()
    const rows = spawnPlanRows(d, [{ key: 'blue-oyster', bags: 130 }, { key: 'lions-mane', bags: 46 }], '2026-12-29', { blocks: { 'blue-oyster': 20 }, strain: {} }, NOW)
    expect(rows.find((r) => r.key === 'blue-oyster')!.plan.g2).toBe(1)
    expect(rows.find((r) => r.key === 'lions-mane')!.sf.level).toBe('short')
  })
})

describe('intakeSteps', () => {
  it('ticks the master and the plate, and leaves bank, off site and test open', async () => {
    const d = await lab()
    const r = intakeSteps(d.strains[0], d, NOW)
    expect(r.steps.map((s) => s.done)).toEqual([true, true, false, false, false])
    expect(r.master?.p_level).toBe(0)
    expect(r.plates.length).toBe(3)
    expect(r.done).toBe(false)
  })
})

describe('spawnSteps', () => {
  it('uses the shelf before asking for more, and dates each step back from the knock', async () => {
    const d = await lab()
    const rows = spawnPlanRows(d, [{ key: 'blue-oyster', bags: 130 }], '2026-12-29', { blocks: {}, strain: {} }, NOW)
    const st = spawnSteps(rows, NOW)
    const by = (k: string) => st.find((x) => x.step === k)!
    expect(by('g2').make).toBe(7) // no G2 on the shelf
    expect(by('g1').make).toBe(0) // 2 masters on the shelf cover the 1 needed
    expect(by('g1').state).toBe('covered')
    expect(by('plates').make).toBe(0)
    expect(by('blocks').state).toBe('knock')
    expect(st.map((x) => x.day)).toEqual([...st.map((x) => x.day)].sort())
  })
  it('a passed day with a gap is late', async () => {
    const d = await lab()
    const rows = spawnPlanRows(d, [{ key: 'blue-oyster', bags: 130 }], '2026-12-08', { blocks: {}, strain: {} }, NOW)
    const g2 = spawnSteps(rows, NOW).find((x) => x.step === 'g2')!
    expect(g2.day < NOW).toBe(true)
    expect(g2.state).toBe('late')
  })
})
