import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import test, { type TestContext } from 'node:test'
import { createApi } from '../server/http'
import { Store, digest } from '../server/store'

const key = () => randomBytes(32).toString('hex')
const origin = process.env.CANARY_ORIGIN || 'http://localhost:3000'

async function app(t: TestContext) {
  const store = new Store(':memory:', key())
  const sessions: string[] = []
  const server = createApi(
    store,
    async (account, session, op) => {
      if (op === 'fail') throw new Error('Private failure details')
      if (op === 'own') return { id: account.id, session }
      throw new Error('unexpected')
    },
    (s) => sessions.push(s),
    async (_req, res, account) => {
      res.end(JSON.stringify(account?.id ?? null))
    },
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    server.close()
    await once(server, 'close')
    store.close()
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const base = 'http://127.0.0.1:' + address.port
  const post = async (
    payload: object,
    cookie = '',
    headers: Record<string, string> = {},
    path = '/api/planner',
  ) => {
    const result = await fetch(base + path, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', cookie, ...headers },
      body: JSON.stringify(payload),
    })
    assert.match(result.headers.get('cache-control')!, /no-store/)
    const token = result.headers.get('set-cookie') || ''
    return { status: result.status, body: await result.json(), token, cookie: token.split(';')[0] }
  }
  return { store, post, sessions }
}

