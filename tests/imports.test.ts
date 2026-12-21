import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DateTime } from 'luxon'
import { applyImport, findMatch, parseAnnouncement, parseCalendar } from '../lib/imports'
import { reminders } from '../lib/time'
import type { Data } from '../lib/types'

const example = readFileSync('public/sample.ics', 'utf8')
const gradescope = 'https://www.gradescope.com/courses/4/assignments/3/submit'
const empty: Data = {
  courses: [],
  tasks: [],
  changes: [],
  leads: [60],
  theme: 'system',
  started: true,
}

function fromSample(text = example) {
  const [item] = parseCalendar(text, 'Canvas')
  return { ...item.task, courseId: 'cs' }
}

test('calendar preview preserves provenance and the source zone, not the browser offset', () => {
  const [item] = parseCalendar(example, 'Canvas')
  const { task } = item
  assert.equal(item.courseCode, 'CS 101')
  assert.equal(task.title, 'Lab 3')
  assert.equal(task.sources[0].externalId, 'cs101-lab3@example.edu')
  assert.equal(task.sources[0].name, 'Canvas')
  assert.equal(task.sources[0].originalTime, '2026-12-25T18:00:00')
  assert.equal(task.sources[0].zone, 'America/New_York')
  assert.equal(Date.parse(task.due), Date.parse('2026-12-25T23:00:00Z'))
  const summer = fromSample(example.replace('20261225', '20260703'))
  assert.equal(Date.parse(summer.due), Date.parse('2026-07-03T22:00:00Z'))
})

test('reimport deduplicates and reschedules reminders without overwriting private fields', () => {
  const first = { ...fromSample(), notes: 'Review the exercises' }
  const saved = applyImport(empty, first)
  const same = applyImport(saved, fromSample())
  assert.equal(same.tasks.length, 1)
  assert.deepEqual(same.changes, [])
  const friday = Date.parse('2026-12-25T22:30:00Z')
  const sunday = Date.parse('2026-12-27T22:30:00Z')
  const shifted = fromSample(example.replace('20261225', '20261227'))
  const moved = applyImport(same, shifted)
  assert.equal(moved.tasks.length, 1)
  assert.equal(moved.tasks[0].id, first.id)
  assert.equal(moved.tasks[0].sources.length, 1)
  assert.equal(moved.tasks[0].notes, first.notes)
  assert.equal(moved.changes.length, 1)
  assert.equal(moved.changes[0].before, first.due)
  assert.equal(moved.changes[0].after, shifted.due)
  assert.equal(reminders(saved.tasks, saved.leads, friday).length, 1)
  assert.equal(reminders(moved.tasks, moved.leads, friday).length, 0)
  assert.equal(reminders(moved.tasks, moved.leads, sunday).length, 1)

  const completed = applyImport(empty, { ...first, done: true })
  const updated = applyImport(completed, shifted)
  assert.equal(updated.tasks[0].done, true)
  assert.equal(updated.tasks[0].confirmed, false)
  assert.equal(reminders(updated.tasks, updated.leads, sunday).length, 0)
})

test('identity includes calendar and UID, even for identical task titles', () => {
  const original = fromSample()
  const [other] = parseCalendar(example, 'Department')
  assert.equal(findMatch([original], other.task).exact, undefined)
  assert.equal(findMatch([original], fromSample(example.replace('lab3@', 'new@'))).exact, undefined)
  assert.equal(findMatch([{ ...original, demo: true }], fromSample()).exact, undefined)
  assert.equal(findMatch([original], { ...other.task, courseId: 'else' }).possible.length, 0)
  assert.equal(findMatch([original], { ...other.task, title: 'Lab 30' }).possible.length, 0)
})

