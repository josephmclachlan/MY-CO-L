import { useMemo, useState } from 'react'
import { useStore, useTable } from '../../store/StoreContext'
import { useGoalBase } from '../../store/useGoalBase'
import { useHousehold } from '../../store/useHousehold'
import { averageSplit, getPlan, usePlan, weekLines } from '../../data/cropplan'
import { mondayOfDay, weekPlanned } from '../../lib/schedule'
import { rampSteps } from '../../lib/ramp'
import { LINES, addMonths, bookGet, bookMonth, lineLabel, monthOf, planWeekSales, whatIf, type WhatIfIn } from '../../lib/money'
import { fillBudget, saveHousehold, seedBudget, setBudget } from '../../lib/moneyActions'
import { budgetSeed, incomeGoals, profitCurve } from '../../lib/goals'
import { figuresFor } from '../../lib/orders'
import { estimateMid, salePrice } from '../../lib/rates'
import { IVA_RATES, TAX_ASSUMPTIONS, bandsFor, ccssMonth, inHandFrom, taxPlan } from '../../lib/crtax'
import { HOUSE_CHECKS, SCENARIOS, drawPerMonth, newLine, perMonth, type HouseLine } from '../../lib/household'
import { DEFAULT_IVA_PCT } from '../../lib/iva'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { speciesLook } from '../species'
import { Btn, Card, Empty, Kpi, Segmented, SpeciesBadge, crc, crcShort, kgf, monthLong } from '../ui/kit'
import { ChartTools, LineChart, MiniTable } from '../ui/charts'
import { NumField, SheetForm, nv, sv } from '../ui/form'
import { Page } from '../ui/page'
import { TwoTap } from '../ui/twotap'
import { useSave } from '../forms/frame'
import { MonthStep } from './Money'
import { moneyLine, plain } from '../plain'

// Budget, What-if and Household goal (Terminal BURSAR BUDGET, WHAT-IF, HOUSEHOLD). The sums are src/lib/money.ts
// (whatIf), src/lib/goals.ts (income goal, budget seed, profit curve) and src/lib/household.ts. Household amounts are
// typed in the app only; none is kept in the code.

const MONEY = sectionById('money')
const RED = '#B42318'
const lineWord = (id: string) => moneyLine(id, lineLabel(id))

// ---------- Budget ----------

