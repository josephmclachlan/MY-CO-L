// MARGINS (Joseph, 8 Dec 2026): "a tab showing our margins and collated costs that factor into cost of goods, as a
// way to analyze changes that can be made". Every cost of a bag in one place, line by line, per bag and per kilo
// sold; the margin of each species and each sales channel; and the levers: what each change does to profit a month,
// largest first.
//
// It is the same sum as WHAT-IF's EVERY COST COUNTED (src/lib/money.ts whatIf): supplies a bag, the ICE bill (the
// part that grows with bags and the part that stays), the replacement fund and the farm overheads. Fixed costs are
// shared over the bags of the week, so the cost of a bag falls as bags go up.
//
// Pure functions, covered by margins.test.ts.

import { whatIf, WEEKS_PER_MONTH, type WhatIfIn, type WhatIfOut } from './money'
import { netOf } from './iva'
import type { Sale } from './trade'

export interface SupplyLine {
  key: string
  label: string
  /** ₡ in one block. null = no price yet (left out of the total). */
  crc: number | null
}

export interface MarginIn {
  /** The what-if figures: bags, mix, yields, prices, % sold, % lost, power, fund, overheads. costPerBlock is ignored:
   * it is built from `supplies` + `labourPerBlock`. */
  base: WhatIfIn
  supplies: SupplyLine[]
  labourPerBlock: number
  /** Net ₡ a kilo by channel from the sales (after IVA); empty = none yet. */
  channels: ChannelPrice[]
}

export interface ChannelPrice {
  id: string
  label: string
  kg: number
  /** ₡ a kilo the farm keeps (IVA taken out). */
  netPerKg: number
}

export interface CostRow {
  key: string
  label: string
  /** ₡ for each bag knocked at this week's bags. */
  perBag: number
  /** ₡ for each kilo sold. null when nothing sells. */
  perKg: number | null
  /** Share of the whole cost, %. */
  pct: number
  /** Grows with bags (variable) or stays whatever the bags (fixed). */
  kind: 'variable' | 'fixed'
}

export interface SpeciesMargin {
  key: string
  kgPerBlock: number | null
  pricePerKg: number | null
  /** Kilos sold for each bag knocked, after lost blocks and unsold kilos. */
  soldKgPerBag: number
  salePerBag: number
  /** Full cost of a bag (the same for every species: one recipe, one room). */
  costPerBag: number
  marginPerBag: number
  /** Before fixed costs: sale less supplies and its power. */
  contributionPerBag: number
  costPerKg: number | null
  marginPerKg: number | null
  marginPct: number | null
}

export interface ChannelMargin extends ChannelPrice {
  costPerKg: number | null
  marginPerKg: number | null
  marginPct: number | null
}

export interface Lever {
  key: string
  label: string
  /** Profit a month after the change, less profit now. */
  profitChange: number
  /** The change in words, e.g. "+₡1,000 A KG". */
  step: string
}

export interface MarginOut {
  out: WhatIfOut
  input: WhatIfIn
  rows: CostRow[]
  costPerBag: number
  costPerKg: number | null
  salePerBag: number
  salePerKg: number | null
  marginPerBag: number
  marginPerKg: number | null
  marginPct: number | null
  soldKgPerBag: number
  species: SpeciesMargin[]
  channels: ChannelMargin[]
  /** Supply lines with no price. */
  unpriced: string[]
  levers: Lever[]
}

const pos = (v: number) => (Number.isFinite(v) ? v : 0)

/** WhatIfIn with costPerBlock built from the supply lines and labour. */
export function marginInput(i: MarginIn): WhatIfIn {
  const supplies = i.supplies.reduce((n, l) => n + (l.crc ?? 0), 0)
  return { ...i.base, costPerBlock: supplies + Math.max(0, i.labourPerBlock) }
}

