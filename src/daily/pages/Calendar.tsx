import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useTable } from '../../store/StoreContext'
import { useLab } from '../../store/useLab'
import { useRole } from '../../settings/RoleContext'
import { lineSpecies, weekIsCustom, weekLines } from '../../data/cropplan'
import { rampPlan, rampWeekOf } from '../../lib/ramp'
import { isOwnSource } from '../../data/spawnsources'
import { bankAge, isBankTube } from '../../lib/bank'
import { calendar as taxCalendar, type ComplianceItem, type Filing } from '../../lib/compliance'
import { CAL_KINDS, CAL_TOPICS, calendarEvents, daysIn, lotSpans, rackLoad, mondayOf, monthGrid, type CalEvent, type CalInput, type CalKind, type CalSpan, type CalTopic } from '../../lib/calendar'
import { addDays } from '../../lib/xeno'
import type { CookRun } from '../../lib/cook'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Btn, Card, CheckRow, IconBtn, Overlay, Segmented, dayLong, dayShort, monthLong, usePhone } from '../ui/kit'
import { Icon } from '../ui/icons'
import { Page } from '../ui/page'
import { speciesLook } from '../species'
import { plain } from '../plain'

// Calendar (Daily > Plan): every farm job on one timeline, done and planned. Ribbon = a lane per topic across
// the days, with the lots on the racks drawn as bars; Month = the usual month grid; List = day by day (the phone's
// first view). Colour is the topic, the same colours as the menu. Solid = done, outlined = planned, orange edge = late.
// Every date comes from src/lib/calendar.ts; this page only lays them out.

const LATE = '#B4530A'
type View = 'ribbon' | 'month' | 'list'
interface Prefs {
  view: View | null
  hideTopics: CalTopic[]
  hideKinds: CalKind[]
  racks: boolean
}
const KEY = 'mycol.daily.calendar.v1'
function loadPrefs(): Prefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>
    return {
      view: v.view === 'ribbon' || v.view === 'month' || v.view === 'list' ? v.view : null,
      hideTopics: Array.isArray(v.hideTopics) ? v.hideTopics.filter((t) => CAL_TOPICS.some((x) => x.id === t)) : [],
      hideKinds: Array.isArray(v.hideKinds) ? v.hideKinds.filter((k) => CAL_KINDS.some((x) => x.id === k)) : [],
      racks: v.racks !== false,
    }
  } catch {
    return { view: null, hideTopics: [], hideKinds: [], racks: true }
  }
}
function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    /* storage blocked: the choice lasts this visit */
  }
}

const topicColor = (t: CalTopic) => sectionById(t)
const WEEKDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const dow = (d: string) => (new Date(`${d}T12:00:00Z`).getUTCDay() + 6) % 7

