// The records trace and recall read: lots, cooks, grain, cultures, strains, picks and losses, plus the tables
// that carry supplier batch numbers. Shared by the Terminal TRACE tab and Daily's Trace and recall page.
import { useMemo } from 'react'
import { useTable } from './StoreContext'
import { useRecords } from './useRecords'
import type { TraceDb } from '../lib/money'
import type { BlockLot, Culture, GrainRun, Strain } from '../lib/xeno'
import type { CookRun } from '../lib/cook'
import type { LotLoss } from '../lib/hazard'
import type { SubstrateMix } from '../lib/runs'
import type { Item, Move } from '../lib/cargo'
import { ROOM_MOVES, type RoomMove } from '../lib/roomMoves'

export function useTraceDb(): TraceDb {
  const r = useRecords()
  const grains = useTable<GrainRun>('grain_runs')
  const cultures = useTable<Culture>('cultures')
  const losses = useTable<LotLoss>('lot_losses')
  const roomMoves = useTable<RoomMove>(ROOM_MOVES)
  return useMemo(
    () => ({ lots: r.lots as BlockLot[], cooks: r.cooks as CookRun[], grains, cultures, strains: r.strains as Strain[], harvests: r.harvests, losses, roomMoves }),
    [r.lots, r.cooks, grains, cultures, r.strains, r.harvests, losses, roomMoves],
  )
}

/** The tables that carry supplier batch numbers: substrate mixes, deliveries and the stock list. */
export function useBatchDb() {
  const mixes = useTable<SubstrateMix>('substrate_mixes')
  const moves = useTable<Move>('stock_moves')
  const items = useTable<Item>('items')
  return { mixes, moves, items }
}
