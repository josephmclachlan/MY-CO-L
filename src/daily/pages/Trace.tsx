import { useMemo, useState, type ReactNode } from 'react'
import { useBatchDb, useTraceDb } from '../../store/useTrace'
import { recallList, recallLots, recallText, traceLot, type RecallBy, type TraceLot } from '../../lib/money'
import { batchKey, knownBatches, lotBatches, lotsOfBatch } from '../../lib/batchtrace'
import { isBoughtSource, sourceLabel } from '../../lib/spawnbuy'
import { parseLots } from '../../lib/trade'
import type { Farm } from '../data'
import { useIntent } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Btn, Card, Empty, Kpi, Overlay, SpeciesBadge, crc, dayShort, kgf } from '../ui/kit'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { copyText } from '../ui/copy'
import { speciesLook } from '../species'
import { plain } from '../plain'
import { roomName } from '../../lib/roomMoves'

// Trace and recall (Terminal 5.8 TRACE): from a sale or a lot code back through cook, spawn, culture and strain,
// and from any link forward to every buyer who got it. Same lib sums as the Terminal.

const SELL = sectionById('sell')
const RED = '#B42318'
type Recall = { by: RecallBy | 'batch'; id: string; title: string }
const spName = (s: string) => speciesLook(s).name

function Step({ k, children, last }: { k: string; children: ReactNode; last?: boolean }) {
  return (
    <li className={`d-chain-step${last ? ' last' : ''}`}>
      <span className="k">{k}</span>
      <span className="v">{children}</span>
    </li>
  )
}

function Chain({ t, onRecall, batchesOf }: { t: TraceLot; onRecall: (r: Recall) => void; batchesOf: (t: TraceLot) => { kind: string; no: string }[] }) {
  const b = batchesOf(t)
  const cookName = t.cook ? plain(t.cook.unit_label ?? t.cook.kind) : ''
  const cookDay = t.cook?.started_at ? dayShort(t.cook.started_at.slice(0, 10)) : 'no start'
  const src = t.lot.spawn_source
  const spawnFrom = t.master ?? t.grain
  return (
    <Card
      title={
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <SpeciesBadge species={t.lot.species_key} />
          <h2>
            Lot {t.lot.lot_code} · {spName(t.lot.species_key)}
          </h2>
        </span>
      }
    >
      <ol className="d-chain">
        <Step k="Strain">{t.strain ? `${t.strain.code}${t.strain.name ? ` ${plain(t.strain.name)}` : ''}` : <span className="muted">Not linked</span>}</Step>
        <Step k="Culture">{t.culture ? `${t.culture.label ?? plain(t.culture.kind)} · P${t.culture.p_level ?? '?'} · made ${dayShort(t.culture.made_on)}` : <span className="muted">Not linked</span>}</Step>
        {t.master && <Step k="Master spawn">{`G1 ${t.master.label ?? ''} · ${dayShort(t.master.inoculated_on)}`}</Step>}
        <Step k="Spawn">
          {t.grain ? `${t.grain.generation} ${t.grain.label ?? ''} · ${dayShort(t.grain.inoculated_on)} · ${plain(t.grain.status)}` : sourceLabel(src) ? `${isBoughtSource(src) ? 'Bought' : 'Made here'}: ${sourceLabel(src)}` : <span className="muted">Not linked</span>}
        </Step>
        <Step k="Supplier batches">{b.length ? b.map((y) => `${plain(y.kind)} ${y.no}`).join(' · ') : <span className="muted">None typed (mix log, grow bag box, grain sack)</span>}</Step>
        <Step k="Steam cook">{t.cook ? `${cookName} · ${cookDay} · ${plain(t.cook.result)}${t.cook.max_temp_f ? ` · max ${t.cook.max_temp_f}°F` : ''}` : <span className="muted">Not linked</span>}</Step>
        <Step k="Block lot">
          {t.lot.bag_count} blocks · knocked {dayShort(t.lot.knock_date)}
          {t.lot.knocked_by ? ` by ${t.lot.knocked_by}` : ''} · {plain(t.lot.status)}
        </Step>
        <Step k="Rooms">
          {t.trail.map((x) => `${plain(roomName(x.room))} from ${dayShort(x.from)}`).join(' · ')}
          {t.lot.cart ? ` · cart ${t.lot.cart}` : ''}
        </Step>
        <Step k="Picked" last>
          {t.harvests.length ? t.harvests.map((h) => `${dayShort(h.day)} flush ${h.flush} ${kgf(h.kg, 2)}`).join(' · ') : <span className="muted">No harvest logged</span>}
          {t.losses ? ` · ${t.losses} blocks lost` : ''}
        </Step>
      </ol>
      <div className="d-recall-btns">
        <span className="small muted">Recall everything sold from:</span>
        <Btn sm kind="outline" onClick={() => onRecall({ by: 'lot', id: t.lot.lot_code, title: `Lot ${t.lot.lot_code}` })}>
          This lot
        </Btn>
        {t.cook && (
          <Btn sm kind="outline" onClick={() => onRecall({ by: 'cook', id: t.cook!.id, title: `Steam cook ${cookName}, ${cookDay}` })}>
            The whole cook
          </Btn>
        )}
        {!t.grain && src && isBoughtSource(src) && (
          <Btn sm kind="outline" onClick={() => onRecall({ by: 'spawn', id: `${src}|${t.lot.knock_date}`, title: `Bought spawn ${sourceLabel(src)}, knocked ${dayShort(t.lot.knock_date)}` })}>
            This bought spawn
          </Btn>
        )}
        {spawnFrom && (
          <Btn sm kind="outline" onClick={() => onRecall({ by: 'grain', id: spawnFrom.id, title: `Spawn ${spawnFrom.label ?? dayShort(spawnFrom.inoculated_on)}` })}>
            {t.master ? 'The master spawn' : 'This spawn'}
          </Btn>
        )}
        {t.strain && (
          <Btn sm kind="outline" onClick={() => onRecall({ by: 'strain', id: t.strain!.id, title: `Strain ${t.strain!.code}` })}>
            The whole strain
          </Btn>
        )}
        {b.map((y) => (
          <Btn key={`${y.kind}${y.no}`} sm kind="outline" onClick={() => onRecall({ by: 'batch', id: batchKey(y.no), title: `Supplier batch ${batchKey(y.no)}` })}>
            {plain(y.kind)} batch {y.no}
          </Btn>
        ))}
      </div>
    </Card>
  )
}

