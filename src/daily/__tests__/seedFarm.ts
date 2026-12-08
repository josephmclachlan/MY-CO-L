// A 13-week mock farm built only with the app's own actions (Joseph's test rule: mock trials use real saves).
// Tests read it, and `SEED_OUT=/tmp/farm.json npx vitest run src/daily/__tests__/seed.test.ts` writes it as a
// backup file for the browser crawl (scripts/daily-crawl.cjs loads it straight into the browser's storage).
import { MemoryBackend, Store } from '../../lib/store'
import { rng } from '../../lib/testkit'
import { bulkLots, harvestSession, logPins, moveToFruiting, newLotRow } from '../../lib/recordsActions'
import { saleRow } from '../../lib/saleRow'
import { addMove, addWaste } from '../../lib/moneyActions'
import { receive, seedStarter, setCount } from '../../lib/cargoActions'
import { createOrder } from '../../lib/ordersActions'
import { addCultures, addGrainRun, contaminateCulture, lossLot, newStrain } from '../../lib/xenoActions'
import { bankBatch, decideTest, logCheck, plateMaster, startTest } from '../../lib/bankActions'
import type { BlockLot, Culture, GrainRun, Strain } from '../../lib/xeno'
import type { LotLoss } from '../../lib/hazard'
import type { Sale } from '../../lib/trade'
import type { Item } from '../../lib/cargo'
import { addReadings, newReading, newRun, saveRun } from '../../lib/cookActions'
import { crToMs } from '../../lib/cook'
import { fromFarm } from '../../lib/facility'
import { markMaintDone, saveClean, saveCut, saveWater, seedMaint, signOff } from '../../lib/facilityActions'
import { CHECKLISTS } from '../../data/checklists'
import type { MaintItem } from '../../lib/facility'
import { saveEmergency, saveIncident, savePest } from '../../lib/safetyActions'
import { DEFAULT_EMERGENCY } from '../../lib/incidents'
import { decideImprovement, saveImprovement, startTrying, type ImproveInput } from '../../lib/improveActions'

/** A steam cook with AIR and CORE readings every 30 min: heat-up about 7 h, then `holdH` hours above 200 F. */
async function steamCook(st: Store, day: string, holdH: number, rnd: () => number, open = false): Promise<string> {
  const t0 = crToMs(day, '04:30')
  const run = newRun('steam_box', { heater: '2x4500', startedAt: t0, unit_label: 'Round A', bag_count: 130, load_desc: '26 blue + 26 phoenix + 46 lions mane + 16 golden + 16 pink' })
  await st.put('cook_runs', run)
  const rows = []
  const up = 14 // half hours to 200 F
  const total = open ? 10 : up + holdH * 2 + 3
  for (let i = 0; i <= total; i++) {
    const at = t0 + i * 30 * 60000
    const core = i <= up ? 82 + (119 * i) / up : i <= up + holdH * 2 ? 201 + rnd() * 3 : 203 - (i - up - holdH * 2) * 12
    const air = Math.min(212, core + (i <= up ? 25 : 6))
    rows.push(newReading(run.id, at, 'CORE', Math.round(core * 10) / 10, null), newReading(run.id, at, 'AIR', Math.round(air * 10) / 10, null))
  }
  await addReadings(st, run.id, rows)
  if (!open) await saveRun(st, st.rows<typeof run>('cook_runs').find((r) => r.id === run.id)!, { ended_at: new Date(t0 + total * 30 * 60000).toISOString() })
  return run.id
}

export const SEED_TODAY = '2026-12-06'
const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Weekly crop plan as decided 3 Dec 2026: 26 blue, 26 phoenix, 46 lion's mane, 16 golden, 16 pink. */
const PLAN: [string, string, number, number][] = [
  ['blue-oyster', 'B', 26, 21],
  ['phoenix-oyster', 'P', 26, 21],
  ['lions-mane', 'L', 46, 28],
  ['golden-oyster', 'G', 16, 18],
  ['pink-oyster', 'K', 16, 16],
]
const BUYERS: [string, 'restaurant' | 'shop' | 'market', string][] = [
  ['Café Rico', 'restaurant', 'lions-mane'],
  ['Hotel Banana Azul', 'restaurant', 'blue-oyster'],
  ['Soda Lidia', 'restaurant', 'phoenix-oyster'],
  ['Bio Mercado', 'shop', 'golden-oyster'],
]

