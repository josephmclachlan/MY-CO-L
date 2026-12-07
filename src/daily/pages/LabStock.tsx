import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { QrSvg } from '../../components/Qr'
import { savePractice } from '../../lib/bankActions'
import { STAGE_TEXT, chainSurvival, stageContam } from '../../lib/bank'
import { ageOf, bankWarnings, labWarnings } from '../../lib/labView'
import { addCultures } from '../../lib/xenoActions'
import { KIND_LABEL, MASTER_KINDS, grainAge, grainRemaining, isActiveCulture, recordUrl, strainStock, type AgeCheck, type CultureKind } from '../../lib/xeno'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { speciesLook } from '../species'
import { Attn, Btn, Card, CheckRow, Empty, FilterChips, Kpi, SpeciesBadge, Tabs, dayShort } from '../ui/kit'
import { SheetForm, nv, sv } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { plain, typed } from '../plain'
import { useSave } from '../forms/frame'
import { AgeChip, LAB, RecordSheet, cultureStatus, cultureWord, grainStatus, grainWord, recordName, useLab, type Lab } from './labParts'

// Culture stock (Terminal XENOGENETICS > STOCK and LABELS): everything live on the lab shelf with its age against the
// source limits, contamination by stage, and QR labels. Tap a row for its next step (the same sheet as the family tree).

type Tab = 'shelf' | 'labels'

interface ShelfRow {
  key: string
  strainId: string
  species: string
  code: string
  name: string
  what: string
  made: string
  where: string
  age: AgeCheck
  kind: 'culture' | 'grain'
}

function shelfRows(d: Lab, today: string): ShelfRow[] {
  const byId = new Map(d.strains.map((s) => [s.id, s]))
  const out: ShelfRow[] = []
  for (const c of d.cultures) {
    const s = byId.get(c.strain_id)
    if (!s || !isActiveCulture(c)) continue
    out.push({ key: `c:${c.id}`, strainId: s.id, species: s.species_key, code: s.code, name: recordName(c.label, cultureWord(c)), what: cultureWord(c), made: c.made_on, where: c.offsite ? 'Off site' : [cultureStatus(c), typed(c.location)].filter(Boolean).join(' · '), age: ageOf(c, d, today), kind: 'culture' })
  }
  for (const g of d.runs) {
    const s = byId.get(g.strain_id)
    const left = grainRemaining(g, d.runs, d.lots)
    if (!s || left <= 0 || ['used_up', 'discarded', 'contaminated'].includes(g.status)) continue
    out.push({ key: `g:${g.id}`, strainId: s.id, species: s.species_key, code: s.code, name: recordName(g.label, grainWord(g)), what: `${grainWord(g)} · ${left} of ${g.bag_count} bags`, made: g.inoculated_on, where: [grainStatus(g), typed(g.location)].filter(Boolean).join(' · '), age: grainAge(g, s.species_key, today), kind: 'grain' })
  }
  const rank = { over: 0, warn: 1, ok: 2, none: 3 }
  return out.sort((a, b) => rank[a.age.state] - rank[b.age.state] || a.code.localeCompare(b.code) || a.made.localeCompare(b.made))
}

