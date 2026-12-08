import { useState, type ReactNode } from 'react'
import { useLab, type Lab } from '../../store/useLab'
import { ageOf } from '../../lib/labView'
import { isHeld, type BankTest } from '../../lib/bank'
import { GRAIN_MIXES, KIND_LABEL, LOT_LETTER, MAKE_KINDS, RATIO, childP, grainAge, grainRemaining, grainUsed, isActiveCulture, mmdd, type AgeCheck, type BlockLot, type Culture, type CultureKind, type GrainRun, type Strain } from '../../lib/xeno'
import { addCultures, addGrainRun, addLot, contaminateCulture, lossGrainRun, lossLot, lotBagsLost, lotLosses, setCultureStatus, setGrainStatus, setLotStatus } from '../../lib/xenoActions'
import { grainRunInputs } from '../../lib/runsActions'
import { dropExtras } from '../../lib/recordsActions'
import { KIND_LABEL as HAZARD_KIND_LABEL, hazardName, lossPickList } from '../../lib/hazard'
import { sourceLabel } from '../../lib/spawnbuy'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { speciesLook } from '../species'
import { Attn, Btn, Overlay, Segmented, dayShort, type PickOption } from '../ui/kit'
import { SheetForm, nv, sv, type FieldSpec } from '../ui/form'
import { Photos } from '../ui/photos'
import { TwoTap } from '../ui/twotap'
import { plain, plainLine, typed } from '../plain'
import { useSave } from '../forms/frame'

// Shared by the Lab pages (strains, culture stock, culture bank, spawn planner): words for cultures and grain,
// the age chip, and one sheet for any record on the shelf (a culture, a grain run, a lot) with every next step.

export const LAB = sectionById('lab')
export { useLab, type Lab }

const KIND_WORD: Record<CultureKind, string> = { plate: 'plate', slant: 'slant', liquid: 'liquid culture', water: 'water tube', cryo: 'cryo vial (old record)', spore_print: 'spore print', other: 'culture' }
export const kindName = (k: CultureKind) => KIND_WORD[k]
export const pWord = (p: number | null) => (p === null ? 'P?' : p === 0 ? 'Master' : `P${p}`)
/** "P1 plate", "Master slant". */
export const cultureWord = (c: Pick<Culture, 'kind' | 'p_level'>) => `${pWord(c.p_level)} ${KIND_WORD[c.kind]}`
export const grainWord = (g: Pick<GrainRun, 'generation'>) => (g.generation === 'G1' ? 'G1 master' : 'G2 spawn')
export const recordName = (label: string | null | undefined, fallback: string) => (label ? typed(label) : fallback)

const C_STATUS: Record<Culture['status'], string> = { clean: 'Clean', cold_storage: 'In the fridge', used_up: 'Used up', contaminated: 'Contaminated', discarded: 'Discarded' }
const G_STATUS: Record<GrainRun['status'], string> = { incubating: 'Growing', ready: 'Ready', cold_storage: 'In the fridge', used_up: 'Used up', contaminated: 'Contaminated', discarded: 'Discarded' }
const L_STATUS: Record<BlockLot['status'], string> = { incubating: 'Incubating', fruiting: 'Fruiting', spent: 'Spent', lost: 'Lost' }
export const cultureStatus = (c: Culture) => C_STATUS[c.status]
export const grainStatus = (g: GrainRun) => G_STATUS[g.status]

/** An age in plain words: "34 d old", "12 d cold, limit 14". */
export function ageText(a: AgeCheck): string {
  return plainLine(a.text)
    .replace(/\bd\b/g, 'd')
    .replace('No limit in sources', 'No limit in the sources')
}
const TONE: Record<AgeCheck['state'], [string, string]> = { ok: ['var(--d-good-tint)', 'var(--d-good)'], warn: ['var(--d-soon-tint)', 'var(--d-soon)'], over: ['var(--d-alarm-tint)', 'var(--d-alarm)'], none: ['var(--d-sunken)', 'var(--d-ink-2)'] }
export function AgeChip({ a }: { a: AgeCheck }) {
  const [bg, fg] = TONE[a.state]
  return (
    <span className="d-chip" style={{ background: bg, color: fg }}>
      {ageText(a)}
    </span>
  )
}

