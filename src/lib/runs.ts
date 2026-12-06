// RUN TRENDS (6 Dec 2026): every production run on one line, so data can drive the decisions.
// Pure functions: no React, no store. Screens hand in rows. Covered by runs.test.ts and runs.stress.test.ts.
//
// ONE RUN = ONE BLOCK LOT (one knock day, one species and strain, one set of blocks). It is the smallest
// thing that has its own cook, spawn, rooms, picks and sales. Runs roll up by cook run, week, month,
// species, strain, spawn source or grain mix.
//
// Where each column comes from:
//   INPUTS      the lot (MISSION CONTROL), its cook run (STEAM COOKS), its grain run (CULTURE STOCK)
//               and the new SUBSTRATE MIX LOG (hydration).
//   CONDITIONS  LIFE SUPPORT readings of the incubation room from knock day to move day, and of the
//               fruiting room from move day to the last pick; POWER CUTS that fell inside the run.
//   RESULTS     the flush log (YIELD RECORDS): losses, pins, picks, BE%.
//   MONEY       cost from COST OF GOODS; sales and waste that name the lot code (TRADE, SURPLUS + WASTE).
//
// Nothing is invented: a column with no data is blank (null), never 0.

import type { Row } from './store'
import { addDays, daysBetween, type BlockLot, type GrainRun, type Strain } from './xeno'
import { crToMs, type CookRun } from './cook'
import type { LotLoss } from './hazard'
import { PART_KEYS, mergeBasis, weekOf, type Basis, type Harvest, type Ledger, type LotCost } from './ledger'
import type { LotRecord } from './records'
import type { Sale } from './trade'
import { netOf } from './iva'
import type { WasteEntry, WasteRoute } from './money'
import type { PowerCut } from './facility'
import { isBoughtSource, sourceLabel } from './spawnbuy'
import { bandFor, lowerBound, timeInBand, valueOf, type Measure, type PlaceId, type Series, type SeriesIndex, type SensorSettings } from './sensors'

const MIN = 60000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const EPS = 1e-9

// ---------------------------------------------------------------------------------------------
// SUBSTRATE MIX LOG (hydration)
// ---------------------------------------------------------------------------------------------

export const MIX_TABLE = 'substrate_mixes'

/** How a measured moisture figure was got. */
export type MixMethod = 'oven' | 'meter'
export const MIX_METHODS: { id: MixMethod; label: string; what: string }[] = [
  { id: 'oven', label: 'OVEN-DRY', what: 'WEIGH A SAMPLE, DRY IT FULLY, WEIGH AGAIN' },
  { id: 'meter', label: 'MOISTURE METER', what: 'READ OFF A MOISTURE METER' },
]
/** The hand squeeze test. */
export type Squeeze = 'dry' | 'right' | 'wet'
export const SQUEEZES: { id: Squeeze; label: string; what: string }[] = [
  { id: 'dry', label: 'TOO DRY', what: 'NO WATER SHOWS, MIX FALLS APART' },
  { id: 'right', label: 'RIGHT', what: 'A FEW DROPS, MIX HOLDS ITS SHAPE' },
  { id: 'wet', label: 'TOO WET', what: 'WATER RUNS OUT' },
]

/** One batch of substrate mixed for a cook. */
export interface SubstrateMix extends Row {
  id: string
  mixed_on: string // yyyy-mm-dd
  /** The steam cook this mix went into. Every lot steamed in that cook gets this mix's hydration. */
  cook_run_id: string | null
  recipe: string | null
  /** Dry ingredients as weighed, kg (pellets, hulls, bran, straight from the sack). */
  dry_kg: number | null
  /** Water added, litres (1 L = 1 kg). */
  water_l: number | null
  /** Moisture measured on the finished mix, % of wet weight. Beats the figure worked out from the weights. */
  measured_pct: number | null
  method: MixMethod | null
  squeeze: Squeeze | null
  /** The supplier's batch number on the substrate sacks (pellets, hulls, bran). */
  batch_no?: string | null
  who: string | null
  notes: string | null
  created_at?: string
  updated_at?: string
}

/** The block recipe on file: 10 lb block = 4 lb dry + 6 lb water = 60% (YIELD RECORDS uses the same 4 lb). */
export const RECIPE_DEFAULT = '60:40 SAWDUST:SOY HULL'
export const TARGET_HYDRATION_PCT = 60
/** The knock checklist: block core below 32 °C, never above 38 °C. */
export const KNOCK_CORE_MAX_C = 32
export const KNOCK_CORE_NEVER_C = 38

export type HydBasis = 'MEASURED' | 'WEIGHTS' | 'MIXED' | 'NONE'

/** Moisture of one mix, % of wet weight: the measured figure if there is one, else water / (dry + water). */
export function mixHydration(m: Pick<SubstrateMix, 'dry_kg' | 'water_l' | 'measured_pct'>): { pct: number | null; basis: HydBasis; massKg: number | null } {
  const dry = m.dry_kg === null || m.dry_kg === undefined ? null : Number(m.dry_kg)
  const water = m.water_l === null || m.water_l === undefined ? null : Number(m.water_l)
  const mass = dry !== null && water !== null && dry > 0 && water >= 0 ? dry + water : null
  const measured = m.measured_pct === null || m.measured_pct === undefined ? null : Number(m.measured_pct)
  if (measured !== null && Number.isFinite(measured)) return { pct: measured, basis: 'MEASURED', massKg: mass }
  if (mass !== null && mass > 0) return { pct: ((water as number) / mass) * 100, basis: 'WEIGHTS', massKg: mass }
  return { pct: null, basis: 'NONE', massKg: mass }
}

export interface MixInput {
  mixed_on: string
  dry_kg: number | null
  water_l: number | null
  measured_pct: number | null
  method: MixMethod | null
  squeeze: Squeeze | null
}
export const MIX_LIMITS = { dryKg: 5000, waterL: 10000, pctLo: 20, pctHi: 85 }
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && addDays(s, 0) === s

