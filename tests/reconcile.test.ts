import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reconcile, resolve } from '../server/reconcile'
import { source } from '../server/sync'
import type { Data, Task } from '../lib/types'

function candidate(type: 'Canvas' | 'Calendar', due: string) {
  const task: Task = {
    id: crypto.randomUUID(),
    courseId: 'cs',
    title: 'Lab 3',
    due,
    kind: 'Assignment',
    done: false,
    confirmed: type === 'Canvas',
    notes: '',
    sources: [
      {
        type,
        name: type,
        externalId: type === 'Canvas' ? 'assignment:42' : 'assignment-42',
        personal: type === 'Canvas',
        originalTime: due,
        url: 'https://school.example.edu/courses/7/assignments/42',
      },
    ],
  }
  return { task, warnings: [] }
}
test('Canvas extension beats general calendar deadline after reviewed merge, preserving personal work', () => {
  const calendar = source('calendar', 'Canvas iCal', ['cs']),
    api = source('canvas', 'Official Canvas', ['cs'])
  const initial: Data = {
    tasks: [],
    courses: [{ id: 'cs', code: 'CS', color: '#333333', name: 'CS' }],
    changes: [],
    leads: [],
    started: true,
    theme: 'dark',
  }
  let data = reconcile(initial, calendar, [candidate('Calendar', '2030-10-04')])
  const first = data.tasks[0]
  first.notes = 'Personal note'
  first.sources.push({
    name: 'Gradescope',
    type: 'Manual',
    submissionUrl: 'https://www.gradescope.com/courses/7/assignments/42',
  })
  data = reconcile(data, api, [candidate('Canvas', '2030-10-06')])
  assert.equal(api.pending, 1)
  assert.equal(data.tasks.length, 1)
  assert.equal(data.tasks[0].due, '2030-10-04')
  data = resolve(data, api, 'assignment:42', first.id, false)
  data = reconcile(data, calendar, [candidate('Calendar', '2030-10-05')])
  assert.equal(data.tasks[0].due, '2030-10-06')
  assert.equal(data.tasks[0].notes, first.notes)
  assert.equal(data.tasks[0].confirmed, true)
  assert.equal(data.tasks[0].done, false)
  assert.equal(data.tasks[0].sources[1].submissionUrl, first.sources[1].submissionUrl)
  assert.equal(data.tasks[0].sources.length, 3)
  assert.equal(data.changes.length, 1)
  assert.equal(data.tasks[0].id, first.id)
})

function empty(): Data {
  return {
    tasks: [],
    courses: [{ id: 'cs', code: 'CS', color: '#333333', name: 'CS' }],
    changes: [],
    leads: [],
    started: true,
    theme: 'dark',
  }
}

test('Canvas reconnection keeps prior evidence without blocking the new effective deadline', () => {
  const old = source('canvas', 'Old Canvas', ['cs'])
  const calendar = source('calendar', 'iCal', ['cs'])
  const current = source('canvas', 'Reconnected Canvas', ['cs'])
  const active = new Set([calendar.id, current.id])
  let data = reconcile(empty(), old, [candidate('Canvas', '2030-10-06')])
  const id = data.tasks[0].id
  data = reconcile(data, calendar, [candidate('Calendar', '2030-10-05')], active)
  data = resolve(data, calendar, 'assignment-42', id, false, undefined, active)
  assert.equal(data.tasks[0].due, '2030-10-05')
  data = reconcile(data, current, [candidate('Canvas', '2030-10-08')], active)
  data = resolve(data, current, 'assignment:42', id, false, undefined, active)
  data = reconcile(data, current, [candidate('Canvas', '2030-10-09')], active)
  data = reconcile(data, calendar, [candidate('Calendar', '2030-10-07')], active)
  assert.equal(data.tasks.length, 1)
  assert.equal(data.tasks[0].id, id)
  assert.equal(data.tasks[0].due, '2030-10-09')
  assert.equal(
    data.tasks[0].sources.find((s) => s.connectionId === old.id)?.originalTime,
    '2030-10-06',
  )
  assert.equal(
    data.tasks[0].sources.find((s) => s.connectionId === current.id)?.originalTime,
    '2030-10-09',
  )
})

test('manual corrections and keep-date choices survive repeat checks until the next reviewed change', () => {
  for (const keep of [true, false]) {
    const calendar = source('calendar', 'iCal', ['cs'])
    const api = source('canvas', 'Canvas API', ['cs'])
    let data = reconcile(empty(), calendar, [candidate('Calendar', '2030-10-04')])
    const id = data.tasks[0].id
    data = reconcile(data, api, [candidate('Canvas', '2030-10-06')])
    data = resolve(data, api, 'assignment:42', id, keep, keep ? undefined : '2030-10-07')
    const selected = keep ? '2030-10-04' : '2030-10-07'
    data = reconcile(data, api, [candidate('Canvas', '2030-10-06')])
    assert.equal(data.tasks[0].due, selected)
    assert.equal(api.pending, 0)
    data = reconcile(data, api, [candidate('Canvas', '2030-10-09')])
    assert.equal(data.tasks[0].due, selected)
    assert.equal(api.pending, 1)
    data = resolve(data, api, 'assignment:42', id, false)
    assert.equal(data.tasks[0].due, '2030-10-09')
    data.tasks[0].due = '2030-10-11'
    data = reconcile(data, api, [candidate('Canvas', '2030-10-09')])
    assert.equal(data.tasks[0].due, '2030-10-11')
  }
})
