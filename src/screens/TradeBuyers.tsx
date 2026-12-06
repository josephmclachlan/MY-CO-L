import { Fragment, useMemo, useState } from 'react'
import { useStore, useTable } from '../store/StoreContext'
import { Select } from '../components/Select'
import { PickInput } from '../components/PickInput'
import { HistoryButton } from './History'
import { Confirm, Field, Guess } from './CookParts'
import { Buttons, useRun, type Say } from './FacilityParts'
import { CHANNELS, FRESH_SPECIES, type Channel } from '../data/ledger'
import { speciesName } from '../store/useLedger'
import { fmtCrc } from '../lib/cargo'
import { DAY_NAMES } from '../lib/orders'
import { addWaste } from '../lib/moneyActions'
import { uuid } from '../lib/store'
import type { Sale } from '../lib/trade'
import { todayIso } from '../lib/xeno'
import {
  CONTACT_KINDS,
  QUIET_DAYS,
  RATE_WEEKS,
  RECENT_DAYS,
  STAGES,
  buyerBook,
  checkBuyer,
  checkContact,
  checkMarket,
  contactLabel,
  followUps,
  marketLines,
  marketSummary,
  sampleResult,
  stageLabel,
  type Buyer,
  type BuyerLine,
  type BuyerLog,
  type BuyerStage,
  type ContactKind,
  type MarketDay,
} from '../lib/buyers'

// BUYER LIST and MARKET DAYS (TRADE DOCK 5.3 and 5.9). Logic in src/lib/buyers.ts.

const clean = (s: string, max = 200) => s.trim().replace(/\s+/g, ' ').slice(0, max) || null
const nowIso = () => new Date().toISOString()
const num = (s: string): number | null => {
  const v = Number(s.replace(/[₡,\s]/g, '').replace(',', '.'))
  return s.trim() && Number.isFinite(v) ? v : null
}
const chLabel = (c: string | null) => CHANNELS.find((x) => x.id === c)?.label ?? '--'
const kg1 = (v: number) => (Math.round(v * 10) / 10).toFixed(1)
const DAY_OPTIONS = [{ id: '', label: 'NOT SET' }, ...DAY_NAMES.map((d, i) => ({ id: String(i + 1), label: d }))]