/** null = fine, or the problem in plain words. */
export function checkMix(i: MixInput, today: string): string | null {
  if (!isDay(i.mixed_on)) return 'TYPE THE DAY IT WAS MIXED AS YYYY-MM-DD.'
  if (i.mixed_on > today) return 'THE MIX DAY IS IN THE FUTURE.'
  if (i.mixed_on < '2020-01-01') return 'THE MIX DAY IS TOO FAR BACK.'
  const bad = (v: number | null) => v !== null && !Number.isFinite(v)
  if (bad(i.dry_kg) || bad(i.water_l) || bad(i.measured_pct)) return 'ONE OF THE NUMBERS IS NOT A NUMBER.'
  if (i.dry_kg !== null && !(i.dry_kg > 0 && i.dry_kg <= MIX_LIMITS.dryKg)) return `DRY WEIGHT MUST BE ABOVE 0 AND AT MOST ${MIX_LIMITS.dryKg} KG.`
  if (i.water_l !== null && !(i.water_l >= 0 && i.water_l <= MIX_LIMITS.waterL)) return `WATER MUST BE 0 TO ${MIX_LIMITS.waterL} LITRES.`
  if ((i.dry_kg === null) !== (i.water_l === null)) return 'TYPE BOTH THE DRY WEIGHT AND THE WATER, OR NEITHER.'
  if (i.measured_pct !== null && !(i.measured_pct >= MIX_LIMITS.pctLo && i.measured_pct <= MIX_LIMITS.pctHi)) return `MEASURED MOISTURE MUST BE ${MIX_LIMITS.pctLo} TO ${MIX_LIMITS.pctHi}%.`
  if (i.measured_pct !== null && !i.method) return 'SAY HOW THE MOISTURE WAS MEASURED.'
  if (i.measured_pct === null && i.method) return 'TYPE THE MEASURED MOISTURE, OR CLEAR HOW IT WAS MEASURED.'
  if (i.dry_kg === null && i.measured_pct === null && !i.squeeze) return 'NOTHING TO SAVE: TYPE THE WEIGHTS, A MEASURED MOISTURE OR THE SQUEEZE TEST.'
  return null
}

/** Days before the knock day a mix with no cook run still counts for a lot (mix, steam, cool, knock). GUESS. */
export const MIX_DAYS_BEFORE_KNOCK = 2

export interface LotHydration {
  pct: number | null
  basis: HydBasis
  /** COOK RUN = the mix names the lot's cook run. BY DAY = no cook-run link: matched on the mix day. */
  link: 'COOK RUN' | 'BY DAY' | 'NONE'
  mixes: SubstrateMix[]
  squeeze: Squeeze | null
}

const NO_HYD: LotHydration = { pct: null, basis: 'NONE', link: 'NONE', mixes: [], squeeze: null }

/**
 * The hydration that belongs to a lot. First the mixes that name the lot's cook run. Failing that, mixes
 * with no cook run made on the knock day or up to MIX_DAYS_BEFORE_KNOCK days before it.
 * Several mixes: averaged by weight when every one has weights, else a plain average.
 */
export function lotHydration(lot: Pick<BlockLot, 'cook_run_id' | 'knock_date'>, mixes: SubstrateMix[]): LotHydration {
  let mine = lot.cook_run_id ? mixes.filter((m) => m.cook_run_id === lot.cook_run_id) : []
  let link: LotHydration['link'] = 'COOK RUN'
  if (!mine.length) {
    const from = addDays(lot.knock_date, -MIX_DAYS_BEFORE_KNOCK)
    mine = mixes.filter((m) => !m.cook_run_id && m.mixed_on >= from && m.mixed_on <= lot.knock_date)
    link = 'BY DAY'
  }
  if (!mine.length) return NO_HYD
  const hs = mine.map(mixHydration)
  const withPct = hs.filter((h) => h.pct !== null)
  const sq = [...new Set(mine.map((m) => m.squeeze).filter((s): s is Squeeze => !!s))]
  const squeeze = sq.length === 1 ? sq[0] : null
  if (!withPct.length) return { pct: null, basis: 'NONE', link, mixes: mine, squeeze }
  const byMass = withPct.every((h) => h.massKg !== null && h.massKg > 0)
  const totalMass = byMass ? withPct.reduce((n, h) => n + (h.massKg as number), 0) : 0
  const pct = byMass ? withPct.reduce((n, h) => n + (h.pct as number) * (h.massKg as number), 0) / totalMass : withPct.reduce((n, h) => n + (h.pct as number), 0) / withPct.length
  const basis = withPct.reduce<HydBasis>((b, h) => (b === 'NONE' ? h.basis : b === h.basis ? b : 'MIXED'), 'NONE')
  return { pct, basis, link, mixes: mine, squeeze }
}

// ---------------------------------------------------------------------------------------------
// SALES AND WASTE, SHARED OUT TO THE RUNS THEY NAME
// ---------------------------------------------------------------------------------------------

export interface LotMoney {
  /** Fresh kg sold. */
  soldKg: number
  /** Colones from fresh sales (written-off sales bring 0). */
  freshCrc: number
  /** Dried (or other form) kg sold, as weighed at sale. Not fresh kilos. */
  otherKg: number
  otherCrc: number
  /** freshCrc + otherCrc. */
  salesCrc: number
  /** US$ at each sale's own day. */
  salesUsd: number
  /** Sale value that was written off (never paid), ₡. Not in salesCrc. */
  writtenOffCrc: number
  /** Sale value still owed, ₡. Counted in salesCrc (it is expected). */
  owedCrc: number
  sales: number
  wasteKg: number
  wasteBy: Record<WasteRoute, number>
  firstSale: string | null
  lastSale: string | null
}

const emptyMoney = (): LotMoney => ({
  soldKg: 0, freshCrc: 0, otherKg: 0, otherCrc: 0, salesCrc: 0, salesUsd: 0, writtenOffCrc: 0, owedCrc: 0, sales: 0,
  wasteKg: 0, wasteBy: { unsold: 0, dried: 0, donated: 0, compost: 0, sample: 0 }, firstSale: null, lastSale: null,
})

export interface Attribution {
  byLot: Map<string, LotMoney>
  /** Sales that name no lot, or only codes that match no lot knocked on or before the sale day. */
  loose: { sales: number; crc: number; kg: number }
  /** Every sale's value, written-off ones left out. byLot salesCrc + loose.crc = this. */
  totalCrc: number
  /** Share of sales value that reached a run, %. null with no sales. */
  coveragePct: number | null
  /** Codes typed on a sale or waste line that match no lot (typing slips), newest first, at most 20. */
  unknownCodes: string[]
}

type LotLite = Pick<BlockLot, 'id' | 'lot_code' | 'knock_date'>

/**
 * A lot code is the species letter + MMDD, so the same code comes round again each year. A code on a sale
 * means the lot with that code knocked most recently on or before the sale day.
 */
