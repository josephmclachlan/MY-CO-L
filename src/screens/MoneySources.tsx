// PAYMENT SOURCES (Joseph, 8 Dec 2026): money in by cash, SINPE, card and transfer, month by month, and how each one
// moves against its own average. Plus the SOURCE filter bar the other MONEY screens use (P&L, cash flow, trends,
// receipts). Taxes never use the filter. Logic in src/lib/paymethod.ts; the filter is kept per device.

import { useMemo } from 'react'
import { useApp } from '../settings/AppContext'
import { StackBar, type Part } from '../components/Charts'
import { fmtCrc as crcBase } from '../lib/cargo'
import { addMonths, monthLabel, monthOf } from '../lib/money'
import { PAY_LABEL, PAY_SOURCES, fromFirstSale, sourceMonths, sourceText, sourceVariance, type PaySource } from '../lib/paymethod'
import { setSaleSource, toggleSaleSource } from '../store/useSaleSource'
import type { MoneyData } from '../store/useMoney'

const fmtCrc = (v: number) => (Math.round(v) < 0 ? `-${crcBase(-v)}` : crcBase(v))
const TONE: Record<PaySource, Part['tone']> = { cash: 'solid', sinpe: 'mid', card: 'hatch', transfer: 'cross', unset: 'faint' }

/** The filter: ALL, or any mix of the methods. Shown on P&L, cash flow, trends and receipts. */
export function SourceBar({ d }: { d: MoneyData }) {
  const { sound } = useApp()
  const sel = d.source
  return (
    <div className="ck-box mn-source" role="group" aria-label="Filter sales by payment method">
      <div className="mn-source-row">
        <span className="dim tiny">SALES PAID BY</span>
        <div className="lg-btns">
          <button type="button" className={`btn ${!sel.length ? 'on' : ''}`} aria-pressed={!sel.length} onClick={() => (sound.chirp(), setSaleSource([]))}>ALL</button>
          {PAY_SOURCES.map((p) => (
            <button key={p} type="button" className={`btn ${sel.includes(p) ? 'on' : ''}`} aria-pressed={sel.includes(p)} onClick={() => (sound.chirp(), toggleSaleSource(sel, p))}>{PAY_LABEL[p].toUpperCase()}</button>
          ))}
        </div>
      </div>
      {d.filtered && <div className="lg-warn-text tiny">SHOWING ONLY SALES PAID BY {sourceText(sel).toUpperCase()}. COSTS ARE STILL ALL COSTS. TAXES (WHAT-IF, TAX CALENDAR) ALWAYS COUNT EVERY SALE.</div>}
    </div>
  )
}

