import { useMemo, useState } from 'react'
import {
  APPEARANCES,
  BACKUP_SPAWN_DAYS,
  FRESH_PLATE_DAYS,
  REASON_LABEL,
  bankAge,
  bankStatus,
  baselineDays,
  fridayCheck,
  isBankTube,
  lastCheck,
  strainCheck,
  suggestResult,
  type BankTest,
  type CheckResult,
  type Practice,
  type TestReason,
} from '../../lib/bank'
import { bankBatch, decideTest, logCheck, plateMaster, savePractice, setOffsite, startTest, watchStrain } from '../../lib/bankActions'
import { intakeSteps } from '../../lib/labView'
import { daysBetween, type AgeCheck, type Culture, type Strain } from '../../lib/xeno'
import { setCultureStatus } from '../../lib/xenoActions'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { speciesLook } from '../species'
import { Attn, Btn, Card, Empty, FilterChips, Kpi, Overlay, SpeciesBadge, Tabs, dayShort } from '../ui/kit'
import { MiniTable } from '../ui/charts'
import { SheetForm, nv, sv, type FieldSpec, type Values } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { plain, typed } from '../plain'
import { useSave } from '../forms/frame'
import { Kv, LAB, pWord, recordName, useLab, type Lab } from './labParts'

// Culture bank (Terminal XENOGENETICS > BANK): slants and water tubes for every strain, one of each off site.
// The farm has no freezer (Joseph, 6 Nov 2026). Rules from textbook t08 (our farm); Friday check from Catawba (t26).

type Tab = 'strain' | 'friday' | 'rules'
type BankAge = AgeCheck & { due: string | null; watch: boolean }

const KIND = (c: Culture) => (c.kind === 'slant' ? 'Slant' : 'Water tube')
const RESULT_WORD: Record<CheckResult, string> = { pass: 'Pass', watch: 'Watch', fail: 'Fail' }
const REASON_WORD: Record<TestReason, string> = { intake: 'Intake', refresh: 'After a refresh', old_tube: 'Tube over 18 to 24 months', watch: 'Tube on watch', other: 'Other' }

/** The due line of a bank tube in plain words, with dates the way the rest of Daily writes them. */
function dueText(c: Culture, a: BankAge, today: string): string {
  if (a.text.startsWith('FAILED')) return 'Failed its check: discard it'
  if (a.watch) return a.text.includes('OLD') ? `${a.days} days old: T/E test before use` : 'On watch: T/E test before use'
  if (!a.due) return plain(a.text)
  const late = daysBetween(a.due, today)
  if (c.kind === 'slant') return a.state === 'over' ? `Replace: ${late} days overdue` : `Replace by ${dayShort(a.due)}`
  return a.state === 'over' ? 'Check overdue' : a.state === 'warn' ? 'Check due now' : `Check by ${dayShort(a.due)}`
}
const TONE: Record<AgeCheck['state'], [string, string]> = { ok: ['var(--d-good-tint)', 'var(--d-good)'], warn: ['var(--d-soon-tint)', 'var(--d-soon)'], over: ['var(--d-alarm-tint)', 'var(--d-alarm)'], none: ['var(--d-sunken)', 'var(--d-ink-2)'] }
function DueChip({ c, a, today }: { c: Culture; a: BankAge; today: string }) {
  const [bg, fg] = TONE[a.state]
  return (
    <span className="d-chip" style={{ background: bg, color: fg }}>
      {dueText(c, a, today)}
    </span>
  )
}

