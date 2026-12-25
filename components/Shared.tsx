import { useEffect, useId, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { colors, type Course } from '../lib/types'
import { linkLabels, readLinks } from '../lib/course'

export function Modal({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog aria-labelledby="dialog-title" ref={ref} onCancel={close}>
      <div className="modalHead">
        <h2 id="dialog-title">{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      <div className="modalBody">{children}</div>
    </dialog>
  )
}

export function CourseFields({
  course,
  taken = [],
  full = false,
}: {
  course?: Course
  taken?: Course[]
  full?: boolean
}) {
  const [color, set] = useState<string>(course?.color ?? colors[taken.length % colors.length])
  const zones = useId()
  const zone = course?.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <div className="stack">
      <div className="fields courseFields">
        <label>
          Course code
          <input
            name="code"
            maxLength={40}
            defaultValue={course?.code}
            required
            pattern=".*\S.*"
            placeholder="CS 101"
          />
        </label>
        <label>
          Course name
          <input
            name="courseName"
            maxLength={100}
            defaultValue={course?.name}
            placeholder="Computer Science"
          />
        </label>
      </div>
      <fieldset>
        <legend>Course color</legend>
        <div className="flex gap-3 flex-wrap">
          {colors.map((c, i) => (
            <button
              key={c}
              type="button"
              className="swatch"
              style={{ background: c }}
              aria-label={['Purple', 'Green', 'Coral', 'Blue', 'Pink', 'Ochre'][i]}
              aria-pressed={color === c}
              onClick={() => set(c)}
            >
              {color === c && <Check size={18} />}
            </button>
          ))}
        </div>
        <input type="hidden" name="color" value={color} />
      </fieldset>
      {full ? (
        <>
          <label>
            Course time zone
            <input name="zone" list={zones} defaultValue={zone} required autoComplete="off" />
          </label>
          <datalist id={zones}>
            <option value="UTC" />
            {Intl.supportedValuesOf?.('timeZone').map((name) => (
              <option value={name} key={name} />
            ))}
          </datalist>
          <fieldset>
            <legend>Course links (optional)</legend>
            <p className="muted mb-3">
              Use these links to open course pages. Add private calendar feeds and authorize sync
              separately in Sources.
            </p>
            <div className="fields">
              {(Object.keys(linkLabels) as (keyof typeof linkLabels)[]).map((key) => (
                <label key={key} className={key === 'website' ? 'col-span-full' : ''}>
                  {linkLabels[key]}
                  <input
                    type="url"
                    name={key}
                    defaultValue={course?.links?.[key]}
                    placeholder="https://"
                    autoComplete="off"
                    maxLength={2048}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        </>
      ) : (
        <input type="hidden" name="zone" value={zone} />
      )}
    </div>
  )
}

export function readCourse(f: FormData, courses: Course[], course?: Course) {
  const code = String(f.get('code')).trim()
  if (!code) throw new Error('Enter a course code.')
  if (
    courses.some(
      (c) =>
        !!c.demo === !!course?.demo &&
        c.id !== course?.id &&
        c.code.toLowerCase() === code.toLowerCase(),
    )
  )
    throw new Error('This course code already exists. Use the existing course or a different code.')
  return {
    ...course,
    ...readLinks(f),
    id: course?.id ?? crypto.randomUUID(),
    code,
    name: String(f.get('courseName')).trim(),
    color: String(f.get('color')),
  }
}