export function SourcesTab({ d }: { d: MoneyData }) {
  const now = monthOf(d.today)
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => addMonths(now, i - 11)), [now])
  const rows = useMemo(() => fromFirstSale(sourceMonths(d.sales, months)), [d.sales, months])
  const dayNo = Number(d.today.slice(8, 10))
  const vari = useMemo(() => sourceVariance(sourceMonths(d.sales, months.slice(months.indexOf(rows[0].month)), dayNo)), [d.sales, months, dayNo, rows])
  const last = rows[rows.length - 1]
  const year = rows.reduce((n, r) => n + r.total, 0)
  const parts = (r: (typeof rows)[number]): Part[] => PAY_SOURCES.filter((p) => r.by[p] > 0).map((p) => ({ key: p, label: PAY_LABEL[p].toUpperCase(), value: r.by[p], tone: TONE[p] }))
  const unset = rows.reduce((n, r) => n + r.by.unset, 0)
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">PAYMENT SOURCES // {monthLabel(now)} SO FAR</div>
        {last.total > 0 ? <StackBar parts={parts(last)} fmt={fmtCrc} label={`${monthLabel(now)} sales by payment method`} /> : <div className="dim">NO SALES YET THIS MONTH.</div>}
        <div className="dim tiny">WHAT BUYERS PAID, IVA INCLUDED, BY HOW THEY PAID. 12 MONTHS: {fmtCrc(year)}.</div>
      </div>
      <div className="ck-box">
        <div className="section-title">12 MONTHS // THE MIX EACH MONTH</div>
        {year > 0 ? (
          <div className="mn-src-months">
            {rows.map((r) => (
              <div key={r.month} className="mn-src-month">
                <span className="mn-src-m">{monthLabel(r.month)}</span>
                <span className="mn-src-t">{r.total > 0 ? fmtCrc(r.total) : '--'}</span>
                <div className="mn-src-bar" style={{ width: `${Math.max(2, (r.total / Math.max(1, ...rows.map((x) => x.total))) * 100)}%` }} aria-hidden="true">
                  {PAY_SOURCES.filter((p) => r.by[p] > 0).map((p) => <i key={p} className={`cx-seg ${TONE[p]}`} style={{ flexGrow: r.by[p] }} title={`${PAY_LABEL[p]} ${fmtCrc(r.by[p])}`} />)}
                </div>
              </div>
            ))}
            <div className="mn-src-key dim tiny">{PAY_SOURCES.map((p) => <span key={p}><i className={`cx-seg ${TONE[p]}`} />{PAY_LABEL[p].toUpperCase()}</span>)}</div>
          </div>
        ) : <div className="dim">NO SALES IN THE LAST 12 MONTHS.</div>}
        <div className="dim tiny">EACH BAR IS ONE MONTH, AS LONG AS ITS SALES; THE PARTS ARE THE PAYMENT METHODS.</div>
      </div>
      <div className="ck-box">
        <div className="section-title">VARIANCE // DAYS 1-{dayNo} OF {monthLabel(now)} AGAINST THE SAME DAYS BEFORE</div>
        {vari.length ? (
          <div className="rc-wrap">
            <table className="lg-table rc-table">
              <thead><tr><th>PAID BY</th><th>THIS MONTH SO FAR</th><th>SAME DAYS, AVERAGE BEFORE</th><th>CHANGE</th><th>SHARE NOW</th><th>SHARE BEFORE</th><th className="hide-sm">LOWEST / HIGHEST MONTH</th></tr></thead>
              <tbody>
                {vari.map((v) => (
                  <tr key={v.source}>
                    <td>{PAY_LABEL[v.source].toUpperCase()}</td>
                    <td>{fmtCrc(v.now)}</td>
                    <td>{v.avg === null ? '--' : fmtCrc(v.avg)}</td>
                    <td className={v.diff !== null && v.diff < 0 ? 'lg-warn-text' : ''}>{v.diff === null ? '--' : `${v.diff >= 0 ? '▲ +' : '▼ '}${fmtCrc(v.diff)}${v.diffPct === null ? '' : ` (${v.diffPct >= 0 ? '+' : ''}${v.diffPct.toFixed(0)}%)`}`}</td>
                    <td>{v.sharePct.toFixed(0)}%</td>
                    <td>{v.shareBefore === null ? '--' : `${v.shareBefore.toFixed(0)}%`}{v.shareMove !== null && Math.abs(v.shareMove) >= 0.5 ? ` (${v.shareMove > 0 ? '+' : ''}${v.shareMove.toFixed(0)} PTS)` : ''}</td>
                    <td className="hide-sm">{fmtCrc(v.low)} / {fmtCrc(v.high)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="dim">NOTHING TO COMPARE YET.</div>}
        <div className="dim tiny">A FAIR COMPARISON: ONLY DAYS 1 TO {dayNo} OF EACH MONTH COUNT, AGAINST THE AVERAGE OF THE EARLIER MONTHS THAT HAD SALES. LOWEST / HIGHEST ARE OVER THOSE SAME DAYS.</div>
        {unset > 0 && <div className="dim tiny">{fmtCrc(unset)} OF SALES HAVE NO PAYMENT METHOD (LOGGED BEFORE 8 DEC 2026). OPEN ONE IN RECEIPTS AND PICK HOW IT WAS PAID.</div>}
      </div>
    </div>
  )
}
