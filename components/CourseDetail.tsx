import { useId } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ExternalLink,
  Link2,
  Pencil,
  Plus,
} from 'lucide-react'
import {
  isPrivateUrl,
  linkLabels,
  statusOf,
  type Connection,
  type CourseTab,
  type LinkName,
} from '../lib/course'
import { webLink } from '../lib/fields'
import { compareTasks, formatDue, groupOf } from '../lib/time'
import type { Course, Data, Task } from '../lib/types'
import Dashboard, { Changes } from './Dashboard'
import styles from './CourseDetail.module.css'

const tabs: CourseTab[] = ['Overview', 'Assignments', 'Syllabus', 'Grades', 'Sources']

export function sourceStatus(course: Course, status: string) {
  if (status === 'Shortcut only' && !Object.values(course.links ?? {}).some(Boolean))
    return course.demo ? 'Demo sources' : 'No sources connected'
  return status
}

interface Props {
  course: Course
  data: Data
  tab: CourseTab
  setTab: (tab: CourseTab) => void
  back: () => void
  edit: () => void
  open: (task: Task) => void
  toggle: (task: Task) => void
  add: () => void
  sync: () => void
  status: string
  children: React.ReactNode
  now: number
  connections?: Connection[]
}

function Shortcuts({
  course,
  edit,
  sync,
  connections = [],
}: Pick<Props, 'course' | 'edit' | 'sync' | 'connections'>) {
  const links = (Object.keys(linkLabels) as LinkName[]).flatMap((key) => {
    const url = webLink(course.links?.[key])
    if (!url?.startsWith('https:') || isPrivateUrl(url)) return []
    const sources = connections.filter(
      (source) =>
        key !== 'gradescope' &&
        source.courses.includes(course.id) &&
        source.kind === (key === 'canvas' ? 'canvas' : 'website') &&
        webLink(source.url) === url,
    )
    return [{ key, url, state: statusOf(sources) }]
  })
  return (
    <section className={`panel ${styles.shortcuts}`} aria-label="Course links">
      <h3>
        <Link2 size={19} /> Course links
      </h3>
      {links.length ? (
        <>
          {links.map(({ key, url, state }) => (
            <a
              key={key}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => sync()}
              onAuxClick={(event) => {
                if (event.button === 1) sync()
              }}
            >
              <span>
                <strong>{linkLabels[key].replace(/ URL$/, '')}</strong>
                <small>
                  {new URL(url).host} · {state}
                </small>
              </span>
              <ExternalLink size={16} />
            </a>
          ))}
          <p className="muted">
            Opening a link checks only sources you’ve connected. Links never grant access.
          </p>
        </>
      ) : (
        <>
          <p className="muted">Save shortcuts to your course website, Canvas or Gradescope.</p>
          <button className="link" onClick={edit}>
            <Plus size={16} /> Add course links
          </button>
        </>
      )}
    </section>
  )
}

export default function CourseDetail(props: Props) {
  const { course, data, tab, setTab, status, children, edit, add, open, toggle, back, now } = props
  const id = useId()
  const tasks = data.tasks.filter((t) => t.courseId === course.id)
  const pending = tasks.filter((t) => !t.done && !t.confirmed && !t.cancelled).sort(compareTasks)
  const next = pending.find((t) => t.due && groupOf(t.due, now) !== 'Overdue') ?? pending[0]
  const taskIds = new Set(tasks.map((task) => task.id))
  const changes = data.changes.filter((c) => taskIds.has(c.taskId))

  return (
    <div className="stack">
      <div className={styles.heading}>
        <button className="link" onClick={back}>
          <ArrowLeft size={16} /> All courses
        </button>
        <button className="link" onClick={edit}>
          <Pencil size={15} /> Edit course
        </button>
      </div>
      <div className={styles.heading}>
        <div>
          <h2>
            <i className="dot mr-2" style={{ background: course.color }} />
            {course.code}
            {course.demo && ' · Demo'}
          </h2>
          <p className="muted mt-1">
            {course.name && course.name + ' · '}
            {course.zone || Intl.DateTimeFormat().resolvedOptions().timeZone}
          </p>
        </div>
        <button className={styles.status} onClick={() => setTab('Sources')}>
          {sourceStatus(course, status)} <ChevronRight size={15} />
        </button>
      </div>
      <div role="tablist" aria-label="Course details" className={styles.tabs}>
        {tabs.map((name, i) => (
          <button
            key={name}
            id={id + name}
            role="tab"
            aria-selected={tab === name}
            aria-controls={id + '-panel'}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={(e) => {
              const index = {
                ArrowRight: (i + 1) % tabs.length,
                ArrowLeft: (i + tabs.length - 1) % tabs.length,
                Home: 0,
                End: tabs.length - 1,
              }[e.key]
              if (index === undefined) return
              e.preventDefault()
              setTab(tabs[index])
              document.getElementById(id + tabs[index])?.focus()
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div id={id + '-panel'} role="tabpanel" aria-labelledby={id + tab} tabIndex={0}>
        {tab === 'Overview' ? (
          <div className={styles.overview}>
            <div className={styles.summary}>
              <section className={`panel ${styles.work}`}>
                <h3>
                  {next?.due
                    ? groupOf(next.due, now) === 'Overdue'
                      ? 'Overdue'
                      : 'Next deadline'
                    : 'Course tasks'}
                </h3>
                {next ? (
                  <button className={styles.next} onClick={() => open(next)}>
                    <strong>{next.title}</strong>
                    <span>{next.due ? formatDue(next.due) : 'No deadline'}</span>
                    {next.location && <span>{next.location}</span>}
                  </button>
                ) : (
                  <p>{tasks.length ? 'No pending work.' : 'No tasks here yet.'}</p>
                )}
                {tasks.length ? (
                  <button className="link" onClick={() => setTab('Assignments')}>
                    View tasks ({tasks.length}) <ArrowRight size={16} />
                  </button>
                ) : (
                  <button className="link" onClick={add}>
                    <Plus size={16} /> Add a task
                  </button>
                )}
              </section>
              <Changes data={{ ...data, changes }} compact open={() => setTab('Sources')} />
            </div>
            <Shortcuts {...props} />
          </div>
        ) : tab === 'Assignments' ? (
          <Dashboard
            {...{ data, tasks, open, toggle }}
            now={now}
            today={false}
            filter={null}
            hidden={false}
            celebrating={false}
            changes={() => setTab('Sources')}
            showDate={() => setTab('Overview')}
            create={add}
          />
        ) : (
          children
        )}
      </div>
    </div>
  )
}