export async function seedFarm(today = SEED_TODAY, weeks = 13): Promise<Store> {
  const st = new Store(new MemoryBackend())
  const rnd = rng(7).next
  const crnd = rng(11).next // cooks draw from their own stream so the rest of the farm stays as it was
  const start = addDays(today, -7 * weeks)
  await seedStarter(st, true)
  const items = st.rows<Item>('items')
  // Mock prices near the real ones (block about ₡3,080: substrate 634, bag 394), so cost pages look like a farm.
  const MOCK_PRICE: Record<string, number> = { SAWDUST: 250, 'SOY-HULL': 480, COMBO: 380, GRAIN: 900, SPAWN: 7655, 'SPAWN-BAG': 450, 'BAG-10': 394, AGAR: 60, MALT: 15, YEAST: 12, PETRI: 550, PARAFILM: 18000, GLOVES: 6500, ALCOHOL: 2500 }
  for (const [n, it] of items.slice(0, 14).entries()) {
    await receive(st, it.id, 20 + n * 5, (it.code ? MOCK_PRICE[it.code] : undefined) ?? 1500 + n * 350, n % 2 ? 'El Colono' : 'Agro Limón', null, `B${100 + n}`)
    await setCount(st, it.id, n % 4 === 0 ? 2 : 12 + n * 3, 10)
  }
  const sales: Sale[] = []
  for (let w = 0; w < weeks; w++) {
    const knock = addDays(start, w * 7 + 1)
    const cookId = await steamCook(st, addDays(knock, -1), w === 4 ? 2.5 : 4 + crnd(), crnd)
    for (const [species, letter, blocks, days] of PLAN) {
      const code = `${letter}${knock.slice(5, 7)}${knock.slice(8, 10)}`
      const lot = newLotRow({ code, species, knock, blocks, strainId: null, grainId: null, cookId, source: null, by: 'JM', coreC: 26 + Math.round(rnd() * 6), lots: st.rows<BlockLot>('block_lots'), strains: [], grain: [] })
      await st.put('block_lots', lot)
      if (rnd() < 0.2) await lossLot(st, lot, st.rows<LotLoss>('lot_losses'), 1 + Math.floor(rnd() * 3), null, 'green mould')
      const fruit = addDays(knock, days)
      if (fruit > today) continue
      await moveToFruiting(st, lot, fruit)
      // Pin days for flush 1, and the lot marked spent two weeks after its second flush (so yields have finished lots).
      if (addDays(fruit, 3) <= today) await logPins(st, lot, 1, addDays(fruit, 3 + Math.round(crnd() * 2)), st.rows('flush_log'))
      for (const [flush, off, share] of [[1, 7, 0.6], [2, 21, 0.4]] as const) {
        const day = addDays(fruit, off)
        if (day > today) continue
        const cur = st.rows<BlockLot>('block_lots').find((l) => l.id === lot.id)!
        const kg = Math.round(blocks * 0.78 * share * (0.8 + rnd() * 0.4) * 10) / 10
        await harvestSession(st, { day, initials: flush === 1 ? 'JM' : 'AM', rows: [{ lot: cur, kg, flush, grade: 'A' }] })
        // Sell most of it within two days: businesses on account, the feria in cash.
        const [buyer, channel] = BUYERS.find((b) => b[2] === species) ?? ['', 'market']
        const sold = Math.round(kg * (0.55 + rnd() * 0.3) * 10) / 10
        const owed = channel !== 'market' && addDays(day, 1) > addDays(today, -20) && rnd() < 0.6
        const s = saleRow({ day: addDays(day, 1), buyer: buyer || null, channel, species, form: 'fresh', kg: sold, pricePerKg: channel === 'market' ? 13000 : 11500, ivaMode: channel === 'market' ? 'inside' : 'top', ivaPct: 13, lotCodes: [code], owed, existing: sales })
        sales.push(s)
        await st.put('sales', s)
        if (rnd() < 0.5) {
          const f = saleRow({ day: addDays(day, 2), channel: 'market', species, form: 'fresh', kg: Math.round((kg - sold) * 0.6 * 10) / 10 || 0.5, pricePerKg: 13000, ivaMode: 'inside', ivaPct: 13, lotCodes: [code], existing: sales })
          sales.push(f)
          await st.put('sales', f)
        } else if (rnd() < 0.5 && addDays(day, 5) <= today) await addWaste(st, { day: addDays(day, 5), species, kg: Math.round((kg - sold) * 0.5 * 10) / 10 || 0.3, route: rnd() < 0.5 ? 'dried' : 'compost', lots: [code] })
      }
      if (addDays(fruit, 35) <= today) await bulkLots(st, [st.rows<BlockLot>('block_lots').find((l) => l.id === lot.id)!], { status: 'spent', day: addDays(fruit, 35) }, st.rows<LotLoss>('lot_losses'))
    }
    await addMove(st, { day: addDays(knock, 1), line: 'substrate', amount: 58000 + Math.round(rnd() * 9000), who: 'El Colono', iva: null })
    await addMove(st, { day: addDays(knock, 2), line: 'packaging', amount: 41000, who: 'Unicorn bags' })
    if (w % 4 === 0) await addMove(st, { day: addDays(knock, 3), line: 'fuel', amount: 22500, who: 'Gas Tomza' })
    if (w % 4 === 1) await addMove(st, { day: addDays(knock, 4), line: 'admin', amount: 35000, who: 'Contadora' })
    if (w % 4 === 2) await addMove(st, { day: addDays(knock, 5), line: 'owner_draw', amount: 250000 })
  }
  for (const [n, [buyer, channel, species]] of BUYERS.entries())
    await createOrder(st, { buyer, channel, species_key: species, form: 'fresh', kg: 3 + n * 1.5, price: 11500, day_of_week: 2 + (n % 3), start_on: addDays(today, -28), confirmed: n !== 3 })
  await steamCook(st, today, 4, crnd, true) // a cook still running
  await seedLab(st, today)
  await seedFacility(st, today)
  await seedImprove(st, today)
  return st
}

