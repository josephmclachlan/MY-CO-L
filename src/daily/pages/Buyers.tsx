import { useMemo, useState } from 'react'
import { useStore, useTable } from '../../store/StoreContext'
import { CHANNELS, FRESH_SPECIES, type Channel } from '../../data/ledger'
import { DAY_NAMES } from '../../lib/orders'
import {
  CONTACT_KINDS,
  QUIET_DAYS,
  RATE_WEEKS,
  RECENT_DAYS,
  STAGES,
  buyerBook,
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
  type FollowUp,
  type MarketDay,
  type MarketLine,
} from '../../lib/buyers'
import { addBuyer, cleanText, followDone, logContact, patchBuyer, removeBuyer, renameBuyer, saveMarket } from '../../lib/buyersActions'
import { addDays } from '../../lib/ledger'
import type { Sale } from '../../lib/trade'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { sectionById } from '../nav/dailyMap'
import { Btn, Card, Empty, FilterChips, Kpi, ListPicker, Overlay, Segmented, crc, dayShort, kgf, relDay, secStyle } from '../ui/kit'
import { BarChart } from '../ui/charts'
import { Page } from '../ui/page'
import { RecordTable } from '../ui/table'
import { SheetForm, nv, sv, type FieldSpec } from '../ui/form'
import { TwoTap } from '../ui/twotap'
import { useSave } from '../forms/frame'
import { speciesLook } from '../species'
import { plain } from '../plain'

// Sell: the buyer book and market days. Every figure comes from src/lib/buyers.ts and every save from
// src/lib/buyersActions.ts, the same ones the Terminal's BUYER LIST and MARKET DAYS use.

const SELL = sectionById('sell')
const RED = '#B42318'
const channelName = (c: string | null) => (c ? plain(CHANNELS.find((x) => x.id === c)?.label ?? c) : '-')
const CHANNEL_OPTIONS = CHANNELS.map((c) => ({ id: c.id as string, label: plain(c.label) }))
const STAGE_OPTIONS = STAGES.map((s) => ({ id: s.id as string, label: plain(s.label) }))
const DAY_OPTIONS = [{ id: 'none', label: 'Not set' }, ...DAY_NAMES.map((d, i) => ({ id: String(i + 1), label: plain(d) }))]
const SPECIES_OPTIONS = FRESH_SPECIES.map((s) => ({ id: s as string, label: speciesLook(s).name }))

const STAGE_STYLE: Record<string, { background: string; color: string }> = {
  active: { background: 'var(--d-good-tint)', color: 'var(--d-good)' },
  prospect: { background: 'var(--d-sec-tint)', color: 'var(--d-sec-deep)' },
  paused: { background: 'var(--d-soon-tint)', color: 'var(--d-soon)' },
  lost: { background: 'var(--d-sunken)', color: 'var(--d-muted)' },
}
function StageChip({ stage }: { stage: string }) {
  return (
    <span className="d-chip" style={STAGE_STYLE[stage] ?? STAGE_STYLE.lost}>
      {plain(stageLabel(stage))}
    </span>
  )
}

/** How late or how soon a follow-up is, as a coloured chip: the age is what the queue is sorted by. */
function DueChip({ left, day }: { left: number; day: string }) {
  const late = left < 0
  return (
    <span className="d-chip" style={late ? { background: 'var(--d-alarm-tint)', color: 'var(--d-alarm)' } : left === 0 ? { background: 'var(--d-soon-tint)', color: 'var(--d-soon)' } : { background: 'var(--d-sunken)', color: 'var(--d-ink-2)' }}>
      {late ? `${-left} day${left === -1 ? '' : 's'} late` : left === 0 ? 'Today' : dayShort(day)}
    </span>
  )
}

function contactFields(buyerName: string): FieldSpec[] {
  const withKg = (v: Record<string, unknown>) => v.kind === 'sample' || v.kind === 'return'
  return [
    { key: 'kind', label: 'What happened', kind: 'pick', options: CONTACT_KINDS.map((k) => ({ id: k.id as string, label: plain(k.label) })) },
    { key: 'day', label: 'Day', kind: 'day' },
    { key: 'species', label: 'Species', kind: 'pick', options: SPECIES_OPTIONS, when: withKg },
    { key: 'kg', label: 'Fresh kilos', kind: 'number', unit: 'kg', step: 0.1, optional: true, when: withKg, hint: 'A sample with kilos also leaves the cold store count, as a sample.' },
    { key: 'lots', label: 'Lot codes, if known', kind: 'text', upper: true, optional: true, placeholder: 'B1020', when: (v) => v.kind !== 'visit' && v.kind !== 'note' },
    { key: 'text', label: 'What was said', kind: 'note', when: (v) => v.kind === 'visit' || v.kind === 'note' || v.kind === 'sample' ? true : false, optional: false },
    { key: 'wrong', label: 'What was wrong, and what you did about it', kind: 'note', when: (v) => v.kind === 'complaint' || v.kind === 'return', hint: 'Be honest when quality is off: replace or refund, then find the lot in Trace and recall to see who else got it.' },
    { key: 'hasFollow', label: 'Set a follow-up day', kind: 'toggle', sub: `${buyerName} shows in the follow-up queue from two days before.` },
    { key: 'follow', label: 'Follow up on', kind: 'day', future: true, when: (v) => v.hasFollow === true },
  ]
}