export function lotForCode(byCode: Map<string, LotLite[]>, code: string, day: string): LotLite | null {
  const list = byCode.get(code.trim().toUpperCase())
  if (!list) return null
  let best: LotLite | null = null
  for (const l of list) if (l.knock_date <= day && (!best || l.knock_date > best.knock_date || (l.knock_date === best.knock_date && l.id < best.id))) best = l
  return best
}

export function indexLotCodes(lots: LotLite[]): Map<string, LotLite[]> {
  const m = new Map<string, LotLite[]>()
  for (const l of lots) {
    const k = String(l.lot_code ?? '').trim().toUpperCase()
    if (!k) continue
    const a = m.get(k)
    if (a) a.push(l)
    else m.set(k, [l])
  }
  return m
}

type SaleLite = Pick<Sale, 'id' | 'sold_on' | 'form' | 'kg' | 'amount_crc' | 'iva_crc' | 'lot_codes' | 'pay_status'>
type WasteLite = Pick<WasteEntry, 'id' | 'logged_on' | 'kg' | 'route' | 'lot_codes'>
type HarvestLite = Pick<Harvest, 'block_lot_id' | 'harvested_on' | 'kg'>

/**
 * Share every sale and every waste line out to the lots it names.
 *
 * One lot named: it gets the whole line. Several lots named: the line is split by the fresh kilos each
 * lot still had on hand that day (picked so far, less what earlier sales and waste lines already took).
 * If none of them had any on hand (the pick was logged late, say), it is split by each lot's total picks,
 * and failing that equally. Money follows the kilos. Lines are taken in date order.
 *
 * Nothing is lost or made up: the colones given to lots plus the loose colones equal every sale's value.
 */
export function attributeSales(lots: LotLite[], harvests: HarvestLite[], sales: SaleLite[], waste: WasteLite[], fxRate: (day: string) => number): Attribution {
  const byCode = indexLotCodes(lots)
  const byLot = new Map<string, LotMoney>()
  const money = (id: string) => byLot.get(id) ?? byLot.set(id, emptyMoney()).get(id)!
  // Picks per lot, oldest first, with a running total, so "picked up to a day" is a quick lookup.
  const picks = new Map<string, { day: string[]; cum: number[]; total: number }>()
  {
    const tmp = new Map<string, { d: string; kg: number }[]>()
    for (const h of harvests) {
      const kg = Number(h.kg)
      if (!Number.isFinite(kg) || !h.harvested_on) continue
      const a = tmp.get(h.block_lot_id)
      if (a) a.push({ d: h.harvested_on, kg })
      else tmp.set(h.block_lot_id, [{ d: h.harvested_on, kg }])
    }
    for (const [id, a] of tmp) {
      a.sort((x, y) => x.d.localeCompare(y.d))
      let run = 0
      const cum = a.map((x) => (run += x.kg))
      picks.set(id, { day: a.map((x) => x.d), cum, total: run })
    }
  }
  const pickedTo = (id: string, day: string) => {
    const p = picks.get(id)
    if (!p) return 0
    // Number of picks on or before the day.
    let lo = 0
    let hi = p.day.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (p.day[mid] <= day) lo = mid + 1
      else hi = mid
    }
    return lo ? p.cum[lo - 1] : 0
  }
  const taken = new Map<string, number>() // fresh kg already sold or wasted, per lot

  type Ev = { day: string; kind: 0 | 1; id: string; sale?: SaleLite; waste?: WasteLite }
  const evs: Ev[] = []
  for (const s of sales) evs.push({ day: String(s.sold_on ?? ''), kind: 0, id: s.id, sale: s })
  for (const w of waste) evs.push({ day: String(w.logged_on ?? ''), kind: 1, id: w.id, waste: w })
  // Same day: sales before waste (what did not sell is known after the sales), then by id so the order never changes.
  evs.sort((a, b) => a.day.localeCompare(b.day) || a.kind - b.kind || a.id.localeCompare(b.id))

  const loose = { sales: 0, crc: 0, kg: 0 }
  let totalCrc = 0
  const unknown = new Map<string, string>()

  const sharesFor = (codes: string[] | null | undefined, day: string): { lot: LotLite; w: number }[] => {
    const seen = new Set<string>()
    const named: LotLite[] = []
    for (const c of codes ?? []) {
      const code = String(c ?? '').trim()
      if (!code) continue
      const l = lotForCode(byCode, code, day)
      if (!l) {
        unknown.set(code.toUpperCase(), day)
        continue
      }
      if (!seen.has(l.id)) {
        seen.add(l.id)
        named.push(l)
      }
    }
    if (!named.length) return []
    if (named.length === 1) return [{ lot: named[0], w: 1 }]
    let ws = named.map((l) => Math.max(0, pickedTo(l.id, day) - (taken.get(l.id) ?? 0)))
    let sum = ws.reduce((a, b) => a + b, 0)
    if (!(sum > EPS)) {
      ws = named.map((l) => Math.max(0, picks.get(l.id)?.total ?? 0))
      sum = ws.reduce((a, b) => a + b, 0)
    }
    if (!(sum > EPS)) {
      ws = named.map(() => 1)
      sum = named.length
    }
    return named.map((l, i) => ({ lot: l, w: ws[i] / sum }))
  }

  for (const e of evs) {
    if (e.sale) {
      const s = e.sale
      const kg = Number.isFinite(Number(s.kg)) ? Number(s.kg) : 0
      // what the farm keeps: the IVA inside a sale is Hacienda's, not the run's
      const amount = netOf(s)
      const off = s.pay_status === 'written_off'
      const owed = s.pay_status === 'owed'
      const crc = off ? 0 : amount
      totalCrc += crc
      const sh = sharesFor(s.lot_codes, e.day)
      if (!sh.length) {
        loose.sales++
        loose.crc += crc
        loose.kg += kg
        continue
      }
      const fx = fxRate(e.day)
      for (const { lot, w } of sh) {
        const m = money(lot.id)
        if (s.form === 'fresh') {
          m.soldKg += kg * w
          m.freshCrc += crc * w
          taken.set(lot.id, (taken.get(lot.id) ?? 0) + kg * w)
        } else {
          m.otherKg += kg * w
          m.otherCrc += crc * w
        }
        m.salesCrc += crc * w
        if (fx > 0) m.salesUsd += (crc * w) / fx
        if (off) m.writtenOffCrc += amount * w
        if (owed) m.owedCrc += amount * w
        m.sales++
        if (!m.firstSale || e.day < m.firstSale) m.firstSale = e.day
        if (!m.lastSale || e.day > m.lastSale) m.lastSale = e.day
      }
    } else if (e.waste) {
      const x = e.waste
      const kg = Number.isFinite(Number(x.kg)) ? Number(x.kg) : 0
      for (const { lot, w } of sharesFor(x.lot_codes, e.day)) {
        const m = money(lot.id)
        m.wasteKg += kg * w
        if (x.route in m.wasteBy) m.wasteBy[x.route] += kg * w
        taken.set(lot.id, (taken.get(lot.id) ?? 0) + kg * w)
      }
    }
  }
  const given = totalCrc - loose.crc
  return {
    byLot,
    loose,
    totalCrc,
    coveragePct: totalCrc > 0 ? (given / totalCrc) * 100 : null,
    unknownCodes: [...unknown].sort((a, b) => b[1].localeCompare(a[1]) || a[0].localeCompare(b[0])).slice(0, 20).map(([c]) => c),
  }
}