export function CultureStock({ f }: { f: Farm }) {
  const intent = useIntent()
  const nav = useNav()
  const d = useLab()
  const [tab, setTab] = useState<Tab>(intent === 'tab:labels' ? 'labels' : 'shelf')
  const [filter, setFilter] = useState(intent === 'due' ? 'due' : 'all')
  const [open, setOpen] = useState<string | null>(intent?.startsWith('open:') ? intent.slice(5) : null)
  const [adding, setAdding] = useState(intent === 'add')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const rows = useMemo(() => shelfRows(d, f.today), [d, f.today])
  const warns = labWarnings(d, cultureWord, f.today)
  const over = warns.filter((w) => w.age.state === 'over')
  const bank = bankWarnings(d, f.today)
  const stock = d.strains.filter((s) => s.active).map((s) => strainStock(s.id, s.species_key, d.cultures, d.runs, d.lots, f.today))
  const sum = (k: 'plates' | 'g1' | 'g2') => stock.reduce((n, x) => n + x[k], 0)
  const shown = rows.filter((r) => (filter === 'all' ? true : filter === 'due' ? r.age.state === 'warn' || r.age.state === 'over' : r.strainId === filter))
  const label = (k: string) => (setPicked(new Set([...picked, k])), setOpen(null), setTab('labels'))
  return (
    <Page
      title="Culture stock"
      sub="Everything live on the lab shelf, oldest problems first. Tap a row for its next step: copies, grain, G2, blocks."
      actions={
        <>
          <Btn kind="outline" onClick={() => setTab('labels')}>Labels</Btn>
          <Btn kind="primary" onClick={() => setAdding(true)}>Add a culture</Btn>
        </>
      }
    >
      {over.length > 0 && <Attn alarm kind="Past the limit" what={`${over.length} on the shelf ${over.length === 1 ? 'is' : 'are'} past the source limit: ${over.slice(0, 3).map((w) => typed(w.what)).join(', ')}${over.length > 3 ? '…' : ''}.`} detail="Use them now or discard them. Plates over 3 months are discarded (F03-0268)." action="Show them" onAction={() => (setTab('shelf'), setFilter('due'))} />}
      {warns.length > over.length && <Attn kind="Getting old" what={`${warns.length - over.length} more near the limit.`} action="Show them" onAction={() => (setTab('shelf'), setFilter('due'))} />}
      {bank.length > 0 && <Attn kind="Bank to-do" what={`${bank.length} bank ${bank.length === 1 ? 'job' : 'jobs'}: ${bank.slice(0, 2).map((b) => `${b.strain.code} ${plain(b.what).toLowerCase()}`).join('; ')}${bank.length > 2 ? '…' : ''}`} action="Culture bank" onAction={() => nav.go('bank')} />}
      <div className="d-grid kpi">
        <Kpi label="Working plates" value={String(sum('plates'))} color={LAB.color} sentence="P1 to P4, inside their age limit." />
        <Kpi label="G1 masters" value={`${sum('g1')} bags`} color={LAB.color} sentence="On the shelf, not past the limit." />
        <Kpi label="G2 spawn" value={`${sum('g2')} bags`} color={LAB.color} sentence={`About ${sum('g2') * 20} blocks at 20 a bag.`} />
        <Kpi label="Near or past the limit" value={String(warns.length)} color={warns.length ? '#B4530A' : LAB.color} up={warns.length ? false : null} sentence={warns.length ? `${over.length} past it.` : 'Nothing is old.'} onClick={() => (setTab('shelf'), setFilter('due'))} />
      </div>
      <Tabs value={tab} onPick={setTab} options={[{ id: 'shelf', label: 'On the shelf' }, { id: 'labels', label: `Labels${picked.size ? ` (${picked.size})` : ''}` }]} />
      {tab === 'shelf' && (
        <>
          <FilterChips label="Show" value={filter} onPick={setFilter} options={[{ id: 'all', label: `All (${rows.length})` }, { id: 'due', label: `Near or past limit (${warns.length})` }, ...d.strains.filter((s) => rows.some((r) => r.strainId === s.id)).map((s) => ({ id: s.id, label: s.code }))]} />
          <RecordTable
            rows={shown}
            rowKey={(r) => r.key}
            noun="records"
            csv="culture-stock"
            find={(r) => `${r.name} ${r.code} ${r.what} ${r.where}`}
            onRow={(r) => setOpen(r.key)}
            title={(r) => r.name}
            lead={(r) => <SpeciesBadge species={r.species} />}
            empty={<Empty text={rows.length ? 'Nothing in this view.' : 'Nothing on the shelf yet. Add the master of a strain to start.'} action={rows.length ? undefined : 'Add a culture'} onAction={() => setAdding(true)} />}
            cols={[
              { key: 'n', card: false, label: 'Record', cell: (r) => <b style={{ fontWeight: 600 }}>{r.name}</b>, val: (r) => r.name },
              { key: 'w', label: 'What', cell: (r) => r.what, val: (r) => r.what },
              { key: 'm', label: 'Made', cell: (r) => dayShort(r.made), val: (r) => r.made },
              { key: 'p', label: 'Where', cell: (r) => r.where || '-', val: (r) => r.where },
              { key: 'a', label: 'Age', cell: (r) => <AgeChip a={r.age} />, val: (r) => r.age.days },
            ]}
          />
          <ContamCard d={d} today={f.today} />
          <p className="small muted">
            Limits: plates 3 months (F03-0268); bank slants replaced at 6 months, water tubes checked at 6 to 12 months, any tube over 2 years tested before use (textbook t08, our farm); cold G1 about a month (F04-0088); cold G2 2 weeks, 3 at most, lion's mane and comb tooth 2 (F04-0089 to F04-0091). Liquid culture in the fridge: no limit in the sources (F04-0096).
          </p>
        </>
      )}
      {tab === 'labels' && <LabelsTab rows={rows} picked={picked} setPicked={setPicked} />}
      {open && <RecordSheet k={open} d={d} today={f.today} onClose={() => setOpen(null)} onOpen={setOpen} onLabel={label} />}
      {adding && <AddCulture d={d} today={f.today} onClose={() => setAdding(false)} />}
    </Page>
  )
}

