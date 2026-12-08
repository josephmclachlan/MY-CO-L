import { useMemo, useState } from 'react'
import { SPECIES } from '../../data/species'
import { lineSpecies, weekLines } from '../../data/cropplan'
import { ROOMS } from '../../data/rooms'
import { sourceChoices } from '../../lib/spawnbuy'
import { expectFor, MISSION_GUESSES } from '../../lib/mission'
import { planSplit, survivors } from '../../lib/records'
import { bulkLots, cleanCart, inoculateCart, splitLot, type CartLine } from '../../lib/recordsActions'
import { resolveScan } from '../../lib/scan'
import { addDays, type BlockLot, type GrainRun, type Culture } from '../../lib/xeno'
import type { CookRun } from '../../lib/cook'
import { useTable } from '../../store/StoreContext'
import { useQrReader } from '../../components/Scanner'
import type { Farm } from '../data'
import { useNav } from '../nav/route'
import { Btn, Card, CheckRow, DayField, FilterChips, PickField, Segmented, TextField, dayShort, numOf, type PickOption } from '../ui/kit'
import { TwoTap } from '../ui/twotap'
import { speciesLook, bySpeciesOrder } from '../species'
import { plain } from '../plain'
import { WhoField, getInitials, saveInitials, useSave } from '../forms/frame'
import { hazardOptions } from './labParts'

// Grow > Lots tools (Terminal MISSION CONTROL > BULK, SCAN and GUESSES): change many lots at once, split a lot,
// fill a cart with several lots, find a label by camera or code. Saves go through src/lib/recordsActions.ts;
// every button is one undo step.

const roomWord = (id: string | null | undefined) => (id ? plain(ROOMS.find((r) => r.id === id)?.name ?? id) : 'Not set')
const ROOM_OPTS: PickOption[] = ROOMS.filter((r) => r.id !== 'boiling').map((r) => ({ id: r.id, label: roomWord(r.id) }))
const activeOf = (lots: BlockLot[]) => lots.filter((l) => l.status === 'incubating' || l.status === 'fruiting')

// ---------- change many ----------

type Act = 'fruit' | 'room' | 'cart' | 'split' | 'spent' | 'lost'
const ACTS: { id: Act; label: string }[] = [
  { id: 'fruit', label: 'Move to fruiting' },
  { id: 'room', label: 'Set room' },
  { id: 'cart', label: 'Set cart' },
  { id: 'split', label: 'Split one' },
  { id: 'spent', label: 'Mark spent' },
  { id: 'lost', label: 'Mark lost' },
]

