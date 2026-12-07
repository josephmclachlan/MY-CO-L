import { useMemo, useState } from 'react'
import { ROOMS } from '../../data/rooms'
import type { BoardRow } from '../../lib/mission'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { Btn, Card, FilterChips, SpeciesBadge, dayShort, kgf, usePhone, Empty } from '../ui/kit'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { StackChart } from '../ui/charts'
import { speciesLook, bySpeciesOrder } from '../species'
import { plain } from '../plain'
import { addDays } from '../../lib/ledger'
import type { Harvest } from '../../lib/ledger'

// Grow: the lots board by room, and every harvest.

function stageOf(r: BoardRow): number {
  if (r.lot.status === 'incubating') return r.move === 'WAIT' ? 1 : 2
  if (r.flushesDone === 0) return 3
  return r.flushesDone >= 2 ? 5 : 4
}
function flagOf(r: BoardRow): { text: string; tone: 'alarm' | 'soon' | 'good' | null } {
  if (r.move === 'LATE') return { text: 'Move: late', tone: 'alarm' }
  if (r.move === 'DUE') return { text: 'Move now', tone: 'soon' }
  if (r.harvestFlag === 'LATE') return { text: 'Pick: late', tone: 'alarm' }
  if (r.harvestFlag === 'DUE') return { text: 'Pick today', tone: 'good' }
  if (r.harvestFlag === 'PICKING') return { text: `Picking, flush ${r.flushesDone}`, tone: 'good' }
  return { text: r.lot.status === 'incubating' ? `Move from ${dayShort(r.moveOn)}` : r.harvestOn ? `First pick ${dayShort(r.harvestOn)}` : 'Fruiting', tone: null }
}
const TONE = { alarm: ['var(--d-alarm-tint)', 'var(--d-alarm)'], soon: ['var(--d-soon-tint)', 'var(--d-soon)'], good: ['var(--d-good-tint)', 'var(--d-good)'] }

