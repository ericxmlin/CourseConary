'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Bell,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  GraduationCap,
  Plus,
  Settings as Gear,
  Sun,
  Upload,
} from 'lucide-react'
import { DateTime } from 'luxon'
import { connect } from '../lib/storage'
import { withDemo, withoutDemo } from '../lib/demo'
import DemoGuide from '../components/DemoGuide'
import { formatDue, reminders, groupOf, reminderLead } from '../lib/time'
import type { Data, Task } from '../lib/types'
import { RegisterWorker } from '../components/Install'
import Dashboard, { Changes, Filter } from '../components/Dashboard'
import Welcome, { Brand } from '../components/Welcome'
import { CourseForm, Courses, Settings } from '../components/Management'
import { Modal } from '../components/Shared'
import Calendar from '../components/Calendar'
import Details from '../components/Details'
import ImportFlow from '../components/ImportFlow'
import Mascot from '../components/Mascot'
import Editor from '../components/Editor'

const nav = {
  Today: Sun,
  Assignments: CheckSquare,
  Calendar: CalendarDays,
  Courses: GraduationCap,
  Settings: Gear,
}
type Screen = keyof typeof nav
type Popup =
  | 'Import'
  | 'Add task'
  | 'Edit task'
  | 'Add course'
  | 'Edit course'
  | 'Task details'
  | 'Reminders'
  | 'Delete task'
  | 'Delete course'
  | 'Clear demo'
  | 'Reset demo'
  | 'Quick tour'

export default function Home() {
  const [state, set] = useState<Awaited<ReturnType<typeof connect>>>()
  const [error, fail] = useState('')
  useEffect(() => {
    let live = true
    const connection = connect()
    connection
      .then((db) => {
        if (live) set(db)
      })
      .catch(() => fail('Storage unavailable. Allow site data and reload to start your planner.'))
    return () => {
      live = false
      connection.then((db) => db.close()).catch(() => {})
    }
  }, [])
  return (
    <>
      <RegisterWorker />
      {state ? (
        <Planner initial={state.data} persist={state.save} />
      ) : (
        <div className="loading">
          <Brand />
          <p>{error || 'Opening your planner…'}</p>
        </div>
      )}
    </>
  )
}