export function ChangeMany({ f, start }: { f: Farm; start?: string[] }) {
  const s = useSave()
  const active = useMemo(() => activeOf(f.rec.lots).sort((a, b) => a.knock_date.localeCompare(b.knock_date) || a.lot_code.localeCompare(b.lot_code)), [f.rec.lots])
  const [sp, setSp] = useState('all')
  const [st, setSt] = useState<'all' | 'incubating' | 'fruiting'>('all')
  const [cartF, setCartF] = useState('all')
  const [pick, setPick] = useState<string[]>(start ?? [])
  const [act, setAct] = useState<Act>('fruit')
  const [day, setDay] = useState(f.today)
  const [room, setRoom] = useState('fruiting')
  const [cart, setCart] = useState('')
  const [haz, setHaz] = useState<string | null>(null)
  const [n, setN] = useState('')
  const [splitRoom, setSplitRoom] = useState<string | null>(null)
  const carts = [...new Set(active.map((l) => (l.cart ?? '').toUpperCase()).filter(Boolean))].sort()
  const kinds = [...new Set(active.map((l) => l.species_key))].sort(bySpeciesOrder)
  const list = active.filter((l) => (sp === 'all' || l.species_key === sp) && (st === 'all' || l.status === st) && (cartF === 'all' || (l.cart ?? '').toUpperCase() === cartF))
  const chosen = active.filter((l) => pick.includes(l.id))
  const blocks = chosen.reduce((k, l) => k + survivors(l, f.rec.losses), 0)
  const one = chosen.length === 1 ? chosen[0] : null
  const k = numOf(n)
  const plan = one && k !== null ? planSplit(one, f.rec.losses, f.rec.harvests, f.rec.lots, Math.floor(k)) : null
  const toggle = (id: string) => setPick((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const lotsWord = (c: number) => `${c} ${c === 1 ? 'lot' : 'lots'}`

  const go = async () => {
    const lots = chosen
    const w = lotsWord(lots.length)
    let ok: unknown = null
    if (act === 'fruit') ok = await s.run(`${lots.length} LOTS MOVED TO FRUITING`, () => bulkLots(s.store, lots, { status: 'fruiting', day }, f.rec.losses), () => `${w} moved to fruiting.`)
    else if (act === 'room') ok = await s.run(`${lots.length} LOTS: ROOM ${room.toUpperCase()}`, () => bulkLots(s.store, lots, { room }, f.rec.losses), () => `${w} now in ${roomWord(room).toLowerCase()}.`)
    else if (act === 'cart') ok = await s.run(`${lots.length} LOTS: CART ${cleanCart(cart) ?? 'CLEARED'}`, () => bulkLots(s.store, lots, { cart: cart || null }, f.rec.losses), () => (cleanCart(cart) ? `${w} on cart ${cleanCart(cart)}.` : `Cart cleared on ${w}.`))
    else if (act === 'spent') ok = await s.run(`${lots.length} LOTS MARKED SPENT`, () => bulkLots(s.store, lots, { status: 'spent' }, f.rec.losses), () => `${w} marked spent.`)
    else if (act === 'lost') ok = await s.run(`${lots.length} LOTS LOST`, () => bulkLots(s.store, lots, { status: 'lost', hazard: haz && haz !== 'unknown' ? haz : null }, f.rec.losses), () => `${w} marked lost, ${blocks} blocks.`)
    else if (act === 'split' && one && k !== null) {
      const lot = one
      ok = await s.run(`LOT ${lot.lot_code} SPLIT`, () => splitLot(s.store, { lot, losses: f.rec.losses, harvests: f.rec.harvests, lots: f.rec.lots, n: Math.floor(k), cart: cart.trim() ? cart : undefined, room: splitRoom ?? undefined }), (c) => `${c.lot_code} made with ${c.bag_count} blocks from ${lot.lot_code}.`)
      if (ok) (setN(''), setCart(''), setSplitRoom(null))
    }
    if (ok) setPick([])
  }

  if (!active.length) return <Card><p className="small muted">No live lots.</p></Card>
  const btnWord = `${ACTS.find((a) => a.id === act)!.label}${chosen.length ? `, ${lotsWord(chosen.length)}` : ''}`
  const blocked = !chosen.length ? 'Tick the lots first.' : act === 'split' && !one ? 'Tick exactly one lot to split.' : act === 'split' && !plan ? 'Type how many blocks to split off.' : act === 'split' && plan && !plan.ok ? plain(plan.error ?? '') : null
  return (
    <div className="d-twocol">
      <Card title="1. Tick the lots" right={<span className="small muted">{pick.length ? `${lotsWord(pick.length)}, ${blocks} blocks` : `${list.length} shown`}</span>}>
        {kinds.length > 1 && <FilterChips label="Species" value={sp} onPick={setSp} options={[{ id: 'all', label: 'All' }, ...kinds.map((x) => ({ id: x, label: speciesLook(x).name }))]} />}
        <div className="d-actions" style={{ alignItems: 'center' }}>
          <Segmented label="Now" value={st} onPick={setSt} options={[{ id: 'all', label: 'Any' }, { id: 'incubating', label: 'Incubating' }, { id: 'fruiting', label: 'Fruiting' }]} />
          {carts.length > 0 && <FilterChips label="Cart" value={cartF} onPick={setCartF} options={[{ id: 'all', label: 'Any cart' }, ...carts.map((c) => ({ id: c, label: c }))]} />}
        </div>
        <div className="d-ticklist">
          {list.map((l) => (
            <CheckRow key={l.id} on={pick.includes(l.id)} onChange={() => toggle(l.id)} label={`${l.lot_code} · ${speciesLook(l.species_key).name}`} sub={`${l.status === 'fruiting' ? 'Fruiting' : 'Incubating'} · ${survivors(l, f.rec.losses)} blocks · knocked ${dayShort(l.knock_date)}${l.cart ? ` · cart ${l.cart}` : ''}${l.room && l.room !== (l.status === 'fruiting' ? 'fruiting' : 'incubation') ? ` · ${roomWord(l.room).toLowerCase()}` : ''}`} />
          ))}
        </div>
        <div className="d-actions">
          <Btn sm kind="outline" onClick={() => setPick([...new Set([...pick, ...list.map((l) => l.id)])])}>Tick all {list.length} shown</Btn>
          <Btn sm kind="quiet" disabled={!pick.length} onClick={() => setPick([])}>Clear ticks</Btn>
        </div>
      </Card>
      <Card title="2. Pick what to do">
        <div className="d-chips" role="radiogroup" aria-label="What to do">
          {ACTS.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={act === a.id} className={`d-fchip${act === a.id ? ' on' : ''}`} onClick={() => setAct(a.id)}>
              {a.label}
            </button>
          ))}
        </div>
        {act === 'fruit' && <DayField label="Moved on" value={day} onChange={setDay} today={f.today} max={f.today} />}
        {act === 'room' && <PickField label="Room" value={room} options={ROOM_OPTS} onPick={setRoom} />}
        {(act === 'cart' || act === 'split') && <TextField label={act === 'split' ? 'New cart (blank keeps the same)' : 'Cart name (blank clears it)'} value={cart} onChange={(v) => setCart(v.toUpperCase())} placeholder="C-07" />}
        {act === 'split' && (
          <>
            <TextField label="Blocks to split off" value={n} onChange={setN} decimal placeholder="0" hint={one ? `${survivors(one, f.rec.losses)} alive in ${one.lot_code}. Only before its first pick.` : 'Tick one lot.'} />
            <PickField label="New room" value={splitRoom} options={ROOM_OPTS} onPick={setSplitRoom} placeholder="Same room" />
            {plan?.ok && <p className="small">{plan.childCode} gets {plan.childBlocks} blocks; {one!.lot_code} keeps {plan.parentLeft}.</p>}
          </>
        )}
        {act === 'lost' && (
          <>
            <PickField label="What was it" value={haz} options={hazardOptions()} onPick={setHaz} placeholder="Choose" />
            <p className="small" style={{ color: 'var(--d-soon)' }}>Every live block of each ticked lot is logged as lost ({blocks} blocks).</p>
          </>
        )}
        {s.err && <p className="small" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
        {blocked && <p className="small muted">{blocked}</p>}
        <div className="d-actions">
          {act === 'spent' || act === 'lost' ? (
            <TwoTap kind="outline" sm={false} disabled={!!blocked || s.busy} onYes={() => void go()}>{btnWord}</TwoTap>
          ) : (
            <Btn kind="primary" disabled={!!blocked || s.busy} onClick={() => void go()}>
              {btnWord}
            </Btn>
          )}
        </div>
        <p className="small muted">One press changes every ticked lot, and one Undo takes it all back.</p>
      </Card>
    </div>
  )
}

// ---------- fill a cart ----------

interface Line {
  key: number
  species: string
  strainId: string | null
  grainId: string | null
  blocks: string
  source: string | null
}
const newLine = (species = 'blue-oyster'): Line => ({ key: Date.now() + Math.random(), species, strainId: null, grainId: null, blocks: '', source: null })

export function FillCart({ f }: { f: Farm }) {
  const s = useSave()
  const cooks = useTable<CookRun>('cook_runs')
  const grainAll = useTable<GrainRun>('grain_runs')
  const species = useMemo(() => SPECIES.filter((x) => x.cat || x.plan).map((x) => x.id).sort(bySpeciesOrder), [])
  const nextCart = useMemo(() => {
    const used = f.rec.lots.map((l) => /^C-(\d+)$/.exec((l.cart ?? '').toUpperCase())).filter(Boolean).map((x) => Number(x![1]))
    return `C-${String((used.length ? Math.max(...used) : 0) + 1).padStart(2, '0')}`
  }, [f.rec.lots])
  const [cart, setCart] = useState('')
  const [knock, setKnock] = useState(f.today)
  const [who, setWho] = useState(getInitials)
  const [cookId, setCookId] = useState<string | null>(null)
  const [room, setRoom] = useState('incubation')
  const [lines, setLines] = useState<Line[]>([newLine()])
  const [made, setMade] = useState<BlockLot[] | null>(null)
  const plan = weekLines(knock)
  const planFill = plan.filter((p) => p.blocks > 0)
  const name = cleanCart(cart || nextCart) ?? nextCart
  const onCart = activeOf(f.rec.lots).filter((l) => (l.cart ?? '').toUpperCase() === name)
  const total = lines.reduce((n, l) => n + (numOf(l.blocks) ?? 0), 0)
  const upd = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)))
  const recentCooks = [...cooks].sort((a, b) => (b.started_at ?? b.created_at ?? '').localeCompare(a.started_at ?? a.created_at ?? '')).slice(0, 12)
  const cookOpts: PickOption[] = recentCooks.map((c) => ({ id: c.id, label: `${dayShort((c.started_at ?? c.created_at ?? '').slice(0, 10))}${c.unit_label ? `, ${plain(c.unit_label)}` : ''}`, sub: c.bag_count ? `${c.bag_count} bags` : undefined }))
  const save = async () => {
    saveInitials(who)
    const cl: CartLine[] = lines.map((l) => ({ species: l.species, strainId: l.strainId, grainId: l.grainId, blocks: numOf(l.blocks) ?? 0, source: l.source }))
    const res = await s.run(`CART ${name} INOCULATED // ${total} BLOCKS`, () => inoculateCart(s.store, { cart: name, knock, by: who, cookId, room, lines: cl, lots: f.rec.lots, strains: f.rec.strains, grain: grainAll }), (r) => `Cart ${name}: ${r.map((l) => `${l.lot_code} (${l.bag_count})`).join(', ')}.`)
    if (res) (setMade(res), setLines([newLine()]), setCart(''))
  }
  return (
    <>
      {made && (
        <Card title={`Cart ${made[0]?.cart ?? ''} saved`} right={<Btn sm kind="quiet" onClick={() => setMade(null)}>Close</Btn>}>
          <p className="small">{made.map((l) => `${l.lot_code}, ${speciesLook(l.species_key).name}, ${l.bag_count} blocks`).join('. ')}.</p>
        </Card>
      )}
      <Card title="The cart">
        <p className="small muted" style={{ marginTop: 0 }}>A cart is one trolley of blocks that moves together. Each line becomes its own lot, all knocked the same day on the same cart.</p>
        <div className="d-formgrid">
          <TextField label="Cart name" value={cart} onChange={(v) => setCart(v.toUpperCase())} placeholder={nextCart} hint={onCart.length ? `Already has ${onCart.length} live lots.` : 'The name on its tag.'} />
          <DayField label="Knocked on" value={knock} onChange={setKnock} today={f.today} max={f.today} />
          <PickField label="Steam run" value={cookId} options={cookOpts} onPick={setCookId} placeholder="Not set" />
          <PickField label="Room" value={room} options={ROOM_OPTS.filter((r) => r.id === 'incubation' || r.id === 'fruiting')} onPick={setRoom} />
        </div>
        <WhoField value={who} onChange={setWho} />
      </Card>
      {lines.map((l, i) => {
        const strains = f.rec.strains.filter((x) => x.species_key === l.species && x.active !== false)
        const grain = grainAll.filter((g) => g.generation === 'G2' && (l.strainId ? g.strain_id === l.strainId : strains.some((x) => x.id === g.strain_id)) && !['used_up', 'discarded', 'contaminated'].includes(g.status))
        return (
          <Card key={l.key} title={`Line ${i + 1}`} right={lines.length > 1 ? <Btn sm kind="quiet" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>Remove</Btn> : undefined}>
            <div className="d-formgrid">
              <PickField label="Species" value={l.species} options={species.map((x) => ({ id: x, label: speciesLook(x).name }))} onPick={(v) => upd(l.key, { species: v, strainId: null, grainId: null, source: null })} />
              <PickField label="Spawn line" value={l.source} options={sourceChoices(l.species, plan).map((c) => ({ id: c.source, label: plain(c.label) }))} onPick={(v) => upd(l.key, { source: v })} placeholder="Not set" />
              <PickField label="Strain" value={l.strainId} options={strains.map((x) => ({ id: x.id, label: `${x.code}${x.name ? ` ${plain(x.name)}` : ''}` }))} onPick={(v) => upd(l.key, { strainId: v, grainId: null })} placeholder="Not set" />
              <PickField label="Grain spawn (G2)" value={l.grainId} options={grain.map((g) => ({ id: g.id, label: g.label ? plain(g.label) : `G2 ${dayShort(g.inoculated_on)}`, sub: `${g.bag_count - (g.bags_lost || 0)} bags` }))} onPick={(v) => upd(l.key, { grainId: v })} placeholder="Not set" />
              <TextField label="Blocks" value={l.blocks} onChange={(v) => upd(l.key, { blocks: v })} decimal placeholder="0" />
            </div>
          </Card>
        )
      })}
      <div className="d-actions">
        <Btn kind="outline" onClick={() => setLines((ls) => [...ls, newLine(ls[ls.length - 1]?.species)])}>Add a line</Btn>
        <Btn kind="outline" disabled={!planFill.length} onClick={() => setLines(planFill.map((p) => ({ ...newLine(lineSpecies(p)), blocks: String(p.blocks), source: p.source })))}>
          Fill from this week's plan ({planFill.reduce((n, p) => n + p.blocks, 0)} blocks)
        </Btn>
      </div>
      <Card>
        <p className="small" style={{ marginTop: 0 }}>
          {total} blocks on {name}. The first line can move to fruiting from {dayShort(addDays(knock, expectFor(lines[0]?.species ?? 'blue-oyster').moveOpen))}.
        </p>
        {s.err && <p className="small" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
        <Btn kind="primary" big disabled={total <= 0 || s.busy} onClick={() => void save()}>
          Save the cart
        </Btn>
      </Card>
    </>
  )
}

