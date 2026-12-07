import { pageByStation } from '../nav/dailyMap'
import { useNav } from '../nav/route'
import { Icon } from '../ui/icons'
import { Btn, Card } from '../ui/kit'
import { Page } from '../ui/page'

// A page Daily does not draw yet: what it is for, and one button that opens the same screen in the Terminal.
// Coming back is one tap there too (DAILY in the title bar), and it returns here.

export function Bridge({ station }: { station: string }) {
  const nav = useNav()
  const p = pageByStation(station)
  if (!p) return null
  return (
    <Page title={p.title} sub={p.about}>
      <Card style={{ maxWidth: 640 }}>
        <div className="d-bridge" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p>
            This page opens in the <b>Terminal</b>, the green-screen version of the app. It uses the same records, so anything saved there shows up here straight away.
          </p>
          {p.tabs && p.tabs.length > 1 && <p className="muted small">It has: {p.tabs.map((t) => t.label).join(', ')}.</p>}
          <p className="muted small">To come back, press DAILY at the top of the Terminal, or type DAILY.</p>
          <div>
            <Btn kind="ink" big onClick={() => nav.toTerminal(station)}>
              <Icon name="terminal" size={20} /> Open {p.title} in the Terminal
            </Btn>
          </div>
        </div>
      </Card>
    </Page>
  )
}
