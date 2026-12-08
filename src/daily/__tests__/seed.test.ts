import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { seedFarm, SEED_TODAY } from './seedFarm'

it('the mock farm builds with the app actions and exports as a backup', async () => {
  const st = await seedFarm()
  expect(st.rows('block_lots').length).toBe(65)
  expect(st.rows('harvests').length).toBeGreaterThan(60)
  expect(st.rows('sales').length).toBeGreaterThan(60)
  expect(st.rows('standing_orders').length).toBe(4)
  const json = await st.exportJson()
  expect(JSON.parse(json).tables.items.length).toBeGreaterThan(10)
  if (process.env.SEED_OUT) writeFileSync(process.env.SEED_OUT, json)
  expect(SEED_TODAY).toMatch(/^\d{4}-\d\d-\d\d$/)
})
