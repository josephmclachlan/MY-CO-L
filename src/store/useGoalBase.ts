import { useMemo } from 'react'
import { averageSplit, usePlan } from '../data/cropplan'
import { figuresFor } from '../lib/orders'
import { estimateMid, salePrice } from '../lib/rates'
import { WEEKS_PER_MONTH, type WhatIfIn } from '../lib/money'
import { reserveTotals } from '../lib/reserve'
import { useLedger } from './useLedger'
import { useMoneySettings } from './useMoney'
import { usePractice } from './usePractice'
import { useRates } from './useRates'
import { useRecords } from './useRecords'
import { useReserve } from './useReserve'

/** What the cost of a block in WHAT-IF is made of, ₡ a block, and the replacement fund a month. */
export interface GoalCosts {
  consumables: number
  labour: number
  /** Wear from the price book. 0 when the replacement fund is counted instead (it would count twice). */
  wear: number
  /** Replacement fund a month, counted as a fixed cost. */
  fundMonth: number
  /** Fund lines with no cost typed. */
  fundUnpriced: number
}

/**
 * The WHAT-IF planner's starting figures: the crop plan's mix and bags, the plan week's cost per block, Catawba or
 * own yields, the price book, the waste line and the contamination target. WHAT-IF lets every one be changed;
 * HOUSEHOLD BUDGET uses them as they are.
 *
 * Every cost is in (Joseph, 8 Dec 2026): supplies a block (CARGO prices), labour if switched on, the whole ICE bill
 * (part fixed, part growing with bags), the REPLACEMENT FUND a month as a fixed cost, and the farm overheads typed in
 * HOUSEHOLD BUDGET (added by the screens). The price book's wear a block is left out when the fund is counted.
 */
export function useGoalBase(): { input: WhatIfIn; planBags: number; planPerBlock: number; noCargoPrices: boolean; costs: GoalCosts } {
  const rt = useRates()
  const plan = usePlan()
  const r = useRecords()
  const led = useLedger()
  const settings = useMoneySettings()
  const practice = usePractice()
  const reserve = useReserve()
  return useMemo(() => {
    const finished = r.recs.filter((x) => x.complete)
    const base = averageSplit(plan)
    const planBags = base.reduce((t, s) => t + s.bags, 0)
    const parts = led.plan.all.parts
    const blocks = led.plan.all.blocks
    const per = (v: number) => (blocks > 0 ? v / blocks : 0)
    const fund = reserveTotals(reserve, planBags * WEEKS_PER_MONTH)
    const fundMonth = Math.round(fund.perMonth)
    const costs: GoalCosts = {
      consumables: per(parts.consumables.crc),
      labour: per(parts.labour.crc),
      wear: fundMonth > 0 ? 0 : per(parts.wear.crc),
      fundMonth,
      fundUnpriced: fund.unpriced,
    }
    const planPerBlock = costs.consumables + costs.labour + costs.wear
    const input: WhatIfIn = {
      bagsPerWeek: planBags,
      lostPct: practice.contamTargetPct,
      sellPct: 100 - settings.wasteLinePct,
      costPerBlock: planPerBlock,
      powerAtPlan: estimateMid(rt),
      planBags,
      powerVariablePct: 60,
      fixedPerMonth: 0,
      fundPerMonth: fundMonth,
      species: base.map((s) => ({ key: s.key, sharePct: planBags > 0 ? (s.bags / planBags) * 100 : 0, kgPerBlock: figuresFor(s.key, finished).kgPerBlock, pricePerKg: salePrice(s.key, 'fresh', rt).price })),
    }
    return { input, planBags, planPerBlock, noCargoPrices: parts.consumables.basis === 'NONE', costs }
  }, [rt, plan, r.recs, led.plan, settings.wasteLinePct, practice.contamTargetPct, reserve])
}
