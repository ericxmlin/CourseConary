'use client'
import AISettings from '../components/AISettings'
import Notifications from '../components/Notifications'
import Grades from '../components/Grades'
import Study from '../components/Study'
import Syllabus from '../components/Syllabus'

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
import { useCallback } from 'react'
import { CloudContext, request, type Snapshot, type Call } from '../lib/cloud'
import { statusOf, type Connection, type CourseTab } from '../lib/course'
import { isDemoBuild } from '../lib/site'
import Account from '../components/Account'
import Sources from '../components/Sources'
import CourseDetail from '../components/CourseDetail'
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

const currentTime = () => Date.now()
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
  const [error, fail] = useState('')
  const [remote, setRemote] = useState<Snapshot>()
  const [local, setLocal] = useState<Data>()
  function enter(s?: Snapshot) {
    fail('')
    localStorage.setItem('canary-auth-change', crypto.randomUUID())
    if (s) localStorage.setItem('canary-signed-in', 'yes')
    else localStorage.removeItem('canary-signed-in')
    setRemote(s)
  }
  useEffect(() => {
    if (isDemoBuild) return
    const expire = () => {
      setRemote(undefined)
      fail('Your sync session changed. Sign in again or continue with your separate local planner.')
    }
    const changed = (event: StorageEvent) => {
      if (event.key === 'canary-auth-change' && remote) expire()
    }
    window.addEventListener('storage', changed)
    window.addEventListener('canary-expired', expire)
    return () => {
      window.removeEventListener('storage', changed)
      window.removeEventListener('canary-expired', expire)
    }
  }, [remote])
  const [state, set] = useState<Awaited<ReturnType<typeof connect>>>()
  useEffect(() => {
    let live = true
    const connection = connect()
    connection
      .then(async (db) => {
        if (!live) return
        setLocal(db.data)
        if (!isDemoBuild && localStorage.getItem('canary-signed-in')) {
          try {
            const session = await request<Snapshot | null>('session')
            if (live) {
              if (!session) localStorage.removeItem('canary-signed-in')
              setRemote(session ?? undefined)
            }
          } catch {
            if (live) fail('Account server unavailable. Showing your separate local planner.')
          }
        }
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
        <>
          {error && <p role="alert">{error}</p>}
          <Planner
            key={remote?.id || 'local'}
            remote={remote}
            enter={enter}
            initial={remote?.data ?? local ?? state.data}
            local={local ?? state.data}
            persist={async (d) => {
              await state.save(d)
              setLocal(d)
            }}
          />
        </>
      ) : (
        <div className="loading">
          <Brand />
          <p>{error || 'Opening your planner…'}</p>
        </div>
      )}
    </>
  )
}

