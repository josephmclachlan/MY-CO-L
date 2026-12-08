import { useMemo, useState } from 'react'
import { useCargo, type CargoRow } from '../../store/useCargo'
import { useStore } from '../../store/StoreContext'
import { useRates } from '../../store/useRates'
import { billFor, fmtQty, fmtWeeks, meterShape, priceHistory, type Item, type Move } from '../../lib/cargo'
import { addPrice, newItem, newMove, receive, removeItem, seedStarter, setCount, undoRun } from '../../lib/cargoActions'
import { CATEGORIES } from '../../data/cargo'
import { ROOMS } from '../../data/rooms'
import { deleteStockMove, isTransfer, itemRooms, roomName } from '../../lib/roomMoves'
import { WASTE_ROUTES, wasteSummary, wasteWeeks, type WasteRoute } from '../../lib/money'
import { addWaste, deleteWaste } from '../../lib/moneyActions'
import { salePrice } from '../../lib/rates'
import { parseLots } from '../../lib/trade'
import { FRESH_SPECIES } from '../../data/ledger'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { ListPicker, Btn, Card, FilterChips, Kpi, Overlay, SpeciesBadge, crc, dayShort, kgf, numOf, Empty, secStyle } from '../ui/kit'
import { MiniTable, StackChart } from '../ui/charts'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { SheetForm, type FieldSpec, type Values } from '../ui/form'
import { useSave } from '../forms/frame'
import { speciesLook } from '../species'
import { plain } from '../plain'

const STOCK = sectionById('stock')
const str = (v: Values, k: string) => (typeof v[k] === 'string' ? (v[k] as string) : '')
const numv = (v: Values, k: string) => numOf(str(v, k))

// ---------- Supplies ----------

const STATE_WORD: Record<string, string> = { OK: 'Enough', LOW: 'Reorder', OUT: 'Out', 'NO COUNT': 'Not counted' }
const stateStyle = (s: string) => (s === 'OUT' ? { background: 'var(--d-alarm-tint)', color: 'var(--d-alarm)' } : s === 'LOW' ? { background: 'var(--d-soon-tint)', color: 'var(--d-soon)' } : s === 'OK' ? { background: 'var(--d-good-tint)', color: 'var(--d-good)' } : { background: 'var(--d-sunken)', color: 'var(--d-muted)' })

/** The level bar: how full against three times the reorder point, with a tick at the reorder point. */
function Meter({ r }: { r: CargoRow }) {
  const m = meterShape(r.item, r.onHand, r.use)
  const tone = r.state === 'OUT' ? 'var(--d-alarm)' : r.state === 'LOW' ? 'var(--d-soon)' : 'var(--d-sec)'
  return (
    <span aria-hidden style={{ position: 'relative', display: 'block', height: 8, borderRadius: 8, background: 'var(--d-sunken)', minWidth: 90 }}>
      <i style={{ position: 'absolute', inset: 0, width: `${m.frac * 100}%`, borderRadius: 8, background: tone }} />
      {m.mark !== null && <i style={{ position: 'absolute', top: -3, bottom: -3, left: `${m.mark * 100}%`, width: 2, background: 'var(--d-ink)' }} />}
    </span>
  )
}

type ItemAct = 'receive' | 'use' | 'count' | 'price' | 'about'

