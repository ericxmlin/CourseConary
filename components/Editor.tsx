import { gradescopeLink, isPrivateUrl } from '../lib/course'
import { useState, type FormEvent } from 'react'
import { DateTime } from 'luxon'
import { AlertCircle, ArrowRight, MapPin } from 'lucide-react'
import { kinds, type Data, type Task, type Kind, type Source } from '../lib/types'
import { formatDue } from '../lib/time'
import { localField, toInstant, reschedule, webLink } from '../lib/fields'
import { applyImport, findMatch, type Candidate } from '../lib/imports'
import { CourseFields, readCourse } from './Shared'

interface Props {
  data: Data
  task?: Task
  candidate?: Candidate
  defaultCourse?: string
  save: (next: Data) => void
  cancel: () => void
  last?: boolean
  gradescope?: boolean
}

export default function Editor({
  data,
  task,
  candidate,
  defaultCourse,
  save,
  cancel,
  last,
  gradescope,
}: Props) {
  const incoming = candidate?.task
  const item = incoming ?? task
  const courses = data.courses.filter((c) => !!c.demo === !!item?.demo)
  const { exact, possible } = incoming
    ? findMatch(data.tasks, incoming)
    : { exact: undefined, possible: [] }
  const [merge, setMerge] = useState(exact?.id ?? '')
  const prior = data.tasks.find((t) => t.id === merge)
  const [course, setCourse] = useState(
    exact?.courseId ||
      task?.courseId ||
      courses.find((c) => c.code.toUpperCase() === candidate?.courseCode?.toUpperCase())?.id ||
      courses.find((c) => c.id === defaultCourse)?.id ||
      (courses.length ? '' : 'new'),
  )
  const [kind, setKind] = useState<Kind>(exact?.kind ?? item?.kind ?? 'Assignment')
  const [error, setError] = useState('')
  const exam = kind === 'Midterm' || kind === 'Final'
  const original = item?.sources ?? [
    { type: 'Manual', name: gradescope ? 'Gradescope · Manual' : 'Manual' } as Source,
  ]
  const local = localField(item?.due)
  const [date, time] = local.split('T')
  const endTime = item?.end || prior?.end
  const cutoff = item?.late || prior?.late

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    try {
      const f = new FormData(e.currentTarget)
      const get = (key: string) => String(f.get(key) ?? '').trim()
      const title = get('title')
      if (!title) throw new Error('Enter a title.')
      const due = get('time') ? toInstant(get('date') + 'T' + get('time'), item?.due) : get('date')
      const end = get('end') ? toInstant(get('end'), endTime) : undefined
      const late = get('late') ? toInstant(get('late'), cutoff) : undefined
      if ((end || late) && !get('time')) throw new Error('Enter a start or due time first.')
      if (end && Date.parse(end) <= Date.parse(due))
        throw new Error('The end must be after the start.')
      if (late && Date.parse(late) <= Date.parse(due))
        throw new Error('The late cutoff must be after the regular deadline.')
      const sources = original.map((s, i) => {
        const url = get('url' + i),
          submissionUrl = get('submission' + i)
        if ((url && !webLink(url)) || (submissionUrl && !webLink(submissionUrl)))
          throw new Error('Use a full http or https link without embedded credentials.')
        if (isPrivateUrl(url) || isPrivateUrl(submissionUrl))
          throw new Error('Keep subscription URLs and credentials out of task links.')
        if (gradescope && submissionUrl && !gradescopeLink(submissionUrl))
          throw new Error('Enter an HTTPS Gradescope submission link or leave it blank.')
        return {
          ...s,
          name:
            s.type === 'Manual' && gradescopeLink(submissionUrl) ? 'Gradescope · Manual' : s.name,
          url: url || undefined,
          submissionUrl: submissionUrl || undefined,
        }
      })
      const location = get('location')
      if (location.includes('://') && !webLink(location))
        throw new Error('Use a room or a valid meeting link.')
      const added = course === 'new' ? readCourse(f, data.courses) : undefined
      const next = {
        ...data,
        started: true,
        courses: added ? [...data.courses, added] : data.courses,
      }
      const result: Task = {
        done: false,
        confirmed: false,
        ...item,
        id: item?.id ?? crypto.randomUUID(),
        title,
        courseId: added?.id ?? course,
        kind,
        due,
        end,
        late,
        location,
        notes: get('notes'),
        sources,
      }
      save(incoming ? applyImport(next, result, merge || undefined) : reschedule(next, result))
    } catch (err) {
      setError((err as Error).message)
    }
  }
  return (
    <form onSubmit={submit} className="stack">
      {gradescope && (
        <div className="inset">
          Manual Gradescope entry. Copy the assignment link into Submission URL. Check any
          individual extension and late cutoff on Gradescope.
        </div>
      )}
      {candidate && (
        <div className="review">
          <strong>
            {original[0].name} · {original[0].type}
          </strong>
          {original[0].originalTime && (
            <p>
              Original: {original[0].originalTime} {original[0].zone}
            </p>
          )}
          {original[0].passage && <blockquote>{original[0].passage}</blockquote>}
          {candidate.warnings.map((w) => (
            <p key={w} className="warn">
              <AlertCircle size={16} />
              {w}
            </p>
          ))}
          {exact ? (
            <p>
              <b>Existing event</b> · Update this task and keep personal notes and status.
            </p>
          ) : (
            possible.length > 0 && (
              <label>
                Possible duplicate
                <select
                  value={merge}
                  onChange={(e) => {
                    setMerge(e.target.value)
                    const match = possible.find((p) => p.id === e.target.value)
                    setCourse(match?.courseId ?? '')
                    setKind(match?.kind ?? incoming!.kind)
                  }}
                >
                  <option value="">Keep as a separate task</option>
                  {possible.map((t) => (
                    <option key={t.id} value={t.id}>
                      Merge with {courses.find((c) => c.id === t.courseId)?.code} · {t.title} ·{' '}
                      {formatDue(t.due)}
                    </option>
                  ))}
                </select>
              </label>
            )
          )}
          {prior && (
            <div className="compare">
              <p>Previous: {formatDue(prior.due)}</p>
              <p>
                <ArrowRight size={15} /> Imported: {item?.due ? formatDue(item.due) : 'Unknown'}
              </p>
              <p>Verify the final date and time below. Links from other sources will be kept.</p>
            </div>
          )}
        </div>
      )}
      <label>
        Title
        <input name="title" placeholder="e.g. Lab 3" required defaultValue={item?.title} />
      </label>
      <div className="fields">
        <label>
          Course
          <select required value={course} onChange={(e) => setCourse(e.target.value)}>
            <option value="" disabled>
              Select course
            </option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code}
              </option>
            ))}
            {!item?.demo && <option value="new">+ New course</option>}
          </select>
        </label>
        <label>
          Type
          <select value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
      </div>
      {course === 'new' && (
        <div className="inset">
          <CourseFields
            taken={courses}
            course={
              candidate?.courseCode
                ? { id: '', code: candidate.courseCode, name: '', color: '#7772e9' }
                : undefined
            }
          />
        </div>
      )}
      <div className="fields">
        <label>
          {exam || kind === 'Quiz' ? 'Start' : 'Due'} date
          <input
            name="date"
            required={!task || !!task.due}
            type="date"
            defaultValue={date || (item ? '' : DateTime.now().toISODate()!)}
          />
        </label>
        <label>
          {exam || kind === 'Quiz' ? 'Start' : 'Due'} time
          <input name="time" type="time" step="any" defaultValue={time} />
        </label>
      </div>
      <p className="hint">{DateTime.local().zoneName} · Leave time blank for Time TBD.</p>
      {(exam || kind === 'Quiz' || !!endTime) && (
        <label>
          End time
          <input
            key={'end' + merge}
            name="end"
            type="datetime-local"
            step="any"
            defaultValue={localField(endTime)}
          />
        </label>
      )}
      {!exam && (
        <label>
          Late submission cutoff
          <input
            key={'late' + merge}
            name="late"
            type="datetime-local"
            step="any"
            defaultValue={localField(cutoff)}
          />
        </label>
      )}
      <label>
        <span>
          <MapPin size={15} /> Room or meeting link
        </span>
        <input
          key={'room' + merge}
          name="location"
          defaultValue={item?.location || prior?.location}
        />
      </label>
      {original.map((s, i) => (
        <div className="fields" key={i}>
          <label>
            {original.length > 1 ? s.name + ' ' : ''}Source URL
            <input name={'url' + i} type="url" placeholder="https://" defaultValue={s.url} />
          </label>
          <label>
            Submission URL
            <input
              name={'submission' + i}
              type="url"
              placeholder="https://"
              defaultValue={s.submissionUrl}
            />
          </label>
        </div>
      ))}
      {prior ? (
        <p className="muted">Your notes and completion status will be preserved.</p>
      ) : (
        <label>
          Personal notes
          <textarea name="notes" defaultValue={item?.notes} />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="actions">
        <button className="secondary" type="button" onClick={cancel}>
          {candidate ? 'Skip' : 'Cancel'}
        </button>
        <button className="primary">
          {candidate
            ? last
              ? 'Confirm import'
              : 'Confirm & next'
            : task
              ? 'Save changes'
              : 'Add task'}
        </button>
      </div>
    </form>
  )
}
