import { useMemo, useState } from 'react'
import { SPECIES } from '../../data/species'
import { weekLines } from '../../data/cropplan'
import { defaultSource, sourceChoices } from '../../lib/spawnbuy'
import { expectFor, suggestCode } from '../../lib/mission'
import { newLotRow } from '../../lib/recordsActions'
import { addDays, type BlockLot, type GrainRun } from '../../lib/xeno'
import type { CookRun } from '../../lib/cook'
import { useTable } from '../../store/StoreContext'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Btn, DayField, NumberEntry, PickField, SpeciesBadge, TextField, dayShort, numOf, usePhone } from '../ui/kit'
import { speciesLook, bySpeciesOrder } from '../species'
import { plain } from '../plain'
import { FormFrame, Saved, WhoField, getInitials, saveInitials, useSave } from './frame'

// New block lot (spec 4.3): species and strain, then blocks, spawn, cook and day, then save.
// The row is built by newLotRow, the same function the Terminal's NEW BLOCK LOT uses.

export function NewLotForm({ f, onClose }: { f: Farm; onClose: () => void }) {
  const phone = usePhone()
  const nav = useNav()
  const sec = sectionById('grow')
  const cooks = useTable<CookRun>('cook_runs')
  const grainAll = useTable<GrainRun>('grain_runs')
  const [grainId, setGrainId] = useState<string | null>(null)
  const species = useMemo(() => SPECIES.filter((s) => s.cat || s.plan).map((s) => s.id).sort(bySpeciesOrder), [])
  const [sp, setSp] = useState<string | null>(null)
  const [strainId, setStrainId] = useState<string | null>(null)
  const [knock, setKnock] = useState(f.today)
  const [blocks, setBlocks] = useState('')
  const [src, setSrc] = useState<string | null>(null)
  const [cookId, setCookId] = useState<string | null>(null)
  const [cart, setCart] = useState('')
  const [who, setWho] = useState(getInitials)
  const [step, setStep] = useState(1)
  const [done, setDone] = useState<BlockLot | null>(null)
  const save = useSave()

  const plan = weekLines(knock)
  const choices = sp ? sourceChoices(sp, plan) : []
  const source = src ?? (sp ? defaultSource(sp, plan, f.rec.lots.filter((l) => l.knock_date === knock)) : '')
  const strains = f.rec.strains.filter((s) => s.species_key === sp && s.active !== false)
  const grain = grainAll.filter((g) => g.generation === 'G2' && (strainId ? g.strain_id === strainId : strains.some((s) => s.id === g.strain_id)) && !['used_up', 'discarded', 'contaminated'].includes(g.status))
  const recentCooks = [...cooks].sort((a, b) => (b.started_at ?? b.created_at ?? '').localeCompare(a.started_at ?? a.created_at ?? '')).slice(0, 12)
  const code = sp ? suggestCode(sp, knock, f.rec.lots) : ''
  const n = numOf(blocks) ?? 0
  const missing = !sp ? 'Choose the species' : !(n > 0) ? 'Enter the blocks' : null

  const submit = async () => {
    if (missing || !sp) return
    saveInitials(who)
    const res = await save.run(
      `NEW LOT ${code}`,
      async () => {
        const row = newLotRow({ code, species: sp, knock, blocks: n, strainId, grainId, cookId, source: source || null, cart, by: who, lots: f.rec.lots, strains: f.rec.strains, grain: grainAll })
        await save.store.put('block_lots', row)
        return row
      },
      (r) => `Lot ${r.lot_code} saved: ${r.bag_count} blocks of ${speciesLook(r.species_key).name.toLowerCase()}.`,
    )
    if (res) {
      if (phone) setDone(res)
      else onClose()
    }
  }

  if (done) {
    const ex = expectFor(done.species_key)
    return (
      <FormFrame title="New block lot" section={sec} onClose={onClose}>
        <Saved
          sentence={`Lot ${done.lot_code} is in incubation.`}
          facts={[
            { label: 'Move to fruiting from', value: dayShort(addDays(done.knock_date, ex.moveOpen)) },
            { label: 'First pick about', value: ex.firstDays === null ? '-' : dayShort(addDays(done.knock_date, ex.firstDays)) },
            { label: 'Blocks', value: String(done.bag_count) },
          ]}
          actions={
            <>
              <Btn kind="primary" big block onClick={() => (setDone(null), setSp(null), setBlocks(''), setStep(1))}>
                Add another species
              </Btn>
              <Btn kind="outline" big block onClick={() => (onClose(), nav.go('today'))}>
                Back to Today
              </Btn>
            </>
          }
        />
      </FormFrame>
    )
  }

  const first = (
    <>
      <PickField label="Species" value={sp} options={species.map((k) => ({ id: k, label: speciesLook(k).name, lead: <SpeciesBadge species={k} /> }))} onPick={(k) => (setSp(k), setStrainId(null), setSrc(null))} placeholder="Choose the species" />
      {sp && <PickField label="Strain" value={strainId} options={strains.map((s) => ({ id: s.id, label: s.code, sub: plain(s.name ?? '') }))} onPick={setStrainId} placeholder={strains.length ? 'Choose the strain' : 'No strains for this species yet'} hint="Optional. Lists the active strains of this species." />}
    </>
  )
  const second = (
    <>
      <NumberEntry label="How many blocks?" value={blocks} onChange={setBlocks} decimal={false} step={1} quick={[10, 26, 46]} unit="blocks" />
      {sp && <PickField label="Spawn used" value={source || null} options={choices.map((c) => ({ id: c.source, label: plain(c.label) }))} onPick={setSrc} placeholder="Not set" hint="Bought spawn lines and own spawn. The week's plan lines come first." />}
      {grain.length > 0 && <PickField label="Own grain spawn run" value={grainId} options={grain.map((g) => ({ id: g.id, label: plain(g.grain_mix ?? 'Grain spawn'), sub: `${f.rec.strains.find((s) => s.id === g.strain_id)?.code ?? ''} · ${g.bag_count - g.bags_lost} bags` }))} onPick={setGrainId} placeholder="None (bought spawn)" hint="Only when the blocks were knocked with your own grain spawn." />}
      <PickField label="Steam cook the blocks came from" value={cookId} options={recentCooks.map((c) => ({ id: c.id, label: plain(c.unit_label ?? c.kind), sub: `${(c.started_at ?? '').slice(0, 10)}${c.bag_count ? ` · ${c.bag_count} bags` : ''}` }))} onPick={setCookId} placeholder="Not set" />
      <DayField label="Inoculated on" value={knock} onChange={setKnock} today={f.today} max={f.today} />
      <TextField label="Cart (optional)" value={cart} onChange={(v) => setCart(v.toUpperCase())} placeholder="C-07" />
      <WhoField value={who} onChange={setWho} />
      {sp && <p className="small muted">The lot code will be <b>{code}</b>.</p>}
    </>
  )
  const foot = (
    <>
      {save.err && <p className="small" style={{ color: 'var(--d-alarm)', width: '100%' }}>{save.err}</p>}
      {phone && step === 1 ? (
        <Btn kind="primary" big block disabled={!sp} onClick={() => setStep(2)}>
          {sp ? 'Next' : 'Choose the species'}
        </Btn>
      ) : (
        <Btn kind="primary" big block={phone} disabled={!!missing || save.busy} onClick={submit}>
          {missing ?? `Save lot ${code}`}
        </Btn>
      )}
    </>
  )
  return (
    <FormFrame title="New block lot" section={sec} step={phone ? step : undefined} steps={phone ? 2 : undefined} onBack={phone && step === 2 ? () => setStep(1) : null} onClose={onClose} foot={foot} dirty={!!sp}>
      <div style={{ display: 'grid', gap: 16 }}>
        {(!phone || step === 1) && first}
        {(!phone || step === 2) && second}
      </div>
    </FormFrame>
  )
}
