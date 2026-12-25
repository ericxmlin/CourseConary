import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { useCloud } from '../lib/cloud'
import type { Course } from '../lib/types'

type CanvasStatus = { enabled: boolean; connected: boolean; origin?: string }
type Enrollment = { id: string; name: string; code: string; url: string }

export default function CanvasConnect({ course }: { course: Course }) {
  const { call, run, connections, busy } = useCloud()
  const [status, setStatus] = useState<CanvasStatus>()
  const [courses, list] = useState<Enrollment[]>()
  const [remoteId, select] = useState('')
  const [loading, wait] = useState(false)
  const [error, fail] = useState('')
  const [attempt, refresh] = useState(0)
  const linked = connections.find((c) => c.kind === 'canvas' && c.courses.includes(course.id))
  const selected = courses?.find((c) => c.id === remoteId)
  const disabled = busy || loading

  useEffect(() => {
    let live = true
    call<CanvasStatus>('canvasStatus')
      .then((result) => {
        if (live) setStatus(result)
      })
      .catch((err) => {
        if (live) fail(err.message)
      })
    return () => {
      live = false
    }
  }, [call, attempt])

  async function start(action: 'authorize' | 'enrollments' | 'link' | 'revoke') {
    if (disabled) return
    wait(true)
    fail('')
    try {
      if (action === 'authorize') {
        const { url } = await call<{ url: string }>('canvasStart')
        const to = new URL(url)
        if (
          to.protocol !== 'https:' ||
          !status?.origin ||
          to.origin !== new URL(status.origin).origin ||
          to.username ||
          to.password ||
          to.pathname !== '/login/oauth2/auth'
        )
          throw new Error(
            'Canvas authorization could not be verified. Check the school configuration.',
          )
        window.location.assign(to.href)
      } else if (action === 'enrollments') {
        select('')
        list(undefined)
        const result = await call<{ courses: Enrollment[] }>('canvasCourses')
        list(result.courses)
      } else if (action === 'link') {
        if (selected) await run('canvasLink', { courseId: course.id, remoteId: selected.id })
      } else if (
        window.confirm(
          'Revoke Canvas access for all courses in this account? Existing tasks and separate calendar feeds will stay.',
        )
      ) {
        await run('canvasRevoke')
        select('')
        list(undefined)
        setStatus(undefined)
        refresh((n) => n + 1)
      }
    } catch (err) {
      fail((err as Error).message)
    } finally {
      wait(false)
    }
  }

  return (
    <section className="panel stack" aria-label="Canvas API">
      <h3>Canvas API</h3>
      <p className="muted">
        Use school-approved, read-only access for enrolled courses, assignments, individual due
        dates, Planner items, To Do and available submission states. Canvas To Do can be incomplete.
        Canvas may omit Gradescope work, late cutoffs and extensions.
      </p>
      {!status ? (
        error ? (
          <button
            className="link"
            onClick={() => {
              fail('')
              refresh((n) => n + 1)
            }}
          >
            Retry Canvas status
          </button>
        ) : (
          <p role="status">Checking Canvas availability…</p>
        )
      ) : !status.enabled || !status.origin ? (
        <p>
          Canvas OAuth is unavailable on this server. You can still use a private calendar feed or
          import a calendar file.
        </p>
      ) : (
        <>
          <p>
            {status.connected ? 'Authorized with' : 'School server'} · {status.origin}
          </p>
          {status.connected ? (
            linked ? (
              <p>
                Linked to <strong>{linked.name}</strong>. Manage this course in Sources above.
              </p>
            ) : (
              <div className="stack">
                <p>
                  Choose the Canvas course that matches <strong>{course.code}</strong> before
                  syncing.
                </p>
                <button
                  className="secondary"
                  disabled={disabled}
                  onClick={() => void start('enrollments')}
                >
                  Load Canvas courses
                </button>
                {courses &&
                  (courses.length ? (
                    <form
                      className="stack"
                      onSubmit={(event) => {
                        event.preventDefault()
                        void start('link')
                      }}
                    >
                      <label>
                        Canvas course
                        <select required value={remoteId} onChange={(e) => select(e.target.value)}>
                          <option value="" disabled>
                            Choose a course
                          </option>
                          {courses.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.code} · {c.name} (#{c.id})
                            </option>
                          ))}
                        </select>
                      </label>
                      {selected && (
                        <p>
                          Link {selected.code} · {selected.name} to {course.code} and start checking
                          for updates?
                        </p>
                      )}
                      <button className="primary" disabled={!selected || disabled}>
                        Confirm Canvas course
                      </button>
                    </form>
                  ) : (
                    <p>No enrolled courses returned. Check access with your school.</p>
                  ))}
              </div>
            )
          ) : (
            <p>
              Sign in on your school’s Canvas site. You can keep using the calendar feed without
              granting API access.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              className={status.connected ? 'link' : 'secondary'}
              disabled={disabled}
              onClick={() => void start('authorize')}
            >
              {status.connected || linked ? 'Reconnect Canvas' : 'Connect Canvas'}{' '}
              <ExternalLink size={15} />
            </button>
            {(status.connected || linked) && (
              <button className="link" disabled={disabled} onClick={() => void start('revoke')}>
                Revoke Canvas for all courses
              </button>
            )}
          </div>
        </>
      )}
      {loading && <p role="status">Contacting Canvas…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
