import { useMemo, useState } from 'react'
import { ROOMS } from '../../data/rooms'
import type { BoardRow } from '../../lib/mission'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { Btn, Card, FilterChips, SpeciesBadge, Tabs, dayShort, kgf, usePhone, Empty } from '../ui/kit'
import { ChangeMany, FillCart, LotAssumptions, ScanLabel } from './LotsTools'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { ChartTools, MiniTable, StackChart } from '../ui/charts'
import { weeklyHarvest } from '../../lib/records'
import { speciesLook, bySpeciesOrder } from '../species'
import { plain } from '../plain'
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

type LotTab = 'board' | 'many' | 'cart' | 'scan' | 'guesses'

export function Lots({ f }: { f: Farm }) {
  const nav = useNav()
  const phone = usePhone()
  const intent = useIntent()
  const [room, setRoom] = useState('all')
  const [cart, setCart] = useState<string | null>(intent?.startsWith('cart:') ? intent.slice(5) : null)
  const [tab, setTab] = useState<LotTab>(intent === 'tab:many' ? 'many' : intent === 'tab:cart' ? 'cart' : intent === 'tab:scan' ? 'scan' : 'board')
  const onCart = cart ? f.rows.filter((r) => (r.lot.cart ?? '').toUpperCase() === cart) : []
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
  const shown = phone && room !== 'all' ? [room] : all
  return (
    <Page title="Lots" sub={f.rows.length ? `${f.rows.length} live lots, ${f.pipe.incubating} blocks incubating and ${f.pipe.fruiting} fruiting. Tap a lot to move it or log a pick.` : 'Every live block lot, by room.'} actions={actions}>
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'board', label: 'Board' },
          { id: 'many', label: 'Change many' },
          { id: 'cart', label: 'Fill a cart' },
          { id: 'scan', label: 'Scan' },
          { id: 'guesses', label: 'Assumptions' },
        ]}
      />
      {tab === 'many' && <ChangeMany f={f} />}
      {tab === 'cart' && <FillCart f={f} />}
      {tab === 'scan' && <ScanLabel f={f} onCart={(c) => (setCart(c), setTab('board'))} />}
      {tab === 'guesses' && <LotAssumptions />}
      {tab === 'board' && !f.rows.length && <Empty text="No live lots. A lot appears here as soon as blocks are inoculated." action="New block lot" onAction={() => nav.open('newlot')} />}
      {tab === 'board' && f.rows.length > 0 && (
        <>
      {cart && (
        <Card title={`Cart ${cart}`} right={<Btn kind="quiet" sm onClick={() => setCart(null)}>Close</Btn>}>
          <div style={{ display: 'grid', gap: 8 }}>
            {onCart.map((r) => (
              <LotCard key={r.lot.id} r={r} />
            ))}
            {!onCart.length && <p className="small muted">No live lots on this cart. Set a lot's cart from Move a lot.</p>}
          </div>
        </Card>
      )}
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
        </>
      )}
    </Page>
  )
}

export function Harvests({ f }: { f: Farm }) {
  const nav = useNav()
  const lotById = useMemo(() => new Map(f.rec.lots.map((l) => [l.id, l])), [f.rec.lots])
  const rows = useMemo(() => [...f.rec.harvests].sort((a, b) => b.harvested_on.localeCompare(a.harvested_on)), [f.rec.harvests])
  const [table, setTable] = useState(false)
  const sheet = useMemo(() => weeklyHarvest(f.rec.harvests, f.rec.lots, f.today, 12), [f.rec.harvests, f.rec.lots, f.today])
  const kinds = useMemo(() => [...sheet.rows].sort((a, b) => bySpeciesOrder(a.species, b.species)), [sheet])
  const stacks = sheet.weeks.map((w, i) => {
    const parts = kinds.filter((x) => x.byWeek[i] > 0).map((x) => ({ key: x.species, value: Math.round(x.byWeek[i] * 10) / 10, color: speciesLook(x.species).color, name: speciesLook(x.species).name }))
    return { key: w.week, label: dayShort(w.monday), parts, read: `Week of ${dayShort(w.monday)}: ${parts.map((p) => `${p.name} ${p.value} kg`).join(', ') || 'nothing'}` }
  })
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
      <Card title="Kilos picked by week and species, last 12 weeks" right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'weekly-harvest', rows: [['Species', ...sheet.weeks.map((w) => w.monday), 'Total', 'Average 4 weeks'], ...kinds.map((x) => [speciesLook(x.species).name, ...x.byWeek.map((v) => Math.round(v * 100) / 100), Math.round(x.total * 100) / 100, Math.round(x.avg4 * 100) / 100])] }} />}>
        {table ? (
          <MiniTable head={['Species', 'Kilos', 'Average a week (4 wk)']} rows={[...kinds.map((x) => [speciesLook(x.species).name, kgf(x.total), kgf(x.avg4)]), ['All', kgf(sheet.grand), kgf(sheet.avg4)]]} />
        ) : (
          <StackChart stacks={stacks} label="Kilos picked by week and species" />
        )}
        <p className="small muted">The same shape as Catawba's weekly harvest table. The 4-week average counts empty weeks as nothing picked.</p>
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