// ---------------------------------------------------------------------------------------------
// ROOM CONDITIONS OVER A RUN'S DAYS
// ---------------------------------------------------------------------------------------------

export interface MeasureStat {
  /** Average over the time the readings cover (each reading stands until the next, at most HOLD_MIN). */
  mean: number | null
  min: number | null
  max: number | null
  /** Readings used. */
  n: number
  /** Minutes the readings cover. */
  knownMin: number
}

/** A reading stands for at most this long. A longer gap counts as "not known", never as good or bad. Same as LIFE SUPPORT. */
export const HOLD_MIN = 60

/** Average, low and high of one measure between two moments (ms). */
export function windowStat(s: Series | undefined, m: Measure, from: number, to: number, holdMin = HOLD_MIN): MeasureStat {
  const none: MeasureStat = { mean: null, min: null, max: null, n: 0, knownMin: 0 }
  if (!s || !(to > from)) return none
  let known = 0
  let sum = 0
  let min = Infinity
  let max = -Infinity
  let n = 0
  let plain = 0 // for a window where no reading covers any time (cannot happen with to > from, kept as a guard)
  let prev: { t: number; v: number } | null = null
  const use = (a: { t: number; v: number }, until: number) => {
    const st = Math.max(a.t, from)
    const en = Math.min(until, a.t + holdMin * MIN, to)
    if (en <= st) return
    known += en - st
    sum += a.v * (en - st)
    if (a.v < min) min = a.v
    if (a.v > max) max = a.v
    plain += a.v
    n++
  }
  // Start from the newest reading before the window that HAS this measure and is still standing (a row
  // just before the window may be a humidity-only or blank line, which must not hide the one before it).
  let i0 = lowerBound(s.t, from)
  for (let j = i0 - 1; j >= 0 && s.t[j] > from - holdMin * MIN; j--) {
    const v = valueOf(s.rows[j], m)
    if (v !== null && Number.isFinite(v)) {
      i0 = j
      break
    }
  }
  for (let i = i0; i < s.rows.length && s.t[i] < to; i++) {
    const v = valueOf(s.rows[i], m)
    if (v === null || !Number.isFinite(v)) continue
    const cur = { t: s.t[i], v }
    if (prev) use(prev, cur.t)
    prev = cur
  }
  if (prev) use(prev, to)
  if (!n) return none
  return { mean: known > 0 ? sum / known : plain / n, min, max, n, knownMin: Math.round(known / MIN) }
}

export interface RoomStat {
  place: PlaceId
  from: number
  to: number
  days: number
  temp: MeasureStat
  rh: MeasureStat
  co2: MeasureStat
  /** Hours the temperature was outside the room's alarm band (of the time the readings cover). null = no band or no readings. */
  tempOutH: number | null
  /** Share of the window the temperature readings cover, %. Low = few readings: read the averages with care. */
  coveragePct: number
}

export function roomStat(idx: SeriesIndex, place: PlaceId, from: number, to: number, st: SensorSettings): RoomStat | null {
  if (!(to > from)) return null
  const s = idx.get(place)
  const temp = windowStat(s, 'temp', from, to)
  const band = bandFor(st, place, 'temp')
  const tib = timeInBand(s, 'temp', band, from, to, HOLD_MIN)
  return {
    place,
    from,
    to,
    days: (to - from) / DAY,
    temp,
    rh: windowStat(s, 'rh', from, to),
    co2: windowStat(s, 'co2', from, to),
    tempOutH: band && tib.knownMin > 0 ? tib.outMin / 60 : null,
    coveragePct: Math.min(100, (temp.knownMin * MIN * 100) / (to - from)),
  }
}

/** Hours the grid was down between two moments (generator tests are not cuts). */
export function gridDownHours(cuts: Pick<PowerCut, 'kind' | 'down_at' | 'up_at'>[], from: number, to: number, now: number): { hours: number; cuts: number } {
  let ms = 0
  let n = 0
  for (const c of cuts) {
    if (c.kind !== 'cut') continue
    const a = Date.parse(c.down_at)
    const b = c.up_at ? Date.parse(c.up_at) : now
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue
    const o = Math.min(b, to) - Math.max(a, from)
    if (o > 0) {
      ms += o
      n++
    }
  }
  return { hours: ms / HOUR, cuts: n }
}

// ---------------------------------------------------------------------------------------------
// THE RUN
// ---------------------------------------------------------------------------------------------

/** Days after the last pick before a run's money is counted even if some kilos are neither sold nor written off. GUESS. */
export const SETTLE_DAYS = 14
/** A run with this share of its kilos (or less) unaccounted for is settled at once. GUESS. */
export const SETTLE_LEFT_PCT = 5

export interface Run {
  id: string
  code: string
  lot: BlockLot
  rec: LotRecord
  species: string
  strain: Strain | null
  cook: CookRun | null
  grain: GrainRun | null
  /** Monday of the knock week. */
  week: string
  month: string
  hyd: LotHydration
  /** First and last day of the run (knock day to the last pick, the last loss, or today while it is live). */
  startDay: string
  endDay: string
  /** The day it moved to fruiting, as logged. null = never logged. */
  moveDay: string | null
  incDays: number | null
  fruitDays: number | null
  inc: RoomStat | null
  fruit: RoomStat | null
  gridDownH: number
  cuts: number
  cost: LotCost | null
  costBasis: Basis
  money: LotMoney
  /** Kilos picked that are neither sold nor written off (cold store, or sold without naming the lot). */
  unsoldKg: number
  profit: number | null
  profitUsd: number | null
  /** The growing is over: all flushes picked, spent, or lost. Yield figures count only then. */
  final: boolean
  /** Final, and its kilos are sold or written off (or SETTLE_DAYS have passed). Money figures count only then. */
  settled: boolean
}

