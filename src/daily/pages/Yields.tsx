import { useMemo, useState } from 'react'
import { usePractice } from '../../store/usePractice'
import { savePractice } from '../../lib/bankActions'
import { TEST_FLUSH_MAX } from '../../lib/bank'
import { DIMENSIONS, flushTest, groupStats, knockChart, nextPinFlush, pickerTotals, scorecard, type Dimension, type LotRecord, type StrainTrial } from '../../lib/records'
import { bulkLots, closeTrial, createTrial, logPins } from '../../lib/recordsActions'
import { trialArms, trialVerdict } from '../../lib/records'
import { expectFor } from '../../lib/mission'
import { addDays } from '../../lib/ledger'
import { SPECIES } from '../../data/species'
import type { Farm } from '../data'
import { useIntent } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { speciesLook, bySpeciesOrder } from '../species'
import { Attn, Btn, Card, CheckRow, Empty, FilterChips, Kpi, Overlay, Segmented, SpeciesBadge, Tabs, dayShort, kgf } from '../ui/kit'
import { BarChart, BarList, ChartTools, MiniTable, StackChart } from '../ui/charts'
import { SheetForm, sv } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { useSave } from '../forms/frame'
import { plain } from '../plain'

// Yields (Terminal PRODUCTION RECORDS): kilos a block and BE% for every lot, the scorecard, the flush test, strain
// trials and Catawba's knock chart. Every figure comes from src/lib/records.ts.

const GROW = sectionById('grow')
const pct = (n: number | null) => (n === null ? '-' : `${n.toFixed(1)}%`)
const days = (n: number | null) => (n === null ? '-' : `${n.toFixed(1)} d`)
const DIM_WORD: Record<Dimension, string> = { STRAIN: 'Strain', 'COOK RUN': 'Steam cook', ROOM: 'Room', WEEK: 'Knock week', WORKER: 'Who knocked' }
type Tab = 'lots' | 'compare' | 'flushes' | 'trials' | 'knock'

function stateOf(r: LotRecord): string {
  if (r.lot.status === 'lost') return 'Lost'
  if (r.complete) return 'Finished'
  if (r.lot.status === 'spent') return 'Spent'
  if (r.lot.status === 'incubating') return 'Incubating'
  return r.kg > 0 ? 'Picking' : 'Fruiting'
}

export function Yields({ f }: { f: Farm }) {
  const intent = useIntent()
  const r = f.rec
  const [tab, setTab] = useState<Tab>(intent?.startsWith('tab:') ? (intent.slice(4) as Tab) : 'lots')
  const [open, setOpen] = useState<string | null>(intent?.startsWith('open:') ? intent.slice(5) : null)
  const since = addDays(f.today, -91)
  const recent = useMemo(() => groupStats(r.recs.filter((x) => x.lot.knock_date >= since)), [r.recs, since])
  const fading = r.fading.filter((x) => x.fading)
  const rec = open ? r.recs.find((x) => x.lot.id === open) ?? null : null
  return (
    <Page title="Yields" sub="Kilos a block and BE% for every lot, what does best by strain, cook, room and week, how many flushes each crop is worth, and strain trials.">
      {fading.map((x) => (
        <Attn key={x.strain.id} kind="Strain fading" what={`${x.strain.code}: the last 3 lots (${x.recentCodes.join(', ')}) average ${pct(x.recentBe)} BE, against ${pct(x.earlierBe)} before. Down ${x.dropPct.toFixed(0)}%.`} detail="Start a fresh plate from the culture bank." />
      ))}
      <div className="d-grid kpi">
        <Kpi label="BE%" value={pct(recent.be)} color={GROW.color} sentence={recent.yieldLots ? `${recent.yieldLots} finished lots knocked in the last 13 weeks.` : 'No finished lot in the last 13 weeks.'} />
        <Kpi label="Kilos a block" value={recent.kgPerBlock === null ? '-' : kgf(recent.kgPerBlock, 2)} color={GROW.color} sentence={`${kgf(recent.kg, 0)} from ${recent.yieldBlocks.toLocaleString('en-US')} blocks.`} />
        <Kpi label="Blocks lost" value={pct(recent.contamPct)} color={GROW.color} sentence={`${recent.lost} of ${recent.knocked.toLocaleString('en-US')} knocked.`} />
        <Kpi label="Knock to pins" value={days(recent.daysToPin)} color={GROW.color} sentence={recent.daysToPin === null ? 'Log pin days on a lot to see this.' : 'Average, from pin days logged.'} />
      </div>
      <Tabs value={tab} onPick={setTab} options={[{ id: 'lots', label: 'Lots' }, { id: 'compare', label: 'Compare' }, { id: 'flushes', label: 'Flushes' }, { id: 'trials', label: 'Strain trials' }, { id: 'knock', label: 'Knock chart' }]} />
      {tab === 'lots' && <LotsTab f={f} onOpen={setOpen} />}
      {tab === 'compare' && <CompareTab f={f} />}
      {tab === 'flushes' && <FlushesTab f={f} />}
      {tab === 'trials' && <TrialsTab f={f} />}
      {tab === 'knock' && <KnockTab f={f} />}
      {rec && <LotSheet rec={rec} f={f} onClose={() => setOpen(null)} />}
    </Page>
  )
}

