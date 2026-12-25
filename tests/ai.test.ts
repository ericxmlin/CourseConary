import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test, { type TestContext } from 'node:test'
import { AI } from '../server/ai'
import { digest, Store } from '../server/store'

const secret = () => randomBytes(32).toString('hex')

// All provider responses are local fixtures. Keep request assertions free of keys.
async function fixture(t: TestContext) {
  const db = new Store(':memory:', secret())
  t.after(() => db.close())
  const user = await db.create('test-account', secret())
  const session = digest(db.startSession(user.id))
  const keys = { openai: secret(), gemini: secret() }
  let failure = ''
  const paid: string[] = []
  let requests = 0
  let wrongCredential = false
  const service = async (url: string, init: RequestInit) => {
    requests++
    const h = new Headers(init.headers)
    const isOpenAI = url.startsWith('https://api.openai.com/v1/')
    const isGemini = url.startsWith('https://generativelanguage.googleapis.com/v1beta/')
    const credential = isOpenAI
      ? h.get('authorization') === 'Bearer ' + keys.openai && !h.has('x-goog-api-key')
      : isGemini && h.get('x-goog-api-key') === keys.gemini && !h.has('authorization')
    if (
      !credential ||
      Object.values(keys).some((k) => url.includes(k) || String(init.body).includes(k)) ||
      init.redirect !== 'error' ||
      init.credentials !== 'omit'
    ) {
      wrongCredential = true
      return new Response('', { status: 401 })
    }
    if (failure === 'timeout') throw new DOMException('Timeout', 'TimeoutError')
    if (failure === 'malformed') return Response.json({ unexpected: true })
    if (failure === 'echo') return Response.json({ data: [{ id: 'gpt-4o-' + keys.openai }] })
    if (failure) return new Response('Sensitive provider error', { status: Number(failure) })
    if (init.method === 'GET') {
      return isOpenAI
        ? Response.json({
            data: [
              { id: 'gpt-4o' },
              { id: 'gpt-4.1' },
              { id: 'gpt-image-1' },
              { id: 'gpt-4o-audio-preview' },
            ],
          })
        : Response.json({
            models: [
              { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/gemini-embedding', supportedGenerationMethods: ['embedContent'] },
            ],
          })
    }
    if (isOpenAI && url.endsWith('/responses')) {
      paid.push(JSON.parse(String(init.body)).model)
      return Response.json({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'Result' }] }],
      })
    }
    if (!url.endsWith(':generateContent')) return new Response('', { status: 404 })
    paid.push(url.split('/').pop()!.split(':')[0])
    return Response.json({
      candidates: [
        {
          finishReason: 'STOP',
          content: { parts: [{ text: 'Hidden', thought: true }, { text: 'Answer' }] },
        },
      ],
    })
  }
  const ai = new AI(db, service, 'openai,gemini')
  const call = (op: string, input: Record<string, unknown> = {}, hash = session) =>
    ai.action(db.get(user.id), hash, op, input)
  const ask = (excerpt: string, hash: string | null = session) =>
    ai.ask(user.id, hash, 'website', excerpt, 'Extract deadlines.')
  t.after(() => assert.equal(wrongCredential, false))
  return {
    ai,
    db,
    id: user.id,
    session,
    keys,
    call,
    ask,
    paid,
    requests: () => requests,
    fail: (value: string) => {
      failure = value
    },
    service,
  }
}

test('BYOK lists compatible models for the selected provider and uses the saved model on each inference', async (t) => {
  const { ai, id, session, keys, call, ask, paid, requests, db } = await fixture(t)
  const choices = await call('aiTest', { provider: 'openai', key: keys.openai })
  assert.deepEqual(choices.models, ['gpt-4.1', 'gpt-4o'])
  assert.equal(choices.connected, false)
  assert.equal(JSON.stringify(choices).includes(keys.openai), false)
  await assert.rejects(ask('Private notes'), /Connect/)
  const saved = await call('aiSave', { provider: 'openai', model: 'gpt-4o', usePending: true })
  assert.equal(saved.connected, true)
  assert.equal(saved.remembered, false)
  assert.equal(JSON.stringify(db.get(id)).includes(keys.openai), false)
  assert.equal(paid.length, 0)
  assert.equal(await ask('First assignment'), 'Result')
  await call('aiSave', { provider: 'openai', model: 'gpt-4.1' })
  assert.equal(await ai.ask(id, session, 'study', 'Second task', 'Break down this task.'), 'Result')
  const before = requests()
  await assert.rejects(call('aiSave', { provider: 'gemini', model: 'gemini-2.5-pro' }), /Connect/)
  await assert.rejects(ask(keys.openai), /credentials/)
  assert.equal(requests(), before)
  const gemini = await call('aiSave', {
    provider: 'gemini',
    model: 'gemini-2.5-pro',
    key: keys.gemini,
  })
  assert.deepEqual(gemini.models, ['gemini-2.5-flash', 'gemini-2.5-pro'])
  assert.equal(await ai.ask(id, session, 'syllabus', 'Final exam', 'Extract dates.'), 'Answer')
  assert.deepEqual(paid, ['gpt-4o', 'gpt-4.1', 'gemini-2.5-pro'])
  ai.clear(session, id)
  assert.equal((await call('aiStatus')).connected, false)
  await assert.rejects(ask('After logout'), /Connect/)
})

