import assert from 'node:assert/strict'
import { test } from 'node:test'
import { initialStudy, studySchedule, studySchema } from '../lib/study'
import type { Data, Task } from '../lib/types'

const today = '2030-10-04'
const at = (time: string) => Date.parse(today + 'T' + time + ':00-04:00')
const item = (id: string, time = '21:00'): Task => ({
  id,
  title: 'Lab ' + id,
  kind: 'Assignment',
  courseId: 'cs',
  due: new Date(at(time)).toISOString(),
  done: false,
  confirmed: false,
  notes: '',
  sources: [],
})
function setup() {
  const plan = { ...initialStudy(), focus: 90, pause: 0, minutes: { a: 90, b: 60 } }
  const data: Data = {
    courses: [
      {
        code: 'CS 101',
        id: 'cs',
        color: '#888',
        name: 'Computer Science',
        zone: 'America/New_York',
        study: plan,
      },
    ],
    tasks: [item('a'), item('b')],
    changes: [],
    leads: [],
    started: true,
    theme: 'system',
  }
  return { data, plan, run: () => studySchedule(data, 'cs', at('18:00')) }
}

test('two hours of availability cannot cover 150 minutes of work due at 9 PM', () => {
  const { data, plan, run } = setup()
  const input = structuredClone(data)
  assert.deepEqual(run().shortfalls, [{ taskId: 'b', minutes: 30, reason: 'short' }])
  assert.equal(run().sessions[0].start, at('19:00'))
  assert.equal(run().sessions[1].end, at('21:00'))
  assert.deepEqual(data, input)
  plan.pause = 5
  assert.equal(run().shortfalls[0].minutes, 35)
})

test('classes, overnight sleep, other exams and locked or completed study time remain reserved', () => {
  const { data, plan, run } = setup()
  plan.busy = [
    { reason: 'Class', weekday: 5, start: '19:00', end: '19:20' },
    { reason: 'Sleep', weekday: 0, start: '20:40', end: '07:00' },
  ]
  data.tasks.push({
    ...item('exam', '19:50'),
    kind: 'Midterm',
    end: new Date(at('20:10')).toISOString(),
  })
  assert.deepEqual(
    run().sessions.map((s) => [s.start, s.end]),
    [
      [at('19:20'), at('19:50')],
      [at('20:10'), at('20:40')],
    ],
  )
  plan.fixed.push(
    { taskId: 'a', start: at('19:20'), end: at('19:50'), completed: true },
    { taskId: 'a', start: at('20:10'), end: at('20:40') },
  )
  data.tasks[0] = item('a', '20:00')
  assert.equal(run().sessions[0].completed, true)
  assert.equal(run().sessions[1].conflict, true)
  assert.equal(run().shortfalls[0].minutes, 60)
})

test('unlocked proposals move after rescheduling, without modifying the task or inventing a due date', () => {
  const { data, run } = setup()
  data.tasks[0] = item('a', '19:30')
  assert.equal(run().sessions[0].end, at('19:30'))
  data.tasks[0].due = '2030-10-05T23:30:00Z'
  assert.equal(run().sessions[0].taskId, 'b')
  data.tasks[0].due = ''
  assert.equal(run().shortfalls[0].reason, 'missing')
  data.tasks[0].due = today
  assert.equal(run().shortfalls[0].reason, 'short')
  data.tasks[0].done = true
  assert.equal(run().shortfalls.length, 0)
})

test('other courses cannot double-book available time and demo records are isolated', () => {
  const { data, run } = setup()
  data.courses.push({
    ...data.courses[0],
    id: 'different',
    study: { ...initialStudy(), minutes: { x: 30 }, pause: 0 },
  })
  data.tasks.push({ ...item('x', '19:30'), courseId: 'different' })
  assert.equal(run().sessions[0].start, at('19:30'))
  data.courses[1].demo = true
  data.tasks[2].demo = true
  assert.equal(run().sessions[0].start, at('19:00'))
  assert.equal(studySchema.safeParse(data.courses[0].study).success, true)
  assert.equal(studySchema.safeParse({ ...initialStudy(), focus: 0 }).success, false)
})
