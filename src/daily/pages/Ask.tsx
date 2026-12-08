import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRole } from '../../settings/RoleContext'
import { useStore } from '../../store/StoreContext'
import { useSearchIndex } from '../../store/useSearchIndex'
import { farmDay } from '../../lib/facility'
import { ask, confirmPlan, isNo, isYes, type Turn } from '../../lib/assistant/ask'
import type { AskCtx, Go } from '../../lib/assistant/core'
import { MODEL_GUIDE, addressProblem, engineOn, loadEngine, normEngine, ping, saveEngine, type EngineCfg, type EngineKind, type EngineMode, type Fetcher } from '../../lib/assistant/llm'
import { stationFor } from '../../nav/decks'
import { getInitials } from '../../screens/FacilityParts'
import type { Farm } from '../data'
import { useIntent, useNav } from '../nav/route'
import { ownerOnly, pageByStation } from '../nav/dailyMap'
import { Btn, Card, FilterChips, Segmented, Tabs, TextField } from '../ui/kit'
import { Page } from '../ui/page'
import { Icon } from '../ui/icons'
import { useToast } from '../ui/toast'
import { plain, plainError, plainLine } from '../plain'

// Ask MY/CO/L in Daily: the same assistant as the Terminal's ASK (src/lib/assistant), answering only
// from this farm's records. Saves wait for Confirm and are one Undo step. Answers stay for this visit.

type Tab = 'ask' | 'examples' | 'engine'
const KEEP = 40
/** Answers survive moving between pages until the app is reloaded. */
let kept: Turn[] = []

/** One answer line in Daily words: plain case, plain dates, and the warning mark taken off (it shows as colour). */
const isWarn = (l: string) => /^\s*!/.test(l)
const say = (l: string) => plainLine(l.replace(/^\s*!\s*/, '')).replace(/ +:/g, ':')

const browserFetch: Fetcher = (url, init) => fetch(url, init).then((r) => ({ ok: r.ok, status: r.status, json: () => r.json() }))

function useEngine(): [EngineCfg, (c: EngineCfg) => void] {
  const [c, setC] = useState<EngineCfg>(loadEngine)
  return [
    c,
    (n) => {
      const v = normEngine(n)
      saveEngine(v)
      setC(v)
    },
  ]
}

/** A Terminal screen link from the assistant, as the Daily page that does the same job. */
export function goToPage(g: Go): string | null {
  const s = stationFor(g.screen, g.tab)
  return s && pageByStation(s.id) ? s.id : null
}

export function Ask(_: { f: Farm }) {
  const intent = useIntent()
  const first = intent?.startsWith('q:') ? intent.slice(2) : null
  const [tab, setTab] = useState<Tab>('ask')
  const [queued, setQueued] = useState<string | null>(first)
  return (
    <Page title="Ask MY/CO/L" sub="Ask a question or give a command in plain words. Answers come only from this farm's records. Anything that saves waits for you to confirm.">
      <Tabs
        value={tab}
        onPick={setTab}
        options={[
          { id: 'ask', label: 'Ask' },
          { id: 'examples', label: 'Examples' },
          { id: 'engine', label: 'Local model' },
        ]}
      />
      {tab === 'ask' && <Talk queued={queued} clearQueued={() => setQueued(null)} />}
      {tab === 'examples' && (
        <Examples
          onPick={(q) => {
            setQueued(q)
            setTab('ask')
          }}
        />
      )}
      {tab === 'engine' && <Engine />}
    </Page>
  )
}

function useAskCtx(): () => AskCtx {
  const store = useStore()
  const { role } = useRole()
  const { docs } = useSearchIndex()
  const ref = useRef({ store, role, docs })
  ref.current = { store, role, docs }
  return useCallback(() => {
    const now = Date.now()
    return { store: ref.current.store, role: ref.current.role, now, today: farmDay(now), initials: getInitials(), docs: ref.current.docs }
  }, [])
}

