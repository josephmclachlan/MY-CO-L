import { useMemo, useState } from 'react'
import { addMonths, monthOf } from '../../lib/money'
import { PAY_LABEL, PAY_SOURCES, fromFirstSale, sourceMonths, sourceText, sourceVariance, type PaySource } from '../../lib/paymethod'
import { setSaleSource, toggleSaleSource } from '../../store/useSaleSource'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { Card, Kpi, crc, crcShort, monthLong, monthShort } from '../ui/kit'
import { ChartTools, LineChart, MiniTable, PartBar, StackChart } from '../ui/charts'
import { Page } from '../ui/page'

// Payment sources (Joseph, 8 Dec 2026): money in by cash, SINPE, card and transfer; the mix each month and how each
// method moves against its own average. Also the payment filter used on Profit and loss, Cash flow, Sales log and
// Sales trends. Logic in src/lib/paymethod.ts. Taxes never use the filter.

const MONEY = sectionById('money')
export const PAY_COLOR: Record<PaySource, string> = { cash: '#2E7D4F', sinpe: '#1F5FAD', card: '#B5478A', transfer: '#C27C0E', unset: '#9AA3A0' }

/** Chips to show only sales paid certain ways. Empty = all. */
export function SourceFilter({ f }: { f: Farm }) {
  const sel = f.money.source
  return (
    <div style={{ display: 'grid', gap: 6, marginBottom: 14 }}>
      <div className="d-chips" role="group" aria-label="Show sales paid by">
        <button type="button" className={`d-fchip${!sel.length ? ' on' : ''}`} aria-pressed={!sel.length} onClick={() => setSaleSource([])}>
          All payments
        </button>
        {PAY_SOURCES.map((p) => (
          <button key={p} type="button" className={`d-fchip${sel.includes(p) ? ' on' : ''}`} aria-pressed={sel.includes(p)} onClick={() => toggleSaleSource(sel, p)}>
            <i aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: PAY_COLOR[p], display: 'inline-block' }} />
            {PAY_LABEL[p]}
          </button>
        ))}
      </div>
      {f.money.filtered && (
        <p className="small" role="status" style={{ color: 'var(--d-sec-deep)' }}>
          Showing only sales paid by {sourceText(sel)}. Costs are still all costs. Taxes (What-if, Tax calendar) always count every sale.
        </p>
      )}
    </div>
  )
}