export function Budget({ f }: { f: Farm }) {
  const s = useSave()
  const nav = useNav()
  const m = f.money
  const now = monthOf(f.today)
  const [month, setMonth] = useState(now)
  const [edit, setEdit] = useState<string | null>(null)
  const start = m.settings.startMonth ?? now
  const plan = usePlan()
  const finished = useMemo(() => f.rec.recs.filter((x) => x.complete), [f.rec.recs])
  const sell = 100 - m.settings.wasteLinePct
  const pw = useMemo(() => planWeekSales(averageSplit(plan), (k) => figuresFor(k, finished).kgPerBlock, (k) => salePrice(k, 'fresh', f.rt).price, sell), [plan, finished, f.rt, sell])
  const seed = budgetSeed(pw.crc, estimateMid(f.rt))
  const rows = LINES.map((l) => {
    const budget = bookGet(m.bud, month, l.id)
    const actual = bookGet(l.pnl ? m.pnl : m.cash, month, l.id)
    return { l, budget, actual, over: l.kind === 'out' && budget > 0 && actual > budget }
  })
  const over = rows.filter((r) => r.over)
  const inB = bookMonth(m.bud, month, 'in')
  const outB = bookMonth(m.bud, month, 'out')
  const inA = rows.filter((r) => r.l.kind === 'in').reduce((t, r) => t + r.actual, 0)
  const outA = rows.filter((r) => r.l.kind === 'out').reduce((t, r) => t + r.actual, 0)
  const soFar = month === now ? ' so far' : ''
  const sel = rows.find((r) => r.l.id === edit) ?? null
  return (
    <Page title="Budget" sub="The plan for each month. Cash flow uses it for the months ahead." actions={<MonthStep month={month} setMonth={setMonth} max={addMonths(now, 12)} />}>
      {over.map((r) => (
        <div key={r.l.id} className="d-attn" role="status">
          <span className="body">
            <span className="kind">Over budget</span>
            <span className="what">
              {lineWord(r.l.id)}: {crc(r.actual)} against {crc(r.budget)}
            </span>
            <span className="small muted">{crc(r.actual - r.budget)} over in {monthLong(month)}{soFar}.</span>
          </span>
          <Btn sm kind="outline" onClick={() => nav.go('cash', 'tab:entries')}>
            See entries
          </Btn>
        </div>
      ))}
      <div className="d-grid kpi">
        <Kpi label="Planned in" value={crcShort(inB)} color={MONEY.color} sentence={`Actual${soFar}: ${crc(inA)}.`} />
        <Kpi label="Planned out" value={crcShort(outB)} color={MONEY.color} sentence={`Actual${soFar}: ${crc(outA)}.`} />
        <Kpi label="Planned net" value={crcShort(inB - outB)} color={inB - outB < 0 ? RED : MONEY.color} sentence={`Actual${soFar}: ${crc(inA - outA)}.`} />
      </div>
      <Card title={`${monthLong(month)}, line by line`} flush>
        <div className="d-list">
          {rows.map((r) => (
            <button key={r.l.id} type="button" className="d-row" onClick={() => setEdit(r.l.id)}>
              <span className="main">
                <b>{lineWord(r.l.id)}</b>
                <small>
                  {r.l.kind === 'in' ? 'In' : 'Out'} · actual{soFar} {crc(r.actual)}
                  {r.budget > 0 ? ` · ${r.l.kind === 'out' ? (r.over ? `${crc(r.actual - r.budget)} over` : `${crc(r.budget - r.actual)} left`) : r.actual >= r.budget ? 'reached' : `${crc(r.budget - r.actual)} to go`}` : ''}
                </small>
                {r.budget > 0 && (
                  <span className="d-meter" aria-hidden="true">
                    <i style={{ width: `${Math.min(100, (r.actual / r.budget) * 100)}%`, background: r.over ? RED : MONEY.color }} />
                  </span>
                )}
              </span>
              <b className="num">{r.budget ? crc(r.budget) : <span className="muted">Not set</span>}</b>
            </button>
          ))}
        </div>
      </Card>
      <Card title="Start from the crop plan">
        <p>
          The plan at {sell}% sold (the {m.settings.wasteLinePct}% waste line) and today&apos;s prices is about {kgf(pw.kg)} and {crc(pw.crc)} a week: <b>{crc(seed.sales_fresh)}</b> of fresh sales a month. Electricity: the middle of the estimate, <b>{crc(seed.electricity)}</b> a month.
        </p>
        <p className="small muted">Kilos a block are Catawba&apos;s until you have 5 finished runs of a species. This overwrites those two lines for 12 months.</p>
        <TwoTap kind="outline" sm={false} disabled={s.busy} onYes={() => void s.run('BUDGET FILLED FROM THE PLAN', () => seedBudget(s.store, start, 12, seed), () => `Fresh sales and electricity set for 12 months from ${monthLong(start)}.`)}>
          Put these in all 12 months from {monthLong(start)}
        </TwoTap>
        {s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
      </Card>
      {sel && (
        <SheetForm
          title={`${lineWord(sel.l.id)}, ${monthLong(month)}`}
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'amount', label: 'Budget for the month', kind: 'number', money: true, decimal: false, step: 10000, hint: `Actual${soFar}: ${crc(sel.actual)}. 0 clears it.` },
            { key: 'all', label: `Same figure in all 12 months from ${monthLong(start)}`, kind: 'toggle', sub: 'The cash flow months.' },
          ]}
          initial={{ amount: sel.budget ? String(Math.round(sel.budget)) : '', all: false }}
          label={(v) => `BUDGET ${v.all ? '12 MONTHS' : month} ${lineLabel(sel.l.id)} ${Math.round(nv(v, 'amount') ?? 0)}`}
          save={(v) => (v.all ? fillBudget(s.store, start, 12, sel.l.id, nv(v, 'amount')) : setBudget(s.store, month, sel.l.id, nv(v, 'amount')))}
          done={(v) => `${lineWord(sel.l.id)}: ${crc(nv(v, 'amount') ?? 0)}${v.all ? ' a month for 12 months' : ` in ${monthLong(month)}`}.`}
          onClose={() => setEdit(null)}
        />
      )}
    </Page>
  )
}

// ---------- What-if ----------

