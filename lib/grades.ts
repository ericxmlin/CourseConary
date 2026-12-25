import Decimal from 'decimal.js'
import type { Scheme } from './academic'

export type Plan = {
  target?: number
  letter?: string
  estimates: Record<string, { score: number; locked: boolean }>
}

export type GradeBook = {
  actual: Record<string, number>
  exempt: string[]
  plan: Plan
  scenarios: { id: string; name: string; plan: Plan }[]
}

export function blankGrades(): GradeBook {
  return { actual: {}, exempt: [], plan: { target: 90, estimates: {} }, scenarios: [] }
}

// Use a local decimal context. Keep guard digits for repeating item shares and
// round only for display. A minimum is always rounded toward the next hundredth.
const D = Decimal.clone({ precision: 80 })
const display = (n: Decimal) => n.toDecimalPlaces(2).toNumber()
const minimum = (n: Decimal) =>
  n.toSignificantDigits(50).toDecimalPlaces(2, D.ROUND_CEIL).toNumber()
const invalid = (issue: string) => ({ ok: false as const, issue })
const percent = (n: number) => Number.isFinite(n) && n >= 0 && n <= 100
const validScore = (n: number, outOf: number) => Number.isFinite(n) && n >= 0 && n <= outOf

export function calculate(scheme: Scheme, book: GradeBook, plan: Plan = book.plan) {
  if (scheme.unsupported.trim())
    return invalid('Review these rules before calculating a target. ' + scheme.unsupported)
  const target = plan.letter ? scheme.scale[plan.letter] : plan.target
  if (target === undefined || !percent(target))
    return invalid('Set a target from 0 to 100 or choose a confirmed grade cutoff.')
  const byPoints = scheme.mode === 'points'
  const categories = scheme.categories
  if (!categories.length || categories.some((c) => !c.items.length))
    return invalid('Add all expected assessments and their possible points in Syllabus first.')
  if (
    !byPoints &&
    (categories.some((c) => !percent(c.weight)) ||
      !categories.reduce((sum, c) => sum.plus(c.weight), new D(0)).equals(100))
  )
    return invalid('Category weights must total 100%. Review the breakdown in Syllabus.')

  const exempt = new Set(book.exempt)
  const all = categories.flatMap((c) => c.items)
  if (new Set(all.map((item) => item.id)).size !== all.length)
    return invalid('Each assessment must have a unique identity. Review your syllabus.')
  const included = (item: { id: string }) => !exempt.has(item.id)
  if (all.some((item) => included(item) && !(Number.isFinite(item.points) && item.points > 0)))
    return invalid('Confirm each assessment’s possible points before calculating a result.')

  // A points course is one group with a single denominator. Within a weighted
  // category, an exemption redistributes its share to the other items only.
  const groups = byPoints ? [{ name: 'Course', weight: 100, items: all }] : categories
  let earned = new D(0),
    gradedWeight = new D(0)
  let locked = new D(0),
    remaining = new D(0),
    projection = new D(0),
    ungraded = new D(0)
  let missing = 0,
    lockedCount = 0
  const unknowns: { name: string; points: number }[] = []
  const shares: Record<string, number> = Object.create(null)
  for (const group of groups) {
    const items = group.items.filter(included)
    const possible = items.reduce((sum, item) => sum.plus(item.points), new D(0))
    if (possible.isZero() && group.weight)
      return invalid(
        byPoints
          ? 'All work is exempt. No course grade can be calculated.'
          : group.name + ' is fully exempt. Confirm how its weight is redistributed in Syllabus.',
      )
    for (const item of items) {
      const part = (points: number) => new D(points).times(group.weight).div(possible)
      const weight = part(item.points)
      shares[item.id] = display(weight)
      if (weight.isZero()) continue
      const score = book.actual[item.id]
      if (score !== undefined) {
        if (!validScore(score, item.points))
          return invalid(`Enter an actual score between 0 and ${item.points} for ${item.name}.`)
        earned = earned.plus(part(score))
        gradedWeight = gradedWeight.plus(weight)
        continue
      }
      ungraded = ungraded.plus(weight)
      const estimate = plan.estimates[item.id]
      if (estimate) {
        if (!validScore(estimate.score, item.points))
          return invalid(`Enter an estimate between 0 and ${item.points} for ${item.name}.`)
        projection = projection.plus(part(estimate.score))
      } else missing++
      if (estimate?.locked) {
        lockedCount++
        locked = locked.plus(part(estimate.score))
      } else {
        remaining = remaining.plus(weight)
        unknowns.push(item)
      }
    }
  }

  const floor = earned.plus(locked)
  const ceiling = floor.plus(remaining)
  const gap = new D(target).minus(floor)
  // Avoid artifacts at exact equality when several fractional shares sum to
  // a terminating decimal, such as three equally weighted labs.
  const met = floor.toSignificantDigits(50).gte(target)
  const impossible = ceiling.toSignificantDigits(50).lt(target)
  const required = remaining.gt(0) ? (met ? new D(0) : gap.times(100).div(remaining)) : undefined
  const solvePoints = byPoints || unknowns.length === 1
  const possible = unknowns.reduce((sum, item) => sum.plus(item.points), new D(0))

  return {
    ok: true as const,
    target,
    shares,
    current: gradedWeight.gt(0) ? display(earned.times(100).div(gradedWeight)) : undefined,
    earned: display(earned),
    projected: missing ? undefined : display(earned.plus(projection)),
    floor: display(floor),
    ceiling: display(ceiling),
    maximum: display(earned.plus(ungraded)),
    final: ungraded.isZero(),
    lockedCount,
    names: unknowns.map((item) => item.name),
    remaining: display(remaining),
    required: required ? minimum(required) : undefined,
    requiredPoints:
      required && solvePoints ? minimum(required.times(possible).div(100)) : undefined,
    possible: solvePoints && required ? possible.toNumber() : undefined,
    met,
    impossible,
  }
}
