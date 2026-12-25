import { useState } from 'react'
import type { Course, Data } from '../lib/types'
import { useCloud } from '../lib/cloud'
import type { Connection } from '../lib/course'
import { formatDue } from '../lib/time'
import { toInstant } from '../lib/fields'

interface Preview {
  id: string
  items: { code: string; title: string; due: string; zone?: string }[]
}
export function Subscription({ course, data }: { course: Course; data: Data }) {
  const { busy, call, run, username } = useCloud()
  const [draft, set] = useState<Preview>()
  const [loading, wait] = useState(false)
  const [error, fail] = useState('')
  const [mapping, map] = useState<Record<string, string>>({})
  return (
    <section className="panel stack">
      <h3>Canvas calendar feed</h3>
      <p>
        Refresh calendar events and assignments in the available feed window. Canvas To Do and
        submission status are excluded. Use Import for a one-time .ics file.
      </p>
      {!username || course.demo ? (
        <p className="muted">Private subscriptions require a sync account.</p>
      ) : draft ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            await run('subscribe', {
              draft: draft.id,
              mapping: Object.entries(mapping).filter(([, id]) => id),
            })
            set(undefined)
          }}
        >
          <p>
            Check the course mapping and times before subscribing. Times are shown in your device
            zone.
          </p>
          {Object.keys(mapping).map((code) => (
            <label key={code}>
              Map {code}
              <select
                value={mapping[code]}
                onChange={(e) => map({ ...mapping, [code]: e.target.value })}
              >
                <option value="">Skip</option>
                {data.courses
                  .filter((c) => !c.demo)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          <div className="max-h-64 overflow-y-auto">
            {draft.items.map((item, i) => (
              <p className="py-2" key={i}>
                <b>
                  {item.code} · {item.title}
                </b>
                <br />
                {formatDue(item.due)} {item.zone && '· Source zone ' + item.zone}
              </p>
            ))}
          </div>
          <div className="flex gap-3">
            <button type="button" className="link" onClick={() => set(undefined)}>
              Cancel
            </button>
            <button className="primary" disabled={busy || !Object.values(mapping).some(Boolean)}>
              Confirm subscription
            </button>
          </div>
        </form>
      ) : (
        <form
          className="stack"
          autoComplete="off"
          onSubmit={async (e) => {
            e.preventDefault()
            const input = e.currentTarget.elements.namedItem('subscription') as HTMLInputElement
            const url = input.value
            input.value = ''
            wait(true)
            fail('')
            try {
              const result = await call<Preview>('previewFeed', { url })
              map(
                Object.fromEntries(
                  result.items.map((r) => [
                    r.code,
                    data.courses.find((c) => c.code.toLowerCase() === r.code.toLowerCase())?.id ||
                      '',
                  ]),
                ),
              )
              set(result)
            } catch (e) {
              fail((e as Error).message)
            } finally {
              wait(false)
            }
          }}
        >
          <label>
            Private Canvas iCal URL
            <input
              type="password"
              name="subscription"
              autoComplete="off"
              placeholder="https://…"
              required
            />
          </label>
          <p className="muted">
            Only add a feed you may access. Your server will fetch it for preview and store the link
            encrypted after confirmation.
          </p>
          <button className="secondary" disabled={loading}>
            {loading ? 'Checking…' : 'Preview feed'}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

export function Reviews({ connection: c, data }: { connection: Connection; data: Data }) {
  const { run, busy } = useCloud()
  const [error, fail] = useState('')
  return (
    <>
      {c.review?.map(({ key, task: t, matches, reason }) => {
        const options = data.tasks.filter((x) => matches.includes(x.id))
        const existing = options.find((x) =>
          x.sources.some((s) => s.connectionId === c.id && s.externalId === key),
        )
        const first = [...options, t]
          .filter((t) => t.due)
          .sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0]
        return (
          <form
            key={key}
            className="panel stack"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              try {
                const due = String(f.get('due') || '')
                fail('')
                void run('resolve', {
                  connectionId: c.id,
                  key,
                  choice: f.get('choice'),
                  keepDate: !!f.get('keepDate'),
                  due: due ? toInstant(due) : undefined,
                })
              } catch (e) {
                fail((e as Error).message)
              }
            }}
          >
            <strong>
              {t.title} · {formatDue(t.due)}
            </strong>
            <p>{reason}</p>
            {t.sources[0].passage && <blockquote>{t.sources[0].passage}</blockquote>}
            {options.map((o) => (
              <p key={o.id}>
                {o.sources.map((s) => s.name).join(', ')} · {o.title} · {formatDue(o.due)}
              </p>
            ))}
            {first && (
              <b>
                Earliest listed · {formatDue(first.due)} · {first.sources[0].name}
              </b>
            )}
            <label>
              Review decision
              <select required name="choice" defaultValue="">
                <option value="" disabled>
                  Choose an action
                </option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {existing ? 'Update' : 'Merge with'} {o.title}
                  </option>
                ))}
                {!existing && <option value="new">Add separately</option>}
                <option value="ignore">Dismiss and keep existing work</option>
              </select>
            </label>
            {!t.cancelled && (
              <label>
                Correct time if needed
                <input type="datetime-local" name="due" />
              </label>
            )}
            {!!matches.length && (
              <label className="check">
                <input type="checkbox" name="keepDate" />
                Keep current deadline when merging
              </label>
            )}
            <button className="secondary" disabled={busy}>
              Apply decision
            </button>
          </form>
        )
      })}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
