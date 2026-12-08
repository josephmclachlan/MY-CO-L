import { useMemo, useRef, useState } from 'react'
import { useSearchIndex } from '../../store/useSearchIndex'
import { useRole } from '../../settings/RoleContext'
import { KINDS, search, type Kind } from '../../lib/search'
import { PAGES, ownerOnly, sectionById } from '../nav/dailyMap'
import { useIntent, useNav } from '../nav/route'
import { Btn, Card, Empty, FilterChips } from '../ui/kit'
import { Page } from '../ui/page'
import type { Farm } from '../data'
import { plain, plainLine } from '../plain'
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

const COST = new Set(KINDS.filter((k) => k.cost).map((k) => k.id))

export function useFind(q: string): Found[] {
  const { docs } = useSearchIndex()
  const staff = useRole().role === 'staff'
  return useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return []
    const pages: Found[] = PAGES.filter((p) => !(staff && ownerOnly(p.station)) && (p.title.toLowerCase().includes(t) || p.about.toLowerCase().includes(t)))
      .slice(0, 4)
      .map((p) => ({ key: `p:${p.station}`, title: p.title, sub: `${sectionById(p.section).name} · ${p.about}`, page: p.station }))
    const recs: Found[] = search(docs, q, { limit: 12 })
      .hits.filter((h) => h.kind !== 'screen' && KIND_PAGE[h.kind] && !(staff && COST.has(h.kind)))
      .slice(0, 8)
      .map((h) => ({ key: h.key, title: plain(h.title), sub: plainLine(h.sub), page: KIND_PAGE[h.kind] ?? null }))
    const more: Found[] = recs.length >= 8 ? [{ key: 'all', title: `All results for "${q.trim()}"`, sub: 'Opens the Search page, with every match by kind', page: 'search' }] : []
    return [...pages, ...recs, ...more, { key: 'ask', title: `Ask MY/CO/L: "${q.trim()}"`, sub: 'The farm assistant answers from your records', page: 'ask', ask: true }]
  }, [docs, q, staff])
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
    if (f.ask) nav.go('ask', `q:${q.trim()}`)
    else if (f.key === 'all') nav.go('search', `q:${q.trim()}`)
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

const KIND_WORD: Partial<Record<Kind, string>> = {
  lot: 'Block lots', harvest: 'Harvests', strain: 'Strains', culture: 'Cultures', grain: 'Grain runs', cook: 'Steam cooks', item: 'Stock',
  contam: 'Contamination', trial: 'Trials', facility: 'Farm logs', sensor: 'Sensors', species: 'Species', hazard: 'Hazards',
  sale: 'Sales', order: 'Weekly orders', money: 'Money', bill: 'Power bills', labour: 'Labour',
}

/** The Search page: every record the app holds, by kind, with the farm assistant one tap away. */
export function SearchPage(_: { f: Farm }) {
  const nav = useNav()
  const intent = useIntent()
  const staff = useRole().role === 'staff'
  const { docs } = useSearchIndex()
  const [q, setQ] = useState(intent?.startsWith('q:') ? intent.slice(2) : '')
  const [kind, setKind] = useState<Kind | 'all'>('all')
  const all = useMemo(() => (q.trim() ? search(docs, q, { limit: 300 }).hits.filter((h) => h.kind !== 'screen' && KIND_PAGE[h.kind] && !(staff && COST.has(h.kind))) : []), [docs, q, staff])
  const kinds = useMemo(() => {
    const n = new Map<Kind, number>()
    for (const h of all) n.set(h.kind, (n.get(h.kind) ?? 0) + 1)
    return [...n.entries()]
  }, [all])
  const hits = (kind === 'all' ? all : all.filter((h) => h.kind === kind)).slice(0, 60)
  const pages = q.trim() ? PAGES.filter((p) => !(staff && ownerOnly(p.station)) && (p.title + ' ' + p.about).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : []
  return (
    <Page title="Search" sub="Find any record: lots, strains, cultures, stock, sales, logs. Words match anywhere in the record.">
      <Card>
        <div className="d-askrow">
          <input className="d-input" aria-label="Search the records" autoFocus value={q} placeholder="Lot code, strain, buyer, stock item…" onChange={(e) => (setQ(e.target.value), setKind('all'))} />
          <Btn disabled={!q.trim()} onClick={() => nav.go('ask', `q:${q.trim()}`)}>
            <Icon name="ask" size={16} /> Ask instead
          </Btn>
        </div>
      </Card>
      {!q.trim() ? (
        <Empty text="Type a few letters. Search looks through every record on this device." />
      ) : (
        <>
          {pages.length > 0 && (
            <Card title="Pages">
              <div className="d-list">
                {pages.map((p) => (
                  <button key={p.station} type="button" className="d-row" onClick={() => nav.go(p.station)}>
                    <span className="main">
                      <b>{p.title}</b>
                      <small>
                        {sectionById(p.section).name} · {p.about}
                      </small>
                    </span>
                    <Icon name="next" size={16} />
                  </button>
                ))}
              </div>
            </Card>
          )}
          {kinds.length > 1 && <FilterChips label="Kind" value={kind} onPick={setKind} options={[{ id: 'all' as const, label: `All ${all.length}` }, ...kinds.map(([k, n]) => ({ id: k, label: `${KIND_WORD[k] ?? k} ${n}` }))]} />}
          {hits.length === 0 ? (
            <Empty text={`No record matches "${q.trim()}".`} action="Ask the assistant" onAction={() => nav.go('ask', `q:${q.trim()}`)} />
          ) : (
            <Card title={`${all.length > 60 && kind === 'all' ? 'First 60 of ' : ''}${kind === 'all' ? all.length : hits.length} record${(kind === 'all' ? all.length : hits.length) === 1 ? '' : 's'}`}>
              <div className="d-list">
                {hits.map((h) => (
                  <button key={h.key} type="button" className="d-row" onClick={() => nav.go(KIND_PAGE[h.kind]!)}>
                    <span className="main">
                      <b>{plain(h.title)}</b>
                      <small>
                        {KIND_WORD[h.kind]} · {plainLine(h.sub)}
                      </small>
                    </span>
                    <Icon name="next" size={16} />
                  </button>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </Page>
  )
}
