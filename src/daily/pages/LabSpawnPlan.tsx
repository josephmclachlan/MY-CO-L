import { useState } from 'react'
import { usePlan, weekLines } from '../../data/cropplan'
import { savePractice } from '../../lib/bankActions'
import { spareBlocks, type Practice, type SmallLineRoute } from '../../lib/bank'
import { spawnPlanRows, spawnPlanTotals, spawnSteps, type SpawnPlanRow, type SpawnStep } from '../../lib/labView'
import { lineRows, spawnNeed } from '../../lib/spawnbuy'
import { RATIO, addDays, nextKnockDay } from '../../lib/xeno'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { speciesLook } from '../species'
import { Attn, Btn, Card, DayField, Empty, Kpi, PickField, SpeciesBadge, Tabs, dayLong, dayShort, relDay } from '../ui/kit'
import { NumField, SheetForm, nv, sv } from '../ui/form'
import { Page } from '../ui/page'
import { plain } from '../plain'
import { useSave } from '../forms/frame'
import { Kv, LAB, LinkBtn, useLab, type Lab } from './labParts'

// Spawn planner (Terminal XENOGENETICS > PLANNER): pulls back from the blocks on a knock day to G2 bags, G1 masters and
// plates, each with the day it must be done, after using what is already on the shelf. Shares its saved choices
// (block counts, strain per species, knock day) with the Terminal planner.

type Tab = 'day' | 'species' | 'rules'

interface PlanPrefs {
  blocks: Record<string, number>
  strain: Record<string, string>
  knock: string | null
}
const PLAN_KEY = 'mycol.xeno.plan.v1'
function loadPlan(): PlanPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(PLAN_KEY) ?? '') as PlanPrefs
    if (p && typeof p.blocks === 'object') return { blocks: p.blocks ?? {}, strain: p.strain ?? {}, knock: p.knock ?? null }
  } catch {
    /* none saved */
  }
  return { blocks: {}, strain: {}, knock: null }
}

const ROUTE_WORD: Record<SpawnPlanRow['plan']['route'], string> = {
  none: 'Nothing to make',
  weekly: 'Own master line every week',
  fortnight: 'One master every 2 weeks, half the G2 held cold a week',
  direct: 'Agar-direct 6 lb bags, 4 cuts each (too few for a master)',
}
const s_ = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
function stepWord(x: SpawnStep): string {
  if (x.step === 'blocks') return `Knock ${s_(x.need, 'block')}`
  const n = x.make || x.need
  if (x.step === 'plates') return `Transfer ${s_(n, 'plate')}`
  if (x.step === 'g1') return `Inoculate ${s_(n, 'G1 master')}`
  return `Knock ${s_(n, 'G2 bag')}`
}
const STEP_NAME: Record<SpawnStep['step'], string> = { plates: 'Plates', g1: 'G1 masters', g2: 'G2 bags', blocks: 'Blocks' }