export function Sources({ f }: { f: Farm }) {
  const m = f.money.view
  const now = monthOf(f.today)
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => addMonths(now, i - 11)), [now])
  const rows = useMemo(() => fromFirstSale(sourceMonths(m.sales, months)), [m.sales, months])
  const dayNo = Number(f.today.slice(8, 10))
  const vari = useMemo(() => sourceVariance(sourceMonths(m.sales, months.slice(months.indexOf(rows[0].month)), dayNo)), [m.sales, months, dayNo, rows])
  const [table, setTable] = useState(false)
  const [shareTable, setShareTable] = useState(false)
  const last = rows[rows.length - 1]
  const year = rows.reduce((n, r) => n + r.total, 0)
  const used = PAY_SOURCES.filter((p) => rows.some((r) => r.by[p] > 0))
  const unset = rows.reduce((n, r) => n + r.by.unset, 0)
  const top = vari.filter((v) => v.source !== 'unset' && v.now > 0).sort((a, b) => b.now - a.now)[0] ?? null
  return (
    <Page title="Payment sources" sub="What buyers paid, IVA included, by how they paid: cash, SINPE, card or transfer.">
      <SourceFilter f={f} />
      <div className="d-grid kpi">
        {vari.length ? (
          vari.map((v) => (
            <Kpi
              key={v.source}
              label={PAY_LABEL[v.source]}
              value={crcShort(v.now)}
              color={PAY_COLOR[v.source]}
              change={v.diffPct === null ? undefined : `${v.diffPct >= 0 ? '+' : ''}${v.diffPct.toFixed(0)}%`}
              up={v.diff === null ? null : v.diff >= 0}
              sentence={`${v.sharePct.toFixed(0)}% of ${monthLong(now)} so far.${v.avg === null ? '' : ` The same ${dayNo} days of earlier months averaged ${crc(v.avg)}.`}`}
            />
          ))
        ) : (
          <Kpi label="Sales" value="-" color={MONEY.color} sentence="No sales in the last 12 months." />
        )}
      </div>
      {last.total > 0 && (
        <Card title={`${monthLong(now)} so far: ${crc(last.total)}`}>
          <PartBar label={`${monthLong(now)} by payment method`} parts={used.filter((p) => last.by[p] > 0).map((p) => ({ key: p, value: last.by[p], color: PAY_COLOR[p], name: `${PAY_LABEL[p]} ${crc(last.by[p])}` }))} />
          {top && <p className="small muted" style={{ marginTop: 8 }}>Most of it came by {top.source === 'sinpe' ? 'SINPE' : PAY_LABEL[top.source].toLowerCase()}.</p>}
        </Card>
      )}
      <Card
        title={rows.length < 12 ? `Each month since ${monthLong(rows[0].month)}, by payment method` : 'Each month, by payment method'}
        right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'payment-sources-12-months', rows: [['Month', ...used.map((p) => `${PAY_LABEL[p]} (CRC)`), 'Total (CRC)'], ...rows.map((r) => [r.month, ...used.map((p) => Math.round(r.by[p])), Math.round(r.total)])] }} />}
      >
        {year <= 0 ? (
          <p className="muted">No sales in the last 12 months.</p>
        ) : table ? (
          <MiniTable head={['Month', ...used.map((p) => PAY_LABEL[p]), 'Total']} rows={rows.map((r) => [monthLong(r.month), ...used.map((p) => crc(r.by[p])), crc(r.total)])} />
        ) : (
          <StackChart
            label="Sales each month, stacked by payment method"
            fmt={crcShort}
            stacks={rows.map((r) => ({ key: r.month, label: monthShort(r.month), parts: used.map((p) => ({ key: p, value: r.by[p], color: PAY_COLOR[p], name: PAY_LABEL[p] })), read: `${monthLong(r.month)}: ${crc(r.total)}${used.map((p) => (r.by[p] ? `, ${PAY_LABEL[p]} ${crc(r.by[p])}` : '')).join('')}` }))}
          />
        )}
      </Card>
      <Card
        title="Share of sales, month by month"
        right={<ChartTools asTable={shareTable} onTable={setShareTable} csv={{ name: 'payment-sources-share', rows: [['Month', ...used.map((p) => `${PAY_LABEL[p]} (%)`)], ...rows.map((r) => [r.month, ...used.map((p) => (r.total ? Math.round((r.by[p] / r.total) * 1000) / 10 : 0))])] }} />}
      >
        {year <= 0 ? (
          <p className="muted">No sales in the last 12 months.</p>
        ) : shareTable ? (
          <MiniTable head={['Month', ...used.map((p) => PAY_LABEL[p])]} rows={rows.map((r) => [monthLong(r.month), ...used.map((p) => (r.total ? `${((r.by[p] / r.total) * 100).toFixed(0)}%` : '-'))])} />
        ) : (
          <LineChart
            label="Share of each month's sales by payment method, percent"
            labels={rows.map((r) => monthShort(r.month))}
            series={used.map((p) => ({ key: p, name: PAY_LABEL[p], color: PAY_COLOR[p], values: rows.map((r) => (r.total ? (r.by[p] / r.total) * 100 : null)) }))}
            fmt={(v) => `${Math.round(v)}%`}
            legend
          />
        )}
        <p className="small muted">A line climbing means more of the money comes that way. Months with no sales are left blank.</p>
      </Card>
      <Card title={`Variance: the first ${dayNo} days of ${monthLong(now)} against the same days before`}>
        {vari.length ? (
          <MiniTable
            head={['Paid by', 'This month so far', 'Same days, average before', 'Change', 'Share now', 'Share before', 'Lowest / highest month']}
            rows={vari.map((v) => [
              PAY_LABEL[v.source],
              crc(v.now),
              v.avg === null ? '-' : crc(v.avg),
              v.diff === null ? '-' : `${v.diff >= 0 ? '▲ +' : '▼ −'}${crc(Math.abs(v.diff))}${v.diffPct === null ? '' : ` (${v.diffPct >= 0 ? '+' : ''}${v.diffPct.toFixed(0)}%)`}`,
              `${v.sharePct.toFixed(0)}%`,
              v.shareBefore === null ? '-' : `${v.shareBefore.toFixed(0)}%${v.shareMove !== null && Math.abs(v.shareMove) >= 0.5 ? ` (${v.shareMove > 0 ? '+' : ''}${v.shareMove.toFixed(0)} pts)` : ''}`,
              `${crc(v.low)} / ${crc(v.high)}`,
            ])}
          />
        ) : (
          <p className="muted">Nothing to compare yet.</p>
        )}
        <p className="small muted">A fair comparison: only days 1 to {dayNo} of each month count, against the average of the earlier months that had sales. Lowest and highest are over those same days.</p>
        {unset > 0 && <p className="small muted">{crc(unset)} of sales have no payment method (logged before 8 December 2026). Open one in the Sales log and pick how it was paid.</p>}
      </Card>
    </Page>
  )
}