export interface RunInput {
  recs: LotRecord[]
  losses: LotLoss[]
  harvests: Harvest[]
  strains: Strain[]
  grainRuns: GrainRun[]
  cooks: CookRun[]
  mixes: SubstrateMix[]
  sales: Sale[]
  waste: WasteEntry[]
  readings: SeriesIndex
  sensorSettings: SensorSettings
  cuts: PowerCut[]
  ledger: Ledger | null
  /** Colones per US$ on a day. */
  fxRate: (day: string) => number
  /** Today (farm calendar) and now (ms). */
  today: string
  now: number
}

export interface RunBook {
  runs: Run[] // newest knock first
  attribution: Attribution
}

const dayStart = (day: string) => crToMs(day, '00:00')
const maxDay = (...ds: (string | null | undefined)[]) => ds.filter((d): d is string => !!d).sort().pop() ?? null

export function buildRuns(i: RunInput): RunBook {
  const lots = i.recs.map((r) => r.lot)
  const attribution = attributeSales(lots, i.harvests, i.sales, i.waste, i.fxRate)
  const strainBy = new Map(i.strains.map((s) => [s.id, s]))
  const cookBy = new Map(i.cooks.map((c) => [c.id, c]))
  const grainBy = new Map(i.grainRuns.map((g) => [g.id, g]))
  const costBy = new Map<string, LotCost>()
  for (const w of i.ledger?.weeks ?? []) for (const c of w.lots) costBy.set(c.lot.id, c)
  const lastLoss = new Map<string, string>()
  for (const l of i.losses) if (l.noted_on && !((lastLoss.get(l.block_lot_id) ?? '') >= l.noted_on)) lastLoss.set(l.block_lot_id, l.noted_on)

  const runs: Run[] = i.recs.map((rec) => {
    const lot = rec.lot
    const lastPick = rec.flushes.map((f) => f.lastPick).filter((d): d is string => !!d).sort().pop() ?? null
    const final = rec.complete || lot.status === 'lost' || lot.status === 'spent'
    const moveDay = lot.to_fruiting_on && lot.to_fruiting_on >= lot.knock_date ? lot.to_fruiting_on : null
    const endDay = final
      ? maxDay(lot.knock_date, moveDay, lastPick, lot.status === 'lost' ? lastLoss.get(lot.id) : null) ?? lot.knock_date
      : maxDay(lot.knock_date, i.today) ?? lot.knock_date
    const t0 = dayStart(lot.knock_date)
    // The end day counts in full, but never past now.
    const t1 = Math.min(dayStart(addDays(endDay, 1)), Math.max(i.now, t0))
    const tMove = moveDay ? Math.min(Math.max(dayStart(moveDay), t0), t1) : null

    let inc: RoomStat | null = null
    let fruit: RoomStat | null = null
    let incDays: number | null = null
    let fruitDays: number | null = null
    if (tMove !== null) {
      incDays = daysBetween(lot.knock_date, moveDay as string)
      fruitDays = Math.max(0, daysBetween(moveDay as string, endDay))
      inc = roomStat(i.readings, 'incubation', t0, tMove, i.sensorSettings)
      fruit = roomStat(i.readings, 'fruiting', tMove, t1, i.sensorSettings)
    } else if (lot.status === 'incubating' || lot.status === 'lost') {
      // Never moved: the whole run so far was incubation.
      incDays = Math.max(0, daysBetween(lot.knock_date, endDay))
      inc = roomStat(i.readings, 'incubation', t0, t1, i.sensorSettings)
    }
    // else: it fruited but the move day was never logged. The two rooms cannot be told apart, so both stay blank.

    const grid = gridDownHours(i.cuts, t0, t1, i.now)
    const cost = costBy.get(lot.id) ?? null
    const costBasis = cost ? PART_KEYS.reduce<Basis>((b, k) => mergeBasis(b, cost.parts[k].basis), 'NONE') : 'NONE'
    const money = attribution.byLot.get(lot.id) ?? emptyMoney()
    const unsoldKg = Math.max(0, rec.kg - money.soldKg - money.wasteKg)
    const sinceLast = lastPick ? daysBetween(lastPick, i.today) : null
    const settled = final && (rec.kg <= EPS || unsoldKg <= (rec.kg * SETTLE_LEFT_PCT) / 100 + EPS || (sinceLast !== null && sinceLast >= SETTLE_DAYS))
    return {
      id: lot.id,
      code: lot.lot_code,
      lot,
      rec,
      species: lot.species_key,
      strain: lot.strain_id ? strainBy.get(lot.strain_id) ?? null : null,
      cook: lot.cook_run_id ? cookBy.get(lot.cook_run_id) ?? null : null,
      grain: lot.grain_run_id ? grainBy.get(lot.grain_run_id) ?? null : null,
      week: weekOf(lot.knock_date),
      month: lot.knock_date.slice(0, 7),
      hyd: lotHydration(lot, i.mixes),
      startDay: lot.knock_date,
      endDay,
      moveDay,
      incDays,
      fruitDays,
      inc,
      fruit,
      gridDownH: grid.hours,
      cuts: grid.cuts,
      cost,
      costBasis,
      money,
      unsoldKg,
      profit: cost ? money.salesCrc - cost.total : null,
      profitUsd: cost ? money.salesUsd - cost.usd : null,
      final,
      settled,
    }
  })
  runs.sort((a, b) => b.startDay.localeCompare(a.startDay) || a.code.localeCompare(b.code) || a.id.localeCompare(b.id))
  return { runs, attribution }
}

// ---------------------------------------------------------------------------------------------
// THE COLUMNS (every number a run has) AND THE WAYS TO GROUP RUNS
// ---------------------------------------------------------------------------------------------

export type VarGroup = 'INPUTS' | 'CONDITIONS' | 'RESULTS' | 'MONEY'
export const VAR_GROUPS: VarGroup[] = ['INPUTS', 'CONDITIONS', 'RESULTS', 'MONEY']

/** When a column's figure can be trusted: any time, once the growing is over, or once the money is in. */
export type VarWhen = 'any' | 'final' | 'settled'

export interface RunVar {
  id: string
  /** Full name. */
  label: string
  /** Column head, 8 characters or fewer. */
  short: string
  group: VarGroup
  unit: string
  dp: number
  /** Width of a band when runs are grouped by this number (COMPARE). */
  step: number
  when: VarWhen
  /** Colones: shown with ₡ and thousands. */
  crc?: boolean
  /** Which way is good, for the words on screen. */
  good?: 'high' | 'low'
  raw: (r: Run) => number | null
}

