import { createPortal } from 'react-dom'
// Daily's component kit (spec 4.6). Every control is drawn by the app: no system select, date, time or
// number pickers anywhere (the iPhone wheel rule). daily.test.ts scans src/daily for them.

import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { daysIn, DOW, isoDate, monthGrid, parseDate, shiftMonth } from '../../lib/pickerDates'
import { padKey } from '../../lib/padKey'
import { useBackLayer } from '../../lib/backGesture'
import { Icon } from './icons'
import { speciesLook } from '../species'
import type { Section } from '../nav/dailyMap'

// ---------- device ----------

const PHONE_Q = '(max-width: 719px)'
export function usePhoneQuery(): boolean {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(PHONE_Q).matches
  const [on, setOn] = useState(get)
  useEffect(() => {
    if (!window.matchMedia) return
    const mq = window.matchMedia(PHONE_Q)
    const fn = () => setOn(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])
  return on
}
export const PhoneCtx = createContext(false)
export const usePhone = () => useContext(PhoneCtx)

/** CSS variables that colour a page or form in its section's colour. */
export const secStyle = (s: Section): CSSProperties => ({ ['--d-sec' as string]: s.color, ['--d-sec-tint' as string]: s.tint, ['--d-sec-deep' as string]: s.deep })

// ---------- money and numbers ----------

export const crc = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? '-' : `${n < 0 ? '-' : ''}₡${Math.round(Math.abs(n)).toLocaleString('en-US')}`)
export const crcShort = (n: number) => {
  const a = Math.abs(n)
  const s = a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M` : a >= 1e4 ? `${Math.round(a / 1e3)}k` : Math.round(a).toLocaleString('en-US')
  return `${n < 0 ? '-' : ''}₡${s}`
}
export const kgf = (n: number | null | undefined, d = 1) => (n === null || n === undefined || !Number.isFinite(n) ? '-' : `${n.toFixed(d)} kg`)
export const usd = (n: number | null) => (n === null || !Number.isFinite(n) ? '' : `about US$${Math.round(n).toLocaleString('en-US')}`)
export const numOf = (s: string): number | null => {
  const v = Number(String(s).replace(/,/g, '').trim())
  return s.trim() !== '' && Number.isFinite(v) ? v : null
}
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const dowOf = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7
/** "Monday 7 December" */
export function dayLong(iso: string): string {
  const p = parseDate(iso)
  if (!p) return iso
  return `${DAYS[dowOf(iso)]} ${p.d} ${MONTH_LONG[p.m - 1]}`
}
/** "7 Dec" */
export function dayShort(iso: string | null | undefined): string {
  const p = iso ? parseDate(iso) : null
  if (!p) return '-'
  return `${p.d} ${MONTH_LONG[p.m - 1].slice(0, 3)}`
}
export const monthLong = (ym: string) => `${MONTH_LONG[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`
export const monthShort = (ym: string) => MONTH_LONG[Number(ym.slice(5, 7)) - 1].slice(0, 3)
export function relDay(iso: string, today: string): string {
  const d = Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000)
  if (d === 0) return 'Today'
  if (d === -1) return 'Yesterday'
  if (d === 1) return 'Tomorrow'
  if (d < 0) return `${-d} days ago`
  return `In ${d} days`
}

// ---------- buttons ----------

type BtnKind = 'ink' | 'primary' | 'outline' | 'quiet' | 'danger'
export function Btn({ kind = 'outline', big, block, sm, disabled, onClick, children, label, type = 'button', style }: { kind?: BtnKind; big?: boolean; block?: boolean; sm?: boolean; disabled?: boolean; onClick?: () => void; children: ReactNode; label?: string; type?: 'button' | 'submit'; style?: CSSProperties }) {
  return (
    <button type={type} className={`d-btn ${kind}${big ? ' big' : ''}${block ? ' block' : ''}${sm ? ' sm' : ''}`} disabled={disabled} onClick={onClick} aria-label={label} style={style}>
      {children}
    </button>
  )
}
export function IconBtn({ name, label, onClick, size = 20 }: { name: string; label: string; onClick: () => void; size?: number }) {
  return (
    <button type="button" className="d-iconbtn" aria-label={label} title={label} onClick={onClick}>
      <Icon name={name} size={size} />
    </button>
  )
}

// ---------- chips, badges ----------

export function SectionChip({ s }: { s: Section }) {
  return (
    <span className="d-chip" style={{ background: s.tint, color: s.deep }}>
      <Icon name={s.icon} size={14} />
      {s.name}
    </span>
  )
}
export function SpeciesBadge({ species, text, big }: { species: string | null | undefined; text?: string; big?: boolean }) {
  const l = speciesLook(species)
  return (
    <span className={`d-sp${big ? ' big' : ''}`} style={{ background: l.color }} title={l.name}>
      {text ?? l.code}
    </span>
  )
}
export function FilterChips<T extends string>({ value, options, onPick, label }: { value: T; options: { id: T; label: ReactNode }[]; onPick: (v: T) => void; label: string }) {
  return (
    <div className="d-chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" className={`d-fchip${o.id === value ? ' on' : ''}`} aria-pressed={o.id === value} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------- segmented, tabs ----------

export function Segmented<T extends string | number>({ value, options, onPick, label, block }: { value: T; options: { id: T; label: ReactNode }[]; onPick: (v: T) => void; label: string; block?: boolean }) {
  return (
    <div className={`d-seg${block ? ' block' : ''}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.id)} type="button" role="radio" aria-checked={o.id === value} className={o.id === value ? 'on' : ''} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}