/** Everything the calendar reads, gathered from the same hooks the other pages use. */
function useCalendarInput(f: Farm, from: string, to: string): CalInput {
  const lab = useLab()
  const role = useRole()
  const filings = useTable<Filing>('tax_filings')
  const items = useTable<ComplianceItem>('compliance_items')
  return useMemo(() => {
    const tax = role.money
      ? taxCalendar({ today: f.today, filings, items, aheadDays: Math.max(60, Math.ceil((Date.parse(to) - Date.parse(f.today)) / 86400000) + 7) })
          .filter((r) => !r.filing && !r.habit)
          .map((r) => ({ key: r.key, day: r.due, text: plain(`${r.name}${r.item ? '' : ` ${r.label}`}`) }))
      : []
    const bank = lab.cultures.filter(isBankTube).map((c) => ({ culture: c, due: bankAge(c, lab.cultures, lab.checks, lab.tests, lab.practice, f.today).due }))
    return {
      today: f.today,
      from,
      to,
      speciesName: (k: string) => speciesLook(k).name,
      strains: lab.strains,
      cultures: lab.cultures,
      grain: lab.runs,
      cooks: f.rec.cooks as CookRun[],
      lots: f.rec.lots,
      rows: f.rows,
      harvests: f.rec.harvests,
      sales: f.money.sales,
      cleanLog: f.rem.cleanLog,
      cleanDue: f.rem.cleanDue,
      maintLog: f.rem.maintLog,
      maintNames: new Map(f.rem.maint.map((m) => [m.id, plain(m.name)])),
      maintDue: f.rem.board.map((m) => ({ ...m, item: { ...m.item, name: plain(m.item.name) } })),
      water: f.rem.water,
      waterDue: f.rem.waterDue,
      waterEvery: f.rem.settings.waterEvery,
      tax,
      bank,
      // A week set by hand in the run planner wins; otherwise the ramp guide's plan, own spawn phased in.
      weekPlan: (day: string) => {
        if (weekIsCustom(day, f.crop))
          return weekLines(day, f.crop).map((l) => ({ species: lineSpecies(l), blocks: l.blocks, own: isOwnSource(l.source), grey: l.source === 'bm-grey' }))
        const w = rampWeekOf(lab.practice.rampStart, day)
        return w > 0 ? rampPlan(w) : []
      },
      firstKnock: lab.practice.rampStart,
      route: lab.practice.smallLineRoute,
      rampStart: lab.practice.rampStart,
      improve: f.improvements.filter((x) => x.status === 'trying' && x.check_on).map((x) => ({ id: x.id, day: x.check_on as string, title: x.title })),
    }
  }, [f, lab, role.money, filings, items, from, to])
}

