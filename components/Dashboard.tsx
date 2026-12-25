import { useState, type CSSProperties } from 'react'
import {
  ArrowRight,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  History,
  MapPin,
  SlidersHorizontal,
} from 'lucide-react'
import { DateTime } from 'luxon'
import type { Data, Task, Course } from '../lib/types'
import { compareTasks, dayOf, formatDue, groupOf, remaining } from '../lib/time'
import { webLink } from '../lib/fields'
import { SourceLinks, Status, TaskLink } from './Details'
import Mascot from './Mascot'

interface Props {
  data: Data
  tasks: Task[]
  now: number
  open: (task: Task) => void
  toggle: (task: Task) => void
  filter: React.ReactNode
  today: boolean
  celebrating: boolean
  hidden: boolean
  showDate: (date: string) => void
  changes: () => void
  create: () => void
}

export function Filter({
  courses,
  course,
  set,
}: {
  courses: Course[]
  course: string
  set: (id: string) => void
}) {
  return (
    <label className="filter">
      <SlidersHorizontal size={16} />
      <select aria-label="Filter by course" value={course} onChange={(e) => set(e.target.value)}>
        <option value="">All courses</option>
        {courses.map((c) => (
          <option key={c.id} value={c.id}>
            {c.code}
            {c.demo ? ' · Demo' : ''}
          </option>
        ))}
      </select>
    </label>
  )
}

function Row({
  task: t,
  course,
  open,
  toggle,
  now,
}: Pick<Props, 'open' | 'toggle' | 'now'> & { task: Task; course: Course }) {
  const url = t.sources.find((s) => s.url)?.url
  const submit = t.sources.find((s) => s.submissionUrl)?.submissionUrl
  const done = t.done || t.confirmed
  const meta = t.sources
    .map((s) =>
      s.type === 'Demo'
        ? s.name + ' · Demo'
        : s.type === 'Manual'
          ? s.name
          : s.name + ' · ' + s.type,
    )
    .join(' + ')
  const due = groupOf(t.due, now)
  return (
    <article
      className={'row ' + (done ? 'done' : '')}
      style={{ '--color': course.color } as CSSProperties}
    >
      <Status done={t.done} title={t.title} onClick={() => toggle(t)} />
      <button className="taskBody" onClick={() => open(t)}>
        <span className="tagline">
          <b>{course.code}</b>
          {meta}
        </span>
        <strong>{t.title}</strong>
        <span className="meta">
          <Clock3 size={14} />
          {formatDue(t.due)}
        </span>
        {t.location && (
          <span className="meta">
            <MapPin size={14} />
            {webLink(t.location) ? 'Online' : t.location}
          </span>
        )}
        {done && (
          <span className="meta">
            {t.confirmed ? 'Submission confirmed by platform' : 'Marked complete by me'}
          </span>
        )}
      </button>
      <div className="links">
        {!done && !t.cancelled && t.due.length > 10 && (
          <span className={'left ' + due}>{remaining(t.due, now)}</span>
        )}
        {submit && webLink(submit) && (
          <TaskLink url={submit} courseId={t.courseId}>
            Go to submission
          </TaskLink>
        )}
        {url && webLink(url) ? (
          <TaskLink url={url} courseId={t.courseId}>
            View source
          </TaskLink>
        ) : (
          <button className="link" onClick={() => open(t)}>
            View source <ChevronRight size={14} />
          </button>
        )}
      </div>
    </article>
  )
}

