import type { ReactNode } from 'react'
import { useNav } from '../nav/route'
import { Icon } from './icons'
import { usePhone } from './kit'

/** A Daily page: title, one plain sentence, actions on the right; on a phone a back arrow to the section. */
export function Page({ title, sub, eyebrow, actions, children, back }: { title: string; sub?: ReactNode; eyebrow?: string; actions?: ReactNode; children: ReactNode; back?: string | null }) {
  const phone = usePhone()
  const nav = useNav()
  const up = back === undefined ? (nav.page === 'today' || nav.page.startsWith('sec:') ? null : nav.section.id === 'today' ? 'today' : `sec:${nav.section.id}`) : back
  return (
    <div className="d-page">
      <div className="d-head">
        <div className="grow">
          {phone && up ? (
            <button type="button" className="eyebrow d-backlink" aria-label={`Back to ${nav.section.name}`} onClick={() => nav.go(up)}>
              <Icon name="back" size={16} />
              {eyebrow ?? nav.section.name}
            </button>
          ) : (
            (eyebrow || phone) && <span className="eyebrow" style={{ color: nav.section.id === 'today' ? undefined : 'var(--d-sec-deep)' }}>{eyebrow ?? nav.section.name}</span>
          )}
          <h1>{title}</h1>
          {sub && <p className="muted">{sub}</p>}
        </div>
        {actions && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>{actions}</div>}
      </div>
      {children}
    </div>
  )
}