test('explicit background consent reserves quota atomically, skips unchanged content and stops after revocation', async (t) => {
  const { db, keys, call, ask, paid, id, session, ai, service } = await fixture(t)
  const fields = {
    provider: 'openai',
    model: 'gpt-4.1',
    key: keys.openai,
    background: true,
    limit: 2,
  }
  await assert.rejects(call('aiSave', fields), /remembered/)
  await assert.rejects(call('aiSave', { ...fields, remember: true, limit: 0 }), /daily limit/)
  await call('aiSave', { ...fields, remember: true, background: false })
  await assert.rejects(ask('Page 1', null), /off/)
  const result = await call('aiSave', { ...fields, remember: true })
  assert.equal(JSON.stringify(result).includes(keys.openai), false)
  await assert.rejects(ai.ask(id, null, 'study', 'Study now', 'Summarize'), /off/)
  await ask('Page 1', null)
  await assert.rejects(ask('Page 1', null), /already/)
  const worker = new AI(db, service, 'openai')
  const pending = await Promise.allSettled([
    ask('Page 2', null),
    worker.ask(id, null, 'website', 'Page 3', 'Extract dates'),
  ])
  assert.equal(pending.filter((p) => p.status === 'fulfilled').length, 1)
  assert.equal((await call('aiStatus')).used, 2)
  assert.equal(paid.length, 2)
  const disabled = new AI(db, service, '')
  await assert.rejects(disabled.ask(id, null, 'website', 'Page 4', 'Extract'), /Connect/)
  await disabled.action(db.get(id), session, 'aiDisconnect', {})
  assert.equal(JSON.stringify(db.get(id)).includes(keys.openai), false)
  await assert.rejects(ask('New content', null), /Connect/)
  await assert.rejects(ask('New content'), /Connect/)
  assert.equal(paid.length, 2)
})

test('invalid keys, unsupported models and malformed or slow provider responses do not silently switch providers', async (t) => {
  const { keys, call, ask, paid, fail } = await fixture(t)
  const fields = { provider: 'openai', key: keys.openai, model: 'gpt-4.1' }
  fail('401')
  await assert.rejects(call('aiTest', fields), /Key rejected/)
  fail('echo')
  await assert.rejects(call('aiTest', fields), /unusable/)
  fail('')
  await assert.rejects(
    call('aiSave', { ...fields, model: 'gpt-4o-audio-preview' }),
    /not available/,
  )
  await call('aiSave', fields)
  for (const [error, pattern] of [
    ['404', /not available/],
    ['429', /quota/],
    ['500', /unavailable/],
    ['timeout', /timed out/],
    ['malformed', /unusable/],
  ] as const) {
    fail(error)
    await assert.rejects(ask('Exams'), pattern)
  }
  assert.equal(paid.length, 0)
  assert.equal((await call('aiStatus')).provider, 'openai')
})

test('session-only credentials are isolated and both tested and active secrets expire', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const { ai, db, id, keys, call, ask } = await fixture(t)
  const fields = { provider: 'openai', model: 'gpt-4.1' }
  await call('aiTest', { ...fields, key: keys.openai })
  t.mock.timers.tick(301000)
  await assert.rejects(call('aiSave', { ...fields, usePending: true }), /expired/)
  await call('aiSave', { ...fields, key: keys.openai })
  const otherDevice = digest(db.startSession(id))
  await assert.rejects(ask('Page', otherDevice), /Connect/)
  const other = await db.create('another', secret())
  const otherSession = digest(db.startSession(other.id))
  await assert.rejects(ask('Page', otherSession), /Sign in/)
  await assert.rejects(ai.action(db.get(id), otherSession, 'aiStatus', {}), /Sign in/)
  t.mock.timers.tick(31 * 60_000)
  await assert.rejects(ask('Page'), /Connect/)
  assert.equal((await call('aiStatus')).connected, false)
})
