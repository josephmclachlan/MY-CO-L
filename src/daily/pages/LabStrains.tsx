import { useMemo, useRef, useState } from 'react'
import { SPECIES } from '../../data/species'
import { bankStatus } from '../../lib/bank'
import { DEFAULT_SOURCE, addCultures, newStrain } from '../../lib/xenoActions'
import { MASTER_KINDS, KIND_LABEL, STRAINS_ON_FILE, buildTree, cultureAge, flatten, grainAge, grainRemaining, isActiveCulture, nextStrainCode, pCounts, type CultureKind, type Strain, type TreeNode } from '../../lib/xeno'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { speciesLook } from '../species'
import { Btn, Card, Empty, FilterChips, Kpi, Overlay, SpeciesBadge, Tabs, Toggle, dayShort, usePhone } from '../ui/kit'
import { SheetForm, sv, type Values } from '../ui/form'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { TwoTap } from '../ui/twotap'
import { plain, typed } from '../plain'
import { useSave } from '../forms/frame'
import { Kv, LAB, RecordSheet, cultureWord, grainWord, useLab, type Lab } from './labParts'

// Strains (Terminal XENOGENETICS > STRAINS and LINEAGE): every strain, what it has on the shelf, and its family tree
// from the master down to the block lots. Tap any record in the tree for its next step.

type Tab = 'list' | 'tree'

export function Strains({ f }: { f: Farm }) {
  const intent = useIntent()
  const d = useLab()
  const [tab, setTab] = useState<Tab>(intent === 'tab:tree' ? 'tree' : 'list')
  const [openId, setOpenId] = useState<string | null>(intent?.startsWith('open:') ? intent.slice(5) : null)
  const [treeId, setTreeId] = useState<string | null>(null)
  const [adding, setAdding] = useState(intent === 'add')
  const active = d.strains.filter((s) => s.active)
  const live = d.cultures.filter(isActiveCulture)
  const grain = d.runs.map((g) => ({ g, left: grainRemaining(g, d.runs, d.lots) })).filter((x) => x.left > 0)
  const g1 = grain.filter((x) => x.g.generation === 'G1').reduce((n, x) => n + x.left, 0)
  const g2 = grain.filter((x) => x.g.generation === 'G2').reduce((n, x) => n + x.left, 0)
  const opened = d.strains.find((s) => s.id === openId) ?? null
  const showTree = (id: string) => (setTreeId(id), setTab('tree'), setOpenId(null))
  return (
    <Page title="Strains" sub="Every strain on file, what it has on the shelf, and its family tree from the master to the block lots." actions={<Btn kind="primary" onClick={() => setAdding(true)}>Register a strain</Btn>}>
      <div className="d-grid kpi">
        <Kpi label="Active strains" value={String(active.length)} color={LAB.color} sentence={`${d.strains.length} on file. Cap n Stem's list has ${STRAINS_ON_FILE}.`} />
        <Kpi label="Live cultures" value={String(live.length)} color={LAB.color} sentence={`${live.filter((c) => c.kind === 'plate').length} plates, ${live.filter((c) => c.kind === 'slant' || c.kind === 'water').length} bank tubes.`} />
        <Kpi label="Grain on the shelf" value={`${g1 + g2} bags`} color={LAB.color} sentence={`${g1} G1 masters, ${g2} G2 spawn.`} />
      </div>
      <Tabs value={tab} onPick={setTab} options={[{ id: 'list', label: 'Strains' }, { id: 'tree', label: 'Family tree' }]} />
      {tab === 'list' && (
        <RecordTable
          rows={d.strains}
          rowKey={(s) => s.id}
          noun="strains"
          csv="strains"
          find={(s) => `${s.code} ${s.name ?? ''} ${s.source ?? ''} ${speciesLook(s.species_key).name}`}
          onRow={(s) => setOpenId(s.id)}
          title={(s) => `${s.code} · ${speciesLook(s.species_key).name}`}
          lead={(s) => <SpeciesBadge species={s.species_key} />}
          empty={<Empty text="No strains on file. Register the first one when it arrives." action="Register a strain" onAction={() => setAdding(true)} />}
          cols={[
            { key: 'code', card: false, label: 'Strain', cell: (s) => <b style={{ fontWeight: 600 }}>{s.code}</b>, val: (s) => s.code },
            { key: 'sp', card: false, label: 'Species', cell: (s) => speciesLook(s.species_key).name, val: (s) => speciesLook(s.species_key).name },
            { key: 'name', label: 'Name', cell: (s) => typed(s.name) || '-', val: (s) => s.name ?? '' },
            { key: 'shelf', label: 'On the shelf', cell: (s) => shelfText(s, d), val: (s) => pCounts(s.id, d.cultures).plates },
            { key: 'bank', label: 'Bank', cell: (s) => bankText(s, d), val: (s) => bankStatus(s, d.cultures, d.checks, d.tests, d.practice).warnings.length },
            { key: 'src', label: 'Source', cell: (s) => typed(s.source) || '-', val: (s) => s.source ?? '' },
            { key: 'st', label: 'State', cell: (s) => (s.active ? 'Active' : 'Retired'), val: (s) => (s.active ? 1 : 0) },
          ]}
        />
      )}
      {tab === 'tree' && <TreeTab d={d} today={f.today} strainId={treeId ?? active[0]?.id ?? d.strains[0]?.id ?? null} onStrain={setTreeId} />}
      {opened && <StrainSheet s={opened} d={d} today={f.today} onClose={() => setOpenId(null)} onTree={() => showTree(opened.id)} />}
      {adding && <RegisterForm d={d} today={f.today} onClose={() => setAdding(false)} onDone={(id) => setOpenId(id)} />}
    </Page>
  )
}

