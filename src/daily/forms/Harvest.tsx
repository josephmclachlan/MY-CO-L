import { useMemo, useState } from 'react'
import { harvestSession, checkPickKg } from '../../lib/recordsActions'
import { nextFlush, type BoardRow } from '../../lib/mission'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Btn, DayField, FilterChips, NumberEntry, Segmented, SpeciesBadge, kgf, numOf, usePhone, dayShort } from '../ui/kit'
import { speciesLook } from '../species'
import { plain } from '../plain'
import { FormFrame, Saved, WhoField, getInitials, saveInitials, useSave } from './frame'

// Log harvest (spec 4.3): which lot, how many kilos, saved. Desktop can add several lots in one picking round.
// Saves with harvestSession, the same action as the Terminal's LOG HARVEST.

const ready = (r: BoardRow) => r.harvestFlag === 'DUE' || r.harvestFlag === 'LATE' || r.harvestFlag === 'PICKING'

interface Line {
  lotId: string
  kg: string
  flush: number
}

function LotList({ rows, onPick, picked }: { rows: BoardRow[]; onPick: (r: BoardRow) => void; picked?: string[] }) {
  const [sp, setSp] = useState<string>('all')
  const species = [...new Set(rows.map((r) => r.lot.species_key))]
  const list = rows.filter((r) => sp === 'all' || r.lot.species_key === sp)
  return (
    <>
      {rows.length > 6 && <FilterChips label="Species" value={sp} onPick={setSp} options={[{ id: 'all', label: 'All' }, ...species.map((s) => ({ id: s, label: speciesLook(s).name }))]} />}
      <div className="d-list" style={{ marginTop: 8 }}>
        {list.map((r) => (
          <button key={r.lot.id} type="button" className={`d-row${picked?.includes(r.lot.id) ? ' on' : ''}`} onClick={() => onPick(r)}>
            <SpeciesBadge species={r.lot.species_key} text={r.lot.lot_code} />
            <span className="main">
              <b>{speciesLook(r.lot.species_key).name}</b>
              <small>
                {r.blocks} blocks · {r.lot.room ? plain(r.lot.room) : 'no room'} · day {r.days}
                {r.flushesDone ? ` · ${kgf(r.gotKg)} so far` : r.harvestOn ? ` · first pick ${dayShort(r.harvestOn)}` : ''}
              </small>
            </span>
            {ready(r) && <span className="d-chip" style={{ background: 'var(--d-good-tint)', color: 'var(--d-good)' }}>{r.harvestFlag === 'PICKING' ? 'Picking' : 'Ready'}</span>}
          </button>
        ))}
        {!list.length && <p className="muted" style={{ padding: 12 }}>No live lots. Log a new block lot first.</p>}
      </div>
    </>
  )
}

function YieldBar({ r, add }: { r: BoardRow; add: number }) {
  if (r.expKg === null || !(r.expKg > 0)) return <p className="small muted">No Catawba figure for this species yet, so there is no yield to compare with.</p>
  const got = r.gotKg + add
  const pct = Math.min(130, (got / r.expKg) * 100)
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div className="small muted">
        This lot: {kgf(got)} of about {kgf(r.expKg)} expected ({r.blocks ? (got / r.blocks).toFixed(2) : '-'} kg a block; Catawba figure {r.ex.kgPerBlock?.toFixed(2)} kg)
      </div>
      <div style={{ height: 10, borderRadius: 9, background: 'var(--d-sunken)', overflow: 'hidden' }}>
        <i style={{ display: 'block', height: 10, width: `${Math.min(100, pct)}%`, background: 'var(--d-sec)', transition: 'width .3s' }} />
      </div>
    </div>
  )
}