const fin = (v: number | null | undefined): number | null => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v))
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null)

export const RUN_VARS: RunVar[] = [
  // ---- INPUTS ----
  { id: 'blocks', label: 'BLOCKS KNOCKED', short: 'BLOCKS', group: 'INPUTS', unit: '', dp: 0, step: 10, when: 'any', raw: (r) => fin(r.lot.bag_count) },
  { id: 'hydration', label: 'SUBSTRATE HYDRATION', short: 'HYDR%', group: 'INPUTS', unit: '%', dp: 1, step: 2, when: 'any', raw: (r) => fin(r.hyd.pct) },
  { id: 'cookMax', label: 'COOK MAX TEMPERATURE', short: 'MAX F', group: 'INPUTS', unit: '°F', dp: 0, step: 2, when: 'any', raw: (r) => fin(r.cook?.max_temp_f) },
  { id: 'hold190', label: 'COOK MINUTES AT 190 °F OR MORE', short: 'M190', group: 'INPUTS', unit: 'MIN', dp: 0, step: 60, when: 'any', raw: (r) => fin(r.cook?.hold_min_190f) },
  { id: 'hold200', label: 'COOK MINUTES AT 200 °F OR MORE', short: 'M200', group: 'INPUTS', unit: 'MIN', dp: 0, step: 60, when: 'any', raw: (r) => fin(r.cook?.hold_min_200f) },
  { id: 'comeUp', label: 'COOK COME-UP TIME', short: 'COMEUP', group: 'INPUTS', unit: 'MIN', dp: 0, step: 30, when: 'any', raw: (r) => fin(r.cook?.come_up_minutes) },
  { id: 'fValue', label: 'COOK F-VALUE', short: 'F-VAL', group: 'INPUTS', unit: '', dp: 1, step: 5, when: 'any', raw: (r) => fin(r.cook?.f_value) },
  { id: 'knockCore', label: 'BLOCK CORE TEMPERATURE AT THE KNOCK', short: 'CORE C', group: 'INPUTS', unit: '°C', dp: 1, step: 2, when: 'any', raw: (r) => fin(r.lot.knock_core_c) },
  { id: 'soakH', label: 'GRAIN SOAK HOURS (OWN SPAWN)', short: 'SOAK H', group: 'INPUTS', unit: 'H', dp: 1, step: 4, when: 'any', raw: (r) => fin(r.grain?.soak_hours) },
  { id: 'simmerMin', label: 'GRAIN SIMMER MINUTES (OWN SPAWN)', short: 'SIMMER', group: 'INPUTS', unit: 'MIN', dp: 0, step: 5, when: 'any', raw: (r) => fin(r.grain?.simmer_min) },
  // ---- CONDITIONS ----
  { id: 'incDays', label: 'DAYS IN INCUBATION', short: 'INC D', group: 'CONDITIONS', unit: 'D', dp: 0, step: 2, when: 'any', raw: (r) => (r.moveDay ? fin(r.incDays) : null) },
  { id: 'incTemp', label: 'INCUBATION ROOM AVERAGE TEMPERATURE', short: 'INC C', group: 'CONDITIONS', unit: '°C', dp: 1, step: 1, when: 'any', raw: (r) => fin(r.inc?.temp.mean) },
  { id: 'incTempMax', label: 'INCUBATION ROOM HIGHEST TEMPERATURE', short: 'INC HI', group: 'CONDITIONS', unit: '°C', dp: 1, step: 1, when: 'any', raw: (r) => fin(r.inc?.temp.max) },
  { id: 'incCo2', label: 'INCUBATION ROOM AVERAGE CO2', short: 'INC CO2', group: 'CONDITIONS', unit: 'PPM', dp: 0, step: 500, when: 'any', raw: (r) => fin(r.inc?.co2.mean) },
  { id: 'incOutH', label: 'INCUBATION HOURS OUTSIDE THE TEMPERATURE BAND', short: 'INC OUT', group: 'CONDITIONS', unit: 'H', dp: 1, step: 6, when: 'any', good: 'low', raw: (r) => fin(r.inc?.tempOutH) },
  { id: 'fruitDays', label: 'DAYS IN FRUITING', short: 'FRU D', group: 'CONDITIONS', unit: 'D', dp: 0, step: 2, when: 'final', raw: (r) => fin(r.fruitDays) },
  { id: 'fruitTemp', label: 'FRUITING ROOM AVERAGE TEMPERATURE', short: 'FRU C', group: 'CONDITIONS', unit: '°C', dp: 1, step: 1, when: 'final', raw: (r) => fin(r.fruit?.temp.mean) },
  { id: 'fruitTempMax', label: 'FRUITING ROOM HIGHEST TEMPERATURE', short: 'FRU HI', group: 'CONDITIONS', unit: '°C', dp: 1, step: 1, when: 'final', raw: (r) => fin(r.fruit?.temp.max) },
  { id: 'fruitRh', label: 'FRUITING ROOM AVERAGE HUMIDITY', short: 'FRU RH', group: 'CONDITIONS', unit: '%', dp: 0, step: 2, when: 'final', raw: (r) => fin(r.fruit?.rh.mean) },
  { id: 'fruitRhMin', label: 'FRUITING ROOM LOWEST HUMIDITY', short: 'RH LOW', group: 'CONDITIONS', unit: '%', dp: 0, step: 5, when: 'final', raw: (r) => fin(r.fruit?.rh.min) },
  { id: 'fruitCo2', label: 'FRUITING ROOM AVERAGE CO2', short: 'FRU CO2', group: 'CONDITIONS', unit: 'PPM', dp: 0, step: 200, when: 'final', raw: (r) => fin(r.fruit?.co2.mean) },
  { id: 'fruitOutH', label: 'FRUITING HOURS OUTSIDE THE TEMPERATURE BAND', short: 'FRU OUT', group: 'CONDITIONS', unit: 'H', dp: 1, step: 6, when: 'final', good: 'low', raw: (r) => fin(r.fruit?.tempOutH) },
  { id: 'gridDownH', label: 'HOURS WITHOUT GRID POWER DURING THE RUN', short: 'NO PWR', group: 'CONDITIONS', unit: 'H', dp: 1, step: 4, when: 'final', good: 'low', raw: (r) => fin(r.gridDownH) },
  // ---- RESULTS ----
  { id: 'contam', label: 'BLOCKS LOST', short: 'LOST%', group: 'RESULTS', unit: '%', dp: 1, step: 5, when: 'final', good: 'low', raw: (r) => fin(r.rec.contamPct) },
  { id: 'daysToPin', label: 'DAYS FROM KNOCK TO FIRST PINS', short: 'D-PIN', group: 'RESULTS', unit: 'D', dp: 0, step: 2, when: 'any', good: 'low', raw: (r) => fin(r.rec.daysToPin) },
  { id: 'daysToPick', label: 'DAYS FROM KNOCK TO FIRST PICK', short: 'D-PICK', group: 'RESULTS', unit: 'D', dp: 0, step: 2, when: 'any', good: 'low', raw: (r) => fin(r.rec.daysToFirstPick) },
  { id: 'kg', label: 'FRESH KG PICKED', short: 'KG', group: 'RESULTS', unit: 'KG', dp: 1, step: 5, when: 'final', good: 'high', raw: (r) => (r.rec.kg > 0 || r.lot.status === 'lost' ? r.rec.kg : null) },
  { id: 'kgPerBlock', label: 'KG PER BLOCK', short: 'KG/BLK', group: 'RESULTS', unit: 'KG', dp: 2, step: 0.1, when: 'final', good: 'high', raw: (r) => fin(r.rec.kgPerBlock) },
  { id: 'be', label: 'BIOLOGICAL EFFICIENCY', short: 'BE%', group: 'RESULTS', unit: '%', dp: 1, step: 10, when: 'final', good: 'high', raw: (r) => fin(r.rec.be) },
  { id: 'vsCatawba', label: 'BE AGAINST CATAWBA', short: 'VS CAT', group: 'RESULTS', unit: '%', dp: 0, step: 10, when: 'final', good: 'high', raw: (r) => fin(r.rec.vsExpectedPct) },
  // ---- MONEY ----
  { id: 'cost', label: 'GROWING COST', short: 'COST', group: 'MONEY', unit: '₡', dp: 0, step: 10000, when: 'final', crc: true, good: 'low', raw: (r) => fin(r.cost?.total) },
  { id: 'costPerBlock', label: 'GROWING COST PER BLOCK', short: '₡/BLK', group: 'MONEY', unit: '₡', dp: 0, step: 500, when: 'final', crc: true, good: 'low', raw: (r) => fin(r.cost?.perBlock) },
  { id: 'costPerKg', label: 'GROWING COST PER KG PICKED', short: 'COST/KG', group: 'MONEY', unit: '₡', dp: 0, step: 500, when: 'final', crc: true, good: 'low', raw: (r) => (r.cost && r.rec.kg > 0 ? r.cost.total / r.rec.kg : null) },
  { id: 'sales', label: 'SALES', short: 'SALES', group: 'MONEY', unit: '₡', dp: 0, step: 10000, when: 'settled', crc: true, good: 'high', raw: (r) => r.money.salesCrc },
  { id: 'pricePerKg', label: 'AVERAGE FRESH PRICE PER KG', short: '₡/KG', group: 'MONEY', unit: '₡', dp: 0, step: 500, when: 'settled', crc: true, good: 'high', raw: (r) => (r.money.soldKg > 0 ? r.money.freshCrc / r.money.soldKg : null) },
  { id: 'soldPct', label: 'SHARE OF THE PICK SOLD FRESH', short: 'SOLD%', group: 'MONEY', unit: '%', dp: 0, step: 10, when: 'settled', good: 'high', raw: (r) => share(r.money.soldKg, r.rec.kg) },
  { id: 'wasteKg', label: 'KG NOT SOLD FRESH (UNSOLD, DRIED, DONATED, COMPOSTED)', short: 'WASTE', group: 'MONEY', unit: 'KG', dp: 1, step: 1, when: 'settled', good: 'low', raw: (r) => r.money.wasteKg - r.money.wasteBy.sample },
  { id: 'sampleKg', label: 'KG GIVEN AS SAMPLES TO WIN A BUYER', short: 'SAMPLES', group: 'MONEY', unit: 'KG', dp: 1, step: 1, when: 'settled', raw: (r) => r.money.wasteBy.sample },
  { id: 'profit', label: 'RUN PROFIT (SALES LESS GROWING COST)', short: 'PROFIT', group: 'MONEY', unit: '₡', dp: 0, step: 10000, when: 'settled', crc: true, good: 'high', raw: (r) => fin(r.profit) },
  { id: 'profitPerBlock', label: 'RUN PROFIT PER BLOCK KNOCKED', short: 'PFT/BLK', group: 'MONEY', unit: '₡', dp: 0, step: 500, when: 'settled', crc: true, good: 'high', raw: (r) => (r.profit !== null && r.lot.bag_count > 0 ? r.profit / r.lot.bag_count : null) },
  { id: 'margin', label: 'RUN MARGIN (PROFIT AS A SHARE OF SALES)', short: 'MARGIN', group: 'MONEY', unit: '%', dp: 0, step: 10, when: 'settled', good: 'high', raw: (r) => (r.profit !== null && r.money.salesCrc > 0 ? (r.profit / r.money.salesCrc) * 100 : null) },
]
export const RUN_VAR = new Map(RUN_VARS.map((v) => [v.id, v]))