function ContactForm({ b, today, kind = 'sample', onClose }: { b: Buyer; today: string; kind?: ContactKind; onClose: () => void }) {
  const store = useStore()
  const fields = contactFields(b.name).map((f) => (f.key === 'text' ? { ...f, optional: false } : f))
  // A sample needs no words; every other kind does (the Terminal's own rule, checked again on save).
  const spec = fields.map((f) => (f.key === 'text' ? ({ ...f, when: (v: Record<string, unknown>) => v.kind === 'visit' || v.kind === 'note' } as FieldSpec) : f))
  const sampleNote: FieldSpec = { key: 'stext', label: 'What was said', kind: 'note', optional: true, when: (v) => v.kind === 'sample' }
  spec.splice(6, 0, sampleNote)
  const textOf = (v: Parameters<typeof sv>[0]) => (v.kind === 'sample' ? sv(v, 'stext') : v.kind === 'complaint' || v.kind === 'return' ? sv(v, 'wrong') : sv(v, 'text'))
  return (
    <SheetForm
      title={`Contact with ${b.name}`}
      section={SELL}
      today={today}
      fields={spec}
      initial={{ kind, day: today, species: FRESH_SPECIES[0], kg: '', lots: '', text: '', stext: '', wrong: '', hasFollow: kind === 'sample', follow: addDays(today, 3) }}
      label={(v) => `${contactLabel(sv(v, 'kind'))} LOGGED // ${b.name.toUpperCase()}`}
      save={(v) => logContact(store, b, { day: sv(v, 'day') || today, kind: sv(v, 'kind') as ContactKind, species: sv(v, 'species'), kg: nv(v, 'kg'), lots: sv(v, 'lots'), text: textOf(v), follow: v.hasFollow === true ? sv(v, 'follow') || addDays(today, 3) : null }, today)}
      done={(v) => `${plain(contactLabel(sv(v, 'kind')))} logged for ${b.name}.`}
      saveWord={() => 'Save contact'}
      onClose={onClose}
    />
  )
}

