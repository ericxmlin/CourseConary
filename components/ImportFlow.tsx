import { useState, type FormEvent } from 'react'
import { basePath } from '../lib/site'
import { Download, FileText, CalendarPlus } from 'lucide-react'
import { parseCalendar, parseAnnouncement, type Candidate } from '../lib/imports'
import type { Data } from '../lib/types'
import { formatDue } from '../lib/time'
import Mascot from './Mascot'
import Editor from './Editor'

export default function ImportFlow({
  data,
  save,
  close,
}: {
  data: Data
  save: (next: Data) => void
  close: () => void
}) {
  const [calendar, setCalendar] = useState(true)
  const [items, setItems] = useState<Candidate[]>([])
  const [index, setIndex] = useState(0)
  const [batch, setBatch] = useState(data)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function parse(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const f = new FormData(e.currentTarget)
    try {
      if (calendar) {
        const file = f.get('ics') as File
        if (file.size > 5 * 1024 * 1024) throw new Error('Choose a calendar smaller than 5 MB.')
        setItems(parseCalendar(await file.text(), String(f.get('source'))))
      } else {
        const item = parseAnnouncement(String(f.get('text')), String(f.get('url')))
        if (f.has('submission')) item.task.sources[0].submissionUrl = item.task.sources[0].url
        setItems([item])
      }
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (items.length) {
    const last = index === items.length - 1
    function next(nextData: Data) {
      if (last) return nextData === data ? close() : save(nextData)
      setBatch(nextData)
      setIndex(index + 1)
      document.querySelector('dialog')?.scrollTo(0, 0)
    }
    return (
      <>
        <div className="guide">
          <Mascot activity="review" />
          <div>
            <h3>
              Review {index + 1} of {items.length}
            </h3>
            <p>Correct any details below. Nothing is saved until the last step.</p>
          </div>
        </div>
        {items.length > 1 && (
          <details className="mb-4">
            <summary>Preview all events</summary>
            {items.map(({ task, courseCode }) => (
              <p key={task.id}>
                {courseCode} {task.title} · {task.due ? formatDue(task.due) : 'Check date'}
              </p>
            ))}
          </details>
        )}
        <Editor
          key={index}
          data={batch}
          candidate={items[index]}
          save={next}
          cancel={() => next(batch)}
          last={last}
        />
      </>
    )
  }
  return (
    <form className="stack" onSubmit={parse}>
      <div className="tabs">
        {['Calendar file', 'Announcement'].map((s, i) => (
          <button
            type="button"
            key={s}
            aria-pressed={calendar === (i === 0)}
            onClick={() => {
              setCalendar(!i)
              setError('')
            }}
          >
            {i ? <FileText /> : <CalendarPlus />}
            {s}
          </button>
        ))}
      </div>
      {calendar ? (
        <>
          <label>
            Calendar file (.ics)
            <input required type="file" name="ics" accept=".ics,text/calendar" />
          </label>
          <a download href={basePath + '/sample.ics'} className="link">
            <Download size={16} /> Download sample calendar
          </a>
          <label>
            Calendar source
            <input
              name="source"
              placeholder="Canvas"
              defaultValue="Canvas"
              required
              pattern=".*\S.*"
              maxLength={100}
            />
          </label>
          <p className="hint">
            Use the same name for future updates. This is a file snapshot, with no live sync.
          </p>
        </>
      ) : (
        <>
          <label>
            Announcement text
            <textarea
              required
              name="text"
              rows={5}
              maxLength={20000}
              placeholder="CS 101 Lab 3 is due Friday at 8 PM."
            />
          </label>
          <label>
            Source URL
            <input type="url" required name="url" placeholder="https://" />
          </label>
          <label className="check">
            <input type="checkbox" name="submission" />
            This is also the submission link
          </label>
          <p className="hint">
            Paste English text from Gradescope or a course site. Check the extracted details before
            saving.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} className="primary">
        {busy ? 'Reading…' : 'Preview import'}
      </button>
    </form>
  )
}
