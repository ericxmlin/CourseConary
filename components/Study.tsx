import { useEffect, useMemo, useState } from 'react'
import { DateTime } from 'luxon'
import { BookOpen, ChevronDown, Plus, X } from 'lucide-react'
import type { Course, Data, Task } from '../lib/types'
import {
  initialStudy,
  studySchedule,
  studySchema,
  type Session,
  type StudyPlan,
} from '../lib/study'
import { useCloud } from '../lib/cloud'
import { useAI } from './AISettings'
import Mascot from './Mascot'

type Props = { course: Course; data: Data; save: (d: Data) => void; hidden: boolean }
const days = [
  'Every day',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]
const reasons = ['Class', 'Sleep', 'Other'] as const

function Hours({
  plan,
  change,
  mode,
}: {
  plan: StudyPlan
  change: (p: StudyPlan) => void
  mode: 'free' | 'busy'
}) {
  const available = mode === 'free'
  const ranges = plan[mode]
  const label = available ? 'Available' : 'Busy'
  return (
    <fieldset>
      <legend>{available ? 'When can you study?' : 'Classes, sleep and other commitments'}</legend>
      <div className="grid gap-3">
        {ranges.map((row, i) => {
          const edit = (values: Partial<typeof row>) =>
            change({ ...plan, [mode]: ranges.map((v, j) => (i === j ? { ...v, ...values } : v)) })
          return (
            <div className="grid grid-cols-2 sm:flex sm:items-end gap-2 items-end" key={i}>
              <label className="sm:flex-1">
                Day
                <select
                  aria-label={label + ' day ' + (i + 1)}
                  value={row.weekday}
                  onChange={(e) => edit({ weekday: Number(e.target.value) })}
                >
                  {days.map((d, w) => (
                    <option key={d} value={w}>
                      {d}
                    </option>
                  ))}
                </select>
              </label>
              {'reason' in row && (
                <label className="sm:flex-1">
                  Type
                  <select
                    value={row.reason}
                    onChange={(e) => edit({ reason: e.target.value as typeof row.reason })}
                  >
                    {reasons.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
              )}
              {(['start', 'end'] as const).map((k) => (
                <label key={k} className="sm:flex-1">
                  {k === 'start' ? 'From' : 'Until'}
                  <input
                    type="time"
                    aria-label={label + ' ' + k + ' ' + (i + 1)}
                    value={row[k]}
                    required
                    onChange={(e) => edit({ [k]: e.target.value })}
                  />
                </label>
              ))}
              {(!available || ranges.length > 1) && (
                <button
                  type="button"
                  className="icon"
                  aria-label={'Remove ' + label.toLowerCase() + ' time ' + (i + 1)}
                  onClick={() => change({ ...plan, [mode]: ranges.filter((_, j) => j !== i) })}
                >
                  <X size={16} />
                </button>
              )}
            </div>
          )
        })}
        <button
          type="button"
          className="link justify-self-start"
          disabled={ranges.length >= (available ? 20 : 40)}
          onClick={() =>
            change({
              ...plan,
              [mode]: [
                ...ranges,
                available
                  ? { weekday: 1, start: '16:00', end: '17:00' }
                  : { reason: 'Class', weekday: 1, start: '09:00', end: '10:00' },
              ],
            })
          }
        >
          <Plus size={16} /> {available ? 'Add available time' : 'Block time'}
        </button>
      </div>
    </fieldset>
  )
}

function Assistance({ tasks, plan }: { tasks: Task[]; plan: StudyPlan }) {
  const ai = useAI()
  const { call } = useCloud()
  const [id, select] = useState('')
  const [text, write] = useState('')
  const [approval, confirm] = useState('')
  const [busy, wait] = useState(false)
  const [answer, respond] = useState('')
  const [error, fail] = useState('')
  const ready = ai.ready && !!tasks.find((t) => t.id === id) && !busy
  const approved = !!approval && approval === ai.label
  return (
    <details>
      <summary>Break a task into steps</summary>
      <div className="inset mt-3">
        <p>
          Read the requirements first. Try one example, finish the main work, then reserve time to
          check it and submit.
        </p>
        {!ai.ready ? (
          <p className="muted">
            For an optional AI breakdown, connect a model in Settings → AI Settings.
          </p>
        ) : (
          <form
            className="stack mt-3"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!approved || !ready || !text.trim()) return
              respond('')
              fail('')
              wait(true)
              confirm('')
              try {
                const result = await call<{ answer: string }>('study', {
                  text,
                  provider: ai.provider,
                  model: ai.model,
                  confirm: true,
                })
                respond(result.answer)
              } catch (e) {
                fail((e as Error).message)
              } finally {
                wait(false)
              }
            }}
          >
            <label>
              Choose a task
              <select
                disabled={busy}
                value={id}
                onChange={(e) => {
                  const current = tasks.find((t) => t.id === e.target.value)
                  select(e.target.value)
                  respond('')
                  fail('')
                  confirm('')
                  const minutes = current && plan.minutes[current.id]
                  write(
                    current
                      ? current.title.replace(/https?:\/\/\S+|\S+@\S+/gi, '[removed]') +
                          (minutes ? ' · ' + minutes + ' minutes' : '')
                      : '',
                  )
                }}
              >
                <option value="">Select a task</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
            {id && (
              <>
                <label>
                  Text to send to {ai.label}
                  <textarea
                    required
                    disabled={busy}
                    maxLength={1500}
                    rows={3}
                    value={text}
                    onChange={(e) => {
                      write(e.target.value)
                      respond('')
                      confirm('')
                    }}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={approved}
                    disabled={busy}
                    onChange={(e) => confirm(e.target.checked ? ai.label : '')}
                  />
                  I agree to send only this text to {ai.label}. My provider may charge me.
                </label>
                <button
                  className="secondary justify-self-start"
                  disabled={!ready || !approved || !text.trim()}
                >
                  {busy ? 'Requesting steps…' : 'Request AI steps'}
                </button>
              </>
            )}
            {error && <p role="alert">{error}</p>}
            {answer && (
              <div role="status">
                <strong>Suggested steps</strong>
                <p className="whitespace-pre-wrap">{answer}</p>
              </div>
            )}
          </form>
        )}
      </div>
    </details>
  )
}

