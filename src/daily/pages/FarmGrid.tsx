import { useMemo, useState } from 'react'
import { usePower } from '../../power/PowerContext'
import { allCircuits, CEILING_A, EMERG, GENERATOR, HEATER_OPTIONS, ICE_PEAKS, NEAR_LIMIT, SCENARIOS, SERVICE, type Circuit, type HeaterOption, type RoomId } from '../../data/power'
import { roomById } from '../../data/rooms'
import { circuitWatts, itemWatts } from '../../lib/power'
import { hm } from './FarmPower'
import type { Farm } from '../data'
import { sectionById } from '../nav/dailyMap'
import { useIntent, useNav } from '../nav/route'
import { Attn, Btn, Card, FilterChips, Kpi, Overlay, Segmented, Tabs, usePhone } from '../ui/kit'
import { BarList, MiniTable } from '../ui/charts'
import { Page } from '../ui/page'
import { plain } from '../plain'
import { Kv } from './labParts'

// Farm > Power (Terminal VITALS): the breaker box against what the line (or the generator) can give.
// A planner: flip breakers or pick what is running to check a plan before switching it on for real.
// State, sums and rules live in src/power/PowerContext.tsx and src/lib/power.ts, shared with the Terminal.

const FARM = sectionById('farm')
const LATE = '#B4530A'
const W = (n: number) => `${Math.round(n).toLocaleString('en-US')} W`
const A = (n: number) => `${n.toFixed(1)} A`
const ampsOf = (c: Circuit, w: number) => (c.leg === 'B' ? w / 240 : w / 120)
const slotsOf = (tag: string) => tag.split('-').map(Number).filter((n) => Number.isFinite(n) && n > 0)
const firstSlot = (c: Circuit) => Math.min(...(slotsOf(c.tag).length ? slotsOf(c.tag) : [99]))
const ROOM_WORD = (r: RoomId) => (r === 'outside' ? 'Outside' : plain(roomById(r)?.name ?? r))
export const warnText = (t: string) => plain(t).replace(/\b(\d+(?:\.\d+)?) a\b/gi, '$1 A').replace(/\bl([12])\b/gi, 'L$1').replace(/\b12ks\b/gi, '12Ks').replace(/\b36k\b/gi, '36K').replace(/\bmegachefs?\b/gi, (m) => (m.toLowerCase().endsWith('s') ? 'MegaChefs' : 'MegaChef'))
const levelColor = (share: number) => (share > 1 ? LATE : share > NEAR_LIMIT ? 'var(--d-soon)' : FARM.color)

type PTab = 'box' | 'rooms' | 'rules' | 'gen'
type Show = 'all' | 'on' | 'em'