function Talk({ queued, clearQueued }: { queued: string | null; clearQueued: () => void }) {
  const nav = useNav()
  const toast = useToast()
  const ctxNow = useAskCtx()
  const [eng] = useEngine()
  const [turns, setTurnsRaw] = useState<Turn[]>(kept)
  const setTurns = useCallback((fn: (t: Turn[]) => Turn[]) => setTurnsRaw((t) => (kept = fn(t))), [])
  const [val, setVal] = useState('')
  const [busy, setBusy] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const pending = turns.find((u) => u.planState === 'pending') ?? null
  const update = useCallback((id: string, p: Partial<Turn>) => setTurns((ts) => ts.map((u) => (u.id === id ? { ...u, ...p } : u))), [setTurns])
  const open = useCallback(
    (g: Go) => {
      const p = goToPage(g)
      if (p) nav.go(p)
      else toast.note('That page is not in Daily yet.')
    },
    [nav, toast],
  )

  const confirm = useCallback(
    async (turn: Turn) => {
      if (!turn.plan) return
      try {
        const out = await confirmPlan(ctxNow(), turn.plan)
        update(turn.id, { planState: 'saved', result: out })
        toast.saved(plain(out))
      } catch (e) {
        update(turn.id, { planState: 'failed', result: plainError(e) })
        toast.note(plainError(e), true)
      }
    },
    [ctxNow, update, toast],
  )
  const cancel = useCallback((turn: Turn) => update(turn.id, { planState: 'cancelled' }), [update])

  const run = useCallback(
    async (q: string) => {
      const text = q.trim()
      if (!text || busy) return
      if (pending && isYes(text)) return void confirm(pending)
      if (pending && isNo(text)) return cancel(pending)
      if (pending) update(pending.id, { planState: 'cancelled' })
      setBusy(true)
      const ac = new AbortController()
      abort.current = ac
      const timer = window.setTimeout(() => ac.abort(), eng.timeoutSec * 1000)
      try {
        const turn = await ask(text, ctxNow(), { engine: eng, fetcher: engineOn(eng) ? browserFetch : undefined, signal: ac.signal })
        setTurns((ts) => [turn, ...ts].slice(0, KEEP))
        if (turn.open) open(turn.open)
      } finally {
        window.clearTimeout(timer)
        abort.current = null
        setBusy(false)
      }
    },
    [busy, pending, confirm, cancel, update, eng, ctxNow, setTurns, open],
  )

  useEffect(() => {
    if (!queued) return
    clearQueued()
    void run(queued)
  }, [queued, clearQueued, run])

  return (
    <>
      <Card>
        <form
          className="d-askrow"
          onSubmit={(e) => {
            e.preventDefault()
            const q = val
            setVal('')
            void run(q)
          }}
        >
          <input className="d-input" aria-label="Question or command" autoFocus value={val} placeholder="How many Lion's Mane blocks are fruiting?" onChange={(e) => setVal(e.target.value)} disabled={busy} />
          <Btn kind="ink" type="submit" disabled={busy || !val.trim()}>
            {busy ? 'Thinking…' : 'Ask'}
          </Btn>
          {busy && <Btn onClick={() => abort.current?.abort()}>Stop</Btn>}
        </form>
        <p className="small muted" style={{ marginTop: 8 }}>
          {engineOn(eng) ? 'Local model on: any wording works.' : 'Rules only: short, simple sentences work best. See Examples.'} You can also type in Search at the top of any page.
        </p>
      </Card>
      {pending?.plan && (
        <Card title="Confirm before saving">
          <ul className="d-bullets">
            {pending.plan.lines.map((l, i) => (
              <li key={i} className={isWarn(l) ? 'd-soontext' : ''}>
                {say(l)}
              </li>
            ))}
          </ul>
          <div className="d-actions">
            <Btn kind="ink" onClick={() => void confirm(pending)}>
              Confirm and save
            </Btn>
            <Btn onClick={() => cancel(pending)}>Cancel</Btn>
          </div>
          <p className="small muted">Nothing is saved until you confirm. You can also type yes or no.</p>
        </Card>
      )}
      {turns.length === 0 ? (
        <Card>
          <p className="small muted">Nothing asked yet. Try one of the Examples, such as "What is due today?"</p>
        </Card>
      ) : (
        <div className="d-asklist">
          {turns.map((u) => (
            <TurnCard key={u.id} u={u} onOpen={open} />
          ))}
          <div>
            <Btn kind="quiet" onClick={() => setTurns(() => [])}>
              Clear answers
            </Btn>
          </div>
        </div>
      )}
    </>
  )
}