type Typed = { bags: string; lost: string; sell: string; cpb: string; fixed: string; fund: string; varPct: string; supIva: string; shares: Record<string, string>; prices: Record<string, string> }

export function WhatIf({ f }: { f: Farm }) {
  const nav = useNav()
  const base = useGoalBase()
  const house = useHousehold()
  const start = (): Typed => ({
    bags: String(base.planBags),
    lost: String(base.input.lostPct ?? 0),
    sell: String(base.input.sellPct),
    cpb: '',
    fixed: house.farmFixed ? String(house.farmFixed) : '',
    fund: '',
    varPct: '60',
    supIva: String(IVA_RATES.suppliesPct),
    shares: Object.fromEntries(base.input.species.map((s) => [s.key, String(Math.round(s.sharePct * 10) / 10)])),
    prices: {},
  })
  const [t, setT] = useState<Typed>(start)
  const set = (patch: Partial<Typed>) => setT((o) => ({ ...o, ...patch }))
  const n = (s: string) => {
    const v = Number(s.replace(/[₡,\s]/g, ''))
    return s.trim() && Number.isFinite(v) ? v : null
  }
  const finished = useMemo(() => f.rec.recs.filter((x) => x.complete), [f.rec.recs])
  // The farm schedule's numbers as quick picks: this week's bags and every ramp step (Joseph 8 Dec 2026).
  const weekNow = weekPlanned(mondayOfDay(f.today), (d) => weekLines(d, getPlan(), f.sched), f.sched)
  const bagPicks = [...new Set([weekNow, ...rampSteps(f.sched.steps).map((s) => s.bags)].filter((b) => b > 0))].sort((a, b) => a - b)
  const input: WhatIfIn = {
    ...base.input,
    bagsPerWeek: n(t.bags) ?? 0,
    lostPct: n(t.lost) ?? 0,
    sellPct: n(t.sell) ?? 0,
    costPerBlock: n(t.cpb) ?? base.planPerBlock,
    powerVariablePct: n(t.varPct) ?? 60,
    fixedPerMonth: n(t.fixed) ?? 0,
    fundPerMonth: n(t.fund) ?? base.costs.fundMonth,
    species: base.input.species.map((s) => ({ ...s, sharePct: n(t.shares[s.key] ?? '') ?? 0, pricePerKg: n(t.prices[s.key] ?? '') ?? s.pricePerKg })),
  }
  const out = whatIf(input)
  const max = Math.max(50, Math.ceil(Math.max(input.bagsPerWeek, out.breakEvenBags ?? 0, base.planBags) * 1.6 / 10) * 10)
  const curve = useMemo(() => profitCurve(input, max, Math.max(1, Math.round(max / 30))), [JSON.stringify(input), max]) // eslint-disable-line react-hooks/exhaustive-deps
  const markAt = curve.reduce((best, p, i) => (Math.abs(p.bags - input.bagsPerWeek) < Math.abs(curve[best].bags - input.bagsPerWeek) ? i : best), 0)
  const [table, setTable] = useState(false)
  const year = Number(f.today.slice(0, 4))
  const goals = incomeGoals(house, input, year)
  const tax = taxPlan({ profitMonth: out.profitMonth, salesMonth: out.salesMonth, suppliesMonth: out.suppliesWeek * (52 / 12), powerMonth: out.powerMonth, fixedMonth: input.fixedPerMonth, year, ccssPct: house.ccssPct, iva: { suppliesPct: n(t.supIva) ?? IVA_RATES.suppliesPct } })
  const fx = f.money.fx.today.rate
  const changed = JSON.stringify(t) !== JSON.stringify(start())
  return (
    <Page title="What-if" sub="Change a number and the result follows. Nothing here is saved." actions={changed ? <Btn kind="outline" onClick={() => setT(start())}>Back to the plan</Btn> : undefined}>
      <div className="d-grid kpi">
        <Kpi label="Profit a month" value={crcShort(out.profitMonth)} color={out.profitMonth < 0 ? RED : MONEY.color} sentence={`Before CCSS and income tax: about ${crc(tax.inHandMonth)} in hand after them. About ${out.profitMonth < 0 ? 'minus ' : ''}US$${Math.round(Math.abs(out.profitMonth) / fx).toLocaleString('en-US')} at ₡${fx}${f.money.fx.state.warn ? ` (${f.money.fx.state.tag === 'OLD' ? 'an old rate' : 'the built-in rate'})` : ''}.`} />
        <Kpi label="Sales a month" value={crcShort(out.salesMonth)} color={MONEY.color} sentence={`${kgf(out.soldKgWeek)} sold a week of ${kgf(out.kgWeek)} picked.`} />
        <Kpi label="Costs a month" value={crcShort(out.costMonth)} color={MONEY.color} sentence={`Blocks ${crcShort(out.suppliesWeek * (52 / 12))}, power ${crcShort(out.powerMonth)}, equipment fund ${crcShort(out.fundWeek * (52 / 12))}, overheads ${crcShort(input.fixedPerMonth)}.`} />
        <Kpi label="Break-even" value={out.breakEvenBags === null ? 'Never' : `${Math.ceil(out.breakEvenBags)} bags`} color={out.breakEvenBags === null ? RED : MONEY.color} sentence={out.breakEvenBags === null ? 'Each bag costs more than it sells for at these numbers.' : 'a week, at this mix and these prices.'} />
      </div>
      <div className="d-grid halves">
        <Card title="Your numbers">
          <div className="d-formgrid">
            <NumField label="Bags a week" value={t.bags} onChange={(v) => set({ bags: v })} decimal={false} step={10} quick={bagPicks} hint={`The usual split: ${base.planBags}. This week: ${weekNow}. Quick picks are the ramp steps.`} />
            <NumField label="Blocks lost, %" value={t.lost} onChange={(v) => set({ lost: v })} step={1} hint={`Contamination target ${base.input.lostPct}%. A guess.`} />
            <NumField label="Crop sold, %" value={t.sell} onChange={(v) => set({ sell: v })} step={5} hint={`The waste line leaves ${base.input.sellPct}%. A guess.`} />
            <NumField label="Cost a block (supplies, hours, wear)" value={t.cpb} onChange={(v) => set({ cpb: v })} money decimal={false} step={100} hint={t.cpb ? 'Your figure.' : `Plan week: ${crc(base.planPerBlock)}${base.noCargoPrices ? '. Supplies have no prices yet, so this is too low.' : '.'}`} />
            <NumField label="Equipment fund a month" value={t.fund} onChange={(v) => set({ fund: v })} money decimal={false} step={10000} hint={t.fund ? 'Your figure.' : `Equipment fund: ${crc(base.costs.fundMonth)}${base.costs.fundUnpriced ? `, ${base.costs.fundUnpriced} ${base.costs.fundUnpriced === 1 ? 'item' : 'items'} with no cost yet` : ''}.`} />
            <NumField label="Other fixed costs a month" value={t.fixed} onChange={(v) => set({ fixed: v })} money decimal={false} step={10000} hint="Farm overheads: accountant, permits, insurance, paid help." />
            <NumField label="Power that grows with bags, %" value={t.varPct} onChange={(v) => set({ varPct: v })} step={5} hint={`The bill at ${base.planBags} bags: ${crc(base.input.powerAtPlan)}. A guess.`} />
          </div>
        </Card>
        <Card title="Profit at other bag counts" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'what-if-profit', rows: [['Bags a week', 'Sales a month (CRC)', 'Costs a month (CRC)', 'Profit a month (CRC)'], ...curve.map((p) => [p.bags, Math.round(p.sales), Math.round(p.cost), Math.round(p.profit)])] }} />}>
          {table ? (
            <MiniTable head={['Bags a week', 'Sales', 'Costs', 'Profit']} rows={curve.map((p) => [p.bags, crc(p.sales), crc(p.cost), crc(p.profit)])} />
          ) : (
            <LineChart
              labels={curve.map((p) => String(p.bags))}
              series={[
                { key: 'sales', name: 'Sales', color: MONEY.color, values: curve.map((p) => p.sales) },
                { key: 'cost', name: 'Costs', color: '#7A847F', values: curve.map((p) => p.cost), dashed: true },
                { key: 'profit', name: 'Profit', color: '#151A18', values: curve.map((p) => p.profit) },
              ]}
              fmt={crcShort}
              label="Sales, costs and profit a month by bags a week"
              refLine={{ value: 0, text: 'Break-even' }}
              mark={markAt}
            />
          )}
          <div className="d-legend">
            <span><i style={{ background: MONEY.color }} />Sales</span>
            <span><i style={{ background: '#7A847F' }} />Costs (dashed)</span>
            <span><i style={{ background: '#151A18' }} />Profit</span>
          </div>
          <p className="small muted">Bags a week along the bottom, a month up the side. The dot is your {input.bagsPerWeek} bags.</p>
        </Card>
      </div>
      <Card title="Mix and prices">
        <div className="d-list">
          {out.rows.map((r) => {
            const fig = figuresFor(r.key, finished)
            const def = salePrice(r.key, 'fresh', f.rt).price
            return (
              <div key={r.key} className="d-wi-sp">
                <span className="who">
                  <SpeciesBadge species={r.key} />
                  <span>
                    <b>{speciesLook(r.key).name}</b>
                    <small className="muted">
                      {r.bags} bags · {fig.kgPerBlock === null ? 'no kilos a block yet' : `${fig.kgPerBlock.toFixed(2)} kg a block (${fig.src === 'OWN' ? 'yours' : 'Catawba'})`} · {kgf(r.kg)} · {crc(r.sales)} a week
                    </small>
                  </span>
                </span>
                <NumField label="Mix, %" value={t.shares[r.key] ?? ''} onChange={(v) => set({ shares: { ...t.shares, [r.key]: v } })} step={1} />
                <NumField label="Price a kilo" value={t.prices[r.key] ?? ''} onChange={(v) => set({ prices: { ...t.prices, [r.key]: v } })} money decimal={false} step={500} hint={t.prices[r.key] ? 'Your figure.' : def ? `Price book: ${crc(def)}` : 'Type one.'} />
              </div>
            )
          })}
        </div>
        {Math.abs(out.sharesPct - 100) > 0.5 && <p className="small muted">The mix adds to {out.sharesPct.toFixed(1)}%, so it is scaled to 100%.</p>}
        <p className="small muted">The price is what you keep after IVA. A business pays the IVA on top; at the feria it is inside the final price, so for feria kilos use the final price divided by {(1 + DEFAULT_IVA_PCT / 100).toFixed(2)}.</p>
      </Card>
      <CostsCounted out={out} input={input} base={base} typedCost={!!t.cpb} />
      <Card title="Your taxes at these numbers" right={<Btn sm kind="quiet" onClick={() => nav.go('tax')}>Tax calendar</Btn>}>
        <div className="d-facts wide">
          <div>
            <b>{crc(tax.ccss.month)}</b>
            <span>your CCSS a month, {tax.ccss.auto ? `${tax.ccss.pct}% from the CCSS scale${tax.ccss.base > Math.max(0, out.profitMonth) ? ' on the minimum income' : ''}` : `your ${tax.ccss.pct}%`}</span>
          </div>
          <div>
            <b>{crc(tax.incomeTaxYear)}</b>
            <span>income tax a year (form D-101, due 15 March): {crc(tax.incomeTaxMonth)} a month to put aside</span>
          </div>
          <div>
            <b>{crc(Math.abs(tax.iva.perReturn))}</b>
            <span>IVA {tax.iva.perReturn < 0 ? 'in your favour' : 'to pay'} each four months (form 151): {crc(tax.iva.charged)} charged a month less {crc(tax.iva.credit)} paid on purchases</span>
          </div>
          <div>
            <b>{crc(tax.setAsideMonth)}</b>
            <span>to put aside each month for CCSS, income tax and IVA</span>
          </div>
          <div>
            <b style={{ color: tax.inHandMonth < 0 ? RED : undefined }}>{crc(tax.inHandMonth)}</b>
            <span>in hand a month after CCSS and income tax{tax.effectivePct === null ? '' : ` (${tax.effectivePct.toFixed(1)}% of the profit goes to them)`}</span>
          </div>
        </div>
        <div className="d-formgrid" style={{ marginTop: 12 }}>
          <NumField label="IVA paid on supplies, %" value={t.supIva} onChange={(v) => set({ supIva: v })} step={1} hint="1% for inputs on the PYMPA lists, 13% if not, 0 with no e-invoice. A guess." />
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>For your accountant to confirm:</p>
        <ul className="d-bullets small muted">
          {TAX_ASSUMPTIONS.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
        <p className="small muted">
          A plan, not tax advice. Your CCSS percentage lives on Household goal; blank uses the CCSS scale.
          {tax.bandsExact ? '' : ` No income tax bands for ${year} yet, so ${tax.bandsYear} stands in.`}
        </p>
      </Card>
      <Card title="Income goal: bags a week that pay the household" right={<Btn sm kind="quiet" onClick={() => nav.go('household')}>Household goal</Btn>}>
        {goals.every((g) => !g.tax) ? (
          <Empty text="Type what home needs each month on Household goal, and this shows the bags a week that pay for it at the numbers above." action="Household goal" onAction={() => nav.go('household')} />
        ) : (
          <GoalTable goals={goals} />
        )}
      </Card>
    </Page>
  )
}