function useSpeciesChips(recs: LotRecord[]) {
  return useMemo(() => [...new Set(recs.map((x) => x.lot.species_key))].sort(bySpeciesOrder), [recs])
}

// ---------- lots ----------

function LotsTab({ f, onOpen }: { f: Farm; onOpen: (id: string) => void }) {
  const species = useSpeciesChips(f.rec.recs)
  const [sp, setSp] = useState('all')
  const rows = useMemo(() => [...f.rec.recs].filter((x) => sp === 'all' || x.lot.species_key === sp).sort((a, b) => b.lot.knock_date.localeCompare(a.lot.knock_date) || a.lot.lot_code.localeCompare(b.lot.lot_code)), [f.rec.recs, sp])
  return (
    <Card title="Every lot">
      <FilterChips label="Species" value={sp} onPick={setSp} options={[{ id: 'all', label: 'All' }, ...species.map((k) => ({ id: k, label: speciesLook(k).name }))]} />
      <RecordTable
        rows={rows}
        rowKey={(x) => x.lot.id}
        title={(x) => x.lot.lot_code}
        lead={(x) => <SpeciesBadge species={x.lot.species_key} />}
        onRow={(x) => onOpen(x.lot.id)}
        noun="lots"
        csv="yields-by-lot"
        find={(x) => `${x.lot.lot_code} ${speciesLook(x.lot.species_key).name}`}
        empty={<Empty text="No block lots yet. Picks show here with BE% once a lot is knocked and picked." />}
        cols={[
          { key: 'lot', label: 'Lot', cell: (x) => x.lot.lot_code, val: (x) => x.lot.lot_code, card: false },
          { key: 'knock', label: 'Knocked', cell: (x) => dayShort(x.lot.knock_date), val: (x) => x.lot.knock_date },
          { key: 'blocks', label: 'Blocks', cell: (x) => (x.lost ? `${x.blocks} of ${x.lot.bag_count}` : x.blocks), val: (x) => x.blocks, right: true, card: false },
          { key: 'kg', label: 'Kilos', cell: (x) => (x.kg ? kgf(x.kg) : '-'), val: (x) => x.kg, right: true },
          { key: 'kgb', label: 'A block', cell: (x) => (x.kgPerBlock === null ? '-' : kgf(x.kgPerBlock, 2)), val: (x) => x.kgPerBlock, right: true, card: false },
          { key: 'be', label: 'BE%', cell: (x) => (x.be === null ? '-' : `${pct(x.be)}${x.vsExpectedPct !== null ? ` · ${Math.round(x.vsExpectedPct)}% of Catawba` : ''}`), val: (x) => x.be, right: true },
          { key: 'pin', label: 'To pins', cell: (x) => (x.daysToPin === null ? '-' : `${x.daysToPin} d`), val: (x) => x.daysToPin, right: true, card: false },
          { key: 'state', label: 'State', cell: (x) => stateOf(x), val: (x) => stateOf(x) },
        ]}
      />
      <p className="small muted">BE% is fresh kilos over dry substrate (4 lb dry a block unless the lot says otherwise). Kilos a block and BE% count finished lots in the averages above.</p>
    </Card>
  )
}

