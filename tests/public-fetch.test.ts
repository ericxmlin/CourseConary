import assert from 'node:assert/strict'
import dns from 'node:dns/promises'
import https from 'node:https'
import { Readable } from 'node:stream'
import { test, type TestContext } from 'node:test'
import { download, PublicFetchError } from '../server/public-fetch'

const uri = 'https://course.example.edu/schedule'
const valid = '93.184.216.34'
type Reply = {
  status?: number
  headers?: Record<string, string>
  body?: string
  complete?: boolean
}

function mock(t: TestContext, replies: Reply[], addresses = [valid]) {
  const sent: https.RequestOptions[] = []
  t.mock.method(dns, 'lookup', async () => addresses.map((address) => ({ address })))
  t.mock.method(https, 'get', (options: https.RequestOptions, cb: (r: Readable) => void) => {
    sent.push(options)
    const next = replies.shift()
    if (!next) throw new Error('Unexpected request')
    const response = Object.assign(Readable.from([Buffer.from(next.body || '')]), {
      statusCode: next.status ?? 200,
      complete: next.complete ?? true,
      headers: { 'content-type': 'text/html', ...next.headers },
    })
    cb(response)
    return response
  })
  return sent
}

test('blocks private, metadata, non-HTTPS and Gradescope destinations before connecting', async (t) => {
  const addresses = [valid]
  const sent = mock(t, [], addresses)
  for (const url of [
    'http://course.example.edu',
    'https://a:b@school.edu/',
    'https://school.edu:8080',
    'https://localhost',
    'https://127.1',
    'https://[::1]',
    'https://www.gradescope.com',
    'https://gradescope.ca',
    'https://gradescope.com.',
    'https://school.edu/feeds/calendars/student.ics',
    'https://school.edu/?access_token=private',
  ]) {
    await assert.rejects(download(url, 'website'), PublicFetchError)
  }
  for (const address of [
    '169.254.169.254',
    '::ffff:127.0.0.1',
    '10.0.0.2',
    'fd00::2',
    '168.63.129.16',
  ]) {
    addresses[1] = address
    await assert.rejects(download(uri, 'website'), /public addresses/)
  }
  assert.equal(sent.length, 0)
})

test('validates each redirect and pins the address with TLS name, no extra credentials', async (t) => {
  const sent = mock(t, [
    { status: 302, headers: { location: '/list', 'set-cookie': 'secret' } },
    { headers: { 'content-type': 'application/json; charset=utf-8', etag: '"abc"' }, body: '[]' },
    { status: 304 },
    { status: 301, headers: { location: 'https://www.gradescope.com' } },
  ])
  const result = await download(uri, 'website')
  assert.equal(result.url, 'https://course.example.edu/list')
  assert.equal(result.type, 'application/json')
  assert.equal(result.body.toString(), '[]')
  assert.equal((await download(uri, 'website', result)).unchanged, true)
  assert.equal((sent[2].headers as Record<string, string>)['If-None-Match'], '"abc"')
  await assert.rejects(download(uri, 'website'), /HTTPS/)
  assert.equal(sent.length, 4)
  for (const r of sent) {
    assert.equal(r.hostname, valid)
    assert.equal(r.servername, 'course.example.edu')
    assert.doesNotMatch(JSON.stringify(r.headers), /authorization|cookie|secret/i)
  }
})

test('rechecks DNS on redirect and rejects network changes', async (t) => {
  const addresses = [valid]
  const sent = mock(
    t,
    [
      {
        status: 301,
        headers: {
          get location() {
            addresses[0] = '127.0.0.1'
            return '/list'
          },
        },
      },
    ],
    addresses,
  )
  await assert.rejects(download(uri, 'website'), /public addresses/)
  assert.equal(sent.length, 1)
})

test('refuses incomplete, oversized, restricted or wrong-type responses and honors retry hints', async (t) => {
  mock(t, [
    { body: '<title>Sign In</title>' },
    { body: '<input type=password>' },
    { body: 'ok', complete: false },
    { headers: { 'content-length': '4000000' } },
    { headers: { 'content-type': 'image/png' } },
    { status: 206 },
    { status: 429, headers: { 'retry-after': '120' } },
    { body: 'BEGIN:VCALENDAR', headers: { 'content-type': 'text/calendar' } },
    { body: 'BEGIN:VCALENDAR\nEND:VCALENDAR', headers: { 'content-type': 'text/calendar' } },
  ])
  for (const match of [/access/, /access/, /incomplete/, /size limit/, /format/, /incomplete/]) {
    await assert.rejects(download(uri, 'website'), match)
  }
  await assert.rejects(download(uri, 'website'), { retryAfter: 120 })
  await assert.rejects(download(uri, 'calendar'), /complete calendar/)
  const file = await download('webcal://course.example.edu/secret', 'calendar')
  assert.equal(file.type, 'text/calendar')
  await assert.rejects(
    download(uri + '?token=secret', 'calendar'),
    (e) => e instanceof PublicFetchError && !e.message.includes('secret'),
  )
})

test('a hanging DNS lookup is included in the total timeout', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.mock.method(dns, 'lookup', () => new Promise(() => {}))
  const call = download(uri, 'website')
  t.mock.timers.tick(15_001)
  await assert.rejects(call, /timed out/)
})

test('caps redirects, streamed bytes without Content-Length, and PDF media', async (t) => {
  mock(t, [
    ...Array(5).fill({ status: 307, headers: { location: '/bounce' } }),
    { body: 'x'.repeat(2 * 1024 * 1024 + 1) },
    { headers: { 'content-type': 'application/pdf' }, body: 'Login page' },
    { headers: { 'content-type': 'application/pdf' }, body: '%PDF-1.7' },
  ])
  await assert.rejects(download(uri, 'website'), /redirects/)
  await assert.rejects(download(uri, 'website'), /size limit/)
  await assert.rejects(download(uri, 'syllabus'), /Invalid PDF/)
  assert.equal((await download(uri, 'syllabus')).type, 'application/pdf')
})
