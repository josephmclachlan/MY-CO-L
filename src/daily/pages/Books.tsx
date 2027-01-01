import { useMemo, useState } from 'react'
import { useStore, useTable } from '../../store/StoreContext'
import { useMoneyEditor } from '../../store/useMoney'
import { useRatesEditor, saveRates } from '../../store/useRates'
import { useGoalBase } from '../../store/useGoalBase'
import { useReserve } from '../../store/useReserve'
import { useFx } from '../../store/useFx'
import { PURPOSES, purposeLabel, tripMonths, type Trip, type TripPurpose } from '../../lib/trips'
import { addTrip, deleteTrip, saveReserve } from '../../lib/tripActions'
import { assetPerMonth, newAsset, reserveTotals, type Asset } from '../../lib/reserve'
import { DEFAULT_ICE, DEFAULT_RATES, builtInPrice, estimateMid, iceBill, withSalePrice, type IceRates } from '../../lib/rates'
import { BILL_ESTIMATE, LEDGER_GUESSES, SALE_SPECIES, SOLD_DRIED, TRADE_GUESSES, type Form } from '../../data/ledger'
import { priceHistory, type Item, type Price } from '../../lib/cargo'
import { addPrice } from '../../lib/cargoActions'
import { clearRate, setManualRate } from '../../lib/fx'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { speciesLook } from '../species'
import { Attn, Btn, Card, Empty, Kpi, Overlay, SpeciesBadge, Tabs, crc, crcShort, dayShort, monthLong } from '../ui/kit'
import { BarList, MiniTable } from '../ui/charts'
import { SheetForm, nv, sv } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { useSave } from '../forms/frame'
import { plain } from '../plain'

// Trips, Equipment fund and Price book (Terminal BURSAR TRIPS, REPLACEMENT FUND, LEDGER PRICE BOOK). Sums in
// src/lib/trips.ts, reserve.ts and rates.ts; writes in tripActions.ts, cargoActions.ts, fx.ts and saveRates.

const MONEY = sectionById('money')

// ---------- Trips ----------

