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
import { lossLot } from '../../lib/xenoActions'
import type { BlockLot } from '../../lib/xeno'
import type { LotLoss } from '../../lib/hazard'
import type { Sale } from '../../lib/trade'
import type { Item } from '../../lib/cargo'
import { addReadings, newReading, newRun, saveRun } from '../../lib/cookActions'
import { crToMs } from '../../lib/cook'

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
  for (const [n, it] of items.slice(0, 14).entries()) {
    await receive(st, it.id, 20 + n * 5, 1500 + n * 350, n % 2 ? 'El Colono' : 'Agro Limón', null, `B${100 + n}`)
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
  return st
}