export function CultureBank({ f }: { f: Farm }) {
  const intent = useIntent()
  const d = useLab()
  const today = f.today
  const opened = intent?.startsWith('open:') ? intent.slice(5) : null
  const status = useMemo(() => new Map(d.strains.map((s) => [s.id, bankStatus(s, d.cultures, d.checks, d.tests, d.practice, today)])), [d, today])
  const active = d.strains.filter((s) => s.active)
  const firstToDo = active.find((s) => status.get(s.id)!.warnings.length) ?? active[0] ?? d.strains[0]
  const [tab, setTab] = useState<Tab>(intent === 'tab:friday' ? 'friday' : intent === 'tab:rules' ? 'rules' : 'strain')
  const [pick, setPick] = useState<string>(opened && d.strains.some((s) => s.id === opened) ? opened : firstToDo?.id ?? '')
  const [batchFor, setBatchFor] = useState<Strain | null>(null)
  // The store loads after the first paint: until a strain is picked, show the first one with something to do.
  const strain = d.strains.find((s) => s.id === pick) ?? firstToDo ?? null

  const friday = fridayCheck(d.strains, d.cultures, d.runs, d.lots, d.checks, d.tests, d.practice, today)
  const short = friday.filter((r) => r.missing.length)
  const tubes = d.cultures.filter((c) => isBankTube(c) && d.strains.some((s) => s.id === c.strain_id && s.active))
  const ages = tubes.map((c) => ({ c, a: bankAge(c, d.cultures, d.checks, d.tests, d.practice, today) }))
  const failed = ages.filter((x) => x.a.text.startsWith('FAILED'))
  const overdue = ages.filter((x) => x.a.state === 'over' && !x.a.text.startsWith('FAILED'))
  const due = ages.filter((x) => x.a.state === 'warn')
  const pending = d.tests.filter((t) => t.result === 'pending')
  const slipping = active.map((s) => strainCheck(s, d.lots, d.lotLoss, d.harvests, d.practice, today)).filter((x) => x.verdict === 'slipping')
  const banked = active.filter((s) => {
    const b = status.get(s.id)!
    return b.slants + b.offsiteSlants > 0 && b.water + b.offsiteWater > 0 && b.offsiteSlants > 0 && b.offsiteWater > 0
  })
  const usable = ages.filter((x) => !x.a.text.startsWith('FAILED'))
  const off = usable.filter((x) => x.c.offsite).length
  const go = (s: Strain) => (setPick(s.id), setTab('strain'))
  const codes = (xs: { c: Culture }[]) => xs.slice(0, 3).map((x) => recordName(x.c.label, KIND(x.c))).join(', ') + (xs.length > 3 ? '…' : '')
  const strainOf = (id: string) => d.strains.find((s) => s.id === id)

  return (
    <Page
      title="Culture bank"
      sub="Slants and water tubes for every strain, one of each off site. No freezer on this farm: both kinds, always."
      actions={strain && strain.active ? <Btn kind="primary" onClick={() => setBatchFor(strain)}>New bank batch</Btn> : undefined}
    >
      {failed.length > 0 && <Attn alarm kind="Failed check" what={`${failed.length} ${failed.length === 1 ? 'tube' : 'tubes'} failed a check: ${codes(failed)}.`} detail="Discard it and revive another tube of the same strain." action="Open" onAction={() => go(strainOf(failed[0].c.strain_id)!)} />}
      {overdue.length > 0 && <Attn alarm kind="Overdue" what={`${overdue.length} ${overdue.length === 1 ? 'tube is' : 'tubes are'} past the replace or check date: ${codes(overdue)}.`} detail="Slants are replaced at 6 months; water tubes checked by 12 months (textbook t08, our farm)." action="Open" onAction={() => go(strainOf(overdue[0].c.strain_id)!)} />}
      {pending.length > 0 && <Attn kind="T/E test running" what={`${pending.length} ${pending.length === 1 ? 'test is' : 'tests are'} waiting for a pass or fail. Dish E stays shut until then.`} action="Open" onAction={() => go(strainOf(pending[0].strain_id)!)} />}
      {slipping.length > 0 && <Attn kind="Strain slipping" what={`${slipping.map((x) => x.strain.code).join(', ')}: last 4 weeks worse than its own history.`} detail="Mark its tubes watch and T/E test before the next refresh." action="Open" onAction={() => go(slipping[0].strain)} />}
      {short.length > 0 && <Attn kind="Friday check" what={`${short.length} ${short.length === 1 ? 'strain is' : 'strains are'} short: ${short.slice(0, 3).map((r) => `${r.strain.code} needs ${r.missing.map((m) => plain(m).toLowerCase()).join(', ')}`).join('; ')}${short.length > 3 ? '…' : ''}.`} action="See all" onAction={() => setTab('friday')} />}

      <div className="d-grid kpi">
        <Kpi label="Strains fully banked" value={`${banked.length} of ${active.length}`} color={banked.length < active.length ? '#B4530A' : LAB.color} sentence="Slants and water tubes, one of each off site." />
        <Kpi label="Tubes in the bank" value={String(usable.length)} color={LAB.color} sentence={`${usable.filter((x) => x.c.kind === 'slant').length} slants, ${usable.filter((x) => x.c.kind === 'water').length} water tubes.`} />
        <Kpi label="Off site" value={String(off)} color={LAB.color} sentence="The copy that survives a fire or a long power cut." />
        <Kpi label="Due or overdue" value={String(due.length + overdue.length)} color={due.length + overdue.length ? '#B4530A' : LAB.color} up={due.length + overdue.length ? false : null} sentence={overdue.length ? `${overdue.length} overdue.` : due.length ? 'None overdue yet.' : 'Nothing due.'} />
      </div>

      <Tabs value={tab} onPick={setTab} options={[{ id: 'strain', label: 'By strain' }, { id: 'friday', label: `Friday check${short.length ? ` (${short.length})` : ''}` }, { id: 'rules', label: 'Bank rules' }]} />

      {tab === 'strain' &&
        (d.strains.length === 0 ? (
          <Empty text="No strains on file. Register one under Strains first." />
        ) : (
          <>
            <FilterChips
              label="Strain"
              value={strain?.id ?? ''}
              onPick={setPick}
              options={d.strains.map((s) => {
                const n = status.get(s.id)!.warnings.length
                return { id: s.id, label: `${s.code}${!s.active ? ' (retired)' : n ? ` · ${n} to do` : ''}` }
              })}
            />
            {strain && <StrainBank key={strain.id} strain={strain} d={d} today={today} onBatch={() => setBatchFor(strain)} />}
          </>
        ))}
      {tab === 'friday' && <FridayTab d={d} today={today} onPick={go} />}
      {tab === 'rules' && <RulesTab p={d.practice} today={today} />}
      {batchFor && <BatchForm strain={batchFor} d={d} today={today} onClose={() => setBatchFor(null)} />}
    </Page>
  )
}

