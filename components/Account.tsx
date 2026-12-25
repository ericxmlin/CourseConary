import { useState } from 'react'
import { Cloud as CloudIcon } from 'lucide-react'
import type { Data } from '../lib/types'
import { request, useCloud, type Snapshot } from '../lib/cloud'
import { withoutDemo } from '../lib/demo'
import { isDemoBuild } from '../lib/site'

export default function Account({
  local,
  data,
  enter,
  save,
}: {
  local: Data
  data: Data
  enter: (s?: Snapshot) => void
  save: (data: Data) => void
}) {
  const { username, call } = useCloud()
  const [error, fail] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, ask] = useState(false)
  const clean = withoutDemo(local)
  const removable =
    !!username && !data.tasks.length && !data.courses.length && !!clean.courses.length
  async function submit(op: string, form?: HTMLFormElement) {
    if (busy) return
    fail('')
    setBusy(true)
    const inputs = form ? Object.fromEntries(new FormData(form)) : {}
    form?.reset()
    try {
      if (op === 'logout' || op === 'delete') {
        await call(op, inputs)
        enter()
      } else enter(await request<Snapshot>(op, inputs))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(withoutDemo(data), null, 2)], { type: 'application/json' }),
    )
    const a = document.createElement('a')
    a.href = url
    a.download = 'course-canary.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return (
    <section className="panel stack">
      <h3>
        <CloudIcon />
        Sync account
      </h3>
      {isDemoBuild ? (
        <p>
          This static demo runs locally. Private feeds, AI and automatic checks require a private
          server. Never enter credentials here.
        </p>
      ) : username ? (
        <>
          <p>
            Signed in as <b>{username}</b>. This workspace is separate from your local planner. Sign
            out to switch back.
          </p>
          {removable && (
            <details>
              <summary>Preview local courses</summary>
              <p>
                {clean.courses.map((c) => c.code).join(', ')} · {clean.tasks.length} tasks. Copies
                courses, tasks, grades, notes and settings to this empty account. Demo records are
                excluded. Your local copy stays here.
              </p>
              <button className="secondary" onClick={() => save({ ...clean, started: true })}>
                Copy local planner to account
              </button>
            </details>
          )}
          <div className="flex gap-3 flex-wrap">
            <button className="secondary" disabled={busy} onClick={() => submit('logout')}>
              Sign out
            </button>
            <button className="link" onClick={() => ask(!confirm)}>
              Delete account
            </button>
          </div>
          {confirm && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                submit('delete', e.currentTarget)
              }}
            >
              <p>Permanently delete this account, planner, credentials and scheduled checks.</p>
              <label>
                Confirm password
                <input name="password" type="password" autoComplete="current-password" required />
              </label>
              <button className="danger" disabled={busy}>
                Delete permanently
              </button>
            </form>
          )}
        </>
      ) : (
        <details>
          <summary>Sign in or create a sync account</summary>
          <p>
            Optional. Use a trusted private deployment with the API running. Choose a new password,
            never your school password. Your local planner stays separate.
          </p>
          <form
            className="stack mt-3"
            onSubmit={(e) => {
              e.preventDefault()
              submit(
                (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') || 'login',
                e.currentTarget,
              )
            }}
          >
            <label>
              Username
              <input
                name="username"
                autoComplete="username"
                minLength={3}
                maxLength={80}
                required
              />
            </label>
            <label>
              Password · 12 or more characters
              <input
                name="password"
                autoComplete="current-password"
                type="password"
                minLength={12}
                maxLength={256}
                required
              />
            </label>
            <div className="flex gap-2 flex-wrap">
              <button className="primary" disabled={busy} value="login">
                Sign in
              </button>
              <button className="secondary" disabled={busy} value="register">
                Create account
              </button>
            </div>
          </form>
        </details>
      )}
      <button className="link" onClick={download}>
        Export planner without demo records
      </button>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
