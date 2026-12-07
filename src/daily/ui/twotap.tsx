import { useEffect, useState, type ReactNode } from 'react'
import { Btn } from './kit'

/** A button for anything that removes or reverses: the first tap asks, the second does it. Falls back after 4 seconds. */
export function TwoTap({ children, onYes, sm = true, disabled, kind = 'quiet' }: { children: ReactNode; onYes: () => void; sm?: boolean; disabled?: boolean; kind?: 'quiet' | 'outline' }) {
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const t = setTimeout(() => setSure(false), 4000)
    return () => clearTimeout(t)
  }, [sure])
  return sure ? (
    <Btn sm={sm} kind="danger" disabled={disabled} onClick={() => (setSure(false), onYes())}>
      Sure? Tap again
    </Btn>
  ) : (
    <Btn sm={sm} kind={kind} disabled={disabled} onClick={() => setSure(true)}>
      {children}
    </Btn>
  )
}
