import { useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../../store/StoreContext'
import { AREAS, CHECK_AFTER_DAYS, CHECK_CHOICES, IMPROVE_GUESSES, TITLE_MAX, WASTES, areaLabel, improveSummary, wasteLabel, type ImproveArea, type ImproveWaste, type Improvement } from '../../lib/improve'
import { decideImprovement, deleteImprovement, reopenImprovement, saveImprovement, startTrying } from '../../lib/improveActions'
import { addDays, daysBetween } from '../../lib/xeno'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { sectionById, type SectionId } from '../nav/dailyMap'
import { Attn, Btn, Card, Empty, Kpi, Overlay, Segmented, dayLong, dayShort, usePhone } from '../ui/kit'
import { Icon } from '../ui/icons'
import { Page } from '../ui/page'
import { SheetForm, sv, type Values } from '../ui/form'
import { TwoTap } from '../ui/twotap'
import { getInitials, saveInitials, useSave } from '../forms/frame'
import { typed } from '../plain'

// Improvements (Daily only, no Terminal station): the farm's kaizen log, one small change at a time.
// Write down what is wrong and how you will know, try one change, check it on the day you set, then keep it
// (and add it to a checklist so it sticks) or drop it. Every rule and sort is in src/lib/improve.ts.

const TODAY_SEC = sectionById('today')
const LATE = '#B4530A'
const AREA_SECTION: Record<ImproveArea, SectionId> = { lab: 'lab', cook: 'grow', incubation: 'grow', fruiting: 'grow', picking: 'grow', cold: 'stock', supplies: 'stock', selling: 'sell', money: 'money', upkeep: 'farm', other: 'today' }
const AREA_OPTS = AREAS.map((a) => ({ id: a.id, label: a.label }))
const WASTE_OPTS = WASTES.map((w) => ({ id: w.id, label: w.label, sub: w.what }))
const weeksWord = (d: number) => (d % 7 === 0 ? `${d / 7} week${d === 7 ? '' : 's'}` : `${d} days`)
const WEEK_OPTS = CHECK_CHOICES.map((d) => ({ id: String(d), label: weeksWord(d) }))

/** The place an improvement is about, in its section's colour. */
export function AreaChip({ area }: { area: string }) {
  const s = sectionById(AREA_SECTION[area as ImproveArea] ?? 'today')
  return (
    <span className="d-areachip" style={{ color: s.deep, background: s.tint }}>
      <i style={{ background: s.color }} />
      {areaLabel(area)}
    </span>
  )
}

/** What a filled-in idea starts from, when another page (Flow) opens the form. */
export interface ImproveSeed {
  title?: string
  area?: ImproveArea
  waste?: ImproveWaste
  measure?: string
}

type Open = { kind: 'new'; seed?: ImproveSeed } | { kind: 'edit' | 'try' | 'check'; rec: Improvement } | { kind: 'view'; id: string } | null

export function Improvements({ f }: { f: Farm }) {
  const intent = useIntent()
  const phone = usePhone()
  const s = useMemo(() => improveSummary(f.improvements, f.today), [f.improvements, f.today])
  const [open, setOpen] = useState<Open>(intent === 'add' ? { kind: 'new' } : intent?.startsWith('open:') ? { kind: 'view', id: intent.slice(5) } : null)
  const [col, setCol] = useState<'ideas' | 'trying' | 'done'>(s.trying.length || !s.ideas.length ? 'trying' : 'ideas')
  const [allDone, setAllDone] = useState(false)
  const viewing = open?.kind === 'view' ? f.improvements.find((x) => x.id === open.id) ?? null : null
  const nextCheck = s.trying.find((x) => x.check_on && x.check_on > f.today)?.check_on ?? null
  const oldestIdea = s.ideas.length ? Math.max(...s.ideas.map((x) => daysBetween(x.opened_on, f.today))) : null
  const done = allDone ? s.done : s.done.slice(0, 8)
  const cols = [
    { id: 'ideas' as const, title: 'Ideas', list: s.ideas, empty: 'No ideas waiting. Write down anything that wastes blocks, kilos or time, even half an idea.' },
    { id: 'trying' as const, title: 'Trying now', list: s.trying, empty: 'Nothing being tried. Pick one idea and start it.' },
    { id: 'done' as const, title: 'Decided', list: done, empty: 'Nothing kept or dropped yet.' },
  ]
  return (
    <Page
      title="Improvements"
      sub="One small change at a time. Write down what is wrong and how you will know it got better, try one change, check it on the day you set, then keep it or drop it."
      actions={
        <Btn kind="primary" onClick={() => setOpen({ kind: 'new' })}>
          <Icon name="plus" size={18} /> New improvement
        </Btn>
      }
    >
      {s.due.slice(0, 3).map((x) => (
        <Attn
          key={x.id}
          kind={x.check_on! < f.today ? 'Check late' : 'Check today'}
          what={typed(x.title)}
          detail={`Trying since ${dayShort(x.started_on)}${x.check_on! < f.today ? `, check was due ${dayShort(x.check_on)}` : ''}.${x.measure ? ` You said you would know by: ${typed(x.measure)}.` : ''}`}
          action="Check it"
          onAction={() => setOpen({ kind: 'check', rec: x })}
        />
      ))}
      <div className="d-grid kpi">
        <Kpi label="Trying now" value={String(s.trying.length)} color={TODAY_SEC.color} sentence={s.due.length ? `${s.due.length} to check now.` : nextCheck ? `Next check ${dayShort(nextCheck)}.` : 'Try one change at a time.'} />
        <Kpi label="Ideas waiting" value={String(s.ideas.length)} color={TODAY_SEC.color} sentence={oldestIdea === null ? 'None written down.' : `Oldest written ${oldestIdea} day${oldestIdea === 1 ? '' : 's'} ago.`} />
        <Kpi label="Kept this year" value={String(s.keptThisYear)} color={TODAY_SEC.color} sentence={`${s.droppedThisYear} dropped. Dropping one is how you learn what does not work.`} />
      </div>
      {phone && (
        <Segmented
          label="Show"
          block
          value={col}
          onPick={setCol}
          options={cols.map((c) => ({ id: c.id, label: `${c.title === 'Trying now' ? 'Trying' : c.title} ${c.id === 'done' ? s.done.length : c.list.length}` }))}
        />
      )}
      <div className="d-kanban">
        {cols
          .filter((c) => !phone || c.id === col)
          .map((c) => (
            <section key={c.id} className="col" aria-label={c.title}>
              {!phone && (
                <h2>
                  {c.title} <span className="n">{c.id === 'done' ? s.done.length : c.list.length}</span>
                </h2>
              )}
              {c.list.length ? c.list.map((x) => <ImpCard key={x.id} x={x} today={f.today} onOpen={() => setOpen({ kind: 'view', id: x.id })} />) : <Empty text={c.empty} action={c.id === 'ideas' ? 'Write one down' : undefined} onAction={c.id === 'ideas' ? () => setOpen({ kind: 'new' }) : undefined} />}
              {c.id === 'done' && s.done.length > 8 && (
                <Btn kind="quiet" sm onClick={() => setAllDone(!allDone)}>
                  {allDone ? 'Show the last 8' : `Show all ${s.done.length}`}
                </Btn>
              )}
            </section>
          ))}
      </div>
      <Card title="How it works">
        <ol className="d-steps4">
          <li>
            <b>Write it down.</b> What is wrong, and the number now, so the check has something to compare.
          </li>
          <li>
            <b>Try one change.</b> Only one at a time, or you cannot tell which one worked.
          </li>
          <li>
            <b>Check it on the day.</b> It shows on Today. A change to the mix or the rooms needs a whole crop, about 6 weeks.
          </li>
          <li>
            <b>Keep it or drop it.</b> A kept change goes on a checklist, so it becomes how the job is done.
          </li>
        </ol>
        <details className="small muted">
          <summary>Guesses to review</summary>
          <ul className="d-bullets">
            {IMPROVE_GUESSES.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </details>
      </Card>
      {open?.kind === 'new' && <ImproveForm f={f} rec={null} seed={open.seed} onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && <ImproveForm f={f} rec={open.rec} onClose={() => setOpen({ kind: 'view', id: open.rec.id })} />}
      {open?.kind === 'try' && <TryForm f={f} rec={open.rec} onClose={() => setOpen({ kind: 'view', id: open.rec.id })} />}
      {open?.kind === 'check' && <CheckForm f={f} rec={open.rec} onClose={() => setOpen({ kind: 'view', id: open.rec.id })} />}
      {viewing && <ImproveSheet f={f} x={viewing} onClose={() => setOpen(null)} onDo={(kind) => setOpen({ kind, rec: viewing })} />}
    </Page>
  )
}

function ImpCard({ x, today, onOpen }: { x: Improvement; today: string; onOpen: () => void }) {
  let foot: ReactNode
  if (x.status === 'idea') foot = `Written ${dayShort(x.opened_on)}${x.who ? ` by ${x.who}` : ''}`
  else if (x.status === 'trying') {
    const c = x.check_on ?? today
    foot = c < today ? <span style={{ color: LATE, fontWeight: 600 }}>Check was due {dayShort(c)}, {daysBetween(c, today)} days late</span> : c === today ? <span style={{ color: 'var(--d-soon)', fontWeight: 600 }}>Check today</span> : `Check ${dayShort(c)}`
  } else
    foot = (
      <span style={{ color: x.status === 'kept' ? 'var(--d-good)' : undefined, fontWeight: 600 }}>
        {x.status === 'kept' ? 'Kept' : 'Dropped'} {dayShort(x.closed_on)}
      </span>
    )
  return (
    <button type="button" className={`d-impcard ${x.status}`} onClick={onOpen}>
      <span className="top">
        <AreaChip area={x.area} />
        <span className="small muted">{wasteLabel(x.waste)}</span>
      </span>
      <b className="t">{typed(x.title)}</b>
      {x.status === 'trying' && x.change && <span className="small muted clamp">Trying: {typed(x.change)}</span>}
      <span className="foot small">{foot}</span>
    </button>
  )
}

/** The record, laid out as the four steps. */
function ImproveSheet({ f, x, onClose, onDo }: { f: Farm; x: Improvement; onClose: () => void; onDo: (k: 'edit' | 'try' | 'check') => void }) {
  const nav = useNav()
  const s = useSave()
  const step = x.status === 'idea' ? 1 : x.status === 'trying' ? (x.check_on && x.check_on <= f.today ? 3 : 2) : 4
  const late = x.status === 'trying' && x.check_on && x.check_on < f.today
  const foot = (
    <>
      <TwoTap kind="quiet" sm={false} onYes={() => void s.run('IMPROVEMENT DELETED', () => deleteImprovement(s.store, x.id), () => 'Improvement deleted.').then((r) => r !== null && onClose())}>
        Delete
      </TwoTap>
      <Btn onClick={() => onDo('edit')}>Change the words</Btn>
      {x.status === 'idea' && (
        <Btn kind="primary" onClick={() => onDo('try')}>
          Start trying it
        </Btn>
      )}
      {x.status === 'trying' && (
        <Btn kind="primary" onClick={() => onDo('check')}>
          Check it now
        </Btn>
      )}
      {(x.status === 'kept' || x.status === 'dropped') && <Btn onClick={() => void s.run('IMPROVEMENT REOPENED', () => reopenImprovement(s.store, x.id, f.today), () => 'Back on the board as an idea.')}>Try it again</Btn>}
    </>
  )
  return (
    <Overlay title={typed(x.title)} onClose={onClose} foot={foot}>
      <div className="d-stack">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <AreaChip area={x.area} />
          <span className="small muted">{wasteLabel(x.waste)}</span>
          {x.who && <span className="small muted">· written by {x.who}</span>}
        </div>
        <ol className="d-pdca">
          <Step n={1} at={step} title="What is wrong" sub={`Written ${dayShort(x.opened_on)}`}>
            <p>{typed(x.title)}</p>
            <Line k="How we will know" v={x.measure} empty="Not set. Add the number now, so the check can compare." />
            <Line k="Why it happens" v={x.cause} empty="Not written. Ask why more than once." />
          </Step>
          <Step n={2} at={step} title="The change" sub={x.started_on ? `Started ${dayShort(x.started_on)}` : 'Not started'}>
            <Line k="What we are trying" v={x.change} empty="Not decided yet." />
            {x.status === 'trying' && x.check_on && (
              <p className="small" style={{ color: late ? LATE : undefined, fontWeight: late ? 600 : undefined }}>
                {late ? `Check was due ${dayShort(x.check_on)}, ${daysBetween(x.check_on, f.today)} days late.` : `Check on ${dayLong(x.check_on)}. It shows on Today that day.`}
              </p>
            )}
          </Step>
          <Step n={3} at={step} title="The check" sub={x.status === 'trying' && x.check_on ? (x.check_on <= f.today ? 'Due now' : `Due ${dayShort(x.check_on)}`) : x.closed_on ? `Checked ${dayShort(x.closed_on)}` : ''}>
            <Line k="What we found" v={x.result} empty={x.status === 'trying' ? 'Look at the measure again on the check day.' : 'Nothing yet.'} />
          </Step>
          <Step n={4} at={step} title="Keep it or drop it" sub={x.status === 'kept' ? `Kept ${dayShort(x.closed_on)}` : x.status === 'dropped' ? `Dropped ${dayShort(x.closed_on)}` : ''}>
            {x.status === 'kept' ? (
              <div className="d-attn" style={{ background: 'var(--d-good-tint)', borderColor: 'transparent' }}>
                <span className="ic" style={{ color: 'var(--d-good)' }}>
                  <Icon name="check" />
                </span>
                <span className="body">
                  <span className="what">Make it the standard</span>
                  <span className="small muted">Add it as a step on the checklist for that job, so it is done the same way every time.</span>
                </span>
                <Btn sm onClick={() => (onClose(), nav.go('checklists'))}>
                  Open checklists
                </Btn>
              </div>
            ) : x.status === 'dropped' ? (
              <p className="small muted">Dropped. What the check found stays here, so nobody tries the same thing blind.</p>
            ) : (
              <p className="small muted">Decided at the check.</p>
            )}
          </Step>
        </ol>
      </div>
    </Overlay>
  )
}

function Step({ n, at, title, sub, children }: { n: number; at: number; title: string; sub?: string; children: ReactNode }) {
  return (
    <li className={n < at ? 'done' : n === at ? 'now' : 'next'}>
      <span className="num" aria-hidden>
        {n < at ? <Icon name="check" size={14} stroke={3} /> : n}
      </span>
      <div className="body">
        <div className="head">
          <b>{title}</b>
          {sub && <span className="small muted">{sub}</span>}
        </div>
        {children}
      </div>
    </li>
  )
}

function Line({ k, v, empty }: { k: string; v: string | null; empty: string }) {
  return (
    <p className="small">
      <span className="muted">{k}: </span>
      {v ? typed(v) : <span className="muted">{empty}</span>}
    </p>
  )
}

/** Write a new idea down (optionally filled in by Flow), or change the words of one. */
export function ImproveForm({ f, rec, seed, onClose }: { f: Farm; rec: Improvement | null; seed?: ImproveSeed; onClose: () => void }) {
  const store = useStore()
  const build = (v: Values) => ({
    title: sv(v, 'title'),
    area: sv(v, 'area') as ImproveArea,
    waste: sv(v, 'waste') as ImproveWaste,
    measure: sv(v, 'measure') || null,
    cause: sv(v, 'cause') || null,
    change: sv(v, 'change') || null,
    opened_on: sv(v, 'opened') || f.today,
    who: sv(v, 'who').trim().toUpperCase() || null,
  })
  return (
    <SheetForm
      title={rec ? 'Change the words' : 'New improvement'}
      section={TODAY_SEC}
      today={f.today}
      onClose={onClose}
      initial={{
        title: rec?.title ?? seed?.title ?? '',
        area: rec?.area ?? seed?.area ?? '',
        waste: rec?.waste ?? seed?.waste ?? '',
        measure: rec?.measure ?? seed?.measure ?? '',
        cause: rec?.cause ?? '',
        change: rec?.change ?? '',
        opened: rec?.opened_on ?? f.today,
        who: rec?.who ?? getInitials(),
      }}
      fields={[
        { kind: 'info', key: 'i', label: '', text: () => (rec ? 'Changing the words keeps where it is on the board.' : 'Saving writes it down as an idea. Nothing changes on the farm until you start trying it.') },
        { kind: 'text', key: 'title', label: 'What is wrong, or could be better', placeholder: "e.g. Lion's mane lots wait in incubation past day 21" },
        { kind: 'pick', key: 'area', label: 'Where', options: AREA_OPTS },
        { kind: 'pick', key: 'waste', label: 'What it wastes', options: WASTE_OPTS },
        { kind: 'text', key: 'measure', label: 'How you will know it got better', optional: true, hint: 'With the number now, like "Lots late to move: 3".' },
        { kind: 'note', key: 'cause', label: 'Why it happens', optional: true, hint: 'Ask why more than once: the first answer is rarely the root.' },
        { kind: 'note', key: 'change', label: 'A change to try', optional: true },
        { kind: 'day', key: 'opened', label: 'Written down on' },
        { kind: 'text', key: 'who', label: 'Who', optional: true, upper: true, placeholder: 'Initials' },
      ]}
      check={(v) => (sv(v, 'title').trim().length > TITLE_MAX ? `Keep it to ${TITLE_MAX} letters. Put the rest under "Why it happens".` : null)}
      label={() => (rec ? 'IMPROVEMENT CHANGED' : 'IMPROVEMENT WRITTEN DOWN')}
      save={(v) => (sv(v, 'who').trim() && saveInitials(sv(v, 'who').trim().toUpperCase()), saveImprovement(store, rec?.id ?? null, build(v), f.today))}
      done={() => (rec ? 'Improvement changed.' : 'Written down as an idea, in Today > Improvements.')}
    />
  )
}

/** Start trying an idea. */
function TryForm({ f, rec, onClose }: { f: Farm; rec: Improvement; onClose: () => void }) {
  const store = useStore()
  const checkOf = (v: Values) => addDays(sv(v, 'start') || f.today, Number(sv(v, 'weeks')) || CHECK_AFTER_DAYS)
  return (
    <SheetForm
      title="Start trying it"
      section={TODAY_SEC}
      today={f.today}
      onClose={onClose}
      initial={{ change: rec.change ?? '', start: f.today, weeks: String(CHECK_AFTER_DAYS) }}
      fields={[
        { kind: 'info', key: 'i', label: '', text: () => 'Try one change at a time, so you know what made the difference.' },
        { kind: 'note', key: 'change', label: 'The change you are trying', placeholder: 'e.g. Move lion’s mane on Mondays, before the Tuesday knock fills the racks' },
        { kind: 'day', key: 'start', label: 'Starting on' },
        { kind: 'seg', key: 'weeks', label: 'Check it after', options: WEEK_OPTS },
        { kind: 'info', key: 'when', label: '', text: (v) => `Check on ${dayLong(checkOf(v))}. It shows on Today that day.` },
      ]}
      check={(v) => ((sv(v, 'start') || f.today) < rec.opened_on ? `It was written down on ${dayShort(rec.opened_on)}: start on or after that day.` : null)}
      label={() => 'IMPROVEMENT STARTED'}
      saveWord={() => 'Start trying it'}
      save={(v) => startTrying(store, rec.id, sv(v, 'change'), sv(v, 'start') || f.today, checkOf(v), f.today)}
      done={(v) => `Trying it. Check on ${dayShort(checkOf(v))}.`}
    />
  )
}

/** The check: what was found, then keep, drop or keep trying. */
function CheckForm({ f, rec, onClose }: { f: Farm; rec: Improvement; onClose: () => void }) {
  const store = useStore()
  const nextOf = (v: Values) => addDays(f.today, Number(sv(v, 'weeks')) || CHECK_AFTER_DAYS)
  const since = rec.started_on ? daysBetween(rec.started_on, f.today) : null
  return (
    <SheetForm
      title="Check the change"
      section={TODAY_SEC}
      today={f.today}
      onClose={onClose}
      initial={{ result: rec.result ?? '', decide: 'keep', on: f.today, weeks: String(CHECK_AFTER_DAYS) }}
      fields={[
        { kind: 'info', key: 'i', label: '', text: () => `${typed(rec.change) || 'The change'}: trying since ${dayShort(rec.started_on)}${since !== null ? ` (${since} days)` : ''}.${rec.measure ? ` You said you would know by: ${typed(rec.measure)}.` : ''}` },
        { kind: 'note', key: 'result', label: 'What did you find?', hint: 'Put the number now beside the number before.' },
        {
          kind: 'seg',
          key: 'decide',
          label: 'Decision',
          options: [
            { id: 'keep', label: 'Keep it' },
            { id: 'drop', label: 'Drop it' },
            { id: 'more', label: 'Keep trying' },
          ],
        },
        { kind: 'day', key: 'on', label: 'Decided on', when: (v) => sv(v, 'decide') !== 'more' },
        { kind: 'seg', key: 'weeks', label: 'Check again after', options: WEEK_OPTS, when: (v) => sv(v, 'decide') === 'more' },
        { kind: 'info', key: 'k', label: '', text: (v) => (sv(v, 'decide') === 'keep' ? 'Next, add it as a step on a checklist so it becomes how the job is done.' : sv(v, 'decide') === 'drop' ? 'What you found stays on the record, so nobody tries the same thing blind.' : `Check again on ${dayLong(nextOf(v))}.`) },
      ]}
      label={(v) => (sv(v, 'decide') === 'keep' ? 'IMPROVEMENT KEPT' : sv(v, 'decide') === 'drop' ? 'IMPROVEMENT DROPPED' : 'IMPROVEMENT CHECK MOVED')}
      saveWord={(v) => (sv(v, 'decide') === 'keep' ? 'Keep it' : sv(v, 'decide') === 'drop' ? 'Drop it' : 'Keep trying')}
      save={(v) =>
        sv(v, 'decide') === 'more' ? startTrying(store, rec.id, null, rec.started_on ?? f.today, nextOf(v), f.today, sv(v, 'result') || null) : decideImprovement(store, rec.id, sv(v, 'decide') === 'keep', sv(v, 'result') || null, sv(v, 'on') || f.today, f.today)
      }
      done={(v) => (sv(v, 'decide') === 'keep' ? 'Kept. Add it to a checklist so it becomes the standard.' : sv(v, 'decide') === 'drop' ? 'Dropped. What you found stays on the record.' : `Check moved to ${dayShort(nextOf(v))}.`)}
    />
  )
}
