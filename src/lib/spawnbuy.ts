// Bought spawn in the rest of the app (review, 6 Dec 2026).
//
// The crop plan's lines name a spawn source (src/data/spawnsources.ts). A line from a supplier (FungusLab,
// Biosmatter, OTHER SUPPLIER) is BOUGHT spawn: it uses no grain and no spawn bags of ours, it is counted in kilos
// in CARGO (item SPAWN) and its price is part of what a block costs. A line from OWN SPAWN is spawn made here:
// grain, G1 masters and G2 bags, as before.
//
// Joseph (6 Dec 2026): some weeks are all own spawn, some all bought, some a mix. Every week's lines say which.
//
// Before this file the stock plan and the cost of goods assumed every block ran on spawn made here, so a week on
// bought spawn booked grain it never used and left about 176,000 colones a week out of the cost.
//
// Pure functions. The numbers come from the spawn calculator (src/lib/spawncalc.ts): whole 500 g bags per source,
// catalogue price per kg (plus 13% IVA for FungusLab) unless Joseph typed his own.

import { BAG_G, IVA, SOURCES, sourceById, supplierById, type PlanLine, type SupplierId } from '../data/spawnsources'
import { getPlan } from '../data/cropplan'
import { DEFAULT_SETTINGS, clampBpb, parseCalc, priceOf, type CalcSettings } from './spawncalc'

export const CALC_KEY = 'mycol.spawncalc.v1'

/** The spawn calculator's saved settings on this device (blocks per bag, typed prices). Defaults when nothing is saved. */
export function liveCalcSettings(): CalcSettings {
  try {
    return parseCalc(localStorage.getItem(CALC_KEY)).settings
  } catch {
    return { ...DEFAULT_SETTINGS, prices: {} }
  }
}

/** True when the source is a supplier's spawn (FungusLab, Biosmatter or another supplier), not spawn made here. */
export const isBoughtSource = (source: string | null | undefined): boolean => {
  const src = source ? sourceById(source) : undefined
  return !!src && src.supplier !== 'own'
}

/** Name of a spawn source for a label or a note: WHITE OYSTER // FUNGUSLAB. */
export function sourceLabel(source: string | null | undefined): string | null {
  const s = source ? sourceById(source) : undefined
  return s ? `${s.label} // ${supplierById(s.supplier).name}` : null
}

export interface BoughtLine {
  source: string
  label: string
  supplier: SupplierId
  species: string
  /** Blocks on this source (can be a fraction when a lot is shared between two sources of one species). */
  blocks: number
  bags: number
  kg: number
  /** Colones, with IVA where the supplier's price leaves it out. null = no price known. */
  crc: number | null
}

export interface SpawnNeed {
  /** Blocks on spawn made here, by species: these still need grain, masters and G2 bags. */
  own: { key: string; bags: number }[]
  ownBlocks: number
  bought: BoughtLine[]
  boughtBlocks: number
  boughtKg: number
  /** Cost of all bought spawn; null when any bought line has no price. */
  boughtCrc: number | null
  /** Colones per kg over the priced bought lines; null when none is priced. */
  crcPerKg: number | null
}

/** What a set of blocks needs in spawn. `rows` name a spawn source and a block count. */
export function spawnNeed(rows: { source: string; blocks: number }[], s: CalcSettings = liveCalcSettings()): SpawnNeed {
  const bpb = clampBpb(s.blocksPerBag)
  const own = new Map<string, number>()
  const by = new Map<string, number>()
  for (const r of rows) {
    if (!(r.blocks > 0)) continue
    const src = sourceById(r.source)
    if (!src) {
      // An unknown source is taken as spawn made here, so its blocks are never dropped.
      const key = r.source.replace(/^own-/, '')
      own.set(key, (own.get(key) ?? 0) + r.blocks)
      continue
    }
    if (isBoughtSource(src.id)) by.set(src.id, (by.get(src.id) ?? 0) + r.blocks)
    else own.set(src.species, (own.get(src.species) ?? 0) + r.blocks)
  }
  const bought: BoughtLine[] = [...by].map(([id, blocks]) => {
    const src = sourceById(id)!
    const sup = supplierById(src.supplier)
    const bags = Math.ceil(blocks / bpb - 1e-9)
    const kg = (bags * BAG_G) / 1000
    const perKg = priceOf(id, s)
    return { source: id, label: src.label, supplier: src.supplier, species: src.species, blocks, bags, kg, crc: perKg == null ? null : Math.round(kg * perKg * (sup.delivered ? 1 : 1 + IVA)) }
  })
  const priced = bought.filter((b) => b.crc !== null)
  const pricedKg = priced.reduce((n, b) => n + b.kg, 0)
  return {
    own: [...own].map(([key, bags]) => ({ key, bags })),
    ownBlocks: [...own.values()].reduce((a, b) => a + b, 0),
    bought,
    boughtBlocks: bought.reduce((n, b) => n + b.blocks, 0),
    boughtKg: bought.reduce((n, b) => n + b.kg, 0),
    boughtCrc: bought.length && priced.length === bought.length ? priced.reduce((n, b) => n + (b.crc as number), 0) : bought.length ? null : 0,
    crcPerKg: pricedKg > 0 ? priced.reduce((n, b) => n + (b.crc as number), 0) / pricedKg : null,
  }
}

