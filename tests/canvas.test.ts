import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { Canvas } from '../server/canvas'
import { PublicFetchError } from '../server/public-fetch'
import { Store } from '../server/store'
import { source, state } from '../server/sync'
import { reconcile, resolve } from '../server/reconcile'

const secret = () => randomBytes(32).toString('hex')
const campus = 'https://canvas.example.edu'
const course = { id: 'cs', code: 'CS 101', name: 'Intro CS', color: '#7772e9' }
const due = '2030-10-05T00:00:00Z'
const extension = '2030-10-07T00:00:00Z'
const submission = 'https://www.gradescope.com/courses/123/assignments/567'

// Every response is constructed locally. No school, login or API key is used.
async function fixture(t: TestContext) {
  const db = new Store(':memory:', secret())
  const client = secret(),
    accessToken = secret(),
    refreshToken = secret(),
    newToken = secret(),
    code = secret()
  const settings = {
    CANVAS_CLIENT_ID: '333',
    CANVAS_CLIENT_SECRET: client,
    CANVAS_ORIGIN: campus,
    CANARY_ORIGIN: 'https://planner.example.edu',
  }
  for (const [k, v] of Object.entries(settings)) {
    const previous = process.env[k]
    process.env[k] = v
    t.after(() => {
      if (previous === undefined) delete process.env[k]
      else process.env[k] = previous
    })
  }
  t.after(() => db.close())
  const a = await db.create('fictional-user', secret())
  a.data.courses.push(course)
  db.save(a)
  const f = {
    problem: '',
    refreshes: 0,
    grants: 0,
    revokes: 0,
    blocked: false,
    expiry: 3600,
    requests: 0,
  }
  const canvas = new Canvas(db, async (url, init) => {
    f.requests++
    const route = new URL(url)
    const bearer = new Headers(init.headers).get('authorization')
    const token = f.refreshes ? newToken : accessToken
    if (
      route.origin !== campus ||
      init.credentials !== 'omit' ||
      init.redirect !== 'error' ||
      [accessToken, newToken, refreshToken, client, code].some((k) => url.includes(k))
    ) {
      f.blocked = true
      throw new Error()
    }
    if (route.pathname === '/login/oauth2/token' && init.method === 'POST') {
      const body = new URLSearchParams(String(init.body))
      if (body.get('client_secret') !== client) throw new Error()
      if (body.get('grant_type') === 'authorization_code' && body.get('code') === code) {
        f.grants++
        return Response.json({
          access_token: accessToken,
          refresh_token: refreshToken,
          expires_in: f.expiry,
          user: { id: 15 },
        })
      }
      if (body.get('refresh_token') !== refreshToken) throw new Error()
      f.refreshes++
      if (f.problem === 'revoked') return new Response('', { status: 400 })
      return Response.json({ access_token: newToken, expires_in: 3600 })
    }
    if (bearer !== 'Bearer ' + token) throw new Error()
    if (init.method === 'DELETE') {
      f.revokes++
      return new Response(null, { status: 204 })
    }
    if (f.problem === 'throttled')
      return new Response('', { status: 429, headers: { 'Retry-After': '42' } })
    if (f.problem === 'redirect') return Response.redirect('https://other.example.edu')
    if ((f.problem === '401' && !f.refreshes) || f.problem === 'revoked')
      return new Response('', { status: 401 })
    const second = route.searchParams.get('page') === '2'
    const next = (data: object[]) =>
      Response.json(data, {
        headers: {
          link:
            '<' +
            (f.problem === 'cross-origin' ? 'https://other.invalid' : campus) +
            route.pathname +
            '?page=2>; rel="next"',
        },
      })
    if (route.pathname === '/api/v1/courses') {
      return second
        ? Response.json([{ id: 24, name: 'Math', course_code: 'MA 201' }])
        : next([{ id: 12, name: 'Intro CS', course_code: 'CS 101' }])
    }
    if (route.pathname === '/api/v1/courses/12/assignments') {
      if (second)
        return Response.json([
          {
            id: 10,
            name: 'Final paper',
            course_id: 12,
            due_at: due,
            submission: { user_id: 99, workflow_state: 'submitted', cached_due_date: extension },
          },
        ])
      if (
        route.searchParams.get('include[]') !== 'submission' ||
        route.searchParams.get('override_assignment_dates') !== 'true'
      )
        throw new Error()
      return next([
        {
          id: 7,
          name: 'Lab 3',
          course_id: 12,
          due_at: due,
          submission:
            f.problem === 'missing-status' || f.problem === 'planner-status'
              ? undefined
              : {
                  user_id: 15,
                  workflow_state: f.problem === 'unsubmitted' ? 'unsubmitted' : 'submitted',
                  cached_due_date: extension,
                },
          external_tool_tag_attributes: { url: submission },
        },
      ])
    }
    if (route.pathname === '/api/v1/planner/items') {
      if (f.problem === 'restricted') return new Response('', { status: 403 })
      return Response.json([
        {
          course_id: 12,
          plannable_type: 'assignment',
          plannable_id: 7,
          plannable: { name: 'Lab 3', due_at: due },
          submissions: ['planner-status', 'unsubmitted'].includes(f.problem)
            ? { submitted: true }
            : undefined,
        },
        {
          course_id: 12,
          plannable_type: 'calendar_event',
          plannable_id: 1,
          plannable: { title: 'Midterm exam' },
          plannable_date: due,
        },
        {
          course_id: 18,
          plannable_type: 'calendar_event',
          plannable_id: 2,
          plannable: { title: 'Other event' },
          plannable_date: due,
        },
      ])
    }
    if (route.pathname === '/api/v1/users/self/todo')
      return Response.json([
        { type: 'submitting', course_id: 12, assignment: { id: 7, name: 'Lab 3', due_at: due } },
        {
          type: 'submitting',
          course_id: 12,
          assignment: { id: 11, name: 'Homework', due_at: null },
        },
      ])
    throw new Error('Unexpected fixture route')
  })
  t.after(() => assert.equal(f.blocked, false))
  const current = () => db.get(a.id)
  const start = () => {
    const url = new URL(canvas.start(current()))
    assert.equal(url.origin, campus)
    assert.equal(
      url.searchParams.get('redirect_uri'),
      'https://planner.example.edu/api/canvas/callback',
    )
    assert.equal(
      url.searchParams
        .get('scope')
        ?.split(' ')
        .filter((s) => s.startsWith('url:GET|')).length,
      4,
    )
    assert.equal(url.href.includes(client), false)
    return new URLSearchParams({ code, state: url.searchParams.get('state')! })
  }
  const connect = () => canvas.callback(current(), start())
  const read = () => canvas.read(a.id, '12', course)
  return {
    db,
    canvas,
    start,
    connect,
    current,
    read,
    f,
    owner: a.id,
    redacted: (v: unknown) =>
      [code, client, accessToken, refreshToken, newToken].every(
        (k) => !JSON.stringify(v).includes(k),
      ),
  }
}

