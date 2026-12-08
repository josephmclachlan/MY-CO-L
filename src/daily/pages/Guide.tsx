import { useState } from 'react'
import type { Farm } from '../data'
import { PAGES, SECTIONS, pagesOf } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Card, secStyle } from '../ui/kit'
import { Page } from '../ui/page'

// Library > User guide: how Daily works and where everything is. Written for Daily; the Terminal keeps its own guide.

const PARTS: { id: string; title: string; body: string[] }[] = [
  {
    id: 'start',
    title: 'Start each day on Today',
    body: [
      'Today shows what needs you first: alarms, lots to move or pick, jobs that are due, money owed. Then the week so far.',
      'Red is only for alarms, things that hurt the crop or the farm if they wait. Amber means late or due soon. Everything else is calm on purpose, so the red stands out.',
      'Tick jobs off where they appear. A reminder opens the exact page, room or list it is about.',
    ],
  },
  {
    id: 'log',
    title: 'Log something',
    body: [
      'The Log something button (the + on a phone) is the quickest way in. Pick what happened: a harvest, a sale, a new block lot, a move, a payment, spending. Each form asks only what it needs, fills in today and your initials, and saves in one press.',
      'After saving, the app says in a sentence what changed, for example "2.4 kg from B1208 is in the cold store."',
    ],
  },
  {
    id: 'undo',
    title: 'Undo and history',
    body: [
      'Every save is one step you can take back with Undo at the top. Bulk changes, like moving many lots, are also one step.',
      'Settings > History lists every change with who made it and when. Undo works back through the most recent steps.',
      'Buttons that throw something away ask for a second tap first.',
    ],
  },
  {
    id: 'versions',
    title: 'Daily and the Terminal',
    body: [
      'Daily and the green-screen Terminal are two ways into the same records. A harvest logged in one shows in the other at once. Switch under Settings > Look and language; you land on the same page.',
      'All sums (costs, yields, tax, trends) are worked out in one place and used by both, so the numbers always agree.',
    ],
  },
  {
    id: 'phone',
    title: 'On a phone',
    body: [
      'The bar at the bottom holds Today, Grow, the + button, Sell, Money and More (every other section and search). Tables turn into cards with the four facts that matter most; tap a card for the rest.',
      'Big buttons (Settings > Look and language) makes every button bigger for wet or gloved hands.',
      'Point the phone camera at a lot, cart or culture label and the record opens by itself.',
    ],
  },
  {
    id: 'lean',
    title: 'Lean habits the app is built around',
    body: [
      'Flow: lots move knock > incubation > fruiting > pick > cold store > sale. The Lots board and the cold store show where work is piling up.',
      'Pull: weekly orders and the forecast set how much to knock, so blocks are made for buyers, not for the shelf.',
      'Waste: blocks lost, kilos not sold and contamination are logged with a cause, so the biggest loss is always visible on its own page.',
      'Visual management: one colour per section, red only for alarms, and the same chips everywhere (Late, Due, In band).',
      'Standard work: checklists for the lab, cook room and knock, signed off with a time and initials, and drafts that survive a closed app.',
      'Kaizen: run trends compare every finished run, so a change in hydration, spawn or cook temperature shows up as a real number.',
    ],
  },
  {
    id: 'numbers',
    title: 'Where the numbers come from',
    body: [
      "Growing facts come only from Joseph's own files. Cap n Stem's word is final where sources differ; the other side is kept and marked.",
      "Catawba's real harvests are the baseline for planning until the farm has five finished runs of its own per species.",
      'Prices are in colones first, electricity at the ICE top-block rate. Any figure the app had to guess is listed on an Assumptions tab for review.',
    ],
  },
]

export function Guide(_: { f: Farm }) {
  const nav = useNav()
  const [q, setQ] = useState('')
  const w = q.trim().toLowerCase()
  const found = w.length >= 2 ? PAGES.filter((p) => `${p.title} ${p.about}`.toLowerCase().includes(w)) : []
  return (
    <Page title="User guide" sub="How Daily works, and where everything is.">
      <Card title="Find a page">
        <input className="d-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type what you want to do, e.g. water, invoice, labels" aria-label="Find a page" />
        {found.length > 0 && (
          <div className="d-guidefind">
            {found.map((p) => (
              <button key={p.station} type="button" className="d-rowbtn" style={secStyle(SECTIONS.find((s) => s.id === p.section)!)} onClick={() => nav.go(p.station)}>
                <b>{p.title}</b> <span className="small muted">{SECTIONS.find((s) => s.id === p.section)!.name} · {p.about}</span>
              </button>
            ))}
          </div>
        )}
        {w.length >= 2 && !found.length && <p className="small muted">No page by that name. Try a shorter word.</p>}
      </Card>
      <div className="d-guide">
        {PARTS.map((p) => (
          <Card key={p.id} title={p.title}>
            {p.body.map((t, i) => (
              <p key={i} style={{ marginTop: i ? 8 : 0, marginBottom: 0 }}>
                {t}
              </p>
            ))}
          </Card>
        ))}
      </div>
      <Card title="Every section and its colour">
        <div className="d-guidesecs">
          {SECTIONS.map((s) => (
            <div key={s.id} className="sec" style={secStyle(s)}>
              <div className="head">
                <i style={{ background: s.color }} />
                <b>{s.name}</b>
              </div>
              <p className="small muted">{s.sub}</p>
              <div className="pages">
                {pagesOf(s.id).map((p) => (
                  <button key={p.station} type="button" className="d-link small" onClick={() => nav.go(p.station)}>
                    {p.title}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </Page>
  )
}
