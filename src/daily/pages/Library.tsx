import { useEffect, useMemo, useRef, useState } from 'react'
import { FRUIT_ROOM_C, SPECIES, fruitVerdict, planBags, srcLabel } from '../../data/species'
import type { Fact, Species } from '../../data/species/types'
import { frequencyText, planTotal } from '../../data/cropplan'
import { HAZARDS, hazardById } from '../../data/hazards'
import type { Hazard, Kind, Stage } from '../../data/hazards/types'
import { COLOURS, COLOUR_LABEL, KIND_LABEL, KIND_NOTE, KIND_ORDER, PLACES, PLACE_LABEL, SMELLS, SMELL_LABEL, STAGES, STAGE_LABEL, TEXTURES, TEXTURE_LABEL, diagnose, lossCounts, unnamedLosses, noClues, type Clues, type HazardLog, type LotLoss } from '../../lib/hazard'
import { LB_TO_KG } from '../../lib/runplan'
import { useTable } from '../../store/StoreContext'
import { MANUAL_ON, markFact, resolveRef, useManual } from '../../manual/load'
import { linkTarget } from '../../manual/Manual'
import type { ManualData } from '../../manual/types'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useIntent, useNav } from '../nav/route'
import { Btn, Card, Empty, FilterChips, Kpi, ListPicker, Overlay, Tabs, usePhone } from '../ui/kit'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { speciesLook, bySpeciesOrder } from '../species'
import { plain } from '../plain'

// Library: species files, contaminants and pests, the textbook. All facts come from Joseph's own sources
// (src/data/species, src/data/hazards, the textbook build); nothing is filled from outside them.

const GREY = sectionById('library').color
const kgOfLb = (lb: number) => (lb * LB_TO_KG).toFixed(2)

// ---------- facts ----------

const FLAG: Record<string, { word: string; color: string; bg: string }> = {
  nodata: { word: 'Not in the sources', color: 'var(--d-ink-2)', bg: 'var(--d-sunken)' },
  ctx: { word: 'Another farm', color: '#1D4ED8', bg: '#E8EEFD' },
  conflict: { word: 'Sources differ', color: 'var(--d-soon)', bg: 'var(--d-soon-tint)' },
}

