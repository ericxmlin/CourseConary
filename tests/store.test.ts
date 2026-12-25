import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { Store, PublicError, digest, sessionSeconds } from '../server/store'

const key = () => randomBytes(32).toString('hex')

test('encrypted SQLite account survives a restart and worker saves cannot clobber newer records', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'canary-store-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'planner.sqlite')
  const secret = key(),
    password = key(),
    feed = key()
  const db = new Store(file, secret)
  const user = await db.create('Student_A', password)
  const worker = new Store(file, secret)
  const before = worker.get(user.id)
  user.private = { subscription: feed }
  user.data.courses.push({
    id: 'chemistry',
    code: 'CHEM201',
    color: '#cc9425',
    name: 'Fictional Organic Chemistry',
  })
  db.save(user)
  assert.equal(user.revision, before.revision + 1)
  assert.throws(
    () => worker.save(before),
    (err) => err instanceof PublicError && err.status === 409,
  )
  assert.deepEqual(worker.get(user.id), user)
  const cookie = db.startSession(user.id)
  db.close()
  worker.close()
  const bytes = readFileSync(file)
  for (const content of [cookie, user.username, feed, password, 'Fictional Organic Chemistry'])
    assert.equal(bytes.includes(content), false)
  assert.throws(() => new Store(file, key()), /does not match/)
  const restored = new Store(file, secret)
  t.after(() => restored.close())
  assert.equal(restored.owner(digest(cookie)), user.id)
  assert.deepEqual(await restored.login('Student_A', password), user)
  await assert.rejects(restored.login('student_a', key()), /username and password/)
  assert.throws(() => new Store(':memory:', 'bad-key'), /CANARY_SECRET/)
})

test('sessions expire, rate limits reset and account removal invalidates all its sessions', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const db = new Store(':memory:', key())
  t.after(() => db.close())
  const a = await db.create('alexa', key()),
    b = await db.create('bea', key())
  const token = digest(db.startSession(a.id))
  assert.equal(db.owner(token), a.id)
  for (let i = 0; i < 10; i++) db.limit('AlexA')
  assert.throws(
    () => db.limit('alexa'),
    (err) => err instanceof PublicError && err.status === 429,
  )
  db.limit('bea')
  t.mock.timers.tick(300001)
  db.limit('alexa')
  t.mock.timers.tick(sessionSeconds * 1000)
  assert.equal(db.owner(token), undefined)
  assert.equal(db.expired()[0].hash, token)
  assert.equal(db.expired().length, 0)
  const sessions = [a, a, b].map((user) => digest(db.startSession(user.id)))
  assert.deepEqual(new Set(db.remove(a.id)), new Set(sessions.slice(0, 2)))
  assert.equal(db.owner(sessions[1]), undefined)
  assert.equal(db.owner(sessions[2]), b.id)
  assert.throws(() => db.get(a.id), /Sign in again/)
  assert.deepEqual(db.ids(), [b.id])
})