export function margins(i: MarginIn): MarginOut {
  const input = marginInput(i)
  const out = whatIf(input)
  const bags = out.bags
  const perBag = (week: number) => (bags > 0 ? week / bags : 0)
  const soldKgPerBag = bags > 0 ? out.soldKgWeek / bags : 0
  const perKg = (bagCrc: number) => (soldKgPerBag > 0 ? bagCrc / soldKgPerBag : null)
  const raw: Omit<CostRow, 'perKg' | 'pct'>[] = [
    ...i.supplies.filter((l) => l.crc !== null && l.crc > 0).map((l) => ({ key: l.key, label: l.label, perBag: l.crc as number, kind: 'variable' as const })),
    ...(i.labourPerBlock > 0 ? [{ key: 'labour', label: 'LABOUR (HOURS X RATE)', perBag: i.labourPerBlock, kind: 'variable' as const }] : []),
    { key: 'power_var', label: 'ICE BILL: THE PART THAT GROWS WITH BAGS', perBag: out.powerPerBag, kind: 'variable' },
    { key: 'power_fixed', label: 'ICE BILL: THE PART THAT STAYS', perBag: perBag(out.powerFixedMonth / WEEKS_PER_MONTH), kind: 'fixed' },
    { key: 'fund', label: 'REPLACEMENT FUND', perBag: perBag(out.fundWeek), kind: 'fixed' },
    { key: 'overheads', label: 'FARM OVERHEADS', perBag: perBag(out.fixedWeek), kind: 'fixed' },
  ]
  const costPerBag = raw.reduce((n, r) => n + r.perBag, 0)
  const rows: CostRow[] = raw.map((r) => ({ ...r, perKg: perKg(r.perBag), pct: costPerBag > 0 ? (r.perBag / costPerBag) * 100 : 0 }))
  const salePerBag = perBag(out.salesWeek)
  const alive = 1 - Math.min(100, Math.max(0, input.lostPct ?? 0)) / 100
  const sell = Math.min(100, Math.max(0, input.sellPct)) / 100
  const variablePerBag = input.costPerBlock + out.powerPerBag
  const species: SpeciesMargin[] = input.species.map((s) => {
    const sold = (s.kgPerBlock ?? 0) * alive * sell
    const sale = sold * (s.pricePerKg ?? 0)
    return {
      key: s.key,
      kgPerBlock: s.kgPerBlock,
      pricePerKg: s.pricePerKg,
      soldKgPerBag: sold,
      salePerBag: sale,
      costPerBag,
      marginPerBag: sale - costPerBag,
      contributionPerBag: sale - variablePerBag,
      costPerKg: sold > 0 ? costPerBag / sold : null,
      marginPerKg: sold > 0 ? (s.pricePerKg ?? 0) - costPerBag / sold : null,
      marginPct: sale > 0 ? ((sale - costPerBag) / sale) * 100 : null,
    }
  })
  const costPerKg = perKg(costPerBag)
  const channels: ChannelMargin[] = i.channels.map((c) => ({
    ...c,
    costPerKg,
    marginPerKg: costPerKg === null ? null : c.netPerKg - costPerKg,
    marginPct: costPerKg === null || c.netPerKg <= 0 ? null : ((c.netPerKg - costPerKg) / c.netPerKg) * 100,
  }))
  const marginPerBag = salePerBag - costPerBag
  return {
    out,
    input,
    rows,
    costPerBag,
    costPerKg,
    salePerBag,
    salePerKg: soldKgPerBag > 0 ? salePerBag / soldKgPerBag : null,
    marginPerBag,
    marginPerKg: soldKgPerBag > 0 ? marginPerBag / soldKgPerBag : null,
    marginPct: salePerBag > 0 ? (marginPerBag / salePerBag) * 100 : null,
    soldKgPerBag,
    species,
    channels,
    unpriced: i.supplies.filter((l) => l.crc === null).map((l) => l.label),
    levers: levers(i),
  }
}

/** The base figures with the typed changes applied. Shared by both faces. */
export interface TryIn {
  bags: number | null
  /** ₡ a kg added to every species' price. */
  priceAdd: number | null
  sold: number | null
  lost: number | null
  /** % change in kilos a block. */
  yieldPct: number | null
  /** % change in every supply price. */
  suppliesPct: number | null
}