export function SpawnPlanner({ f }: { f: Farm }) {
  const intent = useIntent()
  const nav = useNav()
  const d = useLab()
  const plan = usePlan()
  const today = f.today
  const [tab, setTab] = useState<Tab>(intent === 'tab:species' ? 'species' : intent === 'tab:rules' ? 'rules' : 'day')
  const [prefs, setPrefs] = useState(loadPlan)
  const save = (p: PlanPrefs) => {
    setPrefs(p)
    try {
      localStorage.setItem(PLAN_KEY, JSON.stringify(p))
    } catch {
      /* storage blocked */
    }
  }
  const knock = prefs.knock && prefs.knock >= today ? prefs.knock : nextKnockDay(today)
  // Only blocks on spawn made here go through plates, masters and G2. Bought spawn is planned on Run planner.
  const need = spawnNeed(lineRows(weekLines(knock, plan)))
  const rows = spawnPlanRows(d, need.own, knock, prefs, today)
  const { fit, spares, ...tot } = spawnPlanTotals(rows, d.practice)
  const steps = spawnSteps(rows, today)
  const late = steps.filter((x) => x.state === 'late')
  const short = rows.filter((r) => r.sf.level === 'short' && r.plan.route !== 'none')
  const custom = Object.keys(prefs.blocks).length + Object.keys(prefs.strain).length > 0 || !!prefs.knock
  const bags = Math.ceil(fit.bags)

  return (
    <Page
      title="Spawn planner"
      sub="Pulls back from the blocks you knock to G2 bags, masters and plates, with the day each must be done. The shelf is used first."
      actions={custom ? <Btn kind="quiet" onClick={() => save({ blocks: {}, strain: {}, knock: null })}>Back to the crop plan</Btn> : undefined}
    >
      {late.length > 0 && (
        <Attn
          kind="Behind"
          what={`${late.length} ${late.length === 1 ? 'step is' : 'steps are'} past its day and the shelf is short: ${late.slice(0, 3).map((x) => `${x.strain?.code ?? speciesLook(x.key).name} ${STEP_NAME[x.step].toLowerCase()}`).join(', ')}${late.length > 3 ? '…' : ''}.`}
          detail="The knock on that species relies on what you can make now. Cut its blocks or move them to bought spawn on Run planner."
          action="Run planner"
          onAction={() => nav.go('runplan')}
        />
      )}
      {short.length > 0 && <Attn kind="Short" what={short.map((r) => `${r.strain?.code ?? speciesLook(r.key).name}: ${plain(r.sf.next).replace(/^Short /, 'short ')}`).join('; ') + '.'} action="By species" onAction={() => setTab('species')} />}
      {!fit.fits && <Attn kind="75X too small" what={`Grain day needs ${bags} bags; the 75X takes ${fit.capacity} (${d.practice.runsPerGrainDay} runs of ${d.practice.bagsPer75xRun}).`} detail="Add a run or cut bags (textbook t09, our farm)." action="Rules" onAction={() => setTab('rules')} />}

      <Card>
        <div className="d-planbar">
          <DayField label="Knock day" value={knock} onChange={(v) => save({ ...prefs, knock: v })} today={today} min={today} hint={relDay(knock, today)} quick={[{ label: 'Next knock', day: nextKnockDay(today) }, { label: 'The one after', day: addDays(nextKnockDay(today), 7) }]} />
          <p className="small">
            The crop plan for {dayShort(knock)} has <b>{s_(need.ownBlocks, 'block')}</b> on spawn made here{need.boughtBlocks > 0 ? <> and <b>{s_(Math.round(need.boughtBlocks), 'block')}</b> on bought spawn ({need.boughtKg} kg, ordered on <LinkBtn onClick={() => nav.go('runplan')}>Run planner</LinkBtn>)</> : null}.{' '}
            {tot.blocks !== need.ownBlocks ? <>You changed own spawn to <b>{s_(tot.blocks, 'block')}</b> under By species.</> : 'Change any species under By species.'}
          </p>
        </div>
      </Card>

      <div className="d-grid kpi">
        <Kpi label="Blocks on own spawn" value={String(tot.blocks)} color={LAB.color} sentence={spares ? `${spares} of them spares.` : 'No spares set.'} />
        <Kpi label="G2 bags" value={String(tot.g2)} color={LAB.color} sentence={`At ${RATIO.blocksPerG2} blocks a bag.`} />
        <Kpi label="G1 masters" value={`${tot.g1}${d.practice.spareMasters ? ` + ${d.practice.spareMasters}` : ''}`} color={LAB.color} sentence={`${s_(tot.plates, 'plate')} feed them.`} />
        <Kpi label="75X on grain day" value={`${bags} of ${fit.capacity}`} color={fit.fits ? LAB.color : '#B4530A'} up={fit.fits ? null : false} sentence={fit.fits ? (bags === fit.capacity ? 'Fits, no spare slot.' : `Fits, ${fit.capacity - bags} free.`) : 'Does not fit.'} onClick={() => setTab('rules')} />
      </div>

      <Tabs value={tab} onPick={setTab} options={[{ id: 'day', label: 'Day by day' }, { id: 'species', label: 'By species' }, { id: 'rules', label: 'Rules' }]} />
      {tab === 'day' && <DayByDay steps={steps} today={today} onSpecies={() => setTab('species')} />}
      {tab === 'species' &&
        (rows.length === 0 ? (
          <Empty text="Nothing on own spawn this knock and no active strains." />
        ) : (
          <div className="d-stack">
            {rows.map((r) => (
              <SpeciesCard key={r.key} r={r} d={d} today={today} setBlocks={(n) => save({ ...prefs, blocks: { ...prefs.blocks, [r.key]: n } })} setStrain={(id) => save({ ...prefs, strain: { ...prefs.strain, [r.key]: id } })} />
            ))}
          </div>
        ))}
      {tab === 'rules' && <RulesCard p={d.practice} today={today} />}
    </Page>
  )
}

// ---------- day by day ----------