test('cross-platform conflicts require a merge decision and retain both link purposes', () => {
  const first = { ...fromSample(), done: true, notes: 'Need slides' }
  const saved = applyImport(empty, first)
  const { task } = parseAnnouncement('CS 101 Lab 3 due 2026-12-27 at 9pm', gradescope)
  // The student explicitly confirms that this link is for submission.
  assert.equal(task.sources[0].submissionUrl, undefined)
  task.sources[0].submissionUrl = gradescope
  const match = findMatch(saved.tasks, task)
  assert.equal(match.exact, undefined)
  assert.deepEqual(match.possible, [first])
  assert.equal(applyImport(saved, task).tasks.length, 2)
  const merged = applyImport(saved, task, first.id)
  assert.equal(merged.tasks.length, 1)
  const [updated] = merged.tasks
  assert.equal(updated.notes, first.notes)
  assert.equal(updated.courseId, 'cs')
  assert.equal(updated.done, true)
  assert.equal(updated.confirmed, false)
  assert.equal(updated.sources[0].url, 'https://example.edu/cs101/lab3')
  assert.equal(updated.sources[1].submissionUrl, gradescope)
  assert.equal(updated.sources[1].name, 'Gradescope')
  assert.equal(updated.due, task.due)
  assert.equal(merged.changes[0].before, first.due)
  assert.equal(merged.changes[0].after, task.due)
  assert.equal(applyImport(merged, fromSample()).tasks[0].sources.length, 2)
})

function event(...fields: string[]) {
  return ['BEGIN:VEVENT', 'UID:42', ...fields, 'END:VEVENT'].join('\r\n')
}

function calendar(...items: string[]) {
  return parseCalendar(['BEGIN:VCALENDAR', ...items, 'END:VCALENDAR'].join('\r\n'), 'Campus')
}

test('UTC exam range, escaped location, unfolded title, and date-only values', () => {
  const [exam] = calendar(
    event(
      'SUMMARY:[CS 101] Midte',
      ' rm',
      'LOCATION:West Hall\\, Room 17',
      'DTSTART:20270101T013000Z',
      'DTEND:20270101T023000Z',
    ),
  )
  assert.equal(exam.task.kind, 'Midterm')
  assert.equal(exam.task.location, 'West Hall, Room 17')
  assert.equal(Date.parse(exam.task.end!), Date.parse('2027-01-01T02:30:00Z'))
  assert.equal(exam.task.sources[0].zone, 'UTC')
  const [noTime] = calendar(event('DTSTART;VALUE=DATE:20270202', 'DTEND;VALUE=DATE:20270203'))
  assert.equal(noTime.task.due, '2027-02-02')
  assert.equal(noTime.task.end, undefined)
  assert.match(noTime.warnings.join(' '), /Time TBD/)
  assert.equal(calendar(event('DTSTART:20270202'))[0].task.due, '2027-02-02')
})

test('floating time is local and flagged. Invalid and DST-shifted times require correction', () => {
  const [floating] = calendar(event('DTSTART:20261225T180000'))
  assert.equal(DateTime.fromISO(floating.task.due).hour, 18)
  assert.match(floating.warnings.join(' '), /No time zone/)
  for (const start of [
    'DTSTART;TZID=America/New_York:20260308T023000',
    'DTSTART;TZID=Unknown/Campus:20261212T193000',
    'DTSTART:20260230T113000Z',
  ]) {
    const [bad] = calendar(event(start))
    assert.equal(bad.task.due, '')
    assert.ok(bad.warnings.length)
  }
  const [repeated] = calendar(event('DTSTART;TZID=America/New_York:20261101T013000'))
  assert.match(repeated.warnings.join(' '), /occurs twice/)
  assert.equal(Date.parse(repeated.task.due), Date.parse('2026-11-01T05:30Z'))
})

test('malformed input never creates tasks. Duplicate revisions use the highest sequence', () => {
  assert.throws(() => parseCalendar('no calendar', 'Canvas'))
  assert.throws(() => calendar())
  assert.throws(() => calendar('BEGIN:VEVENT\r\nDTSTART:20261212T193000Z\r\nEND:VEVENT'))
  const items = calendar(
    event('SEQUENCE:2', 'DTSTART:20261212T193000Z'),
    event('SEQUENCE:1', 'DTSTART:20261211T193000Z'),
  )
  assert.equal(items.length, 1)
  assert.equal(DateTime.fromISO(items[0].task.due, { zone: 'utc' }).day, 12)
})

