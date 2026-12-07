// Average kilos a block for break-even: own finished lots once there are 3, else the crop plan at the
// Catawba yields. Shared by the Terminal's PROFIT + LOSS and Daily's Profit and loss.

import { averageSplit } from '../data/cropplan'
import { LB_KG, YIELD_LB } from '../data/ledger'
import type { LotRecord } from './records'

export function avgKgPerBlock(recs: Pick<LotRecord, 'complete' | 'kgPerBlock'>[]): number | null {
  const done = recs.filter((r) => r.complete && r.kgPerBlock !== null)
  if (done.length >= 3) return done.reduce((t, r) => t + (r.kgPerBlock as number), 0) / done.length
  const split = averageSplit()
  let kg = 0
  let bags = 0
  for (const s of split) {
    const y = YIELD_LB[s.key]
    if (!y) continue
    kg += s.bags * y.lb * LB_KG
    bags += s.bags
  }
  return bags ? kg / bags : null
}
