// Spawn split calculator: splits a cart load across spawn lines and works out the spawn order,
// cost, cart levels and the expected harvest. Pure functions; the screen is in Sequence.tsx.
//
// Facts (thread "Calculate spawn orders for test batch", 3 Dec 2026):
// - 10 lb pasteurized blocks. One 500 g FungusLab bag = 3 blocks (167 g a block, about 3.7% of
//   the 10 lb wet block). The blocks per bag is editable (e.g. 4).
// - Whole bags only: each line a multiple of the blocks per bag, so no spawn is left over.
// - Steam cart: 25 blocks a level x 6 levels = 150 (Joseph, 21 Nov 2026).
// - Harvest: Catawba's real lb per block, sold at 13,000 colones a kg (Joseph, 6 Nov 2026).

import { BAG_G, IVA, OWN_G_PER_BLOCK, SOURCES, SUPPLIERS, type PlanLine, type SupplierId, sourceById, supplierById } from '../data/spawnsources'

export const LB_TO_KG = 0.45359237
export const BLOCK_WET_G = 10 * 453.59237
export const CART_PER_LEVEL = 25
export const CART_LEVELS = 6
export const CART_BLOCKS = CART_PER_LEVEL * CART_LEVELS // 150
export const DEFAULT_BLOCKS_PER_BAG = 3
export const SALE_PER_KG = 13000
/** Cart loads Joseph asked for (3 Dec 2026), plus the standard 130. */
export const PRESETS = [30, 60, 130, 132, 150]

export interface CalcSettings {
  blocksPerBag: number
  /** Keep every line a whole number of bags when the load changes. */
  snap: boolean
  salePerKg: number
  /** Price per kg typed by Joseph, by source id. Overrides the catalogue price. */
  prices: Record<string, number | null>
}
export const DEFAULT_SETTINGS: CalcSettings = { blocksPerBag: DEFAULT_BLOCKS_PER_BAG, snap: true, salePerKg: SALE_PER_KG, prices: {} }

export const clampBpb = (n: number) => Math.min(12, Math.max(1, Math.floor(Number(n) || DEFAULT_BLOCKS_PER_BAG)))
export const total = (lines: PlanLine[]) => lines.reduce((n, l) => n + l.blocks, 0)
/** The step the +/- buttons use: one bag's worth of blocks when snapping, else one block. */
export const stepOf = (s: Pick<CalcSettings, 'blocksPerBag' | 'snap'>) => (s.snap ? clampBpb(s.blocksPerBag) : 1)

/** Nearest load that is a whole number of bags (ties go up). */
export function snapLoad(load: number, bpb: number): number {
  const n = Math.max(0, Math.floor(load))
  const b = clampBpb(bpb)
  return Math.round(n / b) * b
}

/**
 * Split `load` blocks across the lines by their weights. Largest remainder, in whole bags when `snap`.
 * Lines with the same weight stay equal: if the leftover cannot go to all of them it goes to the next
 * line instead (60 blocks gives 12/12/24/6/6, not 12/12/21/9/6).
 * With `snap` the load itself is rounded to whole bags first.
 */
export function rescale(lines: PlanLine[], load: number, bpb: number, snap: boolean): PlanLine[] {
  if (!lines.length) return []
  const unit = snap ? clampBpb(bpb) : 1
  const units = Math.round(Math.max(0, Math.floor(load)) / unit)
  let ws = lines.map((l) => (Number.isFinite(l.weight) && l.weight > 0 ? l.weight : 0))
  if (ws.every((w) => w === 0)) ws = lines.map(() => 1)
  const sum = ws.reduce((a, b) => a + b, 0)
  const raw = ws.map((w) => (w / sum) * units)
  const out = raw.map((r) => Math.floor(r + 1e-9))
  let rest = units - out.reduce((a, b) => a + b, 0)
  const frac = raw.map((r, i) => r - out[i])
  const order = lines.map((_, i) => i).filter((i) => frac[i] > 1e-9).sort((a, b) => frac[b] - frac[a] || ws[b] - ws[a] || a - b)
  const done = new Set<number>()
  for (const i of order) {
    if (rest <= 0) break
    if (done.has(i)) continue
    const group = order.filter((j) => !done.has(j) && Math.abs(frac[j] - frac[i]) < 1e-9 && Math.abs(ws[j] - ws[i]) < 1e-9)
    group.forEach((j) => done.add(j))
    if (group.length <= rest) {
      group.forEach((j) => out[j]++)
      rest -= group.length
    }
  }
  for (const i of order) {
    if (rest <= 0) break
    if (out[i] < Math.ceil(raw[i])) {
      out[i]++
      rest--
    }
  }
  return lines.map((l, i) => ({ ...l, blocks: out[i] * unit }))
}

