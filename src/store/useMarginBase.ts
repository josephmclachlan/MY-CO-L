import { useMemo } from 'react'
import { usePlan, weekLines } from '../data/cropplan'
import { CHANNELS } from '../data/ledger'
import { blockSheet } from '../lib/blockcost'
import { channelPrices, type MarginIn } from '../lib/margins'
import { addDays, nextKnockDay, todayIso } from '../lib/xeno'
import type { Sale } from '../lib/trade'
import { useCargoPrefs, useTable } from './StoreContext'
import { useGoalBase } from './useGoalBase'
import { useHousehold } from './useHousehold'
import { useLedger } from './useLedger'
import { usePractice } from './usePractice'

/** Days of sales used for the price each channel really pays. */
export const CHANNEL_DAYS = 90

/**
 * MARGINS' starting figures: WHAT-IF's (useGoalBase) with the supplies a bag split line by line from the BLOCK COST
 * SHEET (CARGO prices), the farm overheads from HOUSEHOLD BUDGET, and what each channel paid a kilo over the last
 * 90 days.
 */
export function useMarginBase(): { m: MarginIn; planBags: number; noCargoPrices: boolean; channelDays: number } {
  const base = useGoalBase()
  const house = useHousehold()
  const led = useLedger()
  const crop = usePlan()
  const [prefs] = useCargoPrefs()
  const practice = usePractice()
  const sales = useTable<Sale>('sales')
  return useMemo(() => {
    const today = todayIso()
    const sh = blockSheet({ lines: weekLines(nextKnockDay(today), crop), items: led.items, prices: led.prices, plan: led.plan, form: prefs.form, soyShare: prefs.soyShare, spareMasters: practice.spareMasters, salePerKg: 0 })
    const supplies = sh.lines.filter((l) => !['cook', 'room', 'labour', 'wear'].includes(l.key)).map((l) => ({ key: l.key, label: l.label, crc: l.crc }))
    const since = addDays(today, -CHANNEL_DAYS)
    const recent = sales.filter((s) => s.sold_on >= since && s.sold_on <= today)
    const label = (id: string) => CHANNELS.find((c) => c.id === id)?.label ?? id.toUpperCase()
    const m: MarginIn = { base: { ...base.input, fixedPerMonth: house.farmFixed }, supplies, labourPerBlock: base.costs.labour, channels: channelPrices(recent, label) }
    return { m, planBags: base.planBags, noCargoPrices: base.noCargoPrices, channelDays: CHANNEL_DAYS }
  }, [base, house.farmFixed, led.items, led.prices, led.plan, crop, prefs.form, prefs.soyShare, practice.spareMasters, sales])
}