function TurnCard({ u, onOpen }: { u: Turn; onOpen: (g: Go) => void }) {
  const src = u.source === 'model' ? `Local model, ${(u.sec ?? 0).toFixed(1)} s` : u.source === 'rules' ? 'From the records' : 'Not answered'
  const lines = u.plan ? u.plan.lines : u.lines
  const staff = useRole().role === 'staff'
  const cites = u.cite.filter((c) => !askHidesOwnerPages(c.go, staff))
  return (
    <div className={`d-askturn${u.source === 'refusal' ? ' off' : ''}`}>
      <div className="q">
        <Icon name="ask" size={16} />
        <b>{u.q}</b>
        <span className="src">{src}</span>
      </div>
      {u.note && <p className="small muted">{plain(u.note)}</p>}
      <ul className="d-bullets">
        {lines.map((l, i) => (
          <li key={i} className={isWarn(l) ? 'd-soontext' : ''}>
            {say(l)}
          </li>
        ))}
      </ul>
      {u.plan && u.planState !== 'pending' && (
        <p className={`small${u.planState === 'failed' ? ' d-soontext' : ' muted'}`}>
          {u.planState === 'saved' ? `Saved: ${plain(u.result)}. Undo reverses it.` : u.planState === 'cancelled' ? 'Cancelled. Nothing was saved.' : `Not saved: ${u.result}`}
        </p>
      )}
      {u.facts && u.facts.length > 0 && (
        <details className="small">
          <summary>From the records</summary>
          <ul className="d-bullets">
            {u.facts.map((l, i) => (
              <li key={i}>{say(l)}</li>
            ))}
          </ul>
        </details>
      )}
      {cites.length > 0 && (
        <div className="d-actions">
          {cites.map((c) => (
            <Btn key={c.label} sm onClick={() => onOpen(c.go)}>
              Open {pageByStation(goToPage(c.go)!)?.title ?? plain(c.label)}
            </Btn>
          ))}
        </div>
      )}
    </div>
  )
}

const EXAMPLES: { title: string; money?: boolean; list: string[] }[] = [
  { title: 'Look things up', list: ['How many LM blocks are fruiting?', 'How much blue oyster did we pick this week?', 'What is due today?', 'What is low in stock?', 'Is the power out?', 'Hours without power last month', 'Temperature in the fruiting room', "What temperature does lion's mane fruit at?"] },
  { title: 'Money', money: true, list: ['Who owes money?', 'Sales this month'] },
  { title: 'Save something (you confirm first)', list: ['Power is out', 'Power is back', 'Generator on', 'Fruiting 18.5C 92%', 'Received 10 sacks of soy hulls', 'Used 40 filter patch bags'] },
  { title: 'Open a page', list: ['Show the power cut log', 'Open the harvest log', 'Show climate alarms', 'Open stock'] },
]

