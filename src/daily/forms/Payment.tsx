import { useMemo, useState } from 'react'
import { issueReceipts, markPaid } from '../../lib/moneyActions'
import { PAY_LABEL, PAY_METHODS, type PayMethod } from '../../lib/paymethod'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { Btn, Check, DayField, PickField, Segmented, crc, dayShort, kgf, usePhone } from '../ui/kit'
import { speciesLook } from '../species'
import { FormFrame, useSave } from './frame'

// Payment received (spec 4.3): pick the buyer (those who owe first), tick the sales, the day.
// markPaid and issueReceipts are the Terminal's OWED actions.

export function PaymentForm({ f, buyer: start, onClose }: { f: Farm; buyer?: string; onClose: () => void }) {
  const phone = usePhone()
  const sec = sectionById('sell')
  const ow = f.money.owed
  const [buyer, setBuyer] = useState<string | null>(start ?? (ow.buyers.length === 1 ? ow.buyers[0].buyer : null))
  const b = ow.buyers.find((x) => x.buyer === buyer) ?? null
  const [ticked, setTicked] = useState<Set<string> | null>(null)
  const ids = useMemo(() => ticked ?? new Set(b?.sales.map((s) => s.sale.id) ?? []), [ticked, b])
  const [day, setDay] = useState(f.today)
  const [method, setMethod] = useState<PayMethod>('sinpe')
  const save = useSave()
  const total = b ? b.sales.filter((s) => ids.has(s.sale.id)).reduce((n, s) => n + s.sale.amount_crc, 0) : 0
  const missing = !b ? 'Choose the buyer' : !ids.size ? 'Tick a sale' : null
  const submit = async () => {
    if (missing || !b) return
    const list = [...ids]
    const r = await save.run(
      `PAID ${b.buyer.toUpperCase()} ${crc(total)}`,
      async () => {
        await markPaid(save.store, list, day, method)
        await issueReceipts(save.store, list)
        return list.length
      },
      (n) => `${b.buyer} paid ${crc(total)} for ${n} sale${n === 1 ? '' : 's'}.`,
    )
    if (r !== null) onClose()
  }
  const foot = (
    <>
      {save.err && <p className="small" style={{ color: 'var(--d-alarm)', width: '100%' }}>{save.err}</p>}
      <Btn kind="primary" big block={phone} disabled={!!missing || save.busy} onClick={submit}>
        {missing ?? `Save payment of ${crc(total)}`}
      </Btn>
    </>
  )
  return (
    <FormFrame title="Payment received" section={sec} onClose={onClose} foot={foot}>
      <div style={{ display: 'grid', gap: 16 }}>
        {!ow.buyers.length ? (
          <p className="muted">Nobody owes anything right now.</p>
        ) : (
          <PickField label="Who paid?" value={buyer} options={ow.buyers.map((x) => ({ id: x.buyer, label: x.buyer, sub: `Owes ${crc(x.crc)} · oldest ${x.days} days` }))} onPick={(v) => (setBuyer(v), setTicked(null))} placeholder="Choose the buyer" />
        )}
        {b && (
          <div className="d-list">
            {b.sales.map((s) => (
              <Check
                key={s.sale.id}
                on={ids.has(s.sale.id)}
                onChange={(v) => {
                  const n = new Set(ids)
                  if (v) n.add(s.sale.id)
                  else n.delete(s.sale.id)
                  setTicked(n)
                }}
                label={`${dayShort(s.sale.sold_on)} · ${kgf(s.sale.kg)} ${speciesLook(s.sale.species_key).name.toLowerCase()} · ${crc(s.sale.amount_crc)}`}
              />
            ))}
          </div>
        )}
        <Segmented label="Paid by" block value={method} options={PAY_METHODS.map((p) => ({ id: p, label: PAY_LABEL[p] }))} onPick={setMethod} />
        <DayField label="Day the money came in" value={day} onChange={setDay} today={f.today} max={f.today} />
      </div>
    </FormFrame>
  )
}
