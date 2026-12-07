import { useMemo, useRef, useState } from 'react'
import { useSearchIndex } from '../../store/useSearchIndex'
import { search, type Kind } from '../../lib/search'
import { PAGES, sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { plain } from '../plain'
import { Icon } from '../ui/icons'

// "Search or ask": Daily pages first, then records (lib/search, the same index as the Terminal's FIND),
// then one row that hands the words to the farm assistant.

const KIND_PAGE: Partial<Record<Kind, string>> = {
  lot: 'lots', harvest: 'harvest', strain: 'strains', culture: 'bank', grain: 'stock', cook: 'cooks', item: 'manifest',
  contam: 'hazard', trial: 'yield', facility: 'upkeep', sensor: 'life', species: 'species', hazard: 'hazard',
  sale: 'saleslog', order: 'orders', money: 'cash', bill: 'bills', labour: 'labour',
}

export interface Found {
  key: string
  title: string
  sub: string
  page: string | null
  ask?: boolean
}

export function useFind(q: string): Found[] {
  const { docs } = useSearchIndex()
  return useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return []
    const pages: Found[] = PAGES.filter((p) => p.title.toLowerCase().includes(t) || p.about.toLowerCase().includes(t))
      .slice(0, 4)
      .map((p) => ({ key: `p:${p.station}`, title: p.title, sub: `${sectionById(p.section).name} · ${p.about}`, page: p.station }))
    const recs: Found[] = search(docs, q, { limit: 12 })
      .hits.filter((h) => h.kind !== 'screen' && KIND_PAGE[h.kind])
      .slice(0, 8)
      .map((h) => ({ key: h.key, title: plain(h.title), sub: plain(h.sub), page: KIND_PAGE[h.kind] ?? null }))
    return [...pages, ...recs, { key: 'ask', title: `Ask MY/CO/L: "${q.trim()}"`, sub: 'Opens the farm assistant in the Terminal', page: 'ask', ask: true }]
  }, [docs, q])
}

export function SearchBox() {
  const nav = useNav()
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [open, setOpen] = useState(false)
  const found = useFind(q)
  const inp = useRef<HTMLInputElement>(null)
  const pick = (f: Found) => {
    setQ('')
    setOpen(false)
    inp.current?.blur()
    if (f.ask) nav.toTerminal('ask')
    else if (f.page) nav.go(f.page)
  }
  return (
    <div className="d-search" role="search">
      <div className="box">
        <Icon name="search" size={18} />
        <input
          ref={inp}
          id="d-search"
          type="text"
          placeholder="Search or ask"
          aria-label="Search or ask"
          autoComplete="off"
          value={q}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setQ(e.target.value)
            setHi(0)
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') setHi((h) => Math.min(found.length - 1, h + 1))
            else if (e.key === 'ArrowUp') setHi((h) => Math.max(0, h - 1))
            else if (e.key === 'Enter' && found[hi]) pick(found[hi])
            else if (e.key === 'Escape') {
              setQ('')
              inp.current?.blur()
            } else return
            e.preventDefault()
          }}
        />
        <span className="kbd">/</span>
      </div>
      {open && found.length > 0 && (
        <div className="d-results" role="listbox" aria-label="Results">
          {found.map((f, i) => (
            <button key={f.key} type="button" role="option" aria-selected={i === hi} className={`d-result${i === hi ? ' on' : ''}`} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(f)}>
              <Icon name={f.ask ? 'ask' : f.key.startsWith('p:') ? 'open' : 'search'} size={18} />
              <span className="t">
                {f.title}
                <small>{f.sub}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