function Planner({
  initial,
  persist,
  remote,
  enter,
  local,
}: {
  initial: Data
  persist: (data: Data) => Promise<void>
  remote?: Snapshot
  enter: (s?: Snapshot) => void
  local: Data
}) {
  const [tab, setTab] = useState<CourseTab>('Overview')
  const [connections, setConnections] = useState<Connection[]>([])
  const [canvasNotice, notice] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const revision = useRef(remote?.revision ?? 0)
  const stamp = useRef(remote?.stamp)
  const pending = useRef(0)
  const call: Call = useCallback(
    (op, fields) => request(op, { ...fields, owner: remote?.id }),
    [remote?.id],
  )
  const [data, setData] = useState(initial)
  const [now, setNow] = useState(() => Date.now())
  const [page, setPage] = useState<Screen>('Today')
  const [popup, modal] = useState<Popup>()
  const [gradescope, manualGradescope] = useState(false)
  const [course, filter] = useState('')
  const [agenda, jump] = useState<{ date?: string; revision: number }>({ revision: 0 })
  const [id, select] = useState('')
  const [error, fail] = useState('')
  const [celebrating, celebrate] = useState(false)
  const [seen, read] = useState<string[]>([])
  const writes = useRef(Promise.resolve())
  const committed = useRef(initial)
  const active = data.courses.find((c) => c.id === course && page === 'Courses')
  const status = (id: string) => statusOf(connections.filter((c) => c.courses.includes(id)))
  const run = useCallback(
    async (op: string, input?: Record<string, unknown>) => {
      if (!remote) return
      if (op !== 'state') setBusy(true)
      try {
        await writes.current
        const snap = await call<Snapshot & { connections: Connection[] }>(op, input)
        if (snap.id !== remote.id || snap.revision < revision.current) return
        setConnections(snap.connections)
        if (!pending.current && snap.revision > revision.current) {
          revision.current = snap.revision
          stamp.current = snap.stamp
          committed.current = snap.data
          setData(snap.data)
        }
        if (op !== 'state') setMessage('')
      } catch (e) {
        setMessage((e as Error).message)
      } finally {
        if (op !== 'state') setBusy(false)
      }
    },
    [remote, call],
  )
  useEffect(() => {
    if (!remote) return
    const timer = setTimeout(() => {
      const canvas = new URLSearchParams(location.search).get('canvas')
      if (canvas) {
        history.replaceState(null, '', location.pathname)
        notice(
          canvas === 'connected'
            ? 'Back from Canvas. Check authorization and map your course under Sources.'
            : 'Canvas authorization failed. Check school permissions or try again.',
        )
        setPage('Courses')
      }
      void run('sync')
    }, 0)
    const refresh = () => {
      if (
        document.visibilityState === 'visible' &&
        !document.querySelector('dialog[open]') &&
        !document.activeElement?.matches('input,select,textarea')
      )
        void run('state')
    }
    const poll = setInterval(refresh, 20000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearTimeout(timer)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [remote, run])
  const refresh = (courseId?: string, connectionId?: string) => {
    if (remote) void run('sync', { courseId, connectionId })
  }
  function detail(id: string, nextTab: CourseTab = 'Overview') {
    navigate('Courses', id)
    setTab(nextTab)
    refresh(id)
  }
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
    const tick = () => setNow(currentTime())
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
    pending.current++
    writes.current = writes.current
      .then(async () => {
        if (!remote) return persist(next)
        const saved = await call<Snapshot>('save', {
          data: next,
          revision: revision.current,
          stamp: stamp.current,
        })
        revision.current = saved.revision
        stamp.current = saved.stamp
      })
      .finally(() => {
        pending.current--
      })
    try {
      await writes.current
      committed.current = next
      setNow(currentTime())
      after?.()
    } catch (e) {
      setData(committed.current)
      modal(undefined)
      window.scrollTo(0, 0)
      fail(
        e instanceof Error && (remote || e.message.includes('another tab'))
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
      if (active && !importing && next.courses.some((c) => c.id === active.id)) return
      if (
        (importing || popup === 'Add task' || popup === 'Edit task') &&
        next.tasks.some((t) => groupOf(t.due, now) === 'Later' && !data.tasks.includes(t))
      )
        navigate('Assignments')
      else if (importing) navigate('Today')
      else if (
        course &&
        (!next.courses.some((c) => c.id === course) ||
          popup === 'Add task' ||
          popup === 'Edit task')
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
        (o) =>
          o.id !== t.id &&
          !o.cancelled &&
          !o.done &&
          !o.confirmed &&
          groupOf(o.due, now) === 'Today',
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
    save(enabled ? withDemo(data, now) : withoutDemo(data), () => {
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
    manualGradescope(false)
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
      <button
        key={key}
        aria-current={page === key ? 'page' : undefined}
        onClick={() => navigate(key)}
      >
        <Icon />
        {key}
      </button>
    )
  }

  return (
    <CloudContext.Provider
      value={{ username: remote?.username, call, run, refresh, connections, message, busy }}
    >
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
              <button key={c.id} onClick={() => detail(c.id)}>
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
              <button
                className="primary"
                onClick={page === 'Courses' && !active ? addCourse : create}
              >
                <Plus />
                {page === 'Courses' && !active ? 'Add course' : 'Add task'}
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
          {canvasNotice && (
            <div role="status" className="inset mb-4">
              {canvasNotice}{' '}
              <button className="link" onClick={() => notice('')}>
                Dismiss
              </button>
            </div>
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
                tasks={tasks.filter((t) => !!t.due && !t.cancelled)}
                now={now}
                open={open}
                courses={data.courses}
                initialDate={agenda.date}
              />
            </>
          )}
          {active && (
            <div className="stack">
              <CourseDetail
                key={active.id}
                course={active}
                {...{ tab, setTab, connections, data, open, toggle, now }}
                add={create}
                back={() => navigate('Courses')}
                edit={() => {
                  select(active.id)
                  modal('Edit course')
                }}
                sync={() => refresh(active.id)}
                status={status(active.id)}
              >
                {tab === 'Sources' && (
                  <Sources
                    course={active}
                    data={data}
                    addGradescope={() => {
                      create()
                      manualGradescope(true)
                    }}
                  />
                )}
                {tab === 'Grades' && (
                  <Grades
                    key={active.id}
                    course={active}
                    {...{ data, save, hidden }}
                    setup={() => setTab('Syllabus')}
                  />
                )}
                {tab === 'Syllabus' && (
                  <Syllabus
                    key={active.id}
                    course={active}
                    {...{ data, save, hidden }}
                    grades={() => setTab('Grades')}
                  />
                )}
              </CourseDetail>
              {tab === 'Overview' && (
                <Study course={active} key={'study-' + active.id} {...{ data, save, hidden }} />
              )}
            </div>
          )}
          {page === 'Courses' && !active && (
            <Courses
              detail={detail}
              status={status}
              {...{ data, hidden }}
              edit={(c) => {
                select(c.id)
                modal('Edit course')
              }}
              show={(id) => navigate('Assignments', id)}
            />
          )}
          {page === 'Settings' && (
            <Settings data={data} save={save} demo={demoAction} cloud={!!remote}>
              <Account {...{ local, data, enter, save }} />
              <AISettings />
              <Notifications />
            </Settings>
          )}
        </main>
        {celebrating && page !== 'Today' && !hidden && (
          <div role="status" className="guide toast">
            {page !== 'Calendar' && <Mascot activity="complete" />}You checked off today’s last
            task!
          </div>
        )}
        {popup && (
          <Modal title={popup} close={close} key={popup}>
            {popup === 'Import' && <ImportFlow data={data} save={finish} close={close} />}
            {(popup === 'Add task' || popup === 'Edit task') && (
              <Editor
                gradescope={gradescope && popup === 'Add task'}
                task={task}
                data={data}
                defaultCourse={course}
                save={finish}
                cancel={close}
              />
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
                    onClick={() =>
                      finish({ ...data, courses: data.courses.filter((c) => c.id !== id) })
                    }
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
                  <p className="muted mt-2">
                    Set reminder times and check notification options in Settings.
                  </p>
                </section>
                <Changes data={data} open={showAlerts} />
              </div>
            )}
          </Modal>
        )}
      </div>
    </CloudContext.Provider>
  )
}