/** A column's value for a run, blank (null) until the run is far enough along for the figure to mean something. */
export function runValue(r: Run, v: RunVar): number | null {
  if (v.when === 'final' && !r.final) return null
  if (v.when === 'settled' && !r.settled) return null
  const x = v.raw(r)
  return x === null || !Number.isFinite(x) ? null : x
}

/** A column's value while the run is still going (the RUN SHEET shows it dim, marked SO FAR). */
export const runValueSoFar = (r: Run, v: RunVar): number | null => {
  const x = v.raw(r)
  return x === null || !Number.isFinite(x) ? null : x
}

export function fmtVar(v: RunVar, x: number | null): string {
  if (x === null) return '-'
  if (v.crc) return `${x < 0 ? '-' : ''}₡${Math.abs(Math.round(x)).toLocaleString('en-US')}`
  return x.toFixed(v.dp)
}

export interface RunDim {
  id: string
  label: string
  get: (r: Run) => string | null
}

const up = (s: unknown): string | null => {
  const t = typeof s === 'string' ? s.trim().toUpperCase() : ''
  return t || null
}

export const RUN_DIMS: RunDim[] = [
  { id: 'species', label: 'SPECIES', get: (r) => r.species || null },
  { id: 'strain', label: 'STRAIN', get: (r) => up(r.strain?.code) },
  { id: 'spawn', label: 'SPAWN SOURCE', get: (r) => sourceLabel(r.lot.spawn_source) ?? up(r.lot.spawn_source) },
  { id: 'spawnKind', label: 'SPAWN BOUGHT OR OWN', get: (r) => (r.lot.spawn_source ? (isBoughtSource(r.lot.spawn_source) ? 'BOUGHT' : 'OWN') : null) },
  { id: 'grain', label: 'GRAIN MIX', get: (r) => up(r.grain?.grain_mix) },
  { id: 'cook', label: 'COOK RUN', get: (r) => (r.cook ? `${(r.cook.started_at ?? '').slice(0, 10) || 'NO DAY'} ${(r.cook.unit_label ?? r.cook.kind).toUpperCase()}` : null) },
  { id: 'squeeze', label: 'SQUEEZE TEST', get: (r) => up(r.hyd.squeeze) },
  { id: 'subBatch', label: 'SUBSTRATE BATCH NUMBER', get: (r) => up([...new Set(r.hyd.mixes.map((m) => up(m.batch_no)).filter(Boolean))].join(' + ')) },
  { id: 'bagBatch', label: 'GROW BAG BATCH NUMBER', get: (r) => up(r.lot.bag_batch) },
  { id: 'grainBatch', label: 'GRAIN BATCH NUMBER', get: (r) => up(r.grain?.grain_batch) },
  { id: 'worker', label: 'WHO KNOCKED', get: (r) => up(r.lot.knocked_by) },
  { id: 'month', label: 'KNOCK MONTH', get: (r) => r.month },
  { id: 'week', label: 'KNOCK WEEK', get: (r) => r.week },
]
export const RUN_DIM = new Map(RUN_DIMS.map((d) => [d.id, d]))