export function BuyersTab({ sales, say, onOpenOrders }: { sales: Sale[]; say: Say; onOpenOrders?: () => void }) {
  const run = useRun(say)
  const store = useStore()
  const buyers = useTable<Buyer>('buyers')
  const log = useTable<BuyerLog>('buyer_log')
  const today = todayIso()
  const [open, setOpen] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [stage, setStage] = useState<BuyerStage>('prospect')
  const [channel, setChannel] = useState<Channel>('restaurant')
  const book = useMemo(() => buyerBook(buyers, log, sales, today), [buyers, log, sales, today])
  const due = useMemo(() => followUps(buyers, log, today), [buyers, log, today])
  const samples = useMemo(() => sampleResult(buyers, log, sales), [buyers, log, sales])
  const unlisted = book.filter((l) => !l.buyer)
  const slipping = book.filter((l) => l.slipping)

  const add = (n: string, st: BuyerStage, ch: Channel | null) =>
    run(`BUYER ADDED: ${n.trim().toUpperCase()}`, async () => {
      const bad = checkBuyer(n, buyers)
      if (bad) throw new Error(bad)
      const now = nowIso()
      const row: Buyer = { id: uuid(), name: clean(n, 60) as string, channel: ch, contact: null, phone: null, place: null, delivery_day: null, stage: st, wants: null, notes: null, created_at: now, updated_at: now }
      await store.put('buyers', row)
      setOpen(row.id)
    })
  const done = (e: BuyerLog) => void run('FOLLOW-UP DONE', () => store.put('buyer_log', { ...e, done: true, updated_at: nowIso() }))

  return (
    <div className="lg-stack">
      {due.length > 0 && (
        <div className="ck-box">
          <div className="section-title">FOLLOW UP NOW // {due.length}</div>
          <div className="ck-scroll">
            <table className="lg-table">
              <thead><tr><th>BUYER</th><th>WHAT</th><th>DUE</th><th className="hide-sm">NOTE</th><th /></tr></thead>
              <tbody>
                {due.map((f) => (
                  <tr key={f.entry.id}>
                    <td><button type="button" className="ck-link" onClick={() => setOpen(f.buyer.id)}>{f.buyer.name.toUpperCase()}</button></td>
                    <td>{contactLabel(f.entry.kind)}</td>
                    <td className={f.left < 0 ? 'lg-warn-text' : ''}>{f.left < 0 ? `${-f.left} D LATE` : f.left === 0 ? 'TODAY' : f.entry.follow_up_on}</td>
                    <td className="hide-sm">{f.entry.text ?? '--'}</td>
                    <td><button type="button" className="btn" onClick={() => done(f.entry)}>DONE</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="ck-box">
        <div className="section-title">BUYER LIST // {buyers.length}</div>
        <div className="dim tiny">ONE ROW PER BUYER OR PROSPECT. LOOK IT OVER EVERY MONTH: A BUYER WHO HAS STOPPED ORDERING IS INCOME YOU CAN STILL WIN BACK. TAP A NAME TO OPEN IT. EVERY BUYER PAYS CASH ON DELIVERY.{onOpenOrders && <> BUYERS WHO TAKE THE SAME EVERY WEEK GO IN <button type="button" className="ck-link" onClick={onOpenOrders}>STANDING ORDERS</button>.</>}</div>
        {slipping.length > 0 && <div className="lg-warn">NO SALE FOR MORE THAN {QUIET_DAYS} DAYS: {slipping.map((l) => l.name.toUpperCase()).join(', ')}. CALL THEM, OR SET THEM TO PAUSED OR LOST.</div>}
        {book.length === 0 ? <div className="dim">NO BUYERS YET. ADD ONE BELOW, OR TYPE A BUYER ON A SALE AND ADD THEM FROM HERE.</div> : (
          <div className="ck-scroll">
            <table className="lg-table">
              <thead><tr><th>BUYER</th><th>STAGE</th><th className="hide-sm">TYPE</th><th className="hide-sm">DELIVERY</th><th>LAST SALE</th><th>KG / WEEK</th><th>SHARE</th><th>TO DO</th></tr></thead>
              <tbody>
                {book.map((l) => (
                  <Fragment key={l.key}>
                    <tr className={l.slipping ? 'od-row over' : ''}>
                      <td>
                        {l.buyer
                          ? <button type="button" className="ck-link" aria-expanded={open === l.buyer.id} onClick={() => setOpen(open === l.buyer!.id ? null : l.buyer!.id)}>{l.name.toUpperCase()}</button>
                          : l.name.toUpperCase()}
                      </td>
                      <td>{l.buyer ? stageLabel(l.buyer.stage) : <button type="button" className="btn" onClick={() => void add(l.name, 'active', (sales.find((s) => (s.buyer ?? '').trim() === l.name)?.channel as Channel) ?? null)}>ADD TO LIST</button>}</td>
                      <td className="hide-sm">{l.buyer ? chLabel(l.buyer.channel) : '--'}</td>
                      <td className="hide-sm">{l.buyer?.delivery_day ? DAY_NAMES[l.buyer.delivery_day - 1] : '--'}</td>
                      <td className={l.slipping ? 'lg-warn-text' : ''}>{l.last ? `${l.last}${l.quiet !== null && l.quiet > 0 ? ` (${l.quiet} D)` : ''}` : 'NEVER'}</td>
                      <td>{l.kgPerWeek > 0 ? kg1(l.kgPerWeek) : '--'}</td>
                      <td>{l.sharePct === null || l.sales === 0 ? '--' : `${l.sharePct.toFixed(0)}%`}</td>
                      <td>{[l.open ? `${l.open} FOLLOW-UP` : '', l.complaints ? `${l.complaints} COMPLAINT${l.complaints > 1 ? 'S' : ''}` : ''].filter(Boolean).join(', ') || '--'}</td>
                    </tr>
                    {l.buyer && open === l.buyer.id && (
                      <tr><td colSpan={8}><BuyerCard line={l} buyers={buyers} log={log.filter((e) => e.buyer_id === l.buyer!.id)} say={say} onClose={() => setOpen(null)} /></td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="dim tiny">KG / WEEK = AVERAGE OVER THE LAST {RATE_WEEKS} WEEKS. SHARE = THIS BUYER'S PART OF ALL SALES MONEY IN THE LAST {RECENT_DAYS} DAYS. {unlisted.length > 0 ? `${unlisted.length} NAME${unlisted.length > 1 ? 'S' : ''} FROM THE SALES LOG ${unlisted.length > 1 ? 'ARE' : 'IS'} NOT ON THE LIST YET.` : ''} <Guess /></div>
      </div>

      <div className="ck-box">
        <div className="section-title">ADD A BUYER OR A PROSPECT</div>
        <div className="ck-fields">
          <label className="ck-field"><span>NAME</span><input value={name} maxLength={60} placeholder="RESTAURANT, SHOP OR PERSON" onChange={(e) => setName(e.target.value)} /></label>
          <label className="ck-field">
            <span>TYPE</span>
            <Select aria-label="Type of buyer" value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
              {CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
          </label>
        </div>
        <div className="ck-field"><span>STAGE</span><Buttons label="Stage" value={stage} options={STAGES} onPick={setStage} /></div>
        <button type="button" className="btn on lg-save" onClick={() => void add(name, stage, channel).then((ok) => ok && setName(''))}>ADD TO THE LIST</button>
      </div>

      <div className="ck-box">
        <div className="section-title">DO SAMPLES WIN BUYERS?</div>
        <div className="lg-big">
          <div><span>BUYERS GIVEN A SAMPLE</span><b>{samples.given}</b></div>
          <div><span>BOUGHT AFTERWARDS</span><b>{samples.given ? `${samples.won} OF ${samples.given}` : '--'}</b></div>
          <div><span>KG GIVEN AWAY</span><b>{kg1(samples.kg)} KG</b></div>
        </div>
        <div className="dim tiny">LOG A SAMPLE ON THE BUYER'S ROW WITH A FOLLOW-UP DAY. THE KILOS ALSO GO IN THE WASTE LOG AS SAMPLES, SO THE COLD STORE COUNT STAYS RIGHT.</div>
      </div>
    </div>
  )
}

function BuyerCard({ line, buyers, log, say, onClose }: { line: BuyerLine; buyers: Buyer[]; log: BuyerLog[]; say: Say; onClose: () => void }) {
  const run = useRun(say)
  const store = useStore()
  const b = line.buyer as Buyer
  const today = todayIso()
  const [kind, setKind] = useState<ContactKind>('sample')
  const [day, setDay] = useState(today)
  const [species, setSpecies] = useState<string>(FRESH_SPECIES[0])
  const [kg, setKg] = useState('')
  const [lots, setLots] = useState('')
  const [text, setText] = useState('')
  const [follow, setFollow] = useState('')
  const list = [...log].sort((a, c) => c.day.localeCompare(a.day) || (c.created_at ?? '').localeCompare(a.created_at ?? ''))
  const patch = (p: Partial<Buyer>, label: string) => void run(label, () => store.put('buyers', { ...b, ...p, updated_at: nowIso() }))
  const rename = (v: string) =>
    void run(`BUYER RENAMED: ${v.toUpperCase()}`, async () => {
      const bad = checkBuyer(v, buyers, b.id)
      if (bad) throw new Error(bad)
      await store.put('buyers', { ...b, name: clean(v, 60) as string, updated_at: nowIso() })
    })
  const withKg = kind === 'sample' || kind === 'return'
  const save = () =>
    void run(`${contactLabel(kind)} LOGGED // ${b.name.toUpperCase()}`, async () => {
      const k = withKg ? num(kg) : null
      const bad = checkContact({ day, kind, kg: k, species: withKg ? species : null, text, follow: follow || null }, today)
      if (bad) throw new Error(bad)
      const now = nowIso()
      const codes = lots.toUpperCase().split(/[\s,;]+/).filter(Boolean)
      const row: BuyerLog = { id: uuid(), buyer_id: b.id, day, kind, species_key: withKg && k !== null ? species : null, kg: k === null ? null : Math.round(k * 1000) / 1000, lot_codes: codes.length ? codes : null, text: clean(text, 300), follow_up_on: follow || null, done: false, created_at: now, updated_at: now }
      await store.put('buyer_log', row)
      // A sample leaves the cold store: log the kilos as SAMPLES so the on-hand count stays right.
      if (kind === 'sample' && k !== null) await addWaste(store, { day, species, kg: k, route: 'sample', lots: codes, notes: `SAMPLE FOR ${b.name.toUpperCase()}` })
    }).then((ok) => {
      if (ok) {
        setKg('')
        setLots('')
        setText('')
        setFollow('')
      }
    })
  return (
    <div className="ck-box" style={{ margin: '6px 0' }}>
      <div className="section-title">{b.name.toUpperCase()} // {line.sales} SALES // {kg1(line.kg)} KG // {fmtCrc(line.crc)}{line.first ? ` // SINCE ${line.first}` : ''}</div>
      <div className="ck-fields">
        <Field label="NAME" value={b.name} onSave={(v) => v && rename(v)} />
        <Field label="PERSON TO ASK FOR" value={b.contact ?? ''} placeholder="NOT SET" onSave={(v) => patch({ contact: clean(v, 60) }, 'CONTACT SAVED')} />
        <Field label="PHONE OR WHATSAPP" value={b.phone ?? ''} placeholder="NOT SET" onSave={(v) => patch({ phone: clean(v, 30) }, 'PHONE SAVED')} />
        <Field label="WHERE" value={b.place ?? ''} placeholder="TOWN OR ADDRESS" onSave={(v) => patch({ place: clean(v, 80) }, 'PLACE SAVED')} />
        <label className="ck-field">
          <span>TYPE</span>
          <Select aria-label="Type of buyer" value={b.channel ?? ''} onChange={(e) => patch({ channel: (e.target.value || null) as Channel | null }, 'TYPE SAVED')}>
            <option value="">NOT SET</option>
            {CHANNELS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </Select>
        </label>
        <label className="ck-field">
          <span>DELIVERY DAY</span>
          <Select aria-label="Delivery day" value={b.delivery_day ? String(b.delivery_day) : ''} onChange={(e) => patch({ delivery_day: e.target.value ? Number(e.target.value) : null }, 'DELIVERY DAY SAVED')}>
            {DAY_OPTIONS.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </Select>
        </label>
      </div>
      <div className="ck-field"><span>STAGE</span><Buttons label="Stage" value={b.stage} options={STAGES} onPick={(v) => patch({ stage: v }, `${b.name.toUpperCase()}: ${stageLabel(v)}`)} /></div>
      <Field label="WHAT THEY WANT (SPECIES, KILOS A WEEK, PACK SIZE)" value={b.wants ?? ''} wide placeholder="E.G. 3 KG LION'S MANE AND 2 KG OYSTER EVERY FRIDAY" onSave={(v) => patch({ wants: clean(v, 200) }, 'SAVED')} />
      <Field label="NOTES" value={b.notes ?? ''} wide placeholder="CHEF'S NAME, BEST HOUR TO DELIVER, WHAT THEY SAID" onSave={(v) => patch({ notes: clean(v, 300) }, 'NOTES SAVED')} />

      <div className="section-title rr-sec">LOG A CONTACT</div>
      <div className="ck-field"><span>WHAT HAPPENED</span><Buttons label="What happened" value={kind} options={CONTACT_KINDS} onPick={setKind} /></div>
      <div className="ck-fields">
        <label className="ck-field"><span>DAY</span><PickInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        {withKg && (
          <label className="ck-field">
            <span>SPECIES</span>
            <Select aria-label="Species" value={species} onChange={(e) => setSpecies(e.target.value)}>
              {FRESH_SPECIES.map((s) => <option key={s} value={s}>{speciesName(s)}</option>)}
            </Select>
          </label>
        )}
        {withKg && <label className="ck-field"><span>FRESH KG</span><input inputMode="decimal" value={kg} placeholder="0.0" onChange={(e) => setKg(e.target.value)} /></label>}
        {kind !== 'visit' && kind !== 'note' && <label className="ck-field"><span>LOT CODES (IF KNOWN)</span><input value={lots} placeholder="B1020" onChange={(e) => setLots(e.target.value)} /></label>}
        <label className="ck-field"><span>FOLLOW UP ON (OPTIONAL)</span><PickInput type="date" value={follow} onChange={(e) => setFollow(e.target.value)} /></label>
      </div>
      <label className="ck-field"><span>{kind === 'complaint' || kind === 'return' ? 'WHAT WAS WRONG, AND WHAT YOU DID ABOUT IT' : 'WHAT WAS SAID'}</span><input value={text} maxLength={300} onChange={(e) => setText(e.target.value)} /></label>
      {(kind === 'complaint' || kind === 'return') && <div className="dim tiny">BE HONEST WHEN QUALITY IS OFF: REPLACE OR REFUND, THEN FIND THE LOT IN TRACE + RECALL (5.8) TO SEE WHO ELSE GOT IT.</div>}
      <button type="button" className="btn on lg-save" onClick={save}>SAVE CONTACT</button>

      {list.length > 0 && (
        <div className="ck-scroll">
          <table className="lg-table">
            <thead><tr><th>DAY</th><th>WHAT</th><th>KG</th><th>NOTE</th><th>FOLLOW-UP</th><th /></tr></thead>
            <tbody>
              {list.slice(0, 30).map((e) => (
                <tr key={e.id}>
                  <td>{e.day}</td>
                  <td>{contactLabel(e.kind)}</td>
                  <td>{e.kg ? `${Number(e.kg).toFixed(2)} ${speciesName(e.species_key ?? '')}` : '--'}</td>
                  <td>{[e.text, e.lot_codes?.length ? `LOT ${e.lot_codes.join(' ')}` : ''].filter(Boolean).join(' // ') || '--'}</td>
                  <td>{e.follow_up_on ? (e.done ? `DONE (${e.follow_up_on})` : <button type="button" className="btn" onClick={() => void run('FOLLOW-UP DONE', () => store.put('buyer_log', { ...e, done: true, updated_at: nowIso() }))}>{e.follow_up_on} // MARK DONE</button>) : '--'}</td>
                  <td><Confirm label="DELETE" onYes={() => void run('CONTACT DELETED', () => store.del('buyer_log', e.id))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="lg-btns" style={{ marginTop: 10 }}>
        <button type="button" className="btn" onClick={onClose}>CLOSE</button>
        <HistoryButton table="buyers" id={b.id} />
        <Confirm
          label="REMOVE FROM THE LIST"
          onYes={() =>
            void run(`BUYER REMOVED: ${b.name.toUpperCase()}`, async () => {
              if (log.length) await store.del('buyer_log', log.map((e) => e.id))
              await store.del('buyers', b.id)
              onClose()
            })
          }
        />
      </div>
      <div className="dim tiny">REMOVING A BUYER REMOVES THE CONTACT LOG, NOT THE SALES. TO KEEP THE HISTORY, SET THE STAGE TO LOST INSTEAD.</div>
    </div>
  )
}

// ---------- market days ----------

export function MarketTab({ sales, say }: { sales: Sale[]; say: Say }) {
  const run = useRun(say)
  const store = useStore()
  const days = useTable<MarketDay>('market_days')
  const today = todayIso()
  const [day, setDay] = useState(today)
  const [place, setPlace] = useState('')
  const [hours, setHours] = useState('')
  const [taken, setTaken] = useState('')
  const [back, setBack] = useState('')
  const [fee, setFee] = useState('')
  const [notes, setNotes] = useState('')
  const lines = useMemo(() => marketLines(days, sales), [days, sales])
  const sum = marketSummary(lines)
  const save = () =>
    void run(`MARKET DAY SAVED ${day}`, async () => {
      const i = { day, hours: num(hours), taken: num(taken), back: num(back), fee: num(fee) }
      const bad = checkMarket(i, today)
      if (bad) throw new Error(bad)
      if (days.some((m) => m.day === day && (m.place ?? '') === (clean(place, 60) ?? ''))) throw new Error('THAT MARKET DAY IS ALREADY LOGGED. DELETE IT FIRST TO TYPE IT AGAIN.')
      const now = nowIso()
      const row: MarketDay = { id: uuid(), day, place: clean(place, 60), hours: i.hours, kg_taken: i.taken, kg_back: i.back, fee_crc: i.fee, notes: clean(notes), created_at: now, updated_at: now }
      await store.put('market_days', row)
    }).then((ok) => {
      if (ok) {
        setHours('')
        setTaken('')
        setBack('')
        setFee('')
        setNotes('')
      }
    })
  return (
    <div className="lg-stack">
      <div className="ck-box">
        <div className="section-title">LOG A MARKET DAY</div>
        <div className="dim tiny">ONE LINE AFTER EACH MARKET. THE MONEY COMES FROM THE SALES YOU LOG THAT DAY ON THE MARKET CHANNEL, SO TYPE THOSE FIRST. COUNT THE WHOLE DAY IN THE HOURS: LOADING, DRIVING, SETTING UP, SELLING, PACKING DOWN.</div>
        <div className="ck-fields">
          <label className="ck-field"><span>DAY</span><PickInput type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="ck-field"><span>WHICH MARKET</span><input value={place} maxLength={60} placeholder="E.G. FERIA PUERTO VIEJO" onChange={(e) => setPlace(e.target.value)} /></label>
          <label className="ck-field"><span>HOURS, DOOR TO DOOR</span><input inputMode="decimal" value={hours} placeholder="0" onChange={(e) => setHours(e.target.value)} /></label>
          <label className="ck-field"><span>KG TAKEN</span><input inputMode="decimal" value={taken} placeholder="0.0" onChange={(e) => setTaken(e.target.value)} /></label>
          <label className="ck-field"><span>KG BROUGHT BACK</span><input inputMode="decimal" value={back} placeholder="0.0" onChange={(e) => setBack(e.target.value)} /></label>
          <label className="ck-field"><span>STALL FEE ₡</span><input inputMode="decimal" value={fee} placeholder="0" onChange={(e) => setFee(e.target.value)} /></label>
        </div>
        <label className="ck-field"><span>NOTES (WEATHER, WHAT SOLD OUT, WHAT PEOPLE ASKED FOR)</span><input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <button type="button" className="btn on lg-save" onClick={save}>SAVE MARKET DAY</button>
      </div>

      <div className="ck-box">
        <div className="section-title">IS THE MARKET WORTH THE DAY? // LAST {sum.days} MARKET{sum.days === 1 ? '' : 'S'}</div>
        {lines.length === 0 ? <div className="dim">NO MARKET DAYS LOGGED YET.</div> : (
          <>
            <div className="lg-big">
              <div><span>MONEY AFTER THE STALL FEE</span><b>{fmtCrc(sum.netCrc)}</b></div>
              <div><span>HOURS</span><b>{kg1(sum.hours)}</b></div>
              <div><span>₡ FOR EACH HOUR</span><b>{sum.perHour === null ? '--' : fmtCrc(sum.perHour)}</b></div>
              <div><span>CAME HOME UNSOLD</span><b className={sum.backPct !== null && sum.backPct > 25 ? 'lg-warn-text' : ''}>{sum.backPct === null ? '--' : `${sum.backPct.toFixed(0)}%`}</b></div>
            </div>
            <div className="ck-scroll">
              <table className="lg-table">
                <thead><tr><th>DAY</th><th className="hide-sm">MARKET</th><th>HOURS</th><th>TAKEN</th><th>BACK</th><th>SALES</th><th>₡ / HOUR</th><th className="hide-sm">NOT IN SALES LOG</th><th /></tr></thead>
                <tbody>
                  {lines.slice(0, 40).map((l) => (
                    <tr key={l.m.id}>
                      <td>{l.m.day}</td>
                      <td className="hide-sm">{l.m.place ?? '--'}</td>
                      <td>{l.m.hours === null ? '--' : kg1(Number(l.m.hours))}</td>
                      <td>{l.m.kg_taken === null ? '--' : kg1(Number(l.m.kg_taken))}</td>
                      <td>{l.m.kg_back === null ? '--' : `${kg1(Number(l.m.kg_back))}${l.gonePct !== null ? ` (${(100 - l.gonePct).toFixed(0)}%)` : ''}`}</td>
                      <td>{l.salesCrc > 0 ? fmtCrc(l.salesCrc) : 'NO SALES LOGGED'}</td>
                      <td>{l.perHour === null ? '--' : fmtCrc(l.perHour)}</td>
                      <td className={`hide-sm ${l.unloggedKg !== null && l.unloggedKg > 0.5 ? 'lg-warn-text' : ''}`}>{l.unloggedKg === null ? '--' : `${kg1(l.unloggedKg)} KG`}</td>
                      <td className="mn-act"><HistoryButton table="market_days" id={l.m.id} /><Confirm label="DELETE" onYes={() => void run('MARKET DAY DELETED', () => store.del('market_days', l.m.id))} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="dim tiny">₡ / HOUR = THAT DAY'S MARKET SALES LESS THE STALL FEE, DIVIDED BY THE WHOLE DAY'S HOURS. IT LEAVES OUT FUEL (SEE THE TRIP LOG, 6.12) AND WHAT THE MUSHROOMS COST TO GROW. NOT IN SALES LOG = KILOS THAT LEFT THE TABLE WITH NO SALE TYPED: SAMPLES, DAMAGE, OR A SALE YOU FORGOT.</div>
          </>
        )}
      </div>
    </div>
  )
}
