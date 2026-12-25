import { useCloud } from '../lib/cloud'
import { useState } from 'react'
import {
  Bell,
  ChevronRight,
  Database,
  Download,
  FileUp,
  Monitor,
  Pencil,
  Trash2,
} from 'lucide-react'
import type { Course, Data } from '../lib/types'
import type { CourseTab } from '../lib/course'
import Install from './Install'
import { CourseFields, readCourse } from './Shared'
import { sourceStatus } from './CourseDetail'
import Mascot from './Mascot'
import styles from './CourseDetail.module.css'

export function CourseForm({
  data,
  course,
  save,
  remove,
}: {
  data: Data
  course?: Course
  save: (next: Data) => void
  remove: () => void
}) {
  const [error, set] = useState('')
  const connected = useCloud().connections.some((c) => course && c.courses.includes(course.id))
  const used = course && data.tasks.some((t) => t.courseId === course.id)
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        try {
          const item = readCourse(new FormData(e.currentTarget), data.courses, course)
          save({
            ...data,
            started: true,
            courses: course
              ? data.courses.map((c) => (c.id === item.id ? item : c))
              : [...data.courses, item],
          })
        } catch (e) {
          set((e as Error).message)
        }
      }}
    >
      <div className="guide">
        <Mascot activity="welcome" />
        <p>Pick a short course code and a color for your calendar. You can add links later.</p>
      </div>
      <CourseFields course={course} taken={data.courses} full />
      {error && <p role="alert">{error}</p>}
      {connected && <p>Disconnect in Sources before deleting this course.</p>}
      {used && (
        <p className="muted">Move or delete this course’s tasks before deleting the course.</p>
      )}
      <div className="actions">
        {course && (
          <button type="button" className="danger" disabled={used || connected} onClick={remove}>
            <Trash2 />
            Delete course
          </button>
        )}
        <button className="primary">{course ? 'Save changes' : 'Add course'}</button>
      </div>
    </form>
  )
}

export function Courses({
  data,
  hidden,
  edit,
  show,
  detail,
  status,
}: {
  data: Data
  hidden: boolean
  edit: (course: Course) => void
  show: (id: string) => void
  detail: (id: string, tab?: CourseTab) => void
  status: (id: string) => string
}) {
  return (
    <>
      {!data.courses.length && (
        <div className="hero summary">
          <div className="message">
            <h2>Add your first course</h2>
            <p>Keep tasks organized by subject and color.</p>
          </div>
          {!hidden && <Mascot activity="welcome" />}
        </div>
      )}
      <div className="courseGrid">
        {data.courses.map((c) => (
          <div key={c.id} className={`panel course ${styles.card}`}>
            <div className={styles.heading}>
              <h3>
                <i className="dot" style={{ background: c.color }} />
                <button className={styles.title} onClick={() => detail(c.id)}>
                  <span className="sr-only">Open </span>
                  {c.code}
                  {c.demo ? ' · Demo' : ''}
                  {c.name && <span className={styles.name}>{c.name}</span>}
                </button>
              </h3>
              <button className="icon" aria-label={'Edit ' + c.code} onClick={() => edit(c)}>
                <Pencil size={18} />
              </button>
            </div>
            <button className={styles.status} onClick={() => detail(c.id, 'Sources')}>
              {sourceStatus(c, status(c.id))} <ChevronRight size={15} />
            </button>
            <div className={styles.cardActions}>
              <button className="link" onClick={() => show(c.id)}>
                View tasks ({data.tasks.filter((t) => t.courseId === c.id).length})
              </button>
              <button className="link" onClick={() => detail(c.id, 'Syllabus')}>
                <FileUp size={15} /> Upload syllabus
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

const leadOptions = [
  [15, '15 minutes'],
  [60, '1 hour'],
  [180, '3 hours'],
  [1440, '1 day'],
  [4320, '3 days'],
  [10080, '1 week'],
] as const

export function Settings({
  data,
  save,
  demo,
  cloud = false,
  children,
}: {
  data: Data
  save: (next: Data) => void
  demo: () => void
  cloud?: boolean
  children?: React.ReactNode
}) {
  return (
    <div className="settings stack">
      <section className="panel">
        <h3>
          <Monitor />
          Appearance
        </h3>
        <div className="tabs">
          {(['system', 'light', 'dark'] as const).map((theme) => (
            <button
              key={theme}
              aria-pressed={theme === data.theme}
              onClick={() => save({ ...data, theme })}
            >
              {theme}
            </button>
          ))}
        </div>
      </section>
      {children}
      <section className="panel">
        <h3>
          <Bell />
          In-app reminders
        </h3>
        <p>
          Check the bell while Course Canary is open. Reminders update when a deadline changes and
          stop when a task is complete or overdue. Time TBD has no timed reminder.
        </p>
        <fieldset className="grid sm:grid-cols-2 gap-3">
          {leadOptions.map(([min, name]) => (
            <label key={min} className="check">
              <input
                type="checkbox"
                checked={data.leads.includes(min)}
                onChange={(e) =>
                  save({
                    ...data,
                    leads: e.target.checked
                      ? [...data.leads, min]
                      : data.leads.filter((l) => l !== min),
                  })
                }
              />
              {name} before
            </label>
          ))}
        </fieldset>
        {!data.leads.length && <p>Reminders are off.</p>}
      </section>
      <section className="panel">
        <h3>
          <Database />
          {cloud ? 'Account data' : 'Local data'}
        </h3>
        <p>
          {cloud
            ? 'Your signed-in planner syncs across devices. Your local planner stays separate.'
            : 'This local planner stays in this browser. Clearing site data removes its records.'}{' '}
          Times display in your device zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).
        </p>
        <p>
          Calendar files and pasted announcements are snapshots.{' '}
          {cloud
            ? 'Manage connected services in each course’s Sources tab.'
            : 'Demo data is fictional.'}
        </p>
        {!cloud && (
          <button className="secondary" onClick={demo}>
            {data.courses.some((c) => c.demo) ? 'Clear demo' : 'Try demo'}
          </button>
        )}
      </section>
      <section className="panel">
        <h3>
          <Download />
          Install Course Canary
        </h3>
        <Install />
      </section>
    </div>
  )
}