function MiniMonth({
  data,
  tasks,
  now,
  showDate,
}: Pick<Props, 'data' | 'tasks' | 'now' | 'showDate'>) {
  const [offset, set] = useState(0)
  const today = DateTime.fromMillis(now).setLocale('en-US')
  const first = today.startOf('month').plus({ months: offset })
  const start = first.startOf('week')
  const rows = Math.ceil((first.weekday - 1 + first.daysInMonth!) / 7)
  const dots = new Map<string, Set<string>>()
  for (const task of tasks) {
    if (task.cancelled || task.done || task.confirmed) continue
    const key = dayOf(task.due)
    if (!dots.has(key)) dots.set(key, new Set())
    dots.get(key)!.add(data.courses.find((c) => c.id === task.courseId)!.color)
  }
  return (
    <section className="panel month">
      <div className="flex items-center">
        <h3 className="mr-auto">{first.toFormat('MMMM yyyy')}</h3>
        <button className="icon" aria-label="Previous month" onClick={() => set(offset - 1)}>
          <ChevronLeft />
        </button>
        <button className="icon" aria-label="Next month" onClick={() => set(offset + 1)}>
          <ChevronRight />
        </button>
      </div>
      <div className="grid grid-cols-7">
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => (
          <b key={i}>{day}</b>
        ))}
        {Array.from({ length: rows * 7 }, (_, i) => {
          const d = start.plus({ days: i })
          const day = d.toISODate()!
          return (
            <button
              key={day}
              aria-label={d.toFormat('MMMM d, yyyy')}
              onClick={() => showDate(day)}
              className={d.month !== first.month ? 'outside' : ''}
              aria-current={d.hasSame(today, 'day') ? 'date' : undefined}
            >
              <span>{d.day}</span>
              <div>
                {[...(dots.get(day) ?? [])].slice(0, 3).map((color) => (
                  <i key={color} style={{ background: color }} />
                ))}
              </div>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function Changes({
  data,
  open,
  compact = false,
}: {
  data: Data
  open: () => void
  compact?: boolean
}) {
  const list = compact ? data.changes.slice(0, 2) : data.changes
  return (
    <section className={compact ? 'panel changes' : 'changes'}>
      <h3>
        <History size={19} /> Recent changes
      </h3>
      {!list.length && <p className="muted mt-2">No deadline changes yet.</p>}
      {list.map((change, i) => {
        const task = data.tasks.find((t) => t.id === change.taskId)!
        const body = (
          <>
            <strong>
              {task.title} {task.demo && '· Demo'}
            </strong>
            <span>From {formatDue(change.before)}</span>
            <span>To {formatDue(change.after)}</span>
          </>
        )
        return compact ? (
          <button key={i} onClick={open}>
            {body}
          </button>
        ) : (
          <div key={i}>
            {body}
            <SourceLinks task={task} />
          </div>
        )
      })}
      {compact && list.length > 0 && (
        <button className="link" onClick={open}>
          View updates <ArrowRight size={15} />
        </button>
      )}
    </section>
  )
}

export default function Dashboard(p: Props) {
  const { data, tasks, now, filter, today, hidden, celebrating } = p
  const open = tasks
    .filter((t) => !t.cancelled && !!t.due && !t.done && !t.confirmed)
    .sort(compareTasks)
  const next = open.find((t) => groupOf(t.due, now) !== 'Overdue')
  const count = open.filter((t) => groupOf(t.due, now) === 'Today').length
  const title = celebrating
    ? 'You checked off today’s last task!'
    : count
      ? count + (count === 1 ? ' task' : ' tasks') + ' due today'
      : 'Nothing else due today'
  const groups = new Map<string, Task[]>()
  for (const item of [...tasks].sort(compareTasks)) {
    const name = item.cancelled
      ? 'Cancelled'
      : item.done || item.confirmed
        ? 'Completed'
        : groupOf(item.due, now)
    if (today && ['Later', 'Cancelled'].includes(name)) continue
    if (!groups.has(name)) groups.set(name, [])
    groups.get(name)!.push(item)
  }
  return (
    <>
      {today && (
        <div className="hero summary">
          <div className="message" aria-live="polite">
            <h2>{title}</h2>
            {next ? (
              <p>
                Up next:{' '}
                <b>
                  {data.courses.find((c) => c.id === next.courseId)?.code} · {next.title}
                </b>
                <br />
                {formatDue(next.due)}
              </p>
            ) : (
              <p>
                {open.length
                  ? 'Check the overdue section below.'
                  : 'No upcoming deadlines on your schedule.'}
              </p>
            )}
          </div>
          {!hidden && <Mascot activity={celebrating ? 'complete' : 'daily'} />}
        </div>
      )}
      {today && data.changes.length > 0 && (
        <button onClick={p.changes} className="mobileUpdate">
          <History size={16} />
          <span>
            <b>Rescheduled · </b>
            {data.tasks.find((t) => t.id === data.changes[0].taskId)?.title} to{' '}
            {formatDue(data.changes[0].after)}
          </span>
          <ChevronRight size={16} />
        </button>
      )}
      <div className={today ? 'dashboard' : ''}>
        <div>
          <div className="bar">
            <h2>{today ? 'Deadlines' : 'All tasks'}</h2>
            {filter}
          </div>
          {groups.size === 0 && (
            <div className="panel empty">
              <CalendarCheck2 />
              <h3>{today ? 'No deadlines in the next seven days' : 'No tasks here yet'}</h3>
              <button className="secondary" onClick={p.create}>
                Add a task
              </button>
            </div>
          )}
          {[
            'Overdue',
            'Today',
            'Tomorrow',
            'Upcoming',
            'Later',
            'Undated',
            'Completed',
            'Cancelled',
          ].map((name) => {
            const group = groups.get(name)
            if (!group) return null
            return (
              <section key={name} className="group">
                <h3 className={name === 'Overdue' ? 'urgent' : ''}>
                  {name}
                  <span>{group.length}</span>
                </h3>
                <div className="panel">
                  {group.map((t) => (
                    <Row
                      key={t.id}
                      task={t}
                      course={data.courses.find((c) => c.id === t.courseId)!}
                      toggle={p.toggle}
                      open={p.open}
                      now={now}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
        {today && (
          <aside className="rail">
            <MiniMonth {...p} />
            <Changes data={data} open={p.changes} compact />
          </aside>
        )}
      </div>
    </>
  )
}
