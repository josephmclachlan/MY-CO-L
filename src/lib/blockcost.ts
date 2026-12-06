// BLOCK COST SHEET: what one average block of the plan week costs, line by line, the way a spreadsheet lays it out.
// (Review 6 Dec 2026, after Joseph's own batch cost sheet: substrate, grow bag, spawn bags, grain or bought spawn,
// electricity, yield, sale value, net.) It adds nothing new to the cost of goods: it shows the same plan-week
// figures (src/lib/ledger.ts planWeek) one line at a time, so a missing price or a missing cost is easy to see.
//
// Pure function, covered by blockcost.test.ts.

import type { PlanLine } from '../data/spawnsources'
import type { Item, Price } from './cargo'
import { lastPrices, type Basis, type WeekCost } from './ledger'
import { lineRows, spawnNeed } from './spawnbuy'
import type { CalcSettings } from './spawncalc'
import { runLines, type SubstrateForm } from './stockplan'

export interface SheetLine {
  key: string
  label: string
  /** Amount in one block, in `unit`. null for energy, labour and wear. */
  qty: number | null
  unit: string
  /** Colones per unit. null = no price known. */
  price: number | null
  /** Colones per block. null = cannot be costed yet. */
  crc: number | null
  basis: Basis
  note: string
}

export interface BlockSheet {
  blocks: number
  lines: SheetLine[]
  /** Colones per block over the lines that have a figure. */
  total: number
  /** Labels of the lines with no price: the total leaves them out. */
  unpriced: string[]
  kgPerBlock: number
  salePerKg: number
  salePerBlock: number
  /** Colones per kg picked (total / kg per block). */
  costPerKg: number | null
  /** Sale value of a block less its cost. */
  netPerBlock: number
}

export interface SheetInput {
  /** The week's spawn lines (crop plan). */
  lines: PlanLine[]
  items: Item[]
  prices: Price[]
  /** The plan week from the ledger: cook, room, labour and wear come from it, and the kilos. */
  plan: WeekCost
  form?: SubstrateForm
  soyShare?: number
  spareMasters?: number
  settings?: CalcSettings
  salePerKg: number
}

/** Costs a block does not carry here. Shown under the sheet so nobody reads the total as the whole story. */
export const NOT_IN_SHEET = [
  'BLOCKS LOST TO CONTAMINATION: EVERY LOST BLOCK MAKES THE GOOD ONES DEARER (HAZARD LOG, MISSION CONTROL).',
  'MUSHROOMS PICKED BUT NOT SOLD (WASTE LOG). COST PER KILO SOLD IS WHAT COUNTS IN THE END.',
  'SALE PACKAGING, LABELS AND DELIVERY (FUEL, KM).',
  'WATER TREATMENT, GLOVES, ALCOHOL AND OTHER LAB SUPPLIES, UNLESS THEY ARE COUNTED IN CARGO.',
  'OVERHEADS: ACCOUNTANT, PERMITS, INSURANCE, CCSS, LOAN PAYMENTS, EQUIPMENT BOUGHT. THESE ARE ON PROFIT + LOSS AND CASH FLOW.',
]

export function blockSheet(i: SheetInput): BlockSheet {
  const blocks = i.lines.reduce((n, l) => n + Math.max(0, l.blocks), 0)
  const per = (v: number) => (blocks > 0 ? v / blocks : 0)
  const price = lastPrices(i.prices)
  const byCode = new Map(i.items.filter((x) => x.code).map((x) => [x.code as string, x]))
  const need = spawnNeed(lineRows(i.lines), i.settings)
  const out: SheetLine[] = []
  for (const l of runLines(blocks, { form: i.form, soyShare: i.soyShare, spareMasters: i.spareMasters, split: need.own, bought: { blocks: need.boughtBlocks, kg: need.boughtKg } })) {
    if (l.code === 'SPAWN') {
      const crc = need.boughtCrc
      out.push({
        key: 'SPAWN',
        label: 'BOUGHT SPAWN',
        qty: per(need.boughtKg),
        unit: 'kg',
        price: need.crcPerKg,
        crc: crc === null ? null : per(crc),
        basis: crc === null ? 'NONE' : 'ESTIMATE',
        note: `${need.bought.map((b) => `${b.label} ${b.bags} BAGS`).join(', ')} FOR ${Math.round(need.boughtBlocks)} OF ${blocks} BLOCKS, SPAWN CALCULATOR PRICES${crc === null ? ' (A LINE HAS NO PRICE)' : ''}`,
      })
      continue
    }
    const item = byCode.get(l.code)
    const p = item ? price.get(item.id) : undefined
    out.push({
      key: l.code,
      label: (item?.name ?? l.code).toUpperCase(),
      qty: per(l.qty),
      unit: l.unit,
      price: p ?? null,
      crc: p === undefined ? null : per(l.qty) * p,
      basis: p === undefined ? 'NONE' : 'ESTIMATE',
      note: p === undefined ? 'NO PRICE IN CARGO YET' : 'CARGO, LAST PRICE',
    })
  }
  const part = (key: 'cook' | 'room' | 'labour' | 'wear', label: string, none: string) => {
    const p = i.plan.all.parts[key]
    const crc = i.plan.all.blocks > 0 ? p.crc / i.plan.all.blocks : 0
    out.push({ key, label, qty: null, unit: '', price: null, crc: p.basis === 'NONE' ? null : crc, basis: p.basis, note: p.basis === 'NONE' ? none : p.notes[0] ?? '' })
  }
  part('cook', 'COOK ENERGY (STEAM RUN, GRAIN AND AGAR RUNS)', 'NO COOK PLANNED')
  part('room', 'ROOM ENERGY (AIR CONDITIONING, HUMIDITY, FANS)', 'NO BILL OR ESTIMATE')
  part('labour', 'LABOUR', 'NOT COUNTED: SWITCH LABOUR ON AND SET AN HOURLY RATE ON PRICE BOOK')
  part('wear', 'WEAR ON EQUIPMENT', 'NOT COUNTED: SET A FIGURE PER BLOCK ON PRICE BOOK')
  const total = out.reduce((n, l) => n + (l.crc ?? 0), 0)
  const kgPerBlock = i.plan.all.blocks > 0 ? i.plan.all.kg / i.plan.all.blocks : 0
  const salePerBlock = kgPerBlock * i.salePerKg
  return {
    blocks,
    lines: out,
    total,
    // Labour and wear are switches, not prices: they do not count as "unpriced".
    unpriced: out.filter((l) => l.crc === null && l.key !== 'labour' && l.key !== 'wear').map((l) => l.label),
    kgPerBlock,
    salePerKg: i.salePerKg,
    salePerBlock,
    costPerKg: kgPerBlock > 0 ? total / kgPerBlock : null,
    netPerBlock: salePerBlock - total,
  }
}
