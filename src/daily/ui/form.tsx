import { useState, type ReactNode } from 'react'
import type { Section } from '../nav/dailyMap'
import { FormFrame, useSave } from '../forms/frame'
import { Btn, DayField, Field, NumberEntry, Overlay, PickField, Segmented, TextField, Toggle, numOf, usePhone, type PickOption } from './kit'
import { Icon } from './icons'
import { plain } from '../plain'

// One form builder for the many small forms (spec 5, GenericForm): a list of typed fields, one save action.
// Every control is the app's own: list pickers, the calendar, the keypad. Nothing here knows about any table.

export type Values = Record<string, string | boolean | null>

interface Base {
  key: string
  label: string
  hint?: string
  /** Leave the field out when this returns false. */
  when?: (v: Values) => boolean
  optional?: boolean
}
export type FieldSpec =
  | (Base & { kind: 'text' | 'note'; placeholder?: string; upper?: boolean })
  | (Base & { kind: 'number'; unit?: string; step?: number; decimal?: boolean; money?: boolean; quick?: number[] })
  | (Base & { kind: 'day'; future?: boolean })
  | (Base & { kind: 'time' })
  | (Base & { kind: 'pick'; options: PickOption[] | ((v: Values) => PickOption[]); placeholder?: string; addNew?: boolean })
  | (Base & { kind: 'seg'; options: { id: string; label: string }[] })
  /** Any number of options; the value is the picked ids joined by commas (read it with mv). */
  | (Base & { kind: 'multi'; options: { id: string; label: string }[] })
  | (Base & { kind: 'toggle'; sub?: string })
  | (Base & { kind: 'info'; text: (v: Values) => ReactNode })

/** A number in a row of other fields: typed on a computer, the keypad in its own sheet on a phone. */
export function NumField({ label, value, onChange, unit, step = 1, decimal = true, money, hint, quick }: { label: string; value: string; onChange: (v: string) => void; unit?: string; step?: number; decimal?: boolean; money?: boolean; hint?: string; quick?: number[] }) {
  const phone = usePhone()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  if (!phone) return <NumberEntry label={label} value={value} onChange={onChange} unit={unit} step={step} decimal={decimal} money={money} sub={hint} quick={quick} />
  const n = numOf(value)
  return (
    <Field label={label} hint={hint}>
      <button type="button" className="d-pickbtn" onClick={() => (setDraft(value), setOpen(true))}>
        <span className="v">{n === null ? <span className="ph">Tap to enter</span> : <b className="num" style={{ fontSize: 18 }}>{money ? `₡${n.toLocaleString('en-US')}` : value}{unit ? ` ${unit}` : ''}</b>}</span>
        <Icon name="next" size={18} />
      </button>
      {open && (
        <Overlay title={label} onClose={() => setOpen(false)} narrow foot={<Btn kind="primary" big block onClick={() => (onChange(draft), setOpen(false))}>Done</Btn>}>
          <NumberEntry label={label} value={draft} onChange={setDraft} unit={unit} step={step} decimal={decimal} money={money} />
        </Overlay>
      )}
    </Field>
  )
}

/** A time of day as HH:MM, typed with the number keys, with a "Now" button. No system time picker. */
export function TimeField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const fix = (raw: string) => {
    const d = raw.replace(/\D/g, '').slice(0, 4)
    return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d
  }
  const now = () => {
    const t = new Date()
    onChange(`${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`)
  }
  return (
    <Field label={label} hint={hint ?? '24-hour clock, like 14:30.'}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="d-input num" style={{ width: 120, fontSize: 18, textAlign: 'center' }} type="text" inputMode="numeric" placeholder="14:30" aria-label={label} value={value} onChange={(e) => onChange(fix(e.target.value))} />
        <Btn kind="outline" onClick={now}>
          Now
        </Btn>
      </div>
    </Field>
  )
}
export const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)

