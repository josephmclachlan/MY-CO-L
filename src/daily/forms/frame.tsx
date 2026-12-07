import { useState, type ReactNode } from 'react'
import { useStore } from '../../store/StoreContext'
import type { Section } from '../nav/dailyMap'
import { Btn, Overlay, TextField, secStyle, usePhone } from '../ui/kit'
import { Icon } from '../ui/icons'
import { useToast } from '../ui/toast'
import { plainError } from '../plain'

// The frame every quick form sits in (spec 4.3). Phone: the whole screen, a coloured header with
// "Step 2 of 3" and a progress line, the save button full width at the foot. Computer: a centred dialog.

export function FormFrame({ title, section, step, steps, onBack, onClose, foot, children, dirty }: { title: string; section: Section; step?: number; steps?: number; onBack?: (() => void) | null; onClose: () => void; foot?: ReactNode; children: ReactNode; dirty?: boolean }) {
  const phone = usePhone()
  const [ask, setAsk] = useState(false)
  const close = () => (dirty && !ask ? setAsk(true) : onClose())
  const confirm = ask ? (
    <div className="d-attn" role="alert" style={{ margin: '0 0 12px' }}>
      <span className="body">
        <span className="what">Close without saving?</span>
        <span className="small muted">What you typed will be lost.</span>
      </span>
      <Btn sm kind="danger" onClick={onClose}>
        Close
      </Btn>
      <Btn sm kind="outline" onClick={() => setAsk(false)}>
        Keep going
      </Btn>
    </div>
  ) : null
  if (!phone)
    return (
      <div style={secStyle(section)}>
        <Overlay title={step && steps ? `${title} · step ${step} of ${steps}` : title} onClose={close} foot={foot}>
          {confirm}
          {children}
        </Overlay>
      </div>
    )
  const head = (
    <>
      <div className="d-formhead">
        <button type="button" className="d-iconbtn" aria-label={onBack ? 'Back' : 'Close'} onClick={onBack ?? close}>
          <Icon name={onBack ? 'back' : 'close'} />
        </button>
        <h2>{title}</h2>
        {step && steps ? <span className="small" style={{ opacity: 0.9, paddingRight: 8 }}>Step {step} of {steps}</span> : null}
        {onBack && (
          <button type="button" className="d-iconbtn" aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        )}
      </div>
      {step && steps ? (
        <div className="d-progress" aria-hidden>
          <i style={{ width: `${(step / steps) * 100}%` }} />
        </div>
      ) : null}
    </>
  )
  return (
    <div style={secStyle(section)}>
      <Overlay title={title} onClose={close} full head={head} foot={foot}>
        {confirm}
        {children}
      </Overlay>
    </div>
  )
}

const INITIALS_KEY = 'mycol.initials.v1' // the same key the Terminal's harvest and lot forms use
export function getInitials(): string {
  try {
    return localStorage.getItem(INITIALS_KEY) ?? ''
  } catch {
    return ''
  }
}
export function saveInitials(v: string) {
  try {
    localStorage.setItem(INITIALS_KEY, v)
  } catch {
    /* blocked: asked again next time */
  }
}

/** "By JM, change": asks once per device, then shows a small chip. */
export function WhoField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [edit, setEdit] = useState(!value)
  if (!edit && value)
    return (
      <p className="small muted">
        By <b>{value}</b> ·{' '}
        <button type="button" className="d-linkbtn" style={{ border: 0, background: 'none', padding: 0, textDecoration: 'underline', color: 'inherit' }} onClick={() => setEdit(true)}>
          change
        </button>
      </p>
    )
  return <TextField label="Who is logging? (your initials)" value={value} onChange={(v) => onChange(v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4))} placeholder="JM" hint="Asked once on this device." />
}

/** Run a save inside one undo step; toast the sentence; report a plain error. */
export function useSave() {
  const store = useStore()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const run = async <T,>(label: string, fn: () => Promise<T>, sentence: (r: T) => string): Promise<T | null> => {
    if (busy) return null
    setBusy(true)
    setErr(null)
    try {
      const r = await store.action(label, fn)
      toast.saved(sentence(r))
      return r
    } catch (e) {
      setErr(plainError(e))
      return null
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, err, setErr, store }
}

/** The facts shown on a phone's saved screen. */
export function Saved({ sentence, facts, actions }: { sentence: string; facts: { label: string; value: string }[]; actions: ReactNode }) {
  return (
    <div className="d-saved">
      <span className="tick">
        <Icon name="check" size={44} stroke={2.6} />
      </span>
      <h2 style={{ fontSize: 20 }}>Saved</h2>
      <p>{sentence}</p>
      {facts.length > 0 && (
        <div className="d-facts">
          {facts.map((f) => (
            <div key={f.label}>
              <b>{f.value}</b>
              <span>{f.label}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%' }}>{actions}</div>
    </div>
  )
}
