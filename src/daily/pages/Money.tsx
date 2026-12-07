import { useMemo, useState } from 'react'
import { addMonths, breakEven, cashFlow, lineLabel, monthOf, pnlMonth, type PnlRow } from '../../lib/money'
import { avgKgPerBlock } from '../../lib/kgblock'
import { calendar } from '../../lib/compliance'
import { useTable } from '../../store/StoreContext'
import type { ComplianceItem, Filing } from '../../lib/compliance'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Btn, Card, Kpi, crc, crcShort, monthLong, monthShort, dayShort, Empty } from '../ui/kit'
import { ChartTools, MiniTable, PairChart } from '../ui/charts'
import { Page } from '../ui/page'
import { IconBtn } from '../ui/kit'
import { plain } from '../plain'

const MONEY = sectionById('money')

function MonthStep({ month, setMonth, max }: { month: string; setMonth: (m: string) => void; max: string }) {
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
  return <MiniTable head={[head, 'Actual', 'Budget', 'Better (+) or worse (−)']} rows={shown.map((r) => [plain(r.label), crc(r.actual), r.budget ? crc(r.budget) : '-', r.budget ? `${r.better >= 0 ? '+' : '−'}${crc(Math.abs(r.better))}` : '-'])} />
}

export function Pnl({ f }: { f: Farm }) {
  const m = f.money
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

export function Cash({ f }: { f: Farm }) {
  const nav = useNav()
  const m = f.money
  const now = monthOf(f.today)
  const [table, setTable] = useState(false)
  const cf = useMemo(() => cashFlow(m.cash, m.bud, m.settings.startMonth ?? now, f.today, m.settings.openingCash, m.settings.floorMonths), [m.cash, m.bud, m.settings, now, f.today])
  const nowM = cf.months.find((x) => x.basis === 'NOW')
  const spending = useMemo(() => [...m.moves].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 12), [m.moves])
  return (
    <Page title="Cash flow" sub="Cash in and out each month. Months to come use the budget." actions={<Btn kind="primary" onClick={() => nav.open('spend')}>Spending</Btn>}>
      <div className="d-grid kpi">
        <Kpi label="Cash now" value={crcShort(nowM?.end ?? cf.opening)} color={MONEY.color} sentence="End of this month so far." up={(nowM?.end ?? cf.opening) < cf.floor ? false : null} />
        <Kpi label="Lowest point ahead" value={cf.low ? crcShort(cf.low.end) : '-'} color={cf.low && cf.low.end < cf.floor ? '#B42318' : MONEY.color} sentence={cf.low ? monthLong(cf.low.month) : 'No months ahead.'} />
        <Kpi label="Cash floor" value={crcShort(cf.floor)} color={MONEY.color} sentence={`${m.settings.floorMonths} months of running costs.`} />
      </div>
      <Card title="Money in and out by month" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'cash-flow', rows: [['Month', 'Basis', 'In (CRC)', 'Out (CRC)', 'Cash at month end (CRC)'], ...cf.months.map((x) => [x.month, x.basis, Math.round(x.cashIn), Math.round(x.cashOut), Math.round(x.end)])] }} />}>
        {table ? (
          <MiniTable head={['Month', 'In', 'Out', 'Cash at end']} rows={cf.months.map((x) => [`${monthLong(x.month)}${x.basis === 'PLAN' ? ' (plan)' : ''}`, crc(x.cashIn), crc(x.cashOut), crc(x.end)])} />
        ) : (
          <PairChart labels={cf.months.map((x) => monthShort(x.month))} a={cf.months.map((x) => x.cashIn)} b={cf.months.map((x) => x.cashOut)} aName="Money in" bName="Money out" color={MONEY.color} fmt={crcShort} label="Money in and out by month, with cash at the end of each month" line={cf.months.map((x) => x.end)} lineName="Cash at month end" />
        )}
      </Card>
      <Card title="Latest spending" right={<Btn sm kind="quiet" onClick={() => nav.toTerminal('cash')}>All of it in the Terminal</Btn>}>
        {spending.length ? <MiniTable head={['Day', 'What for', 'Amount']} rows={spending.map((s) => [dayShort(s.day), plain(lineLabel(s.line)), crc(s.amount_crc)])} /> : <Empty text="No spending logged yet." action="Spending" onAction={() => nav.open('spend')} />}
      </Card>
    </Page>
  )
}

export function Tax({ f }: { f: Farm }) {
  const nav = useNav()
  const filings = useTable<Filing>('tax_filings')
  const items = useTable<ComplianceItem>('compliance_items')
  const rows = useMemo(() => calendar({ today: f.today, filings, items, aheadDays: 120 }), [f.today, filings, items])
  const tone = (s: string) => (s === 'OVERDUE' ? 'var(--d-alarm)' : s === 'TODAY' || s === 'SOON' ? 'var(--d-soon)' : s === 'FILED' ? 'var(--d-good)' : 'var(--d-muted)')
  const word: Record<string, string> = { FILED: 'Filed', OVERDUE: 'Late', TODAY: 'Due today', SOON: 'Due soon', LATER: 'Later' }
  return (
    <Page title="Tax calendar" sub="Returns, permits and renewals for the next four months. Filing late costs a fine even with nothing to pay." actions={<Btn kind="outline" onClick={() => nav.toTerminal('tax')}>Mark filed in the Terminal</Btn>}>
      <Card flush>
        <div className="d-list">
          {rows.map((r) => (
            <div key={r.key} className="d-row" style={{ padding: '10px 16px' }}>
              <span className="main">
                <b>{plain(r.name)}</b>
                <small>Due {dayShort(r.due)}{r.left > 0 && r.state !== 'FILED' ? `, in ${r.left} days` : ''}</small>
              </span>
              <span className="d-chip" style={{ color: tone(r.state), background: 'var(--d-surface-2)' }}>{word[r.state] ?? r.state}</span>
            </div>
          ))}
          {!rows.length && <p className="muted" style={{ padding: 16 }}>Nothing due in the next four months.</p>}
        </div>
      </Card>
    </Page>
  )
}