export function Tabs<T extends string>({ value, options, onPick }: { value: T; options: { id: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="d-tabs" role="tablist">
      {options.map((o) => (
        <button key={o.id} type="button" role="tab" aria-selected={o.id === value} className={o.id === value ? 'on' : ''} onClick={() => onPick(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------- fields ----------

export function Field({ label, hint, err, children, id }: { label: string; hint?: ReactNode; err?: string | null; children: ReactNode; id?: string }) {
  return (
    <div className="d-field">
      <label className="lab" htmlFor={id}>
        {label}
      </label>
      {children}
      {err ? <span className="err" role="alert">{err}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  )
}
export function TextField({ label, value, onChange, hint, placeholder, area, decimal, err }: { label: string; value: string; onChange: (v: string) => void; hint?: string; placeholder?: string; area?: boolean; decimal?: boolean; err?: string | null }) {
  const id = useId()
  return (
    <Field label={label} hint={hint} id={id} err={err}>
      {area ? (
        <textarea id={id} className="d-input" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input id={id} className="d-input" type="text" inputMode={decimal ? 'decimal' : 'text'} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
      )}
    </Field>
  )
}
export function Toggle({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className={`d-toggle${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
      <span className="track" />
      <span style={{ display: 'flex', flexDirection: 'column' }}>
        <b style={{ fontWeight: 600 }}>{label}</b>
        {sub && <small className="muted small">{sub}</small>}
      </span>
    </button>
  )
}
export function Check({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} aria-label={label} className={`d-check${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
      <span className="box">
        <Icon name="check" size={16} stroke={3} />
      </span>
    </button>
  )
}

/** A tick box with its words beside it, the whole row tappable. */
export function CheckRow({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} className={`d-checkrow${on ? ' on' : ''}`} onClick={() => onChange(!on)}>
      <span className="d-check" aria-hidden>
        <span className="box">
          <Icon name="check" size={16} stroke={3} />
        </span>
      </span>
      <span className="t">
        <span>{label}</span>
        {sub && <span className="small muted">{sub}</span>}
      </span>
    </button>
  )
}

// ---------- overlay: centred dialog on a computer, bottom sheet on a phone ----------

export function Overlay({ title, onClose, children, foot, narrow, full, head }: { title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; narrow?: boolean; full?: boolean; head?: ReactNode }) {
  const phone = usePhone()
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  // The phone's Back closes this pop-up instead of leaving the app.
  useBackLayer(true, () => closeRef.current())
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const el = ref.current
    // On a touch phone, focusing a text box pops the keyboard up over half the sheet before the person has
    // even looked, so there we focus the sheet itself (Esc and Tab still work) and the box waits for a tap.
    const touch = typeof window !== 'undefined' && window.matchMedia?.('(hover: none) and (pointer: coarse)').matches
    const first = touch
      ? el
      : el?.querySelector<HTMLElement>('[data-autofocus], input, textarea, button:not(.d-ov-x)')
    first?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
      }
      if (e.key === 'Tab' && el) {
        const f = [...el.querySelectorAll<HTMLElement>('button, input, textarea, [tabindex="0"]')].filter((x) => !x.hasAttribute('disabled'))
        if (!f.length) return
        const i = f.indexOf(document.activeElement as HTMLElement)
        if (e.shiftKey && i <= 0) {
          e.preventDefault()
          f[f.length - 1].focus()
        } else if (!e.shiftKey && i === f.length - 1) {
          e.preventDefault()
          f[0].focus()
        }
      }
    }
    el?.addEventListener('keydown', key)
    return () => {
      el?.removeEventListener('keydown', key)
      before?.focus?.({ preventScroll: true })
    }
  }, [])
  // Drawn at the root of Daily, not inside the page: a page's entry animation makes "fixed" relative to the page,
  // which left the scrim short and the phone sheet off screen on long pages.
  const host = typeof document === 'undefined' ? null : document.querySelector('.dly .d-main') ?? document.querySelector('.dly')
  const node = (
    <div className="d-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`d-dialog${narrow ? ' narrow' : ''}${full ? ' full' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        {head ?? (
          <>
            {phone && !full && <div className="d-grab" aria-hidden />}
            <div className="d-ov-head">
              <h2>{title}</h2>
              <button type="button" className="d-iconbtn d-ov-x" aria-label="Close" onClick={onClose}>
                <Icon name="close" />
              </button>
            </div>
          </>
        )}
        <div className="d-ov-body">{children}</div>
        {foot && <div className="d-ov-foot">{foot}</div>}
      </div>
    </div>
  )
  return host ? createPortal(node, host) : node
}

// ---------- list picker (replaces every select) ----------

export interface PickOption<T extends string = string> {
  id: T
  label: string
  sub?: string
  end?: ReactNode
  lead?: ReactNode
}
export function ListPicker<T extends string>({ title, options, value, onPick, onClose, search = true, addNew }: { title: string; options: PickOption<T>[]; value: T | null; onPick: (v: T) => void; onClose: () => void; search?: boolean; addNew?: { label: string; run: (typed: string) => void } }) {
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? options.filter((o) => `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(s)) : options
  }, [q, options])
  const pick = (v: T) => {
    onPick(v)
    onClose()
  }
  return (
    <Overlay title={title} onClose={onClose} narrow>
      {search && (options.length > 6 || !!addNew) && (
        <div className="d-search" style={{ width: '100%' }}>
          <div className="box">
            <Icon name="search" size={18} />
            <input
              data-autofocus
              type="text"
              aria-label={`Search ${title.toLowerCase()}`}
              placeholder={addNew && !options.length ? 'Type a name' : 'Type to search'}
              value={q}
              onChange={(e) => (setQ(e.target.value), setHi(0))}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') (e.preventDefault(), setHi((h) => Math.min(list.length - 1, h + 1)))
                if (e.key === 'ArrowUp') (e.preventDefault(), setHi((h) => Math.max(0, h - 1)))
                if (e.key === 'Enter' && list[hi]) (e.preventDefault(), pick(list[hi].id))
              }}
            />
          </div>
        </div>
      )}
      <div className="d-list" role="listbox" aria-label={title}>
        {list.map((o, i) => (
          <button key={o.id} type="button" role="option" aria-selected={o.id === value} className={`d-row${o.id === value || (q && i === hi) ? ' on' : ''}`} onClick={() => pick(o.id)}>
            {o.lead}
            <span className="main">
              <b>{o.label}</b>
              {o.sub && <small>{o.sub}</small>}
            </span>
            {o.end && <span className="end">{o.end}</span>}
            {o.id === value && <Icon name="check" size={18} />}
          </button>
        ))}
        {!list.length && <div className="d-row muted">Nothing matches.</div>}
        {addNew && (
          <button type="button" className="d-row" onClick={() => (addNew.run(q.trim()), onClose())}>
            <Icon name="plus" />
            <span className="main">
              <b>{q.trim() ? `${addNew.label}: ${q.trim()}` : addNew.label}</b>
            </span>
          </button>
        )}
      </div>
    </Overlay>
  )
}

/** A field that opens a ListPicker. */
export function PickField<T extends string>({ label, title, value, options, onPick, placeholder = 'Choose', hint, addNew, err }: { label: string; title?: string; value: T | null; options: PickOption<T>[]; onPick: (v: T) => void; placeholder?: string; hint?: string; addNew?: { label: string; run: (typed: string) => void }; err?: string | null }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const cur = options.find((o) => o.id === value)
  return (
    <Field label={label} hint={hint} id={id} err={err}>
      <button id={id} type="button" className="d-pickbtn" aria-haspopup="listbox" onClick={() => setOpen(true)}>
        {cur?.lead}
        <span className="v">
          {cur ? (
            <>
              <b style={{ fontWeight: 600 }}>{cur.label}</b>
              {cur.sub && <small>{cur.sub}</small>}
            </>
          ) : (
            <span className="ph">{placeholder}</span>
          )}
        </span>
        <Icon name="down" size={18} />
      </button>
      {open && <ListPicker title={title ?? label} options={options} value={value} onPick={onPick} onClose={() => setOpen(false)} addNew={addNew} />}
    </Field>
  )
}

// ---------- calendar ----------

export function Calendar({ value, onPick, max, min, today }: { value: string; onPick: (d: string) => void; max?: string; min?: string; today: string }) {
  const p = parseDate(value) ?? parseDate(today)!
  const [view, setView] = useState({ y: p.y, m: p.m })
  const grid = monthGrid(view.y, view.m)
  const go = (by: number) => setView((v) => shiftMonth(v.y, v.m, by))
  return (
    <div className="d-cal">
      <div className="d-cal-head">
        <IconBtn name="back" label="Previous month" onClick={() => go(-1)} />
        <b>{monthLong(`${view.y}-${String(view.m).padStart(2, '0')}`)}</b>
        <IconBtn name="next" label="Next month" onClick={() => go(1)} />
      </div>
      <div className="d-cal-grid" role="grid">
        {DOW.map((d) => (
          <span key={d} className="dow">
            {d.charAt(0) + d.slice(1).toLowerCase()}
          </span>
        ))}
        {grid.flat().map((d, i) => {
          if (!d || d > daysIn(view.y, view.m)) return <span key={i} />
          const iso = isoDate(view.y, view.m, d)
          const off = (max && iso > max) || (min && iso < min)
          return (
            <button key={i} type="button" disabled={!!off} className={`${iso === value ? 'on' : ''}${iso === today ? ' today' : ''}`} aria-label={dayLong(iso)} aria-pressed={iso === value} onClick={() => onPick(iso)}>
              {d}
            </button>
          )
        })}
      </div>
      {max && <span className="small muted">Days after {dayShort(max)} can't be picked.</span>}
    </div>
  )
}
export function DayField({ label, value, onChange, today, max, min, hint, quick }: { label: string; value: string; onChange: (d: string) => void; today: string; max?: string; min?: string; hint?: string; /** Quick-pick days in place of Today and Yesterday (a day to plan ahead for). */ quick?: { label: string; day: string }[] }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const yest = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10)
  const days = quick ?? [
    { label: 'Today', day: today },
    { label: 'Yesterday', day: yest },
  ]
  return (
    <Field label={label} id={id} hint={hint}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button id={id} type="button" className="d-pickbtn" style={{ flex: '1 1 180px' }} onClick={() => setOpen(true)}>
          <Icon name="calendar" size={18} />
          <span className="v">
            <b style={{ fontWeight: 600 }}>{relDay(value, today) === 'Today' ? `Today, ${dayShort(value)}` : dayLong(value)}</b>
          </span>
        </button>
        <Segmented label="Quick day" value={value} options={days.map((q) => ({ id: q.day, label: q.label }))} onPick={(v) => onChange(v)} />
      </div>
      {open && (
        <Overlay title={label} onClose={() => setOpen(false)} narrow>
          <Calendar value={value} today={today} max={max} min={min} onPick={(d) => (onChange(d), setOpen(false))} />
        </Overlay>
      )}
    </Field>
  )
}

// ---------- keypad and number entry ----------

export function Keypad({ value, onChange, decimal = true, max = 8 }: { value: string; onChange: (v: string) => void; decimal?: boolean; max?: number }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', decimal ? '.' : '', '0', 'DEL']
  return (
    <div className="d-keypad">
      {keys.map((k, i) =>
        k === '' ? (
          <span key={i} />
        ) : (
          <button key={i} type="button" aria-label={k === 'DEL' ? 'Delete' : k === '.' ? 'Decimal point' : k} onClick={() => onChange(padKey(value, k === 'DEL' ? 'BACK' : k, decimal, max))}>
            {k === 'DEL' ? <Icon name="del" size={24} /> : k}
          </button>
        ),
      )}
    </div>
  )
}

/** A number: the big figure and keypad on a phone, a typed box with minus, plus and quick-add chips on a computer. */
export function NumberEntry({ label, value, onChange, unit, step = 0.1, quick, decimal = true, sub, money }: { label: string; value: string; onChange: (v: string) => void; unit?: string; step?: number; quick?: number[]; decimal?: boolean; sub?: ReactNode; money?: boolean }) {
  const phone = usePhone()
  const id = useId()
  const n = numOf(value) ?? 0
  const dp = decimal ? (String(step).split('.')[1]?.length ?? 0) : 0
  const set = (v: number) => onChange(String(Math.max(0, Math.round(v * 10 ** dp) / 10 ** dp)))
  const shown = money ? (value ? `₡${(numOf(value) ?? 0).toLocaleString('en-US')}` : '₡0') : value || '0'
  if (phone)
    return (
      <div className="d-field">
        <span className="lab">{label}</span>
        <div className="d-entry" aria-live="polite">
          <span className="fig">{shown}</span>
          {unit && <span className="unit">{unit}</span>}
          {sub && <div className="sub">{sub}</div>}
        </div>
        <Keypad value={value} onChange={onChange} decimal={decimal} />
      </div>
    )
  return (
    <div className="d-field">
      <label className="lab" htmlFor={id}>
        {label}
      </label>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <div className="d-stepper">
          <button type="button" className="s" aria-label={`Less ${step}`} onClick={() => set(n - step)}>
            −
          </button>
          <input id={id} className="d-input num" style={{ width: 140, fontSize: 22, fontWeight: 650, textAlign: 'center' }} type="text" inputMode={decimal ? 'decimal' : 'numeric'} value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))} />
          <button type="button" className="s plus" aria-label={`More ${step}`} onClick={() => set(n + step)}>
            +
          </button>
        </div>
        {unit && <b className="muted">{unit}</b>}
        {quick?.map((q) => (
          <Btn key={q} sm kind="outline" onClick={() => set(n + q)}>
            +{q}
          </Btn>
        ))}
      </div>
      {sub && <span className="hint">{sub}</span>}
    </div>
  )
}

export function Stepper({ value, onChange, step = 1, min = 0, max = Infinity, label, fmt = (v: number) => String(v) }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; label: string; fmt?: (v: number) => string }) {
  const r = (v: number) => Math.min(max, Math.max(min, Math.round(v * 1000) / 1000))
  return (
    <div className="d-stepper" role="group" aria-label={label}>
      <button type="button" className="s" aria-label={`Less ${label}`} onClick={() => onChange(r(value - step))}>
        −
      </button>
      <span className="v" aria-live="polite" style={{ display: 'grid', placeItems: 'center' }}>
        {fmt(value)}
      </span>
      <button type="button" className="s plus" aria-label={`More ${label}`} onClick={() => onChange(r(value + step))}>
        +
      </button>
    </div>
  )
}

// ---------- cards ----------

export function Card({ title, right, children, style, flush }: { title?: ReactNode; right?: ReactNode; children: ReactNode; style?: CSSProperties; flush?: boolean }) {
  return (
    <section className={`d-card${flush ? ' flush' : ''}`} style={style}>
      {(title || right) && (
        <div className="d-card-head" style={flush ? { padding: '16px 18px 6px' } : undefined}>
          {typeof title === 'string' ? <h2>{title}</h2> : title}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}

export function Kpi({ label, value, sentence, change, up, color, spark, onClick, delay = 0 }: { label: string; value: ReactNode; sentence?: ReactNode; change?: string; up?: boolean | null; color: string; spark?: ReactNode; onClick?: () => void; delay?: number }) {
  const body = (
    <>
      <span className="lab">
        <i className="dot" style={{ background: color }} />
        {label}
      </span>
      <span className="val">
        <span>{value}</span>
        {spark}
      </span>
      {sentence && <span className="sen">{sentence}</span>}
      {change && <span className={`chg${up === true ? ' up' : up === false ? ' down' : ''}`}>{change}</span>}
    </>
  )
  return onClick ? (
    <button type="button" className="d-kpi" onClick={onClick} style={{ animationDelay: `${delay}ms` }}>
      {body}
    </button>
  ) : (
    <div className="d-kpi" style={{ animationDelay: `${delay}ms` }}>
      {body}
    </div>
  )
}

export function Attn({ alarm, kind, what, detail, action, onAction }: { alarm?: boolean; kind: string; what: string; detail?: string; action?: string; onAction?: () => void }) {
  return (
    <div className={`d-attn${alarm ? ' alarm' : ''}`} role={alarm ? 'alert' : undefined}>
      <span className="ic">
        <Icon name={alarm ? 'bell' : 'warn'} />
      </span>
      <span className="body">
        <span className="kind">{kind}</span>
        <span className="what">{what}</span>
        {detail && <span className="small muted">{detail}</span>}
      </span>
      {action && onAction && (
        <Btn sm kind="outline" onClick={onAction}>
          {action}
        </Btn>
      )}
    </div>
  )
}

export function Empty({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) {
  return (
    <div className="d-empty">
      <span>{text}</span>
      {action && onAction && (
        <Btn kind="ink" onClick={onAction}>
          {action}
        </Btn>
      )}
    </div>
  )
}

export function SampleTag() {
  return <span className="d-tag">Sample figures</span>
}