export function PowerGrid(_: { f: Farm }) {
  const p = usePower()
  const nav = useNav()
  const intent = useIntent()
  const phone = usePhone()
  const { state, reading: r, warns, peak, on } = p
  const gen = state.source === 'generator'
  const circuits = useMemo(() => [...allCircuits(state.heater)].sort((a, b) => firstSlot(a) - firstSlot(b)), [state.heater])
  const [tab, setTab] = useState<PTab>(intent === 'tab:gen' ? 'gen' : intent === 'tab:rules' ? 'rules' : 'box')
  const [show, setShow] = useState<Show>('all')
  const [open, setOpen] = useState<string | null>(null)
  const limit = gen ? r.legA : CEILING_A
  const worstShare = r.worst / (limit || 1)
  const scenarios = SCENARIOS.filter((s) => s.source === state.source && (!s.only || s.only === state.heater))
  const heater = HEATER_OPTIONS[state.heater]
  const hard = warns.filter((w) => w.level === 'warn')
  const notes = warns.filter((w) => w.level === 'note')
  const heavyOn = on.has('c12') || on.has('c12b') || ['m1', 'm2', 'm3', 'm4'].some((m) => on.has(m))
  const list = circuits.filter((c) => (show === 'on' ? on.has(c.id) : show === 'em' ? c.em : true))
  const roomRows = (Object.entries(r.rooms) as [RoomId, number][]).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1])

  return (
    <Page
      title="Power"
      sub={gen ? 'The generator on its one 50 A cord. Flip breakers or pick a plan to check it before you switch it on.' : 'The breaker box against the ICE line. Flip breakers or pick what is running to check a plan before you switch it on.'}
      actions={<Btn kind="outline" onClick={() => nav.go('cuts')}>Power cuts</Btn>}
    >
      {hard.map((w) => (
        <Attn key={w.id} kind={w.id.startsWith('gen') && w.id !== 'genheatac' ? 'Generator' : w.id === 'peak' ? 'ICE peak' : w.id === 'heatlock' || w.id === 'genheatac' || w.id === 'genboth' ? 'Rule' : 'Load'} what={warnText(w.text)} detail={w.rooms.length ? `Rooms: ${w.rooms.map(ROOM_WORD).join(', ')}.` : undefined} />
      ))}
      {!gen && peak.inPeak && !heavyOn && <Attn kind="ICE peak now" what={`Peak rate until ${peak.window!.to}. Keep the steam heater and MegaChefs off until then.`} />}
      <div className="d-grid kpi">
        <Kpi label={gen ? 'Worst leg on the cord' : 'Worst leg'} value={A(r.worst)} color={levelColor(worstShare)} sentence={`${Math.round(worstShare * 100)}% of ${Math.round(limit)} A.`} />
        <Kpi label="Room left" value={A(Math.max(0, limit - r.worst))} color={levelColor(worstShare)} sentence={gen ? `${W(Math.max(0, state.genW - r.watts))} of generator left.` : 'On the worst leg, to the feeder limit.'} />
        <Kpi label="Drawing now" value={W(r.watts)} color={FARM.color} sentence={`${on.size} breakers on.`} />
        {gen ? (
          <Kpi label="Generator load" value={`${Math.round(r.wattShare * 100)}%`} color={levelColor(r.wattShare)} sentence={`Of ${W(state.genW)} running, ${state.fuel}.`} />
        ) : (
          <Kpi label="ICE peak" value={peak.inPeak ? 'Now' : peak.window!.from} color={peak.inPeak ? 'var(--d-soon)' : FARM.color} sentence={peak.inPeak ? `Ends in ${hm(peak.minutes)}.` : `Starts in ${hm(peak.minutes)}.`} />
        )}
      </div>

      <Card title="Check a plan">
        <div className="d-actions" style={{ alignItems: 'center' }}>
          <Segmented label="Power from" value={state.source} onPick={p.setSource} options={[{ id: 'utility', label: 'ICE line' }, { id: 'generator', label: 'Generator' }]} />
          <Segmented<HeaterOption> label="Steam heater" value={state.heater} onPick={p.setHeater} options={[{ id: '2x4500', label: 'A: 2 × 4.5 kW' }, { id: '6500', label: 'B: 1 × 6.5 kW' }]} />
          {gen && <Segmented label="Fuel" value={state.fuel} onPick={p.setFuel} options={[{ id: 'propane', label: 'Propane' }, { id: 'gasoline', label: 'Gasoline' }]} />}
        </div>
        <p className="small muted">Heater A is the one chosen (6 Nov). B stays here to compare. {plain(heater.short)}: about {heater.steamLph} L of steam an hour.</p>
        <div className="d-subhead">What is running</div>
        <FilterChips
          label="What is running"
          value={state.scenario ?? 'custom'}
          onPick={(k) => k !== 'custom' && p.applyScenario(k)}
          options={[...scenarios.map((s) => ({ id: s.key, label: <span style={s.danger ? { color: LATE } : undefined}>{plain(state.heater === '6500' && s.label6 ? s.label6 : s.label).replace(/^\+ /, 'Plus ').replace(/\bmegachefs\b/gi, 'MegaChefs').replace(/\b12k\b/gi, '12K').replace(/\b36k\b/gi, '36K')}</span> })), ...(state.scenario ? [] : [{ id: 'custom', label: 'Your own mix' }])]}
        />
        <div className="d-legs">
          <LegMeter name="L1" amps={r.l1} limit={limit} />
          <LegMeter name="L2" amps={r.l2} limit={limit} />
          {gen && <LegMeter name="Watts" amps={r.watts} limit={state.genW} unit="W" />}
        </div>
        <p className="small muted">
          {gen
            ? `${plain(GENERATOR.model).replace(/xp17500hx/i, 'XP17500HX').replace(/duromax/i, 'DuroMax')}, one ${GENERATOR.cordA} A cord into the same box. The tick is ${Math.round(NEAR_LIMIT * 100)}%: above it, a compressor start can stall the generator.`
            : `200 A meter, 115 m of 3/0 aluminium (good for ${SERVICE.feederAmpacity75C} A, the limit), then the main breaker. The tick is ${Math.round(NEAR_LIMIT * 100)}%. Voltage drop on the feeder ${r.dropPct.toFixed(1)}% (about ${Math.round(r.voltsAtPanel)} V at the box).`}
        </p>
      </Card>

      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'box', label: 'Breakers' },
          { id: 'rooms', label: 'By room' },
          { id: 'rules', label: notes.length ? `Rules (${notes.length})` : 'Rules' },
          { id: 'gen', label: 'Generator' },
        ]}
      />

      {tab === 'box' && (
        <>
          <FilterChips label="Show" value={show} onPick={setShow} options={[{ id: 'all', label: `All ${circuits.length}` }, { id: 'on', label: `On (${on.size})` }, { id: 'em', label: 'Generator list' }]} />
          {phone ? (
            <div className="d-brks one">
              {list.map((c) => (
                <BreakerRow key={c.id} c={c} onOpen={() => setOpen(c.id)} />
              ))}
            </div>
          ) : (
            <div className="d-brks">
              {[1, 0].map((odd) => (
                <div key={odd} className="d-brks one" style={{ margin: 0, alignContent: 'start' }} aria-label={odd ? 'Left side, odd slots' : 'Right side, even slots'}>
                  {list
                    .filter((c) => firstSlot(c) % 2 === odd)
                    .map((c) => (
                      <BreakerRow key={c.id} c={c} onOpen={() => setOpen(c.id)} />
                    ))}
                </div>
              ))}
            </div>
          )}
          <p className="small muted">The box is outside on the back wall behind incubation. Odd slots are on the left, even on the right; a 240 V breaker takes two. Slots 5 and 9 each feed two loads, so the real breaker cuts both. Slots 33 to 42 are spare.</p>
        </>
      )}

      {tab === 'rooms' && (
        <Card title="Where the power goes now">
          {roomRows.length ? <BarList rows={roomRows.map(([room, w]) => ({ key: room, label: ROOM_WORD(room), value: w, color: FARM.color, note: `${Math.round((w / (r.watts || 1)) * 100)}%` }))} fmt={W} /> : <p className="small muted">Nothing on.</p>}
          <p className="small muted">Watts of the breakers that are on, split by the room each machine sits in. Outlets count as nothing until something is plugged in.</p>
        </Card>
      )}

      {tab === 'rules' && (
        <>
          {notes.length > 0 && (
            <Card title="Notes on this plan">
              <ul className="d-olist">
                {notes.map((n) => (
                  <li key={n.id}>{warnText(n.text)}</li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Standing rules">
            <ol className="d-olist">
              <li>One heat load at a time: the steam heater, the MegaChefs or the 75X, never two together.</li>
              <li>The MegaChefs run as one batch of 4.</li>
              <li>Keep heavy loads out of the ICE peak: {ICE_PEAKS.map((w) => `${w.from} to ${w.to}`).join(' and ')}.</li>
              <li>On the generator: the emergency list and both incubation 12Ks. Steam waits for the grid.</li>
              <li>Never the steam heater and air conditioning together on the generator. One heater element only.</li>
              <li>Start compressors one at a time: emergency loads first, then one 240 V load at a time, fridges 5 to 10 seconds apart.</li>
              <li>Keep the two legs within 15 A of each other on a normal run.</li>
            </ol>
          </Card>
        </>
      )}

      {tab === 'gen' && (
        <>
          <Card title="Generator ratings">
            <MiniTable
              head={['Fuel', 'Running', 'Starting', 'Per leg']}
              rows={(['propane', 'gasoline'] as const).map((fu) => [`${fu === 'propane' ? 'Propane' : 'Gasoline'}${state.fuel === fu ? ' (picked)' : ''}`, W(GENERATOR.running[fu]), W(GENERATOR.starting[fu]), A(Math.min(GENERATOR.running[fu] / 240, GENERATOR.cordA))])}
            />
            <p className="small muted">One {GENERATOR.cordA} A cord from the 14-50 outlet into an inlet, then a 50 A 2-pole breaker in the same box, locked against the main so only one can be on. Each leg gets at most {GENERATOR.cordA} A on either fuel. Its neutral must not be bonded.</p>
          </Card>
          <Card title="The emergency list" right={<Btn sm kind="outline" onClick={() => (p.setSource('generator'), p.applyScenario('g12s'))}>Check the plan</Btn>}>
            <div className="d-brks one">
              {circuits
                .filter((c) => EMERG.includes(c.id))
                .map((c) => (
                  <BreakerRow key={c.id} c={c} onOpen={() => setOpen(c.id)} />
                ))}
            </div>
          </Card>
        </>
      )}

      {open && <BreakerSheet id={open} onClose={() => setOpen(null)} />}
    </Page>
  )
}

function LegMeter({ name, amps, limit, unit = 'A' }: { name: string; amps: number; limit: number; unit?: 'A' | 'W' }) {
  const share = amps / (limit || 1)
  return (
    <div className="d-leg">
      <div className="row">
        <b>{name}</b>
        <span className="num">
          {unit === 'A' ? A(amps) : W(amps)} <span className="muted">of {unit === 'A' ? `${Math.round(limit)} A` : W(limit)}</span>
        </span>
      </div>
      <div className="d-legbar" role="img" aria-label={`${name}: ${Math.round(share * 100)}% of the limit`}>
        <i style={{ width: `${Math.min(100, share * 100)}%`, background: levelColor(share) }} />
        <s style={{ left: `${NEAR_LIMIT * 100}%` }} />
      </div>
    </div>
  )
}

export function BreakerRow({ c, onOpen }: { c: Circuit; onOpen?: () => void }) {
  const p = usePower()
  const isOn = p.on.has(c.id)
  const w = circuitWatts(c, p.config.overrides)
  const est = c.items.some((i) => i.est)
  return (
    <div className={`d-brk${isOn ? ' on' : ''}`}>
      <button type="button" className="main" onClick={onOpen ?? (() => p.toggle(c.id))} aria-label={onOpen ? `${warnText(c.name)}: details` : `${warnText(c.short)}: switch ${isOn ? 'off' : 'on'}`}>
        <span className="slot num">{c.tag}</span>
        <span className="name">
          <b>{warnText(c.short)}</b>
          <small>
            {c.cls === 'out' ? 'Outlets' : `${W(w)} · ${A(ampsOf(c, w))}`} · {c.leg === 'B' ? '240 V' : c.leg}
            {c.em ? ' · generator list' : ''}
            {est ? ' · estimate' : ''}
          </small>
        </span>
      </button>
      <button type="button" className="d-switch" role="switch" aria-checked={isOn} aria-label={`${warnText(c.short)} ${isOn ? 'on' : 'off'}`} onClick={() => p.toggle(c.id)}>
        <i />
      </button>
    </div>
  )
}

function BreakerSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const p = usePower()
  const c = allCircuits(p.state.heater).find((x) => x.id === id)
  if (!c) return null
  const w = circuitWatts(c, p.config.overrides)
  const isOn = p.on.has(c.id)
  return (
    <Overlay title={`${c.tag}: ${warnText(c.name)}`} onClose={onClose} narrow foot={<Btn kind="primary" onClick={() => p.toggle(c.id)}>{isOn ? 'Switch off' : 'Switch on'}</Btn>}>
      <div className="d-kv">
        <Kv k="Now" v={isOn ? 'On' : 'Off'} />
        <Kv k="Breaker" v={`${plain(c.breaker)}, ${plain(c.wire).replace(/\bcu\b/i, 'copper').replace(/\bal\b/i, 'aluminium')}`} />
        <Kv k="Leg" v={c.leg === 'B' ? '240 V, both legs' : `120 V, ${c.leg}`} />
        <Kv k="Load" v={c.cls === 'out' ? 'Outlets, no fixed load' : `${W(w)}, ${A(ampsOf(c, w))}${c.leg === 'B' ? ' a leg' : ''}`} />
        <Kv k="Kind" v={`${c.cls === 'base' ? 'Runs all the time' : c.cls === 'int' ? 'On and off' : 'Outlets'}${c.em ? ', on the generator list' : ''}`} />
      </div>
      {c.items.length > 0 && (
        <>
          <div className="d-subhead">What it feeds</div>
          <div className="d-brkitems">
            {c.items.map((i) => {
              const cur = itemWatts(i.id, i.w, p.config.overrides)
              const edited = p.config.overrides[i.id] !== undefined
              return (
                <div key={i.id} className="it">
                  <span>
                    <b>
                      {i.qty > 1 ? `${i.qty} × ` : ''}
                      {plain(i.name)}
                    </b>
                    <small>{ROOM_WORD(i.room)}</small>
                  </span>
                  {i.est ? (
                    <span className="wedit">
                      <input className="d-input num" type="text" inputMode="decimal" value={cur} onChange={(e) => { const v = e.target.value.replace(/[^0-9.]/g, ""); p.setOverride(i.id, v === "" ? null : Number(v)) }} aria-label={`Watts for ${plain(i.name)}`} />
                      <small>{edited ? <button type="button" className="d-link" onClick={() => p.setOverride(i.id, null)}>Back to {W(i.w)}</button> : 'W, an estimate'}</small>
                    </span>
                  ) : (
                    <b className="num">{W(cur)}</b>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
      {c.note && <p className="small muted">{plain(c.note)}</p>}
    </Overlay>
  )
}