// ---------- scan ----------

export function ScanLabel({ f, onCart }: { f: Farm; onCart: (code: string) => void }) {
  const nav = useNav()
  const cultures = useTable<Culture>('cultures')
  const grain = useTable<GrainRun>('grain_runs')
  const [text, setText] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const read = (t: string) => {
    const hit = resolveScan(t, { lots: f.rec.lots, cultures, grain })
    if (!hit) return setMsg(t.trim() ? `Nothing on this device for "${t.slice(0, 40)}". The label may be from another device, or the record was deleted.` : 'Type or scan a code.')
    setMsg(null)
    if (hit.kind === 'cart') onCart(hit.code)
    else if (hit.kind === 'lot') nav.open({ kind: 'move', lotId: hit.lot.id })
    else if (hit.kind === 'culture') nav.go('stock', `open:c:${hit.culture.id}`)
    else nav.go('stock', `open:g:${hit.run.id}`)
  }
  const q = useQrReader(read, (m) => setMsg(plain(m)))
  return (
    <Card title="Scan a label">
      <p className="small muted" style={{ marginTop: 0 }}>Point the camera at a lot, cart, culture or grain label. The record opens by itself. A phone's own camera app works too.</p>
      <div className="d-actions">
        {q.on ? <Btn kind="outline" onClick={q.stop}>Stop the camera</Btn> : <Btn kind="primary" onClick={() => void q.start()}>Start the camera</Btn>}
        <Btn kind="outline" onClick={() => q.file.current?.click()}>Read from a photo</Btn>
        <input ref={q.file} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void q.fromFile(e.target.files?.[0])} />
      </div>
      {q.on && (
        <div className="d-scanview">
          <video ref={q.video} playsInline muted />
          <i aria-hidden />
        </div>
      )}
      <form className="d-actions" style={{ alignItems: 'flex-end' }} onSubmit={(e) => (e.preventDefault(), read(text))}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <TextField label="Or type a code" value={text} onChange={setText} placeholder="B1020, C-07 or a culture label" />
        </div>
        <Btn kind="primary" type="submit">Find</Btn>
      </form>
      {msg && <p className="small" style={{ color: 'var(--d-soon)' }}>{msg}</p>}
    </Card>
  )
}

export function LotAssumptions() {
  return (
    <Card title="Guesses waiting for review">
      <ul className="d-bullets">
        {MISSION_GUESSES.map((g) => (
          <li key={g} className="small">
            {plain(g)}
          </li>
        ))}
      </ul>
    </Card>
  )
}
