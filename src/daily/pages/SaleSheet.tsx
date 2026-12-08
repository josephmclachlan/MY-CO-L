import { useState } from 'react'
import { useTable } from '../../store/StoreContext'
import { useFx } from '../../store/useFx'
import { STATION } from '../../data/farm'
import { CHANNELS } from '../../data/ledger'
import { issueReceipts, markOwed, markPaid, setPayMethod, writeOff } from '../../lib/moneyActions'
import { PAY_LABEL, PAY_SOURCES, sourceOf } from '../../lib/paymethod'
import { paidDay, payStatus, receiptText } from '../../lib/money'
import { netOf } from '../../lib/iva'
import type { Sale } from '../../lib/trade'
import { useNav } from '../nav/route'
import { useSave } from '../forms/frame'
import { Btn, Overlay, Segmented, crc, dayShort, kgf } from '../ui/kit'
import { TwoTap } from '../ui/twotap'
import { copyText } from '../ui/copy'
import { speciesLook } from '../species'
import { plain } from '../plain'

// One sale, opened from Sales, Money owed or a buyer: the receipt, paid or owed, write off, delete.
// The Terminal's RECEIPTS tab and TRADE delete, with the same lib actions.

const RED = '#B42318'

export function SaleSheet({ id, today, onClose }: { id: string; today: string; onClose: () => void }) {
  const sales = useTable<Sale>('sales')
  const s = sales.find((x) => x.id === id) ?? null
  const fx = useFx()
  const nav = useNav()
  const sv = useSave()
  const [msg, setMsg] = useState('')
  if (!s) return null
  const st = payStatus(s)
  const sp = speciesLook(s.species_key ?? '').name
  const text = receiptText({ sale: s, farm: STATION.company, place: STATION.place, speciesName: (k) => speciesLook(k).name, fx: fx.rate(s.sold_on) })
  const who = s.buyer ?? 'a market buyer'
  const iva = Number(s.iva_crc ?? 0)
  return (
    <Overlay title={`Sale ${s.receipt_no ?? '(no receipt number)'}`} onClose={onClose} narrow>
      <div className="d-facts" style={{ marginBottom: 12 }}>
        <div>
          <b>{crc(Number(s.amount_crc))}</b>
          <span>{iva ? `${crc(netOf(s))} + IVA ${crc(iva)}` : 'No IVA'}</span>
        </div>
        <div>
          <b>{kgf(Number(s.kg), 2)}</b>
          <span>
            {sp}
            {s.form !== 'fresh' ? `, ${s.form}` : ''}
          </span>
        </div>
        <div>
          <b style={{ color: st === 'owed' ? '#7A4300' : st === 'written_off' ? RED : undefined }}>{st === 'paid' ? 'Paid' : st === 'owed' ? 'Owed' : 'Written off'}</b>
          <span>{st === 'paid' ? `on ${dayShort(paidDay(s))}` : `sold ${dayShort(s.sold_on)}`}</span>
        </div>
      </div>
      <p className="small muted">
        {dayShort(s.sold_on)} to {who} · {plain(CHANNELS.find((c) => c.id === s.channel)?.label ?? s.channel)}
        {s.lot_codes?.length ? ` · lots ${s.lot_codes.join(' ')}` : ''}
        {s.notes ? ` · ${s.notes}` : ''}
      </p>
      {st === 'paid' && (
        <div style={{ margin: '12px 0 0' }}>
          <Segmented
            label="Paid by"
            block
            value={sourceOf(s)}
            options={PAY_SOURCES.filter((p) => p !== 'unset' || sourceOf(s) === 'unset').map((p) => ({ id: p, label: PAY_LABEL[p] }))}
            onPick={(p) => p !== 'unset' && void sv.run(`PAID BY ${PAY_LABEL[p].toUpperCase()}`, () => setPayMethod(sv.store, [s.id], p), () => `Marked as paid by ${PAY_LABEL[p]}.`)}
          />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        {st !== 'paid' && (
          <Btn kind="primary" disabled={sv.busy} onClick={() => void sv.run(`SALE MARKED PAID ${today}`, () => markPaid(sv.store, [s.id], today), () => `${who} paid ${crc(Number(s.amount_crc))} today.`)}>
            Paid today
          </Btn>
        )}
        {st === 'paid' && (
          <TwoTap sm={false} kind="outline" onYes={() => void sv.run('SALE MARKED OWED', () => markOwed(sv.store, [s.id]), () => `This sale to ${who} is now on account (owed).`)}>
            Not paid yet
          </TwoTap>
        )}
        {st === 'owed' && (
          <TwoTap sm={false} kind="outline" onYes={() => void sv.run(`WRITTEN OFF ${s.receipt_no ?? ''}`, () => writeOff(sv.store, [s.id], today), () => `${crc(Number(s.amount_crc))} from ${who} written off. It counts as a cost this month.`)}>
            Write it off
          </TwoTap>
        )}
        {s.lot_codes?.length ? (
          <Btn kind="quiet" onClick={() => (onClose(), nav.go('trace', `open:${s.lot_codes!.join(' ')}`))}>
            Trace its lots
          </Btn>
        ) : null}
      </div>
      <label className="small muted" htmlFor="rcpt">
        Receipt, ready for WhatsApp
      </label>
      <textarea id="rcpt" className="d-input" readOnly value={text} style={{ width: '100%', minHeight: 200, padding: 12, fontFamily: 'inherit', marginTop: 4 }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
        {!s.receipt_no && (
          <Btn kind="outline" onClick={() => void sv.run('RECEIPT NUMBER GIVEN', () => issueReceipts(sv.store, [s.id]), (r) => `Receipt number ${r[0]?.receipt_no ?? ''} given.`)}>
            Give it a number
          </Btn>
        )}
        <Btn kind="outline" onClick={() => void copyText(text).then((ok) => setMsg(ok ? 'Receipt copied. Paste it in WhatsApp.' : 'Could not copy. Select the text by hand.'))}>
          Copy receipt
        </Btn>
        <span style={{ flex: 1 }} />
        <TwoTap sm={false} kind="outline" onYes={() => void sv.run(`SALE DELETED ${s.receipt_no ?? ''}`, () => sv.store.del('sales', s.id).then(() => true), () => 'Sale deleted. Undo brings it back.').then((r) => r && onClose())}>
          Delete sale
        </TwoTap>
      </div>
      {(msg || sv.err) && (
        <p className="small" role="status" style={{ color: sv.err ? RED : undefined, marginTop: 8 }}>
          {sv.err ?? msg}
        </p>
      )}
      <p className="small muted" style={{ marginTop: 10 }}>
        A receipt number never changes once given. This is not an electronic invoice (factura electrónica): ask the accountant which sales need one.
      </p>
    </Overlay>
  )
}
