import { basePath } from '../lib/site'
import { useState } from 'react'
import { DateTime } from 'luxon'
import { FileText, Plus, Trash2 } from 'lucide-react'
import { kinds, type Course, type Data } from '../lib/types'
import type { Scheme } from '../lib/academic'
import { useCloud } from '../lib/cloud'
import { extractSyllabus, type Draft } from '../lib/syllabus'
import {
  applySyllabus,
  matchExam,
  blankScheme,
  pdfText,
  pdfLimit,
  issues,
} from '../lib/syllabus-review'
import { formatDue } from '../lib/time'
import { useAI } from './AISettings'
import Mascot from './Mascot'
import styles from './Syllabus.module.css'

function summary(s: Scheme) {
  return s.categories
    .map(
      (c) =>
        c.name +
        ' ' +
        (s.mode === 'weighted'
          ? c.weight + '%'
          : c.items.reduce((sum, i) => sum + i.points, 0) + ' pts') +
        ' (' +
        c.items.map((i) => i.name + ' / ' + i.points).join(', ') +
        ')',
    )
    .join(' · ')
}
const newItem = () => ({ id: crypto.randomUUID(), name: '', points: 100 })
function EditRules({ scheme, set }: { scheme: Scheme; set: (s: Scheme) => void }) {
  const edit = (change: (s: Scheme) => void) => {
    const s = structuredClone(scheme)
    change(s)
    set(s)
  }
  return (
    <>
      <div className="flex gap-2 items-center flex-wrap">
        <label className="grow">
          Grading method
          <select
            value={scheme.mode}
            onChange={(e) => edit((s) => (s.mode = e.target.value as Scheme['mode']))}
          >
            <option value="weighted">Weighted categories</option>
            <option value="points">Total points</option>
          </select>
        </label>
        {scheme.mode === 'weighted' && (
          <strong>Weights · {scheme.categories.reduce((sum, c) => sum + c.weight, 0)}%</strong>
        )}
      </div>
      <p className="muted">
        Include all planned items. Each item shares its category in proportion to its possible
        points. For equal shares, use the same maximum.
      </p>
      {scheme.categories.map((c, i) => (
        <section className="inset stack" key={i}>
          <div className={styles.grid}>
            <label>
              Category {i + 1}
              <input
                required
                value={c.name}
                placeholder="Homework"
                onChange={(e) =>
                  edit((s) => {
                    const cat = s.categories[i]
                    if (cat.items.length === 1 && cat.items[0].name === cat.name)
                      cat.items[0].name = e.target.value
                    cat.name = e.target.value
                  })
                }
              />
            </label>
            {scheme.mode === 'weighted' && (
              <label>
                Weight %
                <input
                  required
                  type="number"
                  step="any"
                  min="0"
                  max="100"
                  value={c.weight || ''}
                  onChange={(e) => edit((s) => (s.categories[i].weight = Number(e.target.value)))}
                />
              </label>
            )}
            <button
              type="button"
              className="icon"
              aria-label={'Remove category ' + (i + 1)}
              onClick={() => edit((s) => s.categories.splice(i, 1))}
            >
              <Trash2 size={17} />
            </button>
          </div>
          {c.items.map((item, j) => (
            <div key={j} className={styles.grid}>
              <label>
                Item {j + 1}
                <input
                  required
                  value={item.name}
                  onChange={(e) => edit((s) => (s.categories[i].items[j].name = e.target.value))}
                />
              </label>
              <label>
                Out of
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  value={item.points || ''}
                  onChange={(e) =>
                    edit((s) => (s.categories[i].items[j].points = Number(e.target.value)))
                  }
                />
              </label>
              <button
                type="button"
                className="icon"
                aria-label={'Remove item ' + item.name}
                onClick={() => edit((s) => s.categories[i].items.splice(j, 1))}
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
          <button
            className="link"
            type="button"
            onClick={() => edit((s) => s.categories[i].items.push(newItem()))}
          >
            <Plus size={16} />
            Add item
          </button>
          {c.evidence && <blockquote>{c.evidence}</blockquote>}
        </section>
      ))}
      <button
        type="button"
        className="secondary"
        onClick={() =>
          edit((s) =>
            s.categories.push({ id: crypto.randomUUID(), name: '', weight: 0, items: [newItem()] }),
          )
        }
      >
        <Plus size={18} />
        Add category
      </button>
      <fieldset className="stack">
        <legend>Grade scale</legend>
        {Object.entries(scheme.scale).map(([letter, min], i) => (
          <div className={styles.grid} key={i}>
            <label>
              Letter
              <input
                maxLength={4}
                required
                value={letter}
                onChange={(e) =>
                  edit((s) => {
                    const entries = Object.entries(s.scale)
                    entries[i][0] = e.target.value.toUpperCase()
                    if (new Set(entries.map((p) => p[0])).size === entries.length)
                      s.scale = Object.fromEntries(entries)
                  })
                }
              />
            </label>
            <label>
              Minimum %
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                value={min}
                onChange={(e) => edit((s) => (s.scale[letter] = Number(e.target.value)))}
              />
            </label>
            <button
              type="button"
              className="icon"
              aria-label={'Remove cutoff ' + letter}
              onClick={() => edit((s) => delete s.scale[letter])}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        <button type="button" className="link" onClick={() => edit((s) => (s.scale[''] = 0))}>
          Add grade cutoff
        </button>
      </fieldset>
      <label>
        Grading policies
        <textarea
          rows={3}
          value={scheme.policies}
          onChange={(e) => edit((s) => (s.policies = e.target.value))}
        />
      </label>
      <label>
        Rules requiring clarification
        <textarea
          rows={2}
          placeholder="Drops, bonus credits, exam minimums, rounding…"
          value={scheme.unsupported}
          onChange={(e) => edit((s) => (s.unsupported = e.target.value))}
        />
      </label>
      <p className="muted">
        For special rules, record the restriction above. Precise projections stay off until you have
        confirmed an equivalent points or weighted scheme.
      </p>
      {issues(scheme).map((m) => (
        <p key={m} className="warn">
          {m}
        </p>
      ))}
    </>
  )
}

export default function Syllabus({
  course,
  data,
  save,
  hidden,
  grades,
}: {
  course: Course
  data: Data
  save: (data: Data) => void
  hidden: boolean
  grades: () => void
}) {
  const prior = course.academic
  const { username, call } = useCloud()
  const ai = useAI()
  const [draft, show] = useState<Draft>()
  const [text, setText] = useState('')
  const [error, fail] = useState('')
  const [sent, confirm] = useState(false)
  const [busy, loading] = useState(false)
  const [targets, map] = useState<string[]>([])
  const [rules, include] = useState(true)
  const zone = course.zone || Intl.DateTimeFormat().resolvedOptions().timeZone
  function preview(next: Draft, manual = false) {
    show(next)
    include(manual || !!next.scheme.categories.length)
    map(
      next.assessments.map((e) => matchExam(data.tasks, course, e)?.id || (e.due ? 'new' : 'skip')),
    )
    fail('')
    confirm(false)
  }
  async function action(fn: () => Promise<void>) {
    fail('')
    loading(true)
    try {
      await fn()
    } catch (e) {
      fail((e as Error).message)
    } finally {
      loading(false)
      confirm(false)
    }
  }
  function edit(mut: (next: Draft) => void) {
    const next = structuredClone(draft!)
    mut(next)
    show(next)
  }
  return (
    <div className={'stack ' + styles.sheet}>
      <section className="panel stack">
        <div className="guide">
          {!hidden && <Mascot activity="review" />}
          <div>
            <h3>{draft ? 'Review syllabus' : 'Upload syllabus'}</h3>
            <p>
              {draft
                ? 'Check the grading rules and dates. Nothing is applied until you confirm.'
                : 'Review an outline or set up your own grading scheme.'}
            </p>
          </div>
        </div>
        {prior?.scheme && (
          <div className="stack">
            <strong>Current rules</strong>
            <p>{summary(prior.scheme)}</p>
            <p>{prior.scheme.policies}</p>
            <button className="link" onClick={grades}>
              Open grade calculator
            </button>
            {!!prior.history?.length && (
              <details>
                <summary>Previous grading rules</summary>
                {prior.history.map((s, i) => (
                  <p key={i}>
                    {summary(s)} · {s.policies}
                  </p>
                ))}
              </details>
            )}
          </div>
        )}
        {!draft && (
          <>
            <label>
              <FileText size={16} /> PDF syllabus
              <input
                type="file"
                accept="application/pdf,.pdf"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file)
                    void action(async () => {
                      if (file.size > pdfLimit) throw new Error('Choose a PDF up to 10 MiB.')
                      setText(await pdfText(new Uint8Array(await file.arrayBuffer())))
                    })
                }}
              />
            </label>
            <p className="muted">
              PDF text is read on this device. Up to 10 MiB and 120 pages. For a scan, paste
              readable text or set up grades manually.
            </p>
            {username ? (
              <details>
                <summary>From a public URL</summary>
                <form
                  className="stack mt-3"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const url = new FormData(e.currentTarget).get('url')
                    void action(async () => {
                      const result = await call<{ text?: string; pdf?: string }>('publicSyllabus', {
                        url,
                        authorized: true,
                      })
                      setText(
                        result.pdf
                          ? await pdfText(Uint8Array.from(atob(result.pdf), (c) => c.charCodeAt(0)))
                          : result.text || '',
                      )
                    })
                  }}
                >
                  <label>
                    Public syllabus URL
                    <input type="url" required name="url" placeholder="https://…" />
                  </label>
                  <label className="check">
                    <input type="checkbox" required />I have permission to fetch this public
                    syllabus.
                  </label>
                  <button className="secondary" disabled={busy}>
                    Load for preview
                  </button>
                </form>
              </details>
            ) : (
              <p className="muted">
                Public URL import requires a sync account. For a private file, download it yourself
                first.
              </p>
            )}
            {course.demo && (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    const sample = await fetch(basePath + '/sample-syllabus.txt')
                    if (!sample.ok) throw new Error('Example unavailable.')
                    setText(await sample.text())
                  })
                }
              >
                Load example syllabus
              </button>
            )}
            <label>
              Paste or review syllabus text
              <textarea
                rows={7}
                maxLength={200000}
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  confirm(false)
                }}
                placeholder="Paste grading rules, dates and locations…"
              />
            </label>
            <div className="flex gap-3 flex-wrap">
              <button
                className="primary"
                disabled={busy || !text.trim()}
                onClick={() => action(async () => preview(extractSyllabus(text, zone)))}
              >
                Extract locally
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() =>
                  preview(
                    { scheme: prior?.scheme ?? blankScheme(), assessments: [], zone, warnings: [] },
                    true,
                  )
                }
              >
                {prior?.scheme ? 'Edit grading rules' : 'Manual setup'}
              </button>
              {ai.ready && (
                <button
                  className="secondary"
                  disabled={busy || !text.trim()}
                  onClick={() => confirm(true)}
                >
                  Analyze with AI
                </button>
              )}
            </div>
            {sent && ai.ready && (
              <div className="inset stack">
                <p>
                  Only send relevant passages. Remove names, grades and private links above.{' '}
                  {ai.label} will receive the displayed text ({text.length} characters) and may
                  charge your account.
                </p>
                <button
                  className="secondary"
                  disabled={busy || text.length > 48000}
                  onClick={() =>
                    action(async () =>
                      preview(
                        await call<Draft>('analyzeSyllabus', {
                          provider: ai.provider,
                          model: ai.model,
                          confirm: true,
                          text,
                          zone,
                        }),
                      ),
                    )
                  }
                >
                  Send excerpt to {ai.label}
                </button>
                <button className="link" onClick={() => confirm(false)}>
                  Cancel
                </button>
              </div>
            )}
            {busy && <p role="status">Reading syllabus…</p>}
          </>
        )}
      </section>
      {draft && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            try {
              const next = applySyllabus(data, course, draft, targets, rules)
              save(next)
              show(undefined)
              setText('')
              fail('')
              if (rules) grades()
            } catch (e) {
              fail((e as Error).message)
            }
          }}
        >
          <section className="panel stack">
            <h3>Grading rules</h3>
            {draft.warnings.map((m, i) => (
              <p className="warn" key={i}>
                {m}
              </p>
            ))}
            <label className="check">
              <input type="checkbox" checked={rules} onChange={(e) => include(e.target.checked)} />
              Apply grading rules
            </label>
            {rules && (
              <EditRules scheme={draft.scheme} set={(scheme) => edit((d) => (d.scheme = scheme))} />
            )}
          </section>
          <section className="panel stack">
            <h3>Important dates · {draft.zone}</h3>
            {draft.assessments.map((item, i) => {
              const local = (d?: string) =>
                !d
                  ? ''
                  : d.length === 10
                    ? d
                    : DateTime.fromISO(d, { zone: draft.zone }).toFormat("yyyy-MM-dd'T'HH:mm")
              const date = (value: string) =>
                value ? DateTime.fromISO(value, { zone: draft.zone }).toISO() || '' : ''
              return (
                <div key={i} className="inset stack">
                  <div className="fields">
                    <label>
                      Assessment title
                      <input
                        value={item.title}
                        onChange={(e) => edit((d) => (d.assessments[i].title = e.target.value))}
                      />
                    </label>
                    <label>
                      Type
                      <select
                        value={item.kind}
                        onChange={(e) =>
                          edit((d) => (d.assessments[i].kind = e.target.value as typeof item.kind))
                        }
                      >
                        {kinds.map((k) => (
                          <option key={k}>{k}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="fields">
                    <label>
                      Start or deadline
                      <input
                        type={item.due.length === 10 ? 'date' : 'datetime-local'}
                        value={local(item.due)}
                        onChange={(e) =>
                          edit(
                            (d) =>
                              (d.assessments[i].due =
                                e.target.value.length === 10
                                  ? e.target.value
                                  : date(e.target.value)),
                          )
                        }
                      />
                    </label>
                    <label>
                      End
                      <input
                        type="datetime-local"
                        value={local(item.end)}
                        onChange={(e) => edit((d) => (d.assessments[i].end = date(e.target.value)))}
                      />
                    </label>
                  </div>
                  <label>
                    Location
                    <input
                      value={item.location || ''}
                      onChange={(e) => edit((d) => (d.assessments[i].location = e.target.value))}
                    />
                  </label>
                  {item.evidence && <blockquote>{item.evidence}</blockquote>}
                  <label>
                    Add to planner
                    <select
                      value={targets[i]}
                      onChange={(e) => map(targets.map((v, j) => (i === j ? e.target.value : v)))}
                    >
                      <option value="skip">Skip</option>
                      <option value="new">Add or update matching title</option>
                      {data.tasks
                        .filter((t) => t.courseId === course.id)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            Update {t.title} · {formatDue(t.due)}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
              )
            })}
            <button
              className="link"
              type="button"
              onClick={() => {
                edit((d) =>
                  d.assessments.push({ title: '', kind: 'Assignment', due: '', evidence: '' }),
                )
                map([...targets, 'new'])
              }}
            >
              Add assessment
            </button>
          </section>
          {prior?.scheme && rules && (
            <section className="panel stack">
              <h3>Review replacement</h3>
              <p>Previous · {summary(prior.scheme)}</p>
              <p>Proposed · {summary(draft.scheme)}</p>
              <p>
                Recorded scores stay linked to matching items. Check any renamed or removed work.
              </p>
            </section>
          )}
          <div className="actions">
            <button
              type="button"
              className="secondary"
              onClick={() => {
                show(undefined)
                fail('')
              }}
            >
              Cancel
            </button>
            <button
              className="primary"
              disabled={rules ? !!issues(draft.scheme).length : targets.every((t) => t === 'skip')}
            >
              Confirm and apply
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
