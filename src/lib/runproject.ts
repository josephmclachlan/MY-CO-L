// RUN TRENDS > PROJECT: the next weeks of kilos, sales and growing profit.
// Pure functions. Covered by runproject.test.ts.
//
// Joseph's rule (6 Dec 2026): each species is projected on Catawba's real figures until the farm has
// MIN_RUNS (5) finished runs of that species of its own. From then on the farm's own averages are used,
// and Catawba's are still shown beside them. The harvest forecast on STANDING ORDERS follows the same rule
// (orders.ts OWN_MIN_LOTS), so the two screens can never disagree.
//
// What is projected:
//   LIVE LOTS      every lot now incubating or fruiting: the kilos it still owes, over its picking days.
//   PLANNED KNOCKS (switch) the crop plan knocked every week from now on, on the plan's knock day.
// Kilos x share sold x price = sales. Kilos x growing cost per kilo = cost. The difference is growing profit:
// fixed costs (rent, transport ...) are not in it, they are in PROFIT + LOSS.

import { addDays, daysBetween } from './xeno'
import type { LotRecord } from './records'
import type { Harvest } from './ledger'
import type { Sale } from './trade'
import { netOf } from './iva'
import { expectFor } from './mission'
import { OWN_MIN_LOTS, figuresFor, forecastAll, kgBetween, mondayOf, type Figures } from './orders'
import { MIN_RUNS, mean } from './runstats'
import type { Run } from './runs'

/** Weeks of sales behind the farm's own average price and share sold. GUESS. */
export const OWN_SALES_DAYS = 84
/** Day of the week the plan's blocks are knocked: 2 = Tuesday (farm week). */
export const PLAN_KNOCK_DOW = 2
export const PROJECT_WEEKS = 12

export type FigSrc = 'OWN' | 'CATAWBA' | 'NONE'

export interface SpeciesBasis {
  species: string
  /** Finished runs of this species on file, and how many are needed. */
  ownRuns: number
  need: number
  own: boolean
  fig: Figures
  /** Catawba's figures, always shown beside. */
  catKgPerBlock: number | null
  catFirstDays: number | null
  /** The farm's own averages so far, shown even before they are used. */
  ownKgPerBlock: number | null
  ownFirstDays: number | null
  lostPct: number
  lostSrc: 'OWN' | 'TARGET'
  costPerBlock: number | null
  costSrc: 'OWN' | 'PLAN' | 'NONE'
  pricePerKg: number | null
  priceSrc: 'OWN SALES' | 'PRICE BOOK' | 'NONE'
  sellPct: number
  sellSrc: 'OWN' | 'ALL'
  /** Growing cost of one kilo picked: cost per block over the kilos a knocked block gives. */
  costPerKg: number | null
}

export interface ProjectInput {
  runs: Run[]
  sales: Pick<Sale, 'sold_on' | 'species_key' | 'form' | 'kg' | 'amount_crc' | 'iva_crc' | 'pay_status'>[]
  harvests: Pick<Harvest, 'block_lot_id' | 'harvested_on' | 'kg'>[]
  /** Bags per species the crop plan knocks in the week holding this day. */
  planFor: (day: string) => { key: string; bags: number }[]
  /** COST OF GOODS' planned cost of one block of a species, ₡ (used until the farm has its own). */
  planCostPerBlock: (species: string) => number | null
  /** PRICE BOOK fresh price, ₡ per kg. */
  bookPrice: (species: string) => number | null
  /** Contamination target, % (practice defaults), used until the farm has its own loss figure. */
  lostTargetPct: number
  today: string
  weeks?: number
  includePlanned: boolean
}

export interface ProjCell {
  kg: number
  sales: number
  cost: number
}
export interface ProjWeek {
  week: string // Monday
  liveKg: number
  plannedKg: number
  kg: number
  sales: number
  cost: number
  profit: number
  bySpecies: Map<string, ProjCell>
}
export interface Projection {
  weeks: ProjWeek[]
  basis: SpeciesBasis[]
  total: { kg: number; liveKg: number; plannedKg: number; sales: number; cost: number; profit: number }
  /** Species with kilos coming but no price or no cost: their kilos are counted, their money is not. */
  noMoney: string[]
  /** Species in the plan or on the board with no yield figure at all: nothing can be projected for them. */
  noFigure: string[]
}