export function Trips({ f }: { f: Farm }) {
  const intent = useIntent()
  const s = useSave()
  const trips = useTable<Trip>('trips')
  const [ms, saveMs] = useMoneyEditor()
  const [add, setAdd] = useState(intent === 'add')
  const [rate, setRate] = useState(false)
  const [open, setOpen] = useState<Trip | null>(null)
  const list = useMemo(() => [...trips].sort((a, b) => b.day.localeCompare(a.day) || String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))), [trips])
  const months = tripMonths(trips, f.money.sales, f.today, ms.crcPerKm)
  const now = months[0]
  const routes = [...new Set(trips.map((t) => t.route).filter((x): x is string => !!x))].slice(0, 30)
  return (
    <Page title="Trips" sub="Kilometres driven for the farm, there and back. They show what delivery costs a kilo sold, and back up the fuel invoices." actions={<Btn kind="primary" onClick={() => setAdd(true)}>Log a trip</Btn>}>
      {!ms.crcPerKm && <Attn kind="Not set" what="No cost a kilometre yet, so trips show kilometres only." detail="Fuel alone is the price a litre divided by kilometres a litre. Add about half again for tyres, service and wear." action="Set it" onAction={() => setRate(true)} />}
      <div className="d-grid kpi">
        <Kpi label="Kilometres this month" value={Math.round(now.s.km).toLocaleString('en-US')} color={MONEY.color} sentence={`${now.s.trips} ${now.s.trips === 1 ? 'trip' : 'trips'}, ${Math.round(now.s.sellKm)} km selling.`} />
        <Kpi label="Delivery a kilo sold" value={now.s.perKgSold === null ? '-' : crc(now.s.perKgSold)} color={MONEY.color} sentence={now.s.perKgSold === null ? (ms.crcPerKm ? 'No kilos sold yet this month.' : 'Set the cost a kilometre.') : `${crc(now.s.sellCost ?? 0)} of selling trips, ${now.kg.toFixed(1)} kg sold.`} />
        <Kpi label="Cost a kilometre" value={ms.crcPerKm ? crc(ms.crcPerKm) : 'Not set'} color={MONEY.color} sentence="A guess you set. Tap to change." onClick={() => setRate(true)} />
      </div>
      <Card title="Last three months">
        <MiniTable head={['Month', 'Trips', 'Km', 'Selling km', 'Cost', 'Kg sold', 'Delivery a kilo']} rows={months.map((x) => [monthLong(x.month), x.s.trips, Math.round(x.s.km), Math.round(x.s.sellKm), x.s.cost === null ? '-' : crc(x.s.cost), x.kg.toFixed(1), x.s.perKgSold === null ? '-' : crc(x.s.perKgSold)])} />
        {now.s.byPurpose.length > 0 && <BarList rows={now.s.byPurpose.map((p) => ({ key: p.purpose, label: plain(purposeLabel(p.purpose)), value: Math.round(p.km), color: MONEY.color, note: `${p.trips} ${p.trips === 1 ? 'trip' : 'trips'}` }))} fmt={(v) => `${v} km`} />}
        <p className="small muted">Selling km are deliveries and markets. This is a measure only: the books count the fuel and repair invoices typed as spending, so nothing counts twice.</p>
      </Card>
      <RecordTable
        rows={list}
        rowKey={(t) => t.id}
        title={(t) => `${plain(purposeLabel(t.purpose))} · ${Number(t.km)} km`}
        noun="trips"
        csv="trips"
        find={(t) => `${t.route ?? ''} ${t.notes ?? ''} ${t.purpose}`}
        onRow={setOpen}
        empty={<Empty text="No trips yet." action="Log a trip" onAction={() => setAdd(true)} />}
        cols={[
          { key: 'd', label: 'Day', cell: (t) => dayShort(t.day), val: (t) => t.day },
          { key: 'p', label: 'What for', card: false, cell: (t) => plain(purposeLabel(t.purpose)), val: (t) => t.purpose },
          { key: 'k', label: 'Km', right: true, card: false, cell: (t) => Number(t.km), val: (t) => Number(t.km) },
          { key: 'r', label: 'Where to', cell: (t) => t.route ?? '-', val: (t) => t.route ?? '' },
          { key: 'c', label: 'Cost', right: true, cell: (t) => (ms.crcPerKm ? crc(Number(t.km) * ms.crcPerKm) : '-'), val: (t) => Number(t.km) * (ms.crcPerKm ?? 0) },
        ]}
      />
      {add && (
        <SheetForm
          title="Log a trip"
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'purpose', label: 'What for', kind: 'seg', options: PURPOSES.map((p) => ({ id: p.id, label: plain(p.label) })) },
            { key: 'km', label: 'Kilometres, there and back', kind: 'number', unit: 'km', step: 1, quick: [10, 20, 40, 80] },
            { key: 'day', label: 'Day', kind: 'day' },
            { key: 'route', label: 'Where to', kind: 'pick', options: routes.map((r) => ({ id: r, label: r })), addNew: true, optional: true },
            { key: 'notes', label: 'Notes', kind: 'text', optional: true },
          ]}
          initial={{ purpose: 'delivery', km: '', day: f.today, route: '', notes: '' }}
          label={(v) => `TRIP ${sv(v, 'km')} KM // ${purposeLabel(sv(v, 'purpose'))}`}
          save={(v) => addTrip(s.store, { day: sv(v, 'day') || f.today, km: nv(v, 'km'), purpose: sv(v, 'purpose') as TripPurpose, route: sv(v, 'route'), notes: sv(v, 'notes') }, f.today)}
          done={(v) => `${sv(v, 'km')} km logged${ms.crcPerKm ? `, about ${crc((nv(v, 'km') ?? 0) * ms.crcPerKm)}` : ''}.`}
          onClose={() => setAdd(false)}
        />
      )}
      {rate && (
        <SheetForm
          title="Cost a kilometre"
          section={MONEY}
          today={f.today}
          fields={[{ key: 'r', label: 'Colones a kilometre', kind: 'number', money: true, decimal: false, step: 10, optional: true, hint: 'Blank leaves trips in kilometres only.' }]}
          initial={{ r: ms.crcPerKm ? String(ms.crcPerKm) : '' }}
          label={() => '₡ PER KM SAVED'}
          save={(v) => saveMs({ crcPerKm: (nv(v, 'r') ?? 0) > 0 ? nv(v, 'r') : null }, '₡ PER KM SAVED')}
          done={(v) => (nv(v, 'r') ? `Trips cost ${crc(nv(v, 'r'))} a kilometre.` : 'Cost a kilometre cleared.')}
          onClose={() => setRate(false)}
        />
      )}
      {open && (
        <Overlay
          title={`${plain(purposeLabel(open.purpose))}, ${Number(open.km)} km`}
          onClose={() => setOpen(null)}
          narrow
          foot={<TwoTap kind="outline" sm={false} onYes={async () => ((await s.run('TRIP DELETED', () => deleteTrip(s.store, open.id).then(() => true), () => 'Trip deleted.')) ? setOpen(null) : undefined)}>Delete</TwoTap>}
        >
          <p>
            {dayShort(open.day)}
            {open.route ? `, to ${open.route}` : ''}.{open.notes ? ` ${open.notes}` : ''}
          </p>
          <p className="small muted">To change it, delete it and log it again.</p>
        </Overlay>
      )}
    </Page>
  )
}