/**
 * The lab: five strains from Cap n Stem, each with its master, a P1 plate and a bank batch (slants, water tubes, one of each
 * off site). Tests passed for two, one running, none for golden. The last weeks' blue oyster and lion's mane go through
 * plates, G1 masters and G2 bags, and their newest lots are knocked from that G2 (own spawn). One old plate, one contaminated.
 */
async function seedLab(st: Store, today: string) {
  const cultures = () => st.rows<Culture>('cultures')
  const runs = () => st.rows<GrainRun>('grain_runs')
  const strains: Strain[] = []
  for (const [species, code, name] of [
    ['blue-oyster', 'BO-01', 'Grey dove'],
    ['lions-mane', 'LM-01', 'Cap n Stem LM'],
    ['golden-oyster', 'GO-01', null],
    ['pink-oyster', 'PK-01', null],
    ['phoenix-oyster', 'PH-01', null],
  ] as const) {
    const s = newStrain({ species_key: species, code, name: name ?? undefined, source: 'Cap n Stem (CNS)' })
    await st.put('strains', s)
    strains.push(s)
    const [master] = await addCultures(st, { strain: s, parent: null, kind: 'slant', count: 1, p_level: 0, made_on: addDays(today, -120), location: 'CULTURE FRIDGE', existing: cultures() })
    const p1 = await plateMaster(st, s, master, cultures(), addDays(today, -115))
    await bankBatch(st, { strain: s, from: p1, slants: 4, water: 4, offsiteSlants: 1, offsiteWater: 1, on: addDays(today, -110), existing: cultures() })
  }
  const [bo, lm, go, pk] = strains
  const tubeOf = (s: Strain, kind: 'slant' | 'water') => cultures().find((c) => c.strain_id === s.id && c.kind === kind && c.bank_batch && !c.offsite)!
  for (const s of [bo, lm]) {
    const t = await startTest(st, { strain: s, tube: tubeOf(s, 'water'), reason: 'intake', on: addDays(today, -100), existing: cultures() })
    await decideTest(st, t, { result: 'pass', on: addDays(today, -60), days_to_colonize: 16, days_to_pin: 21, kg_per_block: 0.8, form: 'TRUE TO TYPE' }, cultures())
  }
  await startTest(st, { strain: pk, tube: tubeOf(pk, 'water'), reason: 'intake', on: addDays(today, -10), existing: cultures() })
  await logCheck(st, { tube: tubeOf(bo, 'water'), on: addDays(today, -30), days_to_cover: 9, appearance: 'EVEN AND WHITE', contamination: null, result: 'pass' })
  await logCheck(st, { tube: tubeOf(lm, 'water'), on: addDays(today, -20), days_to_cover: 14, appearance: 'EVEN AND WHITE', contamination: null, result: 'watch', notes: 'Slower than last time' })
  // The weekly line for blue oyster and lion's mane: plate, then a G1 master, then G2 bags 2 weeks later.
  const linked: [Strain, GrainRun][] = []
  for (const s of [bo, lm]) {
    const slant = tubeOf(s, 'slant')
    for (const back of [35, 21, 7]) {
      const [plate] = await addCultures(st, { strain: s, parent: slant, kind: 'plate', count: 2, made_on: addDays(today, -back), location: 'LAB', existing: cultures() })
      if (back === 7) continue
      const g1 = await addGrainRun(st, { strain: s, generation: 'G1', parentCulture: plate, parentRun: null, bags: 2, inoculated_on: addDays(today, -back + 7), grainMix: 'MILLET', existing: runs() })
      const g2 = await addGrainRun(st, { strain: s, generation: 'G2', parentCulture: null, parentRun: g1, bags: 3, mastersUsed: 1, inoculated_on: addDays(today, -back + 14), grainMix: back === 35 ? 'OATS' : 'MILLET', existing: runs() })
      if (back === 35) linked.push([s, g2])
    }
  }
  // Last week's blue oyster and lion's mane lots were knocked from the first G2 of each line.
  for (const [s, g2] of linked) {
    const lot = st
      .rows<BlockLot>('block_lots')
      .filter((l) => l.species_key === s.species_key && l.knock_date >= addDays(today, -7))
      .sort((a, b) => b.knock_date.localeCompare(a.knock_date))[0]
    if (lot) await st.put('block_lots', { ...lot, strain_id: s.id, grain_run_id: g2.id, g2_bags_used: 3, spawn_source: `own-${s.species_key}` })
  }
  // An old plate past its limit, and a contaminated one.
  await addCultures(st, { strain: go, parent: tubeOf(go, 'slant'), kind: 'plate', count: 1, p_level: 2, made_on: addDays(today, -100), location: 'LAB', existing: cultures() })
  const [bad] = await addCultures(st, { strain: go, parent: tubeOf(go, 'slant'), kind: 'plate', count: 1, made_on: addDays(today, -12), location: 'LAB', existing: cultures() })
  await contaminateCulture(st, bad, null)
}