// ---------- one strain ----------

function StrainBank({ strain, d, today, onBatch }: { strain: Strain; d: Lab; today: string; onBatch: () => void }) {
  const s = useSave()
  const nav = useNav()
  const [tube, setTube] = useState<string | null>(null)
  const [deciding, setDeciding] = useState<BankTest | null>(null)
  const st = bankStatus(strain, d.cultures, d.checks, d.tests, d.practice, today)
  const intake = intakeSteps(strain, d, today)
  const tubes = d.cultures
    .filter((c) => c.strain_id === strain.id && isBankTube(c))
    .sort((a, b) => b.made_on.localeCompare(a.made_on) || a.kind.localeCompare(b.kind) || (a.label ?? '').localeCompare(b.label ?? ''))
  const tests = d.tests.filter((t) => t.strain_id === strain.id).sort((a, b) => Number(b.result === 'pending') - Number(a.result === 'pending') || b.started_on.localeCompare(a.started_on))
  const checks = d.checks.filter((c) => c.strain_id === strain.id).sort((a, b) => b.checked_on.localeCompare(a.checked_on))
  const base = baselineDays(strain.id, d.checks)
  const sc = strainCheck(strain, d.lots, d.lotLoss, d.harvests, d.practice, today)
  const name = (id: string | null) => {
    const c = d.cultures.find((x) => x.id === id)
    return c ? recordName(c.label, 'Culture') : 'Gone'
  }
  const fromOf = (c: Culture) => d.cultures.find((x) => x.id === c.parent_culture_id)
  const rows = tubes.map((c) => ({ c, a: bankAge(c, d.cultures, d.checks, d.tests, d.practice, today), last: lastCheck(c.id, d.checks) }))
  const sl = st.slants + st.offsiteSlants
  const wt = st.water + st.offsiteWater
  const todo = st.warnings.filter((w) => !/DUE OR ON WATCH/.test(w))

  return (
    <div className="d-stack">
      <p className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <SpeciesBadge species={strain.species_key} /> {strain.code} · {speciesLook(strain.species_key).name}
        {strain.source ? ` · from ${typed(strain.source)}` : ''}
      </p>

      {!intake.done && (
        <Card title="Intake: do these in order the week a strain arrives">
          <ol className="d-steps">
            {intake.steps.map((x) => (
              <li key={x.n} className={x.done ? 'done' : ''}>
                <span className="tick" aria-hidden>{x.done ? '✓' : x.n}</span>
                <span>
                  {plain(x.text)}
                  <span className="sr-only">{x.done ? ' Done.' : ' Not done.'}</span>
                </span>
                {!x.done && x.n === 2 && intake.master && (
                  <Btn sm kind="primary" onClick={() => void s.run(`P1 PLATE MADE FROM ${intake.master!.label ?? 'MASTER'}`, () => plateMaster(s.store, strain, intake.master!, d.cultures, today), () => 'P1 plate logged. Bank from it once it has grown partway.')}>
                    Plate the master
                  </Btn>
                )}
                {!x.done && x.n === 1 && <Btn sm kind="outline" onClick={() => nav.go('stock', 'add')}>Add the master</Btn>}
                {!x.done && x.n === 3 && intake.plates.length > 0 && <Btn sm kind="primary" onClick={onBatch}>Bank a batch</Btn>}
                {!x.done && x.n === 4 && tubes.length > 0 && <span className="hint">Tap a tube below: Move off site.</span>}
                {!x.done && x.n === 5 && tubes.length > 0 && st.pendingTests === 0 && <span className="hint">Tap a tube below: T/E test.</span>}
                {!x.done && x.n === 5 && st.pendingTests > 0 && <span className="hint">{st.pendingTests} running.</span>}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {strain.active && todo.length > 0 && intake.done && (
        <Card title="To do for this strain">
          <ul className="d-bullets">
            {todo.map((w) => (
              <li key={w}>{plain(w)}</li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="In the bank" right={strain.active ? <Btn kind="quiet" sm onClick={onBatch}>New batch</Btn> : undefined} flush>
        <p className="small muted" style={{ padding: '0 18px 4px' }}>
          {sl} {sl === 1 ? 'slant' : 'slants'}, {wt} water {wt === 1 ? 'tube' : 'tubes'}
          {st.lowestP !== null ? `. Lowest healthy level ${st.lowestP === 0 ? 'P0 (the master)' : pWord(st.lowestP)}.` : '.'}
        </p>
        <RecordTable
          rows={rows}
          rowKey={(r) => r.c.id}
          noun="tubes"
          csv={`bank-${strain.code}`}
          onRow={(r) => setTube(r.c.id)}
          title={(r) => recordName(r.c.label, KIND(r.c))}
          empty={<Empty text={intake.plates.length ? 'No tubes yet. Bank a batch from one clean plate.' : 'No tubes yet. Plate the master first, then bank from that plate.'} action={intake.plates.length && strain.active ? 'Bank a batch' : undefined} onAction={onBatch} />}
          cols={[
            { key: 'n', card: false, label: 'Tube', cell: (r) => <b style={{ fontWeight: 600 }}>{recordName(r.c.label, KIND(r.c))}</b>, val: (r) => r.c.label ?? '' },
            { key: 'b', card: false, label: 'Batch', cell: (r) => `${dayShort(r.c.made_on)}${fromOf(r.c) ? ` from ${recordName(fromOf(r.c)!.label, 'plate')}` : ''}`, val: (r) => r.c.made_on },
            { key: 'w', label: 'Where', cell: (r) => (r.c.offsite ? <b style={{ color: LAB.deep }}>Off site</b> : typed(r.c.location) || 'Culture fridge'), val: (r) => (r.c.offsite ? 'Off site' : r.c.location ?? '') },
            { key: 'd', label: 'Due', cell: (r) => <DueChip c={r.c} a={r.a} today={today} />, val: (r) => r.a.due ?? '' },
            { key: 'l', label: 'Last check', cell: (r) => (r.last ? `${dayShort(r.last.checked_on)}: ${RESULT_WORD[r.last.result].toLowerCase()}` : 'Not checked yet'), val: (r) => r.last?.checked_on ?? '' },
          ]}
        />
        <p className="small muted" style={{ padding: '8px 14px 12px' }}>A passed water-tube check keeps the whole batch. Tap a tube to check it, test it or move it.</p>
      </Card>

      <Card title="T/E tests · dish E stays shut until dish T passes">
        {tests.length === 0 ? (
          <p className="small muted">None yet. Start one from a tube (T/E test) at intake, after every refresh, and for any tube over 18 to 24 months.</p>
        ) : (
          <div className="d-stack" style={{ gap: 10 }}>
            {tests.map((t) => (
              <div key={t.id} className={`d-testrow ${t.result}`}>
                <div>
                  <b>{t.result === 'pending' ? 'Running' : t.result === 'pass' ? 'Passed' : 'Failed'}</b> · from {name(t.source_culture_id)} · {REASON_WORD[t.reason]}
                  <div className="small muted">
                    Started {dayShort(t.started_on)}
                    {t.decided_on ? `, decided ${dayShort(t.decided_on)}` : ''}. Dish T {name(t.t_plate_id)}, dish E {name(t.e_plate_id)} {t.result === 'pending' ? '(held)' : t.result === 'pass' ? '(released)' : '(discarded)'}.
                  </div>
                  {t.result !== 'pending' && (
                    <div className="small muted">
                      {[t.days_to_colonize !== null && `${t.days_to_colonize} days to colonize`, t.days_to_pin !== null && `${t.days_to_pin} days to pin`, t.kg_per_block !== null && `${t.kg_per_block} kg a block`, t.form && typed(t.form)].filter(Boolean).join(' · ') || 'No numbers recorded.'}
                    </div>
                  )}
                </div>
                {t.result === 'pending' && <Btn sm kind="primary" onClick={() => setDeciding(t)}>Pass or fail</Btn>}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title={`Viability log${base !== null ? ` · baseline ${base} days to cover` : ''}`}>
        {checks.length === 0 ? (
          <p className="small muted">No checks yet. The first days-to-cover you log becomes this strain's baseline.</p>
        ) : (
          <MiniTable
            head={['Date', 'Tube', 'Days to cover', 'Look', 'Result']}
            rows={checks.map((k) => [dayShort(k.checked_on), name(k.culture_id), k.days_to_cover ?? '-', [k.appearance && plain(k.appearance), k.contamination && typed(k.contamination)].filter(Boolean).join(', ') || '-', RESULT_WORD[k.result] + (k.notes ? ` (${typed(k.notes)})` : '')])}
          />
        )}
      </Card>

      <Card title="Monthly strain check · from real production lots">
        <div className="d-grid cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          {([['Last 4 weeks', sc.recent], ['Its own history', sc.history]] as const).map(([t, x]) => (
            <div key={t} className="d-stagetile">
              <span className="small muted">{t}</span>
              <b>
                {x.lots} {x.lots === 1 ? 'lot' : 'lots'}, {x.blocks} blocks
              </b>
              <span className="small">Contamination {x.contamPct === null ? '-' : `${x.contamPct.toFixed(1)}%`}</span>
              <span className="small">Knock to fruiting {x.daysToFruit === null ? '-' : `${x.daysToFruit.toFixed(1)} days`}</span>
              <span className="small">Yield {x.kgPerBlock === null ? 'not harvested yet' : `${x.kgPerBlock.toFixed(2)} kg a block`}</span>
            </div>
          ))}
        </div>
        <p className="small" style={{ marginTop: 10, color: sc.verdict === 'slipping' ? 'var(--d-soon)' : undefined }}>
          {sc.verdict === 'no_lots' && 'No production lots from this strain in the last 4 weeks.'}
          {sc.verdict === 'no_history' && 'Not enough history yet: it needs 2 older lots to compare.'}
          {sc.verdict === 'ok' && 'Holding steady against its own history.'}
          {sc.verdict === 'slipping' && `Slipping: ${sc.slipping.map((x) => plain(x)).join('; ')}.`}
        </p>
        {sc.verdict === 'slipping' && tubes.length > 0 && (
          <TwoTap kind="outline" onYes={() => void s.run(`${tubes.length} ${strain.code} TUBES MARKED WATCH`, () => watchStrain(s.store, tubes, sc.slipping.join('; '), today), () => `${tubes.length} tubes on watch. T/E test before the next refresh.`)}>
            Mark all {tubes.length} tubes watch
          </TwoTap>
        )}
        <p className="small muted" style={{ marginTop: 8 }}>No separate test bags (Joseph, 6 Nov 2026): it reads the lots knocked or picked in the last 4 weeks against this strain's older lots (textbook t09, our farm).</p>
      </Card>

      {tube && <TubeSheet id={tube} strain={strain} d={d} today={today} onClose={() => setTube(null)} />}
      {deciding && <DecideForm t={deciding} d={d} today={today} name={name} onClose={() => setDeciding(null)} />}
    </div>
  )
}

// ---------- one tube ----------

function TubeSheet({ id, strain, d, today, onClose }: { id: string; strain: Strain; d: Lab; today: string; onClose: () => void }) {
  const s = useSave()
  const [act, setAct] = useState<'check' | 'test' | null>(null)
  const c = d.cultures.find((x) => x.id === id)
  if (!c) return null
  const a = bankAge(c, d.cultures, d.checks, d.tests, d.practice, today)
  const last = lastCheck(c.id, d.checks)
  const from = d.cultures.find((x) => x.id === c.parent_culture_id)
  const nm = recordName(c.label, KIND(c))
  const live = isBankTube(c)
  const base = baselineDays(strain.id, d.checks)
  const status = (st: Culture['status'], word: string) => void s.run(`${c.label ?? 'TUBE'} ${st.toUpperCase()}`, () => setCultureStatus(s.store, c, st), () => `${nm}: ${word}.`).then((ok) => ok && onClose())
  const checkFields: FieldSpec[] = [
    { kind: 'day', key: 'day', label: 'Checked on' },
    { kind: 'number', key: 'days', label: 'Days to cover the dish', unit: 'days', optional: true, hint: base !== null ? `This strain's baseline is ${base} days.` : 'The first one you log becomes the baseline.' },
    { kind: 'pick', key: 'look', label: 'How it looks', options: APPEARANCES.map((x) => ({ id: x, label: plain(x) })) },
    { kind: 'text', key: 'contam', label: 'Contamination', optional: true, placeholder: 'None' },
    { kind: 'info', key: 'sug', label: 'Suggested', text: (v) => { const g = suggest(v); const why = plain(g.why).replace(/\bd\b/g, 'days'); return `${RESULT_WORD[g.result]}: ${why.charAt(0).toLowerCase()}${why.slice(1)}.` } },
    { kind: 'seg', key: 'res', label: 'Result', options: [{ id: 'auto', label: 'As suggested' }, { id: 'pass', label: 'Pass' }, { id: 'watch', label: 'Watch' }, { id: 'fail', label: 'Fail' }] },
    { kind: 'note', key: 'notes', label: 'Notes', optional: true },
  ]
  function suggest(v: Values) {
    return suggestResult(nv(v, 'days'), base, sv(v, 'look') || null, sv(v, 'contam') || null, d.practice)
  }
  const resultOf = (v: Values): CheckResult => (sv(v, 'res') === 'auto' ? suggest(v).result : (sv(v, 'res') as CheckResult))
  return (
    <Overlay
      title={nm}
      onClose={onClose}
      foot={
        live ? (
          <>
            <TwoTap kind="outline" sm={false} onYes={() => status('discarded', 'discarded')}>Discard</TwoTap>
            <Btn kind="outline" onClick={() => status('used_up', 'used up')}>Used up</Btn>
            <Btn kind="outline" onClick={() => setAct('test')}>T/E test</Btn>
            <Btn kind="primary" onClick={() => setAct('check')}>Log a check</Btn>
          </>
        ) : undefined
      }
    >
      <div className="d-stack">
        <p className="small muted">
          {strain.code} · {KIND(c)} · {pWord(c.p_level)}
        </p>
        {a.state === 'over' && a.limit && <Attn alarm kind={a.watch ? 'Do not use yet' : 'Overdue'} what={plain(a.limit.rule)} detail="Textbook t08, our farm." />}
        {a.state === 'warn' && a.limit && <Attn kind={a.watch ? 'On watch' : 'Due'} what={plain(a.limit.rule)} detail="Textbook t08, our farm." />}
        <div className="d-kv">
          <Kv k="Banked" v={dayShort(c.made_on)} />
          <Kv k="Due" v={<DueChip c={c} a={a} today={today} />} />
          <Kv k="Where" v={c.offsite ? 'Off site' : typed(c.location) || 'Culture fridge'} />
          <Kv k="Cut from" v={from ? recordName(from.label, 'plate') : 'Not recorded'} />
          <Kv k="Last check" v={last ? `${dayShort(last.checked_on)}: ${RESULT_WORD[last.result].toLowerCase()}${last.days_to_cover ? `, ${last.days_to_cover} days to cover` : ''}` : 'Not checked yet'} />
        </div>
        {live && (
          <div className="d-actions">
            <Btn kind="outline" sm onClick={() => void s.run(c.offsite ? `${c.label} BACK IN THE CULTURE FRIDGE` : `${c.label} IS NOW THE OFF-SITE COPY`, () => setOffsite(s.store, c, !c.offsite), () => (c.offsite ? `${nm} is back in the culture fridge.` : `${nm} is now the off-site copy.`))}>
              {c.offsite ? 'Back to the culture fridge' : 'Move off site'}
            </Btn>
          </div>
        )}
        <p className="small muted">
          {c.kind === 'slant'
            ? 'Replace slants within 6 months of banking. Make the new batch from a plate of the lowest-P healthy tube.'
            : 'Check water tubes every 6 to 12 months: plate one plug, log the days to cover. A healthy result keeps the rest of the batch.'}{' '}
          Any tube over 2 years is tested before use.
        </p>
      </div>
      {act === 'check' && (
        <SheetForm
          title={`Check ${nm}`}
          section={LAB}
          today={today}
          onClose={() => setAct(null)}
          initial={{ day: today, days: '', look: APPEARANCES[0], contam: '', res: 'auto', notes: '' }}
          fields={checkFields}
          label={(v) => `CHECK LOGGED: ${c.label} ${resultOf(v).toUpperCase()}`}
          save={(v) => logCheck(s.store, { tube: c, on: sv(v, 'day'), days_to_cover: nv(v, 'days'), appearance: sv(v, 'look') || null, contamination: sv(v, 'contam').trim() || null, result: resultOf(v), notes: sv(v, 'notes') })}
          done={(v) => `Check logged: ${RESULT_WORD[resultOf(v)].toLowerCase()}.`}
        />
      )}
      {act === 'test' && (
        <SheetForm
          title={`T/E test from ${nm}`}
          section={LAB}
          today={today}
          onClose={() => setAct(null)}
          initial={{ why: a.watch ? (a.text.includes('OLD') ? 'old_tube' : 'watch') : d.tests.some((t) => t.strain_id === strain.id) ? 'refresh' : 'intake', day: today }}
          fields={[
            { kind: 'pick', key: 'why', label: 'Why', options: (Object.keys(REASON_LABEL) as TestReason[]).map((r) => ({ id: r, label: REASON_WORD[r] })) },
            { kind: 'day', key: 'day', label: 'Plated on' },
            { kind: 'info', key: 'i', label: 'What happens', text: () => 'Two plates from this tube: dish T (test) and dish E (held back). Grow T into one grain bag, then about 4 test blocks. Record pass or fail when they fruit. A pass releases dish E for production (textbook t08, our farm).' },
          ]}
          label={() => `T/E TEST STARTED FROM ${c.label}: DISH E HELD`}
          saveWord={() => 'Make dish T and dish E'}
          save={(v) => startTest(s.store, { strain, tube: c, reason: sv(v, 'why') as TestReason, on: sv(v, 'day'), existing: d.cultures })}
          done={() => 'Dish T and dish E logged. Dish E is held until the test passes.'}
        />
      )}
    </Overlay>
  )
}

function DecideForm({ t, d, today, name, onClose }: { t: BankTest; d: Lab; today: string; name: (id: string | null) => string; onClose: () => void }) {
  const s = useSave()
  return (
    <SheetForm
      title={`T/E test from ${name(t.source_culture_id)}`}
      section={LAB}
      today={today}
      onClose={onClose}
      initial={{ res: 'pass', day: today, dc: '', dp: '', kg: '', form: '' }}
      fields={[
        { kind: 'seg', key: 'res', label: 'Result', options: [{ id: 'pass', label: 'Pass: release dish E' }, { id: 'fail', label: 'Fail: discard dish E' }] },
        { kind: 'day', key: 'day', label: 'Decided on' },
        { kind: 'number', key: 'dc', label: 'Days to colonize', unit: 'days', optional: true },
        { kind: 'number', key: 'dp', label: 'Days to pin', unit: 'days', optional: true },
        { kind: 'number', key: 'kg', label: 'Kilos a block', unit: 'kg', step: 0.05, optional: true },
        { kind: 'text', key: 'form', label: 'Form', optional: true, placeholder: 'True to type?' },
        { kind: 'info', key: 'i', label: 'Compare', text: () => "Against the strain's own history. A fail discards dish E: revive another tube." },
      ]}
      label={(v) => (sv(v, 'res') === 'pass' ? `T/E TEST PASSED: DISH ${name(t.e_plate_id)} RELEASED FOR PRODUCTION` : 'T/E TEST FAILED: DISH E DISCARDED, REVIVE ANOTHER TUBE')}
      saveWord={(v) => (sv(v, 'res') === 'pass' ? 'Pass and release dish E' : 'Fail and discard dish E')}
      save={(v) => decideTest(s.store, t, { result: sv(v, 'res') as 'pass' | 'fail', on: sv(v, 'day'), days_to_colonize: nv(v, 'dc'), days_to_pin: nv(v, 'dp'), kg_per_block: nv(v, 'kg'), form: sv(v, 'form') }, d.cultures)}
      done={(v) => (sv(v, 'res') === 'pass' ? `Passed. ${name(t.e_plate_id)} is released for production.` : 'Failed. Dish E is discarded; revive another tube.')}
    />
  )
}

// ---------- new bank batch ----------

function BatchForm({ strain, d, today, onClose }: { strain: Strain; d: Lab; today: string; onClose: () => void }) {
  const s = useSave()
  const p = d.practice
  const { plates, master } = intakeSteps(strain, d, today)
  if (!plates.length)
    return (
      <Overlay title="New bank batch" onClose={onClose} narrow>
        <p>No clean plate for {strain.code}. Every tube in a batch is cut from one plate.</p>
        <p className="small muted">{master ? 'Plate the master first (intake step 2), let it grow partway, then bank from it.' : 'Add the master first under Culture stock.'}</p>
      </Overlay>
    )
  const plateOf = (v: Values) => plates.find((c) => c.id === sv(v, 'from')) ?? plates[0]
  return (
    <SheetForm
      title={`New bank batch · ${strain.code}`}
      section={LAB}
      today={today}
      onClose={onClose}
      initial={{ from: plates[0].id, ns: String(p.bankSlants), nw: String(p.bankWater), os: '1', ow: '1', day: today }}
      fields={[
        { kind: 'pick', key: 'from', label: 'Cut from this plate', options: plates.map((c) => ({ id: c.id, label: recordName(c.label, 'Plate'), sub: `${pWord(c.p_level)} · made ${dayShort(c.made_on)}` })) },
        { kind: 'number', key: 'ns', label: 'Slants', decimal: false, quick: [3, 4, 5] },
        { kind: 'number', key: 'nw', label: 'Water tubes', decimal: false, quick: [3, 4, 5] },
        { kind: 'number', key: 'os', label: 'Slants going off site', decimal: false, quick: [0, 1, 2] },
        { kind: 'number', key: 'ow', label: 'Water tubes going off site', decimal: false, quick: [0, 1, 2] },
        { kind: 'day', key: 'day', label: 'Banked on' },
        {
          kind: 'info',
          key: 'i',
          label: 'Labels',
          text: (v) =>
            `Like ${strain.code} W3 ${pWord(plateOf(v).p_level)} ${sv(v, 'day')}. Tubes go straight into the culture fridge at 1 to 2 °C (textbook t08, our farm).${(plateOf(v).p_level ?? 0) > 1 ? ` That plate is ${pWord(plateOf(v).p_level)}: at intake bank from P1; for a refresh, plate the lowest-P healthy tube.` : ''}`,
        },
      ]}
      check={(v) => {
        const [ns, nw, os, ow] = [nv(v, 'ns') ?? 0, nv(v, 'nw') ?? 0, nv(v, 'os') ?? 0, nv(v, 'ow') ?? 0]
        if (ns + nw === 0) return 'How many slants and water tubes?'
        if (ns > 12 || nw > 12) return 'At most 12 of each from one plate.'
        if (os > ns || ow > nw) return 'More going off site than you are making.'
        return null
      }}
      label={(v) => `BANK BATCH: ${nv(v, 'ns')} SLANTS + ${nv(v, 'nw')} WATER TUBES FROM ${plateOf(v).label ?? 'PLATE'}`}
      saveWord={(v) => `Bank ${(nv(v, 'ns') ?? 0) + (nv(v, 'nw') ?? 0)} tubes`}
      save={(v) => bankBatch(s.store, { strain, from: plateOf(v), slants: nv(v, 'ns') ?? 0, water: nv(v, 'nw') ?? 0, offsiteSlants: nv(v, 'os') ?? 0, offsiteWater: nv(v, 'ow') ?? 0, on: sv(v, 'day'), existing: d.cultures })}
      done={(v) => `${(nv(v, 'ns') ?? 0) + (nv(v, 'nw') ?? 0)} tubes banked. Print their labels on Culture stock.`}
    />
  )
}

// ---------- Friday check ----------

function FridayTab({ d, today, onPick }: { d: Lab; today: string; onPick: (s: Strain) => void }) {
  const rows = fridayCheck(d.strains, d.cultures, d.runs, d.lots, d.checks, d.tests, d.practice, today)
  const miss = (ok: boolean, text: string) => (ok ? text : <b style={{ color: 'var(--d-soon)' }}>Missing</b>)
  return (
    <Card title="Friday culture check" flush>
      <RecordTable
        rows={rows}
        rowKey={(r) => r.strain.id}
        noun="strains"
        csv="friday-check"
        onRow={(r) => onPick(r.strain)}
        title={(r) => r.strain.code}
        lead={(r) => <SpeciesBadge species={r.strain.species_key} />}
        empty={<Empty text="No active strains." />}
        cols={[
          { key: 's', card: false, label: 'Strain', cell: (r) => <b style={{ fontWeight: 600 }}>{r.strain.code}</b>, val: (r) => r.strain.code },
          { key: 'p', label: 'Fresh plate', cell: (r) => miss(!!r.plate, r.plate ? `${pWord(r.plate.p_level)}, ${dayShort(r.plate.made_on)}` : ''), val: (r) => r.plate?.made_on ?? '' },
          { key: 'sl', label: 'Slant', cell: (r) => miss(r.slant, 'Yes'), val: (r) => (r.slant ? 1 : 0) },
          { key: 'w', label: 'Water tube', cell: (r) => miss(r.water, 'Yes'), val: (r) => (r.water ? 1 : 0) },
          { key: 'b', label: 'Backup spawn', cell: (r) => miss(!!r.spawn, r.spawn ? `${r.spawn.generation}, ${dayShort(r.spawn.inoculated_on)}` : ''), val: (r) => r.spawn?.inoculated_on ?? '' },
        ]}
      />
      <p className="small muted" style={{ padding: '8px 14px 12px' }}>
        Catawba's Friday rule: every strain in use has a fresh plate (under {FRESH_PLATE_DAYS} days), slants and a water tube banked, and a backup spawn bag under {BACKUP_SPAWN_DAYS / 7} weeks old. They keep 2 to 5 bags of lion's mane or blue oyster (textbook t26). The {FRESH_PLATE_DAYS}-day plate limit is a guess.
      </p>
    </Card>
  )
}

// ---------- bank rules ----------

const RULES: { k: keyof Practice; label: string; unit: string; months?: boolean; guess?: boolean }[] = [
  { k: 'bankSlants', label: 'Slants in a batch', unit: 'slants' },
  { k: 'bankWater', label: 'Water tubes in a batch', unit: 'tubes' },
  { k: 'slantReplaceDays', label: 'Replace slants after', unit: 'days', months: true },
  { k: 'waterCheckDays', label: 'Check water tubes after', unit: 'days', months: true },
  { k: 'waterOverDays', label: 'Water tube check overdue after', unit: 'days', months: true },
  { k: 'suspectDays', label: 'Any tube suspect after', unit: 'days', months: true },
  { k: 'slowerPct', label: 'Slower than baseline means watch', unit: '%', guess: true },
  { k: 'yieldDropPct', label: 'Yield drop that means slipping', unit: '%', guess: true },
]

function RulesTab({ p, today }: { p: Practice; today: string }) {
  const s = useSave()
  const [edit, setEdit] = useState(false)
  const val = (r: (typeof RULES)[number]) => {
    const n = p[r.k] as number
    return `${n} ${r.unit}${r.months ? ` (about ${Math.round(n / 30.4)} months)` : ''}`
  }
  return (
    <Card title="Bank rules" right={<Btn kind="quiet" sm onClick={() => setEdit(true)}>Change</Btn>}>
      <div className="d-kv">
        {RULES.map((r) => (
          <Kv key={r.k} k={r.label} v={<>{val(r)}{r.guess ? <span className="small muted"> · a guess</span> : null}</>} />
        ))}
      </div>
      <p className="small muted" style={{ marginTop: 10 }}>
        From textbook t08 (our farm): 3 to 5 slants and 3 to 5 water tubes from one P1, slants replaced within 6 months, water tubes checked every 6 to 12 months, any tube over 2 years tested before use. The two percentages are guesses waiting on your own records.
      </p>
      {edit && (
        <SheetForm
          title="Bank rules"
          section={LAB}
          today={today}
          onClose={() => setEdit(false)}
          initial={Object.fromEntries(RULES.map((r) => [r.k, String(p[r.k])]))}
          fields={RULES.map((r) => ({ kind: 'number', key: r.k, label: r.label, unit: r.unit, decimal: false }))}
          label={() => 'BANK RULES SAVED'}
          save={(v) => savePractice(s.store, p, Object.fromEntries(RULES.map((r) => [r.k, nv(v, r.k) ?? p[r.k]])) as Partial<Practice>)}
          done={() => 'Bank rules saved.'}
        />
      )}
    </Card>
  )
}
