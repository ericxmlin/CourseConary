import { useState } from 'react'
import { ArrowRight, RotateCcw, Trash2 } from 'lucide-react'
import { blankGrades, calculate, type GradeBook, type Plan } from '../lib/grades'
import type { Course, Data } from '../lib/types'
import Mascot from './Mascot'
import styles from './Grades.module.css'

type Props = {
  course: Course
  data: Data
  save: (data: Data) => void
  setup: () => void
  hidden: boolean
}
type Result = Extract<ReturnType<typeof calculate>, { ok: true }>

function answer(result: Result) {
  if (result.final) return result.met ? 'Final grade meets the target' : 'Final grade below target'
  if (result.required === undefined)
    return result.met ? 'The locked estimates meet the target' : 'The locked estimates fall short'
  if (result.met)
    return result.lockedCount ? 'Target met if the locked estimates hold' : 'Target already secured'
  if (result.names.length === 1) return `Need ${result.required}% on ${result.names[0]}`
  return `Need ${result.required}% weighted average`
}

function Summary({ result, hidden }: { result: Result; hidden: boolean }) {
  return (
    <div className="stack" aria-live="polite">
      <div className="guide">
        <span style={{ visibility: hidden ? 'hidden' : 'visible' }}>
          <Mascot activity="review" />
        </span>
        <div className="min-w-0">
          <h3>{answer(result)}</h3>
          {result.impossible && (
            <p>
              {result.lockedCount
                ? 'Unreachable with the locked estimates.'
                : 'Target unreachable.'}{' '}
              Maximum {result.ceiling}%.
            </p>
          )}
          {result.requiredPoints !== undefined && result.possible !== 100 && !result.met && (
            <p>
              Need {result.requiredPoints} of {result.possible} remaining points.
            </p>
          )}
          {!result.final && (
            <p>
              {result.lockedCount ? 'With locked estimates' : 'Possible final grade'} ·{' '}
              {result.floor}%–{result.ceiling}%
            </p>
          )}
          {result.names.length > 1 && (
            <p>
              {result.names.join(', ')} share {result.remaining}% of the course. Lock other
              estimates to solve for one score.
            </p>
          )}
        </div>
      </div>
      <dl className={styles.metrics}>
        <div>
          <dt>Graded average</dt>
          <dd>{result.current === undefined ? 'No graded work yet' : result.current + '%'}</dd>
        </div>
        <div>
          <dt>Earned toward final</dt>
          <dd>{result.earned} / 100</dd>
        </div>
        <div>
          <dt>{result.final ? 'Final grade' : 'Projected grade'}</dt>
          <dd>{result.projected === undefined ? 'Incomplete' : result.projected + '%'}</dd>
        </div>
        <div>
          <dt>Maximum possible</dt>
          <dd>{result.maximum}%</dd>
        </div>
      </dl>
    </div>
  )
}

const number = (input: HTMLInputElement) => (input.value === '' ? undefined : input.valueAsNumber)

