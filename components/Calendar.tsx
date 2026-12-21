'use client'

import { useState, useSyncExternalStore, type CSSProperties } from 'react'
import { DateTime } from 'luxon'
import { ChevronDown, ChevronLeft, ChevronRight, CircleCheck, MapPin } from 'lucide-react'
import type { Course, Task } from '../lib/types'
import { clock, compareTasks, dayOf, remaining } from '../lib/time'
import s from './Calendar.module.css'

interface CalendarProps {
  initialDate?: string
  tasks: Task[]
  courses: Course[]
  now: number
  open: (task: Task) => void
}

type View = 'day' | 'week'
const mobile = '(max-width: 767px)'
function onResize(notify: () => void) {
  const media = window.matchMedia(mobile)
  media.addEventListener('change', notify)
  return () => media.removeEventListener('change', notify)
}

function weekLabel(start: DateTime, end: DateTime) {
  const month = start.hasSame(end, 'month')
  const year = start.hasSame(end, 'year')
  return (
    start.toFormat(year ? 'MMM d' : 'MMM d, yyyy') +
    ' – ' +
    end.toFormat(month ? 'd, yyyy' : 'MMM d, yyyy')
  )
}

export default function Calendar({ tasks, courses, now, open, initialDate }: CalendarProps) {
  const compact = useSyncExternalStore(
    onResize,
    () => window.matchMedia(mobile).matches,
    () => false,
  )
  const [override, setOverride] = useState<View | undefined>(initialDate ? 'day' : undefined)
  const [selected, setSelected] = useState<string | undefined>(initialDate)
  const view = override ?? (compact ? 'day' : 'week')
  const daily = view === 'day'
  const today = DateTime.fromMillis(now).toISODate()!
  const date = DateTime.fromISO(selected ?? today, { locale: 'en-US' })
  const monday = date.startOf('week')
  const week = Array.from({ length: 7 }, (_, i) => monday.plus({ days: i }))
  const title = daily ? date.toFormat('ccc, MMM d, yyyy') : weekLabel(monday, week[6])

  function move(step: number) {
    setSelected(date.plus({ days: step * (daily ? 1 : 7) }).toISODate()!)
  }

  const byDate = new Map<string, Task[]>()
  for (const task of tasks) {
    const key = dayOf(task.due)
    if (!byDate.has(key)) byDate.set(key, [])
    byDate.get(key)!.push(task)
  }

  function events(day: DateTime) {
    const items = byDate.get(day.toISODate()!) ?? []
    if (!items.length) return <p className={s.empty}>{daily ? 'No deadlines on this day.' : '—'}</p>
    return items.sort(compareTasks).map((task) => {
      const course = courses.find((c) => c.id === task.courseId)
      const complete = task.done || task.confirmed
      const timed = task.due.includes('T')
      const source = task.demo ? 'Demo' : [...new Set(task.sources.map((item) => item.type))].join(' + ')
      const location = task.location && (/^https?:\/\//i.test(task.location) ? 'Online' : task.location)
      const exam = task.kind === 'Midterm' || task.kind === 'Final' || task.end
      const end =
        task.end &&
        (dayOf(task.end) === dayOf(task.due)
          ? clock(task.end)
          : DateTime.fromISO(task.end).setLocale('en-US').toFormat('MMM d, t ZZZZ'))
      return (
        <button
          key={task.id}
          type="button"
          className={s.event}
          style={{ '--course': course?.color ?? 'var(--muted)' } as CSSProperties}
          onClick={() => open(task)}
        >
          <span className={s.course}>
            {course?.code}
            {source && ' · ' + source}
          </span>
          <strong>{task.title}</strong>
          <span>
            {daily && timed && (exam ? 'Starts ' : 'Due ')}
            {clock(task.due)}
            {end && ' – ' + end}
          </span>
          {location && (
            <span className={s.location}>
              <MapPin size={13} />
              {location}
            </span>
          )}
          {complete ? (
            <span className={s.status}>
              <CircleCheck size={14} />
              {task.confirmed ? 'Submission confirmed by platform' : 'Marked complete by me'}
            </span>
          ) : (
            daily && timed && <span>{remaining(task.due, now)}</span>
          )}
        </button>
      )
    })
  }

  return (
    <section className={s.calendar} aria-label="Schedule">
      <div className={s.toolbar}>
        <div className={s.paging}>
          <button type="button" aria-label={'Previous ' + view} onClick={() => move(-1)}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" onClick={() => setSelected(undefined)}>
            Today
          </button>
          <button type="button" aria-label={'Next ' + view} onClick={() => move(1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <label className={s.jump} title="Jump to date">
          <span aria-live="polite">{title}</span>
          <ChevronDown size={16} />
          <input
            type="date"
            aria-label="Jump to date"
            value={date.toISODate()!}
            onChange={(event) => {
              const value = event.target.value
              if (!value || DateTime.fromISO(value).isValid) setSelected(value || undefined)
            }}
          />
        </label>
        <div className={s.toggle}>
          <button type="button" aria-pressed={daily} onClick={() => setOverride('day')}>
            Day
          </button>
          <button type="button" aria-pressed={!daily} onClick={() => setOverride('week')}>
            Week
          </button>
        </div>
      </div>
      <div className={daily ? s.day : s.week}>
        {week.map((day) => {
          const iso = day.toISODate()!
          return (
            <div key={iso} className={s.column} data-today={today === iso}>
              <button
                type="button"
                className={s.date}
                aria-label={day.toFormat('cccc, MMMM d, yyyy')}
                aria-current={today === iso ? 'date' : undefined}
                aria-pressed={daily && date.hasSame(day, 'day')}
                onClick={() => {
                  setSelected(iso)
                  setOverride('day')
                }}
              >
                <span>{day.toFormat('ccc')}</span>
                <strong>{day.day}</strong>
              </button>
              {!daily && <div className={s.items}>{events(day)}</div>}
            </div>
          )
        })}
      </div>
      {daily && <div className={s.agenda}>{events(date)}</div>}
    </section>
  )
}