function ItemSheet({ r, moves, f, onClose, start = null }: { r: CargoRow; moves: Move[]; f: Farm; onClose: () => void; start?: ItemAct | null }) {
  const nav = useNav()
  const { prices } = useCargo()
  const store = useStore()
  const s = useSave()
  const [act, setAct] = useState<ItemAct | null>(start)
  const [bill, setBill] = useState<ReturnType<typeof billFor>>(null)
  const { item } = r
  const unit = item.unit
  const hist = priceHistory(item.id, prices)
  const mine = moves.filter((m) => m.item_id === item.id).sort((a, b) => b.moved_at.localeCompare(a.moved_at))
  const planned = !!r.plan

  const forms: Record<ItemAct, { title: string; fields: FieldSpec[]; initial: Values; label: (v: Values) => string; save: (v: Values) => Promise<unknown>; done: (v: Values) => string; word: (v: Values) => string }> = {
    receive: {
      title: `Delivery of ${item.name.toLowerCase()}`,
      fields: [
        { key: 'qty', label: `How many came in (${unit})`, kind: 'number', unit, step: 1 },
        { key: 'price', label: `Price per ${unit}`, kind: 'number', money: true, decimal: false, step: 100, optional: true, hint: r.last ? `Last price ${crc(r.last.price_crc)}. Leave empty to keep it.` : 'In colones, as on the bill.' },
        { key: 'supplier', label: 'Supplier', kind: 'text', optional: true, placeholder: item.supplier ?? '' },
        { key: 'batch', label: 'Batch or lot number on the sack or box', kind: 'text', optional: true, hint: 'If a lot of bags or grain turns out bad, this finds every delivery from it.' },
      ],
      initial: { qty: '', price: '', supplier: '', batch: '' },
      label: (v) => `RECEIVED ${fmtQty(numv(v, 'qty') ?? 0)} ${unit.toUpperCase()}`,
      save: async (v) => {
        const q = numv(v, 'qty')
        if (q === null || q <= 0) throw new Error('ENTER HOW MANY CAME IN.')
        const p = numv(v, 'price')
        await receive(store, item.id, q, p, str(v, 'supplier').trim() || item.supplier, null, str(v, 'batch'))
        setBill(billFor(item, q, p ?? (r.last ? Number(r.last.price_crc) : null), str(v, 'supplier'), str(v, 'batch')))
      },
      done: (v) => `${fmtQty(numv(v, 'qty') ?? 0)} ${unit} of ${item.name.toLowerCase()} received.`,
      word: (v) => `Book ${fmtQty(numv(v, 'qty') ?? 0)} ${unit}`,
    },
    use: {
      title: `Use of ${item.name.toLowerCase()}`,
      fields: [{ key: 'qty', label: `How many were used (${unit})`, kind: 'number', unit, step: 1 }],
      initial: { qty: '' },
      label: (v) => `USED ${fmtQty(numv(v, 'qty') ?? 0)} ${unit.toUpperCase()}`,
      save: async (v) => {
        const q = numv(v, 'qty')
        if (q === null || q <= 0) throw new Error('ENTER HOW MANY WERE USED.')
        await store.put('stock_moves', newMove(item.id, -q, 'use'))
      },
      done: (v) => `${fmtQty(numv(v, 'qty') ?? 0)} ${unit} of ${item.name.toLowerCase()} used.`,
      word: (v) => `Book use of ${fmtQty(numv(v, 'qty') ?? 0)} ${unit}`,
    },
    count: {
      title: `Count ${item.name.toLowerCase()}`,
      fields: [{ key: 'qty', label: `What is on the shelf (${unit})`, kind: 'number', unit, step: 1, hint: r.counted ? `The app thinks ${fmtQty(r.onHand)} ${unit}.` : 'First count for this item.' }],
      initial: { qty: '' },
      label: (v) => `COUNT SET TO ${fmtQty(numv(v, 'qty') ?? 0)} ${unit.toUpperCase()}`,
      save: async (v) => {
        const q = numv(v, 'qty')
        if (q === null || q < 0) throw new Error('ENTER THE COUNT YOU SEE ON THE SHELF.')
        await setCount(store, item.id, r.onHand, q)
      },
      done: (v) => `${item.name} count set to ${fmtQty(numv(v, 'qty') ?? 0)} ${unit}.`,
      word: () => 'Save the count',
    },
    price: {
      title: `Price of ${item.name.toLowerCase()}`,
      fields: [
        { key: 'price', label: `Price per ${unit}`, kind: 'number', money: true, decimal: false, step: 100 },
        { key: 'supplier', label: 'Supplier', kind: 'text', optional: true, placeholder: item.supplier ?? '' },
      ],
      initial: { price: '', supplier: '' },
      label: () => 'PRICE LOGGED',
      save: async (v) => {
        const p = numv(v, 'price')
        if (p === null || p < 0) throw new Error(`ENTER A PRICE PER ${unit.toUpperCase()}.`)
        await addPrice(store, item.id, p, str(v, 'supplier').trim() || item.supplier)
      },
      done: (v) => `Price of ${item.name.toLowerCase()} logged: ${crc(numv(v, 'price'))} per ${unit}.`,
      word: () => 'Save the price',
    },
    about: {
      title: `About ${item.name.toLowerCase()}`,
      fields: [
        { key: 'name', label: 'Name', kind: 'text' },
        ...(planned ? [] : [{ key: 'unit', label: 'Unit', kind: 'text' as const, hint: 'kg, bags, boxes' }]),
        { key: 'reorder', label: `Reorder when it falls to (${unit})`, kind: 'number', unit, optional: true, hint: 'The item shows as Reorder at or under this.' },
        { key: 'lead', label: 'Days a delivery takes', kind: 'number', decimal: false, unit: 'days', optional: true },
        { key: 'use', label: `Used a week (${unit})`, kind: 'number', unit, optional: true, hint: r.plan ? 'Empty = worked out from the run plan.' : 'Empty = worked out from past use.' },
        { key: 'supplier', label: 'Supplier', kind: 'text', optional: true },
        { key: 'backup', label: 'Backup supplier, if the first fails', kind: 'text', optional: true },
        { key: 'room', label: 'Room it is kept in (deliveries and uses land here)', kind: 'pick', optional: true, options: [{ id: 'none', label: 'None' }, ...ROOMS.map((x) => ({ id: x.id as string, label: plain(x.name) }))] },
        { key: 'category', label: 'Category', kind: 'pick', optional: true, options: [...CATEGORIES.map((c) => ({ id: c as string, label: plain(c) })), { id: 'OTHER', label: 'Other' }] },
        { key: 'notes', label: 'Notes', kind: 'note', optional: true },
      ],
      initial: { name: item.name, unit: item.unit, reorder: item.reorder_point === null ? '' : String(item.reorder_point), lead: item.lead_time_days === null ? '' : String(item.lead_time_days), use: item.use_per_week === null ? '' : String(item.use_per_week), supplier: item.supplier ?? '', backup: item.backup_supplier ?? '', room: item.room ?? 'none', category: item.category ?? 'OTHER', notes: item.notes ?? '' },
      label: () => `${item.name.toUpperCase()} SAVED`,
      save: async (v) => {
        const lead = numv(v, 'lead')
        const next: Item = { ...item, name: str(v, 'name').trim() || item.name, unit: planned ? item.unit : str(v, 'unit').trim() || item.unit, reorder_point: numv(v, 'reorder'), lead_time_days: lead === null ? null : Math.round(lead), use_per_week: numv(v, 'use'), supplier: str(v, 'supplier').trim() || null, backup_supplier: str(v, 'backup').trim() || null, room: (str(v, 'room') === 'none' || !str(v, 'room') ? null : str(v, 'room')) as Item['room'], category: str(v, 'category') === 'OTHER' || !str(v, 'category') ? null : str(v, 'category'), notes: str(v, 'notes').trim() || null }
        await store.put('items', next)
      },
      done: () => `${item.name} saved.`,
      word: () => 'Save',
    },
  }
  const cur = act ? forms[act] : null
  return (
    <div style={secStyle(STOCK)}>
      <Overlay title={item.name} onClose={onClose}>
        <div style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
              <b className="num" style={{ fontSize: 28 }}>{r.counted ? `${fmtQty(r.onHand)} ${unit}` : 'Not counted'}</b>
              <span className="d-chip" style={stateStyle(r.state)}>{STATE_WORD[r.state]}</span>
            </div>
            <Meter r={r} />
            <p className="small muted">
              {r.use ? `Uses ${fmtQty(r.use.perWeek)} ${unit} a week (${r.use.source === 'PLAN' ? 'from the run plan' : r.use.source === 'MANUAL' ? 'typed by you' : 'from past use'}).` : 'No weekly use yet.'}
              {r.weeks !== null ? ` About ${fmtWeeks(r.weeks)} weeks left.` : ''}
              {item.lead_time_days !== null ? ` A delivery takes ${item.lead_time_days} days.` : ''}
              {item.reorder_point !== null ? ` Reorder at ${fmtQty(item.reorder_point)} ${unit}.` : ' No reorder point set.'}
            </p>
            {r.counted && itemRooms(item, moves).length > 0 && (
              <p className="small muted" data-testid="stock-rooms">
                Where it sits: {itemRooms(item, moves).map((p) => `${fmtQty(p.qty)} ${unit} in ${p.room === 'outside' ? 'outside' : plain(roomName(p.room)).toLowerCase()}${p.room === (item.room ?? 'none') ? ' (its room)' : ''}`).join(', ')}. Move it between rooms on Farm, Rooms plan.
              </p>
            )}
            {r.plan && <p className="small muted">How the weekly use is worked out: {plain(r.plan.basis)}.</p>}
            {item.notes && <p className="small muted">Note: {plain(item.notes)}</p>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
            <Btn kind="primary" onClick={() => setAct('receive')}>Delivery in</Btn>
            <Btn kind="outline" onClick={() => setAct('use')}>Record use</Btn>
            <Btn kind="outline" onClick={() => setAct('count')}>Count the shelf</Btn>
            <Btn kind="outline" onClick={() => setAct('price')}>Price only</Btn>
          </div>
          {bill && (
            <div className="d-attn">
              <span className="body">
                <span className="what">Stock is updated. The cost goes in the books when you type the supplier's bill.</span>
                <span className="small muted">{crc(bill.amount)} on {plain(bill.line.replace('_', ' '))}.</span>
              </span>
              <Btn sm kind="outline" onClick={() => (onClose(), nav.open({ kind: 'spend', bill }))}>
                Type the bill now
              </Btn>
            </div>
          )}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 6 }}>
              <h3 style={{ fontSize: 16, flex: 1 }}>Price history, per {unit}</h3>
            </div>
            {hist.length ? (
              <MiniTable
                head={['Day', 'Price', 'Change', 'Supplier']}
                rows={hist.slice(0, 8).map((p, i) => {
                  const prev = hist[i + 1]
                  const d = prev ? ((p.price_crc - prev.price_crc) / prev.price_crc) * 100 : null
                  return [dayShort(p.priced_on), crc(p.price_crc), d === null ? '-' : `${d > 0 ? '+' : ''}${d.toFixed(0)}%`, p.supplier ?? '-']
                })}
              />
            ) : (
              <p className="small muted">No prices yet. Enter one with a delivery, or use Price only.</p>
            )}
          </div>
          <div>
            <h3 style={{ fontSize: 16, marginBottom: 6 }}>Latest moves</h3>
            {mine.length ? (
              <div className="d-list">
                {mine.slice(0, 8).map((m) => (
                  <div key={m.id} className="d-row">
                    <span className="main">
                      <b style={{ color: Number(m.qty) < 0 ? 'var(--d-soon)' : undefined }}>
                        {Number(m.qty) > 0 ? '+' : ''}
                        {fmtQty(Number(m.qty))} {unit}
                      </b>
                      <small>
                        {dayShort(m.moved_at.slice(0, 10))} · {isTransfer(m) ? `moved ${Number(m.qty) < 0 ? 'out of' : 'into'} ${plain(roomName(m.room ?? item.room)).toLowerCase()}` : plain(m.reason ?? '')}
                        {m.run_ref && !isTransfer(m) ? ` ${m.run_ref}` : ''}
                        {m.batch_no ? ` · batch ${m.batch_no}` : ''}
                      </small>
                    </span>
                    <Btn sm kind="quiet" disabled={s.busy} onClick={() => void s.run('MOVE DELETED', () => deleteStockMove(store, m, moves).then(() => true), () => (isTransfer(m) ? 'Room move deleted (both halves).' : 'Move deleted.'))}>
                      Delete
                    </Btn>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small muted">No moves yet.</p>
            )}
            {mine.length > 8 && <p className="small muted">Showing the latest 8 of {mine.length}.</p>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn kind="outline" onClick={() => setAct('about')}>Edit details</Btn>
          </div>
        </div>
      </Overlay>
      {cur && act && (
        <SheetForm
          key={act}
          title={cur.title}
          section={STOCK}
          fields={cur.fields}
          initial={cur.initial}
          today={f.today}
          label={cur.label}
          save={cur.save}
          done={cur.done}
          saveWord={cur.word}
          onClose={() => setAct(null)}
          extra={act === 'about' ? { label: 'Delete item and its moves', undoLabel: 'ITEM DELETED', done: `${item.name} deleted.`, run: async () => (await removeItem(store, item.id), onClose()) } : undefined}
        />
      )}
    </div>
  )
}

export function Supplies({ f }: { f: Farm }) {
  const { rows, moves, plan } = useCargo()
  const store = useStore()
  const s = useSave()
  const [openId, setOpenId] = useState<string | null>(null)
  const [add, setAdd] = useState(false)
  const [filter, setFilter] = useState('all')
  // "Supplies received" from Log something: pick the item, then its delivery form opens.
  const [came, setCame] = useState(useIntent() === 'add')
  const [startAct, setStartAct] = useState<ItemAct | null>(null)
  const low = rows.filter((r) => r.state === 'LOW' || r.state === 'OUT')
  const uncounted = rows.filter((r) => !r.counted).length
  const minWeeks = rows.reduce<number | null>((m, r) => (r.weeks === null ? m : m === null ? r.weeks : Math.min(m, r.weeks)), null)
  const cats = [...CATEGORIES, 'OTHER'] as string[]
  const catOf = (r: CargoRow) => (cats.includes(r.item.category ?? '') ? (r.item.category as string) : 'OTHER')
  const list = rows.filter((r) => (filter === 'all' ? true : filter === 'low' ? r.state === 'LOW' || r.state === 'OUT' : catOf(r) === filter))
  const opened = rows.find((r) => r.item.id === openId) ?? null
  const runs = [...new Set(moves.map((m) => m.run_ref).filter((x): x is string => !!x))].sort().reverse()
  return (
    <Page
      title="Supplies"
      sub="Every count is the sum of its moves: deliveries in, uses out. Tap an item to book one."
      actions={
        <>
          <Btn kind="outline" disabled={s.busy} onClick={() => void s.run('STARTER ITEMS', () => seedStarter(store, true), (n) => (n ? `${n} starter items added.` : 'All the starter items are already here.'))}>
            Restore starter list
          </Btn>
          <Btn kind="primary" onClick={() => setAdd(true)}>
            Add an item
          </Btn>
        </>
      }
    >
      <div className="d-grid kpi">
        <Kpi label="To reorder" value={String(low.length)} color={low.length ? 'var(--d-soon)' : STOCK.color} sentence={low.length ? low.slice(0, 3).map((r) => r.item.name).join(', ') + (low.length > 3 ? ` and ${low.length - 3} more` : '') : 'Nothing is low.'} up={low.length ? false : null} onClick={() => setFilter('low')} />
        <Kpi label="Shortest cover" value={minWeeks === null ? '-' : `${fmtWeeks(minWeeks)} wk`} color={STOCK.color} sentence="Weeks until the first item runs out at this week's use." />
        <Kpi label="Not counted yet" value={String(uncounted)} color={STOCK.color} sentence={uncounted ? 'Count the shelf once and the app keeps track from there.' : 'Every item has a count.'} />
      </div>
      <FilterChips label="Show" value={filter} onPick={setFilter} options={[{ id: 'all', label: `All (${rows.length})` }, { id: 'low', label: `To reorder (${low.length})` }, ...cats.filter((c) => rows.some((r) => catOf(r) === c)).map((c) => ({ id: c, label: plain(c) }))]} />
      <RecordTable
        rows={list}
        rowKey={(r) => r.item.id}
        csv="supplies"
        noun="items"
        find={(r) => `${r.item.name} ${r.item.code ?? ""} ${r.item.category ?? ""}`}
        onRow={(r) => setOpenId(r.item.id)}
        title={(r) => r.item.name}
        empty={<Empty text={rows.length ? 'Nothing in this view.' : 'No items yet. Add one, or restore the starter list.'} action={rows.length ? undefined : 'Add an item'} onAction={() => setAdd(true)} />}
        cols={[
          { key: 'name', card: false, label: 'Item', cell: (r) => <b style={{ fontWeight: 600 }}>{r.item.name}</b>, val: (r) => r.item.name },
          { key: 'level', label: 'Level', cell: (r) => <Meter r={r} /> },
          { key: 'hand', label: 'On hand', cell: (r) => (r.counted ? `${fmtQty(r.onHand)} ${r.item.unit}` : '-'), val: (r) => (r.counted ? r.onHand : null), right: true },
          { key: 'use', label: 'Used a week', cell: (r) => (r.use ? `${fmtQty(r.use.perWeek)} ${r.item.unit}` : '-'), val: (r) => r.use?.perWeek ?? null, right: true },
          { key: 'weeks', label: 'Weeks left', cell: (r) => (r.weeks === null ? '-' : fmtWeeks(r.weeks)), val: (r) => r.weeks, right: true },
          { key: 'price', label: 'Last price', cell: (r) => (r.last ? crc(r.last.price_crc) : '-'), val: (r) => r.last?.price_crc ?? null, right: true },
          { key: 'state', label: 'State', cell: (r) => <span className="d-chip" style={stateStyle(r.state)}>{STATE_WORD[r.state]}</span>, val: (r) => r.state },
        ]}
      />
      <Card title="What a week of the run plan uses">
        <MiniTable head={['Item', 'A week']} rows={[...plan.values()].map((l) => [rows.find((r) => r.item.code === l.code)?.item.name ?? l.code, `${fmtQty(l.qty)} ${l.unit}`])} />
        <p className="small muted" style={{ marginTop: 8 }}>Worked out from next week's bag plan and the spawn plan. Change the plan under Grow, Run planner.</p>
      </Card>
      {runs.length > 0 && (
        <Card title="Runs booked against stock">
          <div className="d-list">
            {runs.slice(0, 6).map((ref) => {
              const ms = moves.filter((m) => m.run_ref === ref)
              return (
                <div key={ref} className="d-row">
                  <span className="main">
                    <b>{ref}</b>
                    <small>
                      {ms.length} moves · {dayShort((ms[0]?.moved_at ?? '').slice(0, 10))}
                    </small>
                  </span>
                  <Btn sm kind="quiet" disabled={s.busy} onClick={() => void s.run(`${ref} UNDONE`, () => undoRun(store, ref).then(() => true), () => `Run ${ref} taken back off the stock.`)}>
                    Take back
                  </Btn>
                </div>
              )
            })}
          </div>
        </Card>
      )}
      {opened && <ItemSheet key={opened.item.id} r={opened} moves={moves} f={f} start={startAct} onClose={() => { setOpenId(null); setStartAct(null) }} />}
      {came && (
        <ListPicker
          title="Which item came in?"
          value={null}
          options={rows.map((r) => ({ id: r.item.id, label: r.item.name, sub: `${r.counted ? fmtQty(r.onHand) : 'Not counted'} ${r.item.unit}` }))}
          onPick={(id) => { setCame(false); setStartAct('receive'); setOpenId(id) }}
          onClose={() => setCame(false)}
        />
      )}
      {add && (
        <SheetForm
          title="Add an item"
          section={STOCK}
          today={f.today}
          fields={[
            { key: 'name', label: 'Name', kind: 'text' },
            { key: 'unit', label: 'Unit', kind: 'text', hint: 'kg, bags, boxes' },
            { key: 'category', label: 'Category', kind: 'pick', optional: true, options: [...CATEGORIES.map((c) => ({ id: c as string, label: plain(c) })), { id: 'OTHER', label: 'Other' }] },
          ]}
          initial={{ name: '', unit: '', category: 'OTHER' }}
          label={(v) => `${str(v, 'name').toUpperCase()} ADDED`}
          save={async (v) => {
            const it = newItem({ name: str(v, 'name').trim(), unit: str(v, 'unit').trim(), category: str(v, 'category') === 'OTHER' ? null : str(v, 'category') || null })
            await store.put('items', it)
            setOpenId(it.id)
          }}
          done={(v) => `${str(v, 'name')} added.`}
          saveWord={() => 'Add the item'}
          onClose={() => setAdd(false)}
        />
      )}
    </Page>
  )
}

// ---------- Surplus and waste ----------

const ROUTE_WORD: Record<WasteRoute, string> = { unsold: 'Thrown out', dried: 'Dried', donated: 'Donated', compost: 'Composted', sample: 'Sample' }
const ROUTE_COLOR: Record<WasteRoute, string> = { unsold: '#B42318', dried: '#B4530A', donated: '#1D63D8', compost: '#56606A', sample: '#6A4BC4' }

export function Waste({ f }: { f: Farm }) {
  const arrive = useIntent()
  const store = useStore()
  const rt = useRates()
  const s = useSave()
  const [add, setAdd] = useState(arrive === 'add')
  const d = f.money
  const line = d.settings.wasteLinePct
  const weeks = useMemo(() => wasteWeeks(d.sales, d.waste, d.today, 8, line), [d.sales, d.waste, d.today, line])
  const sum = useMemo(() => wasteSummary(weeks.slice(-4), d.waste, (k) => salePrice(k, 'fresh', rt).price), [weeks, d.waste, rt])
  const list = useMemo(() => [...d.waste].sort((a, b) => b.logged_on.localeCompare(a.logged_on) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [d.waste])
  const over = sum.sharePct !== null && sum.sharePct > line
  const routes: WasteRoute[] = ['dried', 'donated', 'compost', 'unsold']
  return (
    <Page title="Surplus and waste" sub="What did not sell fresh. Try in this order: sell fresh, dry, donate (ask for a receipt), compost last. Never sell cheap to dump surplus." actions={<Btn kind="primary" onClick={() => setAdd(true)}>Log surplus</Btn>}>
      <div className="d-grid kpi">
        <Kpi label="Surplus, last 4 weeks" value={sum.sharePct === null ? '-' : `${sum.sharePct.toFixed(0)}%`} color={over ? '#B42318' : STOCK.color} sentence={`Your line is ${line}% (a starting guess: replace it with your real number after a few months).`} up={over ? false : null} />
        <Kpi label="Sold fresh" value={kgf(sum.soldKg)} color={STOCK.color} sentence="Last 4 weeks." />
        <Kpi label="Surplus" value={kgf(sum.surplusKg)} color={STOCK.color} sentence="Dried, donated, composted or thrown out." />
        <Kpi label="Thrown out, at list price" value={crc(sum.lostCrc)} color="#B42318" sentence={`Samples given: ${crc(sum.sampleCrc)}.`} />
      </div>
      {over && <div className="d-attn" role="alert"><span className="body"><span className="what">More than {line}% of the crop did not sell fresh.</span><span className="small muted">Find buyers, or grow less until sales catch up.</span></span></div>}
      <Card title="Where the surplus went, by week">
        <StackChart
          label="Surplus kilos by week and where they went"
          stacks={weeks.map((w) => ({ key: w.week, label: dayShort(w.week), parts: routes.map((r) => ({ key: r, value: Math.round(w.byRoute[r] * 10) / 10, color: ROUTE_COLOR[r], name: ROUTE_WORD[r] })).filter((p) => p.value > 0), read: `Week of ${dayShort(w.week)}: sold ${kgf(w.soldKg)}, surplus ${kgf(w.surplusKg)}${w.surplusPct === null ? '' : ` (${w.surplusPct.toFixed(0)}%${w.over ? ', over the line' : ''})`}${w.byRoute.sample ? `, samples ${kgf(w.byRoute.sample)}` : ''}` }))}
        />
        <p className="small muted" style={{ marginTop: 8 }}>Surplus = kilos logged here / (fresh kilos sold + kilos logged here). Samples given to win a buyer are counted on their own, never against the line.</p>
      </Card>
      <RecordTable
        rows={list}
        rowKey={(w) => w.id}
        csv="surplus-and-waste"
        title={(w) => `${kgf(Number(w.kg), 2)} ${speciesLook(w.species_key).name.toLowerCase()}`}
        lead={(w) => <SpeciesBadge species={w.species_key} />}
        empty={<Empty text="Nothing logged yet." action="Log surplus" onAction={() => setAdd(true)} />}
        cols={[
          { key: 'day', label: 'Day', cell: (w) => dayShort(w.logged_on), val: (w) => w.logged_on },
          { key: 'sp', label: 'Species', cell: (w) => speciesLook(w.species_key).name, val: (w) => speciesLook(w.species_key).name },
          { key: 'kg', label: 'Kilos', cell: (w) => kgf(Number(w.kg), 2), val: (w) => Number(w.kg), right: true },
          { key: 'route', label: 'Went', cell: (w) => <span style={{ color: ROUTE_COLOR[w.route], fontWeight: 600 }}>{ROUTE_WORD[w.route] ?? w.route}</span>, val: (w) => ROUTE_WORD[w.route] ?? w.route },
          { key: 'lots', label: 'Lots', cell: (w) => (w.lot_codes ?? []).join(' ') || '-', val: (w) => (w.lot_codes ?? []).join(' ') },
          { key: 'notes', label: 'Note', cell: (w) => w.notes ?? '-', val: (w) => w.notes ?? '' },
          { key: 'del', label: '', cell: (w) => <Btn sm kind="quiet" disabled={s.busy} onClick={() => void s.run('WASTE ENTRY DELETED', () => deleteWaste(store, [w.id]).then(() => true), () => 'Entry deleted.')}>Delete</Btn> },
        ]}
      />
      {add && (
        <SheetForm
          title="Log surplus"
          section={STOCK}
          today={f.today}
          fields={[
            { key: 'species', label: 'Species', kind: 'pick', options: FRESH_SPECIES.map((k) => ({ id: k, label: speciesLook(k).name, lead: <SpeciesBadge species={k} />, sub: `${kgf(f.cold.species.find((x) => x.species === k)?.onHand ?? 0)} in the cold store` })) },
            { key: 'kg', label: 'Fresh kilos', kind: 'number', unit: 'kg', step: 0.1, quick: [0.5, 1, 2] },
            { key: 'route', label: 'Where it went', kind: 'pick', options: WASTE_ROUTES.map((r) => ({ id: r.id, label: ROUTE_WORD[r.id], sub: r.id === 'sample' ? 'Given to win a buyer. Type who got it in the note.' : undefined })) },
            { key: 'day', label: 'Day', kind: 'day' },
            { key: 'lots', label: 'Lot codes', kind: 'text', optional: true, upper: true, placeholder: 'B1020' },
            { key: 'notes', label: 'Note', kind: 'text', optional: true },
          ]}
          initial={{ species: '', kg: '', route: 'dried', day: f.today, lots: '', notes: '' }}
          label={(v) => `WASTE LOGGED ${numv(v, 'kg') ?? 0} KG ${speciesLook(str(v, 'species')).name.toUpperCase()}`}
          save={(v) => addWaste(store, { day: str(v, 'day') || f.today, species: str(v, 'species'), kg: numv(v, 'kg'), route: str(v, 'route') as WasteRoute, lots: parseLots(str(v, 'lots')), notes: str(v, 'notes') })}
          done={(v) => `${kgf(numv(v, 'kg') ?? 0)} of ${speciesLook(str(v, 'species')).name.toLowerCase()} logged as ${ROUTE_WORD[str(v, 'route') as WasteRoute].toLowerCase()}.`}
          saveWord={(v) => `Log ${kgf(numv(v, 'kg') ?? 0)}`}
          onClose={() => setAdd(false)}
        />
      )}
    </Page>
  )
}