export function applyTry(m: MarginIn, t: TryIn): MarginIn {
  const y = 1 + (t.yieldPct ?? 0) / 100
  const s = 1 + (t.suppliesPct ?? 0) / 100
  return {
    ...m,
    base: {
      ...m.base,
      bagsPerWeek: t.bags ?? m.base.bagsPerWeek,
      sellPct: t.sold ?? m.base.sellPct,
      lostPct: t.lost ?? m.base.lostPct,
      species: m.base.species.map((x) => ({ ...x, kgPerBlock: x.kgPerBlock === null ? null : x.kgPerBlock * y, pricePerKg: x.pricePerKg === null ? null : x.pricePerKg + (t.priceAdd ?? 0) })),
    },
    supplies: m.supplies.map((l) => ({ ...l, crc: l.crc === null ? null : l.crc * s })),
  }
}

/** One step of each lever, each on its own, and what it does to profit a month. Largest first. */
export function levers(i: MarginIn): Lever[] {
  const input = marginInput(i)
  const now = whatIf(input).profitMonth
  const at = (x: WhatIfIn) => whatIf(x).profitMonth - now
  const sup = i.supplies.filter((l) => (l.crc ?? 0) > 0)
  const top = [...sup].sort((a, b) => (b.crc ?? 0) - (a.crc ?? 0))[0]
  const list: Lever[] = [
    { key: 'price', label: 'PRICE OF EVERY KILO', step: '+₡1,000 A KG', profitChange: at({ ...input, species: input.species.map((s) => ({ ...s, pricePerKg: s.pricePerKg === null ? null : s.pricePerKg + 1000 })) }) },
    { key: 'sold', label: 'SHARE OF THE CROP SOLD', step: '+10 POINTS', profitChange: at({ ...input, sellPct: Math.min(100, input.sellPct + 10) }) },
    { key: 'lost', label: 'BLOCKS LOST TO CONTAMINATION', step: `-${Math.min(5, input.lostPct ?? 0)} POINTS`, profitChange: at({ ...input, lostPct: Math.max(0, (input.lostPct ?? 0) - 5) }) },
    { key: 'yield', label: 'KILOS A BLOCK (YIELD)', step: '+10%', profitChange: at({ ...input, species: input.species.map((s) => ({ ...s, kgPerBlock: s.kgPerBlock === null ? null : s.kgPerBlock * 1.1 })) }) },
    { key: 'bags', label: 'BAGS A WEEK', step: '+30 BAGS (ONE STEP OF THE RAMP)', profitChange: at({ ...input, bagsPerWeek: input.bagsPerWeek + 30 }) },
    { key: 'supplies', label: 'ALL SUPPLIES A BAG', step: '-10%', profitChange: at({ ...input, costPerBlock: input.costPerBlock - 0.1 * sup.reduce((n, l) => n + (l.crc ?? 0), 0) }) },
    ...(top ? [{ key: 'top', label: `${top.label} (THE DEAREST SUPPLY)`, step: '-10%', profitChange: at({ ...input, costPerBlock: input.costPerBlock - 0.1 * (top.crc ?? 0) }) }] : []),
    { key: 'power', label: 'ICE BILL', step: '-10%', profitChange: at({ ...input, powerAtPlan: input.powerAtPlan * 0.9 }) },
    { key: 'fund', label: 'REPLACEMENT FUND', step: '-10% (LONGER LIVES)', profitChange: at({ ...input, fundPerMonth: (input.fundPerMonth ?? 0) * 0.9 }) },
  ]
  return list.map((l) => ({ ...l, profitChange: pos(l.profitChange) })).sort((a, b) => Math.abs(b.profitChange) - Math.abs(a.profitChange))
}

/** Net ₡ a kilo of FRESH mushrooms by channel over the sales given (IVA taken out). Channels with no kilos are left out. */
export function channelPrices(sales: Pick<Sale, 'channel' | 'form' | 'kg' | 'amount_crc' | 'iva_crc'>[], label: (id: string) => string): ChannelPrice[] {
  const m = new Map<string, { kg: number; net: number }>()
  for (const s of sales) {
    if (s.form !== 'fresh' || !(Number(s.kg) > 0)) continue
    const c = m.get(s.channel) ?? { kg: 0, net: 0 }
    c.kg += Number(s.kg)
    c.net += netOf(s)
    m.set(s.channel, c)
  }
  return [...m].map(([id, c]) => ({ id, label: label(id), kg: c.kg, netPerKg: c.net / c.kg })).sort((a, b) => b.kg - a.kg)
}
