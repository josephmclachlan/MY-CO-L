import { SourceFilter } from './Sources'
import { useMemo, useState } from 'react'
import { addMonths, breakEven, monthOf, pnlMonth, type PnlRow } from '../../lib/money'
import { avgKgPerBlock } from '../../lib/kgblock'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { Card, Kpi, crc, crcShort, monthLong, monthShort } from '../ui/kit'
import { ChartTools, MiniTable, PairChart } from '../ui/charts'
import { Page } from '../ui/page'
import { IconBtn } from '../ui/kit'
import { moneyLine } from '../plain'

const MONEY = sectionById('money')

export function MonthStep({ month, setMonth, max }: { month: string; setMonth: (m: string) => void; max: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <IconBtn name="back" label="Month before" onClick={() => setMonth(addMonths(month, -1))} />
      <b style={{ minWidth: 130, textAlign: 'center' }}>{monthLong(month)}</b>
      <IconBtn name="next" label="Month after" onClick={() => month < max && setMonth(addMonths(month, 1))} />
    </div>
  )
}

function Lines({ rows, head }: { rows: PnlRow[]; head: string }) {
  const shown = rows.filter((r) => r.actual || r.budget)
  if (!shown.length) return <p className="small muted">No {head.toLowerCase()} this month.</p>
  return <MiniTable head={[head, 'Actual', 'Budget', 'Better (+) or worse (−)']} rows={shown.map((r) => [moneyLine(r.line, r.label), crc(r.actual), r.budget ? crc(r.budget) : '-', r.budget ? `${r.better >= 0 ? '+' : '−'}${crc(Math.abs(r.better))}` : '-'])} />
}

export function Pnl({ f }: { f: Farm }) {
  const m = f.money.view
  const now = monthOf(f.today)
  const [month, setMonth] = useState(now)
  const [table, setTable] = useState(false)
  const p = pnlMonth(month, m.pnl, m.bud, m.sales)
  const year = useMemo(() => Array.from({ length: 12 }, (_, i) => addMonths(now, i - 11)).map((x) => pnlMonth(x, m.pnl, m.bud, m.sales)), [now, m.pnl, m.bud, m.sales])
  const be = useMemo(() => {
    const last3 = [1, 2, 3].map((i) => addMonths(now, -i)).reverse()
    return breakEven(last3, m.pnl, m.sales, avgKgPerBlock(f.rec.recs))
  }, [now, m.pnl, m.sales, f.rec.recs])
  return (
    <Page title="Profit and loss" sub="Sales minus costs, in the month they happened. Sales are before IVA. Profit is before income tax and before what you take home." actions={<MonthStep month={month} setMonth={setMonth} max={now} />}>
      <SourceFilter f={f} />
      <div className="d-grid kpi">
        <Kpi label="Sales" value={crcShort(p.revenue)} color={MONEY.color} sentence={p.budgetRevenue ? `Budget ${crcShort(p.budgetRevenue)}.` : 'No budget set.'} />
        <Kpi label="Costs" value={crcShort(p.cost)} color={MONEY.color} sentence={p.budgetCost ? `Budget ${crcShort(p.budgetCost)}.` : 'No budget set.'} />
        <Kpi label="Profit" value={crcShort(p.profit)} color={p.profit < 0 ? '#B42318' : MONEY.color} sentence={p.marginPct === null ? 'No sales yet.' : `${Math.round(p.marginPct)}% of sales.`} up={p.profit < 0 ? false : null} />
        <Kpi label="Break-even" value={be.kgPerMonth === null ? '-' : `${Math.round(be.kgPerMonth)} kg`} color={MONEY.color} sentence={be.kgPerMonth === null ? 'Not enough months of sales and costs yet.' : `a month${be.blocksPerWeek ? `, about ${Math.round(be.blocksPerWeek)} blocks a week` : ''}. From the last 3 months.`} />
      </div>
      <Card title="Sales and costs, last 12 months" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'profit-and-loss-12-months', rows: [['Month', 'Sales (CRC)', 'Costs (CRC)', 'Profit (CRC)'], ...year.map((y) => [y.month, Math.round(y.revenue), Math.round(y.cost), Math.round(y.profit)])] }} />}>
        {table ? (
          <MiniTable head={['Month', 'Sales', 'Costs', 'Profit']} rows={year.map((y) => [monthLong(y.month), crc(y.revenue), crc(y.cost), crc(y.profit)])} />
        ) : (
          <PairChart labels={year.map((y) => monthShort(y.month))} a={year.map((y) => y.revenue)} b={year.map((y) => y.cost)} aName="Sales" bName="Costs" color={MONEY.color} fmt={crcShort} label="Sales and costs by month, with profit as a line" line={year.map((y) => y.profit)} lineName="Profit" onPick={(i) => setMonth(year[i].month)} />
        )}
      </Card>
      <div className="d-grid halves">
        <Card title="Money in">
          <Lines rows={p.income} head="Line" />
        </Card>
        <Card title="Costs">
          <Lines rows={p.costs} head="Line" />
        </Card>
      </div>
    </Page>
  )
}