test('OAuth state belongs to one account, expires, cannot replay and never exposes credentials', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const { db, canvas, start, current, f, redacted } = await fixture(t)
  const other = await db.create('another-student', secret())
  const first = start()
  await assert.rejects(canvas.callback(other, first))
  t.mock.timers.tick(601000)
  await assert.rejects(canvas.callback(current(), first))
  const second = start()
  await canvas.callback(current(), second)
  assert.equal(canvas.connected(current()), true)
  assert.equal(redacted(state(current())), true)
  await assert.rejects(canvas.callback(current(), second))
  assert.equal(f.grants, 1)
  assert.equal(canvas.connected(db.get(other.id)), false)
})

test('paginated personalized assignments, Planner and To Do reconcile with iCal and retain the Gradescope submission link', async (t) => {
  const { canvas, owner, connect, read, current, f, redacted } = await fixture(t)
  await connect()
  assert.deepEqual(
    (await canvas.courses(owner)).map((c) => c.id),
    ['12', '24'],
  )
  const { rows, coverage } = await read()
  assert.match(coverage, /limited/)
  assert.equal(redacted(rows), true)
  assert.equal(rows.length, 4)
  const lab = rows[0].task
  assert.equal(lab.confirmed, true)
  assert.equal(lab.done, false)
  assert.equal(lab.due, extension)
  assert.equal(lab.sources[0].submissionUrl, submission)
  assert.equal(rows[1].task.confirmed, false)
  assert.equal(rows[1].task.due, due)
  assert.equal(rows[2].task.kind, 'Midterm')
  assert.equal(rows[3].task.due, '')
  const calendar = source('calendar', 'Canvas iCal', ['cs'])
  const api = source('canvas', 'Canvas API', ['cs'])
  const original = {
    ...lab,
    id: 'file',
    confirmed: false,
    notes: 'Bring notebook',
    due,
    sources: [{ type: 'Calendar' as const, name: 'iCal', externalId: 'uid' }],
  }
  const fromFile = () => [{ task: structuredClone(original), warnings: [] }]
  let data = reconcile(current().data, calendar, fromFile())
  data = reconcile(data, api, rows)
  assert.equal(api.pending, 1)
  data = resolve(data, api, 'assignment:7', 'file', false)
  data = reconcile(data, calendar, fromFile())
  const merged = data.tasks.filter((t) => t.title === 'Lab 3')
  assert.equal(merged.length, 1)
  assert.equal(merged[0].notes, 'Bring notebook')
  assert.equal(merged[0].due, extension)
  assert.equal(merged[0].confirmed, true)
  assert.equal(merged[0].sources.length, 2)
  f.problem = 'restricted'
  assert.match((await read()).coverage, /inaccessible/)
})

