import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Store } from '../server/store'
import { readCalendar } from '../server/calendar'
import { Sync, feeds } from '../server/sync'
import { reminders } from '../lib/time'

test('a folded or escaped subscription URL cannot leak through a redirected calendar', () => {
  const original = 'webcal://canvas.example.edu/export/opaque-initial'
  const url = 'https://canvas.example.edu/download/opaque-final,2030'
  const read = (property: string) =>
    readCalendar(
      {
        url,
        type: 'text/calendar',
        body: Buffer.from(
          [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'BEGIN:VEVENT',
            'UID:lab',
            'DTSTART:20301005T000000Z',
            property,
            'END:VEVENT',
            'END:VCALENDAR',
          ].join('\r\n'),
        ),
      },
      original,
    )
  assert.equal(
    read('URL:https://canvas.example.edu/courses/42')[0].task.sources[0].url,
    'https://canvas.example.edu/courses/42',
  )
  for (const property of [
    'URL:' + url,
    'SUMMARY:Lab ' + original.replace('webcal:', 'https:').replace('initial', '\r\n initial'),
    'LOCATION:' + url.replace('final', '\r\n\tfinal'),
    'DESCRIPTION:See ' + url.replace(',', '\\,'),
  ]) {
    assert.throws(() => read(property), {
      message: 'Invalid, incomplete or unsupported calendar. Use an authorized Canvas iCal link.',
    })
  }
})

test('Subscriptions require reviewed mapping, share a fetch, preserve data on failure and retire old deadlines', async () => {
  const store = new Store(':memory:', '05'.repeat(32))
  const a = await store.create('fixture-user', 'example-fixture-password')
  const url = 'https://canvas.example.edu/feeds/calendar/fixture-private.ics'
  a.data.courses.push({ id: 'cs', code: 'CS 101', name: 'Computer Science', color: '#eeeeee' })
  store.save(a)
  let body = readFileSync('tests/fixtures/lab-original.ics'),
    requests = 0
  const sync = new Sync(store, async () => {
    requests++
    return { url, body, type: 'text/calendar' }
  })
  const op = (name: string, i: Record<string, unknown> = {}) =>
    sync.action(store.get(a.id), 'first', name, i)
  const draft = await op('previewFeed', { url })
  assert.ok('items' in draft)
  assert.equal(draft.items[0].code, 'CS 101')
  assert.equal(store.get(a.id).data.tasks.length, 0)
  const args = { draft: draft.id, mapping: [['CS 101', 'cs']] }
  await assert.rejects(() => sync.action(store.get(a.id), 'other', 'subscribe', args))
  const result = await op('subscribe', args)
  assert.equal(JSON.stringify(result).includes('fixture-private'), false)
  assert.equal(requests, 1)
  const first = store.get(a.id)
  assert.equal(first.data.tasks.length, 1)
  const task = first.data.tasks[0]
  task.notes = 'Keep me'
  const now = Date.parse('2030-10-04T23:50Z')
  assert.equal(reminders(first.data.tasks, [60], now).length, 1)
  store.save(first)
  async function refresh() {
    const b = store.get(a.id)
    Object.assign(feeds(b)[0], { lastAttempt: 0, nextCheck: 0 })
    store.save(b)
    await op('sync')
    return store.get(a.id)
  }
  await refresh()
  body = readFileSync('tests/fixtures/lab-rescheduled.ics')
  await refresh()
  const c = await refresh()
  assert.equal(c.data.tasks.length, 1)
  assert.equal(c.data.tasks[0].id, task.id)
  assert.equal(c.data.tasks[0].notes, 'Keep me')
  assert.equal(c.data.changes.length, 1)
  assert.equal(Date.parse(c.data.tasks[0].due), Date.parse('2030-10-07T00:00Z'))
  assert.equal(reminders(c.data.tasks, [60], now).length, 0)
  body = Buffer.from('BEGIN:VCALENDAR\r\nBEGIN:VEVENT')
  const failed = await refresh()
  assert.ok(feeds(failed)[0].error)
  assert.deepEqual(failed.data, c.data)
  store.close()
})
