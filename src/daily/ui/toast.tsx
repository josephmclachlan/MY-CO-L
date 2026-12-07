import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../../store/StoreContext'
import { plain } from '../plain'

// The Undo bar (spec 4.6): one at a time, 8 seconds, paused while pointed at or focused.
// Undo is the same store.undo() the Terminal's UNDO key runs, so either face can undo the other's save.

interface Msg {
  id: number
  text: string
  undo: boolean
  err: boolean
}
interface ToastApi {
  /** A save happened: say what in one sentence, with Undo. */
  saved: (text: string) => void
  /** Something went wrong, or a plain note (no Undo). */
  note: (text: string, err?: boolean) => void
}
const Ctx = createContext<ToastApi>({ saved: () => {}, note: () => {} })
export const useToast = () => useContext(Ctx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const store = useStore()
  const [msg, setMsg] = useState<Msg | null>(null)
  const [hold, setHold] = useState(false)
  const seq = useRef(0)
  const saved = useCallback((text: string) => setMsg({ id: ++seq.current, text, undo: true, err: false }), [])
  const note = useCallback((text: string, err = false) => setMsg({ id: ++seq.current, text, undo: false, err }), [])
  useEffect(() => {
    if (!msg || hold) return
    const t = window.setTimeout(() => setMsg((m) => (m && m.id === msg.id ? null : m)), msg.err ? 10000 : 8000)
    return () => window.clearTimeout(t)
  }, [msg, hold])
  const undo = async () => {
    const label = await store.undo()
    setMsg({ id: ++seq.current, text: label ? `Undone: ${plain(label)}` : 'Nothing to undo.', undo: false, err: false })
  }
  return (
    <Ctx.Provider value={{ saved, note }}>
      {children}
      {msg && (
        <div key={msg.id} className={`d-toast${msg.err ? ' err' : ''}`} role="status" aria-live="polite" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
          <span>{msg.text}</span>
          {msg.undo && (
            <button type="button" className="d-btn" onClick={() => void undo()}>
              Undo
            </button>
          )}
          <button type="button" className="d-iconbtn" aria-label="Close" style={{ color: '#fff' }} onClick={() => setMsg(null)}>
            ✕
          </button>
        </div>
      )}
    </Ctx.Provider>
  )
}