// ---------------------------------------------------------------------------------------------
// EXPORT
// ---------------------------------------------------------------------------------------------

/** The run sheet as plain records, one per run, every column: for the CSV file and the backup ZIP. */
export function runSheetRows(runs: Run[], speciesName: (k: string) => string = (k) => k.toUpperCase()): Record<string, unknown>[] {
  return runs.map((r) => {
    const o: Record<string, unknown> = {
      lot_code: r.code,
      knock_date: r.startDay,
      end_date: r.endDay,
      species: speciesName(r.species),
      status: r.lot.status,
      growing_over: r.final,
      money_settled: r.settled,
    }
    for (const d of RUN_DIMS) if (d.id !== 'species') o[d.id] = d.get(r) ?? ''
    o.hydration_basis = r.hyd.basis === 'NONE' ? '' : `${r.hyd.basis} / ${r.hyd.link}`
    o.cost_basis = r.costBasis === 'NONE' ? '' : r.costBasis
    // Every figure as it stands today. growing_over and money_settled say which ones are final.
    for (const v of RUN_VARS) {
      const x = runValueSoFar(r, v)
      o[v.id] = x === null ? '' : Math.round(x * 1000) / 1000
    }
    o.sales_usd = Math.round(r.money.salesUsd * 100) / 100
    o.cost_usd = r.cost ? Math.round(r.cost.usd * 100) / 100 : ''
    o.unsold_kg = Math.round(r.unsoldKg * 1000) / 1000
    return o
  })
}

/** What the app assumed without a source in Joseph's files. Shown on the GUESSES tab and in the PR. */
export const RUN_GUESSES = [
  'ONE RUN = ONE BLOCK LOT. COOK RUNS, WEEKS AND MONTHS ARE GROUPS OF RUNS.',
  `HYDRATION FROM WEIGHTS = WATER / (DRY + WATER). THE DRY WEIGHT IS AS WEIGHED FROM THE SACK, SO THE TRUE FIGURE IS A LITTLE HIGHER (PELLETS AND HULLS HOLD SOME WATER). A MEASURED FIGURE ALWAYS WINS.`,
  `A MIX WITH NO COOK RUN COUNTS FOR LOTS KNOCKED THAT DAY OR UP TO ${MIX_DAYS_BEFORE_KNOCK} DAYS LATER.`,
  'A LOT CODE ON A SALE MEANS THE LOT WITH THAT CODE KNOCKED MOST RECENTLY BEFORE THE SALE (CODES REPEAT EACH YEAR).',
  'A SALE THAT NAMES SEVERAL LOTS IS SPLIT BY THE FRESH KG EACH LOT STILL HAD ON HAND THAT DAY. A SALE THAT NAMES NO LOT IS IN NO RUN.',
  'A SALE STILL OWED COUNTS AS SALES. A WRITTEN-OFF SALE COUNTS AS 0.',
  `ROOM AVERAGES: EACH READING STANDS UNTIL THE NEXT, AT MOST ${HOLD_MIN} MINUTES. LONGER GAPS ARE LEFT OUT.`,
  'INCUBATION = KNOCK DAY TO THE LOGGED MOVE DAY. FRUITING = MOVE DAY TO THE LAST PICK. NO MOVE DAY LOGGED = ROOM COLUMNS STAY BLANK.',
  `A RUN'S MONEY COUNTS ONCE ${100 - SETTLE_LEFT_PCT}% OF ITS KG IS SOLD OR WRITTEN OFF, OR ${SETTLE_DAYS} DAYS AFTER ITS LAST PICK.`,
  'RUN PROFIT = SALES LESS GROWING COST (SUPPLIES, COOK AND ROOM POWER, LABOUR). RENT, TRANSPORT AND OTHER FIXED COSTS ARE IN PROFIT + LOSS, NOT HERE.',
  `CORE TEMPERATURE AT THE KNOCK: THE CHECKLIST SAYS BELOW ${KNOCK_CORE_MAX_C} °C, NEVER ABOVE ${KNOCK_CORE_NEVER_C} °C. THE RUN CARD MARKS A LOT OVER ${KNOCK_CORE_MAX_C} °C.`,
  'BATCH NUMBERS ARE TYPED AS PRINTED ON THE SACK OR BOX. THEY ARE FOR COMPARING RUNS, NOT LINKED TO A CARGO DELIVERY.',
  'A LINK BETWEEN TWO COLUMNS IS SHOWN AS LIKELY ONLY WHEN CHANCE ALONE WOULD GIVE IT LESS THAN 1 TIME IN 20, AND NEVER WITH FEWER THAN 5 RUNS. A LINK IS NOT PROOF OF CAUSE.',
]
