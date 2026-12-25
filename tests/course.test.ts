import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readLinks, statusOf } from '../lib/course'
test('Shortcuts are optional, removable and separate from subscription secrets', () => {
  const input = new FormData()
  input.set('website', 'https://example.edu/CS')
  input.set('zone', 'America/New_York')
  assert.deepEqual(readLinks(input), {
    zone: 'America/New_York',
    links: { website: 'https://example.edu/CS' },
  })
  input.set('website', '')
  assert.deepEqual(readLinks(input).links, {})
  for (const value of [
    'javascript:void(0)',
    'https://canvas.example/feeds/calendar/r.ics',
    'https://u:p@abc.edu',
    'https://example.edu/a?token=foo',
  ]) {
    input.set('canvas', value)
    assert.throws(() => readLinks(input))
  }
  assert.equal(statusOf([]), 'Shortcut only')
})
