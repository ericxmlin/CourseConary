import { useCloud } from '../lib/cloud'
import { gradescopeLink } from '../lib/course'
import { Check, ExternalLink, Pencil, Trash2, MapPin } from 'lucide-react'
import type { Data, Task } from '../lib/types'
import { webLink } from '../lib/fields'
import { formatDue, remaining } from '../lib/time'

export function TaskLink({
  url,
  courseId,
  children,
}: {
  url: string
  courseId: string
  children: React.ReactNode
}) {
  const { refresh } = useCloud()
  if (!webLink(url)) return null
  return (
    <a
      className="link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => refresh(courseId)}
      onAuxClick={(event) => {
        if (event.button === 1) refresh(courseId)
      }}
    >
      {children}
      <ExternalLink size={14} />
    </a>
  )
}

export function SourceLinks({ task }: { task: Task }) {
  const links = new Map<string, string>()
  for (const source of task.sources)
    if (source.url && webLink(source.url)) links.set(source.url, source.name)
  if (!links.size) return null
  return (
    <span className="flex flex-wrap gap-x-4">
      {[...links].map(([url, name]) => (
        <TaskLink key={url} url={url} courseId={task.courseId}>
          View source · {name}
        </TaskLink>
      ))}
    </span>
  )
}

export default function Details({
  data,
  task: t,
  now,
  edit,
  remove,
  toggle,
}: {
  data: Data
  task: Task
  now: number
  edit: () => void
  remove: () => void
  toggle: () => void
}) {
  const course = data.courses.find((c) => c.id === t.courseId)!
  const history = data.changes.filter((c) => c.taskId === t.id)
  return (
    <div className="stack details">
      <div>
        <b style={{ borderLeft: '4px solid ' + course.color, paddingLeft: 8 }}>
          {course.code} · {t.kind}
          {t.demo && ' · Demo'}
        </b>
        <h2 className="mt-2">{t.title}</h2>
        {t.cancelled && <p>Cancelled by source · Reminders stopped</p>}
      </div>
      <div className="inset">
        <p>
          <strong>{t.end || ['Midterm', 'Final'].includes(t.kind) ? 'Starts' : 'Due'}</strong>{' '}
          {formatDue(t.due)}
        </p>
        {t.end && (
          <p>
            <strong>Ends</strong> {formatDue(t.end)}
          </p>
        )}
        {t.late && (
          <p>
            <strong>Late cutoff</strong> {formatDue(t.late)}
          </p>
        )}
        {t.location && (
          <p>
            <MapPin size={16} />{' '}
            {webLink(t.location) ? (
              <TaskLink url={t.location} courseId={t.courseId}>
                Join meeting
              </TaskLink>
            ) : (
              t.location
            )}
          </p>
        )}
        {!t.done && !t.confirmed && t.due.length > 10 && <p>{remaining(t.due, now)}</p>}
      </div>
      <div>
        <label className="check">
          <input type="checkbox" checked={t.done} onChange={toggle} />
          Marked complete by me
        </label>
        <p className="muted">
          {t.confirmed
            ? 'Submission confirmed by platform'
            : 'Submission not confirmed by platform'}
        </p>
      </div>
      {t.notes && (
        <section>
          <h3>Personal notes</h3>
          <p className="whitespace-pre-wrap">{t.notes}</p>
        </section>
      )}
      <section>
        <h3>Sources</h3>
        {t.sources.map((s, i) => (
          <div className="source" key={i}>
            <strong>
              {s.name}
              {s.name !== s.type && ' · ' + s.type}
            </strong>
            {s.originalTime && (
              <p>
                Original: {s.originalTime} {s.zone}
              </p>
            )}
            {s.personal && <p>Canvas deadline for your enrollment</p>}
            {gradescopeLink(s.submissionUrl) && (
              <p className="muted">
                Gradescope submission shortcut ·{' '}
                {s.type === 'Canvas'
                  ? 'Schedule from Canvas'
                  : 'Check the original deadline and late policy'}
                .
              </p>
            )}
            {s.passage && <blockquote>{s.passage}</blockquote>}
            <div className="flex flex-wrap gap-x-4">
              {s.url && (
                <TaskLink url={s.url} courseId={t.courseId}>
                  View source
                </TaskLink>
              )}
              {s.submissionUrl && (
                <TaskLink url={s.submissionUrl} courseId={t.courseId}>
                  Go to submission
                </TaskLink>
              )}
            </div>
          </div>
        ))}
      </section>
      {!!history.length && (
        <section>
          <h3>Schedule changes</h3>
          {history.map((c, i) => (
            <p key={i}>
              {formatDue(c.before)} → {formatDue(c.after)}
            </p>
          ))}
        </section>
      )}
      <div className="actions">
        <button className="danger" onClick={remove}>
          <Trash2 />
          Delete
        </button>
        <button className="primary" onClick={edit}>
          <Pencil />
          Edit task
        </button>
      </div>
    </div>
  )
}

export function Status({
  done,
  onClick,
  title,
}: {
  done: boolean
  onClick: () => void
  title: string
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-label={'Marked complete by me: ' + title}
      title="Marked complete by me"
      aria-checked={done}
      onClick={onClick}
      className="tick"
    >
      {done && <Check size={16} strokeWidth={3} />}
    </button>
  )
}
