import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Store } from '../server/store'
import { Sync, feeds } from '../server/sync'
test('Opening links only checks authorized pages, coalesces visits and respects disconnect', async () => {
  const store = new Store(':memory:', '03'.repeat(32))
  const a = await store.create('student', 'test-example-password')
  const url = 'https://courses.example.edu/math'
  a.data.courses.push({
    id: 'math',
    code: 'MA',
    name: 'Math',
    color: '#888',
    links: { website: url },
  })
  store.save(a)
  let calls = 0
  const sync = new Sync(store, async () => ({
    body: Buffer.from('Page ' + ++calls),
    type: 'text/html',
    url,
  }))
  const action = (op: string, options: Record<string, unknown> = {}) =>
    sync.action(store.get(a.id), 'test', op, { courseId: 'math', ...options })
  await action('sync')
  assert.equal(calls, 0)
  await assert.rejects(() => action('website', { key: 'website' }))
  await action('website', { key: 'website', authorized: true })
  const b = store.get(a.id),
    f = feeds(b)[0]
  assert.ok(f.lastSuccess)
  f.lastAttempt = 0
  f.nextCheck = 0
  store.save(b)
  await Promise.all([action('sync'), action('sync'), action('sync')])
  assert.equal(calls, 2)
  assert.equal(feeds(store.get(a.id))[0].changed, 1)
  await action('disconnect', { connectionId: f.id })
  assert.equal(feeds(store.get(a.id)).length, 0)
  store.close()
})