/** The plan's lines as rows for spawnNeed. */
export const lineRows = (lines: PlanLine[]) => lines.map((l) => ({ source: l.source, blocks: l.blocks }))

/**
 * Lots as rows for spawnNeed. A lot that names its spawn source uses it. A lot that does not is shared over the
 * crop plan's lines for its species, by their block counts (26 white + 26 grey = half each). A species the plan
 * does not hold is taken as spawn made here.
 */
export function lotRows(lots: { species_key: string; bag_count: number; spawn_source?: string | null }[], planLines: PlanLine[] = getPlan().lines): { source: string; blocks: number }[] {
  const out: { source: string; blocks: number }[] = []
  for (const l of lots) {
    const n = Number(l.bag_count)
    if (!(n > 0)) continue
    if (l.spawn_source && sourceById(l.spawn_source)) {
      out.push({ source: l.spawn_source, blocks: n })
      continue
    }
    const mine = planLines.filter((p) => p.blocks > 0 && sourceById(p.source)?.species === l.species_key)
    const sum = mine.reduce((a, p) => a + p.blocks, 0)
    if (!mine.length || sum <= 0) out.push({ source: `own-${l.species_key}`, blocks: n })
    else for (const p of mine) out.push({ source: p.source, blocks: (n * p.blocks) / sum })
  }
  return out
}

// ---------- picking a spawn line when a lot is logged ----------

export interface SourceChoice {
  source: string
  /** WHITE OYSTER // FUNGUSLAB // 26 IN THE PLAN */
  label: string
  /** Blocks the week's plan gives this spawn line; null when the plan does not hold it. */
  planned: number | null
}

/** The spawn lines a lot of this species can be knocked with: the week's plan lines first, then every other source. */
export function sourceChoices(species: string, weekPlan: PlanLine[]): SourceChoice[] {
  const out: SourceChoice[] = []
  for (const l of weekPlan) {
    const src = sourceById(l.source)
    if (!src || src.species !== species || l.blocks <= 0) continue
    const have = out.find((o) => o.source === l.source)
    if (have) have.planned = (have.planned ?? 0) + l.blocks
    else out.push({ source: l.source, label: '', planned: l.blocks })
  }
  for (const s of SOURCES) if (s.species === species && !out.some((o) => o.source === s.id)) out.push({ source: s.id, label: '', planned: null })
  return out.map((o) => ({ ...o, label: `${sourceLabel(o.source)}${o.planned ? ` // ${o.planned} IN THE PLAN` : ''}` }))
}

/**
 * The spawn line to offer first: the week's first plan line for the species that no lot knocked that day uses yet
 * (so white oyster is offered first and grey oyster next), else the first plan line, else nothing.
 */
export function defaultSource(species: string, weekPlan: PlanLine[], sameDayLots: { species_key: string; spawn_source?: string | null }[]): string {
  const inPlan = sourceChoices(species, weekPlan).filter((c) => c.planned)
  const used = new Set(sameDayLots.filter((l) => l.species_key === species).map((l) => l.spawn_source ?? ''))
  return (inPlan.find((c) => !used.has(c.source)) ?? inPlan[0])?.source ?? ''
}
