import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import manifest from '../extension/manifest.json'
import { createRegistry, parsePair, permissions } from '../extension/registry.mjs'

function code(url = 'https://school.example.edu/courses/12') {
  return {
    url,
    app: 'http://localhost:3000',
    connectionId: String(randomUUID()),
    token: randomUUID() + '.' + randomBytes(32).toString('base64url'),
    expires: Date.now() + 60000,
  }
}
type Pair = ReturnType<typeof code>
type Script = { id: string; matches: string[]; allFrames: boolean; js: string[] }
type Origins = { origins: string[] }

function browser() {
  const id = 'fake-extension'
  const getURL = (file: string) => 'chrome-extension://' + id + '/' + file
  const popup = { id, url: getURL('popup.html') }
  const page = (url: string) => ({ id, url, tab: { incognito: false }, frameId: 0 })
  const granted = new Set<string>()
  const state = {
    access: '',
    stored: [] as Pair[],
    scripts: [] as Script[],
    calls: [] as { url: string; init: RequestInit }[],
    status: 202,
  }
  const api = {
    runtime: { id, getURL },
    storage: {
      local: {
        setAccessLevel: async ({ accessLevel }: { accessLevel: string }) => {
          state.access = accessLevel
        },
        get: async () => ({ pairs: state.stored }),
        set: async ({ pairs }: { pairs: Pair[] }) => {
          state.stored = pairs
        },
      },
    },
    permissions: {
      contains: async ({ origins }: Origins) => origins.every((origin) => granted.has(origin)),
      remove: async ({ origins }: Origins) => origins.forEach((origin) => granted.delete(origin)),
    },
    scripting: {
      getRegisteredContentScripts: async () => state.scripts,
      registerContentScripts: async (scripts: Script[]) => {
        state.scripts = scripts
      },
      updateContentScripts: async (scripts: Script[]) => {
        state.scripts = scripts
      },
      unregisterContentScripts: async () => {
        state.scripts = []
      },
    },
  }
  const { request, refresh } = createRegistry(api, async (url, init = {}) => {
    state.calls.push({ url: String(url), init })
    return new Response(null, { status: state.status })
  })
  async function add(pair: Pair) {
    for (const origin of permissions(pair)) granted.add(origin)
    assert.ok((await request({ action: 'add', pair }, popup)).ok)
  }
  const visit = (url: string) => request({ action: 'visit' }, page(url))
  return { request, refresh, state, popup, granted, page, visit, add }
}

test('MV3 only asks for hosts when pairing a valid, unexpired code', () => {
  assert.equal(manifest.manifest_version, 3)
  assert.deepEqual(manifest.permissions, ['storage', 'scripting'])
  assert.equal('host_permissions' in manifest, false)
  assert.equal('content_scripts' in manifest, false)
  const pair = code()
  for (const app of [pair.app, 'http://127.0.0.1:3000', 'https://canary.example.org']) {
    assert.ok(parsePair({ ...pair, app }))
  }
  assert.deepEqual(permissions(pair), ['http://localhost/*', 'https://school.example.edu/*'])
  for (const changes of [
    { app: 'http://canary.example.org' },
    { app: 'https://canary.example.org/path' },
    { app: 'http://localhost:3001' },
    { url: 'http://school.example.edu/course' },
    { url: 'https://school.example.edu/' },
    { url: 'https://u:p@school.example.edu/course' },
    { url: pair.url + '?private=abc' },
    { url: pair.url + '#abc' },
    { url: 'https://*.example.edu/*' },
    { url: pair.url + '/*' },
    { url: pair.url + '.ics' },
    { url: 'https://www.gradescope.com/courses/1' },
    { url: pair.url + '/' + pair.token },
    { token: 'bad' },
    { connectionId: '' },
    { expires: Date.now() - 1 },
  ])
    assert.equal(!!parsePair({ ...pair, ...changes }), false)
})

