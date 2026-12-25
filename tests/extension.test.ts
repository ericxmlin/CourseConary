import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { Store } from '../server/store'
import { pairing, trigger } from '../server/extension'
import { Sync, source, feeds, state } from '../server/sync'

test('a visit capability authorizes one source, never returns data, and expires or revokes', async (t) => {
  const store = new Store(':memory:', 'df'.repeat(32))
  const user = await store.create('extension-test', 'sample-test-password')
  const url = 'https://course.example.edu/class'
  user.data.courses.push({
    id: 'a',
    name: 'Test',
    code: 'T',
    color: '#444444',
    links: { website: url },
  })
  const feed = source('website', 'Site', ['a'])
  feeds(user).push({ ...feed, key: 'website', url })
  store.save(user)
  let visits = 0
  const sync = new Sync(store, async () => {
    visits++
    return { url, body: Buffer.from('No tasks.'), type: 'text/plain' }
  })
  const server = createServer((req, res) => void trigger(sync, req, res))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    store.close()
  })
  const addr = server.address()
  if (!addr || typeof addr === 'string') throw Error()
  const port = addr.port
  const connect = () =>
    pairing(sync, store.get(user.id), 'pair', {
      connectionId: feed.id,
      courseId: 'a',
      confirm: true,
    })
  const pair = connect()
  assert.ok(pair.token)
  assert.ok(!JSON.stringify(state(store.get(user.id))).includes(pair.token))
  async function send(token: string, id = feed.id) {
    const r = await fetch('http://127.0.0.1:' + port + '/api/extension', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ connectionId: id }),
    })
    assert.equal(await r.text(), '')
    return r.status
  }
  assert.equal(await send(pair.token, 'other'), 403)
  assert.equal(visits, 0)
  assert.equal(await send(pair.token), 202)
  assert.equal(visits, 1)
  const next = connect()
  assert.equal(await send(pair.token), 403)
  const a = store.get(user.id)
  feeds(a)[0].pairing!.expires = 0
  store.save(a)
  assert.equal(await send(next.token!), 403)
  const latest = connect()
  pairing(sync, store.get(user.id), 'unpair', { connectionId: feed.id })
  assert.equal(await send(latest.token!), 403)
})