export function HarvestForm({ f, lotId, onClose }: { f: Farm; lotId?: string; onClose: () => void }) {
  const phone = usePhone()
  const nav = useNav()
  const sec = sectionById('grow')
  const rows = useMemo(() => [...f.rows].sort((a, b) => Number(ready(b)) - Number(ready(a))), [f.rows])
  const byId = (id: string) => rows.find((r) => r.lot.id === id) ?? null
  const start = lotId && byId(lotId) ? [{ lotId, kg: '', flush: nextFlush(f.rec.harvests, lotId) }] : []
  const [lines, setLines] = useState<Line[]>(start)
  const [step, setStep] = useState(start.length ? 2 : 1)
  const [day, setDay] = useState(f.today)
  const [grade, setGrade] = useState<'A' | 'SECONDS'>('A')
  const [who, setWho] = useState(getInitials)
  const [adding, setAdding] = useState(false)
  const [done, setDone] = useState<{ kg: number; codes: string[]; sp: string } | null>(null)
  const save = useSave()

  const setLine = (i: number, p: Partial<Line>) => setLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)))
  const pickLot = (r: BoardRow) => {
    const line = { lotId: r.lot.id, kg: '', flush: nextFlush(f.rec.harvests, r.lot.id) }
    if (adding) setLines((ls) => [...ls, line])
    else setLines([line])
    setAdding(false)
    setStep(2)
  }
  const total = lines.reduce((n, l) => n + (numOf(l.kg) ?? 0), 0)
  const slips = lines.map((l) => {
    const r = byId(l.lotId)
    const kg = numOf(l.kg)
    return r && kg ? checkPickKg(kg, r.lot) : null
  })
  const missing = !lines.length ? 'Pick a lot' : lines.some((l) => !(numOf(l.kg)! > 0)) ? 'Enter the weight' : !who ? 'Type your initials' : slips.find(Boolean) ? 'Check the kilos' : null
  const submit = async () => {
    if (missing) return
    saveInitials(who)
    const sessionRows = lines.map((l) => ({ lot: byId(l.lotId)!.lot, kg: numOf(l.kg)!, flush: l.flush, grade }))
    const codes = sessionRows.map((r) => r.lot.lot_code)
    const res = await save.run(`HARVEST ${codes.join(' ')} ${total.toFixed(2)} KG`, () => harvestSession(save.store, { day, initials: who, rows: sessionRows }), () => `${kgf(total)} from ${codes.join(', ')} is in the cold store.`)
    if (res) {
      if (!phone) onClose()
      else {
        setDone({ kg: total, codes, sp: sessionRows[0].lot.species_key })
        setStep(3)
      }
    }
  }
  const again = () => {
    setLines([])
    setDone(null)
    setStep(1)
  }

  if (step === 3 && done)
    return (
      <FormFrame title="Log harvest" section={sec} step={3} steps={3} onClose={onClose}>
        <Saved
          sentence={`${kgf(done.kg)} of ${speciesLook(done.sp).name.toLowerCase()} from ${done.codes.join(', ')} is now in the cold store.`}
          facts={[
            { label: 'Cold store now', value: kgf(f.cold.onHand) },
            { label: 'Picked this week', value: kgf(f.kgWeeks[f.kgWeeks.length - 1]?.kg ?? 0) },
          ]}
          actions={
            <>
              <Btn kind="primary" big block onClick={again}>
                Log another lot
              </Btn>
              <Btn kind="outline" big block onClick={() => (onClose(), nav.go('today'))}>
                Back to Today
              </Btn>
            </>
          }
        />
      </FormFrame>
    )

  if (step === 1 || adding)
    return (
      <FormFrame title="Log harvest" section={sec} step={1} steps={phone ? 3 : undefined} onBack={adding ? () => setAdding(false) : null} onClose={onClose}>
        <h3 style={{ fontSize: 18, marginBottom: 8 }}>Which lot did you pick?</h3>
        <LotList rows={rows} onPick={pickLot} picked={lines.map((l) => l.lotId)} />
      </FormFrame>
    )

  const foot = (
    <>
      {save.err && <p className="small" style={{ color: 'var(--d-alarm)', width: '100%' }}>{save.err}</p>}
      <Btn kind="primary" big block={phone} disabled={!!missing || save.busy} onClick={submit}>
        {missing ?? `Save ${kgf(total)}`}
      </Btn>
    </>
  )
  return (
    <FormFrame title="Log harvest" section={sec} step={2} steps={phone ? 3 : undefined} onBack={phone ? () => setStep(1) : null} onClose={onClose} foot={foot} dirty={total > 0}>
      <div style={{ display: 'grid', gap: 16 }}>
        {lines.map((l, i) => {
          const r = byId(l.lotId)
          if (!r) return null
          return (
            <div key={l.lotId} style={{ display: 'grid', gap: 12, paddingBottom: 12, borderBottom: lines.length > 1 ? '1px solid var(--d-line)' : undefined }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <SpeciesBadge species={r.lot.species_key} text={r.lot.lot_code} big />
                <b style={{ flex: 1 }}>{speciesLook(r.lot.species_key).name}</b>
                {lines.length > 1 ? (
                  <Btn sm kind="quiet" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    Remove
                  </Btn>
                ) : (
                  <Btn sm kind="quiet" onClick={() => setStep(1)}>
                    Change
                  </Btn>
                )}
              </div>
              <Segmented label="Flush" value={Math.min(4, l.flush)} options={[1, 2, 3, 4].map((n) => ({ id: n, label: n === 4 ? '4 or more' : `Flush ${n}` }))} onPick={(n) => setLine(i, { flush: n })} />
              <NumberEntry label="How many kilos?" value={l.kg} onChange={(v) => setLine(i, { kg: v })} unit="kg" step={0.1} quick={[0.5, 1, 2, 5]} />
              {slips[i] && <p className="small" style={{ color: 'var(--d-alarm)' }}>{plain(slips[i])}</p>}
              <YieldBar r={r} add={numOf(l.kg) ?? 0} />
            </div>
          )
        })}
        {!phone && (
          <div>
            <Btn kind="outline" sm onClick={() => setAdding(true)}>
              + Add another lot
            </Btn>
          </div>
        )}
        <DayField label="Picked on" value={day} onChange={setDay} today={f.today} max={f.today} />
        <Segmented label="Grade" value={grade} options={[{ id: 'A', label: 'Grade A' }, { id: 'SECONDS', label: 'Seconds' }]} onPick={setGrade} />
        <WhoField value={who} onChange={setWho} />
      </div>
    </FormFrame>
  )
}