/**
 * Farm logs: six ICE cuts in three months (two with the generator, one long one at night), a generator test, and water
 * tests at four points (the substrate mix water never tested). The newest humidifier tank test is low on bleach.
 */
async function seedFacility(st: Store, today: string) {
  const now = fromFarm(today, '18:00')!
  const t = (offset: number, time: string) => fromFarm(addDays(today, offset), time)!
  const cuts: [number, string, number, string, number | null, number][] = [
    // day offset, out at, minutes out, generator on at (minutes after), generator minutes, propane kg
    [-83, '14:10', 95, '', null, 0],
    [-64, '02:30', 410, '03:05', 340, 9],
    [-41, '16:45', 35, '', null, 0],
    [-27, '11:20', 150, '11:40', 120, 3.5],
    [-12, '19:05', 55, '', null, 0],
    [-4, '09:30', 20, '', null, 0],
  ]
  for (const [off, at, mins, genAt, genMin, kg] of cuts) {
    const down = t(off, at)
    const runs = genAt && genMin ? [{ on: t(off, genAt), off: t(off, genAt) + genMin * 60000 }] : []
    await saveCut(st, null, { kind: 'cut', down, up: down + mins * 60000, runs, genHours: null, fuel: kg ? 'propane' : null, fuelAmount: kg || null, affected: mins > 60 ? ['incubation', 'fruiting'] : ['fruiting'], losses: mins > 300 ? 'Fruiting room reached 24 C before the generator ran' : null, notes: null, who: 'JM' }, now)
  }
  await saveCut(st, null, { kind: 'test', down: t(-18, '08:00'), up: null, runs: [{ on: t(-18, '08:00'), off: t(-18, '08:30') }], genHours: null, fuel: 'propane', fuelAmount: 1, affected: [], who: 'JM' }, now)
  const tests: [string, number, number, number, number, number | null][] = [
    // point, every n days back, count, pH, TDS, chlorine
    ['raw', 28, 3, 7.2, 210, 0.3],
    ['filtered', 14, 6, 7.0, 180, 0.1],
    ['ro', 7, 12, 6.4, 12, null],
    ['tank', 7, 12, 6.8, 40, 190],
  ]
  for (const [point, every, n, ph, tds, cl] of tests)
    for (let i = n; i >= 1; i--) {
      const day = addDays(today, -every * i + 2)
      const last = i === 1
      await saveWater(st, null, { day, point: point as 'raw', ph: Math.round((ph + (i % 3) * 0.1) * 10) / 10, tds: Math.round(tds * (1 + (i % 4) * 0.05)), hardness: point === 'ro' ? 2 : point === 'tank' ? 4 : 90, cl: cl === null ? null : point === 'tank' && last ? 120 : cl, temp: 24, action: point === 'tank' && last ? 'Re-dosed bleach' : null, notes: null, who: 'JM' }, today)
    }
  // Upkeep: the standard schedule, started 11 weeks ago. Most jobs kept up; the humidifier and the mini-split
  // drains slipped (late), and the coils were never done (late from the start day).
  await seedMaint(st, addDays(today, -80))
  const job = (name: string) => st.rows<MaintItem>('maint_items').find((m) => m.name === name)!
  const keep: [string, number][] = [
    ['HEPA PRE-FILTERS CHECK', 7],
    ['MINI-SPLIT FILTERS WASH (PACKING)', 14],
    ['MINI-SPLIT FILTERS WASH (INCUBATION)', 30],
    ['STICKY TRAPS CHANGE', 14],
    ['FIRE EXTINGUISHERS CHECK', 30],
    ['GENERATOR TEST RUN UNDER LOAD', 30],
    ['SOFTENER SALT CHECK', 30],
    ['STEAM GENERATOR DESCALE', 60],
  ]
  for (const [name, every] of keep)
    for (let back = 80 - every; back >= 0; back -= every) await markMaintDone(st, job(name).id, addDays(today, -back - (back % 3)), back % 2 ? 'JM' : 'AM', null, today)
  for (const back of [40, 30, 21, 12, 9, 5]) await markMaintDone(st, job('HUMIDIFIER CLEAN + TANK DRAIN').id, addDays(today, -back), 'AM', back === 5 ? 'Pink film in the tank' : null, today)
  await markMaintDone(st, job('MINI-SPLIT DRAIN LINES CHECK').id, addDays(today, -40), 'JM', null, today)
  // Cleaning, kept to the default rhythm (lab and packing every 2 days, fruiting daily, the rest weekly) with a few
  // slips: the fruiting room missed the last 2 days and incubation is 3 days over.
  const rooms: [string, number, string[], string, number][] = [
    ['lab', 2, ['wipe', 'sanitise', 'mop'], '70% alcohol', 1],
    ['packing', 2, ['wipe', 'sanitise', 'waste'], 'Food-safe sanitiser', 0],
    ['fruiting', 1, ['wipe', 'mop', 'drains'], 'Bleach 200 ppm', 2],
    ['boiling', 7, ['mop', 'waste'], '', 1],
    ['incubation', 7, ['wipe', 'mop'], 'Bleach 200 ppm', 10],
  ]
  for (const [room, every, tasks, product, last] of rooms)
    for (let back = last + Math.floor((27 - last) / every) * every; back >= last; back -= every) {
      if (room === 'fruiting' && back % 9 === 4) continue
      const deep = back % 14 === last % 14 && back > last
      await saveClean(st, null, { day: addDays(today, -back), room, tasks: (deep ? [...tasks, 'deep'] : tasks) as never, product: product || null, who: back % 2 ? 'JM' : 'AM', notes: null }, today)
    }
  // Checklists: lab and cook signed off weekly, knock day once with a skipped step, fruiting room never.
  for (const key of ['lab', 'cook', 'knock']) {
    const t = CHECKLISTS.find((c) => c.key === key)!
    for (const back of key === 'knock' ? [8] : [22, 15, 8, 1]) {
      const items = t.steps.map((x, i) => (key === 'knock' && i === 2 ? { id: x.id, state: 'skip' as const, note: 'No 70% alcohol left, used 90%' } : { id: x.id, state: 'ok' as const }))
      await signOff(st, t, items, back % 2 ? 'JM' : 'AM', null, fromFarm(addDays(today, -back), '16:30')!)
    }
  }
  // Safety: a steam burn 47 days ago (fixed), a fan that failed (fixed), and a near miss still open after 10 days.
  await saveIncident(st, null, { day: addDays(today, -47), kind: 'injury', room: 'boiling', what: 'Steam burn on the wrist opening the box door before the vent', action: 'Cooled 20 min. Vent first, then the door; gloves hang by the box now', fixed: addDays(today, -45), who: 'JM' }, today)
  await saveIncident(st, null, { day: addDays(today, -20), kind: 'equipment', room: 'fruiting', what: 'Inline exhaust fan stopped overnight, CO2 high in the morning', action: 'Fan replaced', fixed: addDays(today, -18), who: 'AM' }, today)
  await saveIncident(st, null, { day: addDays(today, -10), kind: 'near_miss', room: 'boiling', what: 'Hot cart wheel caught the door sill and the top row slid', action: null, fixed: null, who: 'JM' }, today)
  // Pests: fungus gnats in fruiting jumped last week; incubation steady; the lab traps were not counted for 12 days.
  const counts: [string, number[], number, number][] = [
    ['fruiting', [10, 12, 9, 11, 14, 30], 8, 0],
    ['incubation', [4, 3, 5, 4], 8, 3],
    ['lab', [1, 0], 4, 12],
  ]
  for (const [room, list, traps, lastBack] of counts)
    for (let i = 0; i < list.length; i++) await savePest(st, null, { day: addDays(today, -lastBack - (list.length - 1 - i) * 7), pest: 'gnat', how: 'trap', room, count: list[i], traps, action: room === 'fruiting' && i === list.length - 1 ? 'Taped the gap under the door' : null, who: 'AM', notes: null }, today)
  await savePest(st, null, { day: addDays(today, -5), pest: 'rodent', how: 'damage', room: 'outside', count: null, traps: null, action: 'Soy hull sacks moved inside on the shelf', who: 'JM', notes: 'Chewed corner on a soy hull sack' }, today)
  await saveEmergency(st, { ...DEFAULT_EMERGENCY, blanks: { firstaid: 'Lab, on the wall by the door. Extinguishers in the lab and the cook room', save: 'Culture fridge, incubation, fruiting, cold rooms', meet: 'The road gate' } })
}

