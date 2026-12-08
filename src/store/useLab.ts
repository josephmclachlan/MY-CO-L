import { useMemo } from 'react'
import { useTable } from './StoreContext'
import { usePractice } from './usePractice'
import type { LotLoss } from '../lib/hazard'
import type { Harvest } from '../lib/ledger'
import type { BankTest, ViabilityCheck } from '../lib/bank'
import type { BlockLot, Culture, GrainRun, Strain } from '../lib/xeno'

/** Every lab table, for XENOGENETICS and Daily's Lab pages: strains sorted by code. */
export function useLab() {
  const strains = useTable<Strain>('strains')
  const cultures = useTable<Culture>('cultures')
  const runs = useTable<GrainRun>('grain_runs')
  const lots = useTable<BlockLot>('block_lots')
  const lotLoss = useTable<LotLoss>('lot_losses')
  const tests = useTable<BankTest>('bank_tests')
  const checks = useTable<ViabilityCheck>('viability_checks')
  const harvests = useTable<Harvest>('harvests')
  const practice = usePractice()
  const sorted = useMemo(() => [...strains].sort((a, b) => a.code.localeCompare(b.code)), [strains])
  return { strains: sorted, cultures, runs, lots, lotLoss, tests, checks, harvests, practice }
}
export type Lab = ReturnType<typeof useLab>