function LotSheet({ rec, f, onClose }: { rec: LotRecord; f: Farm; onClose: () => void }) {
  const [pins, setPins] = useState(false)
  const l = rec.lot
  const strain = f.rec.strains.find((s) => s.id === l.strain_id)
  return (
    <Overlay title={`${l.lot_code} · ${speciesLook(l.species_key).name}`} onClose={onClose} foot={<Btn kind="primary" onClick={() => setPins(true)}>Log pins</Btn>}>
      <div className="d-stack">
        <div className="d-facts wide">
          <div><b>{kgf(rec.kg)}</b><span>picked, {rec.kgPerBlock === null ? 'no picks yet' : `${kgf(rec.kgPerBlock, 2)} a block`}</span></div>
          <div><b>{pct(rec.be)}</b><span>BE{rec.expectedBe === null ? '' : `, Catawba ${pct(rec.expectedBe)}`}{rec.vsExpectedPct !== null ? ` (you ${Math.round(rec.vsExpectedPct)}%)` : ''}</span></div>
          <div><b>{rec.blocks}</b><span>blocks alive{rec.lost ? ` of ${l.bag_count}, ${rec.lost} lost` : ''}</span></div>
          <div><b>{rec.daysToPin ?? '-'} / {rec.daysToFirstPick ?? '-'}</b><span>days knock to pins / first pick</span></div>
          <div><b>{kgf(rec.dryKg, 1)}</b><span>dry substrate</span></div>
          <div><b>{stateOf(rec)}</b><span>knocked {dayShort(l.knock_date)}{strain ? `, strain ${strain.code}` : ''}</span></div>
        </div>
        {rec.flushes.length ? (
          <Card title="By flush">
            <BarChart bars={rec.flushes.map((x) => ({ key: String(x.flush), label: `Flush ${x.flush}`, value: Math.round(x.kg * 100) / 100, read: `Flush ${x.flush}: ${kgf(x.kg, 2)}, ${x.picks} ${x.picks === 1 ? 'pick' : 'picks'}, BE ${pct(x.be)}` }))} color={GROW.color} fmt={(v) => `${v} kg`} label="Kilos picked on each flush" height={160} />
            <MiniTable head={['Flush', 'Pins', 'Picks', 'Kilos', 'A block', 'BE%', 'Pins to pick']} rows={rec.flushes.map((x) => [x.flush, x.pinnedOn ? dayShort(x.pinnedOn) : '-', x.picks, kgf(x.kg, 2), x.kgPerBlock === null ? '-' : kgf(x.kgPerBlock, 2), pct(x.be), x.daysPinToPick === null ? '-' : `${x.daysPinToPick} d`])} />
          </Card>
        ) : (
          <p className="muted">No picks or pin days logged for this lot yet. Picks come from Log harvest.</p>
        )}
      </div>
      {pins && <PinsForm rec={rec} f={f} onClose={() => setPins(false)} />}
    </Overlay>
  )
}

