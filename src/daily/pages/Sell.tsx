import { SourceFilter } from './Sources'
import { useMemo, useState } from 'react'
import { AGE_BUCKETS, trends, totalTrend, type TrendBy } from '../../lib/money'
import { bySpecies, byChannel, buyers as buyerTotals, between, type Sale } from '../../lib/trade'
import { netOf } from '../../lib/iva'
import { CHANNELS } from '../../data/ledger'
import { weekOf, addDays } from '../../lib/ledger'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Btn, Card, Kpi, Overlay, Segmented, SpeciesBadge, Tabs, crc, crcShort, dayShort, kgf, Empty, usePhone } from '../ui/kit'
import { BarList, ChartTools, LineChart, MiniTable, PartBar, type Series } from '../ui/charts'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { speciesLook } from '../species'
import { ColdBar } from './parts'
import { plain } from '../plain'
import { SaleSheet } from './SaleSheet'
import { useSave } from '../forms/frame'
import { issueReceipts } from '../../lib/moneyActions'

const channelName = (c: string) => plain(CHANNELS.find((x) => x.id === c)?.label ?? c)
const AGE_COL = ['#9BC2F5', '#4E8BE6', '#1D63D8', '#B42318']

// ---------- Stock: cold store ----------

export function Cold({ f }: { f: Farm }) {
  const nav = useNav()
  const c = f.cold
  const late = c.species.flatMap((s) => s.batches.filter((b) => b.age >= c.shelfDays - 1).map((b) => ({ ...b, species: s.species })))
  return (
    <Page title="Cold store" sub={`Fresh kilos on hand, oldest first. Shelf life is ${c.shelfDays} days (set in the price book).`} actions={<Btn kind="primary" onClick={() => nav.open('sale')}>New sale</Btn>}>
      <div className="d-grid kpi">
        <Kpi label="On hand" value={kgf(c.onHand)} color={sectionById('stock').color} sentence="Picked inside the shelf life, not yet sold." />
        <Kpi label="Oldest" value={c.oldest === null ? '-' : `${c.oldest} days`} color={sectionById('stock').color} sentence={late.length ? `${kgf(late.reduce((n, b) => n + b.kg, 0))} should go today.` : 'Nothing near the end of its shelf life.'} up={late.length ? false : null} />
        <Kpi label="Went past its shelf life" value={kgf(c.stale)} color="#B42318" sentence="Went off in the last 30 days and was never logged as sold or written off. Log it under Surplus and waste." />
      </div>
      {c.onHand > 0 && (
        <Card title="By age">
          <ColdBar cold={c} />
        </Card>
      )}
      {!c.species.some((s) => s.onHand > 0) ? (
        <Empty text="Nothing fresh on hand. Picks show here until they are sold." action="Log harvest" onAction={() => nav.open('harvest')} />
      ) : (
        <div className="d-grid halves">
          {c.species
            .filter((s) => s.onHand > 0)
            .map((s) => (
              <Card key={s.species} title={<span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><SpeciesBadge species={s.species} /><h2>{speciesLook(s.species).name}</h2></span>} right={<b className="num">{kgf(s.onHand)}</b>}>
                <div className="d-list">
                  {s.batches.map((b) => (
                    <div key={b.day} className="d-row">
                      <span className="main">
                        <b>{kgf(b.kg)}</b>
                        <small>
                          Picked {dayShort(b.day)}, day {b.age}
                          {b.age >= c.shelfDays - 1 ? ' · sell or dry today' : ''}
                        </small>
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <Btn sm kind="primary" onClick={() => nav.open('sale')}>
                    Sell
                  </Btn>
                  <Btn sm kind="outline" onClick={() => nav.go('waste', 'add')}>
                    Dry or give away
                  </Btn>
                </div>
              </Card>
            ))}
        </div>
      )}
    </Page>
  )
}

// ---------- Sell: money owed ----------

export function Owed({ f }: { f: Farm }) {
  const nav = useNav()
  const o = f.money.owed
  const [who, setWho] = useState<string | null>(null)
  const [saleId, setSaleId] = useState<string | null>(null)
  const open = o.buyers.find((b) => b.buyer === who) ?? null
  return (
    <Page title="Money owed" sub="Who owes what, oldest first. Every buyer pays cash on delivery unless a sale was put on account." actions={<Btn kind="primary" onClick={() => nav.open('payment')}>Payment received</Btn>}>
      <div className="d-grid kpi">
        <Kpi label="Owed in total" value={crc(o.total)} color={sectionById('sell').color} sentence={`${o.buyers.length} buyer${o.buyers.length === 1 ? '' : 's'}, ${o.rows.length} sale${o.rows.length === 1 ? '' : 's'}.`} />
        <Kpi label="Over 30 days" value={crc(o.buckets['31+'])} color="#B42318" sentence="Chase these first." up={o.buckets['31+'] > 0 ? false : null} />
      </div>
      {o.total > 0 && (
        <Card title="By age">
          <PartBar label="Money owed by age" parts={AGE_BUCKETS.map((b, i) => ({ key: b.id, value: Math.round(o.buckets[b.id]), color: AGE_COL[i], name: `${plain(b.label)}: ${crc(o.buckets[b.id])}` }))} />
        </Card>
      )}
      {!o.buyers.length ? (
        <Empty text="Nobody owes anything. A sale saved as on account shows here." />
      ) : (
        <div className="d-list" style={{ background: 'var(--d-surface)', border: '1px solid var(--d-line)', borderRadius: 12 }}>
          {o.buyers.map((b) => (
            <div key={b.buyer} className="d-row" style={{ padding: '10px 14px' }}>
              <span className="main" role="button" tabIndex={0} style={{ cursor: 'pointer' }} onClick={() => setWho(b.buyer)} onKeyDown={(e) => e.key === 'Enter' && setWho(b.buyer)}>
                <b>{b.buyer}</b>
                <small>
                  {b.n} sale{b.n === 1 ? '' : 's'} · oldest {dayShort(b.oldest)}, {b.days} days
                </small>
              </span>
              <b className="num" style={{ color: b.days > 30 ? 'var(--d-alarm)' : undefined }}>{crc(b.crc)}</b>
              <Btn sm kind="outline" onClick={() => nav.open({ kind: 'payment', buyer: b.buyer })}>
                Paid
              </Btn>
            </div>
          ))}
        </div>
      )}
      {open && !saleId && (
        <Overlay title={`${open.buyer} owes ${crc(open.crc)}`} onClose={() => setWho(null)} narrow>
          <div className="d-list">
            {open.sales.map((x) => (
              <button key={x.sale.id} type="button" className="d-row" onClick={() => setSaleId(x.sale.id)}>
                <span className="main">
                  <b>
                    {dayShort(x.sale.sold_on)} · {speciesLook(x.sale.species_key ?? '').name} · {kgf(Number(x.sale.kg), 2)}
                  </b>
                  <small>
                    {x.sale.receipt_no ?? 'No receipt number'} · {x.days} days
                  </small>
                </span>
                <b className="num" style={{ color: x.days > 30 ? 'var(--d-alarm)' : undefined }}>{crc(Number(x.sale.amount_crc))}</b>
              </button>
            ))}
          </div>
          <div style={{ marginTop: 12 }}>
            <Btn kind="primary" onClick={() => (setWho(null), nav.open({ kind: 'payment', buyer: open.buyer }))}>
              Payment received
            </Btn>
          </div>
        </Overlay>
      )}
      {saleId && <SaleSheet id={saleId} today={f.today} onClose={() => setSaleId(null)} />}
    </Page>
  )
}

// ---------- Sell: sales log and totals ----------

type Range = '30' | '90' | '365' | 'all'
export function SalesLog({ f }: { f: Farm }) {
  const nav = useNav()
  const [tab, setTab] = useState<'log' | 'totals'>('log')
  const [range, setRange] = useState<Range>('90')
  const [by, setBy] = useState<'species' | 'channel' | 'buyer'>('species')
  const from = range === 'all' ? null : addDays(f.today, -Number(range))
  const list = useMemo(() => between(f.money.view.sales, from, f.today).sort((a, b) => b.sold_on.localeCompare(a.sold_on)), [f.money.view.sales, from, f.today])
  const tot = useMemo(() => {
    if (by === 'species') return bySpecies(list).map((t) => ({ key: t.key, label: speciesLook(t.key).name, value: Math.round(t.crc), color: speciesLook(t.key).color, note: kgf(t.kg) }))
    if (by === 'channel') return byChannel(list).map((t) => ({ key: t.key, label: channelName(t.key), value: Math.round(t.crc), color: sectionById('sell').color, note: kgf(t.kg) }))
    return buyerTotals(list)
      .slice(0, 12)
      .map((b) => ({ key: b.name, label: b.name, value: Math.round(b.crc), color: sectionById('sell').color, note: kgf(b.kg) }))
  }, [list, by])
  const [saleId, setSaleId] = useState<string | null>(null)
  const sv = useSave()
  const noNumber = f.money.sales.filter((x) => !x.receipt_no)
  const paid = (s: Sale) => (s.pay_status === 'owed' ? 'Owed' : s.pay_status === 'written_off' ? 'Written off' : 'Paid')
  return (
    <Page title="Sales" sub="Every sale, and totals by species, channel and buyer. Totals are before IVA." actions={<Btn kind="primary" onClick={() => nav.open('sale')}>New sale</Btn>}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <Tabs value={tab} onPick={setTab} options={[{ id: 'log', label: 'Log' }, { id: 'totals', label: 'Totals' }]} />
        <Segmented label="Range" value={range} onPick={setRange} options={[{ id: '30', label: '30 days' }, { id: '90', label: '90 days' }, { id: '365', label: 'Year' }, { id: 'all', label: 'All' }]} />
      </div>
      <div style={{ marginTop: 12 }}>
        <SourceFilter f={f} />
      </div>
      {tab === 'log' ? (
        <RecordTable
          rows={list}
          rowKey={(s) => s.id}
          csv="sales"
          noun="sales"
          find={(s) => `${s.buyer ?? ''} ${channelName(s.channel)} ${speciesLook(s.species_key).name} ${s.receipt_no ?? ''} ${(s.lot_codes ?? []).join(' ')}`}
          onRow={(s) => setSaleId(s.id)}
          title={(s) => `${s.buyer ?? channelName(s.channel)} · ${crc(s.amount_crc)}`}
          lead={(s) => <SpeciesBadge species={s.species_key} />}
          empty={<Empty text="No sales in this range." action="New sale" onAction={() => nav.open('sale')} />}
          cols={[
            { key: 'day', label: 'Day', cell: (s) => dayShort(s.sold_on), val: (s) => s.sold_on },
            { key: 'buyer', card: false, label: 'Buyer', cell: (s) => s.buyer ?? '-', val: (s) => s.buyer ?? '' },
            { key: 'ch', label: 'Channel', cell: (s) => channelName(s.channel), val: (s) => s.channel },
            { key: 'sp', card: false, label: 'Species', cell: (s) => speciesLook(s.species_key).name, val: (s) => speciesLook(s.species_key).name },
            { key: 'kg', label: 'Kilos', cell: (s) => kgf(Number(s.kg), 2), val: (s) => Number(s.kg), right: true },
            { key: 'total', card: false, label: 'Total ₡', cell: (s) => crc(s.amount_crc), val: (s) => s.amount_crc, right: true },
            { key: 'iva', card: false, label: 'IVA ₡', cell: (s) => crc(s.iva_crc ?? 0), val: (s) => s.iva_crc ?? 0, right: true },
            { key: 'paid', label: 'Paid', cell: (s) => <span style={{ color: s.pay_status === 'owed' ? 'var(--d-soon)' : undefined }}>{paid(s)}</span>, val: (s) => paid(s) },
            { key: 'rc', card: false, label: 'Receipt', cell: (s) => s.receipt_no ?? '-', val: (s) => s.receipt_no ?? '' },
          ]}
        />
      ) : (
        <Card title="Totals before IVA" right={<Segmented label="By" value={by} onPick={setBy} options={[{ id: 'species', label: 'Species' }, { id: 'channel', label: 'Channel' }, { id: 'buyer', label: 'Buyer' }]} />}>
          {tot.length ? <BarList rows={tot} fmt={crcShort} /> : <p className="muted">No sales in this range.</p>}
          <p className="small muted" style={{ marginTop: 10 }}>
            {list.length} sales · {kgf(list.reduce((n, s) => n + Number(s.kg), 0))} · {crc(list.reduce((n, s) => n + netOf(s), 0))} before IVA
          </p>
        </Card>
      )}
      {noNumber.length > 0 && (
        <div>
          <Btn sm kind="quiet" disabled={sv.busy} onClick={() => void sv.run(`GAVE RECEIPT NUMBERS TO ${noNumber.length} SALES`, () => issueReceipts(sv.store, noNumber.map((x) => x.id)), (r) => `${r.length} sales got a receipt number.`)}>
            Give receipt numbers to {noNumber.length} sale{noNumber.length === 1 ? '' : 's'} without one
          </Btn>
        </div>
      )}
      {saleId && <SaleSheet id={saleId} today={f.today} onClose={() => setSaleId(null)} />}
    </Page>
  )
}

// ---------- Sell: trends ----------

export function SalesTrends({ f }: { f: Farm }) {
  const phone = usePhone()
  const [by, setBy] = useState<TrendBy>('species')
  const [table, setTable] = useState(false)
  // Full weeks only: a week still running would always look like a drop (fair comparison, docs/DAILY-DESIGN.md).
  const end = addDays(weekOf(f.today), -7)
  const all = useMemo(() => totalTrend(f.money.view.sales, end, 12), [f.money.view.sales, end])
  const ts = useMemo(() => trends(f.money.view.sales, by, end, 12).slice(0, 6), [f.money.view.sales, by, end])
  const labels = all.weeks.map((w) => dayShort(w))
  const color = (k: string, i: number) => (by === 'species' ? speciesLook(k).color : ['#1D63D8', '#B0286E', '#00757A', '#B4530A', '#6A4BC4', '#56606A'][i % 6])
  const name = (k: string) => (by === 'species' ? speciesLook(k).name : by === 'channel' ? channelName(k) : k)
  const series: Series[] = ts.map((t, i) => ({ key: t.key, name: name(t.key), color: color(t.key, i), values: t.crc }))
  const pct = (v: number | null) => (v === null ? '-' : `${v >= 0 ? '+' : ''}${Math.round(v)}%`)
  return (
    <Page title="Sales trends" sub="Sales by week over the last 12 full weeks, before IVA. This week joins once it ends.">
      <SourceFilter f={f} />
      <div className="d-grid kpi">
        <Kpi label="12 weeks" value={crcShort(all.total)} color={sectionById('sell').color} sentence="All sales, before IVA." />
        <Kpi label="Last week vs the one before" value={pct(all.wow)} color={sectionById('sell').color} up={all.wow === null ? null : all.wow >= 0} />
        <Kpi label="Last 4 weeks vs the 4 before" value={pct(all.fourOnFour)} color={sectionById('sell').color} up={all.fourOnFour === null ? null : all.fourOnFour >= 0} />
        <Kpi label="Trend" value={all.slopePct === null ? '-' : `${pct(all.slopePct)} a week`} color={sectionById('sell').color} sentence="Straight line through the 12 weeks." up={all.slopePct === null ? null : all.slopePct >= 0} />
      </div>
      <Card title="All sales by week" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'sales-by-week', rows: [['Week of', 'Sales (CRC)', 'Kilos'], ...all.weeks.map((w, i) => [w, Math.round(all.crc[i]), Math.round(all.kg[i] * 100) / 100])] }} />}>
        {table ? <MiniTable head={['Week of', 'Sales ₡', 'Kilos']} rows={all.weeks.map((w, i) => [dayShort(w), crc(all.crc[i]), kgf(all.kg[i])])} /> : <LineChart labels={labels} series={[{ key: 'all', name: 'Sales', color: sectionById('sell').color, values: all.crc, area: true }, { key: 'fit', name: 'Trend line', color: '#8A938E', dashed: true, values: all.crc.map((_, i) => all.line[0] + ((all.line[1] - all.line[0]) * i) / Math.max(1, all.crc.length - 1)) }]} fmt={crcShort} label="Sales by week, with the trend line" />}
      </Card>
      <Card title="Split" right={<Segmented label="By" value={by} onPick={setBy} options={[{ id: 'species', label: 'Species' }, { id: 'channel', label: 'Channel' }, { id: 'buyer', label: 'Buyer' }]} />}>
        {ts.length ? <LineChart labels={labels} series={series} fmt={crcShort} label={`Sales by week and ${by}`} height={phone ? 200 : 240} /> : <p className="muted">No sales in the last 12 weeks.</p>}
        <div className="d-legend" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
          {ts.map((t, i) => (
            <span key={t.key} className="small">
              <i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: color(t.key, i), marginRight: 6 }} />
              {name(t.key)} · {crcShort(t.total)} · {pct(t.fourOnFour)}
            </span>
          ))}
        </div>
      </Card>
    </Page>
  )
}