function BuyerSheet({ line, buyers, log, sales, today, onClose, start }: { line: BuyerLine; buyers: Buyer[]; log: BuyerLog[]; sales: Sale[]; today: string; onClose: () => void; start?: 'contact' | null }) {
  const nav = useNav()
  const store = useStore()
  const s = useSave()
  const b = line.buyer as Buyer
  const [act, setAct] = useState<'contact' | 'edit' | null>(start ?? null)
  const list = [...log].sort((a, c) => c.day.localeCompare(a.day) || (c.created_at ?? '').localeCompare(a.created_at ?? ''))
  const mine = sales.filter((x) => (x.buyer ?? '').trim().toLowerCase() === b.name.trim().toLowerCase()).sort((a, c) => c.sold_on.localeCompare(a.sold_on))
  const fact = (label: string, value: string | null) => (
    <div>
      <span className="small muted" style={{ display: 'block' }}>{label}</span>
      <b style={{ fontWeight: 600 }}>{value || 'Not set'}</b>
    </div>
  )
  return (
    <div style={secStyle(SELL)}>
      <Overlay title={b.name} onClose={onClose}>
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="d-facts" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12 }}>
            <div><b className="num" style={{ fontSize: 22 }}>{crc(line.crc)}</b><span className="small muted" style={{ display: 'block' }}>{line.sales} sale{line.sales === 1 ? '' : 's'}, before IVA</span></div>
            <div><b className="num" style={{ fontSize: 22 }}>{line.kgPerWeek > 0 ? kgf(line.kgPerWeek) : '-'}</b><span className="small muted" style={{ display: 'block' }}>a week, last {RATE_WEEKS} weeks</span></div>
            <div><b className="num" style={{ fontSize: 22, color: line.slipping ? 'var(--d-alarm)' : undefined }}>{line.last ? relDay(line.last, today) : 'Never'}</b><span className="small muted" style={{ display: 'block' }}>last sale{line.first ? ` · buying since ${dayShort(line.first)}` : ''}</span></div>
          </div>
          {line.slipping && (
            <div className="d-attn" role="alert">
              <span className="body">
                <span className="what">No sale for {line.quiet} days.</span>
                <span className="small muted">Call them, or set the stage to Paused or Lost.</span>
              </span>
            </div>
          )}
          <div>
            <span className="small muted" style={{ display: 'block', marginBottom: 6 }}>Stage</span>
            <Segmented label="Stage" block value={b.stage} options={STAGES.map((x) => ({ id: x.id, label: plain(x.label) }))} onPick={(v) => v !== b.stage && void s.run(`${b.name.toUpperCase()}: ${stageLabel(v)}`, () => patchBuyer(store, b, { stage: v as BuyerStage }).then(() => true), () => `${b.name} set to ${plain(stageLabel(v)).toLowerCase()}.`)} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
            <Btn kind="primary" onClick={() => setAct('contact')}>Log a contact</Btn>
            <Btn kind="outline" onClick={() => (onClose(), nav.open({ kind: 'sale', buyer: b.name }))}>New sale</Btn>
            <Btn kind="outline" onClick={() => setAct('edit')}>Edit details</Btn>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, padding: 14, border: '1px solid var(--d-line)', borderRadius: 12 }}>
            {fact('Person to ask for', b.contact)}
            {fact('Phone or WhatsApp', b.phone)}
            {fact('Where', b.place)}
            {fact('Type', b.channel ? channelName(b.channel) : null)}
            {fact('Delivery day', b.delivery_day ? plain(DAY_NAMES[b.delivery_day - 1]) : null)}
            <div style={{ gridColumn: '1 / -1' }}>{fact('What they want', b.wants)}</div>
            {b.notes && <div style={{ gridColumn: '1 / -1' }}>{fact('Notes', b.notes)}</div>}
          </div>
          <div>
            <h3 style={{ fontSize: 16, marginBottom: 6 }}>Contact log</h3>
            {list.length ? (
              <div className="d-list">
                {list.slice(0, 30).map((e) => (
                  <div key={e.id} className="d-row" style={{ alignItems: 'flex-start' }}>
                    <span className="main">
                      <b>
                        {plain(contactLabel(e.kind))}
                        {e.kg ? ` · ${kgf(Number(e.kg), 2)} ${speciesLook(e.species_key).name.toLowerCase()}` : ''}
                      </b>
                      <small>
                        {dayShort(e.day)}
                        {e.text ? ` · ${e.text}` : ''}
                        {e.lot_codes?.length ? ` · lot ${e.lot_codes.join(' ')}` : ''}
                      </small>
                      {e.follow_up_on && <small style={{ color: e.done ? undefined : 'var(--d-soon)' }}>{e.done ? `Followed up (was due ${dayShort(e.follow_up_on)})` : `Follow up ${dayShort(e.follow_up_on)}`}</small>}
                    </span>
                    {e.follow_up_on && !e.done && (
                      <Btn sm kind="outline" disabled={s.busy} onClick={() => void s.run('FOLLOW-UP DONE', () => followDone(store, e).then(() => true), () => `Follow-up with ${b.name} done.`)}>
                        Done
                      </Btn>
                    )}
                    <TwoTap disabled={s.busy} onYes={() => void s.run('CONTACT DELETED', () => store.del('buyer_log', e.id).then(() => true), () => 'Contact deleted.')}>
                      Delete
                    </TwoTap>
                  </div>
                ))}
              </div>
            ) : (
              <p className="small muted">Nothing logged yet. Log a sample, a visit, a complaint or a note.</p>
            )}
          </div>
          {mine.length > 0 && (
            <div>
              <h3 style={{ fontSize: 16, marginBottom: 6 }}>Latest sales</h3>
              <div className="d-list">
                {mine.slice(0, 6).map((x) => (
                  <div key={x.id} className="d-row">
                    <span className="main">
                      <b>{kgf(Number(x.kg), 2)} {speciesLook(x.species_key).name.toLowerCase()}</b>
                      <small>{dayShort(x.sold_on)}{x.pay_status === 'owed' ? ' · owed' : ''}</small>
                    </span>
                    <b className="num">{crc(x.amount_crc)}</b>
                  </div>
                ))}
              </div>
            </div>
          )}
          {s.err && <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>{s.err}</p>}
          <div>
            <TwoTap kind="outline" sm={false} disabled={s.busy} onYes={() => void s.run(`BUYER REMOVED: ${b.name.toUpperCase()}`, () => removeBuyer(store, b, log).then(() => true), () => `${b.name} removed from the list.`).then((ok) => ok && onClose())}>
              Remove from the list
            </TwoTap>
            <p className="small muted" style={{ marginTop: 6 }}>Removing a buyer removes the contact log, not the sales. To keep the history, set the stage to Lost instead.</p>
          </div>
        </div>
      </Overlay>
      {act === 'contact' && <ContactForm b={b} today={today} onClose={() => setAct(null)} />}
      {act === 'edit' && (
        <SheetForm
          title={`Details of ${b.name}`}
          section={SELL}
          today={today}
          fields={[
            { key: 'name', label: 'Name', kind: 'text' },
            { key: 'contact', label: 'Person to ask for', kind: 'text', optional: true },
            { key: 'phone', label: 'Phone or WhatsApp', kind: 'text', optional: true },
            { key: 'place', label: 'Where', kind: 'text', optional: true, placeholder: 'Town or address' },
            { key: 'channel', label: 'Type', kind: 'pick', options: CHANNEL_OPTIONS, optional: true },
            { key: 'day', label: 'Delivery day', kind: 'pick', options: DAY_OPTIONS, optional: true },
            { key: 'wants', label: 'What they want', kind: 'note', optional: true, placeholder: "3 kg lion's mane and 2 kg oyster every Friday", hint: 'Species, kilos a week, pack size.' },
            { key: 'notes', label: 'Notes', kind: 'note', optional: true, placeholder: "Chef's name, best hour to deliver, what they said" },
          ]}
          initial={{ name: b.name, contact: b.contact ?? '', phone: b.phone ?? '', place: b.place ?? '', channel: b.channel ?? '', day: b.delivery_day ? String(b.delivery_day) : 'none', wants: b.wants ?? '', notes: b.notes ?? '' }}
          label={() => `${b.name.toUpperCase()} SAVED`}
          save={async (v) => {
            const name = sv(v, 'name')
            const d = Number(sv(v, 'day'))
            const next: Partial<Buyer> = { contact: cleanText(sv(v, 'contact'), 60), phone: cleanText(sv(v, 'phone'), 30), place: cleanText(sv(v, 'place'), 80), channel: (sv(v, 'channel') || null) as Channel | null, delivery_day: d >= 1 && d <= 7 ? d : null, wants: cleanText(sv(v, 'wants'), 200), notes: cleanText(sv(v, 'notes'), 300) }
            if (cleanText(name, 60) !== b.name) await renameBuyer(store, { ...b, ...next }, name, buyers)
            else await patchBuyer(store, b, next)
          }}
          done={() => `${b.name} saved.`}
          onClose={() => setAct(null)}
        />
      )}
    </div>
  )
}

