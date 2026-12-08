import type { CSSProperties } from 'react'
import { CAL_KINDS, type CalEvent } from '../../lib/calendar'
import { pageByStation, sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Btn, Overlay, dayLong } from './kit'

// The calendar's pieces, shared by every Daily page that shows dated jobs (Calendar, Today, Ramp ...), so a job
// looks and opens the same everywhere: topic colour, solid = done, dashed = planned, orange edge = late.

export const LATE = '#B4530A'

/** The page a job opens, by its menu name. */
export const pageName = (p: string) => pageByStation(p)?.title ?? 'the page'

export function evStyle(e: Pick<CalEvent, 'topic'>): CSSProperties {
  const s = sectionById(e.topic)
  return { ['--c' as string]: s.color, ['--t' as string]: s.tint, ['--k' as string]: s.deep }
}
export function EvTag({ e }: { e: CalEvent }) {
  return <span className={`d-cal-tag ${e.state}`} style={evStyle(e)}>{e.state === 'done' ? 'Done' : e.state === 'late' ? 'Late' : 'Planned'}</span>
}
export function Chip({ e, onEvent, short = true }: { e: CalEvent; onEvent: (e: CalEvent) => void; short?: boolean }) {
  return (
    <button type="button" className={`d-cal-chip ${e.state}`} style={evStyle(e)} title={`${e.title}${e.detail ? ` · ${e.detail}` : ''}`} onClick={() => onEvent(e)}>
      <span>
        {e.state === 'late' && <b className="lt">Late: </b>}
        {short && e.short ? e.short : e.title}
      </span>
    </button>
  )
}

export function DayList({ list, onEvent }: { list: CalEvent[]; onEvent: (e: CalEvent) => void }) {
  if (!list.length) return <p className="small muted">Nothing on this day.</p>
  return (
    <ul className="d-cal-list">
      {list.map((e) => (
        <li key={e.id}>
          <button type="button" className={`d-cal-row ${e.state}`} style={evStyle(e)} onClick={() => onEvent(e)}>
            <i className="bar" />
            <span className="txt">
              <b>{e.title}</b>
              {e.detail && <span className="small muted">{e.detail}</span>}
            </span>
            <EvTag e={e} />
          </button>
        </li>
      ))}
    </ul>
  )
}

/** One job, opened: what, when, and the page that does it (plus the day on the calendar when not already there). */
export function EventSheet({ e, today, onClose, onCalendar }: { e: CalEvent; today: string; onClose: () => void; onCalendar?: boolean }) {
  const nav = useNav()
  return (
    <Overlay
      title={e.title}
      onClose={onClose}
      narrow
      foot={
        <div className="d-stack" style={{ width: '100%' }}>
          <Btn kind="primary" big block onClick={() => (onClose(), nav.go(e.go.page, e.go.intent))}>
            Open {pageName(e.go.page)}
          </Btn>
          {onCalendar && (
            <Btn block onClick={() => (onClose(), nav.go('calendar', `day:${e.day}`))}>
              See the day on the calendar
            </Btn>
          )}
        </div>
      }
    >
      <div className="d-stack">
        <p>
          <b>{dayLong(e.day)}</b>
          {e.day === today ? ' (today)' : ''}
        </p>
        <p>
          <EvTag e={e} /> {CAL_KINDS.find((k) => k.id === e.kind)?.label}
        </p>
        {e.detail && <p className="small muted">{e.detail}</p>}
        {e.state === 'late' && <p className="small" style={{ color: LATE }}>This was due before today and is not logged yet.</p>}
      </div>
    </Overlay>
  )
}
