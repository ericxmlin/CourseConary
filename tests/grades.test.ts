import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { extractSyllabus } from '../lib/syllabus'
import assert from 'node:assert/strict'
import type { Scheme } from '../lib/academic'
import { calculate, blankGrades, type GradeBook } from '../lib/grades'

const item = (id: string, points = 100) => ({ id, name: id, points })
const category = (name: string, weight: number, ...items: ReturnType<typeof item>[]) => ({
  name,
  id: name,
  weight,
  items,
})
const course: Scheme = {
  mode: 'weighted',
  categories: [
    category('Homework', 40, item('hw')),
    category('Midterm', 30, item('midterm')),
    category('Final', 30, item('final')),
  ],
  scale: { A: 89 },
  policies: '',
  unsupported: '',
}
function result(book: GradeBook, scheme = course) {
  const value = calculate(scheme, book)
  if (!value.ok) assert.fail(value.issue)
  return value
}
test('weighted course separates actual, predicted, locked and missing work', () => {
  const book = blankGrades()
  book.plan.target = 89
  book.actual.hw = 95
  let state = result(book)
  assert.equal(state.current, 95)
  assert.equal(state.earned, 38)
  assert.equal(state.required, 85)
  assert.equal(state.projected, undefined)
  assert.equal(state.ceiling, 98)
  assert.equal(state.remaining, 60)
  assert.deepEqual(state.names, ['midterm', 'final'])
  book.plan.estimates.midterm = { score: 80, locked: false }
  book.plan.estimates.final = { score: 75, locked: false }
  state = result(book)
  assert.equal(state.projected, 84.5)
  assert.equal(state.required, 85)
  book.plan.estimates.midterm.locked = true
  state = result(book)
  assert.equal(state.required, 90)
  assert.equal(state.earned, 38)
  assert.equal(state.floor, 62)
  assert.equal(state.ceiling, 92)
  assert.equal(state.maximum, 98)
  assert.deepEqual(state.names, ['final'])
  assert.deepEqual({ ...book.actual }, { hw: 95 })
  book.plan.estimates = {}
  assert.equal(result(book).required, 85)
  book.actual.midterm = 80
  state = result(book)
  assert.equal(state.current, 88.57)
  assert.equal(state.earned, 62)
  assert.equal(state.required, 90)
  book.actual.final = 90
  state = result(book)
  assert.equal(state.projected, 89)
  assert.equal(state.final, true)
  assert.equal(state.met, true)
  assert.equal(state.required, undefined)
})
test('zero is recorded, even when a saved forecast would have met the target', () => {
  const book = blankGrades()
  book.actual = { hw: 95, midterm: 0 }
  book.plan.letter = 'A'
  book.plan.estimates.midterm = { score: 100, locked: true }
  const before = structuredClone(book)
  const state = result(book)
  assert.equal(state.impossible, true)
  assert.equal(state.required, 170)
  assert.equal(state.maximum, 68)
  assert.equal(state.lockedCount, 0)
  assert.equal(state.target, 89)
  assert.deepEqual(book, before)
})
test('points, exemptions and a specific assessment minimum in points', () => {
  const scheme: Scheme = {
    ...course,
    mode: 'points',
    categories: [
      category('Labs', 0, item('done', 380)),
      category('Exam', 0, item('final', 120), item('extra', 10)),
    ],
  }
  const book = blankGrades()
  book.exempt = ['extra']
  book.actual.done = 350
  const score = result(book, scheme)
  assert.equal(score.requiredPoints, 100)
  assert.equal(score.possible, 120)
  assert.equal(score.required, 83.34)
  assert.equal(score.earned, 70)
  assert.equal(score.current, 92.11)
  book.plan.estimates.final = { score: 110, locked: true }
  const fixed = result(book, scheme)
  assert.equal(fixed.required, undefined)
  assert.equal(fixed.met, true)
  assert.equal(fixed.final, false)
  assert.equal(fixed.projected, 92)
})
test('partially graded categories allocate only the confirmed share to each item', () => {
  const scheme: Scheme = {
    ...course,
    categories: [
      category('Labs', 20, item('lab1'), item('lab2')),
      category('Other', 80, item('other', 60)),
    ],
  }
  const book = blankGrades()
  assert.equal(result(book, scheme).current, undefined)
  book.actual.lab1 = 80
  assert.equal(result(book, scheme).earned, 8)
  assert.equal(result(book, scheme).shares.lab1, 10)
  book.exempt.push('lab2')
  assert.equal(result(book, scheme).earned, 16)
  assert.equal(result(book, scheme).requiredPoints, 55.5)
  book.exempt.push('lab1')
  assert.equal(calculate(scheme, book).ok, false)
})
test('unsupported rules, bad denominators, unknown scale and missing weights block a minimum', () => {
  const book = blankGrades()
  for (const scheme of [
    { ...course, unsupported: 'Drop the lowest' },
    { ...course, categories: [category('Labs', 90, item('lab1'))] },
    { ...course, categories: [category('Labs', 100, item('lab1', 0))] },
    { ...course, categories: [category('Labs', 100, item('lab1'), item('lab1'))] },
    { ...course, categories: [category('Labs', 100)] },
  ])
    assert.equal(calculate(scheme, book).ok, false)
  book.actual.hw = 101
  assert.equal(calculate(course, book).ok, false)
  book.actual = {}
  book.plan.letter = 'A+'
  assert.equal(calculate(course, book).ok, false)
})
test('repeating shares and secured outcomes do not misstate the target', () => {
  const book = blankGrades()
  const thirds: Scheme = {
    ...course,
    categories: [category('Labs', 100, item('one'), item('two'), item('three'))],
  }
  book.actual = { one: 90, two: 90 }
  assert.equal(result(book, thirds).required, 90)
  book.actual.three = 90
  assert.equal(result(book, thirds).met, true)
  book.plan.target = 50
  delete book.actual.three
  const secured = result(book, thirds)
  assert.equal(secured.required, 0)
  assert.equal(secured.met, true)
  assert.equal(secured.impossible, false)
})

test('the supplied syllabus leads to the same target and stable item IDs on replacement', () => {
  const text = readFileSync('tests/fixtures/syllabus.txt', 'utf8')
  const { scheme } = extractSyllabus(text, 'UTC')
  const [homework, midterm, final] = scheme.categories.map((c) => c.items[0])
  const book = blankGrades()
  book.plan.letter = 'A'
  book.actual[homework.id] = 95
  const first = result(book, scheme)
  assert.equal(first.target, 89)
  assert.equal(first.required, 85)
  book.plan.estimates[midterm.id] = { score: 80, locked: true }
  const replaced = result(book, extractSyllabus(text, 'America/New_York').scheme)
  assert.equal(replaced.required, 90)
  assert.equal(replaced.current, 95)
  assert.deepEqual(replaced.names, [final.name])
})