type View = 'all' | BuyerStage | 'unlisted'

export function Buyers({ f }: { f: Farm }) {
  const nav = useNav()
  const store = useStore()
  const s = useSave()
  const buyers = useTable<Buyer>('buyers')
  const log = useTable<BuyerLog>('buyer_log')
  const sales = f.money.sales
  const today = f.today
  const arrive = useIntent()
  const [openId, setOpenId] = useState<string | null>(arrive?.startsWith('open:') ? arrive.slice(5) : null)
  const [startContact, setStartContact] = useState(false)
  const [pick, setPick] = useState(arrive === 'add')
  const [add, setAdd] = useState(false)
  const [view, setView] = useState<View>('all')
  const book = useMemo(() => buyerBook(buyers, log, sales, today), [buyers, log, sales, today])
  const due = useMemo(() => followUps(buyers, log, today), [buyers, log, today])
  const samples = useMemo(() => sampleResult(buyers, log, sales), [buyers, log, sales])
  const listed = book.filter((l) => l.buyer)
  const unlisted = book.filter((l) => !l.buyer)
  const slipping = book.filter((l) => l.slipping)
  // Buying now = on the list as buying, or not on the list yet but bought in the last few weeks.
  const active = book.filter((l) => (l.buyer ? l.buyer.stage === 'active' : l.kgPerWeek > 0))
  const late = due.filter((d) => d.left < 0).length
  const top = [...book].filter((l) => l.sharePct !== null && l.sales > 0).sort((a, b) => (b.sharePct ?? 0) - (a.sharePct ?? 0))[0]
  const rows = view === 'all' ? book : view === 'unlisted' ? unlisted : listed.filter((l) => l.buyer!.stage === view)
  const opened = book.find((l) => l.buyer?.id === openId) ?? null
  const count = (v: BuyerStage) => listed.filter((l) => l.buyer!.stage === v).length
  const addFromSales = (l: BuyerLine) =>
    void s.run(`BUYER ADDED: ${l.name.toUpperCase()}`, () => addBuyer(store, l.name, 'active', (sales.find((x) => (x.buyer ?? '').trim() === l.name)?.channel as Channel) ?? null, buyers), (b) => `${b.name} added to the buyer list.`).then((b) => b && setOpenId(b.id))
  const done = (d: FollowUp) => void s.run('FOLLOW-UP DONE', () => followDone(store, d.entry).then(() => true), () => `Follow-up with ${d.buyer.name} done.`)
  return (
    <Page
      title="Buyers"
      sub="One row per buyer or prospect. Look it over every month: a buyer who has stopped ordering is income you can still win back."
      actions={
        <>
          <Btn kind="outline" onClick={() => setPick(true)}>Log a contact</Btn>
          <Btn kind="primary" onClick={() => setAdd(true)}>Add a buyer</Btn>
        </>
      }
    >
      <div className="d-grid kpi">
        <Kpi label="Follow-ups waiting" value={due.length} color={late ? RED : SELL.color} sentence={due.length ? (late ? `${late} overdue. Oldest first below.` : 'Due today or in the next two days.') : 'Nobody is waiting on a call.'} up={late ? false : null} />
        <Kpi label="Buying now" value={active.length} color={SELL.color} sentence={`${kgf(active.reduce((n, l) => n + l.kgPerWeek, 0))} a week between them, over the last ${RATE_WEEKS} weeks.`} onClick={() => setView('active')} />
        <Kpi label="Gone quiet" value={slipping.length} color={slipping.length ? RED : SELL.color} sentence={slipping.length ? `${slipping.map((l) => l.name).join(', ')}: no sale for more than ${QUIET_DAYS} days.` : `No buying account has gone ${QUIET_DAYS} days without a sale.`} up={slipping.length ? false : null} />
        <Kpi label="Biggest buyer" value={top ? `${top.sharePct!.toFixed(0)}%` : '-'} color={top && top.sharePct! > 40 ? '#B4530A' : SELL.color} sentence={top ? `${top.name}, share of sales money in the last ${RECENT_DAYS} days.${top.sharePct! > 40 ? ' A lot rests on one buyer.' : ''}` : 'No sales to a named buyer yet.'} />
      </div>

      {due.length > 0 && (
        <Card title={`Follow up now (${due.length})`}>
          <div className="d-list">
            {due.map((d) => (
              <div key={d.entry.id} className="d-row">
                <DueChip left={d.left} day={d.entry.follow_up_on as string} />
                <button type="button" className="main" style={{ border: 0, background: 'none', textAlign: 'left', padding: 0, cursor: 'pointer', font: 'inherit', color: 'inherit' }} onClick={() => setOpenId(d.buyer.id)}>
                  <b>{d.buyer.name}</b>
                  <small>
                    {plain(contactLabel(d.entry.kind))} on {dayShort(d.entry.day)}
                    {d.entry.text ? ` · ${d.entry.text}` : ''}
                    {d.buyer.phone ? ` · ${d.buyer.phone}` : ''}
                  </small>
                </button>
                <Btn sm kind="outline" disabled={s.busy} onClick={() => done(d)}>
                  Done
                </Btn>
              </div>
            ))}
          </div>
        </Card>
      )}

      <FilterChips
        label="Show"
        value={view}
        onPick={setView}
        options={[
          { id: 'all', label: `All (${book.length})` },
          { id: 'active', label: `Buying (${count('active')})` },
          { id: 'prospect', label: `Prospects (${count('prospect')})` },
          { id: 'paused', label: `Paused (${count('paused')})` },
          { id: 'lost', label: `Lost (${count('lost')})` },
          ...(unlisted.length ? [{ id: 'unlisted' as View, label: `Not on the list (${unlisted.length})` }] : []),
        ]}
      />
      <RecordTable
        rows={rows}
        rowKey={(l) => l.key}
        csv="buyers"
        noun="buyers"
        find={(l) => `${l.name} ${l.buyer?.contact ?? ''} ${l.buyer?.place ?? ''} ${l.buyer?.wants ?? ''}`}
        onRow={(l) => (l.buyer ? setOpenId(l.buyer.id) : addFromSales(l))}
        title={(l) => l.name}
        lead={(l) => (l.buyer ? <StageChip stage={l.buyer.stage} /> : <span className="d-chip" style={{ background: 'var(--d-sunken)', color: 'var(--d-ink-2)' }}>Tap to add</span>)}
        empty={<Empty text={book.length ? 'Nobody in this view.' : 'No buyers yet. Add one, or type a buyer on a sale and add them from here.'} action={book.length ? undefined : 'Add a buyer'} onAction={() => setAdd(true)} />}
        cols={[
          { key: 'name', card: false, label: 'Buyer', cell: (l) => <b style={{ fontWeight: 600 }}>{l.name}</b>, val: (l) => l.name },
          { key: 'stage', label: 'Stage', cell: (l) => (l.buyer ? <StageChip stage={l.buyer.stage} /> : <span className="d-chip" style={{ background: 'var(--d-sunken)', color: 'var(--d-ink-2)' }}>Not on the list · add</span>), val: (l) => (l.buyer ? plain(stageLabel(l.buyer.stage)) : 'Not on the list') },
          { key: 'type', label: 'Type', cell: (l) => channelName(l.buyer?.channel ?? null), val: (l) => channelName(l.buyer?.channel ?? null) },
          { key: 'day', label: 'Delivery', cell: (l) => (l.buyer?.delivery_day ? plain(DAY_NAMES[l.buyer.delivery_day - 1]) : '-'), val: (l) => l.buyer?.delivery_day ?? 0 },
          { key: 'last', label: 'Last sale', cell: (l) => <span style={{ color: l.slipping ? 'var(--d-alarm)' : undefined, fontWeight: l.slipping ? 600 : undefined }}>{l.last ? `${dayShort(l.last)}${l.quiet ? ` · ${l.quiet} d ago` : ''}` : 'Never'}</span>, val: (l) => l.last ?? '' },
          { key: 'rate', label: 'Kilos a week', cell: (l) => (l.kgPerWeek > 0 ? kgf(l.kgPerWeek) : '-'), val: (l) => Math.round(l.kgPerWeek * 10) / 10, right: true },
          { key: 'share', label: 'Share', cell: (l) => (l.sharePct === null || l.sales === 0 ? '-' : `${l.sharePct.toFixed(0)}%`), val: (l) => (l.sharePct === null ? 0 : Math.round(l.sharePct)), right: true },
          { key: 'todo', label: 'To do', cell: (l) => [l.open ? `${l.open} follow-up${l.open > 1 ? 's' : ''}` : '', l.complaints ? `${l.complaints} complaint${l.complaints > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ') || '-', val: (l) => l.open + l.complaints },
        ]}
      />
      <p className="small muted">
        Kilos a week = average over the last {RATE_WEEKS} weeks. Share = this buyer's part of all sales money in the last {RECENT_DAYS} days. Buyers who take the same every week belong in{' '}
        <button type="button" className="d-linkbtn" style={{ border: 0, background: 'none', padding: 0, textDecoration: 'underline', color: 'inherit', font: 'inherit', cursor: 'pointer' }} onClick={() => nav.go('orders')}>
          Weekly orders
        </button>
        .
      </p>

      <Card title="Do samples win buyers?">
        <div className="d-grid kpi">
          <div><b className="num" style={{ fontSize: 24 }}>{samples.given}</b><span className="small muted" style={{ display: 'block' }}>buyers given a sample</span></div>
          <div><b className="num" style={{ fontSize: 24 }}>{samples.given ? `${samples.won} of ${samples.given}` : '-'}</b><span className="small muted" style={{ display: 'block' }}>bought afterwards</span></div>
          <div><b className="num" style={{ fontSize: 24 }}>{kgf(samples.kg)}</b><span className="small muted" style={{ display: 'block' }}>given away</span></div>
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>Log a sample on the buyer with a follow-up day. The kilos also go in Surplus and waste as samples, so the cold store count stays right.</p>
      </Card>

      {opened && <BuyerSheet key={opened.key + String(startContact)} line={opened} buyers={buyers} log={log.filter((e) => e.buyer_id === opened.buyer!.id)} sales={sales} today={today} start={startContact ? 'contact' : null} onClose={() => (setOpenId(null), setStartContact(false))} />}
      {pick && (
        <ListPicker
          title="Which buyer?"
          value={null}
          options={listed.map((l) => ({ id: l.buyer!.id, label: l.name, sub: `${plain(stageLabel(l.buyer!.stage))}${l.last ? ` · last sale ${dayShort(l.last)}` : ''}` }))}
          onPick={(id) => (setPick(false), setStartContact(true), setOpenId(id))}
          onClose={() => setPick(false)}
          addNew={{ label: 'Add a new buyer', run: (t) => t.trim() && (setPick(false), void s.run(`BUYER ADDED: ${t.trim().toUpperCase()}`, () => addBuyer(store, t, 'prospect', null, buyers), (b) => `${b.name} added as a prospect.`).then((b) => b && (setStartContact(true), setOpenId(b.id)))) }}
        />
      )}
      {add && (
        <SheetForm
          title="Add a buyer or a prospect"
          section={SELL}
          today={today}
          fields={[
            { key: 'name', label: 'Name', kind: 'text', placeholder: 'Restaurant, shop or person' },
            { key: 'channel', label: 'Type', kind: 'pick', options: CHANNEL_OPTIONS },
            { key: 'stage', label: 'Stage', kind: 'seg', options: STAGE_OPTIONS },
            { key: 'contact', label: 'Person to ask for', kind: 'text', optional: true },
            { key: 'phone', label: 'Phone or WhatsApp', kind: 'text', optional: true },
            { key: 'wants', label: 'What they want', kind: 'note', optional: true, hint: 'Species, kilos a week, pack size.' },
          ]}
          initial={{ name: '', channel: 'restaurant', stage: 'prospect', contact: '', phone: '', wants: '' }}
          label={(v) => `BUYER ADDED: ${sv(v, 'name').trim().toUpperCase()}`}
          save={async (v) => {
            const b = await addBuyer(store, sv(v, 'name'), sv(v, 'stage') as BuyerStage, sv(v, 'channel') as Channel, buyers, { contact: cleanText(sv(v, 'contact'), 60), phone: cleanText(sv(v, 'phone'), 30), wants: cleanText(sv(v, 'wants'), 200) })
            setOpenId(b.id)
          }}
          done={(v) => `${sv(v, 'name').trim()} added to the buyer list.`}
          saveWord={() => 'Add to the list'}
          onClose={() => setAdd(false)}
        />
      )}
    </Page>
  )
}

// ---------- Market days ----------

const marketFields: FieldSpec[] = [
  { key: 'day', label: 'Day', kind: 'day' },
  { key: 'place', label: 'Which market', kind: 'text', optional: true, placeholder: 'Feria Puerto Viejo' },
  { key: 'hours', label: 'Hours, door to door', kind: 'number', unit: 'h', step: 0.5, optional: true, hint: 'The whole day: loading, driving, setting up, selling, packing down.' },
  { key: 'taken', label: 'Kilos taken', kind: 'number', unit: 'kg', step: 0.5, optional: true },
  { key: 'back', label: 'Kilos brought back', kind: 'number', unit: 'kg', step: 0.5, optional: true },
  { key: 'fee', label: 'Stall fee', kind: 'number', money: true, decimal: false, step: 500, optional: true },
  { key: 'notes', label: 'Notes', kind: 'note', optional: true, placeholder: 'Weather, what sold out, what people asked for' },
]

export function Market({ f }: { f: Farm }) {
  const nav = useNav()
  const store = useStore()
  const days = useTable<MarketDay>('market_days')
  const today = f.today
  const arrive = useIntent()
  const [form, setForm] = useState<MarketDay | 'new' | null>(arrive === 'add' ? 'new' : null)
  const lines = useMemo(() => marketLines(days, f.money.sales), [days, f.money.sales])
  const sum = marketSummary(lines)
  const cur = form && form !== 'new' ? form : null
  const numStr = (n: number | null) => (n === null || n === undefined ? '' : String(Number(n)))
  const lastPlace = lines[0]?.m.place ?? ''
  const todaySales = f.money.sales.filter((x) => x.sold_on === today && x.channel === 'market').length
  const bars = [...lines].slice(0, 12).reverse()
  return (
    <Page title="Market days" sub="One line after each market. Is the market worth the day? The money comes from the sales you log that day on the market channel, so type those first." actions={<Btn kind="primary" onClick={() => setForm('new')}>Log a market day</Btn>}>
      {lines.length === 0 ? (
        <Empty text="No market days logged yet." action="Log a market day" onAction={() => setForm('new')} />
      ) : (
        <>
          <div className="d-grid kpi">
            <Kpi label="Earned for each hour" value={sum.perHour === null ? '-' : crc(sum.perHour)} color={SELL.color} sentence={`Sales less the stall fee, over the whole day's hours. Last ${sum.days} market${sum.days === 1 ? '' : 's'}.`} />
            <Kpi label="Money after the stall fee" value={crc(sum.netCrc)} color={SELL.color} sentence={`Before IVA, over ${Math.round(sum.hours * 10) / 10} hours.`} />
            <Kpi label="Came home unsold" value={sum.backPct === null ? '-' : `${sum.backPct.toFixed(0)}%`} color={sum.backPct !== null && sum.backPct > 25 ? RED : SELL.color} sentence={sum.backPct === null ? 'Type kilos taken and brought back to see this.' : `${kgf(sum.backKg)} of ${kgf(sum.takenKg)} taken.${sum.backPct > 25 ? ' Take less, or dry what comes back.' : ''}`} up={sum.backPct !== null && sum.backPct > 25 ? false : null} />
          </div>
          {bars.length > 1 && (
            <Card title="Earned for each hour, market by market">
              <BarChart color={SELL.color} label="Colones earned per hour at each market day" fmt={(v) => crc(v)} bars={bars.map((l) => ({ key: l.m.id, label: dayShort(l.m.day), value: Math.max(0, Math.round(l.perHour ?? 0)), read: `${dayShort(l.m.day)}${l.m.place ? `, ${l.m.place}` : ''}: ${l.perHour === null ? 'no hours typed' : `${crc(l.perHour)} an hour`}, sales ${crc(l.salesCrc)}${l.gonePct !== null ? `, ${(100 - l.gonePct).toFixed(0)}% came back` : ''}` }))} />
            </Card>
          )}
          <RecordTable
            rows={lines}
            rowKey={(l) => l.m.id}
            csv="market-days"
            noun="market days"
            onRow={(l) => setForm(l.m)}
            title={(l) => `${dayShort(l.m.day)}${l.m.place ? ` · ${l.m.place}` : ''}`}
            cols={[
              { key: 'day', label: 'Day', cell: (l) => dayShort(l.m.day), val: (l) => l.m.day },
              { key: 'place', label: 'Market', cell: (l) => l.m.place ?? '-', val: (l) => l.m.place ?? '' },
              { key: 'hours', label: 'Hours', cell: (l) => (l.m.hours === null ? '-' : String(Math.round(Number(l.m.hours) * 10) / 10)), val: (l) => (l.m.hours === null ? null : Number(l.m.hours)), right: true },
              { key: 'taken', label: 'Taken', cell: (l) => (l.m.kg_taken === null ? '-' : kgf(Number(l.m.kg_taken))), val: (l) => (l.m.kg_taken === null ? null : Number(l.m.kg_taken)), right: true },
              { key: 'back', label: 'Back', cell: (l: MarketLine) => (l.m.kg_back === null ? '-' : <span style={{ color: l.gonePct !== null && 100 - l.gonePct > 25 ? 'var(--d-alarm)' : undefined }}>{kgf(Number(l.m.kg_back))}{l.gonePct !== null ? ` (${(100 - l.gonePct).toFixed(0)}%)` : ''}</span>), val: (l) => (l.m.kg_back === null ? null : Number(l.m.kg_back)), right: true },
              { key: 'sales', label: 'Sales', cell: (l) => (l.salesCrc > 0 ? crc(l.salesCrc) : 'No sales logged'), val: (l) => Math.round(l.salesCrc), right: true },
              { key: 'fee', label: 'Stall fee', cell: (l) => (l.m.fee_crc ? crc(Number(l.m.fee_crc)) : '-'), val: (l) => Number(l.m.fee_crc ?? 0), right: true },
              { key: 'hour', label: '₡ an hour', cell: (l) => (l.perHour === null ? '-' : <b>{crc(l.perHour)}</b>), val: (l) => (l.perHour === null ? null : Math.round(l.perHour)), right: true },
              { key: 'unlogged', label: 'Not in sales', cell: (l) => (l.unloggedKg === null ? '-' : <span style={{ color: l.unloggedKg > 0.5 ? 'var(--d-soon)' : undefined }}>{kgf(l.unloggedKg)}</span>), val: (l) => l.unloggedKg, right: true },
            ]}
          />
          <p className="small muted">₡ an hour = that day's market sales less the stall fee, divided by the whole day's hours. It leaves out fuel (see Trips) and what the mushrooms cost to grow. Not in sales = kilos that left the table with no sale typed: samples, damage, or a sale you forgot.</p>
        </>
      )}
      {form && (
        <SheetForm
          key={cur?.id ?? 'new'}
          title={cur ? `Market day, ${dayShort(cur.day)}` : 'Log a market day'}
          section={SELL}
          today={today}
          fields={[...marketFields, { key: 'info', label: '', kind: 'info', text: (v) => { const d = sv(v, 'day') || today; const n = f.money.sales.filter((x) => x.sold_on === d && x.channel === 'market').length; return n ? `${n} market sale${n === 1 ? '' : 's'} logged for ${dayShort(d)}.` : `No market sales are logged for ${dayShort(d)} yet. Log them as sales on the market channel and this day picks them up.` } }]}
          initial={cur ? { day: cur.day, place: cur.place ?? '', hours: numStr(cur.hours), taken: numStr(cur.kg_taken), back: numStr(cur.kg_back), fee: numStr(cur.fee_crc), notes: cur.notes ?? '' } : { day: today, place: lastPlace, hours: '', taken: '', back: '', fee: '', notes: '' }}
          label={(v) => `MARKET DAY SAVED ${sv(v, 'day') || today}`}
          save={(v) => saveMarket(store, { day: sv(v, 'day') || today, place: sv(v, 'place'), hours: nv(v, 'hours'), taken: nv(v, 'taken'), back: nv(v, 'back'), fee: nv(v, 'fee'), notes: sv(v, 'notes') }, days, today, cur?.id ?? null)}
          done={(v) => `Market day ${dayShort(sv(v, 'day') || today)} saved.`}
          saveWord={() => 'Save market day'}
          onClose={() => setForm(null)}
          extra={cur ? { label: 'Delete this market day', undoLabel: 'MARKET DAY DELETED', done: 'Market day deleted.', run: () => store.del('market_days', cur.id) } : undefined}
        />
      )}
      {form === 'new' && todaySales === 0 && null}
      {lines.length > 0 && (
        <p className="small muted">
          Market sales are typed as a{' '}
          <button type="button" className="d-linkbtn" style={{ border: 0, background: 'none', padding: 0, textDecoration: 'underline', color: 'inherit', font: 'inherit', cursor: 'pointer' }} onClick={() => nav.open('sale')}>
            new sale
          </button>{' '}
          on the market channel: one round price with the IVA inside.
        </p>
      )}
    </Page>
  )
}
