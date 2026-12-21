import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { Settings } from 'luxon'
import { demo } from '../lib/demo'
import {
  clock,
  compareTasks,
  dayOf,
  formatDue,
  groupOf,
  remaining,
  reminderLead,
  reminders,
} from '../lib/time'
import type { Task } from '../lib/types'

const previousZone = Settings.defaultZone
Settings.defaultZone = 'America/New_York'
after(() => {
  Settings.defaultZone = previousZone
})

function makeTask(due: string, fields: Partial<Task> = {}): Task {
  return {
    id: 'lab',
    courseId: 'cs',
    title: 'Lab 3',
    kind: 'Assignment',
    notes: '',
    done: false,
    confirmed: false,
    sources: [{ type: 'Manual', name: 'Manual' }],
    due,
    ...fields,
  }
}

test('local time and local date follow the same device zone', () => {
  const deadline = '2026-12-26T02:00:00Z'
  assert.equal(dayOf(deadline), '2026-12-25')
  assert.equal(clock(deadline), '9:00 PM EST')
  assert.match(formatDue(deadline), /^Fri, Dec 25(, 2026)?, 9:00 PM EST$/)
  assert.equal(clock('2026-08-24T12:30:00Z'), '8:30 AM EDT')
})

test('day groups use local midnights, including a 23-hour day and the seven-day boundary', () => {
  const now = Date.parse('2026-03-08T00:05:00-05:00')
  assert.equal(groupOf('2026-03-08T05:04:59Z', now), 'Overdue')
  assert.equal(groupOf('2026-03-09T03:59:59Z', now), 'Today')
  assert.equal(groupOf('2026-03-09T04:00:00Z', now), 'Tomorrow')
  assert.equal(groupOf('2026-03-10', now), 'Upcoming')
  assert.equal(groupOf('2026-03-15T23:59:59-04:00', now), 'Upcoming')
  assert.equal(groupOf('2026-03-16T00:00:00-04:00', now), 'Later')
})

test('Time TBD stays on its calendar date without a made-up cutoff or alert', () => {
  const date = '2026-01-01'
  const now = Date.parse('2026-01-01T23:59:59-05:00')
  assert.equal(dayOf(date), date)
  assert.equal(clock(date), 'Time TBD')
  assert.equal(remaining(date, now), 'Time TBD')
  assert.equal(groupOf(date, now), 'Today')
  assert.equal(groupOf(date, now + 1000), 'Overdue')
  assert.deepEqual(reminders([makeTask(date)], [1440], now - 86_400_000), [])
  const sorted = [date, '2026-01-02', '2026-01-02T04:59:59Z', '2026-01-02T05:00:00Z']
    .map((due) => makeTask(due))
    .sort(compareTasks)
  assert.deepEqual(
    sorted.map((t) => t.due),
    ['2026-01-02T04:59:59Z', date, '2026-01-02T05:00:00Z', '2026-01-02'],
  )
})

test('countdowns use elapsed time, including the repeated hour on a 25-hour day', () => {
  const now = Date.parse('2026-11-01T01:05:00-04:00')
  const due = '2026-11-01T01:25:00-05:00'
  assert.equal(remaining(due, now), '1h 20m left')
  assert.equal(remaining(due, Date.parse(due) + 60_000), '1m overdue')
  assert.equal(remaining(due, Date.parse(due) - 500), '<1m left')
  assert.equal(remaining(due, Date.parse(due)), 'Due now')
})

test('overlapping leads yield one reminder and rescheduling immediately invalidates it', () => {
  const leads = [60, 1440, 60]
  const friday = makeTask('2026-12-25T20:00:00-05:00')
  const now = Date.parse('2026-12-25T19:00:00-05:00')
  assert.equal(reminderLead(friday, leads, now - 1), 1440)
  assert.equal(reminderLead(friday, leads, now), 60)
  assert.deepEqual(reminders([friday, friday], leads, now), [friday])
  const sunday = { ...friday, due: '2026-12-27T20:00:00-05:00' }
  assert.deepEqual(reminders([sunday], leads, now), [])
  assert.deepEqual(reminders([sunday], leads, now + 48 * 3_600_000), [sunday])
  assert.deepEqual(reminders([friday], [], now), [])
})

test('completion, confirmation and elapsed deadlines suppress reminders even during a late window', () => {
  const task = makeTask('2026-10-02T17:00:00Z', { late: '2026-10-03T17:00:00Z' })
  const now = Date.parse(task.due) - 60_000
  assert.deepEqual(reminders([{ ...task, done: true }], [60], now), [])
  assert.deepEqual(reminders([{ ...task, confirmed: true }], [60], now), [])
  assert.deepEqual(reminders([task], [60], now), [task])
  assert.deepEqual(reminders([task], [1440], now + 61_000), [])
})

test('the demo is clearly fictional and relative to today, even close to local midnight', () => {
  for (const stamp of ['2026-03-07T07:15:00-05:00', '2026-12-31T23:59:58-05:00']) {
    const now = Date.parse(stamp)
    const { courses, tasks, changes } = demo(now)
    assert.equal(courses.length, 3)
    assert.ok(courses.every((course) => course.demo))
    assert.ok(
      tasks.every((t) => t.demo && !t.done && !t.confirmed && t.sources.every((s) => s.type === 'Demo')),
    )
    assert.deepEqual(
      tasks.map((t) => groupOf(t.due, now)),
      ['Today', 'Today', 'Tomorrow', 'Tomorrow', 'Upcoming', 'Upcoming', 'Upcoming'],
    )
    const exam = tasks.find((t) => t.kind === 'Midterm')
    assert.match(exam?.location ?? '', /Room \d+/)
    assert.ok(exam?.end && Date.parse(exam.end) > Date.parse(exam.due))
    assert.equal(changes[0].after, tasks.find((t) => t.id === changes[0].taskId)?.due)
    assert.notEqual(changes[0].before, changes[0].after)
  }
})