test('expired and revoked tokens, rate limits, host checks and disconnect do not destroy an iCal fallback', async (t) => {
  const { db, owner, canvas, current, read, connect, f } = await fixture(t)
  f.expiry = 5
  await connect()
  await read()
  assert.equal(f.refreshes, 1)
  f.problem = '401'
  f.refreshes = 1
  const fresh = current()
  fresh.private.feeds = [source('canvas', 'Canvas API', ['cs']), source('calendar', 'iCal', ['cs'])]
  db.save(fresh)
  f.problem = 'throttled'
  await assert.rejects(read(), (e) => e instanceof PublicFetchError && e.retryAfter === 42)
  f.problem = 'redirect'
  await assert.rejects(read(), /Incomplete/)
  f.problem = 'cross-origin'
  await assert.rejects(canvas.courses(owner), /Incomplete/)
  f.problem = 'revoked'
  await assert.rejects(read(), /expired or was revoked/)
  assert.equal(canvas.connected(current()), false)
  f.problem = ''
  f.refreshes = 0
  f.expiry = 3600
  await connect()
  f.problem = '401'
  await read()
  assert.equal(f.refreshes, 1)
  await canvas.disconnect(owner)
  assert.equal(f.revokes, 1)
  assert.equal(state(current()).connections[0].kind, 'calendar')
  assert.equal(state(current()).connections.length, 1)
  assert.equal(canvas.connected(current()), false)
})

test('an absent submission is unknown, Planner can fill gaps, and an explicit assignment state wins', async (t) => {
  const { connect, read, current, f } = await fixture(t)
  await connect()
  const api = source('canvas', 'Canvas API', ['cs'])
  let data = current().data
  async function lab(problem: string) {
    f.problem = problem
    const { rows } = await read()
    const row = rows.find((r) => r.task.sources[0].externalId === 'assignment:7')!
    data = reconcile(data, api, [row])
    assert.equal(data.tasks.length, 1)
    return data.tasks[0]
  }
  const first = await lab('planner-status')
  assert.equal(first.confirmed, true)
  assert.equal(first.sources[0].submitted, true)
  assert.equal(first.sources[0].submissionUrl, submission)
  first.done = true
  assert.equal((await lab('missing-status')).confirmed, true)
  assert.equal(api.changed, 0)
  const reset = await lab('unsubmitted')
  assert.equal(reset.confirmed, false)
  assert.equal(reset.done, true)
  assert.equal(reset.sources[0].submitted, false)
  assert.equal((await lab('missing-status')).confirmed, false)
})
