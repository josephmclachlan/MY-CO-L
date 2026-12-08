import { useState } from 'react'
import { applyTry, margins } from '../../lib/margins'
import { useMarginBase } from '../../store/useMarginBase'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { speciesLook } from '../species'
import { Btn, Card, Kpi, crc, crcShort } from '../ui/kit'
import { ChartTools, MiniTable, PartBar } from '../ui/charts'
import { NumField } from '../ui/form'
import { Page } from '../ui/page'
import { plain } from '../plain'

// Margins (Joseph, 8 Dec 2026): every cost of a bag in one place, the margin by species and by channel, and what
// each change does to profit. Same sum as What-if's "Every cost counted" (src/lib/margins.ts). Nothing is saved.

const MONEY = sectionById('money')
const RED = '#B3261E'
const COLORS = ['#7A3B69', '#B5478A', '#D27BB0', '#2E7D4F', '#5FA878', '#1F5FAD', '#6E9BD8', '#C27C0E', '#E0A84A', '#9AA3A0']
const opt = (v: number | null) => (v === null ? '-' : crc(v))
const pct = (v: number | null) => (v === null ? '-' : `${v.toFixed(0)}%`)

export function Margins({ f: _f }: { f: Farm }) {
  const nav = useNav()
  const mb = useMarginBase()
  const blank = { bags: '', priceAdd: '', sold: '', lost: '', yieldPct: '', suppliesPct: '' }
  const [t, setT] = useState(blank)
  const set = (patch: Partial<typeof blank>) => setT((o) => ({ ...o, ...patch }))
  const n = (s: string) => {
    const v = Number(s.replace(/[₡,\s%]/g, ''))
    return s.trim() && Number.isFinite(v) ? v : null
  }
  const typed = { bags: n(t.bags), priceAdd: n(t.priceAdd), sold: n(t.sold), lost: n(t.lost), yieldPct: n(t.yieldPct), suppliesPct: n(t.suppliesPct) }
  const changed = Object.values(typed).some((v) => v !== null)
  const now = margins(mb.m)
  const r = changed ? margins(applyTry(mb.m, typed)) : now
  const [table, setTable] = useState(false)
  const maxLever = Math.max(1, ...r.levers.map((l) => Math.abs(l.profitChange)))
  return (
    <Page title="Margins" sub="Every cost of a bag in one place, what each species and each kind of buyer leaves, and what moves profit most. Change a number to test it; nothing is saved." actions={changed ? <Btn kind="outline" onClick={() => setT(blank)}>Back to the plan</Btn> : undefined}>
      <div className="d-grid kpi">
        <Kpi label="Margin a bag" value={crc(r.marginPerBag)} color={r.marginPerBag < 0 ? RED : MONEY.color} sentence={`${crc(r.salePerBag)} sale less ${crc(r.costPerBag)} of costs, at ${r.out.bags} bags a week.`} />
        <Kpi label="Margin a kilo sold" value={opt(r.marginPerKg)} color={MONEY.color} sentence={`It costs ${opt(r.costPerKg)} to grow and sell a kilo. Margin ${pct(r.marginPct)}.`} />
        <Kpi label="Profit a month" value={crcShort(r.out.profitMonth)} color={r.out.profitMonth < 0 ? RED : MONEY.color} sentence={changed ? `${r.out.profitMonth >= now.out.profitMonth ? '+' : ''}${crc(r.out.profitMonth - now.out.profitMonth)} against the plan's ${crc(now.out.profitMonth)}.` : 'Before CCSS and income tax.'} />
        <Kpi label="Break-even" value={r.out.breakEvenBags === null ? 'Never' : `${Math.ceil(r.out.breakEvenBags)} bags`} color={MONEY.color} sentence="a week, at these numbers." />
      </div>
      <Card title="Try a change">
        <div className="d-formgrid">
          <NumField label="Bags a week" value={t.bags} onChange={(v) => set({ bags: v })} decimal={false} step={10} hint={`Now ${mb.m.base.bagsPerWeek}.`} />
          <NumField label="Price a kilo, up or down" value={t.priceAdd} onChange={(v) => set({ priceAdd: v })} money decimal={false} step={500} hint="Added to every species, e.g. 1000 or -500." />
          <NumField label="Crop sold, %" value={t.sold} onChange={(v) => set({ sold: v })} step={5} hint={`Now ${mb.m.base.sellPct}%. A guess.`} />
          <NumField label="Blocks lost, %" value={t.lost} onChange={(v) => set({ lost: v })} step={1} hint={`Now ${mb.m.base.lostPct ?? 0}%.`} />
          <NumField label="Yield change, %" value={t.yieldPct} onChange={(v) => set({ yieldPct: v })} step={5} hint="Kilos a block, e.g. 10 or -10." />
          <NumField label="Supply prices change, %" value={t.suppliesPct} onChange={(v) => set({ suppliesPct: v })} step={5} hint="Every supply line, e.g. -10." />
        </div>
      </Card>
      <Card title={`Cost of a bag, line by line (${r.out.bags} bags a week)`} right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'margins-cost-of-a-bag', rows: [['Cost', 'Grows with bags', 'CRC a bag', 'CRC a kg sold', 'Share %'], ...r.rows.map((x) => [plain(x.label), x.kind === 'variable' ? 'yes' : 'no', Math.round(x.perBag), x.perKg === null ? '' : Math.round(x.perKg), Math.round(x.pct)])] }} />}>
        {!table && <PartBar parts={r.rows.map((x, k) => ({ key: x.key, value: x.perBag, color: COLORS[k % COLORS.length], name: `${plain(x.label)} ${crc(x.perBag)}` }))} label="What a bag's cost is made of" />}
        <MiniTable
          head={['Cost', 'A bag', 'A kilo sold', 'Share']}
          rows={[
            ...r.rows.map((x) => [`${plain(x.label)}${x.kind === 'fixed' ? ' (fixed, shared over the bags)' : ''}`, crc(x.perBag), opt(x.perKg), `${x.pct.toFixed(0)}%`]),
            ['All costs', crc(r.costPerBag), opt(r.costPerKg), '100%'],
            [`Sale (${r.soldKgPerBag.toFixed(2)} kg sold a bag)`, crc(r.salePerBag), opt(r.salePerKg), ''],
            ['Margin', crc(r.marginPerBag), opt(r.marginPerKg), pct(r.marginPct)],
          ]}
        />
        {r.unpriced.length > 0 && <p className="small" style={{ color: RED }}>No price in Stock for {r.unpriced.map(plain).join(', ')}, so the cost is too low.</p>}
        <p className="small muted">Supplies come from the block cost sheet (Stock prices), the ICE bill from the Price book, the fund from Equipment fund, overheads from Household goal. Fixed costs are shared over the week&apos;s bags, so a bag costs less as bags go up.</p>
      </Card>
      <div className="d-grid halves">
        <Card title="By species">
          <MiniTable
            head={['Species', 'Kg sold a bag', 'Sale a bag', 'Margin a bag', 'Margin a kilo', 'Margin']}
            rows={[...r.species].sort((a, b) => b.marginPerBag - a.marginPerBag).map((s) => [speciesLook(s.key).name, s.soldKgPerBag.toFixed(2), crc(s.salePerBag), crc(s.marginPerBag), opt(s.marginPerKg), pct(s.marginPct)])}
          />
          <p className="small muted">Every bag costs the same, so a species with fewer kilos a block needs a higher price to earn the same.</p>
        </Card>
        <Card title={`By kind of buyer, last ${mb.channelDays} days`}>
          {r.channels.length === 0 ? (
            <p className="muted">No fresh sales in the last {mb.channelDays} days yet.</p>
          ) : (
            <MiniTable head={['Channel', 'Kg', 'Kept a kilo', 'Margin a kilo', 'Margin']} rows={r.channels.map((c) => [plain(c.label), c.kg.toFixed(1), crc(c.netPerKg), opt(c.marginPerKg), pct(c.marginPct)])} />
          )}
          <p className="small muted">Kept a kilo is the sale less its IVA.</p>
        </Card>
      </div>
      <Card title="What moves profit most" right={<Btn sm kind="quiet" onClick={() => nav.go('whatif')}>What-if</Btn>}>
        <div className="d-list">
          {r.levers.map((l) => (
            <div key={l.key} className="d-row" style={{ alignItems: 'center' }}>
              <span className="main">
                <b>{plain(l.label)}</b>
                <small>{plain(l.step)}</small>
                <span aria-hidden style={{ display: 'block', height: 6, borderRadius: 3, marginTop: 6, width: `${(Math.abs(l.profitChange) / maxLever) * 100}%`, background: l.profitChange < 0 ? RED : MONEY.color }} />
              </span>
              <b className="num" style={{ color: l.profitChange < 0 ? RED : undefined }}>{l.profitChange >= 0 ? '+' : ''}{crc(l.profitChange)}/mo</b>
            </div>
          ))}
        </div>
        <p className="small muted">Each row changes one thing and leaves the rest. Try the biggest ones above.</p>
      </Card>
    </Page>
  )
}