function shelfText(s: Strain, d: Lab) {
  const pc = pCounts(s.id, d.cultures)
  const parts = [pc.master ? `${pc.master} master` : '', ...pc.p.map((n, i) => (n ? `${n} P${i + 1}` : '')), pc.past ? `${pc.past} past P4` : ''].filter(Boolean)
  return parts.join(' · ') || 'Nothing'
}
function bankText(s: Strain, d: Lab) {
  const b = bankStatus(s, d.cultures, d.checks, d.tests, d.practice)
  const tubes = b.slants + b.offsiteSlants + b.water + b.offsiteWater
  if (!tubes) return 'Not banked'
  return `${b.slants + b.offsiteSlants} slants, ${b.water + b.offsiteWater} water${b.warnings.length ? ` · ${b.warnings.length} to do` : ''}`
}

function StrainSheet({ s, d, today, onClose, onTree }: { s: Strain; d: Lab; today: string; onClose: () => void; onTree: () => void }) {
  const nav = useNav()
  const sv2 = useSave()
  const [edit, setEdit] = useState(false)
  const pc = pCounts(s.id, d.cultures)
  const b = bankStatus(s, d.cultures, d.checks, d.tests, d.practice)
  const used = d.cultures.some((c) => c.strain_id === s.id) || d.runs.some((g) => g.strain_id === s.id)
  const lots = d.lots.filter((l) => l.strain_id === s.id)
  const max = Math.max(4, pc.master, ...pc.p)
  return (
    <Overlay
      title={`${s.code} · ${speciesLook(s.species_key).name}`}
      onClose={onClose}
      foot={
        <>
          <TwoTap kind="outline" sm={false} disabled={used} onYes={async () => ((await sv2.run(`${s.code} DELETED`, () => sv2.store.del('strains', s.id).then(() => true), () => `${s.code} deleted.`)) ? onClose() : undefined)}>
            Delete
          </TwoTap>
          <Btn kind="outline" onClick={() => void sv2.run(s.active ? `${s.code} RETIRED` : `${s.code} ACTIVE`, () => sv2.store.put('strains', { ...s, active: !s.active }), () => (s.active ? `${s.code} retired.` : `${s.code} active again.`))}>
            {s.active ? 'Retire' : 'Make active'}
          </Btn>
          <Btn kind="outline" onClick={() => setEdit(true)}>Edit</Btn>
          <Btn kind="primary" onClick={onTree}>Family tree</Btn>
        </>
      }
    >
      <div className="d-stack">
        <div className="d-kv">
          <Kv k="Name" v={typed(s.name) || 'Not set'} />
          <Kv k="Source" v={typed(s.source) || 'Not set'} />
          <Kv k="State" v={s.active ? 'Active' : 'Retired'} />
          <Kv k="Block lots" v={lots.length ? `${lots.length}, last knocked ${dayShort(lots.map((l) => l.knock_date).sort().reverse()[0])}` : 'None yet'} />
          {s.notes && <Kv k="Notes" v={typed(s.notes)} />}
        </div>
        <Card title="Cultures by level">
          <div className="d-stack" style={{ gap: 6 }}>
            {[['Master', pc.master], ...pc.p.map((n, i) => [`P${i + 1}`, n] as [string, number])].map(([l, n]) => (
              <div key={l as string} className="d-pull">
                <span className="nm">{l}</span>
                <span className="bars" aria-hidden="true">
                  <i className="have" style={{ width: `${((n as number) / max) * 100}%` }} />
                </span>
                <span className="num small">{n}</span>
              </div>
            ))}
            {pc.past > 0 && <p className="small" style={{ color: 'var(--d-soon)' }}>{pc.past} past P4: expand from the bank, not from old plates (F03-0264).</p>}
          </div>
        </Card>
        <Card title="Bank" right={<Btn kind="quiet" sm onClick={() => nav.go('bank', `open:${s.id}`)}>Culture bank</Btn>}>
          <p className="small">
            {b.slants + b.offsiteSlants} slants, {b.water + b.offsiteWater} water tubes, {b.offsiteSlants + b.offsiteWater} off site. {b.passed ? `${b.passed} T/E test passed.` : b.pendingTests ? 'T/E test running.' : 'No T/E test yet.'}
          </p>
          {b.warnings.map((w) => (
            <p key={w} className="small" style={{ color: 'var(--d-soon)' }}>
              {plain(w)}
            </p>
          ))}
        </Card>
      </div>
      {edit && (
        <SheetForm
          title={`Edit ${s.code}`}
          section={LAB}
          today={today}
          onClose={() => setEdit(false)}
          initial={{ code: s.code, name: s.name ?? '', source: s.source ?? '', sp: s.species_key, notes: s.notes ?? '' }}
          fields={[
            { kind: 'text', key: 'code', label: 'Code', upper: true },
            { kind: 'pick', key: 'sp', label: 'Species', options: SPECIES.map((x) => ({ id: x.id, label: speciesLook(x.id).name })) },
            { kind: 'text', key: 'name', label: 'Name', optional: true },
            { kind: 'text', key: 'source', label: 'Source', optional: true },
            { kind: 'note', key: 'notes', label: 'Notes', optional: true },
          ]}
          check={(v) => (d.strains.some((x) => x.id !== s.id && x.code.toUpperCase() === sv(v, 'code').trim().toUpperCase()) ? `${sv(v, 'code').toUpperCase()} is already on file.` : null)}
          label={() => `${s.code} SAVED`}
          save={(v) => sv2.store.put('strains', { ...s, code: sv(v, 'code').trim().toUpperCase(), species_key: sv(v, 'sp'), name: sv(v, 'name').trim() || null, source: sv(v, 'source').trim() || null, notes: sv(v, 'notes').trim() || null })}
          done={() => 'Strain saved.'}
        />
      )}
    </Overlay>
  )
}

