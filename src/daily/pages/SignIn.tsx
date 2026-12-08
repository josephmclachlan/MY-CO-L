import { useId, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Page } from '../ui/page'
import { Btn, Card, Field, TextField } from '../ui/kit'

// Sign in to the farm database (Daily's side of the Terminal's F8 LOGIN). Only shown once a database is linked
// and nobody is signed in on this device: until then every page would be empty. Logins are made by Joseph on
// the Supabase dashboard; sign-up stays off. The store rebuilds itself from the new session (StoreContext).

export function SignIn() {
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const passId = useId()
  const submit = async () => {
    if (!supabase || !email.trim() || !pass || busy) return
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pass })
    setBusy(false)
    if (error) setMsg(/invalid/i.test(error.message) ? 'That e-mail and password do not match.' : `Could not sign in: ${error.message}`)
  }
  return (
    <Page title="Sign in" sub="The farm records are in the database. Sign in to open them on this device.">
      <Card title="Your login" style={{ maxWidth: 480 }}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <TextField label="E-mail" value={email} onChange={setEmail} />
          <Field label="Password" id={passId}>
            <input id={passId} className="d-input" type="password" autoComplete="current-password" value={pass} onChange={(e) => setPass(e.target.value)} />
          </Field>
          {msg && (
            <p className="small" role="alert" style={{ color: 'var(--d-alarm)' }}>
              {msg}
            </p>
          )}
          <Btn kind="primary" type="submit" block disabled={busy || !email.trim() || !pass}>
            {busy ? 'Signing in' : 'Sign in'}
          </Btn>
          <p className="small muted">No login yet? Joseph makes them on the Supabase dashboard.</p>
        </form>
      </Card>
    </Page>
  )
}