function ContamCard({ d, today }: { d: Lab; today: string }) {
  const s = useSave()
  const [edit, setEdit] = useState(false)
  const target = d.practice.contamTargetPct
  const rates = stageContam(d, target, today)
  const left = chainSurvival(rates.map((r) => r.pct))
  return (
    <Card title={`Contamination, last 4 weeks · target under ${target}% at every stage`} right={<Btn kind="quiet" sm onClick={() => setEdit(true)}>Target</Btn>}>
      <div className="d-grid cards" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        {rates.map((r) => (
          <div key={r.stage} className="d-stagetile" style={{ borderColor: r.over ? 'var(--d-alarm)' : undefined }}>
            <span className="small muted">{plain(STAGE_TEXT[r.stage])}</span>
            <b className="num" style={{ fontSize: 24, color: r.over ? 'var(--d-alarm)' : undefined }}>{r.pct === null ? '-' : `${r.pct.toFixed(1)}%`}</b>
            <span className="small muted">{r.made ? `${r.lost} lost of ${r.made}` : 'None made in 4 weeks'}</span>
          </div>
        ))}
      </div>
      <p className="small" style={{ marginTop: 10 }}>
        Losses multiply: at these rates <b>{Math.round(left * 100)}%</b> of what you start reaches harvest. Four stages at 5% leave about 81% (textbook t16, our farm). 5% is a ceiling; set your own after about 3 months of records.
      </p>
      {edit && (
        <SheetForm
          title="Contamination target"
          section={LAB}
          today={today}
          onClose={() => setEdit(false)}
          initial={{ t: String(target) }}
          fields={[{ kind: 'number', key: 't', label: 'Target at every stage', unit: '%', quick: [3, 5, 8, 10] }]}
          label={(v) => `CONTAMINATION TARGET SET TO ${nv(v, 't')}%`}
          save={(v) => savePractice(s.store, d.practice, { contamTargetPct: nv(v, 't') ?? target })}
          done={(v) => `Target set to ${nv(v, 't')}%.`}
        />
      )}
    </Card>
  )
}

