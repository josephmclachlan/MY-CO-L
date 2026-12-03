// Spawn sources for the spawn calculator: which species each supplier sells, and the price.
//
// Sources (thread "Calculate spawn orders for test batch", 3 Dec 2026;
// /mnt/project-files/spawn-orders/spawn-order-130-bag-batch-2026-12-03.md):
// - FungusLab (Agricola Cafungus, catalog 2026): millet spawn, 500 g bags only, priced per kg,
//   prices EXCLUDE 13% IVA, shipping extra, delivers Wednesday and Friday.
//   Per kg: white oyster 5,000, pink 6,000, golden 7,000, lion's mane 9,500, shiitake 6,000,
//   king oyster 7,000, turkey tail 9,500.
// - Biosmatter (WhatsApp): white and grey oyster only for now. Last order 20 kg = 92,000 delivered,
//   so 4,600 per kg delivered. Small orders may cost more.
// Every other species has an "own / other supplier" source with no price until Joseph types one.
//
// No imports from the species files here: species/index.ts imports the crop plan, which imports this.

export type SupplierId = 'funguslab' | 'biosmatter' | 'other'

export interface Supplier {
  id: SupplierId
  name: string
  /** True when the price per kg already includes IVA and delivery. */
  delivered: boolean
  /** How it is sold, for the order line. */
  sells: 'bags' | 'kg'
  /** Ordering advice (spawn keeps about 2 weeks chilled at 1-2 C). */
  cadence: string
  /** Weeks one order covers. */
  orderWeeks: number
}

export const SUPPLIERS: Supplier[] = [
  { id: 'funguslab', name: 'FUNGUSLAB', delivered: false, sells: 'bags', cadence: 'ORDER WEEKLY. DELIVERED FRIDAY, HELD AT 1-2 C UNTIL TUESDAY\'S KNOCK.', orderWeeks: 1 },
  { id: 'biosmatter', name: 'BIOSMATTER', delivered: true, sells: 'kg', cadence: 'ORDER EVERY 2 WEEKS AT MOST: ONE ORDER COVERS THIS KNOCK AND NEXT. NEVER MONTHLY, SPAWN KEEPS ABOUT 2 WEEKS CHILLED.', orderWeeks: 2 },
  { id: 'other', name: 'OWN / OTHER', delivered: true, sells: 'kg', cadence: 'NO SUPPLIER SET. TYPE A PRICE PER KG TO COST IT.', orderWeeks: 1 },
]

export interface SpawnSource {
  id: string
  /** Species file key (src/data/species/*.json). */
  species: string
  /** Name on the order, e.g. WHITE OYSTER. */
  label: string
  supplier: SupplierId
  /** Colones per kg as quoted (before IVA for FungusLab). null = not known. */
  perKg: number | null
}

/** One line of the plan: a spawn source and its block count. `weight` is the share kept when the load changes. */
export interface PlanLine {
  id: string
  source: string
  blocks: number
  weight: number
}

export const IVA = 0.13
/** Grams in one supplier bag (FungusLab sells 500 g only; Biosmatter is costed in the same 500 g steps). */
export const BAG_G = 500

const OTHER_SPECIES: [string, string][] = [
  ['blue-oyster', 'BLUE OYSTER'],
  ['lions-mane', "LION'S MANE"],
  ['golden-oyster', 'GOLDEN OYSTER'],
  ['pink-oyster', 'PINK OYSTER'],
  ['comb-tooth', 'COMB TOOTH'],
  ['phoenix-oyster', 'PHOENIX OYSTER'],
  ['king-oyster', 'KING OYSTER'],
  ['black-pearl', 'BLACK PEARL'],
  ['chestnut', 'CHESTNUT'],
  ['pioppino', 'PIOPPINO'],
  ['shiitake', 'SHIITAKE'],
  ['maitake', 'MAITAKE'],
  ['reishi', 'REISHI'],
  ['turkey-tail', 'TURKEY TAIL'],
  ['cordyceps', 'CORDYCEPS'],
]

export const SOURCES: SpawnSource[] = [
  { id: 'fl-white', species: 'blue-oyster', label: 'WHITE OYSTER', supplier: 'funguslab', perKg: 5000 },
  { id: 'bm-grey', species: 'blue-oyster', label: 'GREY OYSTER', supplier: 'biosmatter', perKg: 4600 },
  { id: 'bm-white', species: 'blue-oyster', label: 'WHITE OYSTER', supplier: 'biosmatter', perKg: 4600 },
  { id: 'fl-lm', species: 'lions-mane', label: "LION'S MANE", supplier: 'funguslab', perKg: 9500 },
  { id: 'fl-golden', species: 'golden-oyster', label: 'GOLDEN OYSTER', supplier: 'funguslab', perKg: 7000 },
  { id: 'fl-pink', species: 'pink-oyster', label: 'PINK OYSTER', supplier: 'funguslab', perKg: 6000 },
  { id: 'fl-shiitake', species: 'shiitake', label: 'SHIITAKE', supplier: 'funguslab', perKg: 6000 },
  { id: 'fl-king', species: 'king-oyster', label: 'KING OYSTER', supplier: 'funguslab', perKg: 7000 },
  { id: 'fl-turkey', species: 'turkey-tail', label: 'TURKEY TAIL', supplier: 'funguslab', perKg: 9500 },
  ...OTHER_SPECIES.map(([species, label]): SpawnSource => ({ id: `own-${species}`, species, label, supplier: 'other', perKg: null })),
]

export const sourceById = (id: string) => SOURCES.find((s) => s.id === id)
export const supplierById = (id: SupplierId) => SUPPLIERS.find((s) => s.id === id)!