test('private API rejects cross-origin, non-JSON, unauthorized and mis-scoped requests', async (t) => {
  const { post, store, sessions } = await app(t)
  assert.equal((await post({ op: 'session' })).body, null)
  assert.equal((await post({ op: 'session' }, '', { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await post({ op: 'session' }, '', { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await post({ op: 'state' })).status, 401)
  const alice = await post({ op: 'register', username: 'alice', password: key() })
  assert.match(alice.token, /HttpOnly; SameSite=Lax/)
  assert.match(alice.token, /Path=\/api;/)
  assert.equal(alice.status, 200)
  const owner = alice.body.id
  const a = store.get(owner)
  a.private = { token: key(), jobs: [{ id: key() }], usage: 22 }
  store.save(a)
  const user = await post({ op: 'session' }, alice.cookie)
  assert.equal(user.body.private, undefined)
  const bob = await post({ op: 'register', username: 'bob', password: key() })
  assert.equal((await post({ op: 'own', owner }, bob.cookie)).status, 401)
  assert.equal(
    (
      await post(
        { op: 'save', owner, revision: bob.body.revision, data: user.body.data },
        bob.cookie,
      )
    ).status,
    401,
  )
  assert.equal((await post({ op: 'snapshot', owner }, bob.cookie)).status, 401)
  assert.deepEqual((await post({ op: 'session' }, bob.cookie)).body, bob.body)
  const hash = digest(alice.cookie.split('=')[1])
  assert.deepEqual((await post({ op: 'own', owner }, alice.cookie)).body, {
    id: owner,
    session: hash,
  })
  assert.equal(
    (await post({ op: 'fail', owner }, alice.cookie)).body.error,
    'Could not complete this request. Try again later.',
  )
  assert.equal((await post({}, alice.cookie, {}, '/api/canvas/callback?state=test')).body, owner)
  assert.equal((await post({}, alice.cookie, {}, '/api/extension')).body, null)
  const end = await post({ op: 'logout' }, alice.cookie)
  assert.match(end.token, /Max-Age=0/)
  assert.deepEqual(sessions, [hash])
  assert.equal((await post({ op: 'session' }, alice.cookie)).body, null)
})

test('two devices share only validated personal records and stale writes are rejected', async (t) => {
  const { post, store, sessions } = await app(t)
  const credentials = { username: 'student', password: key() }
  const first = await post({ op: 'register', ...credentials })
  const second = await post({ op: 'login', ...credentials })
  const current = first.body
  const course = {
    id: '1',
    code: 'A1',
    name: 'Course',
    color: '#7772e9',
    links: { website: 'https://example.edu/class' },
  }
  const assignment = {
    id: 'lab',
    courseId: course.id,
    title: 'Lab 3',
    due: '2030-10-04T20:00:00-04:00',
    kind: 'Assignment',
    sources: [{ type: 'Manual', name: 'Manual' }],
    notes: 'Present results',
    done: false,
    confirmed: false,
  }
  const data = { ...current.data, courses: [course], tasks: [assignment] }
  const payload = { op: 'save', owner: current.id, revision: current.revision, data }
  for (const bad of [
    { ...course, demo: true },
    { ...course, links: { website: 'javascript:alert(1)' } },
    { ...course, links: { canvas: 'https://canvas.example.edu/feeds/calendars/abc.ics' } },
    { ...course, links: { website: 'https://user:password@example.edu' } },
    { ...course, private: { apiKey: 'not-a-key' } },
  ])
    assert.equal(
      (await post({ ...payload, data: { ...data, courses: [bad] } }, first.cookie)).status,
      400,
    )
  const updated = await post(payload, first.cookie)
  assert.equal(updated.status, 200)
  assert.equal((await post(payload, second.cookie)).status, 409)
  const seen = (await post({ op: 'snapshot' }, second.cookie)).body
  assert.deepEqual(seen.data, data)
  seen.data.tasks[0].done = true
  const completed = await post(
    { ...payload, revision: seen.revision, data: seen.data },
    second.cookie,
  )
  assert.equal(completed.status, 200)
  const desktop = (await post({ op: 'snapshot' }, first.cookie)).body
  assert.deepEqual(desktop.data.tasks, [{ ...assignment, done: true }])
  assert.equal((await post({ op: 'delete', password: key() }, second.cookie)).status, 401)
  assert.equal(
    (await post({ op: 'delete', password: credentials.password }, second.cookie)).status,
    200,
  )
  assert.equal(sessions.length, 2)
  assert.equal((await post({ op: 'session' }, first.cookie)).body, null)
  assert.equal(store.ids().length, 0)
})

test('a student must disconnect shared feeds before deleting any mapped course', async (t) => {
  const { post, store } = await app(t)
  const response = await post({ op: 'register', username: 'test_owner', password: key() })
  const user = store.get(response.body.id)
  user.data.courses = ['one', 'two'].map((id) => ({
    id,
    code: id,
    name: 'Sample course',
    color: '#7772e9',
  }))
  user.private.feeds = [{ courses: ['one', 'two'], secret: key() }]
  store.save(user)
  const remove = () =>
    post(
      {
        op: 'save',
        owner: user.id,
        revision: user.revision,
        data: { ...user.data, courses: user.data.courses.slice(1) },
      },
      response.cookie,
    )
  const blocked = await remove()
  assert.equal(blocked.status, 409)
  assert.match(blocked.body.error, /Disconnect in Sources/)
  assert.equal(store.get(user.id).data.courses.length, 2)
  user.private.feeds = []
  store.save(user)
  assert.equal((await remove()).status, 200)
  assert.deepEqual(
    store.get(user.id).data.courses.map((c) => c.id),
    ['two'],
  )
})

test('verified sources and platform completion cannot be forged, but local edits and imports still work', async (t) => {
  const { post, store } = await app(t)
  const { cookie, body } = await post({ op: 'register', username: 'student_cs', password: key() })
  const account = store.get(body.id)
  const course = { id: 'c', code: 'CS', name: 'Test', color: '#7772e9' }
  const task = {
    id: 't',
    courseId: 'c',
    kind: 'Assignment' as const,
    title: 'Lab',
    due: '2030-10-04',
    notes: '',
    done: false,
    confirmed: false,
    sources: [{ type: 'Calendar' as const, name: 'Canvas', externalId: 'file-uid' }],
  }
  const sync = {
    type: 'Canvas' as const,
    name: 'Canvas',
    externalId: 'assignment-5',
    connectionId: 'verified',
  }
  const submit = (data: unknown) =>
    post({ op: 'save', data, owner: account.id, revision: store.get(account.id).revision }, cookie)
  for (const forged of [
    { ...task, confirmed: true },
    { ...task, sources: [sync] },
    { ...task, sources: [{ ...sync, type: 'Calendar' }] },
    { ...task, sources: [{ ...task.sources[0], personal: true }] },
  ])
    assert.equal(
      (await submit({ ...account.data, courses: [course], tasks: [forged] })).status,
      403,
    )
  const data = { ...account.data, courses: [course], tasks: [task] }
  for (const malformed of [
    { study: { free: [] } },
    { academic: { grades: { actual: {} } } },
    { academic: { aiKey: 'not-a-key' } },
    { academic: { scheme: { categories: [] } } },
  ])
    assert.equal((await submit({ ...data, courses: [{ ...course, ...malformed }] })).status, 400)
  assert.equal((await submit(data)).status, 200)
  const latest = store.get(account.id)
  latest.data.tasks[0].sources.push(sync)
  latest.data.tasks[0].confirmed = true
  store.save(latest)
  const updated = { ...latest.data.tasks[0], notes: 'Keep this note', done: true }
  updated.sources[1].submissionUrl = 'https://gradescope.com/courses/1'
  assert.equal((await submit({ ...data, tasks: [updated] })).status, 200)
  assert.equal((await submit({ ...data, tasks: [{ ...updated, confirmed: false }] })).status, 403)
  assert.equal(
    (await submit({ ...data, tasks: [{ ...updated, sources: [task.sources[0]] }] })).status,
    403,
  )
  assert.equal((await submit({ ...data, tasks: [] })).status, 200)
})
