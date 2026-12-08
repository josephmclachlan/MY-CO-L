// INCOME GOAL and the plan's budget seed, shared by the Terminal (WHAT-IF, HOUSEHOLD BUDGET, BUDGET) and Daily.
// From what the household needs in hand each month, add CCSS and income tax, then find the bags a week that clear it.

import { goalTax, type GoalTax } from './crtax'
import { houseTotals, SCENARIOS, type Household } from './household'
import { bagsForProfit, whatIf, WEEKS_PER_MONTH, type WhatIfIn, type WhatIfOut } from './money'
import { CART_BLOCKS } from './spawncalc'

export interface IncomeGoal {
  k: number
  name: string
  /** In hand a month: the HOME lines. */
  home: number
  /** FARM lines typed in the household budget: shown, never added. */
  farm: number
  tax: GoalTax | null
  /** Fewest bags a week that clear the goal; null when nothing is typed or no number of bags gets there. */
  need: { bags: number; out: WhatIfOut; carts: number } | null
}

export function incomeGoals(h: Household, input: WhatIfIn, year: number): IncomeGoal[] {
  const ccss = h.ccssPct // null = the CCSS scale
  return Array.from({ length: SCENARIOS }, (_, k) => {
    const t = houseTotals(h, k)
    const tax = t.home > 0 ? goalTax(t.home, ccss, year) : null
    const n = tax ? bagsForProfit(input, tax.beforeAllYear / 12) : null
    return { k, name: h.names[k] ?? `Scenario ${k + 1}`, home: t.home, farm: t.farm, tax, need: n ? { ...n, carts: Math.ceil(n.bags / CART_BLOCKS) } : null }
  })
}

/** The budget figures to start from: the plan's fresh sales a month, and the middle of the power estimate. */
export function budgetSeed(planWeekCrc: number, powerMid: number): Record<string, number> {
  return { sales_fresh: planWeekCrc * WEEKS_PER_MONTH, electricity: powerMid }
}

/** Profit a month at bag counts from 0 to `max` in `step`s, at this mix, these prices and these costs. */
export function profitCurve(input: WhatIfIn, max: number, step: number): { bags: number; profit: number; sales: number; cost: number }[] {
  const out: { bags: number; profit: number; sales: number; cost: number }[] = []
  for (let b = 0; b <= max; b += Math.max(1, step)) {
    const w = whatIf({ ...input, bagsPerWeek: b })
    out.push({ bags: b, profit: w.profitMonth, sales: w.salesMonth, cost: w.costMonth })
  }
  return out
}
