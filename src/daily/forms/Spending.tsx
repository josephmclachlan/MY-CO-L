import { useState } from 'react'
import { addMove } from '../../lib/moneyActions'
import { LINES } from '../../lib/money'
import { useMoneySettings } from '../../store/useMoney'
import { useFx } from '../../store/useFx'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Btn, DayField, NumberEntry, PickField, TextField, Toggle, crc, numOf, usd, usePhone, Attn } from '../ui/kit'
import { plain } from '../plain'
import { FormFrame, useSave } from './frame'

// Spending (spec 4.3): addMove, the same action as the Terminal's SPENDING tab.

const OUT = LINES.filter((l) => l.kind === 'out' && !l.auto)

export function SpendingForm({ f, bill, onClose }: { f: Farm; bill?: { line: string; amount: number; who: string; notes: string }; onClose: () => void }) {
  const phone = usePhone()
  const nav = useNav()
  const sec = sectionById('money')
  const ms = useMoneySettings()
  const fx = useFx()
  const [amount, setAmount] = useState(bill ? String(Math.round(bill.amount)) : '')
  const [line, setLine] = useState<string | null>(bill?.line ?? null)
  const [day, setDay] = useState(f.today)
  const [ivaOn, setIvaOn] = useState(false)
  const [iva, setIva] = useState('')
  const [invoice, setInvoice] = useState('')
  const [note, setNote] = useState(bill?.notes ?? '')
  const [who] = useState(bill?.who ?? '')
  const save = useSave()
  const a = numOf(amount)
  const ivaAuto = a && ms.ivaPct > 0 ? Math.round((a * ms.ivaPct) / (100 + ms.ivaPct)) : 0
  const ivaVal = ivaOn ? (iva.trim() ? numOf(iva) : ivaAuto) : null
  const missing = !(a && a > 0) ? 'Enter the amount' : !line ? 'Choose what it was for' : null
  const supplies = !bill && (line === 'substrate' || line === 'packaging' || line === 'cultures')
  const submit = async () => {
    if (missing || !line) return
    const r = await save.run(`SPEND ${crc(a)} ${line.toUpperCase()}`, () => addMove(save.store, { day, line, amount: a, iva: ivaVal, invoice, notes: note, who: who || null }), () => `${crc(a)} for ${plain(LINES.find((l) => l.id === line)!.label).toLowerCase()} saved.`)
    if (r) onClose()
  }
  const foot = (
    <>
      {save.err && <p className="small" style={{ color: 'var(--d-alarm)', width: '100%' }}>{save.err}</p>}
      <Btn kind="primary" big block={phone} disabled={!!missing || save.busy} onClick={submit}>
        {missing ?? `Save ${crc(a)}`}
      </Btn>
    </>
  )
  return (
    <FormFrame title="Spending" section={sec} onClose={onClose} foot={foot} dirty={!!amount}>
      <div style={{ display: 'grid', gap: 16 }}>
        <NumberEntry label="How much?" value={amount} onChange={setAmount} money decimal={false} step={1000} quick={[1000, 5000, 10000]} sub={a ? usd(fx.today.rate ? a / fx.today.rate : null) : undefined} />
        <PickField label="What was it for?" value={line} options={OUT.map((l) => ({ id: l.id, label: plain(l.label) }))} onPick={setLine} placeholder="Choose" />
        {supplies && (
          <Attn kind="Check" what="Was this a supplies delivery?" detail="A delivery booked in Supplies only moves the stock. Its cost goes in the books here, when you type the supplier's bill. Type each bill once." action="Open supplies" onAction={() => (onClose(), nav.go('manifest'))} />
        )}
        <DayField label="Day paid" value={day} onChange={setDay} today={f.today} max={f.today} />
        <Toggle on={ivaOn} onChange={setIvaOn} label="The receipt shows IVA" sub={ivaOn ? `IVA inside: ${crc(ivaVal ?? 0)}. Type a different figure below if the receipt says so.` : 'Turn on for an e-invoice with IVA, so it counts for the tax return.'} />
        {ivaOn && <TextField label="IVA on the receipt (₡)" value={iva} onChange={setIva} decimal placeholder={String(ivaAuto)} />}
        <TextField label="Invoice number (optional)" value={invoice} onChange={setInvoice} />
        <TextField label="Note (optional)" value={note} onChange={setNote} area />
      </div>
    </FormFrame>
  )
}