const clampPct = (n: number) => Math.min(100, Math.max(0, n))

/** The figures one species is projected on, and where each came from. */
export function speciesBasis(species: string, i: Pick<ProjectInput, 'runs' | 'sales' | 'harvests' | 'planCostPerBlock' | 'bookPrice' | 'lostTargetPct' | 'today'>): SpeciesBasis {
  const mine = i.runs.filter((r) => r.species === species)
  const done = mine.filter((r) => r.rec.complete && r.rec.kgPerBlock !== null)
  const own = done.length >= MIN_RUNS
  const fig = figuresFor(species, done.map((r) => r.rec))
  const ex = expectFor(species)

  // Blocks lost: every run whose growing is over (finished, spent or lost), by blocks, not by run.
  const over = mine.filter((r) => r.final)
  const knocked = over.reduce((n, r) => n + Number(r.lot.bag_count), 0)
  const lost = over.reduce((n, r) => n + r.rec.lost, 0)
  const lostOwn = own && knocked > 0
  const lostPct = clampPct(lostOwn ? (lost / knocked) * 100 : i.lostTargetPct)

  const costs = over.map((r) => r.cost?.perBlock).filter((c): c is number => c !== null && c !== undefined && Number.isFinite(c))
  const plan = i.planCostPerBlock(species)
  const costOwn = own && costs.length >= MIN_RUNS
  const costPerBlock = costOwn ? (mean(costs) as number) : plan
  const costSrc: SpeciesBasis['costSrc'] = costOwn ? 'OWN' : plan !== null ? 'PLAN' : 'NONE'

  // Price and share sold: the last OWN_SALES_DAYS days of fresh sales of this species, whether or not they name a lot.
  const from = addDays(i.today, -OWN_SALES_DAYS)
  let soldKg = 0
  let soldCrc = 0
  for (const s of i.sales) {
    if (s.species_key !== species || s.form !== 'fresh' || s.pay_status === 'written_off') continue
    if (!(s.sold_on > from && s.sold_on <= i.today)) continue
    const kg = Number(s.kg)
    if (!(kg > 0) || !Number.isFinite(Number(s.amount_crc))) continue
    const crc = netOf(s) // the price kept, IVA left out
    soldKg += kg
    soldCrc += crc
  }
  const lotIds = new Set(mine.map((r) => r.id))
  let pickedKg = 0
  for (const h of i.harvests) if (lotIds.has(h.block_lot_id) && h.harvested_on > from && h.harvested_on <= i.today && Number(h.kg) > 0) pickedKg += Number(h.kg)
  const book = i.bookPrice(species)
  const priceOwn = soldKg > 0
  const pricePerKg = priceOwn ? soldCrc / soldKg : book
  const sellOwn = own && pickedKg > 0
  const sellPct = sellOwn ? clampPct((soldKg / pickedKg) * 100) : 100

  const perKnocked = fig.kgPerBlock !== null ? fig.kgPerBlock * (1 - lostPct / 100) : null
  return {
    species,
    ownRuns: done.length,
    need: MIN_RUNS,
    own,
    fig,
    catKgPerBlock: ex.kgPerBlock,
    catFirstDays: ex.firstDays,
    ownKgPerBlock: mean(done.map((r) => r.rec.kgPerBlock as number)),
    ownFirstDays: mean(done.map((r) => r.rec.daysToFirstPick).filter((n): n is number => n !== null)),
    lostPct,
    lostSrc: lostOwn ? 'OWN' : 'TARGET',
    costPerBlock,
    costSrc,
    pricePerKg,
    priceSrc: priceOwn ? 'OWN SALES' : book !== null ? 'PRICE BOOK' : 'NONE',
    sellPct,
    sellSrc: sellOwn ? 'OWN' : 'ALL',
    costPerKg: costPerBlock !== null && perKnocked !== null && perKnocked > 0 ? costPerBlock / perKnocked : null,
  }
}

/** The plan's knock day in the week that starts on this Monday. */
export const knockDayOf = (monday: string) => addDays(monday, PLAN_KNOCK_DOW - 1)