function RegisterForm({ d, today, onClose, onDone }: { d: Lab; today: string; onClose: () => void; onDone: (id: string) => void }) {
  const s = useSave()
  const made = useRef<string | null>(null)
  const code = (v: Values) => (sv(v, 'code').trim() || nextStrainCode(sv(v, 'sp') || 'blue-oyster', d.strains)).toUpperCase()
  return (
    <SheetForm
      title="Register a strain"
      section={LAB}
      today={today}
      onClose={() => (made.current ? onDone(made.current) : null, onClose())}
      initial={{ sp: 'blue-oyster', code: '', name: '', source: DEFAULT_SOURCE, arrived: 'plate', day: today }}
      fields={[
        { kind: 'pick', key: 'sp', label: 'Species', options: SPECIES.map((x) => ({ id: x.id, label: speciesLook(x.id).name })) },
        { kind: 'text', key: 'code', label: 'Code', optional: true, upper: true, hint: 'Leave it empty for the next free code (species letters and a number).' },
        { kind: 'info', key: 'c', label: 'Code to use', text: (v) => code(v) },
        { kind: 'text', key: 'name', label: 'Name', optional: true },
        { kind: 'text', key: 'source', label: 'Source', optional: true },
        { kind: 'seg', key: 'arrived', label: 'Arrived as (the master, P0)', options: [...MASTER_KINDS.filter((k) => k !== 'spore_print').map((k) => ({ id: k, label: k === 'liquid' ? 'LC' : k === 'water' ? 'Water tube' : plain(KIND_LABEL[k]) })), { id: 'none', label: 'Not yet' }] },
        { kind: 'day', key: 'day', label: 'Arrived on', when: (v) => sv(v, 'arrived') !== 'none' },
      ]}
      check={(v) => (d.strains.some((x) => x.code.toUpperCase() === code(v)) ? `${code(v)} is already on file.` : null)}
      label={(v) => `STRAIN ${code(v)} REGISTERED`}
      save={async (v) => {
        const row = newStrain({ species_key: sv(v, 'sp'), code: code(v), name: sv(v, 'name'), source: sv(v, 'source') })
        await s.store.put('strains', row)
        // The culture as received is the master, P0 (t08-proc-our-intake step 1).
        if (sv(v, 'arrived') !== 'none') await addCultures(s.store, { strain: row, parent: null, kind: sv(v, 'arrived') as CultureKind, count: 1, p_level: 0, made_on: sv(v, 'day'), location: 'CULTURE FRIDGE', existing: d.cultures })
        made.current = row.id
      }}
      done={(v) => `${code(v)} registered.${sv(v, 'arrived') !== 'none' ? ' Its master is on file. Next: plate it and bank it.' : ''}`}
      saveWord={() => 'Register'}
    />
  )
}