export const hazardOptions = (): PickOption[] => [{ id: 'unknown', label: 'Not sure what it was', sub: 'Log it now, name it later' }, ...lossPickList().map((h) => ({ id: h.id, label: plain(h.name), sub: plain(HAZARD_KIND_LABEL[h.kind]) }))]
const hazardOf = (v: string) => (v && v !== 'unknown' ? v : null)
const mixOptions: PickOption[] = [{ id: '', label: 'Not set' }, ...GRAIN_MIXES.map((m) => ({ id: m, label: plain(m) }))]
const MIX_KEY = 'mycol.grainmix.v1'
const lastMix = () => {
  try {
    return localStorage.getItem(MIX_KEY) ?? ''
  } catch {
    return ''
  }
}
const keepMix = (m: string) => {
  try {
    localStorage.setItem(MIX_KEY, m)
  } catch {
    /* storage blocked */
  }
}

/** The strain a record key (c:, g:, b:) belongs to. */
export function strainOfKey(k: string, d: Lab): Strain | null {
  const [t, id] = [k[0], k.slice(2)]
  const sid = t === 'c' ? d.cultures.find((c) => c.id === id)?.strain_id : t === 'g' ? d.runs.find((g) => g.id === id)?.strain_id : d.lots.find((l) => l.id === id)?.strain_id
  return d.strains.find((s) => s.id === sid) ?? null
}

type Act = 'copy' | 'grain' | 'g2' | 'knock' | 'contam' | 'loss' | 'edit' | null