// ---------- Equipment fund ----------

export function EquipmentFund({ f }: { f: Farm }) {
  const store = useStore()
  const s = useSave()
  const r = useReserve()
  const base = useGoalBase()
  const [edit, setEdit] = useState<Asset | 'new' | null>(null)
  const [saved, setSaved] = useState(false)
  const blocksPerMonth = (base.planBags * 52) / 12
  const t = reserveTotals(r, blocksPerMonth)
  const perBlock = t.perBlock === null ? null : Math.round(t.perBlock)
  const inUse = f.rt.wearOn && f.rt.wearPerBlock !== null && perBlock !== null && Math.round(f.rt.wearPerBlock) === perBlock
  const months = t.perMonth > 0 ? r.saved / t.perMonth : null
  const sel = edit && edit !== 'new' ? edit : null
  const sorted = [...r.assets].sort((a, b) => assetPerMonth(b) - assetPerMonth(a))
  return (
    <Page title="Equipment fund" sub="Save a little every month to replace equipment as it wears out. Costs start from your build and lab-order sheets (US$ at ₡446, the rate on 1 Jan 2027). A savings plan, not tax depreciation: it needs no invoices." actions={<Btn kind="primary" onClick={() => setEdit('new')}>Add an item</Btn>}>
      {t.unpriced > 0 && <Attn kind="Missing costs" what={`${t.unpriced} ${t.unpriced === 1 ? 'item has' : 'items have'} no replacement cost yet, so the total is too low.`} />}
      {perBlock !== null && perBlock > 0 && !inUse && (
        <Attn
          kind="Not in the cost yet"
          what={`The fund comes to ${crc(perBlock)} a block, but the cost of a block uses ${!f.rt.wearOn ? 'no wear' : f.rt.wearPerBlock === null ? 'no wear figure' : crc(f.rt.wearPerBlock)}.`}
          detail="Use it, and every block carries its share in cost per kilo and the block cost sheet. What-if and the household goal already count the fund a month."
          action="Use it"
          onAction={() => void s.run(`WEAR SET TO ${perBlock} A BLOCK`, () => saveRates(store, f.rt, { wearOn: true, wearPerBlock: perBlock }), () => `Wear is ${crc(perBlock)} a block.`)}
        />
      )}
      <div className="d-grid kpi">
        <Kpi label="Set aside a month" value={crcShort(t.perMonth)} color={MONEY.color} sentence={`${crc(t.perYear)} a year, ${perBlock === null ? '-' : crc(perBlock)} a block at ${base.planBags} bags a week.`} />
        <Kpi label="Already saved" value={crcShort(r.saved)} color={MONEY.color} sentence={months === null ? 'Type the costs first.' : `${months.toFixed(1)} months of saving, ${t.replace > 0 ? Math.round((r.saved / t.replace) * 100) : 0}% of replacing everything.`} onClick={() => setSaved(true)} />
        <Kpi label="Replace everything" value={crcShort(t.replace)} color={MONEY.color} sentence={`${r.assets.length} items.`} />
      </div>
      <Card title="Items" flush>
        <div className="d-list">
          {sorted.map((a) => (
            <button key={a.id} type="button" className="d-row" onClick={() => setEdit(a)}>
              <span className="main">
                <b>{plain(a.label)}</b>
                <small>{a.cost > 0 ? `${crc(a.cost)} to replace, lasts ${a.years} ${a.years === 1 ? 'year' : 'years'} (a guess)` : `No cost yet, lasts ${a.years} years (a guess)`}</small>
                {a.note && <small className="muted">{plain(a.note)}</small>}
              </span>
              <b className="num">{a.cost > 0 ? `${crc(assetPerMonth(a))}/mo` : <span className="muted">-</span>}</b>
            </button>
          ))}
        </div>
      </Card>
      <p className="small muted">Keep the fund in its own account and move the month&apos;s amount in after each month end. When something is replaced, pay from the fund, lower the saved figure and update the item&apos;s cost. Salt air shortens the years.</p>
      {(sel || edit === 'new') && (
        <SheetForm
          title={sel ? plain(sel.label) : 'Add an item'}
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'label', label: 'Item', kind: 'text', placeholder: 'For example: dehydrator' },
            { key: 'cost', label: 'Cost to replace today', kind: 'number', money: true, decimal: false, step: 10000 },
            { key: 'years', label: 'Years it lasts', kind: 'number', unit: 'years', step: 1, quick: [2, 3, 5, 8, 10, 15] },
            { key: 'chk', label: '', kind: 'info', text: (v) => ((nv(v, 'cost') ?? 0) > 0 && (nv(v, 'years') ?? 0) > 0 ? `Set aside ${crc((nv(v, 'cost') as number) / (nv(v, 'years') as number) / 12)} a month.` : 'Type the cost and the years.') },
          ]}
          initial={{ label: sel ? plain(sel.label) : '', cost: sel?.cost ? String(sel.cost) : '', years: String(sel?.years ?? 5) }}
          check={(v) => ((nv(v, 'years') ?? 0) <= 0 ? 'Years must be more than 0.' : (nv(v, 'cost') ?? 0) < 0 ? 'The cost cannot be below 0.' : null)}
          label={(v) => `${sv(v, 'label').toUpperCase()} SAVED`}
          save={(v) => {
            const a: Asset = { ...(sel ?? newAsset(sv(v, 'label'))), label: sv(v, 'label').toUpperCase(), cost: Math.max(0, nv(v, 'cost') ?? 0), years: nv(v, 'years') ?? 5 }
            return saveReserve(store, { ...r, assets: sel ? r.assets.map((x) => (x.id === sel.id ? a : x)) : [...r.assets, a] })
          }}
          done={(v) => `${sv(v, 'label')} saved.`}
          extra={sel ? { label: 'Remove this item', run: () => saveReserve(store, { ...r, assets: r.assets.filter((x) => x.id !== sel.id) }), done: `${plain(sel.label)} removed.`, undoLabel: `${sel.label} REMOVED` } : undefined}
          onClose={() => setEdit(null)}
        />
      )}
      {saved && (
        <SheetForm
          title="Already saved in the fund"
          section={MONEY}
          today={f.today}
          fields={[{ key: 'v', label: 'Saved', kind: 'number', money: true, decimal: false, step: 10000 }]}
          initial={{ v: r.saved ? String(r.saved) : '' }}
          label={() => 'SAVED AMOUNT UPDATED'}
          save={(v) => saveReserve(store, { ...r, saved: Math.max(0, nv(v, 'v') ?? 0) })}
          done={(v) => `${crc(nv(v, 'v') ?? 0)} saved in the fund.`}
          onClose={() => setSaved(false)}
        />
      )}
      {s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
    </Page>
  )
}