export function Calendar({ f }: { f: Farm }) {
  const phone = usePhone()
  const nav = useNav()
  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs)
  const setPrefs = (p: Partial<Prefs>) => setPrefsState((was) => {
    const next = { ...was, ...p }
    savePrefs(next)
    return next
  })
  const view: View = prefs.view ?? (phone ? 'list' : 'ribbon')
  const ribbonDays = phone ? 7 : 21
  // The anchor: the ribbon's first Monday, the month in view, or the list's first day.
  const [anchor, setAnchor] = useState(() => addDays(mondayOf(f.today), phone ? 0 : -7))
  const [month, setMonth] = useState(f.today.slice(0, 7))
  const [listFrom, setListFrom] = useState(f.today)
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [openEv, setOpenEv] = useState<CalEvent | null>(null)
  const [pickDay, setPickDay] = useState(f.today)
  const [showKinds, setShowKinds] = useState(false)

  const grid = useMemo(() => monthGrid(month), [month])
  const range = view === 'ribbon' ? { from: anchor, to: addDays(anchor, ribbonDays - 1) } : view === 'month' ? { from: grid[0], to: grid[grid.length - 1] } : { from: listFrom, to: addDays(listFrom, 27) }
  const input = useCalendarInput(f, range.from, range.to)
  const all = useMemo(() => calendarEvents(input), [input])
  const spans = useMemo(() => lotSpans(input), [input])
  const hideT = new Set(prefs.hideTopics)
  const hideK = new Set(prefs.hideKinds)
  const shown = all.filter((e) => !hideT.has(e.topic) && !hideK.has(e.kind))
  const byDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>()
    for (const e of shown) m.set(e.day, [...(m.get(e.day) ?? []), e])
    return m
  }, [shown])
  const count = (t: CalTopic) => all.filter((e) => e.topic === t && !hideK.has(e.kind)).length
  const lateN = shown.filter((e) => e.state === 'late').length

  const step = (dir: -1 | 1) => {
    if (view === 'ribbon') setAnchor(addDays(anchor, dir * (phone ? 7 : 14)))
    else if (view === 'month') {
      const d = new Date(`${month}-15T12:00:00Z`)
      d.setUTCMonth(d.getUTCMonth() + dir)
      setMonth(d.toISOString().slice(0, 7))
    } else setListFrom(addDays(listFrom, dir * 28))
  }
  const toToday = () => {
    setAnchor(addDays(mondayOf(f.today), phone ? 0 : -7))
    setMonth(f.today.slice(0, 7))
    setListFrom(f.today)
    setPickDay(f.today)
  }
  const label = view === 'month' ? monthLong(month) : `${dayShort(range.from)} to ${dayShort(range.to)}`
  const toggleTopic = (t: CalTopic) => setPrefs({ hideTopics: hideT.has(t) ? prefs.hideTopics.filter((x) => x !== t) : [...prefs.hideTopics, t] })
  const toggleKind = (k: CalKind) => setPrefs({ hideKinds: hideK.has(k) ? prefs.hideKinds.filter((x) => x !== k) : [...prefs.hideKinds, k] })
  const onlyTopic = (t: CalTopic) => setPrefs({ hideTopics: CAL_TOPICS.map((x) => x.id).filter((x) => x !== t) })

  return (
    <Page
      title="Calendar"
      sub="Every farm job by day, done and planned: lab transfers, steam and cooling, knocks, moves, picks, cleaning, upkeep, water, tax and the ramp."
      actions={<Segmented label="View" value={view} onPick={(v) => setPrefs({ view: v })} options={[{ id: 'ribbon', label: 'Ribbon' }, { id: 'month', label: 'Month' }, { id: 'list', label: 'List' }]} />}
    >
      <Card flush>
        <div className="d-cal-bar">
          <div className="d-cal-nav">
            <IconBtn name="back" label="Earlier" onClick={() => step(-1)} />
            <Btn sm onClick={toToday}>Today</Btn>
            <IconBtn name="next" label="Later" onClick={() => step(1)} />
            <b className="d-cal-range">{label}</b>
            {lateN > 0 && <span className="d-cal-late">{lateN} late</span>}
          </div>
          <div className="d-cal-filters" role="group" aria-label="Topics">
            {CAL_TOPICS.map((t) => {
              const s = topicColor(t.id)
              const on = !hideT.has(t.id)
              return (
                <button key={t.id} type="button" className={`d-cal-topic${on ? ' on' : ''}`} aria-pressed={on} style={{ ['--c' as string]: s.color, ['--t' as string]: s.tint, ['--k' as string]: s.deep }} onClick={() => toggleTopic(t.id)} onDoubleClick={() => onlyTopic(t.id)} title="Tap to show or hide. Double-tap to show only this.">
                  <i />
                  {t.label}
                  <span className="n">{count(t.id)}</span>
                </button>
              )
            })}
            <button type="button" className={`d-cal-more${showKinds ? ' on' : ''}`} aria-expanded={showKinds} onClick={() => setShowKinds(!showKinds)}>
              Jobs <Icon name="down" size={16} />
            </button>
            {(prefs.hideTopics.length > 0 || prefs.hideKinds.length > 0) && (
              <button type="button" className="d-cal-more" onClick={() => setPrefs({ hideTopics: [], hideKinds: [] })}>
                Show all
              </button>
            )}
          </div>
          {showKinds && (
            <div className="d-cal-kinds">
              {CAL_TOPICS.filter((t) => !hideT.has(t.id)).map((t) => (
                <div key={t.id} className="grp">
                  <span className="h" style={{ color: topicColor(t.id).deep }}>{t.label}</span>
                  {CAL_KINDS.filter((k) => k.topic === t.id).map((k) => (
                    <CheckRow key={k.id} on={!hideK.has(k.id)} onChange={() => toggleKind(k.id)} label={k.label} />
                  ))}
                  {t.id === 'grow' && view === 'ribbon' && (
                    <CheckRow on={prefs.racks} onChange={() => setPrefs({ racks: !prefs.racks })} label="Lots on the racks (bars)" />
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="d-cal-key small muted">
            <span><i className="k done" /> Done</span>
            <span><i className="k planned" /> Planned</span>
            <span><i className="k late" /> Late</span>
          </div>
        </div>
        {view === 'ribbon' && <Ribbon days={daysIn(range.from, range.to)} today={f.today} byDay={byDay} topics={CAL_TOPICS.filter((t) => !hideT.has(t.id)).map((t) => t.id)} spans={prefs.racks && !hideT.has('grow') ? spans : []} onEvent={setOpenEv} onDay={setOpenDay} />}
        {view === 'month' &&
          (phone ? (
            <PhoneMonth grid={grid} month={month} today={f.today} byDay={byDay} pick={pickDay} onPick={setPickDay} onEvent={setOpenEv} />
          ) : (
            <Month grid={grid} month={month} today={f.today} byDay={byDay} onEvent={setOpenEv} onDay={setOpenDay} />
          ))}
        {view === 'list' && <Agenda days={daysIn(range.from, range.to)} today={f.today} byDay={byDay} onEvent={setOpenEv} />}
      </Card>
      {openDay && (
        <Overlay title={dayLong(openDay)} onClose={() => setOpenDay(null)} narrow>
          <DayList list={byDay.get(openDay) ?? []} onEvent={(e) => (setOpenDay(null), setOpenEv(e))} />
        </Overlay>
      )}
      {openEv && (
        <Overlay
          title={openEv.title}
          onClose={() => setOpenEv(null)}
          narrow
          foot={
            <Btn kind="primary" big block onClick={() => (setOpenEv(null), nav.go(openEv.go.page, openEv.go.intent))}>
              Open {pageName(openEv.go.page)}
            </Btn>
          }
        >
          <div className="d-stack">
            <p>
              <b>{dayLong(openEv.day)}</b>
              {openEv.day === f.today ? ' (today)' : ''}
            </p>
            <p>
              <EvTag e={openEv} /> {CAL_KINDS.find((k) => k.id === openEv.kind)?.label}
            </p>
            {openEv.detail && <p className="small muted">{openEv.detail}</p>}
            {openEv.state === 'late' && <p className="small" style={{ color: LATE }}>This was due before today and is not logged yet.</p>}
          </div>
        </Overlay>
      )}
    </Page>
  )
}

const PAGE_NAMES: Record<string, string> = {
  bank: 'Culture bank', stock: 'Culture stock', spawnplan: 'Spawn planner', cooks: 'Steam cooks', lots: 'Lots', harvest: 'Harvests', runplan: 'Run planner',
  saleslog: 'Sales', upkeep: 'Upkeep and cleaning', water: 'Water tests', tax: 'Tax calendar', ramp: 'Ramp plan', improve: 'Improvements',
}
const pageName = (p: string) => PAGE_NAMES[p] ?? 'the page'

function evStyle(e: CalEvent): CSSProperties {
  const s = topicColor(e.topic)
  return { ['--c' as string]: s.color, ['--t' as string]: s.tint, ['--k' as string]: s.deep }
}
function EvTag({ e }: { e: CalEvent }) {
  return <span className={`d-cal-tag ${e.state}`} style={evStyle(e)}>{e.state === 'done' ? 'Done' : e.state === 'late' ? 'Late' : 'Planned'}</span>
}
function Chip({ e, onEvent, short = true }: { e: CalEvent; onEvent: (e: CalEvent) => void; short?: boolean }) {
  return (
    <button type="button" className={`d-cal-chip ${e.state}`} style={evStyle(e)} title={`${e.title}${e.detail ? ` · ${e.detail}` : ''}`} onClick={() => onEvent(e)}>
      <span>
        {e.state === 'late' && <b className="lt">Late: </b>}
        {short && e.short ? e.short : e.title}
      </span>
    </button>
  )
}

function Ribbon({ days, today, byDay, topics, spans, onEvent, onDay }: { days: string[]; today: string; byDay: Map<string, CalEvent[]>; topics: CalTopic[]; spans: CalSpan[]; onEvent: (e: CalEvent) => void; onDay: (d: string) => void }) {
  const cols = `var(--cal-lane) repeat(${days.length}, minmax(0, 1fr))`
  const width = `max(100%, calc(var(--cal-lane) + ${days.length} * var(--cal-col)))`
  const [allLots, setAllLots] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  // Open with today at the left edge (past days stay a scroll away).
  useEffect(() => {
    const el = box.current
    const t = el?.querySelector<HTMLElement>('.d-cal-dh.today')
    const lane = el?.querySelector<HTMLElement>('.d-cal-corner')
    if (el && t && lane) el.scrollLeft = Math.max(0, t.offsetLeft - lane.offsetWidth - (t.offsetWidth * 2))
  }, [days[0]])
  const load = rackLoad(spans, days)
  const peak = Math.max(1, ...load.map((x) => x.incubation + x.fruiting))
  const first = days[0]
  const last = days[days.length - 1]
  const col = (d: string) => days.indexOf(d < first ? first : d > last ? last : d) + 2
  const MAX = 4
  return (
    <div className="d-cal-ribbon" role="region" aria-label="Ribbon" tabIndex={0} ref={box}>
      <div className="d-cal-rgrid" style={{ gridTemplateColumns: cols, width }}>
        <div className="d-cal-corner" />
        {days.map((d) => (
          <button key={d} type="button" className={`d-cal-dh${d === today ? ' today' : ''}${dow(d) >= 5 ? ' wkend' : ''}${d.endsWith('-01') ? ' m1' : ''}`} onClick={() => onDay(d)}>
            <span>{WEEKDAY[dow(d)]}</span>
            <b>{dayShort(d)}</b>
          </button>
        ))}
        {topics.map((t) => {
          const s = topicColor(t)
          return [
            <div key={`${t}-h`} className="d-cal-lane" style={{ color: s.deep }}>
              <i style={{ background: s.color }} />
              {CAL_TOPICS.find((x) => x.id === t)!.label}
            </div>,
            ...days.map((d) => {
              const list = (byDay.get(d) ?? []).filter((e) => e.topic === t)
              return (
                <div key={`${t}-${d}`} className={`d-cal-cell${d === today ? ' today' : ''}${dow(d) >= 5 ? ' wkend' : ''}`}>
                  {list.slice(0, MAX).map((e) => (
                    <Chip key={e.id} e={e} onEvent={onEvent} />
                  ))}
                  {list.length > MAX && (
                    <button type="button" className="d-cal-plus" onClick={() => onDay(d)}>
                      +{list.length - MAX} more
                    </button>
                  )}
                </div>
              )
            }),
          ]
        })}
      </div>
      {spans.length > 0 && (
        <div className="d-cal-rgrid" style={{ gridTemplateColumns: cols, width }}>
          <div className="d-cal-lane" style={{ color: sectionById('grow').deep }}>
            <i style={{ background: sectionById('grow').color }} />
            <span>
              On the racks
              <button type="button" className="d-cal-plus" onClick={() => setAllLots(!allLots)}>
                {allLots ? 'Hide lots' : `Show ${spans.length} lots`}
              </button>
            </span>
          </div>
          {load.map((x) => (
            <div key={x.day} className={`d-cal-cell d-cal-load${x.day === today ? ' today' : ''}${dow(x.day) >= 5 ? ' wkend' : ''}`} title={`${dayShort(x.day)}: ${x.incubation} blocks incubating, ${x.fruiting} fruiting`}>
              <span className="bars">
                <i className="inc" style={{ height: `${(x.incubation / peak) * 100}%` }} />
                <i className="fr" style={{ height: `${(x.fruiting / peak) * 100}%` }} />
              </span>
              <span className="nums">
                <span>{x.incubation} inc</span>
                <span>{x.fruiting} fruit</span>
              </span>
            </div>
          ))}
        </div>
      )}
      {spans.length > 0 && allLots && (
        <div className="d-cal-rgrid d-cal-racks" style={{ gridTemplateColumns: cols, width }}>
          {spans.map((s) => {
            const look = speciesLook(s.species)
            return (
              <div
                key={s.id}
                className={`d-cal-span ${s.stage}${s.expected ? ' exp' : ''}`}
                style={{ gridColumn: `${col(s.from)} / ${col(s.to) + 1}`, ['--c' as string]: look.color }}
                title={`${s.code}: ${s.stage === 'incubation' ? 'incubating' : 'fruiting'} ${dayShort(s.from)} to ${dayShort(s.to)}${s.expected ? ' (expected)' : ''}, ${s.blocks} blocks`}
              >
                <b>{s.code}</b>
                <span>{s.stage === 'incubation' ? 'Incubating' : 'Fruiting'} · {s.blocks}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Month({ grid, month, today, byDay, onEvent, onDay }: { grid: string[]; month: string; today: string; byDay: Map<string, CalEvent[]>; onEvent: (e: CalEvent) => void; onDay: (d: string) => void }) {
  const MAX = 3
  return (
    <div className="d-cal-month" role="grid" aria-label={monthLong(month)}>
      {WEEKDAY.map((w) => (
        <div key={w} className="d-cal-wd" role="columnheader">
          {w}
        </div>
      ))}
      {grid.map((d) => {
        const list = byDay.get(d) ?? []
        return (
          <div key={d} role="gridcell" className={`d-cal-mcell${d.slice(0, 7) !== month ? ' out' : ''}${d === today ? ' today' : ''}${dow(d) >= 5 ? ' wkend' : ''}`}>
            <button type="button" className="d-cal-dn" aria-label={dayLong(d)} onClick={() => onDay(d)}>
              {Number(d.slice(8))}
            </button>
            {list.slice(0, MAX).map((e) => (
              <Chip key={e.id} e={e} onEvent={onEvent} />
            ))}
            {list.length > MAX && (
              <button type="button" className="d-cal-plus" onClick={() => onDay(d)}>
                +{list.length - MAX} more
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function PhoneMonth({ grid, month, today, byDay, pick, onPick, onEvent }: { grid: string[]; month: string; today: string; byDay: Map<string, CalEvent[]>; pick: string; onPick: (d: string) => void; onEvent: (e: CalEvent) => void }) {
  return (
    <>
      <div className="d-cal-month phone" role="grid" aria-label={monthLong(month)}>
        {WEEKDAY.map((w) => (
          <div key={w} className="d-cal-wd" role="columnheader">
            {w.slice(0, 1)}
          </div>
        ))}
        {grid.map((d) => {
          const list = byDay.get(d) ?? []
          const topics = [...new Set(list.map((e) => e.topic))]
          return (
            <button key={d} type="button" className={`d-cal-pcell${d.slice(0, 7) !== month ? ' out' : ''}${d === today ? ' today' : ''}${d === pick ? ' on' : ''}`} aria-label={`${dayLong(d)}, ${list.length} job${list.length === 1 ? "" : "s"}`} aria-pressed={d === pick} onClick={() => onPick(d)}>
              <b>{Number(d.slice(8))}</b>
              <span className="dots">
                {topics.slice(0, 4).map((t) => (
                  <i key={t} style={{ background: topicColor(t).color }} />
                ))}
              </span>
              {list.some((e) => e.state === 'late') && <span className="lt" />}
            </button>
          )
        })}
      </div>
      <div className="d-cal-pday">
        <h3>{dayLong(pick)}</h3>
        <DayList list={byDay.get(pick) ?? []} onEvent={onEvent} />
      </div>
    </>
  )
}

function DayList({ list, onEvent }: { list: CalEvent[]; onEvent: (e: CalEvent) => void }) {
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

function Agenda({ days, today, byDay, onEvent }: { days: string[]; today: string; byDay: Map<string, CalEvent[]>; onEvent: (e: CalEvent) => void }) {
  const withJobs = days.filter((d) => (byDay.get(d) ?? []).length)
  if (!withJobs.length) return <p className="small muted" style={{ padding: '0 18px 18px' }}>Nothing in these four weeks for the topics shown.</p>
  return (
    <div className="d-cal-agenda">
      {withJobs.map((d) => (
        <section key={d} className={d === today ? 'today' : ''}>
          <h3>
            {dayLong(d)}
            {d === today && <span className="d-cal-todaytag">Today</span>}
          </h3>
          <DayList list={byDay.get(d)!} onEvent={onEvent} />
        </section>
      ))}
    </div>
  )
}