function PinsForm({ rec, f, onClose }: { rec: LotRecord; f: Farm; onClose: () => void }) {
  const s = useSave()
  const next = nextPinFlush(rec.lot.id, f.rec.harvests, f.rec.pins)
  return (
    <SheetForm
      title={`Pins on ${rec.lot.lot_code}`}
      section={GROW}
      today={f.today}
      initial={{ flush: String(Math.min(9, next)), day: f.today }}
      fields={[
        { kind: 'seg', key: 'flush', label: 'Flush', options: Array.from({ length: Math.max(TEST_FLUSH_MAX, Math.min(9, next)) }, (_, i) => ({ id: String(i + 1), label: String(i + 1) })) },
        { kind: 'day', key: 'day', label: 'Pins showed on' },
      ]}
      check={(v) => (sv(v, 'day') < rec.lot.knock_date ? `Pins cannot show before the knock day (${dayShort(rec.lot.knock_date)}).` : null)}
      label={(v) => `${rec.lot.lot_code} FLUSH ${sv(v, 'flush')} PINS ${sv(v, 'day')}`}
      save={(v) => logPins(s.store, rec.lot, Number(sv(v, 'flush')), sv(v, 'day'), f.rec.pins)}
      done={(v) => `Pins logged on ${rec.lot.lot_code}, flush ${sv(v, 'flush')}.`}
      onClose={onClose}
    />
  )
}

// ---------- compare (scorecard) ----------

function CompareTab({ f }: { f: Farm }) {
  const species = useSpeciesChips(f.rec.recs)
  const [dim, setDim] = useState<Dimension>('STRAIN')
  const [sp, setSp] = useState<string>(species[0] ?? 'all')
  const [table, setTable] = useState(false)
  const ctx = useMemo(() => ({ strains: f.rec.strains, cooks: f.rec.cooks }), [f.rec.strains, f.rec.cooks])
  const rows = useMemo(() => scorecard(dim, f.rec.recs, ctx, sp === 'all' ? null : sp), [dim, sp, f.rec.recs, ctx])
  const pickers = useMemo(() => (dim === 'WORKER' ? pickerTotals(f.rec.harvests) : []), [dim, f.rec.harvests])
  const name = (x: (typeof rows)[number]) => (dim === 'COOK RUN' && x.key ? `${dayShort(x.label.slice(0, 10))} ${plain(x.label.slice(11))}` : dim === 'WEEK' ? `Week of ${dayShort(x.sub.replace(/^MON /, ''))}` : plain(x.label))
  return (
    <>
      <Card
        title={`BE% by ${DIM_WORD[dim].toLowerCase()}`}
        right={<ChartTools asTable={table} onTable={setTable} csv={{ name: `scorecard-${dim.toLowerCase().replace(' ', '-')}`, rows: [[DIM_WORD[dim], 'Lots', 'Lost %', 'Kg a block', 'BE %', 'Days to pins'], ...rows.map((x) => [name(x), x.stats.lots, x.stats.contamPct === null ? '' : Math.round(x.stats.contamPct * 10) / 10, x.stats.kgPerBlock === null ? '' : Math.round(x.stats.kgPerBlock * 100) / 100, x.stats.be === null ? '' : Math.round(x.stats.be * 10) / 10, x.stats.daysToPin === null ? '' : Math.round(x.stats.daysToPin * 10) / 10])] }} />}
      >
        <div className="d-stack">
          <Segmented label="Compare by" value={dim} onPick={setDim} options={DIMENSIONS.map((d) => ({ id: d, label: DIM_WORD[d] }))} />
          <FilterChips label="Species" value={sp} onPick={setSp} options={[...species.map((k) => ({ id: k, label: speciesLook(k).name })), { id: 'all', label: 'All species' }]} />
          {rows.length > 0 && rows.every((x) => !x.key) && dim !== 'WEEK' && <p className="small muted">No lot has its {DIM_WORD[dim].toLowerCase()} set yet. Set it when a lot is knocked to compare here.</p>}
          {sp === 'all' && <p className="d-note-soon">BE% differs a lot between species. Compare within one species to judge a strain, cook or room.</p>}
          {!rows.length ? (
            <p className="muted">No lots for this view yet.</p>
          ) : table ? (
            <MiniTable head={[DIM_WORD[dim], 'Lots', 'Lost', 'A block', 'BE%', 'To pins']} rows={rows.map((x) => [`${name(x)}${x.best ? ' (best)' : x.worst ? ' (lowest)' : ''}`, x.stats.lots, pct(x.stats.contamPct), x.stats.kgPerBlock === null ? '-' : kgf(x.stats.kgPerBlock, 2), pct(x.stats.be), days(x.stats.daysToPin)])} />
          ) : (
            <BarList rows={rows.filter((x) => x.stats.be !== null).slice(0, 16).map((x) => ({ key: x.key || 'none', label: name(x), value: Math.round(x.stats.be! * 10) / 10, color: x.worst ? '#9AA39E' : GROW.color, note: `${x.stats.yieldLots} finished ${x.stats.yieldLots === 1 ? 'lot' : 'lots'} · ${pct(x.stats.contamPct)} lost${x.best ? ' · best' : x.worst ? ' · lowest' : ''}` }))} fmt={(v) => `${v}%`} />
          )}
          {!table && rows.length > 0 && rows.every((x) => x.stats.be === null) && <p className="muted">No finished lots yet in this view: BE% counts a lot once all its flushes are in.</p>}
          <p className="small muted">Only finished lots count for BE% and kilos a block (every flush picked, or marked spent). Lost counts every logged loss over blocks knocked.{dim === 'WORKER' ? ' Who knocked is the initials on the lot; picking is below.' : ''}</p>
        </div>
      </Card>
      {dim === 'WORKER' && pickers.length > 0 && (
        <Card title="Kilos picked by initials">
          <BarList rows={pickers.map((p) => ({ key: p.who, label: plain(p.who), value: Math.round(p.kg * 10) / 10, color: GROW.color, note: `${p.picks} picks, ${p.lots} lots` }))} fmt={(v) => `${v} kg`} />
        </Card>
      )}
    </>
  )
}