// ---------- Price book ----------

type PbTab = 'sale' | 'supplies' | 'power' | 'other'
type IceKey = keyof IceRates

export function PriceBook({ f }: { f: Farm }) {
  const intent = useIntent()
  const nav = useNav()
  const store = useStore()
  const s = useSave()
  const [r, save] = useRatesEditor()
  const fx = useFx()
  const items = useTable<Item>('items')
  const prices = useTable<Price>('item_prices')
  const [tab, setTab] = useState<PbTab>(intent === 'tab:supplies' ? 'supplies' : intent === 'tab:power' ? 'power' : 'sale')
  const [sale, setSale] = useState<{ key: string; form: Form } | null>(null)
  const [item, setItem] = useState<Item | null>(null)
  const [ice, setIce] = useState(false)
  const [hours, setHours] = useState(false)
  const [rate, setRate] = useState(false)
  const [shelf, setShelf] = useState(false)
  const sorted = [...items].sort((a, b) => (a.category ?? '').localeCompare(b.category ?? '') || a.name.localeCompare(b.name))
  const unpriced = sorted.filter((it) => !priceHistory(it.id, prices)[0])
  const typed = [...fx.rows].reverse().filter((x) => x.source === 'MANUAL').slice(0, 10)
  const saleOf = (k: string, form: Form) => r.sale[k]?.[form] ?? null
  return (
    <Page title="Price book" sub="Every price and cost the app works from. A blank uses the built-in figure. Saved for the whole farm; undo works.">
      {fx.state.warn && <Attn kind={fx.state.tag === 'OLD' ? 'Old rate' : 'Built-in rate'} what={`Dollars use ₡${fx.today.rate} to US$1, not today's fetched rate.`} detail={`${fx.state.sentence} Colones are not affected.`} action="Type today's rate" onAction={() => setRate(true)} />}
      {unpriced.length > 0 && <Attn kind="Missing prices" what={`${unpriced.length} ${unpriced.length === 1 ? 'supply has' : 'supplies have'} no price, so blocks cost too little.`} detail={unpriced.slice(0, 4).map((x) => plain(x.name)).join(', ')} action="Show them" onAction={() => setTab('supplies')} />}
      <div className="d-grid kpi">
        <Kpi label="Fresh, a kilo" value={crc(saleOf('blue-oyster', 'fresh') ?? builtInPrice('blue-oyster', 'fresh'))} color={MONEY.color} sentence="Blue oyster. Before IVA." onClick={() => setTab('sale')} />
        <Kpi label="Exchange rate" value={`₡${fx.today.rate}`} color={MONEY.color} sentence={fx.state.warn ? `${fx.state.tag === 'OLD' ? 'Old' : 'Built-in'}: ${fx.state.sentence}` : fx.state.sentence} onClick={() => setRate(true)} />
        <Kpi label="Power, a month" value={crcShort(estimateMid(r))} color={MONEY.color} sentence="The estimate used before a bill is typed." onClick={() => setTab('power')} />
      </div>
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'sale', label: 'Sale prices' },
          { id: 'supplies', label: `Supplies${unpriced.length ? ` (${unpriced.length} missing)` : ''}` },
          { id: 'power', label: 'Electricity' },
          { id: 'other', label: 'Hours, wear, rate' },
        ]}
      />
      {tab === 'sale' && (
        <Card title="A kilo, before IVA" flush>
          <div className="d-list">
            {SALE_SPECIES.map((k) => (
              <div key={k} className="d-row">
                <SpeciesBadge species={k} />
                <span className="main">
                  <b>{speciesLook(k).name}</b>
                  <small>{SOLD_DRIED.has(k) ? 'Sold dried' : `Fresh ${saleOf(k, 'fresh') ? 'your price' : 'built-in'}`}</small>
                </span>
                {(['fresh', 'dried'] as Form[]).map((form) =>
                  form === 'fresh' && SOLD_DRIED.has(k) ? (
                    <span key={form} className="d-pricecell muted">-</span>
                  ) : (
                    <button key={form} type="button" className="d-pricecell" onClick={() => setSale({ key: k, form })}>
                      <small>{form === 'fresh' ? 'Fresh' : 'Dried'}</small>
                      <b className="num">{saleOf(k, form) ? crc(saleOf(k, form)) : builtInPrice(k, form) ? <span className="muted">{crc(builtInPrice(k, form))}</span> : <span className="muted">Not set</span>}</b>
                    </button>
                  ),
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
      {tab === 'sale' && <p className="small muted">The sale form starts from these. Built-in: ₡13,000 a kilo fresh for every mushroom (your price, 6 Nov 2026). Dried has no built-in price. Businesses pay IVA on top; the feria pays one final price with IVA inside.</p>}
      {tab === 'supplies' &&
        (sorted.length ? (
          <RecordTable
            rows={sorted}
            rowKey={(it) => it.id}
            title={(it) => plain(it.name)}
            noun="supplies"
            find={(it) => `${it.name} ${it.category ?? ''}`}
            onRow={setItem}
            cols={[
              { key: 'n', label: 'Supply', card: false, cell: (it) => plain(it.name), val: (it) => it.name },
              { key: 'u', label: 'Unit', cell: (it) => it.unit.toLowerCase(), val: (it) => it.unit },
              { key: 'p', label: 'Latest price', right: true, cell: (it) => { const l = priceHistory(it.id, prices)[0]; return l ? crc(Number(l.price_crc)) : <span style={{ color: 'var(--d-soon)' }}>None</span> }, val: (it) => Number(priceHistory(it.id, prices)[0]?.price_crc ?? 0) },
              { key: 'd', label: 'Priced', cell: (it) => { const l = priceHistory(it.id, prices)[0]; return l ? dayShort(l.priced_on) : '-' }, val: (it) => priceHistory(it.id, prices)[0]?.priced_on ?? '' },
            ]}
          />
        ) : (
          <Empty text="No supplies yet. Add them under Supplies." action="Supplies" onAction={() => nav.go('manifest')} />
        ))}
      {tab === 'power' && (
        <Card title="ICE tariff" right={<Btn sm kind="outline" onClick={() => setIce(true)}>Change</Btn>}>
          <MiniTable
            head={['Figure', 'Now', 'Built-in']}
            rows={[
              ['Energy a kWh', crc(r.ice.energyCrcPerKwh), crc(DEFAULT_ICE.energyCrcPerKwh)],
              ['Demand a kW', crc(r.ice.demandCrcPerKw), crc(DEFAULT_ICE.demandCrcPerKw)],
              ['Demand free up to', `${r.ice.demandFreeKw} kW`, `${DEFAULT_ICE.demandFreeKw} kW`],
              ['Minimum billed', `${r.ice.demandMinKw} kW`, `${DEFAULT_ICE.demandMinKw} kW`],
              ['Fixed charge a month', crc(r.ice.fixedCrc), crc(DEFAULT_ICE.fixedCrc)],
              ['Taxes', `${Math.round((r.ice.tax - 1) * 1000) / 10}%`, `${Math.round((DEFAULT_ICE.tax - 1) * 1000) / 10}%`],
              ['Month estimate, low', crc(r.ice.estimateLow), crc(DEFAULT_ICE.estimateLow)],
              ['Month estimate, high', crc(r.ice.estimateHigh), crc(DEFAULT_ICE.estimateHigh)],
            ]}
          />
          <p className="small muted" style={{ marginTop: 8 }}>
            At these rates {BILL_ESTIMATE.kwh.toLocaleString('en-US')} kWh at 10 kW comes to {crc(iceBill(BILL_ESTIMATE.kwh, 10, r))}. A month with no bill uses {crc(estimateMid(r))}. Steam runs are priced at the energy rate plus taxes.
          </p>
        </Card>
      )}
      {tab === 'other' && (
        <>
          <Card title="Hours and equipment wear" right={<Btn sm kind="outline" onClick={() => setHours(true)}>Change</Btn>}>
            <div className="d-facts wide">
              <div><b>{r.labourRate ? crc(r.labourRate) : 'Not set'}</b><span>an hour. Hours {r.labourOn ? 'count' : 'do not count'} in the cost of a block (a guess).</span></div>
              <div><b>{r.wearPerBlock === null ? 'Not set' : crc(r.wearPerBlock)}</b><span>wear a block. {r.wearOn ? 'In the cost of a block.' : 'Switched off.'} The equipment fund can set it.</span></div>
            </div>
          </Card>
          <Card title="Exchange rate" right={<Btn sm kind="outline" onClick={() => setRate(true)}>Type a rate</Btn>}>
            <p>
              Today <b>₡{fx.today.rate}</b> to US$1. <span style={fx.state.warn ? { color: 'var(--d-soon)' } : undefined}>{fx.state.sentence}</span>
            </p>
            <p className="small muted">Every amount is kept in colones. Dollars are shown at the rate of the record&apos;s own day, so old figures never change when the rate moves. A rate you type for a day wins over the fetched one: use it for the rate your bank gave.</p>
            {typed.length > 0 && (
              <div className="d-list">
                {typed.map((x) => (
                  <div key={x.id} className="d-row">
                    <span className="main">
                      <b>₡{x.crc_per_usd}</b>
                      <small>Typed for {dayShort(x.day)}</small>
                    </span>
                    <TwoTap onYes={() => void s.run(`TYPED RATE FOR ${x.day} REMOVED`, () => clearRate(store, x.day), () => 'Back to the fetched rate.')}>Use fetched</TwoTap>
                  </div>
                ))}
              </div>
            )}
          </Card>
          <Card title="Cold store shelf life" right={<Btn sm kind="outline" onClick={() => setShelf(true)}>Change</Btn>}>
            <p>
              Fresh picks count as on hand for <b>{r.shelfDays} days</b>. A guess for every species; older picks not logged as sold or waste show as past their shelf life.
            </p>
          </Card>
          <Card title="Start again">
            <p className="small muted">Puts sale prices, electricity, hours, wear and the fallback exchange rate back to the built-in figures. Supply prices and the daily exchange rates stay.</p>
            <TwoTap kind="outline" sm={false} onYes={() => void s.run('BUILT-IN FIGURES', () => save(DEFAULT_RATES), () => 'Back to the built-in figures.')}>
              Reset to built-in
            </TwoTap>
          </Card>
          <details className="d-more">
            <summary>Guesses waiting for Joseph</summary>
            <ul className="d-bullets">
              {[...LEDGER_GUESSES, ...TRADE_GUESSES].map((g) => (
                <li key={g}>{plain(g)}</li>
              ))}
            </ul>
          </details>
        </>
      )}
      {sale && (
        <SheetForm
          title={`${speciesLook(sale.key).name}, ${sale.form}`}
          section={MONEY}
          today={f.today}
          fields={[{ key: 'p', label: 'A kilo, before IVA', kind: 'number', money: true, decimal: false, step: 500, optional: true, hint: builtInPrice(sale.key, sale.form) ? `Blank uses the built-in ${crc(builtInPrice(sale.key, sale.form))}.` : 'Blank leaves it unset.' }]}
          initial={{ p: saleOf(sale.key, sale.form) ? String(saleOf(sale.key, sale.form)) : '' }}
          check={(v) => (sv(v, 'p').trim() && !((nv(v, 'p') ?? 0) > 0) ? 'Type a price above zero, or leave it blank.' : null)}
          label={() => `${speciesLook(sale.key).name.toUpperCase()} ${sale.form.toUpperCase()} PRICE`}
          save={(v) => save({ sale: withSalePrice(r.sale, sale.key, sale.form, nv(v, 'p')) })}
          done={(v) => (nv(v, 'p') ? `${speciesLook(sale.key).name} ${sale.form}: ${crc(nv(v, 'p'))} a kilo.` : `${speciesLook(sale.key).name} ${sale.form} uses the built-in figure.`)}
          onClose={() => setSale(null)}
        />
      )}
      {item && (
        <ItemPrice item={item} prices={prices} onClose={() => setItem(null)} f={f} save={(n) => addPrice(store, item.id, n, null)} />
      )}
      {ice && (
        <SheetForm
          title="ICE tariff"
          section={MONEY}
          today={f.today}
          fields={([
            ['energyCrcPerKwh', 'Energy, ₡ a kWh', 0.01],
            ['demandCrcPerKw', 'Demand, ₡ a kW', 1],
            ['demandFreeKw', 'Demand free up to, kW', 1],
            ['demandMinKw', 'Minimum billed, kW', 1],
            ['fixedCrc', 'Fixed charge a month, ₡', 1],
            ['estimateLow', 'Month estimate low, ₡', 1000],
            ['estimateHigh', 'Month estimate high, ₡', 1000],
          ] as [IceKey, string, number][]).map(([k, label, step]) => ({ key: k, label, kind: 'number' as const, step, optional: true, hint: `Built-in ${DEFAULT_ICE[k]}.` })).concat([{ key: 'tax', label: 'Taxes, %', kind: 'number' as const, step: 1, optional: true, hint: 'Built-in 16.' }])}
          initial={{ ...Object.fromEntries((Object.keys(DEFAULT_ICE) as IceKey[]).filter((k) => k !== 'tax').map((k) => [k, String(r.ice[k])])), tax: String(Math.round((r.ice.tax - 1) * 1000) / 10) }}
          check={(v) => (Object.keys(v).some((k) => (nv(v, k) ?? 0) < 0) ? 'No negative figures.' : null)}
          label={() => 'ELECTRICITY'}
          save={(v) => save({ ice: { ...Object.fromEntries((Object.keys(DEFAULT_ICE) as IceKey[]).filter((k) => k !== 'tax').map((k) => [k, nv(v, k) ?? DEFAULT_ICE[k]])), tax: nv(v, 'tax') === null ? DEFAULT_ICE.tax : 1 + (nv(v, 'tax') as number) / 100 } as IceRates })}
          done={() => 'Tariff saved.'}
          onClose={() => setIce(false)}
        />
      )}
      {hours && (
        <SheetForm
          title="Hours and wear"
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'rate', label: 'Hourly rate', kind: 'number', money: true, decimal: false, step: 100, optional: true, hint: 'Blank tracks hours only.' },
            { key: 'labourOn', label: 'Hours in the cost of a block', kind: 'toggle', sub: 'A guess. Off by default: your answer was to track hours, not cost them.' },
            { key: 'wear', label: 'Wear a block', kind: 'number', money: true, decimal: false, step: 10, optional: true },
            { key: 'wearOn', label: 'Wear in the cost of a block', kind: 'toggle' },
          ]}
          initial={{ rate: r.labourRate ? String(r.labourRate) : '', labourOn: r.labourOn, wear: r.wearPerBlock === null ? '' : String(r.wearPerBlock), wearOn: r.wearOn }}
          label={() => 'LABOUR AND WEAR'}
          save={(v) => save({ labourRate: nv(v, 'rate'), labourOn: v.labourOn === true, wearPerBlock: nv(v, 'wear'), wearOn: v.wearOn === true })}
          done={() => 'Hours and wear saved.'}
          onClose={() => setHours(false)}
        />
      )}
      {rate && (
        <SheetForm
          title="Type an exchange rate"
          section={MONEY}
          today={f.today}
          fields={[
            { key: 'day', label: 'Day', kind: 'day' },
            { key: 'v', label: '₡ to US$1', kind: 'number', step: 1, hint: `Now ${fx.today.rate}.` },
          ]}
          initial={{ day: f.today, v: '' }}
          check={(v) => ((nv(v, 'v') ?? 0) < 100 || (nv(v, 'v') ?? 0) > 5000 ? 'Type colones to the dollar, for example 505.' : null)}
          label={(v) => `RATE ${sv(v, 'day')}`}
          save={(v) => setManualRate(store, sv(v, 'day') || f.today, nv(v, 'v') as number)}
          done={(v) => `₡${sv(v, 'v')} to US$1 saved for ${dayShort(sv(v, 'day') || f.today)}.`}
          onClose={() => setRate(false)}
        />
      )}
      {shelf && (
        <SheetForm
          title="Cold store shelf life"
          section={MONEY}
          today={f.today}
          fields={[{ key: 'd', label: 'Days a fresh pick counts as on hand', kind: 'number', unit: 'days', decimal: false, step: 1, quick: [5, 7, 10, 14] }]}
          initial={{ d: String(r.shelfDays) }}
          check={(v) => ((nv(v, 'd') ?? 0) < 1 || (nv(v, 'd') ?? 0) > 30 ? 'Type 1 to 30 days.' : null)}
          label={() => 'SHELF LIFE'}
          save={(v) => save({ shelfDays: Math.round(nv(v, 'd') as number) })}
          done={(v) => `Shelf life ${sv(v, 'd')} days.`}
          onClose={() => setShelf(false)}
        />
      )}
      {s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
    </Page>
  )
}

function ItemPrice({ item, prices, f, save, onClose }: { item: Item; prices: Price[]; f: Farm; save: (n: number) => Promise<void>; onClose: () => void }) {
  const hist = priceHistory(item.id, prices).slice(0, 8)
  return (
    <SheetForm
      title={plain(item.name)}
      section={MONEY}
      today={f.today}
      fields={[
        { key: 'p', label: `New price, ₡ a ${item.unit.toLowerCase()}`, kind: 'number', money: true, step: 100, hint: hist[0] ? `Latest ${crc(Number(hist[0].price_crc))}, ${dayShort(hist[0].priced_on)}.` : 'No price yet.' },
        { key: 'h', label: '', kind: 'info', text: () => (hist.length > 1 ? `Before: ${hist.slice(1).map((x) => `${crc(Number(x.price_crc))} (${dayShort(x.priced_on)})`).join(', ')}.` : 'A new price is added to the history; costs use the latest.') },
      ]}
      initial={{ p: '' }}
      check={(v) => ((nv(v, 'p') ?? -1) < 0 ? 'Type the price.' : null)}
      label={(v) => `${item.name.toUpperCase()} ₡${sv(v, 'p')} PER ${item.unit.toUpperCase()}`}
      save={(v) => save(nv(v, 'p') as number)}
      done={(v) => `${plain(item.name)}: ${crc(nv(v, 'p'))} a ${item.unit.toLowerCase()}.`}
      onClose={onClose}
    />
  )
}