function AddCulture({ d, today, onClose }: { d: Lab; today: string; onClose: () => void }) {
  const s = useSave()
  return (
    <SheetForm
      title="Add a master or a bought culture"
      section={LAB}
      today={today}
      onClose={onClose}
      initial={{ strain: d.strains.find((x) => x.active)?.id ?? '', kind: 'slant', p: '0', n: '1', day: today, loc: '' }}
      fields={[
        { kind: 'pick', key: 'strain', label: 'Strain', options: d.strains.map((x) => ({ id: x.id, label: x.code, sub: speciesLook(x.species_key).name })) },
        { kind: 'seg', key: 'kind', label: 'Kind', options: MASTER_KINDS.map((k) => ({ id: k, label: k === 'liquid' ? 'LC' : k === 'water' ? 'Water tube' : k === 'spore_print' ? 'Spore print' : plain(KIND_LABEL[k]) })) },
        { kind: 'seg', key: 'p', label: 'Level', options: [0, 1, 2, 3, 4].map((i) => ({ id: String(i), label: i === 0 ? 'Master' : `P${i}` })) },
        { kind: 'number', key: 'n', label: 'How many', decimal: false, quick: [1, 2, 4] },
        { kind: 'day', key: 'day', label: 'Made or arrived on' },
        { kind: 'text', key: 'loc', label: 'Where it is', optional: true, placeholder: 'Culture fridge' },
      ]}
      label={(v) => `${nv(v, 'n')} ${sv(v, 'kind').toUpperCase()} ADDED`}
      save={(v) => addCultures(s.store, { strain: d.strains.find((x) => x.id === sv(v, 'strain'))!, parent: null, kind: sv(v, 'kind') as CultureKind, count: nv(v, 'n') ?? 1, p_level: Number(sv(v, 'p')), made_on: sv(v, 'day'), location: sv(v, 'loc').trim() || null, existing: d.cultures })}
      done={(v) => `${nv(v, 'n')} added.`}
    />
  )
}

// ---------- labels ----------

function LabelCard({ r }: { r: ShelfRow }) {
  return (
    <div className="d-qrlabel">
      <QrSvg text={recordUrl(r.key, location)} />
      <div>
        <b>{r.name}</b>
        <span>
          {speciesLook(r.species).name} · {r.what}
        </span>
        <span>
          {r.kind === 'grain' ? 'Inoc' : 'Made'} {r.made}
        </span>
        <em>MY/CO/L · Black Flag Fungi</em>
      </div>
    </div>
  )
}

function LabelsTab({ rows, picked, setPicked }: { rows: ShelfRow[]; picked: Set<string>; setPicked: (s: Set<string>) => void }) {
  const [printing, setPrinting] = useState(false)
  const chosen = rows.filter((r) => picked.has(r.key))
  const toggle = (k: string) => {
    const n = new Set(picked)
    if (n.has(k)) n.delete(k)
    else n.add(k)
    setPicked(n)
  }
  useEffect(() => {
    if (!printing) return
    const t = window.setTimeout(() => (window.print(), setPrinting(false)), 80)
    return () => window.clearTimeout(t)
  }, [printing])
  return (
    <div className="d-grid two">
      <Card title={`Pick labels · ${chosen.length} of ${rows.length}`} right={<span className="d-actions"><Btn kind="quiet" sm onClick={() => setPicked(new Set(rows.map((r) => r.key)))}>All</Btn><Btn kind="quiet" sm onClick={() => setPicked(new Set())}>None</Btn></span>}>
        {rows.length ? (
          <div className="d-list">
            {rows.map((r) => (
              <CheckRow key={r.key} on={picked.has(r.key)} onChange={() => toggle(r.key)} label={r.name} sub={`${r.code} · ${r.what}`} />
            ))}
          </div>
        ) : (
          <p className="muted">Nothing on the shelf to label.</p>
        )}
      </Card>
      <Card title="Sheet" right={<Btn kind="primary" sm disabled={!chosen.length} onClick={() => setPrinting(true)}>Print {chosen.length || ''}</Btn>}>
        <div className="d-stack">
          <p className="small muted">Each label is about 64 × 32 mm, 3 across on A4 or Letter. The code opens that record in MY/CO/L. Until the database is linked, only the device that made the record can open it.</p>
          <div className="d-qrsheet">
            {chosen.slice(0, 6).map((r) => (
              <LabelCard key={r.key} r={r} />
            ))}
          </div>
          {chosen.length > 6 && <p className="small muted">And {chosen.length - 6} more on the sheet.</p>}
          {!chosen.length && <p className="small muted">Pick labels on the left. From any record, Label adds it here.</p>}
        </div>
      </Card>
      {printing &&
        createPortal(
          <div className="xeno-print cook-print d-print-labels">
            {chosen.map((r) => (
              <LabelCard key={r.key} r={r} />
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}
