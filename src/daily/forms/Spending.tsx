import { useState } from 'react'
import { addMove, editMove } from '../../lib/moneyActions'
import { LINES, TYPED_LINES, type CashMove } from '../../lib/money'
import { useMoneySettings } from '../../store/useMoney'
import { useFx } from '../../store/useFx'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Btn, DayField, NumberEntry, PickField, Segmented, TextField, Toggle, crc, numOf, usd, usePhone, Attn } from '../ui/kit'
import { moneyLine, plain } from '../plain'
import { FormFrame, useSave } from './frame'

// Spending and money in (spec 4.3): addMove / editMove, the same actions as the Terminal's SPENDING tab.
// Money in here is never a sale: loans, savings put in, tours and workshops.

type Kind = 'out' | 'in'
const linesOf = (k: Kind) => TYPED_LINES.filter((l) => l.kind === k)
/** IVA can only be claimed on a real cost of the farm: not on tax paid, owner's pay or loan payments. */
const canIva = (line: string | null) => !!line && LINES.find((l) => l.id === line)?.kind === 'out' && (!!LINES.find((l) => l.id === line)?.pnl || line === 'equipment')

export function SpendingForm({ f, bill, move, onClose }: { f: Farm; bill?: { line: string; amount: number; who: string; notes: string }; move?: CashMove; onClose: () => void }) {
  const phone = usePhone()
  const nav = useNav()
  const sec = sectionById('money')
  const ms = useMoneySettings()
  const fx = useFx()
  const start = move ?? null
  const [kind, setKind] = useState<Kind>(start && LINES.find((l) => l.id === start.line)?.kind === 'in' ? 'in' : 'out')
  const [amount, setAmount] = useState(start ? String(Number(start.amount_crc)) : bill ? String(Math.round(bill.amount)) : '')
  const [line, setLine] = useState<string | null>(start?.line ?? bill?.line ?? null)
  const [day, setDay] = useState(start?.day ?? f.today)
  const [ivaOn, setIvaOn] = useState(!!start?.iva_crc)
  const [iva, setIva] = useState(start?.iva_crc ? String(Number(start.iva_crc)) : '')
  const [invoice, setInvoice] = useState(start?.invoice_no ?? '')
  const [note, setNote] = useState(start?.notes ?? bill?.notes ?? '')
  const [who, setWho] = useState(start?.who ?? bill?.who ?? '')
  const save = useSave()
  const a = numOf(amount)
  const ivaHere = canIva(line)
  const ivaAuto = a && ms.ivaPct > 0 ? Math.round((a * ms.ivaPct) / (100 + ms.ivaPct)) : 0
  const ivaVal = ivaHere && ivaOn ? (iva.trim() ? numOf(iva) : ivaAuto) : null
  const missing = !(a && a > 0) ? 'Enter the amount' : !line ? (kind === 'out' ? 'Choose what it was for' : 'Choose where it came from') : null
  const supplies = !bill && !start && (line === 'substrate' || line === 'packaging' || line === 'cultures')
  const lineWord = (id: string) => moneyLine(id, LINES.find((l) => l.id === id)?.label ?? id).toLowerCase()
  const submit = async () => {
    if (missing || !line) return
    const input = { day, line, amount: a, iva: ivaVal, invoice: ivaHere ? invoice : null, notes: note, who: who || null }
    const r = start
      ? await save.run(`EDIT ${crc(a)} ${line.toUpperCase()}`, () => editMove(save.store, start, input).then(() => true), () => `Entry changed: ${crc(a)} for ${lineWord(line)}.`)
      : await save.run(`${kind === 'out' ? 'SPEND' : 'CASH IN'} ${crc(a)} ${line.toUpperCase()}`, () => addMove(save.store, input), () => (kind === 'out' ? `${crc(a)} for ${lineWord(line)} saved.` : `${crc(a)} in (${lineWord(line)}) saved.`))
    if (r) onClose()
  }
  const foot = (
    <>
      {save.err && <p className="small" style={{ color: 'var(--d-alarm)', width: '100%' }}>{save.err}</p>}
      <Btn kind="primary" big block={phone} disabled={!!missing || save.busy} onClick={submit}>
        {missing ?? (start ? `Save changes` : `Save ${crc(a)}`)}
      </Btn>
    </>
  )
  return (
    <FormFrame title={start ? 'Change an entry' : kind === 'out' ? 'Spending' : 'Money in'} section={sec} onClose={onClose} foot={foot} dirty={!!amount && !start}>
      <div style={{ display: 'grid', gap: 16 }}>
        {!start && !bill && (
          <Segmented
            label="Money out or in"
            block
            value={kind}
            onPick={(k) => (setKind(k), setLine(null))}
            options={[
              { id: 'out', label: 'Money out' },
              { id: 'in', label: 'Money in (not a sale)' },
            ]}
          />
        )}
        <NumberEntry label="How much?" value={amount} onChange={setAmount} money decimal={false} step={1000} quick={[1000, 5000, 10000]} sub={a ? usd(fx.rate(day) ? a / fx.rate(day) : null) : undefined} />
        <PickField label={kind === 'out' ? 'What was it for?' : 'Where did it come from?'} value={line} options={linesOf(kind).map((l) => ({ id: l.id, label: plain(l.label) }))} onPick={setLine} placeholder="Choose" />
        {supplies && (
          <Attn kind="Check" what="Was this a supplies delivery?" detail="A delivery booked in Supplies only moves the stock. Its cost goes in the books here, when you type the supplier's bill. Type each bill once." action="Open supplies" onAction={() => (onClose(), nav.go('manifest'))} />
        )}
        <DayField label={kind === 'out' ? 'Day paid' : 'Day it came in'} value={day} onChange={setDay} today={f.today} max={f.today} />
        <TextField label={kind === 'out' ? 'Paid to (optional)' : 'From (optional)'} value={who} onChange={setWho} />
        {ivaHere && (
          <>
            <Toggle on={ivaOn} onChange={setIvaOn} label="The receipt shows IVA" sub={ivaOn ? `IVA inside: ${crc(ivaVal ?? 0)}. Type a different figure below if the receipt says so (1% on farm inputs).` : 'Turn on for an e-invoice with IVA, so it counts against the IVA you owe.'} />
            {ivaOn && <TextField label="IVA on the receipt (₡)" value={iva} onChange={setIva} decimal placeholder={String(ivaAuto)} />}
            <TextField label="E-invoice number (optional)" value={invoice} onChange={setInvoice} hint="IVA only counts with an e-invoice in your name." />
          </>
        )}
        <TextField label="Note (optional)" value={note} onChange={setNote} area />
      </div>
    </FormFrame>
  )
}
