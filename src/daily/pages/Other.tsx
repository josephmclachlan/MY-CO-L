import { useMemo, useState } from 'react'
import { useApp } from '../../settings/AppContext'
import { useTable, useUndo } from '../../store/StoreContext'
import { EDIT_LOG } from '../../lib/store'
import { tableName, type EditEntry } from '../../lib/history'
import { monthOf, pnlMonth } from '../../lib/money'
import { PLACE_LABEL } from '../../lib/sensors'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { pagesOf, sectionById, type SectionId } from '../nav/dailyMap'
import { Btn, Card, Kpi, crcShort, kgf, dayShort, Empty, Attn, secStyle } from '../ui/kit'
import { Page } from '../ui/page'
import { Icon } from '../ui/icons'
import { useToast } from '../ui/toast'
import { plain } from '../plain'
import { FaceSwitch, GloveSwitch, Lamp } from '../shell/Shell'
import { JobRow, RoomsNow, roomRows } from './parts'
import { reminderHome } from '../data'
import { FORM_STATIONS, NATIVE } from './registry'

// ---------- Today: all reminders ----------

export function Reminders({ f }: { f: Farm }) {
  const g = f.due
  const block = (title: string, list: typeof g.today) =>
    list.length ? (
      <Card title={`${title} (${list.length})`}>
        {list.map((r) => (
          <JobRow key={r.key} r={r} when={r.due ? dayShort(r.due) : 'now'} />
        ))}
      </Card>
    ) : null
  const total = g.overdue.length + g.today.length + g.week.length + g.later.length
  return (
    <Page title="Reminders" sub="Everything due, from every part of the farm.">
      {f.rem.lines.length > 0 && (
        <Card title="Status">
          <div className="d-list">
            {f.rem.lines.map((l, i) => (
              <div key={i} className="d-row">
                <span className="main">
                  <b>{plain(l.label)}</b>
                  <small style={{ color: l.warn ? 'var(--d-soon)' : undefined }}>{plain(l.value)}</small>
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
      {block('Late', g.overdue)}
      {block('Today', g.today)}
      {block('This week', g.week)}
      {block('Later', g.later)}
      {!total && <Empty text="Nothing due. Reminders show here as lots, cultures, upkeep and dates come due." />}
    </Page>
  )
}

// ---------- Farm: climate ----------

export function Climate({ f }: { f: Farm }) {
  const nav = useNav()
  const rows = roomRows(f.sens.board)
  const alarms = f.sens.alarms.filter((a) => !a.acked)
  return (
    <Page title="Climate" sub="Each room's temperature and humidity against its band. Graphs and the hand log are in the Terminal for now." actions={<Btn kind="outline" onClick={() => nav.toTerminal('life')}>Graphs and hand log</Btn>}>
      {alarms.map((a) => (
        <Attn key={a.key} alarm kind="Alarm" what={plain(a.text)} detail={a.place ? plain(PLACE_LABEL[a.place]) : undefined} />
      ))}
      {rows.length ? (
        <div className="d-grid cards">
          {f.sens.board
            .filter((p) => p.last !== null)
            .map((p) => {
              const t = p.measures.find((m) => m.measure === 'temp')
              const h = p.measures.find((m) => m.measure === 'rh')
              return (
                <Card key={p.place} title={plain(PLACE_LABEL[p.place])} right={<span className="d-chip" style={p.alarm ? { background: 'var(--d-alarm-tint)', color: 'var(--d-alarm)' } : p.out ? { background: 'var(--d-soon-tint)', color: 'var(--d-soon)' } : { background: 'var(--d-good-tint)', color: 'var(--d-good)' }}>{p.alarm ? 'Alarm' : p.out ? 'Out of range' : 'In range'}</span>}>
                  <div style={{ display: 'flex', gap: 24 }}>
                    <div>
                      <b className="num" style={{ fontSize: 28 }}>{t?.value === null || t?.value === undefined ? '-' : `${t.value.toFixed(1)}°`}</b>
                      <div className="small muted">{t?.band ? `Band ${t.band.lo ?? '-'} to ${t.band.hi ?? '-'} °C` : 'Temperature'}</div>
                    </div>
                    <div>
                      <b className="num" style={{ fontSize: 28 }}>{h?.value === null || h?.value === undefined ? '-' : `${Math.round(h.value)}%`}</b>
                      <div className="small muted">Humidity</div>
                    </div>
                  </div>
                  {p.last && <p className="small muted" style={{ marginTop: 8 }}>Last reading {new Date(p.last).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>}
                </Card>
              )
            })}
        </div>
      ) : (
        <Card>
          <RoomsNow board={f.sens.board} />
        </Card>
      )}
    </Page>
  )
}

// ---------- Settings ----------

export function Tuning() {
  const { settings } = useApp()
  const [who] = useState(() => {
    try {
      return localStorage.getItem('mycol.initials.v1') ?? ''
    } catch {
      return ''
    }
  })
  return (
    <Page title="Look and language" sub="These settings are for this device. Both versions share the same records.">
      <Card title="Version">
        <p className="small muted" style={{ marginBottom: 10 }}>
          Daily is this plain version. Terminal is the green-screen version. Switching keeps your place.
        </p>
        <FaceSwitch />
      </Card>
      <Card title="Gloves">
        <p className="small muted" style={{ marginBottom: 10 }}>Bigger buttons for working with gloves on. The Terminal's GLOVE setting is the same switch.</p>
        <GloveSwitch />
      </Card>
      <Card title="Language">
        <p className="small muted">English. Spanish is switched off across the whole app until a native speaker has checked it.{settings.lang ? '' : ''}</p>
      </Card>
      <Card title="Who uses this device">
        <p className="small muted">{who ? `Harvests and lots are signed ${who}. Change it on any harvest form.` : 'Not set yet. The first harvest or lot form asks for your initials.'}</p>
      </Card>
      <Card title="Saving">
        <Lamp />
      </Card>
    </Page>
  )
}

export function History() {
  const log = useTable<EditEntry>(EDIT_LOG)
  const { list, undo } = useUndo()
  const toast = useToast()
  const groups = useMemo(() => {
    const m = new Map<string, EditEntry[]>()
    for (const e of [...log].sort((a, b) => b.at.localeCompare(a.at))) {
      const k = e.action_id || e.id
      if (!m.has(k)) m.set(k, [])
      m.get(k)!.push(e)
      if (m.size > 80) break
    }
    return [...m.values()]
  }, [log])
  const top = list[0]
  return (
    <Page
      title="Edit history"
      sub="Every change, newest first, from both versions."
      actions={
        top ? (
          <Btn
            kind="outline"
            onClick={async () => {
              const l = await undo()
              if (l) toast.note(`Undone: ${plain(l)}`)
            }}
          >
            <Icon name="undo" size={18} /> Undo {plain(top.label)}
          </Btn>
        ) : undefined
      }
    >
      {groups.length ? (
        <Card flush>
          <div className="d-list">
            {groups.map((g) => {
              const e = g[0]
              const tables = [...new Set(g.map((x) => tableName(x.table_name, g.filter((y) => y.table_name === x.table_name).length)))]
              return (
                <div key={e.action_id || e.id} className="d-row" style={{ padding: '10px 16px' }}>
                  <span className="main">
                    <b>{plain(e.label) || plain(tables.join(', '))}</b>
                    <small>
                      {new Date(e.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {e.who} · {plain(tables.join(', '))}
                      {e.via !== 'edit' ? ` · ${e.via}` : ''}
                    </small>
                  </span>
                </div>
              )
            })}
          </div>
        </Card>
      ) : (
        <Empty text="No changes yet." />
      )}
    </Page>
  )
}

// ---------- section landing pages ----------

function sectionNumbers(id: SectionId, f: Farm): { label: string; value: string; sentence?: string; page?: string }[] {
  const last = (a: { kg?: number; crc?: number }[], k: 'kg' | 'crc') => (a.length ? (a[a.length - 1][k] ?? 0) : 0)
  switch (id) {
    case 'grow': {
      const exp = f.rows.filter((r) => r.harvestOn && r.harvestOn <= f.today).reduce((n, r) => n + Math.max(0, (r.expKg ?? 0) - r.gotKg), 0)
      return [
        { label: 'Blocks incubating', value: String(f.pipe.incubating), page: 'lots' },
        { label: 'Blocks fruiting', value: String(f.pipe.fruiting), page: 'lots' },
        { label: 'Still to pick', value: kgf(exp, 0), sentence: 'From lots past their first pick day (Catawba figures).', page: 'harvest' },
        { label: 'Blocks lost, 90 days', value: String(f.pipe.lost), sentence: f.pipe.lostPct === null ? undefined : `${f.pipe.lostPct.toFixed(1)}% of blocks started.` },
      ]
    }
    case 'stock':
      return [
        { label: 'Fresh on hand', value: kgf(f.cold.onHand), page: 'cold' },
        { label: 'Oldest pick', value: f.cold.oldest === null ? '-' : `${f.cold.oldest} days`, page: 'cold' },
        { label: 'Went past shelf life', value: kgf(f.cold.stale), sentence: 'Last 30 days.' },
      ]
    case 'sell':
      return [
        { label: 'Sold this week', value: crcShort(last(f.salesWeeks, 'crc')), sentence: 'Before IVA.', page: 'saleslog' },
        { label: 'Owed to you', value: crcShort(f.money.owed.total), sentence: `${f.money.owed.buyers.length} buyers.`, page: 'owed' },
      ]
    case 'money': {
      const p = pnlMonth(monthOf(f.today), f.money.pnl, f.money.bud, f.money.sales)
      return [
        { label: 'Sales this month', value: crcShort(p.revenue), sentence: 'Before IVA.', page: 'pnl' },
        { label: 'Costs this month', value: crcShort(p.cost), page: 'pnl' },
        { label: 'Profit this month', value: crcShort(p.profit), sentence: 'Before income tax.', page: 'pnl' },
        { label: 'Owed to you', value: crcShort(f.money.owed.total), page: 'owed' },
      ]
    }
    case 'farm': {
      const rows = roomRows(f.sens.board)
      return [
        { label: 'Rooms in range', value: rows.length ? `${rows.filter((r) => !r.alarm && !r.warn).length} of ${rows.length}` : '-', page: 'life' },
        { label: 'Alarms', value: String(f.sens.alarms.filter((a) => !a.acked).length), page: 'life' },
        { label: 'Power', value: f.sens.openCut ? 'Cut' : 'On', page: 'cuts' },
      ]
    }
    default:
      return []
  }
}

export function Landing({ id, f }: { id: SectionId; f: Farm }) {
  const nav = useNav()
  const s = sectionById(id)
  const pages = pagesOf(id)
  const due = [...f.due.overdue, ...f.due.today].filter((r) => reminderHome(r).section === id)
  const nums = sectionNumbers(id, f)
  let grp: string | undefined
  return (
    <div style={secStyle(s)}>
      <Page title={s.name} sub={s.sub} eyebrow={s.id === 'settings' ? 'Settings' : 'Section'} back={null}>
        {due.length > 0 && (
          <Card title="Needs you">
            {due.map((r) => (
              <JobRow key={r.key} r={r} when={r.due ? dayShort(r.due) : 'now'} />
            ))}
          </Card>
        )}
        {due.length === 0 && id !== 'library' && id !== 'settings' && <p className="small muted">Nothing waiting in {s.name.toLowerCase()} today.</p>}
        {nums.length > 0 && (
          <div className="d-grid kpi">
            {nums.map((n, i) => (
              <Kpi key={n.label} label={n.label} value={n.value} sentence={n.sentence} color={s.color} onClick={n.page ? () => nav.go(n.page!) : undefined} delay={i * 50} />
            ))}
          </div>
        )}
        <div className="d-grid cards">
          {pages.map((p) => {
            const head = p.group && p.group !== grp ? (grp = p.group) : null
            return (
              <div key={p.station} style={{ display: 'contents' }}>
                {head && <h2 style={{ gridColumn: '1 / -1', fontSize: 16, marginTop: 6 }}>{head}</h2>}
                <button type="button" className="d-pagecard" onClick={() => nav.go(p.station)}>
                  <span className="t">
                    <b>{p.title}</b>
                    {!NATIVE[p.station] && !FORM_STATIONS.has(p.station) && <Icon name="terminal" size={16} label="Opens in the Terminal" />}
                  </span>
                  <small>{p.about}</small>
                </button>
              </div>
            )
          })}
        </div>
      </Page>
    </div>
  )
}
