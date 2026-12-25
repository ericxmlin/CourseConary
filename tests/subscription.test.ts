import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DateTime } from 'luxon'
import { findMatch, parseCalendar, parseSubscription } from '../lib/imports'

const original = readFileSync('tests/fixtures/lab-original.ics', 'utf8')
const moved = readFileSync('tests/fixtures/lab-rescheduled.ics', 'utf8')
function feed(...lines: string[]) {
  return parseSubscription(
    ['BEGIN:VCALENDAR', 'VERSION:2.0', ...lines, 'END:VCALENDAR'].join('\r\n'),
    'Canvas',
  )
}
function event(...lines: string[]) {
  return ['BEGIN:VEVENT', 'UID:example', ...lines, 'END:VEVENT'].join('\r\n')
}
test('V3 fixtures preserve course mapping, source and series identity across changed deadlines', () => {
  const [[initial], [changed]] = [original, moved].map((body) => parseSubscription(body, 'Canvas'))
  assert.equal(initial.courseCode, 'CS 101')
  assert.equal(initial.task.title, 'Lab 3')
  assert.equal(initial.task.sources[0].url, 'https://courses.example.edu/cs101/lab-3')
  assert.equal(initial.task.sources[0].sequence, 0)
  assert.equal(changed.task.sources[0].sequence, 1)
  assert.deepEqual(
    [initial, changed].map(({ task }) =>
      DateTime.fromISO(task.due, { zone: 'America/New_York' }).toFormat('yyyy-LL-dd HH:mm'),
    ),
    ['2030-10-04 20:00', '2030-10-06 20:00'],
  )
  initial.task.sources[0].connectionId = 'one'
  changed.task.sources[0].connectionId = 'one'
  changed.task.sources[0].name = 'Updated label'
  assert.equal(findMatch([initial.task], changed.task).exact, initial.task)
  changed.task.sources[0].connectionId = 'two'
  assert.equal(findMatch([initial.task], changed.task).exact, undefined)
  assert.equal(
    findMatch([initial.task], parseCalendar(original, 'Canvas')[0].task).exact,
    undefined,
  )
})

test('recurring office hours stay local through DST, with one moved and one cancelled instance', () => {
  const base = event(
    'SUMMARY:Quiz 3 [CS 101]',
    'DTSTART;TZID=America/New_York:20301018T130000',
    'DTEND;TZID=America/New_York:20301018T133000',
    'RRULE:FREQ=WEEKLY;COUNT=4;BYDAY=FR',
    'EXDATE;TZID=America/New_York:20301025T130000',
    'RDATE;TZID=America/New_York:20301115T130000,20301122T130000',
  )
  const items = feed(base)
  assert.deepEqual(
    items.map((i) => i.task.due.slice(0, 16)),
    [
      '2030-10-18T13:00',
      '2030-11-01T13:00',
      '2030-11-08T13:00',
      '2030-11-15T13:00',
      '2030-11-22T13:00',
    ],
  )
  assert.equal(items[0].task.due.slice(-6), '-04:00')
  assert.equal(items[2].task.due.slice(-6), '-05:00')
  assert.equal(items[3].task.end?.slice(0, 16), '2030-11-15T13:30')
  const updated = feed(
    event('RECURRENCE-ID:20301101T170000Z', 'SEQUENCE:3', 'DTSTART:20301101T190000Z'),
    base,
    event('RECURRENCE-ID;TZID=America/New_York:20301108T130000', 'STATUS:CANCELLED'),
    event('RECURRENCE-ID:20301101T170000Z', 'SEQUENCE:1', 'DTSTART:20301101T180000Z'),
  )
  assert.equal(updated.length, 5)
  assert.deepEqual(
    items.map((i) => i.task.sources[0].externalId),
    updated.map((i) => i.task.sources[0].externalId),
  )
  assert.equal(updated[1].task.due.slice(0, 16), '2030-11-01T19:00')
  assert.equal(updated[1].task.title, 'Quiz 3')
  assert.equal(updated[1].courseCode, 'CS 101')
  assert.equal(updated[2].task.cancelled, true)
  assert.equal(new Set(updated.map((i) => i.task.id)).size, 5)
})

test('UTC end bounds, DATE values, floating time, undated items and explicit cancellations stay distinct', () => {
  const bounded = feed(
    'X-WR-TIMEZONE:America/New_York',
    event('DTSTART:20301018T130000', 'RRULE:FREQ=WEEKLY;UNTIL=20301108T175959Z'),
  )
  assert.equal(bounded.length, 3)
  const dates = feed(
    event('DTSTART;VALUE=DATE:20301018', 'RRULE:FREQ=DAILY;COUNT=2', 'RDATE;VALUE=DATE:20301025'),
  )
  assert.deepEqual(
    dates.map((i) => i.task.due),
    ['2030-10-18', '2030-10-19', '2030-10-25'],
  )
  assert.match(dates[1].warnings.join(' '), /Time TBD/)
  assert.equal(feed(event('DTSTART:20301018T130000'))[0].task.due, '')
  assert.equal(feed(event('SUMMARY:Undated lab'))[0].task.due, '')
  assert.equal(feed('METHOD:CANCEL', event('SEQUENCE:2'))[0].task.cancelled, true)
  assert.deepEqual(feed(), [])
})

test('unsupported or truncated schedules fail before returning partial results', () => {
  assert.throws(() => parseSubscription(original.slice(0, -30), 'Canvas'))
  assert.throws(() => feed(event('DTSTART:20301101T180000Z', 'RRULE:FREQ=DAILY;COUNT=1000000')))
  assert.throws(() => feed(event('DTSTART:20301101T180000Z', 'RRULE:FREQ=SECONDLY')))
  assert.throws(() => feed(event('DTSTART;TZID=Unknown/Campus:20301101T180000')))
  assert.throws(() => feed(event('DTSTART:20300230T180000Z')))
  assert.throws(() =>
    feed(event('DTSTART:20301101T180000Z', 'RRULE:FREQ=DAILY;INTERVAL=7;BYDAY=MO;COUNT=4')),
  )
})

test('private subscription links are excluded from the source, notes and preview', () => {
  const privateLink = 'https://school.example.edu/feeds/calendars/PRIVATE.ics'
  const items = feed(
    'X-WR-CALNAME:' + privateLink,
    event(
      'SUMMARY:CS 101 Lab 1',
      'URL:' + privateLink,
      'DESCRIPTION:Source ' + privateLink,
      'LOCATION:' + privateLink,
      'DTSTART:20301101T180000Z',
    ),
  )
  assert.equal(items[0].task.sources[0].url, undefined)
  assert.doesNotMatch(JSON.stringify(items), /PRIVATE/)
})