/** Lines after Joseph types or steps one count: the new counts become the shares for later load changes. */
export function setBlocks(lines: PlanLine[], id: string, blocks: number): PlanLine[] {
  const b = Math.max(0, Math.min(9999, Math.floor(Number(blocks) || 0)))
  return lines.map((l) => (l.id === id ? { ...l, blocks: b, weight: b } : { ...l, weight: l.blocks }))
}

/** Round every line to its nearest whole bag (a line with any blocks keeps at least one bag). */
export function snapLines(lines: PlanLine[], bpb: number): PlanLine[] {
  const b = clampBpb(bpb)
  return lines.map((l) => {
    const n = l.blocks <= 0 ? 0 : Math.max(b, Math.round(l.blocks / b) * b)
    return { ...l, blocks: n, weight: n }
  })
}

export function addLine(lines: PlanLine[], source: string, blocks: number): PlanLine[] {
  if (!sourceById(source)) return lines
  let k = 1
  while (lines.some((l) => l.id === `${source}-${k}`)) k++
  const b = Math.max(0, Math.floor(blocks))
  return [...lines.map((l) => ({ ...l, weight: l.blocks })), { id: `${source}-${k}`, source, blocks: b, weight: b }]
}
export const removeLine = (lines: PlanLine[], id: string): PlanLine[] => lines.filter((l) => l.id !== id).map((l) => ({ ...l, weight: l.blocks }))
export const changeSource = (lines: PlanLine[], id: string, source: string): PlanLine[] => (sourceById(source) ? lines.map((l) => (l.id === id ? { ...l, source } : l)) : lines)

// ---------- the numbers ----------

export interface LineCalc {
  line: PlanLine
  label: string
  species: string
  supplier: SupplierId
  /** Spawn made here: nothing to order and no price; its grain and bags are in CARGO. */
  own: boolean
  gPerBlock: number
  spawnG: number
  bags: number
  orderKg: number
  /** Blocks' worth of spawn left in the last bag. */
  spareBlocks: number
  perKg: number | null
  /** Colones incl. IVA for FungusLab; null when the price is not known. */
  cost: number | null
  lbPerBlock: number | null
  harvestKg: number | null
  sales: number | null
}

export function priceOf(source: string, s: CalcSettings): number | null {
  const typed = s.prices[source]
  if (typed != null && Number.isFinite(typed) && typed >= 0) return typed
  return sourceById(source)?.perKg ?? null
}

