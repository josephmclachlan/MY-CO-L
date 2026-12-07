// Small blocks several Daily pages share: rooms now, the cold store age bar, a reminder as a job row.

import { PLACE_LABEL, type PlaceNow } from '../../lib/sensors'
import type { ColdStore } from '../../lib/overview'
import type { Reminder } from '../../lib/facility'
import { reminderHome } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav, type FormKind } from '../nav/route'
import { plain } from '../plain'
import { Btn, kgf } from '../ui/kit'
import { PartBar } from '../ui/charts'

const STOCK = ['#F2C9A3', '#E59A5C', '#B4530A', '#7A3500']

/** The cold store in four age bands, oldest darkest (spec 4.2). */
export function ColdBar({ cold }: { cold: ColdStore }) {
  const s = cold.shelfDays
  const cut = [Math.ceil(s * 0.3), Math.ceil(s * 0.6), s - 1]
  const band = [0, 0, 0, 0]
  for (const sp of cold.species) for (const b of sp.batches) band[b.age <= cut[0] ? 0 : b.age <= cut[1] ? 1 : b.age < cut[2] ? 2 : 3] += b.kg
  const names = [`Day 0 to ${cut[0]}`, `Day ${cut[0] + 1} to ${cut[1]}`, `Day ${cut[1] + 1} to ${cut[2] - 1}`, `Day ${cut[2]} or older: sell or dry today`]
  return <PartBar label="Fresh kilos in the cold store by age" parts={band.map((v, i) => ({ key: String(i), value: Math.round(v * 10) / 10, color: STOCK[i], name: `${names[i]}: ${kgf(v)}` }))} />
}

export function roomRows(board: PlaceNow[]) {
  return board
    .filter((p) => p.last !== null && p.place !== 'outside')
    .map((p) => {
      const t = p.measures.find((m) => m.measure === 'temp')
      const h = p.measures.find((m) => m.measure === 'rh')
      const stale = p.measures.some((m) => m.stale)
      const word = p.alarm ? 'Alarm' : p.out ? 'Out of range' : stale ? 'No new reading' : 'In range'
      return { key: p.place, name: plain(PLACE_LABEL[p.place]), temp: t?.value ?? null, rh: h?.value ?? null, word, alarm: p.alarm, warn: p.out || stale }
    })
}

export function RoomsNow({ board }: { board: PlaceNow[] }) {
  const nav = useNav()
  const rows = roomRows(board)
  if (!rows.length) return <p className="muted small">No climate readings yet. Readings from the sensors, or typed by hand in the Terminal, show here.</p>
  return (
    <div className="d-list">
      {rows.map((r) => (
        <button key={r.key} type="button" className="d-row" onClick={() => nav.go('life')}>
          <span className="main">
            <b>{r.name}</b>
            <small>
              {r.temp === null ? '-' : `${r.temp.toFixed(1)} °C`} · {r.rh === null ? '-' : `${Math.round(r.rh)}% humidity`}
            </small>
          </span>
          <span className="end">
            <span className="d-chip" style={r.alarm ? { background: 'var(--d-alarm-tint)', color: 'var(--d-alarm)' } : r.warn ? { background: 'var(--d-soon-tint)', color: 'var(--d-soon)' } : { background: 'var(--d-good-tint)', color: 'var(--d-good)' }}>
              {r.word}
            </span>
          </span>
        </button>
      ))}
    </div>
  )
}

/** "Move LM1201 to fruiting · day 18" -> title and detail. */
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** Raw dates (2026-12-02) inside lib text read as "2 Dec"; "5 d past" reads as "5 days late". */
const humanDates = (t: string) =>
  t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, _y, m, d) => `${Number(d)} ${MON[Number(m) - 1]}`).replace(/\b(\d+) d past\b/g, (_, n) => `${n} day${n === '1' ? '' : 's'} late`)
export function splitText(text: string): { title: string; detail: string } {
  const p = humanDates(plain(text))
  const i = p.indexOf(' · ')
  if (i < 0) {
    const c = p.indexOf(': ')
    return c > 0 && c < 40 ? { title: p.slice(0, c), detail: p.slice(c + 2) } : { title: p, detail: '' }
  }
  return { title: p.slice(0, i), detail: p.slice(i + 3) }
}

/** A lot id inside a reminder key (today:MOVE:<lot id>). */
export const lotOfReminder = (r: Reminder) => (r.key.startsWith('today:MOVE:') || r.key.startsWith('today:HARVEST:') ? r.key.split(':')[2] : null)

/** One job: section chip, title, detail, and the button that does it. */
export function JobRow({ r, when }: { r: Reminder; when?: string }) {
  const nav = useNav()
  const home = reminderHome(r)
  const s = sectionById(home.section)
  const { title, detail } = splitText(r.text)
  const lot = lotOfReminder(r)
  const act: { label: string; run: () => void } =
    r.kind === 'MOVE' && lot
      ? { label: 'Move', run: () => nav.open({ kind: 'move' as FormKind, lotId: lot }) }
      : r.kind === 'HARVEST' && lot
        ? { label: 'Log', run: () => nav.open({ kind: 'harvest', lotId: lot }) }
        : { label: 'Open', run: () => nav.go(home.page, home.intent) }
  return (
    <div className="d-task">
      <span aria-hidden style={{ width: 4, alignSelf: 'stretch', borderRadius: 4, background: r.warn ? (r.kind === 'CLIMATE' || r.kind === 'POWER' ? 'var(--d-alarm)' : '#D98A00') : s.color, margin: '6px 8px 6px 4px' }} />
      <span className="t">
        <b>{title}</b>
        <small>
          <span style={{ color: s.deep, fontWeight: 600 }}>{s.name}</span>
          {when ? ` · ${when}` : ''}
          {detail ? ` · ${detail}` : ''}
        </small>
      </span>
      <Btn sm kind={act.label === 'Open' ? 'outline' : 'primary'} onClick={act.run} style={act.label === 'Open' ? undefined : { background: s.color, borderColor: s.color }}>
        {act.label}
      </Btn>
    </div>
  )
}
