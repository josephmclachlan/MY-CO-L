import { PAY_LABEL, type PayMethod } from '../../lib/paymethod'
import { useMemo, useState } from 'react'
import { salePrice } from '../../lib/rates'
import { saleRow } from '../../lib/saleRow'
import { withIva, type IvaMode } from '../../lib/iva'
import { buyers as buyerList } from '../../lib/trade'
import { FRESH_SPECIES, type Channel } from '../../data/ledger'
import { useMoneySettings } from '../../store/useMoney'
import { useFx } from '../../store/useFx'
import type { Sale } from '../../lib/trade'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Btn, DayField, NumberEntry, Overlay, PickField, Segmented, SpeciesBadge, Stepper, crc, kgf, numOf, usd, usePhone } from '../ui/kit'
import { speciesLook, bySpeciesOrder } from '../species'
import { FormFrame, Saved, useSave } from './frame'

// New sale (spec 4.3). Business buyers: the list price, then IVA added on the e-invoice. Feria or private:
// one round price a kg with the IVA inside. Each species is its own sale row, built by saleRow, exactly
// as the Terminal's NEW SALE builds it.

type Kind = 'business' | 'feria'
type Pay = PayMethod | 'owed'

interface Line {
  species: string
  kg: number
  price: number | null
}

export function SaleForm({ f, onClose }: { f: Farm; onClose: () => void }) {
  const phone = usePhone()
  const nav = useNav()
  const sec = sectionById('sell')
  const ms = useMoneySettings()
  const fx = useFx()
  const [kind, setKind] = useState<Kind>('business')
  const [buyer, setBuyer] = useState<string | null>(null)
  const [newBuyers, setNewBuyers] = useState<string[]>([])
  const [day, setDay] = useState(f.today)
  const [pay, setPay] = useState<Pay>('sinpe')
  const [all, setAll] = useState(false)
  const [lines, setLines] = useState<Record<string, Line>>({})
  const [edit, setEdit] = useState<{ species: string; what: 'kg' | 'price' } | null>(null)
  const [editVal, setEditVal] = useState('')
  const [done, setDone] = useState<Sale[] | null>(null)
  const save = useSave()

  const ivaMode: IvaMode = !(ms.ivaPct > 0) ? 'none' : kind === 'business' ? 'top' : 'inside'
  const step = kind === 'business' ? 0.5 : 0.25
  const onHand = useMemo(() => new Map(f.cold.species.map((s) => [s.species, s.onHand])), [f.cold])
  const species = useMemo(() => {
    const withStock = [...onHand.entries()].filter(([, kg]) => kg > 0).map(([k]) => k)
    const list = all || !withStock.length ? FRESH_SPECIES : withStock
    return [...list].sort(bySpeciesOrder)
  }, [onHand, all])
  const known = useMemo(() => buyerList(f.money.sales).filter((b) => b.channel === 'restaurant' || b.channel === 'shop' || b.channel === 'delivery' || b.channel === 'direct'), [f.money.sales])
  const kb = known.find((b) => b.name === buyer)
  const channel: Channel = kind === 'business' ? (kb?.channel === 'shop' ? 'shop' : 'restaurant') : 'market'
  const owedBy = useMemo(() => new Map(f.money.owed.buyers.map((b) => [b.buyer.toUpperCase(), b.crc])), [f.money.owed])
  const buyerOptions = [
    ...newBuyers.map((n) => ({ id: n, label: n, sub: 'New buyer' })),
    ...known.map((b) => ({ id: b.name, label: b.name, sub: `Last bought ${b.last}${owedBy.get(b.name.toUpperCase()) ? ` · owes ${crc(owedBy.get(b.name.toUpperCase()))}` : ''}` })),
  ]
  const lineOf = (sp: string): Line => lines[sp] ?? { species: sp, kg: 0, price: salePrice(sp, 'fresh', f.rt).price }
  const setLine = (sp: string, p: Partial<Line>) => setLines((ls) => ({ ...ls, [sp]: { ...lineOf(sp), ...p } }))
  const used = Object.values(lines).filter((l) => l.kg > 0)
  const base = used.reduce((n, l) => n + (l.price === null ? 0 : Math.round(l.kg * l.price)), 0)
  const split = withIva(base, ivaMode, ms.ivaPct)
  const owed = pay === 'owed'
  const missing = !used.length ? 'Add kilos' : used.some((l) => l.price === null) ? 'Set a price' : kind === 'business' && !buyer ? 'Choose the buyer' : owed && !buyer ? 'Name who owes' : null
  const rate = fx.rate(day) // the sale day's own rate, never today's for a past sale

  const submit = async () => {
    if (missing) return
    const res = await save.run(
      `SALE ${used.map((l) => speciesLook(l.species).code).join(' ')} ${crc(split.total)}`,
      async () => {
        const made: Sale[] = []
        for (const l of used) made.push(saleRow({ day, buyer, channel, species: l.species, form: 'fresh', grade: 'A', kg: l.kg, pricePerKg: l.price, ivaMode, ivaPct: ms.ivaPct, notes: null, owed, payMethod: pay === 'owed' ? null : pay, existing: [...f.money.sales, ...made] }))
        await save.store.put('sales', made)
        return made
      },
      () => `Sale of ${kgf(used.reduce((n, l) => n + l.kg, 0))} for ${crc(split.total)} saved${owed ? ' and added to money owed' : ''}.`,
    )
    if (res) {
      if (phone) setDone(res)
      else onClose()
    }
  }

  if (done)
    return (
      <FormFrame title="New sale" section={sec} onClose={onClose}>
        <Saved
          sentence={`${done.map((s) => `${kgf(s.kg)} ${speciesLook(s.species_key).name.toLowerCase()}`).join(', ')} for ${crc(done.reduce((n, s) => n + s.amount_crc, 0))}.${done[0].pay_status === 'owed' ? ' Added to money owed.' : ''}`}
          facts={[
            { label: 'Receipt', value: done[0].receipt_no ?? '-' },
            { label: 'IVA inside', value: crc(done.reduce((n, s) => n + (s.iva_crc ?? 0), 0)) },
            { label: 'Cold store now', value: kgf(f.cold.onHand) },
          ]}
          actions={
            <>
              <Btn kind="primary" big block onClick={() => (setDone(null), setLines({}))}>
                New sale
              </Btn>
              <Btn kind="outline" big block onClick={() => (onClose(), nav.go('today'))}>
                Back to Today
              </Btn>
            </>
          }
        />
      </FormFrame>
    )

  const foot = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
        <span className="small muted">
          {ivaMode === 'top' ? `Subtotal ${crc(split.net)} + IVA ${crc(split.iva)}` : ivaMode === 'inside' ? `IVA ${crc(split.iva)} is inside the price` : 'No IVA'}
        </span>
        <span style={{ textAlign: 'right' }}>
          <b className="num" style={{ fontSize: 24 }}>{crc(split.total)}</b>
          <span className="small muted" style={{ display: 'block' }}>{usd(rate ? split.total / rate : null)}</span>
        </span>
      </div>
      {save.err && <p className="small" style={{ color: 'var(--d-alarm)' }}>{save.err}</p>}
      <Btn kind="primary" big block disabled={!!missing || save.busy} onClick={submit}>
        {missing ?? `Save sale of ${crc(split.total)}`}
      </Btn>
    </div>
  )
  return (
    <FormFrame title="New sale" section={sec} onClose={onClose} foot={foot} dirty={used.length > 0}>
      <div style={{ display: 'grid', gap: 16 }}>
        <Segmented label="Who is buying" block value={kind} options={[{ id: 'business', label: 'Business buyer' }, { id: 'feria', label: 'Feria or private' }]} onPick={(k) => (setKind(k), setPay(k === 'business' ? 'sinpe' : 'cash'))} />
        <p className="small muted" style={{ marginTop: -8 }}>
          {kind === 'business' ? `The list price a kg, then ${ms.ivaPct}% IVA added on the e-invoice.` : 'One round price a kg. The IVA is already inside it.'}
        </p>
        <PickField label={kind === 'business' ? 'Buyer' : 'Buyer (optional)'} title="Choose the buyer" value={buyer} options={buyerOptions} onPick={setBuyer} placeholder={kind === 'business' ? 'Choose the buyer' : 'Walk-up customer'} addNew={{ label: 'Add a new buyer', run: (t) => { const n = t.trim(); if (n) { setNewBuyers((b) => [n, ...b]); setBuyer(n) } } }} />
        <div style={{ display: 'grid', gap: 4 }}>
          <span className="eyebrow">What they bought</span>
          <div className="d-list">
            {species.map((sp) => {
              const l = lineOf(sp)
              const have = onHand.get(sp) ?? 0
              return (
                <div key={sp} className="d-row" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <SpeciesBadge species={sp} />
                  <span className="main">
                    <b>{speciesLook(sp).name}</b>
                    <small>
                      {kgf(have)} on hand ·{' '}
                      <button type="button" style={{ border: 0, background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline' }} onClick={() => (setEdit({ species: sp, what: 'price' }), setEditVal(l.price ? String(l.price) : ''))}>
                        {l.price === null ? 'set a price' : `${crc(l.price)} a kg`}
                      </button>
                      {l.kg > have && <span style={{ color: 'var(--d-soon)' }}> · more than the cold store shows</span>}
                    </small>
                  </span>
                  <Stepper label={`kilos of ${speciesLook(sp).name}`} value={l.kg} step={step} onChange={(v) => setLine(sp, { kg: v })} fmt={(v) => (v ? `${v} kg` : '0')} />
                  <Btn sm kind="quiet" label="Type exact kilos" onClick={() => (setEdit({ species: sp, what: 'kg' }), setEditVal(l.kg ? String(l.kg) : ''))}>
                    Type
                  </Btn>
                </div>
              )
            })}
          </div>
          {!all && (
            <div>
              <Btn sm kind="quiet" onClick={() => setAll(true)}>
                Show every species
              </Btn>
            </div>
          )}
        </div>
        <Segmented
          label="Payment"
          block
          value={pay}
          options={[...(kind === 'business' ? (['sinpe', 'transfer', 'cash', 'card'] as const) : (['cash', 'sinpe', 'card', 'transfer'] as const)).map((p) => ({ id: p, label: PAY_LABEL[p] })), { id: 'owed' as const, label: kind === 'business' ? 'On account' : 'Not yet paid' }]}
          onPick={setPay}
        />
        <DayField label="Day of the sale" value={day} onChange={setDay} today={f.today} max={f.today} />
      </div>
      {edit && (
        <Overlay
          title={edit.what === 'kg' ? `Kilos of ${speciesLook(edit.species).name}` : `Price a kg, ${speciesLook(edit.species).name}`}
          onClose={() => setEdit(null)}
          narrow
          foot={
            <Btn
              kind="primary"
              big
              block
              onClick={() => {
                const v = numOf(editVal)
                if (edit.what === 'kg') setLine(edit.species, { kg: v ?? 0 })
                else setLine(edit.species, { price: v && v > 0 ? Math.round(v) : null })
                setEdit(null)
              }}
            >
              Done
            </Btn>
          }
        >
          <NumberEntry label={edit.what === 'kg' ? 'Kilos' : kind === 'business' ? 'Price a kg before IVA' : 'Final price a kg, IVA inside'} value={editVal} onChange={setEditVal} unit={edit.what === 'kg' ? 'kg' : undefined} money={edit.what === 'price'} step={edit.what === 'kg' ? 0.05 : 500} decimal={edit.what === 'kg'} />
        </Overlay>
      )}
    </FormFrame>
  )
}