export function lineCalc(line: PlanLine, s: CalcSettings, lbPerBlock: (species: string) => number | null): LineCalc {
  const src = sourceById(line.source) ?? SOURCES[0]
  const sup = supplierById(src.supplier)
  const bpb = clampBpb(s.blocksPerBag)
  const own = src.supplier === 'own'
  const gPerBlock = own ? OWN_G_PER_BLOCK : BAG_G / bpb
  const bags = own ? 0 : Math.ceil(line.blocks / bpb)
  const orderKg = (bags * BAG_G) / 1000
  const perKg = own ? null : priceOf(line.source, s)
  const lb = lbPerBlock(src.species)
  const harvestKg = lb == null ? null : line.blocks * lb * LB_TO_KG
  return {
    line,
    label: src.label,
    species: src.species,
    supplier: src.supplier,
    own,
    gPerBlock,
    spawnG: line.blocks * gPerBlock,
    bags,
    orderKg,
    spareBlocks: own ? 0 : bags * bpb - line.blocks,
    perKg,
    // Own spawn costs grain and bags, which CARGO counts: nothing is added here, and it is not a missing price.
    cost: own ? 0 : perKg == null ? null : Math.round(orderKg * perKg * (sup.delivered ? 1 : 1 + IVA)),
    lbPerBlock: lb,
    harvestKg,
    sales: harvestKg == null ? null : Math.round(harvestKg * s.salePerKg),
  }
}

export interface SupplierCalc {
  supplier: SupplierId
  name: string
  sells: 'bags' | 'kg'
  cadence: string
  lines: LineCalc[]
  blocks: number
  bags: number
  orderKg: number
  cost: number
  /** True when a line has no price, so `cost` is only part of it. */
  missingPrice: boolean
  /** For a supplier ordered every 2 weeks: kg for one order covering that many knocks of this split. */
  perOrderKg: number
  orderWeeks: number
}

export interface CartCalc {
  carts: number
  levels: number
  rest: number
  text: string
  over: boolean
}

export function cartOf(blocks: number): CartCalc {
  const n = Math.max(0, Math.floor(blocks))
  const carts = Math.max(1, Math.ceil(n / CART_BLOCKS))
  const inLast = n - (carts - 1) * CART_BLOCKS
  const levels = Math.floor(inLast / CART_PER_LEVEL)
  const rest = inLast % CART_PER_LEVEL
  const one = levels === CART_LEVELS ? `${CART_LEVELS} FULL LEVELS` : `${levels} LEVEL${levels === 1 ? '' : 'S'}${rest ? ` + ${rest}` : ''}`
  const text = carts > 1 ? `${carts} STEAM RUNS: ${carts - 1} FULL CART${carts > 2 ? 'S' : ''} + ${one}` : one
  return { carts, levels, rest, text, over: n > CART_BLOCKS }
}

export interface Calc {
  lines: LineCalc[]
  suppliers: SupplierCalc[]
  blocks: number
  spawnKg: number
  orderKg: number
  cost: number
  missingPrice: boolean
  /** Bought spawn over ALL blocks (own-spawn blocks add no spawn cost here). */
  costPerBlock: number | null
  /** Blocks on spawn made here. */
  ownBlocks: number
  harvestKg: number
  sales: number
  missingYield: string[]
  cart: CartCalc
  gPerBlock: number
  pctOfBlock: number
  spareBlocks: number
  /** Lines that are not a whole number of bags. */
  offBag: LineCalc[]
  /** Spawn lines for the same species from the same supplier more than once. */
  duplicates: string[]
}

