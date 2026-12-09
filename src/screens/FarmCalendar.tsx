// FARM CALENDAR in the Terminal (Joseph 8 Dec 2026: one schedule everywhere, both faces). The same jobs as Daily's
// Plan > Calendar, from the one schedule hook (src/store/useSchedule.ts): lab transfers, grain and agar cooks,
// steam cooks, knocks, moves, picks, cleaning, upkeep, water, deliveries, tax and ramp checks, done and planned.
// Each week carries its bags-this-week number (the same number Today and the run planner change).

import { useMemo, useState } from 'react'
import { CAL_TOPICS, calendarIcs, daysIn, mondayOf, type CalEvent, type CalTopic } from '../lib/calendar'
import { downloadFile } from '../lib/download'
import { SPECIES } from '../data/species'
import { addDays, todayIso } from '../lib/xeno'
import { useSchedule } from '../store/useSchedule'
import { WeekBagsInput, tday } from './ScheduleBox'

const upperSpecies = (k: string) => (SPECIES.find((s) => s.id === k)?.name ?? k).toUpperCase()
const RANGES = [
  { weeks: 1, label: 'THIS WEEK' },
  { weeks: 4, label: '4 WEEKS' },
  { weeks: 8, label: '8 WEEKS' },
]
const MARK: Record<CalEvent['state'], string> = { done: '[X]', planned: '[ ]', late: '[!]' }

export function FarmCalendar({ onGo, onSchedule }: { onGo: (station: string) => void; onSchedule: () => void }) {
  const today = todayIso()
  const [weeks, setWeeks] = useState(4)
  const [back, setBack] = useState(0)
  const [hide, setHide] = useState<CalTopic[]>([])
  const from = addDays(mondayOf(today), back * 7)
  const to = addDays(from, weeks * 7 - 1)
  const { events } = useSchedule(from, to, upperSpecies)
  const shown = events.filter((e) => !hide.includes(e.topic))
  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>()
    for (const e of shown) m.set(e.day, [...(m.get(e.day) ?? []), e])
    return m
  }, [shown])
  const late = shown.filter((e) => e.state === 'late').length
  const ahead = useSchedule(today, addDays(today, 60), upperSpecies)
  const toPhone = () => {
    const list = ahead.events.filter((e) => e.state !== 'done' && !hide.includes(e.topic))
    downloadFile(`mycol-calendar-${today}.ics`, calendarIcs(list, Date.now()), 'text/calendar')
  }
  const mondays = Array.from({ length: weeks }, (_, k) => addDays(from, k * 7))
  return (
    <div className="lg-stack cook">
      <div className="ck-box">
        <div className="section-title">FARM CALENDAR // EVERY JOB BY DAY, DONE AND PLANNED</div>
        <div className="seg" role="group" aria-label="How far">
          <span className="seg-lbl">SHOW</span>
          {RANGES.map((r) => (
            <button key={r.weeks} type="button" className={`btn ${weeks === r.weeks ? 'on' : ''}`} aria-pressed={weeks === r.weeks} onClick={() => setWeeks(r.weeks)}>{r.label}</button>
          ))}
          <button type="button" className="btn" onClick={() => setBack(back - weeks)}>&lt; EARLIER</button>
          {back !== 0 && <button type="button" className="btn" onClick={() => setBack(0)}>TODAY</button>}
          <button type="button" className="btn" onClick={() => setBack(back + weeks)}>LATER &gt;</button>
        </div>
        <div className="seg" role="group" aria-label="Topics">
          <span className="seg-lbl">TOPICS</span>
          {CAL_TOPICS.map((t) => {
            const on = !hide.includes(t.id)
            return (
              <button key={t.id} type="button" className={`btn ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setHide(on ? [...hide, t.id] : hide.filter((x) => x !== t.id))}>
                {t.label.toUpperCase()}
              </button>
            )
          })}
        </div>
        <div className="tiny dim">
          [X] DONE (FROM THE RECORDS) // [ ] PLANNED // [!] LATE. {late ? `${late} LATE IN THIS VIEW. ` : ''}KNOCKS AND STEAM COOKS COME FROM THE KNOCK SCHEDULE IN THE RUN PLANNER; THE LAB JOBS ARE WORKED BACK FROM EACH KNOCK ON OWN SPAWN.
        </div>
        <div className="seq-go">
          <button type="button" className="btn" onClick={onSchedule}>KNOCK SCHEDULE (RUN PLANNER)</button>
          <button type="button" className="btn" onClick={() => onGo('ramp')}>RAMP PLAN</button>
          <button type="button" className="btn" onClick={toPhone}>PHONE CALENDAR FILE (60 DAYS)</button>
        </div>
      </div>
      {mondays.map((mon) => (
        <div key={mon} className="ck-box">
          <div className="section-title">
            WEEK OF {tday(mon)}
            {mon === mondayOf(today) ? ' // THIS WEEK' : ''}
          </div>
          <WeekBagsInput mon={mon} />
          <table className="lg-table rc-table">
            <tbody>
              {daysIn(mon, addDays(mon, 6)).map((d) => {
                const list = byDay.get(d) ?? []
                if (!list.length && d !== today) return null
                return (
                  <tr key={d} className={d === today ? 'pl-total' : undefined}>
                    <td style={{ whiteSpace: 'nowrap', verticalAlign: 'top' }}>{tday(d)}{d === today ? ' (TODAY)' : ''}</td>
                    <td>
                      {list.length === 0 && <span className="dim">NOTHING PLANNED</span>}
                      {list.map((e) => (
                        <div key={e.id} className={e.state === 'late' ? 'lg-warn-text' : e.state === 'done' ? 'dim' : undefined}>
                          {MARK[e.state]} {e.title.toUpperCase()}
                          {e.detail ? <span className="dim"> // {e.detail.toUpperCase()}</span> : null}{' '}
                          <button type="button" className="ck-link" onClick={() => onGo(e.go.page)}>OPEN</button>
                        </div>
                      ))}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  )
}
