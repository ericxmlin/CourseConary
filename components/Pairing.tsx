import { useState } from 'react'
import { useCloud } from '../lib/cloud'
import type { Connection } from '../lib/course'
import type { Course } from '../lib/types'
export default function Pairing({
  connection: c,
  course,
}: {
  connection: Connection
  course: Course
}) {
  const { call, run } = useCloud()
  const [message, set] = useState('')
  const [busy, wait] = useState(false)
  async function act(remove: boolean) {
    set('')
    wait(true)
    try {
      const result = await call(remove ? 'unpair' : 'pair', {
        connectionId: c.id,
        courseId: course.id,
        confirm: true,
      })
      await run('state')
      if (remove) set('Extension access revoked.')
      else {
        try {
          await navigator.clipboard.writeText(JSON.stringify(result))
          set('Pairing copied. Paste it into the Course Canary extension popup. Keep it private.')
        } catch {
          await call('unpair', { connectionId: c.id })
          await run('state')
          set('Clipboard unavailable. Allow clipboard access and create a new pairing.')
        }
      }
    } catch (e) {
      set((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <details>
      <summary>Optional browser extension</summary>
      <div className="stack mt-3">
        <p>
          Pair the desktop extension to request a refresh on visits to this exact course page. The
          private code can only trigger this source. It expires after 30 days. Creating one replaces
          the previous pairing.
        </p>
        {c.pairedUntil && <p>Paired until {new Date(c.pairedUntil).toLocaleString()}</p>}
        <div className="flex gap-3 flex-wrap">
          <button disabled={busy} className="secondary" onClick={() => act(false)}>
            Create and copy pairing
          </button>
          {c.pairedUntil && (
            <button disabled={busy} className="link" onClick={() => act(true)}>
              Revoke pairing
            </button>
          )}
        </div>
        {message && <p role="status">{message}</p>}
      </div>
    </details>
  )
}