// ---------- flush test ----------

function FlushesTab({ f }: { f: Farm }) {
  const s = useSave()
  const p = usePractice()
  const species = useSpeciesChips(f.rec.recs)
  const [sp, setSp] = useState(species[0] ?? '')
  if (!sp) return <Empty text="No block lots yet. Every crop starts in test: log every flush, mark the lot spent when the blocks stop, and this shows what each flush adds." />
  const t = flushTest(f.rec.recs, sp)
  const committed = p.flushPlan[sp]
  const nm = speciesLook(sp).name
  const commit = (n: number | null) => {
    const plan = { ...p.flushPlan }
    if (n === null) delete plan[sp]
    else plan[sp] = n
    void s.run(n === null ? `${nm.toUpperCase()} BACK IN FLUSH TEST` : `${nm.toUpperCase()}: ${n} FLUSHES COMMITTED`, () => savePractice(s.store, p, { flushPlan: plan }), () => (n === null ? `${nm} is back in test.` : `${nm}: lots finish after ${n} ${n === 1 ? 'flush' : 'flushes'}.`))
  }
  return (
    <>
      {t.suggest !== null && committed === undefined && <Attn kind="Ready to decide" what={`${nm}: ${t.finished} finished lots suggest ${t.suggest} ${t.suggest === 1 ? 'flush' : 'flushes'}.`} detail="Each flush up to there still gives at least 15% of flush 1 (a guess). Commit below, or keep testing." action={`Commit ${t.suggest}`} onAction={() => commit(t.suggest)} />}
      <Card title="How many flushes is each crop worth?">
        <div className="d-stack">
          <FilterChips label="Species" value={sp} onPick={setSp} options={species.map((k) => ({ id: k, label: `${speciesLook(k).name} · ${p.flushPlan[k] ? `${p.flushPlan[k]} fl` : 'test'}` }))} />
          <p className="small muted">{committed ? `${nm} is committed to ${committed} ${committed === 1 ? 'flush' : 'flushes'}: a lot is finished after that many.` : `${nm} is in test: lots stay open for up to ${TEST_FLUSH_MAX} flushes. Mark a lot spent when its blocks stop.`}</p>
          {t.rows.length ? (
            <>
              <BarChart bars={t.rows.map((x) => ({ key: String(x.flush), label: `Flush ${x.flush}`, value: Math.round(x.kgPerBlock * 100) / 100, read: `Flush ${x.flush}: ${kgf(x.kgPerBlock, 2)} a block, ${pct(x.sharePct)} of the crop${x.vsFirstPct !== null && x.flush > 1 ? `, ${pct(x.vsFirstPct)} of flush 1` : ''}${x.gapDays !== null ? `, ${Math.round(x.gapDays)} days after the one before` : ''}` }))} color={GROW.color} fmt={(v) => `${v} kg`} label={`${nm}: kilos a block on each flush`} height={170} />
              <MiniTable head={['Flush', 'Lots', 'A block', 'Of flush 1', 'Of the crop', 'Days after']} rows={t.rows.map((x) => [x.flush, x.lots, kgf(x.kgPerBlock, 2), pct(x.vsFirstPct), pct(x.sharePct), x.gapDays === null ? '-' : Math.round(x.gapDays)])} />
            </>
          ) : (
            <p className="muted">No finished lot yet. Keep logging every flush, then mark the lot spent.</p>
          )}
          <p className="small muted">{t.finished} finished {t.finished === 1 ? 'lot' : 'lots'}{t.open ? `, ${t.open} still picking` : ''}. {t.suggest === null ? 'A suggestion shows once 3 lots are finished.' : `Suggested: ${t.suggest} ${t.suggest === 1 ? 'flush' : 'flushes'}.`}</p>
          <Segmented label="Flushes to pick" value={committed === undefined ? 'test' : String(committed)} onPick={(v) => commit(v === 'test' ? null : Number(v))} options={[{ id: 'test', label: 'Test' }, ...Array.from({ length: TEST_FLUSH_MAX }, (_, i) => ({ id: String(i + 1), label: String(i + 1) }))]} />
        </div>
      </Card>
    </>
  )
}

