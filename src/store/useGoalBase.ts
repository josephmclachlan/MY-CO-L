import { useMemo } from 'react'
import { averageSplit, usePlan } from '../data/cropplan'
import { figuresFor } from '../lib/orders'
import { estimateMid, salePrice } from '../lib/rates'
import type { WhatIfIn } from '../lib/money'
import { useLedger } from './useLedger'
import { useMoneySettings } from './useMoney'
import { usePractice } from './usePractice'
import { useRates } from './useRates'
import { useRecords } from './useRecords'

/**
 * The WHAT-IF planner's starting figures: the crop plan's mix and bags, the plan week's cost per block, Catawba or
 * own yields, the price book, the waste line and the contamination target. WHAT-IF lets every one be changed;
 * HOUSEHOLD BUDGET uses them as they are.
 */
export function useGoalBase(): { input: WhatIfIn; planBags: number; planPerBlock: number; noCargoPrices: boolean } {
  const rt = useRates()
  const plan = usePlan()
  const r = useRecords()
  const led = useLedger()
  const settings = useMoneySettings()
  const practice = usePractice()
  return useMemo(() => {
    const finished = r.recs.filter((x) => x.complete)
    const base = averageSplit(plan)
    const planBags = base.reduce((t, s) => t + s.bags, 0)
    const parts = led.plan.all.parts
    const planPerBlock = led.plan.all.blocks > 0 ? (parts.consumables.crc + parts.labour.crc + parts.wear.crc) / led.plan.all.blocks : 0
    const input: WhatIfIn = {
      bagsPerWeek: planBags,
      lostPct: practice.contamTargetPct,
      sellPct: 100 - settings.wasteLinePct,
      costPerBlock: planPerBlock,
      powerAtPlan: estimateMid(rt),
      planBags,
      powerVariablePct: 60,
      fixedPerMonth: 0,
      species: base.map((s) => ({ key: s.key, sharePct: planBags > 0 ? (s.bags / planBags) * 100 : 0, kgPerBlock: figuresFor(s.key, finished).kgPerBlock, pricePerKg: salePrice(s.key, 'fresh', rt).price })),
    }
    return { input, planBags, planPerBlock, noCargoPrices: parts.consumables.basis === 'NONE' }
  }, [rt, plan, r.recs, led.plan, settings.wasteLinePct, practice.contamTargetPct])
}
