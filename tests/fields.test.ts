import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Settings } from 'luxon'
import { localField, toInstant, webLink } from '../lib/fields'

test('local edits reject skipped or ambiguous wall times and preserve imported offsets', () => {
  const old = Settings.defaultZone
  Settings.defaultZone = 'America/New_York'
  try {
    assert.throws(() => toInstant('2026-03-08T02:20'), /does not exist/)
    assert.throws(() => toInstant('2026-11-01T01:20'), /occurs twice/)
    const original = '2026-11-01T06:20:00.009Z'
    assert.equal(localField(original), '2026-11-01T01:20')
    assert.equal(toInstant('2026-11-01T01:20', original), original)
    assert.equal(localField('2026-11-01'), '2026-11-01')
    assert.equal(Date.parse(toInstant('2026-07-01T08:00')), Date.parse('2026-07-01T12:00:00Z'))
  } finally {
    Settings.defaultZone = old
  }
})

test('source and submission links must be absolute, web-safe URLs without credentials', () => {
  assert.equal(webLink('https://example.edu/course'), 'https://example.edu/course')
  for (const invalid of [
    '/local',
    'javascript:alert(1)',
    'data:text/html,example',
    'https://test@example.edu',
  ])
    assert.equal(webLink(invalid), undefined)
})
