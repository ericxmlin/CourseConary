import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { extractSyllabus } from '../lib/syllabus'
import { applySyllabus, issues } from '../lib/syllabus-review'
import { blankGrades } from '../lib/grades'
import type { Course, Data } from '../lib/types'
test('Syllabus changes preserve actual marks and exam identities across confirmations', () => {
  const course: Course = { id: 'cs', code: 'CS 101', name: 'Science', color: '#123456' }
  const initial: Data = {
    courses: [course],
    tasks: [],
    leads: [30],
    theme: 'dark',
    started: true,
    changes: [],
  }
  const text = readFileSync('tests/fixtures/syllabus.txt', 'utf8')
  const draft = extractSyllabus(text, 'UTC')
  assert.deepEqual(issues(draft.scheme), [])
  const first = applySyllabus(initial, course, draft, ['new', 'new'], true)
  assert.equal(initial.tasks.length, 0)
  assert.equal(first.tasks.length, 2)
  first.tasks[0].done = true
  first.tasks[0].notes = 'Room checked'
  const grades = blankGrades(),
    hw = draft.scheme.categories[0].items[0].id
  grades.actual[hw] = 95
  first.courses[0].academic!.grades = grades
  const replacement = extractSyllabus(
    text.replace('December 11', 'December 13').replace('at least 89', 'at least 90'),
    'UTC',
  )
  const second = applySyllabus(first, first.courses[0], replacement, ['new', 'new'], true)
  assert.equal(second.tasks.length, 2)
  assert.equal(second.tasks[0].id, first.tasks[0].id)
  assert.equal(second.tasks[0].done, true)
  assert.equal(second.tasks[0].notes, 'Room checked')
  assert.equal(second.changes.length, 1)
  assert.equal(second.courses[0].academic?.history?.[0].scale.A, 89)
  assert.equal(second.courses[0].academic?.grades?.actual[hw], 95)
  const invalid = structuredClone(draft)
  invalid.scheme.categories[0].weight = 30
  assert.throws(() => applySyllabus(first, first.courses[0], invalid, [], true))
})