/** A list of sourced facts: label, sentence, flag, and the sources behind it. */
export function FactList({ facts, onHazard }: { facts: Fact[]; onHazard?: (id: string) => void }) {
  const nav = useNav()
  if (!facts.length) return <p className="small muted">Nothing in the sources for this part yet.</p>
  return (
    <div className="d-sfacts">
      {facts.map((f, i) => {
        const flag = f.f ? FLAG[f.f] : null
        const hz = f.hz ? hazardById(f.hz) : null
        return (
          <div key={i} className="d-sfact">
            {f.k && <div className="k">{f.k}</div>}
            <div className="v">
              {f.v === '' ? 'No textbook sentence on file yet. The source ids still apply.' : f.v ?? 'Not in the sources.'}
              {flag && (
                <span className="d-chip" style={{ background: flag.bg, color: flag.color, marginLeft: 8 }}>
                  {flag.word}
                </span>
              )}
            </div>
            {f.n && <div className="small muted">{f.n}</div>}
            {(f.s?.length || f.w?.length || hz) && (
              <div className="src">
                {f.s?.map((s) => (
                  <button key={s} type="button" className="d-srcchip" title={srcLabel(s)} onClick={() => /^F\d\d-\d{4}$/.test(s) && nav.go('textbook', `ref:${s}`)}>
                    {s}
                  </button>
                ))}
                {f.w?.slice(0, 3).map((w) => (
                  <span key={w} className="d-srcchip vid" title="Video or podcast, with the time">
                    ▶ {w}
                  </span>
                ))}
                {hz && onHazard && (
                  <button type="button" className="d-link small" onClick={() => onHazard(hz.id)}>
                    Open {plain(hz.name)}
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ---------- species ----------

type STab = 'overview' | 'growing' | 'timeline' | 'climate' | 'yield' | 'hazards' | 'notes' | 'sources'

export function SpeciesFiles({ f }: { f: Farm }) {
  const nav = useNav()
  const intent = useIntent()
  const list = useMemo(() => [...SPECIES].sort((a, b) => bySpeciesOrder(a.id, b.id)), [])
  const [id, setId] = useState(intent?.startsWith('open:') ? intent.slice(5) : list.find((s) => planBags(s))?.id ?? list[0].id)
  const [tab, setTab] = useState<STab>('overview')
  const sp = list.find((s) => s.id === id) ?? list[0]
  const bags = planBags(sp)
  const verdict = fruitVerdict(sp.fruitC)
  const strains = f.rec.strains.filter((s) => s.species_key === sp.id)
  const live = f.rows.filter((r) => r.lot.species_key === sp.id)
  const pick = (k: string) => (setId(k), setTab('overview'))
  const openHz = (hid: string) => nav.go('hazard', `open:${hid}`)
  const facts: Record<STab, Fact[]> = { overview: sp.overview, growing: sp.cultivation, timeline: sp.timeline, climate: sp.climate, yield: sp.yield_, hazards: sp.hazards, notes: sp.notes, sources: [] }
  const all = [sp.overview, sp.cultivation, sp.timeline, sp.climate, sp.yield_, sp.hazards, sp.notes].flat()
  const ids = new Map<string, number>()
  all.forEach((x) => x.s?.forEach((s) => ids.set(s, (ids.get(s) ?? 0) + 1)))
  return (
    <Page title="Species files" sub="What the sources say about growing each species, with Catawba's real figures first.">
      <FilterChips label="Species" value={sp.id} onPick={pick} options={list.map((s) => ({ id: s.id, label: <span className="d-spchip"><i style={{ background: speciesLook(s.id).color }} />{speciesLook(s.id).name}{planBags(s) ? '' : ' ·'}</span> }))} />
      <p className="small muted" style={{ marginTop: -4 }}>A dot after the name means it is not in the crop plan now.</p>
      <Card>
        <div className="d-sphead">
          <span className="sw" style={{ background: speciesLook(sp.id).color }}>{speciesLook(sp.id).code}</span>
          <div>
            <h2>{speciesLook(sp.id).name}</h2>
            <p className="small muted">{sp.latin ? <i>{sp.latin}</i> : 'Latin name not in the sources'} · {plain(sp.blurb)}</p>
          </div>
        </div>
      </Card>
      <div className="d-grid kpi">
        <Kpi label="In the crop plan" value={bags ? `${bags} bags` : 'No'} color={GREY} sentence={bags ? `Of ${planTotal()}, ${(frequencyText(sp.id) ?? '').toLowerCase()}.` : 'Add it in the run planner.'} />
        <Kpi label="Knock to first pick" value={sp.cat ? `${sp.cat.d} days` : '-'} color={GREY} sentence={sp.cat ? `Catawba, most lots ${sp.cat.dr} days.` : 'No Catawba figure.'} />
        <Kpi label="Kilos a block" value={sp.cat ? `${kgOfLb(sp.cat.lb)} kg` : '-'} color={GREY} sentence={sp.cat ? `Catawba real, plans on ${kgOfLb(sp.cat.plan)} kg.` : 'No Catawba figure.'} />
        <Kpi label="Our lots now" value={String(live.length)} color={GREY} sentence={`${strains.length} ${strains.length === 1 ? 'strain' : 'strains'} on file.`} onClick={live.length ? () => nav.go('lots') : undefined} />
      </div>
      <Card title="Fruiting temperature against our room">
        <TempBar sp={sp} />
        <p className="small" style={{ color: verdict.level === 'conflict' ? 'var(--d-soon)' : undefined }}>{plain(verdict.text).replace(/(\d+) c\b/gi, '$1 °C')}.</p>
      </Card>
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'overview', label: 'Overview' },
          { id: 'growing', label: 'Growing' },
          { id: 'timeline', label: 'Timeline' },
          { id: 'climate', label: 'Climate' },
          { id: 'yield', label: 'Yield' },
          { id: 'hazards', label: 'Hazards' },
          { id: 'notes', label: 'Notes' },
          { id: 'sources', label: 'Sources' },
        ]}
      />
      {tab === 'timeline' && <DayBars facts={sp.timeline} />}
      {tab !== 'sources' && (
        <Card>
          <FactList facts={facts[tab]} onHazard={openHz} />
        </Card>
      )}
      {tab === 'hazards' && strains.length > 0 && <p className="small muted">Strains on file: {strains.map((s) => s.code).join(', ')}.</p>}
      {tab === 'sources' && (
        <Card title={`${ids.size} sources behind ${all.length} facts`}>
          <p className="small muted" style={{ marginTop: 0 }}>{all.filter((x) => x.f === 'nodata').length} gaps and {all.filter((x) => x.f === 'conflict').length} places where sources differ. Growing facts come only from Joseph's own files; Cap n Stem's word is final, and other farms show as context. Tap a fact id to open it in the textbook.</p>
          <div className="src" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {[...ids.entries()].sort().map(([s, n]) => (
              <button key={s} type="button" className="d-srcchip" title={srcLabel(s)} onClick={() => /^F\d\d-\d{4}$/.test(s) && nav.go('textbook', `ref:${s}`)}>
                {s} · {n}
              </button>
            ))}
          </div>
        </Card>
      )}
    </Page>
  )
}

function TempBar({ sp }: { sp: Species }) {
  const t = sp.fruitC
  const lo = 8
  const hi = 30
  const x = (c: number) => ((c - lo) / (hi - lo)) * 100
  return (
    <div className="d-tempbar" role="img" aria-label={`Fruiting range against the ${FRUIT_ROOM_C} °C room`}>
      <div className="track">
        {t?.range?.map(([a, b], i) => <i key={`r${i}`} className="range" style={{ left: `${x(a)}%`, width: `${x(b) - x(a)}%` }} />)}
        {t?.ideal?.map(([a, b], i) => <i key={`i${i}`} className="ideal" style={{ left: `${x(a)}%`, width: `${x(b) - x(a)}%` }} />)}
        {t?.best != null && <i className="best" style={{ left: `${x(t.best)}%` }} />}
        <b className="room" style={{ left: `${x(FRUIT_ROOM_C)}%` }}>
          <span>Room {FRUIT_ROOM_C}°</span>
        </b>
      </div>
      <div className="ax">
        {[10, 15, 20, 25, 30].map((c) => (
          <span key={c} style={{ left: `${x(c)}%` }}>
            {c}°
          </span>
        ))}
      </div>
      <div className="d-legend">
        <span><i style={{ background: 'var(--d-sec-tint)', border: '1px solid var(--d-sec)' }} />Range the sources state</span>
        <span><i style={{ background: 'var(--d-sec)' }} />Ideal</span>
      </div>
    </div>
  )
}

function DayBars({ facts }: { facts: Fact[] }) {
  const bars = facts.filter((x) => x.d)
  if (!bars.length) return null
  const max = Math.max(...bars.map((x) => x.d![1]))
  return (
    <Card title="Days at each stage">
      <div className="d-daybars">
        {bars.map((x, i) => (
          <div key={i} className="row">
            <span className="k">{x.k}</span>
            <span className="track">
              <i style={{ width: `${(x.d![0] / max) * 100}%` }} />
              {x.d![1] > x.d![0] && <i className="ext" style={{ left: `${(x.d![0] / max) * 100}%`, width: `${((x.d![1] - x.d![0]) / max) * 100}%` }} />}
            </span>
            <b className="num">{x.d![0] === x.d![1] ? `${x.d![0]} d` : `${x.d![0]} to ${x.d![1]} d`}</b>
          </div>
        ))}
      </div>
      <p className="small muted">The lighter part is the spread the sources give.</p>
    </Card>
  )
}

// ---------- contaminants and pests ----------

type HTab = 'list' | 'what' | 'losses'
const kindWord = (k: Kind) => plain(KIND_LABEL[k]).replace(/^Water \+ room$/, 'Water and room').replace(/^Not contam$/, 'Not contamination')

export function Hazards(_: { f: Farm }) {
  const intent = useIntent()
  const [tab, setTab] = useState<HTab>(intent === 'tab:what' ? 'what' : intent === 'tab:losses' ? 'losses' : 'list')
  const [open, setOpen] = useState<string | null>(intent?.startsWith('open:') ? intent.slice(5) : null)
  const [kind, setKind] = useState<Kind | 'all'>('all')
  const [stage, setStage] = useState<Stage | 'all'>('all')
  const [clues, setClues] = useState<Clues>({})
  const logs = useTable<HazardLog>('hazard_logs')
  const lotLoss = useTable<LotLoss>('lot_losses')
  const counts = useMemo(() => lossCounts(logs, lotLoss), [logs, lotLoss])
  const unnamed = useMemo(() => unnamedLosses(logs, lotLoss), [logs, lotLoss])
  const list = HAZARDS.filter((h) => (kind === 'all' || h.kind === kind) && (stage === 'all' || h.stages.includes(stage))).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name))
  const matches = useMemo(() => (noClues(clues) ? [] : diagnose(clues).slice(0, 8)), [clues])
  const top = [...counts.entries()].sort((a, b) => b[1].bags - a[1].bags)
  return (
    <Page title="Contaminants and pests" sub="Spot it, find the cause, treat it, and stop it coming back. Check 'not contamination' before you throw anything away.">
      <div className="d-grid kpi">
        <Kpi label="In the index" value={String(HAZARDS.length)} color={GREY} sentence={`${HAZARDS.filter((h) => h.kind === 'notcontam').length} of them look wrong but are not.`} />
        <Kpi label="Losses logged" value={String([...counts.values()].reduce((n, c) => n + c.events, 0))} color={GREY} sentence={`${[...counts.values()].reduce((n, c) => n + c.bags, 0)} bags or blocks named.`} onClick={() => setTab('losses')} />
        <Kpi label="Not named yet" value={String(unnamed.events)} color={unnamed.events ? 'var(--d-soon)' : GREY} sentence={unnamed.events ? `${unnamed.bags} bags or blocks with no cause.` : 'Every loss has a cause.'} />
        <Kpi label="Worst so far" value={top[0] ? plain(hazardById(top[0][0])?.name ?? top[0][0]) : '-'} color={GREY} sentence={top[0] ? `${top[0][1].bags} bags or blocks.` : 'Nothing logged yet.'} />
      </div>
      <Tabs value={tab} onPick={setTab} options={[{ id: 'list', label: 'The index' }, { id: 'what', label: 'What is this?' }, { id: 'losses', label: 'Our losses' }]} />
      {tab === 'list' && (
        <>
          <FilterChips label="Kind" value={kind} onPick={setKind} options={[{ id: 'all', label: 'All' }, ...KIND_ORDER.filter((k) => HAZARDS.some((h) => h.kind === k)).map((k) => ({ id: k, label: kindWord(k) }))]} />
          <FilterChips label="Where it hits" value={stage} onPick={setStage} options={[{ id: 'all', label: 'Any stage' }, ...STAGES.map((s) => ({ id: s, label: plain(STAGE_LABEL[s]) }))]} />
          {kind !== 'all' && KIND_NOTE[kind] && <p className="small muted">{plain(KIND_NOTE[kind]!)}</p>}
          <div className="d-grid cards">
            {list.map((h) => (
              <HazardCard key={h.id} h={h} n={counts.get(h.id)?.bags ?? 0} onOpen={() => setOpen(h.id)} />
            ))}
          </div>
        </>
      )}
      {tab === 'what' && (
        <>
          <Card title="What do you see?">
            <p className="small muted" style={{ marginTop: 0 }}>Pick what fits. Stage narrows the list; each other clue scores. Tap a picked chip again to clear it.</p>
            <ClueRow label="Where in the process" value={clues.stage} opts={STAGES.map((s) => ({ id: s, label: plain(STAGE_LABEL[s]) }))} onPick={(v) => setClues({ ...clues, stage: v as Stage | undefined })} />
            <ClueRow label="Colour" value={clues.colour} opts={COLOURS.map((s) => ({ id: s, label: plain(COLOUR_LABEL[s]) }))} onPick={(v) => setClues({ ...clues, colour: v as Clues['colour'] })} />
            <ClueRow label="Smell" value={clues.smell} opts={SMELLS.map((s) => ({ id: s, label: plain(SMELL_LABEL[s]) }))} onPick={(v) => setClues({ ...clues, smell: v as Clues['smell'] })} />
            <ClueRow label="Feel" value={clues.texture} opts={TEXTURES.map((s) => ({ id: s, label: plain(TEXTURE_LABEL[s]) }))} onPick={(v) => setClues({ ...clues, texture: v as Clues['texture'] })} />
            <ClueRow label="Where on it" value={clues.place} opts={PLACES.map((s) => ({ id: s, label: plain(PLACE_LABEL[s]) }))} onPick={(v) => setClues({ ...clues, place: v as Clues['place'] })} />
            {!noClues(clues) && <Btn sm kind="quiet" onClick={() => setClues({})}>Clear all</Btn>}
          </Card>
          {noClues(clues) ? null : matches.length ? (
            <Card title="Most likely first">
              <div className="d-sfacts">
                {matches.map((m) => (
                  <button key={m.h.id} type="button" className="d-sfact d-rowbtn" onClick={() => setOpen(m.h.id)}>
                    <div className="k">{kindWord(m.h.kind)}</div>
                    <div className="v">
                      <b>{plain(m.h.name)}</b>
                    </div>
                    <div className="small muted">
                      {m.hits.length ? `Fits: ${m.hits.map((x) => plain(x).toLowerCase()).join(', ')}.` : 'Fits the stage.'}
                      {m.misses.length ? ` Does not fit: ${m.misses.map((x) => plain(x).toLowerCase()).join(', ')}.` : ''}
                    </div>
                  </button>
                ))}
              </div>
            </Card>
          ) : (
            <Card>
              <p className="small muted">Nothing in the index fits all of that. Try fewer clues.</p>
            </Card>
          )}
        </>
      )}
      {tab === 'losses' && (
        <RecordTable
          rows={top}
          rowKey={([k]) => k}
          noun="causes"
          title={([k]) => plain(hazardById(k)?.name ?? k)}
          onRow={([k]) => setOpen(k)}
          empty={<Empty text="No losses named yet. When a culture, grain run or lot is lost, the form asks what it was." />}
          cols={[
            { key: 'n', label: 'What it was', cell: ([k]) => plain(hazardById(k)?.name ?? k), val: ([k]) => hazardById(k)?.name ?? k },
            { key: 'k', label: 'Kind', cell: ([k]) => (hazardById(k) ? kindWord(hazardById(k)!.kind) : '-'), val: ([k]) => hazardById(k)?.kind ?? '' },
            { key: 'e', label: 'Times', cell: ([, c]) => c.events, val: ([, c]) => c.events, right: true },
            { key: 'b', label: 'Bags or blocks', cell: ([, c]) => c.bags, val: ([, c]) => c.bags, right: true },
          ]}
        />
      )}
      {open && hazardById(open) && <HazardSheet h={hazardById(open)!} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </Page>
  )
}

function ClueRow({ label, value, opts, onPick }: { label: string; value: string | undefined; opts: { id: string; label: string }[]; onPick: (v: string | undefined) => void }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="d-subhead">{label}</div>
      <div className="d-chips" role="group" aria-label={label}>
        {opts.map((o) => (
          <button key={o.id} type="button" className={`d-fchip${value === o.id ? ' on' : ''}`} aria-pressed={value === o.id} onClick={() => onPick(value === o.id ? undefined : o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function HazardCard({ h, n, onOpen }: { h: Hazard; n: number; onOpen: () => void }) {
  return (
    <button type="button" className="d-hzcard" onClick={onOpen}>
      <span className="k">{kindWord(h.kind)}</span>
      <b>{plain(h.name)}</b>
      {h.aka && <span className="small muted">{plain(h.aka)}</span>}
      <span className="small">{h.spot[0]?.v ?? ''}</span>
      <span className="small muted">
        {h.stages.map((s) => plain(STAGE_LABEL[s]).toLowerCase()).join(', ')}
        {n ? ` · ${n} lost here` : ''}
      </span>
    </button>
  )
}

function HazardSheet({ h, onClose, onOpen }: { h: Hazard; onClose: () => void; onOpen: (id: string) => void }) {
  const nav = useNav()
  const parts: [string, Fact[]][] = [
    ['How to spot it', h.spot],
    ['Looks like', h.look],
    ['What causes it', h.cause],
    ['What to do', h.treat],
    ['How to stop it', h.prevent],
    ['Species at risk', h.risk],
  ]
  return (
    <Overlay title={plain(h.name)} onClose={onClose}>
      <p className="small muted" style={{ marginTop: 0 }}>
        {kindWord(h.kind)}
        {h.aka ? ` · also called ${plain(h.aka)}` : ''} · hits {h.stages.map((s) => plain(STAGE_LABEL[s]).toLowerCase()).join(', ')}
      </p>
      <div className="d-kv d-kv-stack">
        <div>
          <span>Clues</span>
          <b>
            Colour {h.colours.map((c) => plain(COLOUR_LABEL[c]).toLowerCase()).join(', ') || 'not stated'}. Smell {h.smells.map((c) => plain(SMELL_LABEL[c]).toLowerCase()).join(', ') || 'not stated'}. Feel {h.textures.map((c) => plain(TEXTURE_LABEL[c]).toLowerCase()).join(', ') || 'not stated'}.
          </b>
        </div>
        {h.species.length > 0 && (
          <div>
            <span>Most at risk</span>
            <b>
              {h.species.map((k, i) => (
                <span key={k}>
                  {i ? ', ' : ''}
                  <button type="button" className="d-link" onClick={() => nav.go('species', `open:${k}`)}>
                    {speciesLook(k).name}
                  </button>
                </span>
              ))}
            </b>
          </div>
        )}
      </div>
      {parts
        .filter(([, fs]) => fs.length)
        .map(([t, fs]) => (
          <div key={t}>
            <div className="d-subhead">{t}</div>
            <FactList facts={fs} onHazard={onOpen} />
          </div>
        ))}
      {h.w.length > 0 && <p className="small muted">Nearest videos: {h.w.slice(0, 5).join('; ')}.</p>}
    </Overlay>
  )
}

// ---------- textbook ----------

const PLACE_KEY = 'mycol.daily.book.v1'
interface BookAt {
  chapter: string
  anchor?: string
  fact?: string
  n: number
}

export function Textbook(_: { f: Farm }) {
  const state = useManual(true)
  if (!MANUAL_ON || state.status === 'locked')
    return (
      <Page title="Textbook">
        <Card>
          <p>The textbook opens only in the farm's own copy once the login is linked.</p>
        </Card>
      </Page>
    )
  if (state.status === 'loading')
    return (
      <Page title="Textbook">
        <p className="muted">Opening the textbook…</p>
      </Page>
    )
  if (state.status === 'missing')
    return (
      <Page title="Textbook">
        <Card>
          <p>{plain(state.why)}</p>
        </Card>
      </Page>
    )
  return <Reader data={state.data} />
}

function Reader({ data }: { data: ManualData }) {
  const intent = useIntent()
  const phone = usePhone()
  const nav = useNav()
  const [at, setAt] = useState<BookAt>(() => {
    if (intent?.startsWith('ref:')) {
      const r = resolveRef(data, intent.slice(4))
      if (r) return { chapter: r.chapter.id, anchor: r.anchor, fact: r.fact, n: 1 }
    }
    try {
      const s = JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? 'null') as BookAt | null
      if (s?.chapter) return { chapter: s.chapter, n: 1 }
    } catch {
      /* none */
    }
    return { chapter: data.chapters[0].id, n: 1 }
  })
  const [toc, setToc] = useState(false)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ chapter: string; anchor?: string; title: string; where: string }[] | null>(null)
  const body = useRef<HTMLElement>(null)
  const chapter = data.chapters.find((c) => c.id === at.chapter) ?? data.chapters[0]
  const ci = data.chapters.indexOf(chapter)
  const html = useMemo(() => ({ __html: chapter.html }), [chapter])
  const go = (p: Omit<BookAt, 'n'>) => setAt((a) => ({ ...p, n: a.n + 1 }))
  useEffect(() => {
    try {
      sessionStorage.setItem(PLACE_KEY, JSON.stringify({ chapter: at.chapter }))
    } catch {
      /* blocked */
    }
  }, [at.chapter])
  useEffect(() => {
    if (intent?.startsWith('ref:')) nav.clearIntent()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    const el = body.current
    if (!el) return
    el.querySelectorAll('.hit,.flash').forEach((e) => e.classList.remove('hit', 'flash'))
    if (at.fact) markFact(el, at.fact)
    const target = at.anchor ? el.querySelector<HTMLElement>(`[id="${at.anchor}"]`) : null
    const fact = el.querySelector<HTMLElement>('.hit')
    if (fact) fact.scrollIntoView({ block: 'center' })
    else if (target) (target.scrollIntoView({ block: 'start' }), target.classList.add('flash'))
    else el.closest('.d-main')?.scrollTo?.({ top: 0 })
    setToc(false)
  }, [chapter, at.anchor, at.fact, at.n])

  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a')
    const href = a?.getAttribute('href')
    if (!a || !href?.startsWith('#')) return
    e.preventDefault()
    const t = linkTarget(data, href)
    if (t) go(t)
  }
  const parsed = useRef(new Map<string, { anchor?: string; title?: string; text: string }[]>())
  const blocksOf = (c: ManualData['chapters'][number]) => {
    let b = parsed.current.get(c.id)
    if (b) return b
    const div = document.createElement('div')
    div.innerHTML = c.html
    div.querySelectorAll('.fm').forEach((e) => e.remove())
    b = []
    let anchor: string | undefined
    let title: string | undefined
    for (const el of Array.from(div.children)) {
      if (/^H[1-4]$/.test(el.tagName)) ((anchor = el.id || el.querySelector('[id]')?.id || anchor), (title = el.textContent ?? title))
      b.push({ anchor, title, text: (el.textContent ?? '').replace(/\s+/g, ' ') })
    }
    parsed.current.set(c.id, b)
    return b
  }
  const search = () => {
    const w = q.trim().toLowerCase()
    if (w.length < 3) return setHits([])
    const out: { chapter: string; anchor?: string; title: string; where: string }[] = []
    for (const c of data.chapters) {
      const seen = new Set<string>()
      for (const b of blocksOf(c)) {
        const i = b.text.toLowerCase().indexOf(w)
        if (i < 0 || seen.has(b.anchor ?? '')) continue
        seen.add(b.anchor ?? '')
        out.push({ chapter: c.id, anchor: b.anchor, title: `${b.title ?? c.title}`, where: `Chapter ${c.num}: …${b.text.slice(Math.max(0, i - 60), i + 80)}…` })
        if (out.length > 60) break
      }
      if (out.length > 60) break
    }
    setHits(out)
  }
  const contents = (
    <nav className="d-booktoc" aria-label="Textbook contents">
      {data.chapters.map((c) => (
        <div key={c.id} className={c.id === chapter.id ? 'cur' : ''}>
          <button type="button" onClick={() => go({ chapter: c.id })}>
            <span className="n">{c.num}</span>
            {c.title}
          </button>
          {c.id === chapter.id && (
            <div className="secs">
              {c.toc
                .filter((t) => t.level === 2)
                .map((t) => (
                  <button key={t.id} type="button" onClick={() => go({ chapter: c.id, anchor: t.id })}>
                    {t.title}
                  </button>
                ))}
            </div>
          )}
        </div>
      ))}
    </nav>
  )
  return (
    <Page title="Textbook" sub="Professional Mushroom Cultivation: From Zero to Pro. One chapter at a time; links inside jump to the right section.">
      <form className="d-actions" style={{ alignItems: 'center' }} onSubmit={(e) => (e.preventDefault(), search())}>
        <input className="d-input" style={{ flex: 1, minWidth: 180 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the textbook, e.g. stroma" aria-label="Search the textbook" />
        <Btn kind="outline" type="submit">Search</Btn>
        {phone && <Btn kind="outline" onClick={() => setToc(true)}>Chapters</Btn>}
      </form>
      {hits && (
        <Card title={hits.length ? `${hits.length > 60 ? '60+' : hits.length} places` : 'Nothing found'} right={<Btn sm kind="quiet" onClick={() => setHits(null)}>Close</Btn>}>
          <div className="d-sfacts">
            {hits.map((h, i) => (
              <button key={i} type="button" className="d-sfact d-rowbtn" onClick={() => (go({ chapter: h.chapter, anchor: h.anchor }), setHits(null))}>
                <div className="v">
                  <b>{h.title}</b>
                </div>
                <div className="small muted">{h.where}</div>
              </button>
            ))}
          </div>
        </Card>
      )}
      <div className="d-bookwrap">
        {!phone && <Card flush>{contents}</Card>}
        <Card>
          <div className="d-bookhead small muted">
            Chapter {chapter.num} of {data.chapters.length}
          </div>
          <article ref={body} className="d-book" onClick={onClick} dangerouslySetInnerHTML={html} />
          <div className="d-actions" style={{ justifyContent: 'space-between', marginTop: 16 }}>
            <Btn kind="outline" disabled={ci === 0} onClick={() => go({ chapter: data.chapters[ci - 1].id })}>
              Back a chapter
            </Btn>
            <Btn kind="outline" disabled={ci === data.chapters.length - 1} onClick={() => go({ chapter: data.chapters[ci + 1].id })}>
              Next chapter
            </Btn>
          </div>
        </Card>
      </div>
      {toc && phone && (
        <ListPicker
          title="Chapters"
          value={chapter.id}
          options={data.chapters.map((c) => ({ id: c.id, label: `${c.num}. ${c.title}` }))}
          onPick={(id) => go({ chapter: id })}
          onClose={() => setToc(false)}
        />
      )}
    </Page>
  )
}