test('announcement parsing keeps the quoted evidence and exact exam times', () => {
  const passage = 'BIO 212 Midterm on Friday December 25, 2026 9am to 11am PST in Johnson Hall 101.'
  const { task, courseCode } = parseAnnouncement(passage, 'https://example.edu/announcements')
  assert.equal(courseCode, 'BIO 212')
  assert.equal(task.kind, 'Midterm')
  assert.equal(task.location, 'Johnson Hall 101')
  assert.equal(Date.parse(task.due), Date.parse('2026-12-25T17:00Z'))
  assert.equal(Date.parse(task.end!), Date.parse('2026-12-25T19:00Z'))
  assert.equal(task.sources[0].passage, passage)
  assert.equal(task.sources[0].submissionUrl, undefined)
})

test('ambiguous announcements show the passage. Missing dates and times are not invented', () => {
  const ambiguous = parseAnnouncement('Quiz 2 due 3/8 at 6. Room 201.', gradescope)
  assert.match(ambiguous.warnings.join(' '), /3\/8 at 6/)
  assert.equal(ambiguous.task.location, 'Room 201')
  assert.equal(ambiguous.task.kind, 'Quiz')
  const noTime = parseAnnouncement('Lab 3 due 2026-12-25', gradescope)
  assert.equal(noTime.task.due, '2026-12-25')
  assert.equal(parseAnnouncement('Final at 9am', gradescope).task.due, '')
})

test('unsafe source links are omitted or rejected', () => {
  const [item] = calendar(event('URL:javascript:alert(1)'))
  assert.equal(item.task.sources[0].url, undefined)
  assert.throws(() => parseAnnouncement('Lab 3', 'data:text/html,hello'))
  assert.throws(() => parseAnnouncement('Lab 3', 'https://user:example@example.org/'))
})

test('similar titles suggest a merge only at token boundaries and in either order', () => {
  const short = fromSample()
  const long = { ...short, title: 'Lab 3: Binary Search', sources: [] }
  assert.deepEqual(findMatch([long], short).possible, [long])
  assert.deepEqual(findMatch([short], long).possible, [short])
  assert.deepEqual(findMatch([short], { ...long, title: 'Lab 30: Binary Search' }).possible, [])
  assert.deepEqual(findMatch([short], { ...long, title: 'Lab' }).possible, [])
  const hw = { ...short, title: 'Homework 10' }
  assert.deepEqual(findMatch([hw], { ...long, title: 'HW10' }).possible, [hw])
})

test('calendar and announcement fixed offsets are independent of the device clock', () => {
  const [item] = calendar(event('DTSTART;TZID=UTC+8:20261225T180000'))
  assert.equal(Date.parse(item.task.due), Date.parse('2026-12-25T10:00Z'))
  assert.equal(item.task.sources[0].zone, 'UTC+8')
  const utc8 = parseAnnouncement('Lab 3 due 2026-12-25 18:00 UTC+8', gradescope)
  assert.equal(Date.parse(utc8.task.due), Date.parse(item.task.due))
  const halfHour = parseAnnouncement('Lab 3 due 2026-12-25 18:00 UTC+05:30', gradescope)
  assert.equal(Date.parse(halfHour.task.due), Date.parse('2026-12-25T12:30Z'))
})

test('multi-line announcements keep the course and project title, including prepositions', () => {
  const { task, courseCode } = parseAnnouncement(
    'CS101\nFinal project on search\nDue Friday, December 25 2026 at 18:00 Asia/Shanghai',
    gradescope,
  )
  assert.equal(task.kind, 'Project')
  assert.equal(task.title, 'Final project on search')
  assert.equal(courseCode, 'CS 101')
  assert.equal(task.sources[0].zone, 'Asia/Shanghai')
  assert.equal(Date.parse(task.due), Date.parse('2026-12-25T10:00Z'))
})

test('calendar tasks prefer DUE, ignore cancellations and flag unsupported repeats', () => {
  const [todo] = calendar(
    event('STATUS:CANCELLED'),
    'BEGIN:VTODO\r\nUID:43\r\nDTSTART:20261224T150000Z\r\nDUE:20261225T150000Z\r\nEND:VTODO',
  )
  assert.equal(Date.parse(todo.task.due), Date.parse('2026-12-25T15:00Z'))
  const [weekly] = calendar(event('DTSTART:20261225T150000Z', 'RRULE:FREQ=WEEKLY'))
  assert.match(weekly.warnings.join(' '), /Repeating/)
})