/** Kilos of an even spread over days from..to (inclusive) that fall on days a..b (inclusive). */
export function spreadBetween(kg: number, from: string, to: string, a: string, b: string): number {
  if (!(kg > 0) || to < from) return 0
  const lo = a > from ? a : from
  const hi = b < to ? b : to
  if (hi < lo) return 0
  return (kg * (daysBetween(lo, hi) + 1)) / (daysBetween(from, to) + 1)
}

export function project(i: ProjectInput): Projection {
  const n = Math.max(1, Math.round(i.weeks ?? PROJECT_WEEKS))
  const first = mondayOf(i.today)
  const last = addDays(first, 7 * n - 1)
  const recs: LotRecord[] = i.runs.map((r) => r.rec)
  const basisBy = new Map<string, SpeciesBasis>()
  const basisOf = (sp: string) => basisBy.get(sp) ?? basisBy.set(sp, speciesBasis(sp, i)).get(sp)!

  const weeks: ProjWeek[] = []
  for (let k = 0; k < n; k++) weeks.push({ week: addDays(first, 7 * k), liveKg: 0, plannedKg: 0, kg: 0, sales: 0, cost: 0, profit: 0, bySpecies: new Map() })
  const noFigure = new Set<string>()
  const add = (w: ProjWeek, sp: string, kg: number, planned: boolean) => {
    if (!(kg > 0)) return
    const c = w.bySpecies.get(sp) ?? w.bySpecies.set(sp, { kg: 0, sales: 0, cost: 0 }).get(sp)!
    c.kg += kg
    if (planned) w.plannedKg += kg
    else w.liveKg += kg
  }

  // ---- live lots: what each still owes, from today on ----
  const fc = forecastAll(recs, i.today)
  for (const f of fc) {
    basisOf(f.species)
    if (f.flag === 'NO FIGURE') noFigure.add(f.species)
    for (const w of weeks) {
      const a = w.week > i.today ? w.week : i.today
      const b = addDays(w.week, 6)
      if (b < i.today) continue
      add(w, f.species, kgBetween(f, a, b), false)
    }
  }

  // ---- planned knocks: the crop plan, every week that has no lot on file yet ----
  if (i.includePlanned) {
    const knockWeeks = new Set(i.runs.map((r) => mondayOf(r.startDay)))
    for (let k = 0; k < n; k++) {
      const monday = addDays(first, 7 * k)
      const knock = knockDayOf(monday)
      if (knock < i.today || knockWeeks.has(monday)) continue
      for (const line of i.planFor(knock)) {
        const b = basisOf(line.key)
        if (b.fig.kgPerBlock === null) {
          if (line.bags > 0) noFigure.add(line.key)
          continue
        }
        const kg = line.bags * (1 - b.lostPct / 100) * b.fig.kgPerBlock
        const from = addDays(knock, b.fig.firstDays)
        const to = addDays(from, Math.max(1, b.fig.pickDays) - 1)
        if (from > last) continue
        for (const w of weeks) add(w, line.key, spreadBetween(kg, from, to, w.week, addDays(w.week, 6)), true)
      }
    }
  }

  // ---- money ----
  const noMoney = new Set<string>()
  for (const w of weeks) {
    for (const [sp, c] of w.bySpecies) {
      const b = basisOf(sp)
      if (b.pricePerKg === null || b.costPerKg === null) {
        noMoney.add(sp)
        w.kg += c.kg
        continue
      }
      c.sales = c.kg * (b.sellPct / 100) * b.pricePerKg
      c.cost = c.kg * b.costPerKg
      w.kg += c.kg
      w.sales += c.sales
      w.cost += c.cost
    }
    w.profit = w.sales - w.cost
  }
  const sum = (f: (w: ProjWeek) => number) => weeks.reduce((t, w) => t + f(w), 0)
  return {
    weeks,
    basis: [...basisBy.values()].sort((a, b) => a.species.localeCompare(b.species)),
    total: { kg: sum((w) => w.kg), liveKg: sum((w) => w.liveKg), plannedKg: sum((w) => w.plannedKg), sales: sum((w) => w.sales), cost: sum((w) => w.cost), profit: sum((w) => w.profit) },
    noMoney: [...noMoney].sort(),
    noFigure: [...noFigure].sort(),
  }
}

/** The two thresholds are one rule. A test holds them together. */
export const SAME_RULE = OWN_MIN_LOTS === MIN_RUNS