function LotCard({ r }: { r: BoardRow }) {
  const nav = useNav()
  const fl = flagOf(r)
  const st = stageOf(r)
  return (
    <button type="button" className="d-lot" onClick={() => nav.open({ kind: 'move', lotId: r.lot.id })} aria-label={`${r.lot.lot_code}, ${fl.text}. Open to move or log a pick.`}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <SpeciesBadge species={r.lot.species_key} text={r.lot.lot_code} />
        <span className="small muted" style={{ flex: 1 }}>
          {r.blocks} blocks · day {r.days}
        </span>
        {fl.tone ? <span className="d-chip" style={{ background: TONE[fl.tone][0], color: TONE[fl.tone][1] }}>{fl.text}</span> : <span className="small muted">{fl.text}</span>}
      </div>
      <div className="d-stage" aria-label={`Stage ${st} of 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <i key={i} className={i <= st ? 'on' : ''} />
        ))}
      </div>
      {r.gotKg > 0 && (
        <span className="small muted">
          {kgf(r.gotKg)} picked{r.expKg ? ` of about ${kgf(r.expKg)}` : ''}
        </span>
      )}
    </button>
  )
}

export function Lots({ f }: { f: Farm }) {
  const nav = useNav()
  const phone = usePhone()
  const [room, setRoom] = useState('all')
  const rooms = ['incubation', 'fruiting']
  const roomOf = (r: BoardRow) => r.lot.room ?? (r.lot.status === 'fruiting' ? 'fruiting' : 'incubation')
  const others = [...new Set(f.rows.map(roomOf))].filter((x) => !rooms.includes(x))
  const all = [...rooms, ...others]
  const name = (id: string) => plain(ROOMS.find((x) => x.id === id)?.name ?? id)
  const cap = (id: string) => (id === 'incubation' ? f.rec.practice.roomIncBlocks : id === 'fruiting' ? f.rec.practice.roomFruitBlocks : 0)
  const actions = (
    <>
      <Btn kind="outline" onClick={() => nav.open('move')}>
        Move a lot
      </Btn>
      <Btn kind="primary" onClick={() => nav.open('harvest')}>
        Log harvest
      </Btn>
    </>
  )
  if (!f.rows.length)
    return (
      <Page title="Lots" sub="Every live block lot, by room." actions={actions}>
        <Empty text="No live lots. A lot appears here as soon as blocks are inoculated." action="New block lot" onAction={() => nav.open('newlot')} />
      </Page>
    )
  const shown = phone && room !== 'all' ? [room] : all
  return (
    <Page title="Lots" sub={`${f.rows.length} live lots, ${f.pipe.incubating} blocks incubating and ${f.pipe.fruiting} fruiting. Tap a lot to move it or log a pick.`} actions={actions}>
      {phone && <FilterChips label="Room" value={room} onPick={setRoom} options={[{ id: 'all', label: 'All rooms' }, ...all.map((r) => ({ id: r, label: name(r) }))]} />}
      <div className="d-rooms">
        {shown.map((rm) => {
          const list = f.rows.filter((r) => roomOf(r) === rm)
          const used = list.reduce((n, r) => n + r.blocks, 0)
          const c = cap(rm)
          return (
            <Card key={rm} title={name(rm)} right={<span className="small muted">{c > 0 ? `${used} of ${c} spaces` : `${used} blocks`}</span>}>
              {c > 0 && (
                <div style={{ height: 6, borderRadius: 6, background: 'var(--d-sunken)', overflow: 'hidden', marginBottom: 12 }}>
                  <i style={{ display: 'block', height: 6, width: `${Math.min(100, (used / c) * 100)}%`, background: used > c ? 'var(--d-alarm)' : 'var(--d-sec)' }} />
                </div>
              )}
              <div style={{ display: 'grid', gap: 8 }}>
                {list.map((r) => (
                  <LotCard key={r.lot.id} r={r} />
                ))}
                {!list.length && <p className="small muted">Empty.</p>}
              </div>
            </Card>
          )
        })}
      </div>
    </Page>
  )
}

export function Harvests({ f }: { f: Farm }) {
  const nav = useNav()
  const lotById = useMemo(() => new Map(f.rec.lots.map((l) => [l.id, l])), [f.rec.lots])
  const rows = useMemo(() => [...f.rec.harvests].sort((a, b) => b.harvested_on.localeCompare(a.harvested_on)), [f.rec.harvests])
  const stacks = useMemo(() => {
    return f.kgWeeks.slice(-12).map((w) => {
      const end = addDays(w.week, 6)
      const m = new Map<string, number>()
      for (const h of f.rec.harvests) {
        if (h.harvested_on < w.week || h.harvested_on > end) continue
        const sp = lotById.get(h.block_lot_id)?.species_key ?? 'other'
        m.set(sp, (m.get(sp) ?? 0) + Number(h.kg))
      }
      const parts = [...m.entries()].sort((a, b) => bySpeciesOrder(a[0], b[0])).map(([k, v]) => ({ key: k, value: Math.round(v * 10) / 10, color: speciesLook(k).color, name: speciesLook(k).name }))
      return { key: w.week, label: dayShort(w.week), parts, read: `Week of ${dayShort(w.week)}: ${parts.map((p) => `${p.name} ${p.value} kg`).join(', ') || 'nothing'}` }
    })
  }, [f.kgWeeks, f.rec.harvests, lotById])
  const lot = (h: Harvest) => lotById.get(h.block_lot_id)
  return (
    <Page
      title="Harvests"
      sub="Every pick, by lot and flush."
      actions={
        <Btn kind="primary" onClick={() => nav.open('harvest')}>
          Log harvest
        </Btn>
      }
    >
      <Card title="Kilos picked by week and species, last 12 weeks">
        <StackChart stacks={stacks} label="Kilos picked by week and species" />
      </Card>
      <RecordTable
        rows={rows}
        rowKey={(h) => h.id}
        csv="harvests"
        title={(h) => `${lot(h)?.lot_code ?? '?'} · ${kgf(Number(h.kg), 2)}`}
        lead={(h) => <SpeciesBadge species={lot(h)?.species_key} />}
        empty={<Empty text="No picks logged yet." action="Log harvest" onAction={() => nav.open('harvest')} />}
        cols={[
          { key: 'day', label: 'Picked', cell: (h) => dayShort(h.harvested_on), val: (h) => h.harvested_on },
          { key: 'lot', label: 'Lot', cell: (h) => lot(h)?.lot_code ?? '?', val: (h) => lot(h)?.lot_code ?? '' },
          { key: 'sp', label: 'Species', cell: (h) => speciesLook(lot(h)?.species_key).name, val: (h) => speciesLook(lot(h)?.species_key).name },
          { key: 'flush', label: 'Flush', cell: (h) => h.flush, val: (h) => h.flush, right: true },
          { key: 'kg', label: 'Kilos', cell: (h) => kgf(Number(h.kg), 2), val: (h) => Number(h.kg), right: true },
          { key: 'grade', label: 'Grade', cell: (h) => (h.grade === 'SECONDS' ? 'Seconds' : h.grade ?? 'A'), val: (h) => h.grade ?? 'A' },
          { key: 'who', label: 'By', cell: (h) => h.initials ?? '-', val: (h) => h.initials ?? '' },
        ]}
      />
    </Page>
  )
}