export default function Grades({ course, data, save, setup, hidden }: Props) {
  const [name, setName] = useState('')
  const [error, fail] = useState('')
  const scheme = course.academic?.scheme
  if (!scheme)
    return (
      <section className="panel stack p-5">
        <div className="guide">
          <span style={{ visibility: hidden ? 'hidden' : 'visible' }}>
            <Mascot activity="review" />
          </span>
          <div>
            <h3>What if?</h3>
            <p>
              Confirm the grading rules to calculate the scores you need. Use a syllabus or enter
              the weights and possible points yourself.
            </p>
          </div>
        </div>
        <button className="secondary" onClick={setup}>
          Set up grading rules <ArrowRight />
        </button>
      </section>
    )

  const book = course.academic?.grades ?? blankGrades()
  const { plan, actual, exempt, scenarios } = book
  const result = calculate(scheme, book)
  function update(changes: Partial<GradeBook>) {
    const grades = { ...book, ...changes }
    const courses = data.courses.map((c) =>
      c.id === course.id ? { ...c, academic: { ...c.academic, grades } } : c,
    )
    save({ ...data, courses })
    fail('')
  }
  function changePlan(changes: Partial<Plan>) {
    update({ plan: { ...plan, ...changes } })
  }
  function record(id: string, value?: number) {
    const scores = { ...actual }
    const estimates = { ...plan.estimates }
    if (value === undefined) delete scores[id]
    else {
      scores[id] = value
      delete estimates[id]
    }
    update({ actual: scores, plan: { ...plan, estimates } })
  }
  function predict(id: string, value?: number, locked = false) {
    if (actual[id] !== undefined || exempt.includes(id)) return
    const estimates = { ...plan.estimates }
    if (value === undefined) delete estimates[id]
    else estimates[id] = { score: value, locked }
    changePlan({ estimates })
  }
  return (
    <div className={styles.grades}>
      <section className="panel stack">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3>What if?</h3>
          <button className="link" onClick={setup}>
            Manage grading rules <ArrowRight size={15} />
          </button>
        </div>
        <form className="fields" onSubmit={(e) => e.preventDefault()}>
          <label>
            Target grade (%)
            <input
              type="number"
              min="0"
              max="100"
              step="any"
              disabled={!!plan.letter}
              value={(plan.letter ? scheme.scale[plan.letter] : plan.target) ?? ''}
              onChange={(e) => changePlan({ target: number(e.target) })}
            />
          </label>
          {!!(Object.keys(scheme.scale).length || plan.letter) && (
            <label>
              Target scale
              <select
                value={plan.letter ?? ''}
                onChange={(e) => changePlan({ letter: e.target.value || undefined })}
              >
                <option value="">Percentage</option>
                {plan.letter && scheme.scale[plan.letter] === undefined && (
                  <option value={plan.letter}>{plan.letter} · missing cutoff</option>
                )}
                {Object.entries(scheme.scale).map(([letter, minimum]) => (
                  <option value={letter} key={letter}>
                    {letter} · {minimum}%
                  </option>
                ))}
              </select>
            </label>
          )}
        </form>
        {result.ok ? (
          <Summary result={result} hidden={hidden} />
        ) : (
          <p role="alert">{result.issue}</p>
        )}
        <details>
          <summary>Calculation assumptions</summary>
          <p className="muted mt-2">
            {scheme.mode === 'points'
              ? 'All non-exempt possible points count toward your final grade.'
              : 'Possible points determine each item’s share of its category. Exempt items redistribute their share within that category.'}{' '}
            The graded average uses actual scores only. The projection needs an estimate for every
            remaining item. Required scores use actual and locked values. Minimums round up to the
            next hundredth. Confirm any scoring increments with your instructor.
          </p>
          {scheme.policies && <p className="muted mt-2">{scheme.policies}</p>}
        </details>
      </section>

      <section className="panel stack">
        <div className={styles.scoreHeading}>
          <h3>Scores</h3>
          <button
            className="link"
            disabled={!Object.keys(plan.estimates).length}
            onClick={() => changePlan({ estimates: {} })}
          >
            <RotateCcw size={15} /> Reset estimates
          </button>
          <p aria-hidden="true">
            {result.ok ? answer(result) : 'Check your scores and grading rules.'}
          </p>
        </div>
        <p className="muted">
          Leave unknown scores blank. Zero counts as a score. Lock a prediction to include it in the
          target calculation. Editing estimates never changes actual scores.
        </p>
        {scheme.categories.map((c) => (
          <fieldset className={styles.category} key={c.id}>
            <legend className={c.items.length === 1 && c.items[0].name === c.name ? 'sr-only' : ''}>
              {c.name}
              {scheme.mode === 'weighted' && ' · ' + c.weight + '%'}
            </legend>
            {c.items.map((item) => {
              const id = item.id
              const omitted = exempt.includes(id)
              const score = actual[id]
              const estimate = score === undefined ? plan.estimates[id] : undefined
              return (
                <div className={styles.row} key={id}>
                  <div className={styles.item}>
                    <strong>{item.name}</strong>
                    <p className="muted">
                      Out of {item.points}
                      {result.ok && !omitted && ' · ' + result.shares[id] + '% of grade'}
                    </p>
                  </div>
                  <label>
                    Actual score
                    <input
                      aria-label={'Actual score for ' + item.name}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      max={item.points}
                      value={score ?? ''}
                      placeholder="Ungraded"
                      disabled={omitted}
                      onChange={(e) => record(id, number(e.target))}
                    />
                  </label>
                  <label>
                    Predicted score
                    <input
                      aria-label={'Predicted score for ' + item.name}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      max={item.points}
                      value={estimate?.score ?? ''}
                      placeholder="Unknown"
                      disabled={omitted || score !== undefined}
                      onChange={(e) => predict(id, number(e.target), estimate?.locked)}
                    />
                  </label>
                  <div className={styles.options}>
                    <label className="check">
                      <input
                        aria-label={'Lock estimate for ' + item.name}
                        type="checkbox"
                        checked={!!estimate?.locked && !omitted}
                        disabled={omitted || !estimate}
                        onChange={(e) => predict(id, estimate?.score, e.target.checked)}
                      />
                      Lock
                    </label>
                    <label className="check">
                      <input
                        aria-label={'Exempt ' + item.name}
                        type="checkbox"
                        checked={omitted}
                        onChange={(e) =>
                          update({
                            exempt: e.target.checked
                              ? [...exempt, id]
                              : exempt.filter((k) => k !== id),
                          })
                        }
                      />
                      Exempt
                    </label>
                  </div>
                </div>
              )
            })}
          </fieldset>
        ))}
      </section>

      <section className="panel stack">
        <h3>Compare scenarios</h3>
        <p className="muted">
          Save your target, estimates and locks. Every comparison uses your latest actual scores,
          exemptions and grading rules.
        </p>
        <form
          className={styles.save}
          onSubmit={(event) => {
            event.preventDefault()
            if (!result.ok) return
            if (
              !name.trim() ||
              scenarios.some((s) => s.name.toLowerCase() === name.trim().toLowerCase())
            ) {
              fail('Choose a unique scenario name.')
              return
            }
            update({
              scenarios: [...scenarios, { id: crypto.randomUUID(), name: name.trim(), plan }],
            })
            setName('')
          }}
        >
          <label>
            Scenario name
            <input
              maxLength={64}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Study plan A"
              required
            />
          </label>
          <button className="secondary" disabled={!result.ok}>
            Save scenario
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
        {scenarios.map((s) => {
          const other = calculate(scheme, book, s.plan)
          return (
            <div key={s.id} className={styles.scenario}>
              <div>
                <strong>{s.name}</strong>
                {other.ok ? (
                  <>
                    <p>
                      Target {other.target}% · {answer(other)}
                    </p>
                    <p className="muted">
                      {other.impossible ? 'Unreachable · ' : ''}Projected{' '}
                      {other.projected === undefined ? '—' : other.projected + '%'} · Range{' '}
                      {other.floor}%–{other.ceiling}%
                    </p>
                  </>
                ) : (
                  <p className="muted">{other.issue}</p>
                )}
              </div>
              <div className="flex gap-3 items-center">
                <button
                  className="link"
                  aria-label={'Load ' + s.name}
                  onClick={() => update({ plan: s.plan })}
                >
                  Load
                </button>
                <button
                  className="icon"
                  aria-label={'Delete ' + s.name}
                  onClick={() =>
                    update({ scenarios: scenarios.filter((entry) => entry.id !== s.id) })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}
