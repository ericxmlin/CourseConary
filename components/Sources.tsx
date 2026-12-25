import Pairing from './Pairing'
import { SourceLinks } from './Details'
import CanvasConnect from './CanvasConnect'
import { useAI } from './AISettings'
import { Subscription, Reviews } from './Subscription'
import { useCloud } from '../lib/cloud'
import { linkLabels } from '../lib/course'
import type { Course, Data } from '../lib/types'
import { formatDue } from '../lib/time'
import { useState } from 'react'

export default function Sources({
  course,
  data,
  addGradescope,
}: {
  course: Course
  data: Data
  addGradescope: () => void
}) {
  const { connections, username, run, busy, message } = useCloud()
  const ai = useAI()
  const [accept, consent] = useState(false)
  const active = connections.filter((c) => c.courses.includes(course.id))
  const updates = data.changes.filter((c) =>
    data.tasks.some((t) => t.id === c.taskId && t.courseId === course.id),
  )
  const sites = (['website', 'assignments', 'schedule'] as const).filter(
    (k) => course.links?.[k] && !active.some((c) => c.url === course.links?.[k]),
  )
  return (
    <div className="stack">
      <section className="panel stack">
        <h3>Sources</h3>
        <p className="muted">
          Opening a link never grants access. Only connected sources can refresh.
        </p>
        {(!username || course.demo) && (
          <p>
            Shortcut only. Sign in under Settings and use a non-demo course to connect a source.
          </p>
        )}
        {busy && <p role="status">Checking sources…</p>}
        {message && <p role="alert">{message}</p>}
        {active.map((c) => (
          <div key={c.id} className="inset stack">
            <strong>{c.name} · Read only</strong>
            <p>{c.coverage}</p>
            <p>
              Last attempt · {c.lastAttempt ? new Date(c.lastAttempt).toLocaleString() : 'Never'}
              <br />
              Last success · {c.lastSuccess ? new Date(c.lastSuccess).toLocaleString() : 'Never'}
            </p>
            <p>
              {c.added} new · {c.changed} changed · {c.pending} for review
            </p>
            {c.error && (
              <p role="alert">
                {c.error} {c.nextCheck && 'Retry after ' + new Date(c.nextCheck).toLocaleString()}
              </p>
            )}
            <label>
              Scheduled checks
              <select
                disabled={busy}
                value={c.interval}
                onChange={(e) =>
                  run('schedule', { connectionId: c.id, minutes: Number(e.target.value) })
                }
              >
                <option value="0">Off · check on open</option>
                {[30, 60, 180, 360, 720, 1440].map((n) => (
                  <option key={n} value={n}>
                    Every {n < 60 ? n + ' minutes' : n / 60 + (n === 60 ? ' hour' : ' hours')}
                  </option>
                ))}
              </select>
            </label>
            <p className="muted">
              Scheduled checks need the server worker, even when this app is closed. Rapid requests
              share a check.
            </p>
            {!!c.history?.length && (
              <details>
                <summary>Recent checks</summary>
                {c.history.map((h) => (
                  <p key={h.at}>
                    {new Date(h.at).toLocaleString()} ·{' '}
                    {h.error ||
                      h.added + ' new, ' + h.changed + ' changed, ' + h.pending + ' pending'}
                  </p>
                ))}
              </details>
            )}
            {(c.url || course.links?.canvas) && <Pairing connection={c} course={course} />}
            <Reviews connection={c} data={data} />
            {c.excerpt && ai.ready && (
              <details>
                <summary>Analyze unclear items with AI</summary>
                <p>
                  Review the excerpt. Sending it to {ai.label} may charge your provider account.
                </p>
                <blockquote className="whitespace-pre-wrap">{c.excerpt}</blockquote>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    run('analyzeWebsite', {
                      connectionId: c.id,
                      text: c.excerpt,
                      provider: ai.provider,
                      model: ai.model,
                      confirm: true,
                    })
                  }
                >
                  Send excerpt to {ai.label}
                </button>
              </details>
            )}
            <div className="flex gap-3 flex-wrap">
              <button
                className="secondary"
                disabled={busy}
                onClick={() => run('sync', { connectionId: c.id, manual: true })}
              >
                {c.error ? 'Retry' : 'Sync now'}
              </button>
              <button
                className="link"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      'Disconnect this source for all mapped courses? Existing tasks will stay.',
                    )
                  )
                    run('disconnect', { connectionId: c.id })
                }}
              >
                Disconnect
              </button>
            </div>
          </div>
        ))}
        {username && sites.length > 0 && (
          <div className="stack">
            <label className="check">
              <input type="checkbox" checked={accept} onChange={(e) => consent(e.target.checked)} />
              I have permission to check these public course pages without signing in.
            </label>
            {sites.map((k) => (
              <button
                key={k}
                className="secondary"
                disabled={busy || !accept}
                onClick={() => run('website', { courseId: course.id, key: k, authorized: accept })}
              >
                Connect {linkLabels[k]}
              </button>
            ))}
          </div>
        )}
      </section>
      <Subscription course={course} data={data} />
      <section className="panel stack">
        <h3>Gradescope · Shortcut only</h3>
        <p>
          Direct sync is unavailable. Canvas can report linked work when your school allows it.
          Check Gradescope for other assignments, personal extensions, submission receipts and late
          cutoffs.
        </p>
        <div className="flex gap-3 flex-wrap">
          {course.links?.gradescope && (
            <a
              className="link"
              href={course.links.gradescope}
              target="_blank"
              rel="noreferrer"
              onClick={() => void run('sync', { courseId: course.id })}
            >
              Open Gradescope
            </a>
          )}
          {!course.demo && (
            <button className="secondary" onClick={addGradescope}>
              Add Gradescope assignment
            </button>
          )}
        </div>
      </section>
      {username && !course.demo && <CanvasConnect course={course} />}
      <section className="panel stack">
        <h3>Recent changes</h3>
        {!updates.length && <p className="muted">No deadline changes yet.</p>}
        {updates.slice(0, 12).map((c, i) => {
          const task = data.tasks.find((t) => t.id === c.taskId)!
          return (
            <div key={i}>
              <strong>{task.title}</strong>
              <br />
              {formatDue(c.before)} → {formatDue(c.after)}
              <SourceLinks task={task} />
            </div>
          )
        })}
      </section>
    </div>
  )
}
