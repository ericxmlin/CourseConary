import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { generateVAPIDKeys, generateRequestDetails, type sendNotification } from 'web-push'
import { randomBytes } from 'node:crypto'
import { Store } from '../server/store'
import { dispatch, notificationAction } from '../server/notifications'

const now = Date.parse('2030-10-04T13:00:00Z')
const minutes = (m: number) => new Date(now + m * 60000).toISOString()
const accepted = { statusCode: 201, headers: {}, body: '' }

async function setup(t: TestContext) {
  const config = generateVAPIDKeys()
  const env = {
    CANARY_VAPID_PUBLIC_KEY: config.publicKey,
    CANARY_VAPID_PRIVATE_KEY: config.privateKey,
    CANARY_VAPID_SUBJECT: 'mailto:test@example.edu',
  }
  const previous = Object.keys(env).map((k) => [k, process.env[k]] as const)
  Object.assign(process.env, env)
  t.mock.timers.enable({ apis: ['Date'], now })
  const store = new Store(':memory:', '02'.repeat(32))
  t.after(() => {
    store.close()
    for (const [k, v] of previous)
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  })
  const account = await store.create('test', 'fictional-password')
  const owner = account.id
  account.data.tasks = [
    {
      id: 'lab',
      courseId: 'course',
      kind: 'Assignment',
      title: 'Private exam title',
      due: minutes(55),
      notes: 'Private note',
      sources: [],
      done: false,
      confirmed: false,
    },
  ]
  account.data.leads = [60]
  store.save(account)
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/browser',
    keys: { p256dh: generateVAPIDKeys().publicKey, auth: randomBytes(16).toString('base64url') },
  }
  const input = {
    confirm: true,
    subscription,
    zone: 'America/New_York',
    from: '22:00',
    to: '07:00',
    changes: true,
  }
  const action = (op: string, extra = {}) =>
    notificationAction(store, store.get(owner), op, { ...input, ...extra })
  const enable = (extra = {}) => action('notifyEnable', extra)
  const status = () => action('notifyStatus')
  const calls: string[] = []
  const send: typeof sendNotification = async (sub, body, options) => {
    calls.push(String(body))
    const request = generateRequestDetails(sub, String(body), options)
    assert.ok(request.body.length > 0)
    assert.equal(Number(request.headers.TTL), 0)
    return accepted
  }
  const check = () => dispatch(store, owner, send)
  return { calls, store, owner, subscription, check, enable, status, action }
}

test('Web Push requires configuration, consent and a trusted endpoint', async (t) => {
  const { check, enable, subscription, calls } = await setup(t)
  await assert.rejects(enable({ confirm: false }))
  for (const endpoint of [
    'https://127.0.0.1/fcm/send/x',
    'https://fcm.googleapis.com.example.org/fcm/send/x',
    'http://fcm.googleapis.com/fcm/send/x',
    'https://fcm.googleapis.com:8443/fcm/send/x',
    'https://fcm.googleapis.com@169.254.169.254/',
  ]) {
    await assert.rejects(enable({ subscription: { ...subscription, endpoint } }))
  }
  delete process.env.CANARY_VAPID_PRIVATE_KEY
  await assert.rejects(enable())
  await check()
  assert.equal(calls.length, 0)
})

test('one generic batch survives retries, competing workers and device replacement', async (t) => {
  const { check, enable, subscription, status, calls, action } = await setup(t)
  await enable()
  await Promise.all([check(), check()])
  await enable({ subscription: { ...subscription, endpoint: 'https://web.push.apple.com/device' } })
  await check()
  assert.deepEqual(calls, ['planner-update'])
  assert.doesNotMatch(JSON.stringify(await status()), /Private|browser|endpoint|p256dh/)
  await action('notifyDisable')
  assert.equal((await status()).enabled, false)
})

test('quiet hours defer checks and the current due date supersedes obsolete reminders', async (t) => {
  const { store, owner, check, enable, calls, status } = await setup(t)
  await enable({ from: '22:00', to: '09:10' })
  await check()
  assert.equal(calls.length, 0)
  let account = store.get(owner)
  const task = account.data.tasks[0]
  account.data.changes = [
    { taskId: task.id, before: task.due, after: minutes(200), at: minutes(5) },
  ]
  task.due = minutes(200)
  store.save(account)
  t.mock.timers.tick(10 * 60000)
  await check()
  assert.equal(calls.length, 1)
  assert.equal((await status()).acceptedAt, Date.now())
  t.mock.timers.tick(130 * 60000)
  await check()
  assert.equal(calls.length, 2)
  account = store.get(owner)
  account.data.tasks[0].due = minutes(185)
  for (const skip of [
    { done: true },
    { confirmed: true },
    { cancelled: true },
    { due: '2030-10-04' },
    { due: minutes(135) },
  ]) {
    const current = store.get(owner)
    current.data.tasks[0] = { ...account.data.tasks[0], ...skip }
    store.save(current)
    await check()
  }
  assert.equal(calls.length, 2)
})

test('provider retry hints are respected, delivery is rechecked, and 410 revokes a subscription', async (t) => {
  const { store, owner, check, enable, calls, status } = await setup(t)
  await enable()
  await dispatch(store, owner, async () => {
    throw { statusCode: 429, headers: { 'retry-after': '180' }, body: 'sensitive' }
  })
  assert.equal((await status()).retryAt, now + 180000)
  assert.doesNotMatch(JSON.stringify(await status()), /sensitive/)
  t.mock.timers.tick(120000)
  await check()
  assert.equal(calls.length, 0)
  t.mock.timers.tick(60000)
  await dispatch(store, owner, async () => {
    throw { statusCode: 410 }
  })
  assert.equal((await status()).enabled, false)
  assert.equal((await status()).acceptedAt, undefined)
})