// ---------- strain trials ----------

function TrialsTab({ f }: { f: Farm }) {
  const [add, setAdd] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const trials = useMemo(() => [...f.rec.trials].sort((a, b) => (a.status === b.status ? b.started_on.localeCompare(a.started_on) : a.status === 'running' ? -1 : 1)), [f.rec.trials])
  const t = open ? trials.find((x) => x.id === open) ?? null : null
  return (
    <Card title="Strain trials" right={<Btn sm kind="outline" onClick={() => setAdd(true)}>New trial</Btn>}>
      <p className="small muted">Two or more strains of one species side by side: same substrate, same knock day, same room. Then add their lots.</p>
      {trials.length ? (
        <div className="d-list">
          {trials.map((x) => {
            const v = trialVerdict(trialArms(x, f.rec.recs, f.rec.strains))
            return (
              <button key={x.id} type="button" className="d-row" onClick={() => setOpen(x.id)}>
                <SpeciesBadge species={x.species_key} />
                <span style={{ flex: 1, display: 'flex', flexDirection: 'column', textAlign: 'left' }}>
                  <b>{x.name}</b>
                  <span className="small muted">{plain(v.text)}</span>
                </span>
                <span className="d-chip">{x.status === 'done' ? `Done ${dayShort(x.ended_on)}` : `Since ${dayShort(x.started_on)}`}</span>
              </button>
            )
          })}
        </div>
      ) : (
        <Empty text="No trials yet." action="New trial" onAction={() => setAdd(true)} />
      )}
      {add && <NewTrial f={f} onClose={() => setAdd(false)} />}
      {t && <TrialSheet t={t} f={f} onClose={() => setOpen(null)} />}
    </Card>
  )
}