export function Trace({ f }: { f: Farm }) {
  const db = useTraceDb()
  const bd = useBatchDb()
  const intent = useIntent()
  const [typed, setTyped] = useState(intent?.startsWith('open:') ? intent.slice(5) : '')
  const [codes, setCodes] = useState<string[]>(typed ? parseLots(typed) : [])
  const [from, setFrom] = useState<string | null>(null)
  const [batch, setBatch] = useState('')
  const [recall, setRecall] = useState<Recall | null>(null)
  const sales = f.money.sales
  const withLots = useMemo(() => [...sales].filter((s) => s.lot_codes?.length).sort((a, b) => b.sold_on.localeCompare(a.sold_on)), [sales])
  const known = useMemo(() => knownBatches(db.lots, db.grains, bd.mixes, bd.moves, bd.items), [db.lots, db.grains, bd.mixes, bd.moves, bd.items])
  const lots = codes.flatMap((c) => db.lots.filter((l) => l.lot_code.toUpperCase() === c.toUpperCase()))
  const missing = codes.filter((c) => !db.lots.some((l) => l.lot_code.toUpperCase() === c.toUpperCase()))
  const traced = lots.map((l) => traceLot(l, db))
  const go = () => {
    setCodes(parseLots(typed))
    setFrom(null)
  }
  const batchesOf = (t: TraceLot) => lotBatches(t.lot, db.grains, bd.mixes)
  return (
    <Page title="Trace and recall" sub="From a sale or a lot code back to its cook, spawn and strain. From any link forward to every buyer who got it, as a list to call.">
      <div className="d-grid two">
        <Card title="Trace a lot">
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="d-input" style={{ flex: 1 }} value={typed} placeholder="Code on the bag, like B1020" aria-label="Lot code" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
            <Btn kind="primary" disabled={!typed.trim()} onClick={go}>
              Trace
            </Btn>
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>
            Several codes? Separate them with spaces. Or pick a sale below.
          </p>
        </Card>
        <Card title="A bad sack or box">
          <div style={{ display: 'flex', gap: 8 }}>
            <input className="d-input" style={{ flex: 1 }} value={batch} placeholder="Number on the sack or box" aria-label="Supplier batch number" onChange={(e) => setBatch(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && batchKey(batch) && setRecall({ by: 'batch', id: batchKey(batch), title: `Supplier batch ${batchKey(batch)}` })} />
            <Btn kind="outline" disabled={!batchKey(batch)} onClick={() => setRecall({ by: 'batch', id: batchKey(batch), title: `Supplier batch ${batchKey(batch)}` })}>
              Recall
            </Btn>
          </div>
          {known.length ? (
            <div className="d-chips" style={{ marginTop: 10 }}>
              {known.slice(0, 12).map((k) => (
                <button key={k.no} type="button" className="d-fchip" onClick={() => setRecall({ by: 'batch', id: k.no, title: `Supplier batch ${k.no}` })} title={k.seen.join(', ')}>
                  {k.no}{k.lots ? ` · ${k.lots} lot${k.lots === 1 ? '' : 's'}` : ''}
                </button>
              ))}
            </div>
          ) : (
            <p className="small muted" style={{ marginTop: 8 }}>
              No batch numbers on record yet. Type them when a delivery comes in, on the substrate mix, on the block lot and on the grain run.
            </p>
          )}
        </Card>
      </div>
      {codes.length > 0 && (
        <>
          {missing.length > 0 && (
            <div className="d-attn" role="alert">
              <span className="body">
                <span className="what">No lot logged with code {missing.join(', ')}.</span>
                <span className="small">Check the code on the bag.</span>
              </span>
            </div>
          )}
          {from && <p className="small muted">From the sale of {from}.</p>}
          {traced.map((t) => (
            <Chain key={t.lot.id} t={t} onRecall={setRecall} batchesOf={batchesOf} />
          ))}
        </>
      )}
      <Card title="Or start from a sale">
        <RecordTable
          rows={withLots}
          rowKey={(s) => s.id}
          noun="sales with lot codes"
          find={(s) => `${s.buyer ?? ''} ${(s.lot_codes ?? []).join(' ')} ${spName(s.species_key ?? '')}`}
          onRow={(s) => {
            setTyped((s.lot_codes ?? []).join(' '))
            setCodes(s.lot_codes ?? [])
            setFrom(`${dayShort(s.sold_on)} to ${s.buyer ?? 'a market buyer'}`)
            document.querySelector('.dly .d-scroll')?.scrollTo({ top: 0 })
          }}
          title={(s) => `${s.buyer ?? 'Market'} · ${(s.lot_codes ?? []).join(' ')}`}
          lead={(s) => <SpeciesBadge species={s.species_key} />}
          empty={<Empty text="No sale names a lot yet. Type the lot codes on the sale form." />}
          cols={[
            { key: 'd', label: 'Day', cell: (s) => dayShort(s.sold_on), val: (s) => s.sold_on },
            { key: 'b', card: false, label: 'Buyer', cell: (s) => s.buyer ?? '-', val: (s) => s.buyer ?? '' },
            { key: 'p', label: 'Product', cell: (s) => spName(s.species_key ?? ''), val: (s) => s.species_key ?? '' },
            { key: 'kg', label: 'Kilos', right: true, cell: (s) => kgf(Number(s.kg), 2), val: (s) => Number(s.kg) },
            { key: 'l', card: false, label: 'Lots', cell: (s) => (s.lot_codes ?? []).join(' ') },
          ]}
        />
      </Card>
      {recall && <RecallSheet r={recall} f={f} onClose={() => setRecall(null)} />}
    </Page>
  )
}

function RecallSheet({ r, f, onClose }: { r: Recall; f: Farm; onClose: () => void }) {
  const db = useTraceDb()
  const bd = useBatchDb()
  const [msg, setMsg] = useState('')
  const lots = r.by === 'batch' ? lotsOfBatch(r.id, db.lots, db.grains, bd.mixes) : recallLots(r.by, r.id, db)
  const rec = recallList(f.money.sales, lots)
  const text = recallText(r.title.toUpperCase(), rec, spName)
  const kg = rec.rows.reduce((t, x) => t + x.kg, 0)
  return (
    <Overlay title={`Recall: ${r.title}`} onClose={onClose}>
      <div className="d-grid kpi" style={{ marginBottom: 14 }}>
        <Kpi label="Lots" value={rec.codes.length} color={RED} sentence={rec.codes.join(' ') || 'None'} />
        <Kpi label="Buyers to call" value={rec.rows.length} color={rec.rows.length ? RED : SELL.color} />
        <Kpi label="Kilos sold" value={kgf(kg)} color={RED} sentence={`${rec.sales.length} sale${rec.sales.length === 1 ? '' : 's'}.`} />
      </div>
      {r.by === 'batch' && !lots.length && (
        <p className="small" style={{ color: '#7A4300' }}>
          No lot carries this batch number. It may still be on the shelf, or the number was not typed on the mix, the block lot or the grain run.
        </p>
      )}
      {rec.rows.length === 0 ? (
        <p className="muted">No sale names these lots. Nothing went out, or the lots were not typed on the sales.</p>
      ) : (
        <RecordTable
          rows={rec.rows}
          rowKey={(x) => x.buyer}
          title={(x) => x.buyer}
          cols={[
            { key: 'b', card: false, label: 'Buyer', cell: (x) => <b style={{ fontWeight: 600 }}>{x.buyer}</b> },
            { key: 'n', label: 'Sales', right: true, cell: (x) => x.sales.length },
            { key: 'kg', label: 'Kilos', right: true, cell: (x) => kgf(x.kg, 2) },
            { key: 'c', label: 'Paid', right: true, cell: (x) => crc(x.crc) },
            { key: 'd', label: 'Between', cell: (x) => (x.first === x.last ? dayShort(x.first) : `${dayShort(x.first)} and ${dayShort(x.last)}`) },
          ]}
        />
      )}
      <textarea className="d-input" readOnly value={text} aria-label="Recall list text" style={{ width: '100%', minHeight: 180, marginTop: 12, padding: 12, fontFamily: 'inherit' }} />
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}>
        <Btn kind="primary" onClick={() => void copyText(text).then((ok) => setMsg(ok ? 'Recall list copied.' : 'Could not copy. Select the text by hand.'))}>
          Copy recall list
        </Btn>
        {msg && (
          <span className="small muted" role="status">
            {msg}
          </span>
        )}
      </div>
    </Overlay>
  )
}