function Examples({ onPick }: { onPick: (q: string) => void }) {
  const staff = useRole().role === 'staff'
  return (
    <>
      <p className="small muted">Tap one to ask it. Lot codes, strain codes, buyers and stock names come from your records, so "Tell me about lot B1020" or "Log 4.2 kg from B1020" work with your own codes.</p>
      <div className="d-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))' }}>
        {EXAMPLES.filter((g) => !(staff && g.money)).map((g) => (
          <Card key={g.title} title={g.title}>
            <div className="d-list">
              {g.list.map((q) => (
                <button key={q} type="button" className="d-row" onClick={() => onPick(q)}>
                  <span className="main">
                    <b>{q}</b>
                  </span>
                  <Icon name="ask" size={16} />
                </button>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </>
  )
}

function Engine() {
  const [eng, setEng] = useEngine()
  const [draft, setDraft] = useState<EngineCfg>(eng)
  const [msg, setMsg] = useState<{ text: string; warn: boolean } | null>(null)
  const problem = useMemo(() => (draft.kind === 'off' ? null : addressProblem(draft, window.location.protocol)), [draft])
  const dirty = JSON.stringify(normEngine(draft)) !== JSON.stringify(eng)
  const test = async () => {
    setMsg({ text: 'Calling the model server…', warn: false })
    const ac = new AbortController()
    const id = window.setTimeout(() => ac.abort(), 8000)
    const r = await ping(draft, browserFetch, ac.signal)
    window.clearTimeout(id)
    setMsg({ text: plain(r.text), warn: !r.ok })
  }
  const kinds: { id: EngineKind; label: string }[] = [
    { id: 'off', label: 'Off (rules only)' },
    { id: 'ollama', label: 'Ollama' },
    { id: 'openai', label: 'llama.cpp / LM Studio' },
  ]
  const modes: { id: EngineMode; label: string }[] = [
    { id: 'rules_first', label: 'Rules first' },
    { id: 'model_first', label: 'Model first' },
  ]
  return (
    <div className="d-twocol">
      <Card title="Local model (optional)">
        <p className="small muted">Only a model on your own computer or farm network. No cloud service, no key, no cost. Without one, the rules answer.</p>
        <div className="d-formgrid">
          <FilterChips
            label="Engine"
            value={draft.kind}
            options={kinds}
            onPick={(v) => setDraft({ ...draft, kind: v, url: v === 'openai' && draft.url.endsWith(':11434') ? 'http://localhost:8080' : v === 'ollama' && draft.url.endsWith(':8080') ? 'http://localhost:11434' : draft.url })}
          />
          {draft.kind !== 'off' && (
            <>
              <TextField label="Address" value={draft.url} onChange={(v) => setDraft({ ...draft, url: v })} err={problem ? plain(problem) : null} />
              <TextField label="Model name" value={draft.model} onChange={(v) => setDraft({ ...draft, model: v })} />
              <Segmented label="Who answers first" value={draft.mode === 'rules' ? 'rules_first' : draft.mode} options={modes} block onPick={(v) => setDraft({ ...draft, mode: v })} />
              <TextField label="Give up after (seconds)" decimal value={String(draft.timeoutSec)} onChange={(v) => setDraft({ ...draft, timeoutSec: Number(v.replace(/\D/g, '')) || 0 })} />
            </>
          )}
        </div>
        <div className="d-actions">
          <Btn
            kind="ink"
            disabled={!dirty}
            onClick={() => {
              setEng(draft)
              setMsg({ text: 'Saved on this device.', warn: false })
            }}
          >
            Save
          </Btn>
          {draft.kind !== 'off' && <Btn onClick={() => void test()}>Test connection</Btn>}
        </div>
        {msg && <p className={`small${msg.warn ? ' d-soontext' : ''}`}>{msg.text}</p>}
        <p className="small muted">The Terminal's ASK page can also run its 10 test questions against the model, to score it on the farm PC.</p>
      </Card>
      <Card title="Which model">
        <div className="d-list">
          {MODEL_GUIDE.map((m) => (
            <div key={m.name} className="d-row" style={{ cursor: 'default' }}>
              <span className="main">
                <b>{m.name}</b>
                <small>
                  {m.size} download, {m.ram} memory. {plain(m.where)}. {plain(m.note)}
                </small>
              </span>
            </div>
          ))}
        </div>
        <p className="small muted">Speeds are estimates, not measured on the farm PC.</p>
        <h3 className="d-subhead">Set up Ollama on the farm PC</h3>
        <ol className="d-olist small">
          <li>Install Ollama from ollama.com on the computer that stays on.</li>
          <li>
            In a terminal: <code>ollama pull qwen2.5:3b</code>
          </li>
          <li>Set OLLAMA_ORIGINS to the address you open the app from, then restart Ollama.</li>
          <li>Here: engine Ollama, address http://localhost:11434, model qwen2.5:3b, Save, Test connection.</li>
          <li>Phones cannot reach localhost. Open the app from the farm box's https address and set the address here to /llm.</li>
        </ol>
      </Card>
    </div>
  )
}

/** A link the answer cannot show: no Daily page for it, or an owner-only page on a staff device. */
export const askHidesOwnerPages = (g: Go, staff: boolean) => {
  const p = goToPage(g)
  return !p || (staff && ownerOnly(p))
}