/** Every cost in the bags-needed sum, one line each: what a bag leaves, and the fixed costs it must pay for. */
function CostsCounted({ out, input, base, typedCost }: { out: ReturnType<typeof whatIf>; input: WhatIfIn; base: ReturnType<typeof useGoalBase>; typedCost?: boolean }) {
  const nav = useNav()
  const perBag = out.bags > 0 ? out.salesWeek / out.bags : null
  const c = base.costs
  const parts = [`substrate, bags and spawn ${crc(c.consumables)}`, c.labour ? `hours ${crc(c.labour)}` : '', c.wear ? `wear ${crc(c.wear)}` : ''].filter(Boolean).join(', ')
  return (
    <Card title="Every cost counted" right={<Btn sm kind="quiet" onClick={() => nav.go('reserve')}>Equipment fund</Btn>}>
      <div className="d-facts wide">
        <div><b>{perBag === null ? '-' : crc(perBag)}</b><span>one bag sells for, at this mix, kilos sold and prices</span></div>
        <div><b>{crc(input.costPerBlock)}</b><span>supplies a bag{typedCost ? ' (your figure)' : `: ${parts}`}</span></div>
        <div><b>{crc(out.powerPerBag)}</b><span>power one more bag adds ({input.powerVariablePct}% of the ICE bill grows with bags)</span></div>
        <div><b style={{ color: out.marginPerBag < 0 ? RED : undefined }}>{crc(out.marginPerBag)}</b><span>each bag leaves to pay the fixed costs and you</span></div>
        <div><b>{crc(out.fixedMonth)}</b><span>fixed a month: {crc(out.powerFixedMonth)} of the ICE bill that stays, {crc(out.fundWeek * (52 / 12))} equipment fund, {crc(input.fixedPerMonth)} farm overheads</span></div>
      </div>
      <p className="small muted">Bags needed = (fixed costs + what the farm must clear) ÷ what each bag leaves. Supply prices come from Stock (your batch cost sheet until you type newer ones), the fund from Equipment fund (your build and lab-order sheets), the ICE bill from the Price book. Wear in the price book is left out while the fund is counted, so nothing counts twice.</p>
      {base.noCargoPrices && <p className="small" style={{ color: RED }}>Stock has no supply prices, so supplies a bag are too low.</p>}
    </Card>
  )
}