/** The improvement board in every state: ideas, a change due for its check, one still running, one kept, one dropped. */
async function seedImprove(st: Store, today: string) {
  const a = (title: string, area: ImproveInput['area'], waste: ImproveInput['waste'], measure: string, opened: number, extra: Partial<ImproveInput> = {}) =>
    st.action('IMPROVEMENT WRITTEN DOWN', () => saveImprovement(st, null, { title, area, waste, measure, cause: null, change: null, opened_on: addDays(today, opened), who: 'JM', ...extra }, today))
  await a('Crates walked the long way round to the cold room', 'picking', 'transport', 'Trips from fruiting to packing per harvest: 6', -3)
  await a('Soy hull sacks bought a month ahead', 'supplies', 'inventory', 'Sacks on hand: 14 (about 5 weeks)', -12, { cause: 'Delivery minimum from the feed store' })
  const due = await a("Lion's mane lots wait in incubation past day 21", 'incubation', 'waiting', 'Lots late to move: 3', -30, { cause: 'Fruiting racks are full on Tuesday, knock day' })
  await st.action('IMPROVEMENT STARTED', () => startTrying(st, due.id, 'Move lion’s mane on Mondays, before the knock fills the racks', addDays(today, -16), addDays(today, -2), today))
  const run = await a('Pink oyster picked too late, caps flatten', 'fruiting', 'defects', 'Grade B share of pink picks: 30%', -20)
  await st.action('IMPROVEMENT STARTED', () => startTrying(st, run.id, 'Pick pink twice a day, 8 am and 4 pm', addDays(today, -6), addDays(today, 8), today))
  const kept = await a('Weighing every crate twice', 'picking', 'extra_steps', 'Minutes to weigh a harvest: 25', -60)
  await st.action('IMPROVEMENT STARTED', () => startTrying(st, kept.id, 'Tare the crates once a week and write it on the crate', addDays(today, -50), addDays(today, -36), today))
  await st.action('IMPROVEMENT KEPT', () => decideImprovement(st, kept.id, true, 'Minutes to weigh a harvest: 12. Nobody misses the second weigh.', addDays(today, -35), today))
  const drop = await a('Plates contaminated after pouring', 'lab', 'defects', 'Plates thrown out: 4 of 20', -45)
  await st.action('IMPROVEMENT STARTED', () => startTrying(st, drop.id, 'Pour with the flow hood on high', addDays(today, -40), addDays(today, -26), today))
  await st.action('IMPROVEMENT DROPPED', () => decideImprovement(st, drop.id, false, 'Plates thrown out: 4 of 22. No change; the cause is elsewhere (agar cooled too long?).', addDays(today, -25), today))
}