// ---------- family tree ----------

const COL = 176
const ROW = 52
const NODE_W = 156

interface NodeLook {
  tag: string
  l1: string
  l2: string
  tone: 'root' | 'live' | 'old' | 'over' | 'spent' | 'contam'
  color: string
}
const KIND_COLOR: Record<string, string> = { master: '#4E33A3', plate: '#6A4BC4', tube: '#8B6FD8', lc: '#3E7CB1', G1: '#B4530A', G2: '#D98A00', lot: '#1E7B4F' }

function lookOf(n: TreeNode, d: Lab, strain: Strain, today: string): NodeLook {
  if (n.type === 'strain') return { tag: strain.code.slice(0, 2), l1: strain.code, l2: speciesLook(strain.species_key).name, tone: 'root', color: speciesLook(strain.species_key).color }
  if (n.type === 'culture') {
    const c = d.cultures.find((x) => x.id === n.id)!
    const a = cultureAge(c, today)
    const tone = c.status === 'contaminated' ? 'contam' : c.status === 'used_up' || c.status === 'discarded' ? 'spent' : a.state === 'over' ? 'over' : a.state === 'warn' ? 'old' : 'live'
    const tag = c.p_level === 0 ? 'M' : c.kind === 'slant' ? 'S' : c.kind === 'water' ? 'W' : c.kind === 'liquid' ? 'LC' : `P${c.p_level ?? '?'}`
    const color = c.p_level === 0 ? KIND_COLOR.master : c.kind === 'slant' || c.kind === 'water' ? KIND_COLOR.tube : c.kind === 'liquid' ? KIND_COLOR.lc : KIND_COLOR.plate
    return { tag, l1: cultureWord(c), l2: `${dayShort(c.made_on)}${c.status === 'clean' ? '' : ` · ${c.status === 'cold_storage' ? 'fridge' : c.status.replace('_', ' ')}`}${c.offsite ? ' · off site' : ''}`, tone, color }
  }
  if (n.type === 'grain') {
    const g = d.runs.find((x) => x.id === n.id)!
    const left = grainRemaining(g, d.runs, d.lots)
    const a = grainAge(g, strain.species_key, today)
    const tone = g.status === 'contaminated' ? 'contam' : left <= 0 ? 'spent' : a.state === 'over' ? 'over' : a.state === 'warn' ? 'old' : 'live'
    return { tag: g.generation, l1: `${grainWord(g)} ×${g.bag_count}`, l2: `${dayShort(g.inoculated_on)} · ${left > 0 ? `${left} left` : 'used'}`, tone, color: KIND_COLOR[g.generation] }
  }
  const l = d.lots.find((x) => x.id === n.id)!
  return { tag: 'B', l1: `${l.lot_code} · ${l.bag_count} blocks`, l2: `${dayShort(l.knock_date)} · ${l.status}`, tone: l.status === 'lost' ? 'contam' : l.status === 'spent' ? 'spent' : 'live', color: KIND_COLOR.lot }
}