function Plan({ course, data, save, hidden }: Props) {
  const [draft, change] = useState(() => course.study ?? initialStudy())
  const [error, fail] = useState('')
  const [now, refresh] = useState(() => Date.now())
  const [done, celebrate] = useState(false)
  useEffect(() => {
    if (done) {
      const timer = setTimeout(() => celebrate(false), 2500)
      return () => clearTimeout(timer)
    }
  }, [done])
  const plan = course.study ?? initialStudy()
  const zone = course.zone || DateTime.local().zoneName
  const tasks = data.tasks.filter(
    (t) => t.courseId === course.id && !t.done && !t.confirmed && !t.cancelled,
  )
  const title = (id: string) => data.tasks.find((t) => t.id === id)?.title || 'Previous task'
  const { sessions, shortfalls } = useMemo(
    () => studySchedule(data, course.id, now),
    [data, course.id, now],
  )
  const missing = shortfalls.reduce((n, s) => n + (s.reason === 'short' ? s.minutes : 0), 0)
  const clock = (time: number, pattern: string) =>
    DateTime.fromMillis(time, { zone, locale: 'en-US' }).toFormat(pattern)
  function commit(next: StudyPlan) {
    const result = studySchema.safeParse(next)
    if (!result.success) {
      fail(
        'Check the hours. Available time must start and end on the same day. Blocked time may cross midnight.',
      )
      return
    }
    fail('')
    save({
      ...data,
      courses: data.courses.map((c) => (c.id === course.id ? { ...c, study: result.data } : c)),
    })
  }
  function mark({ start, end, taskId }: Session, status: 'lock' | 'unlock' | 'complete') {
    const fixed = plan.fixed.filter((b) => b.start !== start || b.taskId !== taskId)
    if (status !== 'unlock') fixed.push({ start, end, taskId, completed: status === 'complete' })
    commit({ ...plan, fixed })
    if (status === 'complete') celebrate(true)
  }
  return (
    <div className="stack mt-4">
      <div className="guide">
        {!hidden && <Mascot activity={done ? 'complete' : 'focus'} />}
        <p role="status">
          {done
            ? 'Study session complete. Your task stays open until you check it off.'
            : 'Plan the next 14 days in ' +
              zone +
              '. Work with the earliest deadlines comes first.'}
        </p>
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          const minutes = Object.fromEntries(
            tasks.map((t) => [t.id, Number(form.get('work-' + t.id))]).filter(([, n]) => n),
          )
          commit({ ...draft, minutes, fixed: plan.fixed })
          refresh(() => Date.now())
        }}
      >
        <details open={!course.study} className="inset">
          <summary>Availability and breaks</summary>
          <div className="stack mt-4">
            <Hours plan={draft} change={change} mode="free" />
            <Hours plan={draft} change={change} mode="busy" />
            <div className="fields">
              <label>
                Focus minutes
                <input
                  type="number"
                  required
                  min={10}
                  max={180}
                  value={draft.focus || ''}
                  onChange={(e) => change({ ...draft, focus: Number(e.target.value) })}
                />
              </label>
              <label>
                Break minutes
                <input
                  type="number"
                  required
                  min={0}
                  max={60}
                  value={draft.pause}
                  onChange={(e) => change({ ...draft, pause: Number(e.target.value) })}
                />
              </label>
            </div>
            <p className="muted">
              Exam times are reserved automatically. Without an end time, the rest of the exam day
              stays free. For a date without a time, finish the day before.
            </p>
          </div>
        </details>
        <fieldset>
          <legend>Estimated minutes per task</legend>
          <p className="muted">
            {tasks.length
              ? 'Include completed study time. Leave a field blank to skip that task.'
              : 'Add a task or exam to schedule study time.'}
          </p>
          <div className="grid gap-2 mt-3">
            {tasks.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3">
                <label htmlFor={'work-' + t.id} className="break-words min-w-0">
                  {t.title}
                </label>
                <div className="w-24 shrink-0">
                  <input
                    id={'work-' + t.id}
                    type="number"
                    min={1}
                    max={6000}
                    name={'work-' + t.id}
                    defaultValue={plan.minutes[t.id]}
                    aria-label={'Minutes for ' + t.title}
                    placeholder="min"
                  />
                </div>
              </div>
            ))}
          </div>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <button className="primary justify-self-start">Confirm and plan</button>
      </form>
      {course.study && (
        <section className="stack" aria-label="Study sessions">
          <h3>Study sessions</h3>
          <div role="status" className="inset">
            {missing > 0 && (
              <p>
                <strong>{missing} minutes short.</strong> Start with the earliest deadline. Add time
                before it or ask about an extension.
              </p>
            )}
            {shortfalls.map((s) => (
              <p key={s.taskId}>
                {title(s.taskId)} · {s.minutes} minutes{' '}
                {s.reason === 'missing'
                  ? 'need a confirmed deadline.'
                  : s.reason === 'later'
                    ? 'remain beyond this plan.'
                    : 'could not fit.'}
              </p>
            ))}
            {!shortfalls.length && (
              <p>
                {sessions.length
                  ? 'Only unlocked sessions move when deadlines change.'
                  : 'Confirm a time estimate to schedule your work.'}
              </p>
            )}
          </div>
          {sessions.map((b) => (
            <div
              key={b.start + '-' + b.taskId}
              className="flex flex-wrap gap-3 items-center justify-between"
            >
              <div>
                <p>
                  <strong>{title(b.taskId)}</strong> · {Math.round((b.end - b.start) / 60000)} min
                </p>
                <p className="muted">
                  {clock(b.start, 'ccc, LLL d · h:mm a')} – {clock(b.end, 'h:mm a ZZZZ')}
                </p>
                {b.conflict && (
                  <p role="alert">This locked time no longer fits. Unlock it to replan.</p>
                )}
              </div>
              {b.completed ? (
                <strong>Completed</strong>
              ) : (
                <div className="flex gap-4 items-center">
                  <button className="link" onClick={() => mark(b, b.locked ? 'unlock' : 'lock')}>
                    {b.locked ? 'Unlock' : 'Lock'}
                  </button>
                  <button className="secondary" onClick={() => mark(b, 'complete')}>
                    Complete
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      {!!tasks.length && <Assistance tasks={tasks} plan={plan} />}
    </div>
  )
}

export default function Study(props: Props) {
  const [expanded, show] = useState(false)
  return (
    <section className="panel mt-4" aria-label="Study plan">
      <button
        className="w-full flex justify-between gap-2 items-center"
        aria-expanded={expanded}
        onClick={() => show(!expanded)}
      >
        <span className="inline-flex items-center gap-2 font-bold">
          <BookOpen size={18} /> Study plan
        </span>
        <ChevronDown size={18} className={expanded ? 'rotate-180' : ''} />
      </button>
      {expanded && <Plan key={props.course.id} {...props} />}
    </section>
  )
}