/** One record on the shelf, with its next steps: copies and grain from a culture, G2 from a master, blocks from G2. */
export function RecordSheet({ k, d, today, onClose, onOpen, onLabel }: { k: string; d: Lab; today: string; onClose: () => void; onOpen: (k: string) => void; onLabel?: (k: string) => void }) {
  const [act, setAct] = useState<Act>(null)
  const s = useSave()
  const nav = useNav()
  const strain = strainOfKey(k, d)
  const [t, id] = [k[0], k.slice(2)]
  const missing = (
    <Overlay title="Not found" onClose={onClose} narrow>
      <p className="muted">That record is not on this device.</p>
    </Overlay>
  )
  if (!strain && t !== 'b') return missing

  if (t === 'c') {
    const c = d.cultures.find((x) => x.id === id)
    if (!c || !strain) return missing
    const a = ageOf(c, d, today)
    const held: BankTest | null = isHeld(c, d.cultures, d.tests)
    const live = isActiveCulture(c)
    const tube = c.kind === 'slant' || c.kind === 'water'
    const kids = d.cultures.filter((x) => x.parent_culture_id === c.id)
    const grain = d.runs.filter((g) => g.parent_culture_id === c.id)
    const parent = d.cultures.find((x) => x.id === c.parent_culture_id)
    const setStatus = (st: Culture['status']) => void s.run(`${c.label ?? 'CULTURE'}: ${st.toUpperCase()}`, () => setCultureStatus(s.store, c, st), () => `${recordName(c.label, 'Culture')}: ${C_STATUS[st].toLowerCase()}.`)
    return (
      <Overlay
        title={recordName(c.label, cultureWord(c))}
        onClose={onClose}
        foot={
          <>
            <TwoTap kind="outline" sm={false} disabled={kids.length + grain.length > 0} onYes={async () => ((await s.run('CULTURE DELETED', async () => (await dropExtras(s.store, 'cultures', [c.id]), await s.store.del('cultures', c.id), true), () => 'Record deleted.')) ? onClose() : undefined)}>
              Delete
            </TwoTap>
            {onLabel && <Btn kind="outline" onClick={() => onLabel(k)}>Label</Btn>}
            {live && !held && (
              <>
                <Btn kind="outline" onClick={() => setAct('grain')}>Start grain</Btn>
                <Btn kind="primary" onClick={() => setAct('copy')}>Make copies</Btn>
              </>
            )}
          </>
        }
      >
        <div className="d-stack">
          <p className="small muted">
            {strain.code} · {speciesLook(strain.species_key).name} · {cultureWord(c)}
          </p>
          {a.state === 'over' && a.limit && <Attn alarm kind="Past its limit" what={plain(a.limit.rule)} detail={`Source ${a.limit.src}.`} />}
          {a.state === 'warn' && a.limit && <Attn kind="Getting old" what={plain(a.limit.rule)} detail={`Source ${a.limit.src}.`} />}
          {held && <Attn kind="Held for a test" what="This is dish E of a T/E test. Keep it shut until dish T's test blocks pass." action="Culture bank" onAction={() => nav.go('bank', `open:${strain.id}`)} />}
          <div className="d-kv">
            <Kv k="Made" v={dayShort(c.made_on)} />
            <Kv k="Age" v={<AgeChip a={a} />} />
            <Kv k="Where" v={c.offsite ? 'Off site' : typed(c.location) || 'Not set'} />
            <Kv k="From" v={parent ? <LinkBtn onClick={() => onOpen(`c:${parent.id}`)}>{recordName(parent.label, cultureWord(parent))}</LinkBtn> : 'As it arrived'} />
            {(kids.length > 0 || grain.length > 0) && <Kv k="Made from it" v={[kids.length ? `${kids.length} culture${kids.length === 1 ? '' : 's'}` : '', grain.length ? `${grain.length} grain run${grain.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')} />}
            {c.notes && <Kv k="Notes" v={typed(c.notes)} />}
          </div>
          {(c.p_level ?? 0) >= 4 && live && <p className="small" style={{ color: 'var(--d-soon)' }}>A plate from here is P{(c.p_level ?? 0) + 1}. The safer habit is a fresh plate from the bank (F03-0025, F03-0264).</p>}
          {tube && live && (
            <p className="small muted">
              A bank tube. Checks, tests and moving it off site are on <LinkBtn onClick={() => nav.go('bank', `open:${strain.id}`)}>Culture bank</LinkBtn>.
            </p>
          )}
          <div className="d-field">
            <span className="lab">Status</span>
            <Segmented
              label="Status"
              value={c.status === 'contaminated' ? 'clean' : c.status}
              onPick={(v) => setStatus(v as Culture['status'])}
              options={[
                { id: 'clean', label: 'Clean' },
                { id: 'cold_storage', label: 'Fridge' },
                { id: 'used_up', label: 'Used up' },
                { id: 'discarded', label: 'Discarded' },
              ]}
            />
            {c.status === 'contaminated' ? <span className="hint" style={{ color: 'var(--d-alarm)' }}>Contaminated.</span> : <Btn kind="quiet" sm onClick={() => setAct('contam')}>Mark contaminated</Btn>}
          </div>
          <div className="d-actions">
            <Btn kind="quiet" sm onClick={() => setAct('edit')}>Where and notes</Btn>
          </div>
          <Photos table="cultures" id={c.id} />
        </div>
        {act === 'copy' && (
          <SheetForm
            title={`Copies from ${recordName(c.label, cultureWord(c))}`}
            section={LAB}
            today={today}
            onClose={() => setAct(null)}
            initial={{ kind: 'plate', n: '2', day: today }}
            fields={[
              { kind: 'seg', key: 'kind', label: 'Make', options: MAKE_KINDS.map((x) => ({ id: x, label: x === 'liquid' ? 'LC' : x === 'water' ? 'Water tube' : plain(KIND_LABEL[x]) })) },
              { kind: 'number', key: 'n', label: 'How many', decimal: false, quick: [1, 2, 4, 6] },
              { kind: 'day', key: 'day', label: 'Made on' },
              { kind: 'info', key: 'p', label: 'Level', text: (v) => `These are ${pWord(childP(c, sv(v, 'kind') as CultureKind))}.${['slant', 'water'].includes(sv(v, 'kind')) ? ' For a whole bank batch from one plate, use Culture bank.' : ''}` },
            ]}
            label={(v) => `${nv(v, 'n')} ${sv(v, 'kind').toUpperCase()} LOGGED`}
            save={(v) => addCultures(s.store, { strain, parent: c, kind: sv(v, 'kind') as CultureKind, count: nv(v, 'n') ?? 1, made_on: sv(v, 'day'), existing: d.cultures })}
            done={(v) => `${nv(v, 'n')} ${kindName(sv(v, 'kind') as CultureKind)}${(nv(v, 'n') ?? 1) === 1 ? '' : 's'} logged.`}
          />
        )}
        {act === 'grain' && (
          <SheetForm
            title={`Grain from ${recordName(c.label, cultureWord(c))}`}
            section={LAB}
            today={today}
            onClose={() => setAct(null)}
            initial={{ gen: 'G1', bags: '2', mix: lastMix(), day: today }}
            fields={[
              { kind: 'seg', key: 'gen', label: 'Make', options: [{ id: 'G1', label: 'G1 masters' }, { id: 'G2', label: 'Agar-direct G2' }] },
              { kind: 'number', key: 'bags', label: 'Bags', decimal: false, quick: [1, 2, 4, 6, 12] },
              { kind: 'pick', key: 'mix', label: 'Grain', options: mixOptions, optional: true },
              { kind: 'day', key: 'day', label: 'Inoculated on' },
              { kind: 'info', key: 'i', label: 'Rule', text: () => 'Up to 12 masters a plate at 2 cuts, about 6 at 4 cuts (F05-0011, F05-0012).' },
            ]}
            label={(v) => `${sv(v, 'gen')} X${nv(v, 'bags')} LOGGED`}
            save={(v) => (keepMix(sv(v, 'mix')), addGrainRun(s.store, { strain, generation: sv(v, 'gen') as 'G1' | 'G2', parentCulture: c, parentRun: null, bags: nv(v, 'bags') ?? 1, grainMix: sv(v, 'mix') || null, inoculated_on: sv(v, 'day'), existing: d.runs }))}
            done={(v) => `${nv(v, 'bags')} ${sv(v, 'gen')} bags logged.`}
          />
        )}
        {act === 'contam' && (
          <SheetForm
            title="Contaminated"
            section={LAB}
            today={today}
            onClose={() => setAct(null)}
            initial={{ haz: 'unknown' }}
            fields={[{ kind: 'pick', key: 'haz', label: 'What it was', options: hazardOptions() }]}
            label={(v) => `CONTAMINATION LOGGED: ${hazardName(hazardOf(sv(v, 'haz')))}`}
            save={(v) => contaminateCulture(s.store, c, hazardOf(sv(v, 'haz')))}
            done={() => `${recordName(c.label, 'Culture')} marked contaminated.`}
            saveWord={() => 'Mark contaminated'}
          />
        )}
        {act === 'edit' && (
          <SheetForm
            title="Where and notes"
            section={LAB}
            today={today}
            onClose={() => setAct(null)}
            initial={{ loc: typed(c.location), notes: c.notes ?? '' }}
            fields={[
              { kind: 'text', key: 'loc', label: 'Where it is', optional: true, placeholder: 'Culture fridge, shelf 2' },
              { kind: 'note', key: 'notes', label: 'Notes', optional: true },
            ]}
            label={() => 'CULTURE DETAILS SAVED'}
            save={(v) => s.store.put('cultures', { ...c, location: sv(v, 'loc').trim() || null, notes: sv(v, 'notes').trim() || null })}
            done={() => 'Saved.'}
          />
        )}
      </Overlay>
    )
  }

  if (t === 'g') {
    const g = d.runs.find((x) => x.id === id)
    if (!g || !strain) return missing
    const left = grainRemaining(g, d.runs, d.lots)
    const used = grainUsed(g, d.runs, d.lots)
    const a = grainAge(g, strain.species_key, today)
    const live = left > 0 && !['used_up', 'discarded', 'contaminated'].includes(g.status)
    const kidsG = d.runs.filter((r) => r.parent_grain_run_id === g.id)
    const kidsL = d.lots.filter((l) => l.grain_run_id === g.id)
    const parent = g.parent_grain_run_id ? `g:${g.parent_grain_run_id}` : g.parent_culture_id ? `c:${g.parent_culture_id}` : null
    const parentName = parent ? (parent[0] === 'g' ? recordName(d.runs.find((r) => r.id === parent.slice(2))?.label, 'G1 master') : recordName(d.cultures.find((r) => r.id === parent.slice(2))?.label, 'Culture')) : null
    const setStatus = (st: GrainRun['status']) => void s.run(`${g.label ?? g.generation}: ${st.toUpperCase()}`, () => setGrainStatus(s.store, g, st), () => `${recordName(g.label, grainWord(g))}: ${G_STATUS[st].toLowerCase()}.`)
    const letter = LOT_LETTER[strain.species_key] ?? 'X'
    return (
      <Overlay
        title={recordName(g.label, grainWord(g))}
        onClose={onClose}
        foot={
          <>
            <TwoTap kind="outline" sm={false} disabled={kidsG.length + kidsL.length > 0} onYes={async () => ((await s.run('GRAIN RUN DELETED', async () => (await dropExtras(s.store, 'grain_runs', [g.id]), await s.store.del('grain_runs', g.id), true), () => 'Grain run deleted.')) ? onClose() : undefined)}>
              Delete
            </TwoTap>
            {onLabel && left > 0 && <Btn kind="outline" onClick={() => onLabel(k)}>Label</Btn>}
            <Btn kind="outline" onClick={() => setAct('loss')}>Bags lost</Btn>
            {live && g.generation === 'G1' && <Btn kind="primary" onClick={() => setAct('g2')}>Make G2</Btn>}
            {live && g.generation === 'G2' && <Btn kind="primary" onClick={() => setAct('knock')}>Knock blocks</Btn>}
          </>
        }
      >
        <div className="d-stack">
          <p className="small muted">
            {strain.code} · {speciesLook(strain.species_key).name} · {grainWord(g)}
          </p>
          {a.state !== 'ok' && a.state !== 'none' && a.limit && <Attn alarm={a.state === 'over'} kind={a.state === 'over' ? 'Past its limit' : 'Use it soon'} what={plain(a.limit.rule)} detail={`Source ${a.limit.src}.`} />}
          <div className="d-kv">
            <Kv k="Bags" v={`${left} left of ${g.bag_count}${g.bags_lost ? `, ${g.bags_lost} lost` : ''}${used ? `, ${used} used` : ''}`} />
            <Kv k="Inoculated" v={dayShort(g.inoculated_on)} />
            <Kv k="Age" v={<AgeChip a={a} />} />
            <Kv k="Grain" v={typed(g.grain_mix) || 'Not set'} />
            {parent && <Kv k="From" v={<LinkBtn onClick={() => onOpen(parent)}>{parentName}</LinkBtn>} />}
            {g.parent_bags_used ? <Kv k="Masters used" v={String(g.parent_bags_used)} /> : null}
            <Kv k="Where" v={typed(g.location) || 'Not set'} />
            {(g.soak_hours != null || g.simmer_min != null) && <Kv k="Soak and simmer" v={`${g.soak_hours ?? '-'} h soak, ${g.simmer_min ?? '-'} min simmer`} />}
            {g.grain_batch && <Kv k="Grain batch" v={g.grain_batch} />}
            {kidsL.length > 0 && <Kv k="Block lots" v={<span className="d-actions" style={{ justifyContent: 'flex-end' }}>{kidsL.map((l) => <LinkBtn key={l.id} onClick={() => onOpen(`b:${l.id}`)}>{l.lot_code}</LinkBtn>)}</span>} />}
            {g.result && <Kv k="Result" v={typed(g.result)} />}
          </div>
          {left > 0 && (
            <div className="d-field">
              <span className="lab">Status</span>
              <Segmented label="Status" value={g.status === 'contaminated' ? 'incubating' : g.status} onPick={(v) => setStatus(v as GrainRun['status'])} options={[{ id: 'incubating', label: 'Growing' }, { id: 'ready', label: 'Ready' }, { id: 'cold_storage', label: 'Fridge' }, { id: 'used_up', label: 'Used up' }, { id: 'discarded', label: 'Discard' }]} />
            </div>
          )}
          <div className="d-actions">
            <Btn kind="quiet" sm onClick={() => setAct('edit')}>Grain, soak and notes</Btn>
          </div>
          <Photos table="grain_runs" id={g.id} />
        </div>
        {act === 'g2' && (
          <SheetForm
            title={`G2 from ${recordName(g.label, 'G1')}`}
            section={LAB}
            today={today}
            onClose={() => setAct(null)}
            initial={{ bags: '12', masters: '1', mix: lastMix(), day: today }}
            fields={[
              { kind: 'number', key: 'bags', label: 'G2 bags', decimal: false, quick: [6, 12, 18, 24] },
              { kind: 'number', key: 'masters', label: 'Masters used', decimal: false, quick: [1, 2] },
              { kind: 'pick', key: 'mix', label: 'Grain', options: mixOptions, optional: true },
              { kind: 'day', key: 'day', label: 'Inoculated on' },
              { kind: 'info', key: 'r', label: 'Ratio', text: (v) => { const r = (nv(v, 'bags') ?? 0) / (nv(v, 'masters') || 1); return r < RATIO.minG2PerG1 ? `${r.toFixed(1)} G2 a master: fewer than 6 is allowed on this farm, but watch the G2 ages.` : r > RATIO.maxG2PerG1 ? `${r.toFixed(1)} G2 a master: more than 24 is overstretched and slow (F05-0013).` : `${r.toFixed(1)} G2 a master. Standard is 12, never more than 24 (F05-0013).` } },
            ]}
            check={(v) => ((nv(v, 'masters') ?? 0) > left ? `Only ${left} masters left in this run.` : null)}
            label={(v) => `G2 X${nv(v, 'bags')} LOGGED`}
            save={(v) => (keepMix(sv(v, 'mix')), addGrainRun(s.store, { strain, generation: 'G2', parentCulture: null, parentRun: g, bags: nv(v, 'bags') ?? 1, mastersUsed: nv(v, 'masters') ?? 1, grainMix: sv(v, 'mix') || null, inoculated_on: sv(v, 'day'), existing: d.runs }))}
            done={(v) => `${nv(v, 'bags')} G2 bags logged.`}
          />
        )}
        {act === 'knock' && (
          <SheetForm
            title={`Blocks from ${recordName(g.label, 'G2')}`}
            section={LAB}
            today={today}
            onClose={() => setAct(null)}
            initial={{ blocks: String(Math.min(left, 1) * 20), used: '1', day: today, code: `${letter}${mmdd(today)}` }}
            fields={[
              { kind: 'number', key: 'blocks', label: 'Blocks', decimal: false, quick: [20, 40, 60] },
              { kind: 'number', key: 'used', label: 'G2 bags used', decimal: false, hint: `About ${RATIO.blocksPerG2} blocks a 6 lb bag (F05-0014). ${left} left.` },
              { kind: 'day', key: 'day', label: 'Knock day' },
              { kind: 'text', key: 'code', label: 'Lot code', upper: true, hint: 'Species letter and the knock day (MMDD).' },
            ]}
            check={(v) => ((nv(v, 'used') ?? 0) > left ? `Only ${left} G2 bags left in this run.` : null)}
            label={(v) => `LOT ${sv(v, 'code')} LOGGED`}
            save={(v) => addLot(s.store, { strain, run: g, lot_code: sv(v, 'code') || `${letter}${mmdd(sv(v, 'day'))}`, blocks: nv(v, 'blocks') ?? 1, g2Used: nv(v, 'used') ?? 0, knock_date: sv(v, 'day') })}
            done={(v) => `Lot ${sv(v, 'code')} logged. It is on the Lots board now.`}
          />
        )}
        {act === 'loss' && (
          <SheetForm
            title="Bags lost"
            section={LAB}
            today={today}
            onClose={() => setAct(null)}
            initial={{ n: String(g.bags_lost || ''), haz: 'unknown' }}
            fields={[
              { kind: 'number', key: 'n', label: 'Bags lost in total', decimal: false, hint: `Of ${g.bag_count}. Type the total so far, not just today's.` },
              { kind: 'pick', key: 'haz', label: 'What it was', options: hazardOptions() },
            ]}
            label={(v) => `${nv(v, 'n')} BAGS MARKED LOST: ${hazardName(hazardOf(sv(v, 'haz')))}`}
            save={(v) => lossGrainRun(s.store, g, nv(v, 'n') ?? 0, hazardOf(sv(v, 'haz')), used)}
            done={(v) => `${nv(v, 'n')} bags marked lost.`}
          />
        )}
        {act === 'edit' && (
          <SheetForm
            title="Grain, soak and notes"
            section={LAB}
            today={today}
            onClose={() => setAct(null)}
            initial={{ mix: g.grain_mix ?? '', soak: g.soak_hours != null ? String(g.soak_hours) : '', simmer: g.simmer_min != null ? String(g.simmer_min) : '', batch: g.grain_batch ?? '', loc: typed(g.location), result: g.result ?? '' }}
            fields={[
              { kind: 'pick', key: 'mix', label: 'Grain', options: mixOptions, optional: true },
              { kind: 'number', key: 'soak', label: 'Soak hours', optional: true },
              { kind: 'number', key: 'simmer', label: 'Simmer minutes', optional: true, decimal: false },
              { kind: 'text', key: 'batch', label: 'Grain batch number', optional: true, placeholder: 'As printed on the sack' },
              { kind: 'text', key: 'loc', label: 'Where it is', optional: true },
              { kind: 'note', key: 'result', label: 'Result and notes', optional: true },
            ]}
            label={() => 'GRAIN RUN SAVED'}
            save={(v) => s.store.put('grain_runs', { ...grainRunInputs(g, { soak_hours: nv(v, 'soak'), simmer_min: nv(v, 'simmer'), grain_batch: sv(v, 'batch') }), grain_mix: sv(v, 'mix') || null, location: sv(v, 'loc').trim() || null, result: sv(v, 'result').trim() || null })}
            done={() => 'Saved.'}
          />
        )}
      </Overlay>
    )
  }

  const l = d.lots.find((x) => x.id === id)
  if (!l) return missing
  const lost = lotBagsLost(d.lotLoss, l.id)
  return (
    <Overlay
      title={`Lot ${l.lot_code}`}
      onClose={onClose}
      foot={
        <>
          <Btn kind="outline" onClick={() => setAct('loss')}>Blocks lost</Btn>
          <Btn kind="primary" onClick={() => nav.open({ kind: 'move', lotId: l.id })}>Move or pick</Btn>
        </>
      }
    >
      <div className="d-stack">
        <p className="small muted">
          {strain ? `${strain.code} · ` : ''}
          {speciesLook(l.species_key).name}
        </p>
        <div className="d-kv">
          <Kv k="Blocks" v={`${l.bag_count}${lost ? `, ${lost} lost` : ''}`} />
          <Kv k="Knocked" v={dayShort(l.knock_date)} />
          <Kv k="State" v={L_STATUS[l.status]} />
          <Kv k="G2 bags used" v={l.g2_bags_used != null ? String(l.g2_bags_used) : '-'} />
          <Kv k="Spawn" v={plain(sourceLabel(l.spawn_source) ?? '') || 'Not set'} />
          {lotLosses(d.lotLoss, l.id).map((x) => (
            <Kv key={x.id} k={`Lost ${dayShort(x.noted_on)}`} v={`${x.bag_count} · ${plain(hazardName(x.hazard_key))}`} />
          ))}
        </div>
        <div className="d-field">
          <span className="lab">State</span>
          <Segmented label="State" value={l.status} onPick={(v) => void s.run(`LOT ${v.toUpperCase()}`, () => setLotStatus(s.store, l, v as BlockLot['status']), () => `Lot ${l.lot_code}: ${L_STATUS[v as BlockLot['status']].toLowerCase()}.`)} options={(['incubating', 'fruiting', 'spent', 'lost'] as const).map((x) => ({ id: x, label: L_STATUS[x] }))} />
        </div>
      </div>
      {act === 'loss' && <LotLossForm lot={l} d={d} today={today} onClose={() => setAct(null)} />}
    </Overlay>
  )
}

