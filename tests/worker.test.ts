import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { Store } from '../server/store'
import { feeds, Sync } from '../server/sync'
import { tick } from '../server/scheduler'
test('with no tabs or HTTP service, a restarted worker changes the deadline once and respects retry delays', async () => {
  const db = join(mkdtempSync(join(tmpdir(), 'canary-')), 'test.db'),
    secret = randomBytes(32).toString('hex')
  const api = new Store(db, secret)
  const a = await api.create('worker-test', 'fictional-fixture-pass')
  a.data.courses = [{ id: 'cs', name: 'CS', color: '#333333', code: 'CS 101' }]
  api.save(a)
  let hits = 0
  const url = 'https://example.edu/fake.ics'
  const get = async () => {
    hits++
    if (hits > 2) throw new Error('private transport error')
    return {
      body: readFileSync(
        'tests/fixtures/lab-' + (hits === 1 ? 'original' : 'rescheduled') + '.ics',
      ),
      url,
      type: 'text/calendar',
    }
  }
  const sync = new Sync(api, get)
  const draft = await sync.action(a, 'session', 'previewFeed', { url })
  assert.ok('items' in draft)
  await sync.action(a, 'session', 'subscribe', { draft: draft.id, mapping: [['CS 101', 'cs']] })
  const account = api.get(a.id)
  const feed = feeds(account)[0]
  feed.lastAttempt = feed.nextCheck = 0
  await sync.action(account, 'session', 'schedule', { connectionId: feed.id, minutes: 30 })
  api.close()
  const worker = new Store(db, secret),
    second = new Store(db, secret)
  const job = new Sync(worker, get)
  const since = Date.now()
  await Promise.all([tick(job), tick(new Sync(second, get))])
  const checked = worker.get(a.id)
  assert.equal(hits, 2)
  assert.ok(feeds(checked)[0].lastSuccess! >= since)
  assert.equal(checked.data.changes.length, 1)
  assert.equal(checked.data.tasks.length, 1)
  assert.equal(Date.parse(checked.data.tasks[0].due), Date.parse('2030-10-07T00:00:00Z'))
  await tick(job)
  assert.equal(hits, 2)
  feeds(checked)[0].lastAttempt = feeds(checked)[0].nextCheck = 0
  worker.save(checked)
  await tick(job)
  await tick(job)
  assert.equal(hits, 3)
  const failed = worker.get(a.id)
  assert.ok(feeds(failed)[0].error)
  assert.deepEqual(failed.data, checked.data)
  worker.close()
  second.close()
})
