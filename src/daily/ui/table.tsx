import { useState, type ReactNode } from 'react'
import { usePhone, Btn } from './kit'
import { Icon } from './icons'
import { csvDownload } from './csv'

// A list of records: a table on a computer, cards on a phone (spec 4.6 RecordTable). Sorts by a column,
// shows 50 rows and a "Show more" button, and exports what it shows as CSV.

/** A phone card shows at most this many fields: enough to tell rows apart; the full record opens on tap. */
const CARD_FIELDS = 4

export interface Col<T> {
  /** False when the column repeats the card title, so phone cards do not show it twice. */
  card?: boolean
  key: string
  label: string
  cell: (r: T) => ReactNode
  /** Plain value for sorting and CSV. */
  val?: (r: T) => string | number | null
  right?: boolean
}

/** The singular of a plural noun: entries > entry, bills > bill. */
const one1 = (n: string) => (n.endsWith('ies') ? `${n.slice(0, -3)}y` : n.endsWith('s') ? n.slice(0, -1) : n)
/** Only the head noun turns singular: "times out of band" > "time out of band", "trap lines" > "trap line". */
const one = (n: string) => {
  const w = n.split(' ')
  const prep = w.findIndex((x, i) => i > 0 && /^(of|in|with|for|on|out|by|from)$/.test(x))
  const head = prep > 0 ? prep - 1 : w.length - 1
  w[head] = one1(w[head])
  return w.join(' ')
}

export function RecordTable<T>({ rows, cols, rowKey, title, lead, csv, onRow, empty, sortBy, find, noun = 'records' }: { rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; title: (r: T) => ReactNode; lead?: (r: T) => ReactNode; csv?: string; onRow?: (r: T) => void; empty?: ReactNode; sortBy?: string; /** Text a row is found by: gives the table a filter box. */ find?: (r: T) => string; noun?: string }) {
  const phone = usePhone()
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(sortBy ? { key: sortBy, dir: -1 } : null)
  const [n, setN] = useState(50)
  const col = sort ? cols.find((c) => c.key === sort.key) : null
  const [q, setQ] = useState('')
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const hit = find && words.length ? rows.filter((r) => { const t = find(r).toLowerCase(); return words.every((w) => t.includes(w)) }) : rows
  const list = col?.val
    ? [...hit].sort((a, b) => {
        const x = col.val!(a)
        const y = col.val!(b)
        return (x === null ? -Infinity : x) < (y === null ? -Infinity : y) ? -sort!.dir : (x ?? -Infinity) > (y ?? -Infinity) ? sort!.dir : 0
      })
    : hit
  const shown = list.slice(0, n)
  const exp = csv ? () => csvDownload(csv, [cols.map((c) => c.label), ...list.map((r) => cols.map((c) => (c.val ? c.val(r) ?? '' : '')))]) : null
  if (!rows.length) return <>{empty}</>
  const more =
    list.length > n ? (
      <div style={{ textAlign: 'center', marginTop: 10 }}>
        <Btn kind="outline" onClick={() => setN(n + 100)}>
          Show more ({list.length - n} left)
        </Btn>
      </div>
    ) : null
  const tools = (exp || find) && (
    <div className="d-table-tools">
      {find && <input className="d-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Filter ${noun}`} aria-label={`Filter ${noun}`} />}
      <span className="small muted" style={{ flex: 1 }}>
        {words.length ? `${list.length} of ${rows.length} ${noun}` : `${rows.length} ${rows.length === 1 ? one(noun) : noun}`}
      </span>
      {exp && (
        <Btn sm kind="quiet" onClick={exp}>
          <Icon name="export" size={16} /> Export CSV
        </Btn>
      )}
    </div>
  )
  if (phone)
    return (
      <div>
        {tools}
        <div className="d-rcards">
          {shown.map((r) => {
            const inner = (
              <>
                <div className="top">
                  {lead?.(r)}
                  <b style={{ flex: 1 }}>{title(r)}</b>
                </div>
                <div className="kv">
                  {cols.filter((c) => c.card !== false).slice(0, CARD_FIELDS).map((c) => (
                    <div key={c.key}>
                      <span>{c.label}</span>
                      {c.cell(r)}
                    </div>
                  ))}
                </div>
              </>
            )
            return onRow ? (
              <button key={rowKey(r)} type="button" className="d-rcard" onClick={() => onRow(r)}>
                {inner}
              </button>
            ) : (
              <div key={rowKey(r)} className="d-rcard">
                {inner}
              </div>
            )
          })}
        </div>
        {more}
      </div>
    )
  return (
    <div>
      {tools}
      <div className="d-table-wrap">
        <table className="d-table">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.key} className={c.right ? 'r' : ''} aria-sort={sort?.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                  {c.val ? (
                    <button type="button" onClick={() => setSort(sort?.key === c.key ? { key: c.key, dir: sort.dir === 1 ? -1 : 1 } : { key: c.key, dir: -1 })}>
                      {c.label}
                      {sort?.key === c.key ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={rowKey(r)} className={onRow ? 'click' : ''} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? (e) => e.key === 'Enter' && onRow(r) : undefined}>
                {cols.map((c) => (
                  <td key={c.key} className={c.right ? 'r num' : c.card === false ? 'nm' : ''}>
                    {c.cell(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {more}
    </div>
  )
}