/** Blocks lost from a lot to contamination (Lots, the family tree, the lab). */
export function LotLossForm({ lot, d, today, onClose, section = LAB }: { lot: BlockLot; d: Pick<Lab, 'lotLoss'>; today: string; onClose: () => void; section?: typeof LAB }) {
  const s = useSave()
  const lost = lotBagsLost(d.lotLoss, lot.id)
  const fields: FieldSpec[] = [
    { kind: 'number', key: 'n', label: 'Blocks lost today', decimal: false, quick: [1, 2, 3, 5], hint: `${lost} of ${lot.bag_count} logged so far.` },
    { kind: 'pick', key: 'haz', label: 'What it was', options: hazardOptions() },
  ]
  return (
    <SheetForm
      title={`Blocks lost · ${lot.lot_code}`}
      section={section}
      today={today}
      onClose={onClose}
      initial={{ n: '', haz: 'unknown' }}
      fields={fields}
      check={(v) => ((nv(v, 'n') ?? 0) + lost > lot.bag_count ? `The lot has ${lot.bag_count} blocks and ${lost} are already logged.` : null)}
      label={(v) => `${nv(v, 'n')} BLOCKS MARKED LOST: ${hazardName(hazardOf(sv(v, 'haz')))}`}
      save={(v) => lossLot(s.store, lot, d.lotLoss, nv(v, 'n') ?? 0, hazardOf(sv(v, 'haz')))}
      done={(v) => `${nv(v, 'n')} blocks of ${lot.lot_code} marked lost.`}
    />
  )
}

export function Kv({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div>
      <span>{k}</span>
      <b>{v}</b>
    </div>
  )
}

export function LinkBtn({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="d-link" onClick={onClick}>
      {children}
    </button>
  )
}