test('only the popup can enroll or list pages, with both grants and trusted storage', async () => {
  const pair = code()
  const { request, popup, granted, state, page, add, visit } = browser()
  assert.equal((await visit(pair.url)).ok, false)
  granted.add('https://school.example.edu/*')
  assert.equal((await request({ action: 'add', pair }, popup)).ok, false)
  assert.equal(state.stored.length, 0)
  assert.equal(state.scripts.length, 0)
  granted.add('http://localhost/*')
  for (const action of ['add', 'list', 'remove'])
    assert.equal((await request({ action, pair }, page(pair.url))).ok, false)
  assert.equal((await request({ action: 'add', pair }, { ...popup, id: 'foreign' })).ok, false)
  await add(pair)
  assert.equal(state.access, 'TRUSTED_CONTEXTS')
  assert.equal(state.scripts.length, 1)
  const [script] = state.scripts
  assert.deepEqual(script.js, ['visit.js'])
  assert.equal(script.allFrames, false)
  assert.deepEqual(script.matches, [pair.url, pair.url + '?*', pair.url + '/', pair.url + '/?*'])
  const list = await request({ action: 'list' }, popup)
  assert.ok('pairs' in list && list.pairs?.length === 1)
  assert.equal(JSON.stringify(list).includes(pair.token), false)
  assert.equal(state.calls.length, 0)
})

test('rejects near matches and subframes. A permitted visit sends only a scoped ID without credentials or redirects', async () => {
  const pair = code()
  const { request, state, page, add, visit } = browser()
  await add(pair)
  for (const sender of [
    page(pair.url + '0'),
    page(pair.url + '/assignments'),
    page(pair.url.replace('school.', 'other.')),
    page(pair.url.replace('edu/', 'edu:8443/')),
    page(pair.url.replace('https:', 'http:')),
    { ...page(pair.url), frameId: 1 },
    { ...page(pair.url), tab: { incognito: true } },
    { ...page(pair.url), id: 'foreign' },
  ])
    assert.equal((await request({ action: 'visit', url: pair.url }, sender)).ok, false)
  assert.equal(state.calls.length, 0)
  assert.ok((await visit(pair.url + '/?unrelated=private#student')).ok)
  assert.equal(state.calls.length, 1)
  const [{ url, init }] = state.calls
  assert.equal(url, pair.app + '/api/extension')
  assert.equal(init.method, 'POST')
  assert.equal(init.body, JSON.stringify({ connectionId: pair.connectionId }))
  assert.equal(init.credentials, 'omit')
  assert.equal(init.redirect, 'error')
  assert.equal(init.referrerPolicy, 'no-referrer')
  const headers = new Headers(init.headers)
  assert.ok(headers.get('Authorization') === 'Bearer ' + pair.token)
  assert.equal(headers.get('Content-Type'), 'application/json')
  state.status = 503
  assert.equal((await visit(pair.url)).ok, false)
  assert.equal(state.stored.length, 1)
})

test('unpairing one connection retains shared hosts and dropping permission stops the others', async () => {
  const a = code(),
    b = code('https://other.example.org/classes/9')
  const { add, visit, state, granted, popup, request, refresh } = browser()
  await Promise.all([add(a), add(b)])
  assert.equal(state.stored.length, 2)
  assert.ok(
    (await request({ action: 'remove', app: a.app, connectionId: a.connectionId }, popup)).ok,
  )
  assert.equal((await visit(a.url)).ok, false)
  assert.ok((await visit(b.url)).ok)
  assert.equal(granted.has('https://school.example.edu/*'), false)
  assert.ok(granted.has('http://localhost/*'))
  granted.delete('http://localhost/*')
  await refresh()
  assert.equal((await visit(b.url)).ok, false)
  assert.equal(state.calls.length, 1)
  assert.equal(state.stored.length, 0)
  assert.equal(state.scripts.length, 0)
  assert.equal(granted.size, 0)
})

test('server revocation and expiry remove the trigger. Revoked grants are rechecked even before the permissions event', async () => {
  const pair = code()
  const { add, visit, state, granted } = browser()
  await add(pair)
  state.status = 403
  assert.equal((await visit(pair.url)).ok, false)
  assert.equal(state.stored.length, 0)
  assert.equal((await visit(pair.url)).ok, false)
  await add(pair)
  state.stored[0].expires = Date.now() - 1
  assert.equal((await visit(pair.url)).ok, false)
  await add(pair)
  granted.delete('https://school.example.edu/*')
  assert.equal((await visit(pair.url)).ok, false)
  assert.equal(state.calls.length, 1)
  assert.equal(state.scripts.length, 0)
})