function NewTrial({ f, onClose }: { f: Farm; onClose: () => void }) {
  const s = useSave()
  const species = SPECIES.filter((x) => x.cat || x.plan)
  return (
    <SheetForm
      title="New strain trial"
      section={GROW}
      today={f.today}
      initial={{ name: '', species: species[0]?.id ?? '', q: '' }}
      fields={[
        { kind: 'text', key: 'name', label: 'Name', placeholder: 'Blue oyster BO-01 vs BO-02' },
        { kind: 'pick', key: 'species', label: 'Species', options: species.map((x) => ({ id: x.id, label: speciesLook(x.id).name })) },
        { kind: 'text', key: 'q', label: 'What do you want to know', optional: true },
      ]}
      label={(v) => `TRIAL ${sv(v, 'name').trim().toUpperCase()} STARTED`}
      save={(v) => createTrial(s.store, { name: sv(v, 'name'), species_key: sv(v, 'species'), question: sv(v, 'q') })}
      done={(v) => `Trial ${sv(v, 'name').trim()} started. Add its lots.`}
      onClose={onClose}
    />
  )
}

function TrialSheet({ t, f, onClose }: { t: StrainTrial; f: Farm; onClose: () => void }) {
  const s = useSave()
  const r = f.rec
  const arms = useMemo(() => trialArms(t, r.recs, r.strains), [t, r.recs, r.strains])
  const verdict = trialVerdict(arms)
  const mine = r.recs.filter((c) => c.lot.trial_id === t.id)
  const free = r.recs.filter((c) => c.lot.species_key === t.species_key && !c.lot.trial_id && c.lot.status !== 'lost').sort((a, b) => b.lot.knock_date.localeCompare(a.lot.knock_date)).slice(0, 30)
  const [pick, setPick] = useState<string[]>([])
  const code = (id: string | null) => r.strains.find((x) => x.id === id)?.code ?? 'no strain'
  const mark = (best: boolean, v: string) => (best ? `${v} ▲` : v)
  return (
    <Overlay
      title={t.name}
      onClose={onClose}
      foot={
        <>
          {mine.length > 0 && t.status === 'running' && <TwoTap kind="outline" sm={false} onYes={() => void s.run('LOTS TAKEN OUT OF TRIAL', () => bulkLots(s.store, mine.map((c) => c.lot), { trialId: null }, r.losses), () => 'Lots taken out of the trial.')}>Take all lots out</TwoTap>}
          <Btn kind="outline" onClick={() => void s.run(t.status === 'running' ? 'TRIAL CLOSED' : 'TRIAL REOPENED', () => closeTrial(s.store, t, t.status === 'running'), () => (t.status === 'running' ? 'Trial closed.' : 'Trial reopened.'))}>{t.status === 'running' ? 'Close the trial' : 'Reopen'}</Btn>
          {t.status === 'running' && <Btn kind="primary" disabled={!pick.length || s.busy} onClick={async () => { const ok = await s.run(`${pick.length} LOTS ADDED TO TRIAL`, () => bulkLots(s.store, r.lots.filter((l) => pick.includes(l.id)), { trialId: t.id }, r.losses), () => `${pick.length} ${pick.length === 1 ? 'lot' : 'lots'} added.`); if (ok) setPick([]) }}>Add {pick.length || ''} {pick.length === 1 ? 'lot' : 'lots'}</Btn>}
        </>
      }
    >
      <div className="d-stack">
        <p className="small muted">{speciesLook(t.species_key).name} · {t.status === 'done' ? `done ${dayShort(t.ended_on)}` : `running since ${dayShort(t.started_on)}`}{t.question ? ` · ${t.question}` : ''}</p>
        <p className={verdict.warn ? 'd-note-soon' : ''}><b>{plain(verdict.text)}</b></p>
        {arms.length ? (
          <MiniTable head={['Strain', 'Lots', 'BE%', 'A block', 'To pins', 'Lost']} rows={arms.map((a) => [plain(a.label), a.stats.lots, mark(a.bestBe, pct(a.stats.be)), mark(a.bestKg, a.stats.kgPerBlock === null ? '-' : kgf(a.stats.kgPerBlock, 2)), mark(a.bestPin, days(a.stats.daysToPin)), mark(a.bestContam, pct(a.stats.contamPct))])} />
        ) : (
          <p className="muted">No lots in this trial yet.</p>
        )}
        {mine.length > 0 && <p className="small muted">Lots: {mine.map((c) => `${c.lot.lot_code} (${code(c.lot.strain_id)})`).join(', ')}</p>}
        {t.status === 'running' && (
          <Card title={`Add lots of ${speciesLook(t.species_key).name}`}>
            {free.length ? (
              <div>
                {free.map((c) => (
                  <CheckRow key={c.lot.id} on={pick.includes(c.lot.id)} onChange={(on) => setPick((p) => (on ? [...p, c.lot.id] : p.filter((x) => x !== c.lot.id)))} label={`${c.lot.lot_code} · ${code(c.lot.strain_id)} · knocked ${dayShort(c.lot.knock_date)}`} />
                ))}
              </div>
            ) : (
              <p className="muted">No free lots of this species.</p>
            )}
          </Card>
        )}
      </div>
    </Overlay>
  )
}