function TreeTab({ d, today, strainId, onStrain }: { d: Lab; today: string; strainId: string | null; onStrain: (id: string) => void }) {
  const phone = usePhone()
  const [spent, setSpent] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const strain = d.strains.find((s) => s.id === strainId) ?? null
  const root = useMemo(() => (strain ? buildTree(strain, d.cultures, d.runs, d.lots, spent) : null), [strain, d.cultures, d.runs, d.lots, spent])
  if (!strain || !root) return <Empty text="No strains yet. Register one, then its family tree grows here." />
  const nodes = flatten(root)
  const depth = Math.max(...nodes.map((n) => n.x))
  const rows = Math.max(1, ...nodes.map((n) => n.y + 1))
  const W = (depth + 1) * COL + 24
  const H = rows * ROW + 12
  const pos = (n: TreeNode) => [12 + n.x * COL, 8 + n.y * ROW] as const
  return (
    <>
      <FilterChips label="Strain" value={strain.id} onPick={onStrain} options={d.strains.map((s) => ({ id: s.id, label: s.code }))} />
      <Card
        title={`${strain.code} · ${speciesLook(strain.species_key).name}`}
        right={<Toggle on={spent} onChange={setSpent} label="Show used up" />}
      >
        <div className="d-legend" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 10 }}>
          {[['Master', KIND_COLOR.master], ['Plate', KIND_COLOR.plate], ['Bank tube', KIND_COLOR.tube], ['LC', KIND_COLOR.lc], ['G1 master', KIND_COLOR.G1], ['G2 spawn', KIND_COLOR.G2], ['Block lot', KIND_COLOR.lot]].map(([l, c]) => (
            <span key={l} className="small">
              <i style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 3, background: c, marginRight: 5 }} />
              {l}
            </span>
          ))}
        </div>
        <div className="d-tree-wrap">
          <svg className="d-tree" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Family tree of ${strain.code}`}>
            {nodes.map((n) =>
              n.children.map((c) => {
                const [px, py] = pos(n)
                const [cx, cy] = pos(c)
                const x1 = px + NODE_W
                const y1 = py + 20
                const y2 = cy + 20
                const mx = x1 + (cx - x1) / 2
                return <path key={`${n.key}-${c.key}`} className="ln" d={`M${x1} ${y1}C${mx} ${y1} ${mx} ${y2} ${cx} ${y2}`} />
              }),
            )}
            {nodes.map((n) => {
              const [x, y] = pos(n)
              const lk = lookOf(n, d, strain, today)
              return (
                <g key={n.key} className={`nd ${lk.tone}`} transform={`translate(${x} ${y})`} role="button" tabIndex={0} aria-label={`${lk.l1}, ${lk.l2}`} onClick={() => n.type !== 'strain' && setOpen(n.key)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && n.type !== 'strain' && (e.preventDefault(), setOpen(n.key))}>
                  <rect className="box" width={NODE_W} height={40} rx={9} />
                  <rect x={6} y={8} width={26} height={24} rx={6} fill={lk.color} opacity={lk.tone === 'spent' ? 0.35 : 1} />
                  <text x={19} y={24} className="tag">
                    {lk.tag}
                  </text>
                  <text x={40} y={17} className="t1">
                    {lk.l1.length > 18 ? `${lk.l1.slice(0, 17)}…` : lk.l1}
                  </text>
                  <text x={40} y={31} className="t2">
                    {lk.l2.length > 22 ? `${lk.l2.slice(0, 21)}…` : lk.l2}
                  </text>
                  {lk.tone === 'contam' && <path className="x" d={`M${NODE_W - 16} 8l8 8m0 -8l-8 8`} />}
                </g>
              )
            })}
          </svg>
        </div>
        {root.children.length === 0 && <p className="muted">No cultures yet. Add the master from Culture stock.</p>}
        <p className="small muted" style={{ marginTop: 8 }}>
          {phone ? 'Swipe sideways to follow a line. ' : ''}Tap a box for its next step: copies, grain, G2, blocks, a loss. Amber is getting old, red is past its limit or contaminated.
        </p>
      </Card>
      {open && <RecordSheet k={open} d={d} today={today} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </>
  )
}