export function FieldList({ fields, values, set, today }: { fields: FieldSpec[]; values: Values; set: (k: string, v: string | boolean | null) => void; today: string }) {
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {fields.map((f) => {
        if (f.when && !f.when(values)) return null
        const v = values[f.key]
        const s = typeof v === 'string' ? v : ''
        const label = f.optional ? `${f.label} (optional)` : f.label
        switch (f.kind) {
          case 'text':
          case 'note':
            return <TextField key={f.key} label={label} value={s} onChange={(x) => set(f.key, f.upper ? x.toUpperCase() : x)} hint={f.hint} placeholder={f.placeholder} area={f.kind === 'note'} />
          case 'number':
            return <NumField key={f.key} label={label} value={s} onChange={(x) => set(f.key, x)} unit={f.unit} step={f.step} decimal={f.decimal} money={f.money} hint={f.hint} quick={f.quick} />
          case 'day':
            return <DayField key={f.key} label={label} value={s || today} onChange={(x) => set(f.key, x)} today={today} max={f.future ? undefined : today} hint={f.hint} />
          case 'time':
            return <TimeField key={f.key} label={label} value={s} onChange={(x) => set(f.key, x)} hint={f.hint} />
          case 'pick': {
            const options = typeof f.options === 'function' ? f.options(values) : f.options
            const all = s && !options.some((o) => o.id === s) ? [{ id: s, label: s }, ...options] : options
            return <PickField key={f.key} label={label} value={s || null} options={all} onPick={(x) => set(f.key, x)} hint={f.hint} placeholder={f.placeholder} addNew={f.addNew ? { label: 'Add new', run: (t) => t.trim() && set(f.key, t.trim()) } : undefined} />
          }
          case 'seg':
            return (
              <Field key={f.key} label={label} hint={f.hint}>
                <Segmented label={f.label} block value={s} options={f.options} onPick={(x) => set(f.key, x)} />
              </Field>
            )
          case 'multi': {
            const on = new Set(s ? s.split(',') : [])
            return (
              <Field key={f.key} label={label} hint={f.hint}>
                <div className="d-chips" role="group" aria-label={f.label}>
                  {f.options.map((o) => (
                    <button key={o.id} type="button" className={`d-fchip${on.has(o.id) ? ' on' : ''}`} aria-pressed={on.has(o.id)} onClick={() => (on.has(o.id) ? on.delete(o.id) : on.add(o.id), set(f.key, f.options.filter((x) => on.has(x.id)).map((x) => x.id).join(',')))}>
                      {o.label}
                    </button>
                  ))}
                </div>
              </Field>
            )
          }
          case 'toggle':
            return <Toggle key={f.key} on={v === true} onChange={(x) => set(f.key, x)} label={f.label} sub={f.sub ?? f.hint} />
          case 'info':
            return (
              <div key={f.key} className="small muted">
                {f.text(values)}
              </div>
            )
        }
      })}
    </div>
  )
}

/** What is still missing, in the words for the save button; null when the form can save. */
export function missingField(fields: FieldSpec[], v: Values): string | null {
  for (const f of fields) {
    if (f.optional || f.kind === 'toggle' || f.kind === 'info' || f.kind === 'day' || f.kind === 'multi' || (f.when && !f.when(v))) continue
    const x = v[f.key]
    if (f.kind === 'number' ? numOf(typeof x === 'string' ? x : '') === null : f.kind === 'time' ? !validTime(typeof x === 'string' ? x : '') : !(typeof x === 'string' && x.trim())) return `${f.kind === 'pick' || f.kind === 'seg' ? 'Choose' : 'Enter'}: ${f.label.toLowerCase()}`
  }
  return null
}

export interface SheetFormProps {
  title: string
  section: Section
  fields: FieldSpec[]
  initial: Values
  today: string
  /** Undo label (Terminal style capitals). */
  label: (v: Values) => string
  /** Check before saving: a plain sentence, or null. Terminal messages are put into plain words. */
  check?: (v: Values) => string | null
  save: (v: Values) => Promise<unknown>
  /** The sentence for the Undo bar. */
  done: (v: Values) => string
  saveWord?: (v: Values) => string
  onClose: () => void
  /** A second, quiet action at the foot (Delete). */
  extra?: { label: string; run: () => Promise<unknown>; done: string; undoLabel: string }
}

export function SheetForm(p: SheetFormProps) {
  const phone = usePhone()
  const [v, setV] = useState<Values>(p.initial)
  const [dirty, setDirty] = useState(false)
  const [sure, setSure] = useState(false)
  const s = useSave()
  const set = (k: string, x: string | boolean | null) => (setV((o) => ({ ...o, [k]: x })), setDirty(true))
  const missing = missingField(p.fields, v)
  const bad = missing ? null : p.check?.(v) ?? null
  const submit = async () => {
    if (missing || bad) return
    const r = await s.run(p.label(v), () => p.save(v).then(() => true), () => p.done(v))
    if (r) p.onClose()
  }
  const foot = (
    <>
      {(bad || s.err) && <p className="small" role="alert" style={{ color: 'var(--d-alarm)', width: '100%' }}>{plain(bad ?? '') || s.err}</p>}
      {p.extra &&
        (sure ? (
          <Btn kind="danger" onClick={async () => ((await s.run(p.extra!.undoLabel, () => p.extra!.run().then(() => true), () => p.extra!.done)) ? p.onClose() : undefined)}>
            Sure? Tap again
          </Btn>
        ) : (
          <Btn kind="quiet" onClick={() => setSure(true)}>
            {p.extra.label}
          </Btn>
        ))}
      <Btn kind="primary" big block={phone} disabled={!!missing || !!bad || s.busy} onClick={submit}>
        {missing ?? (bad ? 'Check the form' : p.saveWord?.(v) ?? 'Save')}
      </Btn>
    </>
  )
  return (
    <FormFrame title={p.title} section={p.section} onClose={p.onClose} foot={foot} dirty={dirty}>
      <FieldList fields={p.fields} values={v} set={set} today={p.today} />
    </FormFrame>
  )
}

/** Read a typed value out of a form: text, or a number (null when empty). */
export const sv = (v: Values, k: string) => (typeof v[k] === 'string' ? (v[k] as string) : '')
export const nv = (v: Values, k: string) => numOf(sv(v, k))
/** The ids picked in a multi field. */
export const mv = (v: Values, k: string) => (sv(v, k) ? sv(v, k).split(',') : [])