// ---------- knock chart ----------

function KnockTab({ f }: { f: Farm }) {
  const [n, setN] = useState(8)
  const [table, setTable] = useState(false)
  const s = useMemo(() => knockChart(f.rec.lots, f.today, (sp) => expectFor(sp).kgPerBlock, n), [f.rec.lots, f.today, n])
  const rows = [...s.rows].sort((a, b) => bySpeciesOrder(a.species, b.species))
  const stacks = s.weeks.map((w, i) => {
    const parts = rows.filter((x) => x.byWeek[i] > 0).map((x) => ({ key: x.species, value: x.byWeek[i], color: speciesLook(x.species).color, name: speciesLook(x.species).name }))
    return { key: w.week, label: dayShort(w.monday), parts, read: `Week of ${dayShort(w.monday)}: ${s.totals[i]} blocks${parts.length ? ` (${parts.map((p) => `${p.name} ${p.value}`).join(', ')})` : ''}` }
  })
  return (
    <Card
      title="Blocks knocked by week"
      right={<ChartTools asTable={table} onTable={setTable} csv={{ name: 'knock-chart', rows: [['Species', ...s.weeks.map((w) => w.monday), 'Total', 'Average 4 weeks', 'Expected kg'], ...rows.map((x) => [speciesLook(x.species).name, ...x.byWeek, x.total, Math.round(x.avg4 * 10) / 10, x.expectedKg === undefined ? '' : Math.round(x.expectedKg)])] }} />}
    >
      <div className="d-stack">
        <Segmented label="Weeks" value={n} onPick={setN} options={[4, 8, 13, 26].map((k) => ({ id: k, label: `${k} wk` }))} />
        {!s.rows.length ? (
          <p className="muted">Nothing knocked in these weeks yet.</p>
        ) : table ? (
          <MiniTable head={['Species', 'Blocks', 'Average a week (4 wk)', 'Expected kg']} rows={[...rows.map((x) => [speciesLook(x.species).name, x.total, x.avg4.toFixed(0), x.expectedKg === undefined ? '-' : Math.round(x.expectedKg)]), ['All', s.grand, s.avg4.toFixed(0), Math.round(s.expectedKg ?? 0)]]} />
        ) : (
          <StackChart stacks={stacks} label="Blocks knocked by week and species" />
        )}
        <div className="d-facts wide">
          <div><b>{s.grand.toLocaleString('en-US')}</b><span>blocks in {n} weeks</span></div>
          <div><b>{s.avg4.toFixed(0)}</b><span>a week, last 4 weeks</span></div>
          <div><b>{kgf(s.expectedKg ?? 0, 0)}</b><span>expected from them, at Catawba's kilos a block</span></div>
        </div>
        <p className="small muted">Catawba's inoculation chart: blocks knocked per species for each knock week, and the kilos they should give.</p>
      </div>
    </Card>
  )
}