export function calculate(lines: PlanLine[], s: CalcSettings, lbPerBlock: (species: string) => number | null): Calc {
  const lc = lines.map((l) => lineCalc(l, s, lbPerBlock))
  const suppliers: SupplierCalc[] = SUPPLIERS.map((sp) => {
    const ls = lc.filter((x) => x.supplier === sp.id && x.line.blocks > 0)
    return {
      supplier: sp.id,
      name: sp.name,
      sells: sp.sells,
      cadence: sp.cadence,
      lines: ls,
      blocks: ls.reduce((n, x) => n + x.line.blocks, 0),
      bags: ls.reduce((n, x) => n + x.bags, 0),
      orderKg: ls.reduce((n, x) => n + x.orderKg, 0),
      cost: ls.reduce((n, x) => n + (x.cost ?? 0), 0),
      missingPrice: ls.some((x) => x.cost == null),
      perOrderKg: ls.reduce((n, x) => n + Math.ceil((x.spawnG * sp.orderWeeks) / BAG_G) * (BAG_G / 1000), 0),
      orderWeeks: sp.orderWeeks,
    }
  }).filter((x) => x.lines.length)
  const blocks = total(lines)
  const cost = lc.reduce((n, x) => n + (x.cost ?? 0), 0)
  const missingPrice = lc.some((x) => x.line.blocks > 0 && x.cost == null)
  const gPerBlock = BAG_G / clampBpb(s.blocksPerBag)
  const seen = new Map<string, number>()
  lines.forEach((l) => seen.set(l.source, (seen.get(l.source) ?? 0) + 1))
  return {
    lines: lc,
    suppliers,
    blocks,
    spawnKg: lc.reduce((n, x) => n + x.spawnG, 0) / 1000,
    orderKg: lc.reduce((n, x) => n + x.orderKg, 0),
    cost,
    missingPrice,
    costPerBlock: blocks && !missingPrice ? cost / blocks : null,
    ownBlocks: lc.reduce((n, x) => n + (x.own ? x.line.blocks : 0), 0),
    harvestKg: lc.reduce((n, x) => n + (x.harvestKg ?? 0), 0),
    sales: lc.reduce((n, x) => n + (x.sales ?? 0), 0),
    missingYield: lc.filter((x) => x.line.blocks > 0 && x.harvestKg == null).map((x) => x.label),
    cart: cartOf(blocks),
    gPerBlock,
    pctOfBlock: (gPerBlock / BLOCK_WET_G) * 100,
    spareBlocks: lc.reduce((n, x) => n + x.spareBlocks, 0),
    offBag: lc.filter((x) => x.spareBlocks > 0),
    duplicates: [...seen].filter(([, n]) => n > 1).map(([id]) => `${sourceById(id)?.label} (${supplierById(sourceById(id)!.supplier).name})`),
  }
}

// ---------- saved calculator state (per device) ----------

export interface CalcState {
  settings: CalcSettings
  /** The lines being worked on. null = start from the weekly plan. */
  draft: PlanLine[] | null
}

export function parseCalc(raw: string | null): CalcState {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<{ settings: Partial<CalcSettings>; draft: unknown }> | null
    const st = v?.settings ?? {}
    const prices: Record<string, number | null> = {}
    if (st.prices && typeof st.prices === 'object')
      for (const [k, p] of Object.entries(st.prices)) if (sourceById(k) && (p === null || (typeof p === 'number' && Number.isFinite(p) && p >= 0))) prices[k] = p
    const settings: CalcSettings = {
      blocksPerBag: clampBpb(st.blocksPerBag ?? DEFAULT_BLOCKS_PER_BAG),
      snap: typeof st.snap === 'boolean' ? st.snap : true,
      salePerKg: typeof st.salePerKg === 'number' && Number.isFinite(st.salePerKg) && st.salePerKg >= 0 ? st.salePerKg : SALE_PER_KG,
      prices,
    }
    let draft: PlanLine[] | null = null
    if (Array.isArray(v?.draft)) {
      draft = (v!.draft as Partial<PlanLine>[])
        .filter((l) => l && typeof l.id === 'string' && typeof l.source === 'string' && !!sourceById(l.source))
        .map((l) => {
          const b = Math.max(0, Math.floor(Number(l.blocks) || 0))
          return { id: l.id!, source: l.source!, blocks: b, weight: Number.isFinite(Number(l.weight)) && Number(l.weight) >= 0 ? Number(l.weight) : b }
        })
    }
    return { settings, draft }
  } catch {
    return { settings: { ...DEFAULT_SETTINGS, prices: {} }, draft: null }
  }
}

/** Same blocks per source in the same order: the draft is what the plan already says. */
export const sameSplit = (a: PlanLine[], b: PlanLine[]) =>
  a.filter((x) => x.blocks > 0).map((x) => `${x.source}:${x.blocks}`).join('|') === b.filter((x) => x.blocks > 0).map((x) => `${x.source}:${x.blocks}`).join('|')
