import { useMemo } from 'react'
import { useRates } from './useRates'
import { useFx, useFxSync } from './useFx'
import { monthEnd } from '../lib/fx'
import { usePlan } from '../data/cropplan'
import { useTable } from './StoreContext'
import { SPECIES } from '../data/species'
import { buildLedger, planWeek, type EnergyBill, type Harvest, type LabourEntry, type Ledger, type LedgerPrefs, type WeekCost } from '../lib/ledger'
import type { Item, Move, Price } from '../lib/cargo'
import type { CookRun } from '../lib/cook'
import type { BlockLot } from '../lib/xeno'
import type { LotLoss } from '../lib/hazard'

export const speciesName = (k: string) => SPECIES.find((s) => s.id === k)?.name ?? (k === 'unknown' ? 'NOT SET' : k.toUpperCase())

/** The next Tuesday (knock day), for the plan week. */
function nextTuesday(): string {
  const d = new Date()
  d.setDate(d.getDate() + ((2 - d.getDay() + 7) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export interface LedgerData {
  ledger: Ledger
  plan: WeekCost
  bills: EnergyBill[]
  labour: LabourEntry[]
  lots: BlockLot[]
  harvests: Harvest[]
  prefs: LedgerPrefs
  items: Item[]
  prices: Price[]
}

/** Every table LEDGER reads, worked into costs. TRADE uses it for margins. */
export function useLedger(): LedgerData {
  const lots = useTable<BlockLot>('block_lots')
  const losses = useTable<LotLoss>('lot_losses')
  const harvests = useTable<Harvest>('harvests')
  const items = useTable<Item>('items')
  const prices = useTable<Price>('item_prices')
  const moves = useTable<Move>('stock_moves')
  const cooks = useTable<CookRun>('cook_runs')
  const bills = useTable<EnergyBill>('energy_bills')
  const labour = useTable<LabourEntry>('labour_entries')
  const rt = useRates()
  const rot = usePlan()
  const p: LedgerPrefs = useMemo(() => ({ labourOn: rt.labourOn, rate: rt.labourRate, wearOn: rt.wearOn, wearPerBlock: rt.wearPerBlock }), [rt])
  const fx = useFx()
  // Each lot's US$ uses its knock day's rate, each bill its month's last day, each hour its day.
  useFxSync([...lots.map((l) => l.knock_date), ...bills.map((b) => monthEnd(b.month)), ...labour.map((e) => e.worked_on)].filter(Boolean))
  const ledger = useMemo(
    () => buildLedger({ lots, losses, harvests, items, prices, moves, cooks, bills, labour, prefs: p }, speciesName, fx.rate),
    [lots, losses, harvests, items, prices, moves, cooks, bills, labour, p, rt, rot, fx.rows],
  )
  const plan = useMemo(() => planWeek({ items, prices, prefs: p }, nextTuesday(), speciesName, () => fx.today.rate), [items, prices, p, rt, rot, fx.today.rate])
  return { ledger, plan, bills, labour, lots, harvests, prefs: p, items, prices }
}