function GoalTable({ goals }: { goals: ReturnType<typeof incomeGoals> }) {
  return (
    <div className="d-goals">
      {goals.map((g) => (
        <div key={g.k} className="d-goal">
          <span className="name">{plain(g.name)}</span>
          {!g.tax ? (
            <span className="muted small">Nothing typed for this one.</span>
          ) : (
            <>
              <b className="big num" style={{ color: g.need ? undefined : RED }}>{g.need ? `${g.need.bags} bags` : 'Never'}</b>
              <span className="small">{g.need ? `a week, ${kgf(g.need.out.soldKgWeek)} to sell, ${g.need.carts} steam ${g.need.carts === 1 ? 'cart' : 'carts'}` : 'at these numbers'}</span>
              <span className="small muted">
                {crc(g.home)} in hand a month. The farm must clear {crc(g.tax.beforeAllYear / 12)} ({g.tax.effectivePct.toFixed(0)}% to income tax and CCSS at {g.tax.ccssPct}%{g.tax.ccssAuto ? ', the CCSS scale' : ', your figure'}).
              </span>
            </>
          )}
        </div>
      ))}
    </div>
  )
}

// ---------- Household goal ----------

export function HouseholdGoal({ f }: { f: Farm }) {
  const store = useStore()
  const s = useSave()
  const nav = useNav()
  const h = useHousehold()
  const base = useGoalBase()
  const [k, setK] = useState(0)
  const [edit, setEdit] = useState<string | null>(null)
  const [names, setNames] = useState(false)
  const [setup, setSetup] = useState(false)
  const year = Number(f.today.slice(0, 4))
  const bands = bandsFor(year)
  const input = { ...base.input, fixedPerMonth: h.farmFixed }
  const planOut = whatIf(input)
  const planInHand = inHandFrom(planOut.profitMonth, year, h.ccssPct)
  const goals = incomeGoals(h, input, year)
  const moves = useTable<{ id: string; day: string; line: string; amount_crc: number }>('cash_moves')
  const draw = drawPerMonth(moves, f.today)
  const sel = h.lines.find((l) => l.id === edit) ?? null
  const yearly = h.lines.filter((l) => l.per === 'year' && l.amounts[k] > 0)
  return (
    <Page title="Household goal" sub="What home needs in hand each month, and the bags a week that pay for it after CCSS and income tax." actions={<Btn kind="primary" onClick={() => setEdit('new')}>Add a line</Btn>}>
      {goals.some((g) => g.tax) ? <GoalTable goals={goals} /> : <p className="muted">Type what each line costs below. The bags a week that pay for each scenario show here.</p>}
      <CostsCounted out={whatIf({ ...input, bagsPerWeek: goals[k].need?.bags ?? base.planBags })} input={input} base={base} />
      <div className="d-grid kpi">
        <Kpi label="Today's plan clears" value={crcShort(planOut.profitMonth)} color={planOut.profitMonth < 0 ? RED : MONEY.color} sentence={`a month at ${base.planBags} bags a week: about ${crc(planInHand)} in hand after CCSS and tax.`} onClick={() => nav.go('whatif')} />
        <Kpi label="Taken out for home" value={draw ? crcShort(draw.avg) : '-'} color={MONEY.color} sentence={draw ? `a month over the last ${draw.months} full ${draw.months > 1 ? 'months' : 'month'}${goals[k].home > 0 ? `, against ${crc(goals[k].home)} needed` : ''}.` : 'Log money taken for home as owner’s pay under Spending.'} />
        <Kpi label="Your CCSS" value={`${ccssMonth(planOut.profitMonth, year, h.ccssPct).pct}%`} color={MONEY.color} sentence={`${h.ccssPct ? 'Your figure' : 'From the CCSS scale for independent workers'}, at today's plan. Farm overheads ${crc(h.farmFixed)} a month.`} onClick={() => setSetup(true)} />
      </div>
      <Card
        title="Lines"
        right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Segmented value={k} onPick={setK} label="Scenario" options={h.names.map((nm, i) => ({ id: i, label: plain(nm) }))} />
            <Btn sm kind="quiet" onClick={() => setNames(true)}>
              Rename
            </Btn>
          </div>
        }
        flush
      >
        <div className="d-list">
          {h.lines.map((l) => (
            <button key={l.id} type="button" className="d-row" onClick={() => setEdit(l.id)} style={l.kind === 'farm' ? { opacity: 0.65 } : undefined}>
              <span className="main">
                <b>{plain(l.label)}</b>
                <small>
                  {l.per === 'year' ? `A year, ${crc(perMonth(l, k))} a month` : 'A month'}
                  {l.kind === 'farm' ? ' · farm cost, not added' : ''}
                </small>
              </span>
              <b className="num">{l.amounts[k] ? crc(l.amounts[k]) : <span className="muted">-</span>}</b>
            </button>
          ))}
          <div className="d-row d-total">
            <span className="main">
              <b>Home total a month</b>
              {goals[k].farm > 0 && <small>Farm lines {crc(goals[k].farm)}: already farm costs, not added.</small>}
            </span>
            <b className="num">{crc(goals[k].home)}</b>
          </div>
        </div>
      </Card>
      {yearly.length > 0 && <p className="small muted">Yearly lines count one twelfth: {yearly.map((l) => `${plain(l.label)} ${crc(perMonth(l, k))}`).join(', ')}.</p>}
      <Card title="Check the list">
        <ul className="d-bullets">
          {HOUSE_CHECKS.map((c) => (
            <li key={c}>{plain(c)}</li>
          ))}
        </ul>
        <p className="small muted">
          Income tax: persona física bands for {bands.year}
          {bands.exact ? '' : ` (no table for ${year} yet, so the newest is used)`}, on a full year of profit; your own CCSS (the CCSS scale unless you typed a figure) comes off first. A plan, not tax advice: your accountant files the real figures.
        </p>
      </Card>
      {(sel || edit === 'new') && (
        <SheetForm
          title={sel ? plain(sel.label) : 'Add a line'}
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'label', label: 'Line', kind: 'text', placeholder: 'For example: rent' },
            { key: 'per', label: 'Paid', kind: 'seg', options: [{ id: 'month', label: 'A month' }, { id: 'year', label: 'A year' }] },
            { key: 'kind', label: 'Counts as', kind: 'seg', options: [{ id: 'home', label: 'Home' }, { id: 'farm', label: 'Farm cost (not added)' }] },
            ...Array.from({ length: SCENARIOS }, (_, i) => ({ key: `a${i}`, label: plain(h.names[i]), kind: 'number' as const, money: true, decimal: false, step: 5000, optional: true })),
          ]}
          initial={{ label: sel ? plain(sel.label) : '', per: sel?.per ?? 'month', kind: sel?.kind ?? 'home', ...Object.fromEntries(Array.from({ length: SCENARIOS }, (_, i) => [`a${i}`, sel?.amounts[i] ? String(sel.amounts[i]) : ''])) }}
          label={(v) => `${sv(v, 'label').toUpperCase()} SAVED`}
          save={(v) => {
            const line: HouseLine = { ...(sel ?? newLine(sv(v, 'label'))), label: sv(v, 'label').toUpperCase(), per: sv(v, 'per') === 'year' ? 'year' : 'month', kind: sv(v, 'kind') === 'farm' ? 'farm' : 'home', amounts: Array.from({ length: SCENARIOS }, (_, i) => Math.max(0, nv(v, `a${i}`) ?? 0)) }
            return saveHousehold(store, { ...h, lines: sel ? h.lines.map((x) => (x.id === sel.id ? line : x)) : [...h.lines, line] })
          }}
          done={(v) => `${sv(v, 'label')} saved.`}
          extra={sel ? { label: 'Remove this line', run: () => saveHousehold(store, { ...h, lines: h.lines.filter((x) => x.id !== sel.id) }), done: `${plain(sel.label)} removed.`, undoLabel: `${sel.label} REMOVED` } : undefined}
          onClose={() => setEdit(null)}
        />
      )}
      {names && (
        <SheetForm
          title="Scenario names"
          section={MONEY}
          today={f.today}
          fields={h.names.map((_, i) => ({ key: `n${i}`, label: `Scenario ${i + 1}`, kind: 'text' as const }))}
          initial={Object.fromEntries(h.names.map((nm, i) => [`n${i}`, plain(nm)]))}
          label={() => 'SCENARIOS RENAMED'}
          save={(v) => saveHousehold(store, { ...h, names: h.names.map((_, i) => sv(v, `n${i}`).toUpperCase()) })}
          done={() => 'Scenarios renamed.'}
          onClose={() => setNames(false)}
        />
      )}
      {setup && (
        <SheetForm
          title="CCSS and farm overheads"
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'ccss', label: 'Your CCSS, % of income (only if CCSS set you one)', kind: 'number', unit: '%', step: 0.5, optional: true, hint: 'Blank works it out from the CCSS scale for independent workers: 7.05% to 19.11% by income, never less than the minimum. Type a figure only if CCSS gave you a different one.' },
            { key: 'fixed', label: 'Farm overheads a month', kind: 'number', money: true, decimal: false, step: 10000, optional: true, hint: 'Accountant, permits, insurance, paid help, farm phone and internet.' },
          ]}
          initial={{ ccss: h.ccssPct ? String(h.ccssPct) : '', fixed: h.farmFixed ? String(h.farmFixed) : '' }}
          label={() => 'CCSS AND OVERHEADS SAVED'}
          save={(v) => saveHousehold(store, { ...h, ccssPct: nv(v, 'ccss'), farmFixed: Math.max(0, nv(v, 'fixed') ?? 0) })}
          done={() => 'Saved.'}
          onClose={() => setSetup(false)}
        />
      )}
      {s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
    </Page>
  )
}