function DayByDay({ steps, today, onSpecies }: { steps: SpawnStep[]; today: string; onSpecies: () => void }) {
  const [all, setAll] = useState(false)
  if (!steps.length) return <Empty text="Every block this knock is on bought spawn, so nothing to make. To grow your own spawn for a species, type its blocks under By species." action="By species" onAction={onSpecies} />
  const shown = all ? steps : steps.filter((x) => x.state !== 'covered')
  const days = [...new Set(shown.map((x) => x.day))]
  const covered = steps.filter((x) => x.state === 'covered').length
  return (
    <Card title="What to do, and when" right={covered ? <Btn kind="quiet" sm onClick={() => setAll(!all)}>{all ? 'Hide covered' : `Show ${covered} covered by the shelf`}</Btn> : undefined}>
      <div className="d-daylist">
        {days.map((day) => (
          <section key={day} className={shown.some((x) => x.day === day && x.state === 'late') ? 'past' : day < today ? 'done' : ''}>
            <h4>
              {dayLong(day)} <span className="small muted">{relDay(day, today)}</span>
            </h4>
            {shown
              .filter((x) => x.day === day)
              .map((x) => (
                <div key={`${x.key}-${x.step}`} className={`d-steprow ${x.state}`}>
                  <SpeciesBadge species={x.key} text={x.strain?.code ?? speciesLook(x.key).name} />
                  <b>{x.state === 'covered' ? `${STEP_NAME[x.step]}: covered by the shelf` : stepWord(x)}</b>
                  <span className="small muted">
                    {x.step === 'blocks' ? `From ${s_(steps.find((y) => y.key === x.key && y.step === 'g2')?.need ?? 0, 'G2 bag')}.` : `Need ${x.need}, on the shelf ${x.have}.`}
                    {x.state === 'late' ? ' This day has passed.' : ''}
                  </span>
                </div>
              ))}
          </section>
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>
        Pulled back from the knock: a master grows about 2 weeks (F05-0143), G2 holds 2 weeks cold (F04-0089), plate lead times (oysters 8 days, lion's mane and comb tooth 15) are from the 100-bag farm schedule. Each step uses the shelf first.
      </p>
    </Card>
  )
}

// ---------- by species ----------

function SpeciesCard({ r, d, today, setBlocks, setStrain }: { r: SpawnPlanRow; d: Lab; today: string; setBlocks: (n: number) => void; setStrain: (id: string) => void }) {
  const nav = useNav()
  const p = r.plan
  const [typed, setTyped] = useState(String(r.blocks))
  const steps = spawnSteps([r], today)
  const by = (k: SpawnStep['step']) => steps.find((x) => x.step === k)
  const spare = p.blocks > 0 && d.practice.spareBlockPct > 0 ? spareBlocks(p.blocks, d.practice.spareBlockPct) : 0
  const tile = (k: SpawnStep['step'], label: string) => {
    const x = by(k)
    if (!x) return null
    const tone = x.state === 'late' ? 'var(--d-soon)' : x.state === 'todo' ? 'var(--d-sec)' : undefined
    return (
      <div className="d-stagetile" style={{ borderColor: tone }}>
        <span className="small muted">{label}</span>
        <b className="num" style={{ fontSize: 22 }}>{x.need}</b>
        <span className="small">{k === 'blocks' ? (spare ? `${spare} spares inside` : 'Knock') : x.make ? `Make ${x.make}, have ${x.have}` : `Have ${x.have}: covered`}</span>
        <span className="small muted" style={{ color: x.state === 'late' ? 'var(--d-soon)' : undefined }}>
          {k === 'blocks' ? dayShort(x.day) : `By ${dayShort(x.day)}`}
          {k === 'plates' && p.plateAssumed ? ' (lead assumed)' : ''}
          {k === 'g2' && p.g2Assumed ? ' (assumed)' : ''}
        </span>
      </div>
    )
  }
  return (
    <Card
      title={
        <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <SpeciesBadge species={r.key} /> {speciesLook(r.key).name}
          {r.options.length === 1 && r.strain ? <span className="small muted" style={{ fontWeight: 500 }}>· {r.strain.code}</span> : null}
        </h2>
      }
      right={r.strain ? <Btn kind="quiet" sm onClick={() => nav.go('strains', `open:${r.strain!.id}`)}>Open {r.strain.code}</Btn> : <Btn kind="quiet" sm onClick={() => nav.go('strains', 'add')}>Register a strain</Btn>}
    >
      <div className="d-planbar">
        <NumField label="Blocks on own spawn" value={typed} onChange={(v) => (setTyped(v), setBlocks(Math.max(0, Math.floor(Number(v) || 0))))} decimal={false} unit="blocks" step={10} />
        {r.options.length > 1 ? <PickField label="Strain" value={r.strain?.id ?? null} options={r.options.map((s) => ({ id: s.id, label: s.code, sub: s.name ?? undefined }))} onPick={setStrain} /> : !r.strain ? <div className="d-field"><span className="lab">Strain</span><b>None on file</b></div> : null}
      </div>
      {p.route !== 'none' ? (
        <div className="d-chain">
          {tile('plates', 'Plates')}
          {p.route !== 'direct' && tile('g1', 'G1 masters')}
          {tile('g2', `G2 bags${p.g2Made > p.g2 ? ` (make ${p.g2Made})` : ''}`)}
          {tile('blocks', 'Blocks')}
        </div>
      ) : (
        <p className="small muted" style={{ marginTop: 8 }}>{r.strain ? 'On bought spawn this knock. Type a block count to plan its own spawn.' : plain(r.sf.next) + '.'}</p>
      )}
      {p.route !== 'none' && (
        <p className="small" style={{ marginTop: 10, color: r.sf.level === 'short' ? 'var(--d-soon)' : undefined }}>
          <b>{r.sf.level === 'short' ? 'Short: ' : 'Next: '}</b>
          {plain(r.sf.next)}.
        </p>
      )}
      {p.route !== 'none' && (
        <p className="small muted">
          {ROUTE_WORD[p.route]}.{p.route === 'weekly' && p.g1 > 0 && p.g2Made / p.g1 < RATIO.minG2PerG1 ? ` ${p.g2Made} G2 from 1 master is below the usual 6: allowed here, watch G2 ages.` : ''}
        </p>
      )}
    </Card>
  )
}

// ---------- rules ----------

const ROUTES: { id: SmallLineRoute; label: string }[] = [
  { id: 'weekly', label: 'Master every week' },
  { id: 'fortnight', label: 'Master every 2 weeks' },
  { id: 'direct', label: 'Agar-direct G2' },
]

function RulesCard({ p, today }: { p: Practice; today: string }) {
  const s = useSave()
  const [edit, setEdit] = useState(false)
  return (
    <Card title="Spawn plan rules" right={<Btn kind="quiet" sm onClick={() => setEdit(true)}>Change</Btn>}>
      <div className="d-kv">
        <Kv k="Species with under 6 G2 a week" v={ROUTES.find((r) => r.id === p.smallLineRoute)?.label ?? p.smallLineRoute} />
        <Kv k="Spare masters each week" v={String(p.spareMasters)} />
        <Kv k="Spare blocks" v={`${p.spareBlockPct}% of each species`} />
        <Kv k="75X" v={`${p.runsPerGrainDay} runs of ${p.bagsPer75xRun} bags on grain day`} />
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>
        Farm rule (textbook t09, our farm): every species gets its own master and G2 line each week, even with fewer than 6 G2 a master; never more than 24. 20 blocks a G2 bag (F05-0014), 12 G2 a master (F05-0013), 12 masters a plate at 2 cuts (F05-0011). Bags a 75X run: 6 for now (Joseph, 6 Nov 2026); change it after the first real run.
      </p>
      {edit && (
        <SheetForm
          title="Spawn plan rules"
          section={LAB}
          today={today}
          onClose={() => setEdit(false)}
          initial={{ route: p.smallLineRoute, sm: String(p.spareMasters), sb: String(p.spareBlockPct), bag: String(p.bagsPer75xRun), runs: String(p.runsPerGrainDay) }}
          fields={[
            { kind: 'seg', key: 'route', label: 'Species with under 6 G2 a week', options: ROUTES },
            { kind: 'number', key: 'sm', label: 'Spare masters each week', decimal: false, quick: [0, 1, 2] },
            { kind: 'number', key: 'sb', label: 'Spare blocks', unit: '%', decimal: false, quick: [0, 5, 10] },
            { kind: 'number', key: 'bag', label: 'Bags a 75X run', decimal: false, quick: [5, 6, 7] },
            { kind: 'number', key: 'runs', label: '75X runs on grain day', decimal: false, quick: [1, 2, 3] },
          ]}
          label={() => 'SPAWN PLAN RULES SAVED'}
          save={(v) => savePractice(s.store, p, { smallLineRoute: sv(v, 'route') as SmallLineRoute, spareMasters: nv(v, 'sm') ?? p.spareMasters, spareBlockPct: nv(v, 'sb') ?? p.spareBlockPct, bagsPer75xRun: nv(v, 'bag') ?? p.bagsPer75xRun, runsPerGrainDay: nv(v, 'runs') ?? p.runsPerGrainDay })}
          done={() => 'Spawn plan rules saved.'}
        />
      )}
    </Card>
  )
}