function Planner({ initial, persist }: { initial: Data; persist: (data: Data) => Promise<void> }) {
  const [data, setData] = useState(initial)
  const [now, setNow] = useState(() => Date.now())
  const [page, setPage] = useState<Screen>('Today')
  const [popup, modal] = useState<Popup>()
  const [course, filter] = useState('')
  const [agenda, jump] = useState<{ date?: string; revision: number }>({ revision: 0 })
  const [id, select] = useState('')
  const [error, fail] = useState('')
  const [celebrating, celebrate] = useState(false)
  const [seen, read] = useState<string[]>([])
  const writes = useRef(Promise.resolve())
  const committed = useRef(initial)
  const task = data.tasks.find((t) => t.id === id)
  const chosen = data.courses.find((c) => c.id === id)
  const tasks = data.tasks.filter((t) => !course || t.courseId === course)
  const hasDemo = data.courses.some((c) => c.demo)
  const welcome = !data.started && page === 'Today'
  const alerts = reminders(data.tasks, data.leads, now)
  const keys = alerts.map((t) => [t.id, t.due, reminderLead(t, data.leads, now)].join('/'))
  if (data.changes[0]) keys.push(data.changes[0].at)
  const unread = keys.some((k) => !seen.includes(k))
  const hidden =
    !!popup && ['Import', 'Reminders', 'Add course', 'Edit course', 'Quick tour'].includes(popup)
  const selector = <Filter course={course} courses={data.courses} set={filter} />

  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, 15000)
    window.addEventListener('focus', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [])
  useEffect(() => {
    if (!celebrating) return
    const end = setTimeout(() => celebrate(false), 2800)
    return () => clearTimeout(end)
  }, [celebrating])

  function navigate(screen: Screen, courseId = '', day?: string) {
    jump((previous) => ({ date: day, revision: previous.revision + 1 }))
    filter(courseId)
    setPage(screen)
    celebrate(false)
    window.scrollTo(0, 0)
  }
  async function save(next: Data, after?: () => void) {
    // Update controlled inputs immediately and serialize disk writes.
    if (error) {
      close()
      window.scrollTo(0, 0)
      return
    }
    setData(next)
    writes.current = writes.current.then(() => persist(next))
    try {
      await writes.current
      committed.current = next
      setNow(Date.now())
      after?.()
    } catch (e) {
      setData(committed.current)
      modal(undefined)
      window.scrollTo(0, 0)
      fail(
        e instanceof Error && e.message.includes('another tab')
          ? e.message
          : 'Unable to save. Check available browser storage before trying again.',
      )
    }
  }
  function close() {
    modal(undefined)
  }
  function finish(next: Data) {
    const importing = popup === 'Import'
    save(next, () => {
      close()
      if (
        (importing || popup === 'Add task' || popup === 'Edit task') &&
        next.tasks.some((t) => groupOf(t.due, now) === 'Later' && !data.tasks.includes(t))
      )
        navigate('Assignments')
      else if (importing) navigate('Today')
      else if (
        course &&
        (!next.courses.some((c) => c.id === course) || popup === 'Add task' || popup === 'Edit task')
      )
        filter('')
    })
  }
  function toggle(t: Task) {
    const last =
      !t.done &&
      !t.confirmed &&
      groupOf(t.due, now) === 'Today' &&
      !data.tasks.some(
        (o) => o.id !== t.id && !o.done && !o.confirmed && groupOf(o.due, now) === 'Today',
      )
    save(
      { ...data, tasks: data.tasks.map((o) => (o.id === t.id ? { ...o, done: !o.done } : o)) },
      () => {
        if (last) close()
        celebrate(last)
      },
    )
  }
  function demoAction() {
    if (hasDemo) return modal('Clear demo')
    updateDemo(true)
  }
  function updateDemo(enabled: boolean) {
    save(enabled ? withDemo(data, Date.now()) : withoutDemo(data), () => {
      close()
      navigate('Today')
    })
  }
  function open(t: Task) {
    select(t.id)
    modal('Task details')
  }
  function showAlerts() {
    celebrate(false)
    read(keys)
    modal('Reminders')
  }
  function create() {
    select('')
    modal('Add task')
  }
  function addCourse() {
    select('')
    modal('Add course')
  }
  function importFile() {
    modal('Import')
  }
  function navButton(key: Screen) {
    const Icon = nav[key]
    return (
      <button key={key} aria-current={page === key ? 'page' : undefined} onClick={() => navigate(key)}>
        <Icon />
        {key}
      </button>
    )
  }

  return (
    <div className="shell" data-theme={data.theme}>
      <nav className="sidebar" aria-label="Planner">
        <Brand />
        {navButton('Today')}
        {navButton('Assignments')}
        {navButton('Calendar')}
        {navButton('Courses')}
        <button className="importNav" onClick={importFile}>
          <Upload />
          Import
        </button>
        <div className="sideCourses">
          <div>
            My courses
            <button className="icon" aria-label="New course" onClick={addCourse}>
              <Plus size={17} />
            </button>
          </div>
          {data.courses.map((c) => (
            <button key={c.id} onClick={() => navigate('Assignments', c.id)}>
              <i className="dot" style={{ background: c.color }} />
              <span>{c.code}</span>
              {c.demo && <small>Demo</small>}
            </button>
          ))}
          {!data.courses.length && (
            <button onClick={addCourse}>
              <Plus size={17} />
              Add course
            </button>
          )}
        </div>
        {navButton('Settings')}
      </nav>
      <main>
        <div className="mobileBrand">
          <Brand />
          <button className="secondary" onClick={importFile}>
            <Upload />
            Import
          </button>
        </div>
        <header>
          <div>
            <h1>{page}</h1>
            {page === 'Today' && (
              <p>{DateTime.fromMillis(now).setLocale('en-US').toFormat('cccc, MMMM d')}</p>
            )}
          </div>
          <span id="reminder-status" role="status" className="sr-only">
            {unread ? 'New deadline updates' : ''}
          </span>
          <button
            className="icon bell"
            aria-label="Reminders"
            aria-describedby="reminder-status"
            onClick={showAlerts}
          >
            <Bell />
            {unread && <i />}
          </button>
          {page !== 'Settings' && (
            <button className="primary" onClick={page === 'Courses' ? addCourse : create}>
              <Plus />
              {page === 'Courses' ? 'Add course' : 'Add task'}
            </button>
          )}
        </header>
        {error && (
          <p role="alert" className="mb-4">
            {error}{' '}
            <button className="link" onClick={() => location.reload()}>
              Reload
            </button>
          </p>
        )}
        {hasDemo && (
          <div className="demoBar">
            <b>Demo data</b>
            <button onClick={() => modal('Quick tour')}>Quick tour</button>
            <button onClick={() => modal('Reset demo')}>Reset demo</button>
            <button onClick={demoAction}>Clear demo</button>
          </div>
        )}
        {welcome ? (
          <Welcome {...{ importFile, create, hidden }} demo={demoAction} />
        ) : (
          (page === 'Today' || page === 'Assignments') && (
            <Dashboard
              {...{ data, tasks, now, toggle, open, celebrating, hidden, create }}
              today={page === 'Today'}
              filter={selector}
              changes={showAlerts}
              showDate={(day) => navigate('Calendar', course, day)}
            />
          )
        )}
        {page === 'Calendar' && (
          <>
            <div className="bar calendarBar">
              <span style={{ visibility: hidden ? 'hidden' : 'visible' }}>
                <Mascot activity={celebrating ? 'complete' : 'daily'} />
              </span>
              <h3>Schedule</h3>
              {selector}
            </div>
            <Calendar
              key={agenda.revision}
              {...{ tasks, now, open }}
              courses={data.courses}
              initialDate={agenda.date}
            />
          </>
        )}
        {page === 'Courses' && (
          <Courses
            {...{ data, hidden }}
            edit={(c) => {
              select(c.id)
              modal('Edit course')
            }}
            show={(id) => navigate('Assignments', id)}
          />
        )}
        {page === 'Settings' && <Settings data={data} save={save} demo={demoAction} />}
      </main>
      {celebrating && page !== 'Today' && !hidden && (
        <div role="status" className="guide toast">
          {page !== 'Calendar' && <Mascot activity="complete" />}You checked off today’s last task!
        </div>
      )}
      {popup && (
        <Modal title={popup} close={close} key={popup}>
          {popup === 'Import' && <ImportFlow data={data} save={finish} close={close} />}
          {(popup === 'Add task' || popup === 'Edit task') && (
            <Editor task={task} data={data} defaultCourse={course} save={finish} cancel={close} />
          )}
          {(popup === 'Add course' || popup === 'Edit course') && (
            <CourseForm
              data={data}
              course={chosen}
              save={finish}
              remove={() => modal('Delete course')}
            />
          )}
          {popup === 'Task details' && task && (
            <Details
              {...{ data, task, now }}
              edit={() => modal('Edit task')}
              remove={() => modal('Delete task')}
              toggle={() => toggle(task)}
            />
          )}
          {popup === 'Delete task' && task && (
            <div className="stack">
              <p>Delete “{task.title}” and its schedule history?</p>
              <div className="actions">
                <button className="secondary" onClick={close}>
                  Cancel
                </button>
                <button
                  className="danger"
                  onClick={() =>
                    finish({
                      ...data,
                      tasks: data.tasks.filter((t) => t.id !== id),
                      changes: data.changes.filter((c) => c.taskId !== id),
                    })
                  }
                >
                  Delete task
                </button>
              </div>
            </div>
          )}
          {popup === 'Delete course' && chosen && (
            <div className="stack">
              <p>Delete {chosen.code}?</p>
              <div className="actions">
                <button className="secondary" onClick={close}>
                  Cancel
                </button>
                <button
                  className="danger"
                  onClick={() => finish({ ...data, courses: data.courses.filter((c) => c.id !== id) })}
                >
                  Delete course
                </button>
              </div>
            </div>
          )}
          {popup === 'Quick tour' && (
            <DemoGuide
              tasks={data.tasks}
              open={open}
              changes={showAlerts}
              calendar={(day) => {
                close()
                navigate('Calendar', '', day)
              }}
            />
          )}
          {(popup === 'Clear demo' || popup === 'Reset demo') && (
            <div className="stack">
              <p>
                {popup === 'Clear demo'
                  ? 'Remove fictional courses, tasks, and their changes?'
                  : 'Restore the sample week from today? Edits to sample tasks and courses will be lost.'}{' '}
                Your own records will stay here.
              </p>
              <div className="actions">
                <button className="secondary" onClick={close}>
                  Cancel
                </button>
                <button className="danger" onClick={() => updateDemo(popup === 'Reset demo')}>
                  {popup}
                </button>
              </div>
            </div>
          )}
          {popup === 'Reminders' && (
            <div className="stack">
              <div className="guide">
                <Mascot activity="deadline" />
                <p>
                  {alerts.length
                    ? 'Next: ' + alerts[0].title + ' · ' + formatDue(alerts[0].due)
                    : data.changes.length
                      ? 'Latest change: ' + formatDue(data.changes[0].after)
                      : 'No active reminders as of ' +
                        DateTime.fromMillis(now).setLocale('en-US').toFormat('t ZZZZ') +
                        '.'}
                </p>
              </div>
              <section aria-label="Active reminders">
                <h3>Due soon</h3>
                {alerts.map((t) => (
                  <button key={t.id} className="notice" onClick={() => open(t)}>
                    <span>
                      <strong>
                        {data.courses.find((c) => c.id === t.courseId)?.code} · {t.title}
                        {t.demo ? ' · Demo' : ''}
                      </strong>
                      <br />
                      {formatDue(t.due)}
                      {t.location && ' · ' + t.location}
                    </span>
                    <ChevronRight />
                  </button>
                ))}
                <p className="muted mt-2">In-app only while open. Set lead times in Settings.</p>
              </section>
              <Changes data={data} open={showAlerts} />
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
