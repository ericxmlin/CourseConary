import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import { studySchema } from '../lib/study'
import { DateTime, IANAZone } from 'luxon'
import { z } from 'zod'
import { isPrivateUrl, linkLabels, type Connection } from '../lib/course'
import { webLink } from '../lib/fields'
import { kinds, type Data, type Task } from '../lib/types'
import {
  type Account,
  type Store,
  PublicError,
  signedOut,
  stale,
  digest,
  sessionSeconds,
} from './store'

type Action = (
  account: Account,
  session: string,
  op: string,
  input: Record<string, unknown>,
) => Promise<unknown>
type Special = (req: IncomingMessage, res: ServerResponse, account?: Account) => Promise<void>

const maxBytes = 8 * 1024 * 1024
const id = z
  .string()
  .min(1)
  .max(256)
  .refine((s) => !Object.hasOwn(Object.prototype, s))
const when = z
  .string()
  .max(64)
  .refine((s) => !s || DateTime.fromISO(s).isValid)
const link = z
  .string()
  .max(4096)
  .refine((s) => {
    const parsed = webLink(s)
    return !!parsed && !isPrivateUrl(parsed)
  })
const percent = z.number().min(0).max(100)
const recordId = z
  .string()
  .min(1)
  .max(512)
  .refine((key) => !Object.hasOwn(Object.prototype, key))
const plan = z.strictObject({
  target: z.number().optional(),
  letter: z.string().optional(),
  estimates: z.record(recordId, z.strictObject({ score: z.number(), locked: z.boolean() })),
})
const scheme = z.strictObject({
  mode: z.enum(['weighted', 'points']),
  categories: z.array(
    z.strictObject({
      id: recordId,
      name: z.string(),
      weight: percent,
      evidence: z.string().optional(),
      items: z
        .array(z.strictObject({ id: recordId, name: z.string(), points: z.number().positive() }))
        .min(1),
    }),
  ),
  scale: z.record(z.string().min(1).max(20), percent),
  policies: z.string(),
  unsupported: z.string(),
})
const academic = z.strictObject({
  scheme: scheme.optional(),
  history: z.array(scheme).optional(),
  assessments: z
    .array(
      z.strictObject({
        title: z.string(),
        kind: z.enum(kinds),
        due: when,
        end: when.optional(),
        location: z.string().optional(),
        evidence: z.string(),
      }),
    )
    .optional(),
  grades: z
    .strictObject({
      actual: z.record(recordId, z.number()),
      exempt: z.array(recordId),
      plan,
      scenarios: z.array(z.strictObject({ id: recordId, name: z.string(), plan })),
    })
    .optional(),
})
const course = z.strictObject({
  id,
  code: z.string().trim().min(1).max(100),
  name: z.string().max(256),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  demo: z.literal(false).optional(),
  zone: z
    .string()
    .max(128)
    .refine((zone) => IANAZone.isValidZone(zone))
    .optional(),
  links: z
    .record(
      z.string().refine((key) => Object.hasOwn(linkLabels, key)),
      link.refine((s) => webLink(s)?.startsWith('https:')),
    )
    .optional(),
  // Academic records are private student inputs, never connection credentials.
  academic: academic.optional(),
  study: studySchema.optional(),
})
const task = z.strictObject({
  id,
  courseId: id,
  title: z.string().trim().min(1),
  kind: z.enum(kinds),
  due: when,
  end: when.optional(),
  late: when.optional(),
  location: z
    .string()
    .refine((text) => !/^\S+:\/\//.test(text) || !!webLink(text))
    .optional(),
  notes: z.string(),
  done: z.boolean(),
  confirmed: z.boolean(),
  cancelled: z.boolean().optional(),
  demo: z.literal(false).optional(),
  sources: z.array(
    z.strictObject({
      type: z.enum(['Manual', 'Calendar', 'Announcement', 'Website', 'Canvas', 'Syllabus']),
      name: z.string(),
      externalId: z.string().optional(),
      connectionId: id.optional(),
      sequence: z.number().optional(),
      personal: z.boolean().optional(),
      submitted: z.boolean().optional(),
      syncedDue: when.nullable().optional(),
      originalTime: z.string().optional(),
      zone: z.string().optional(),
      url: link.optional(),
      submissionUrl: link.optional(),
      passage: z.string().optional(),
    }),
  ),
})
const planner = z.strictObject({
  courses: z.array(course),
  tasks: z.array(task),
  changes: z.array(z.strictObject({ taskId: id, before: when, after: when, at: when })),
  theme: z.enum(['light', 'dark', 'system']),
  started: z.boolean(),
  leads: z.array(z.number().int().positive().max(525600)).max(100),
})

// A student may edit labels, due dates, navigation links and completion.
// Only the authenticated connectors can establish an external association,
// personal override or submission status. Local ICS snapshots have no connection.
function verifiedSources(task: Task) {
  return task.sources
    .filter(
      (s) =>
        s.connectionId ||
        s.type === 'Canvas' ||
        s.type === 'Website' ||
        s.personal ||
        s.submitted !== undefined ||
        s.syncedDue !== undefined,
    )
    .map((source) => ({ ...source, url: undefined, submissionUrl: undefined }))
}

function validate(data: unknown, account: Account): Data {
  const result = planner.safeParse(data)
  const failure = new PublicError(
    'Check your planner data. Exclude demo records, unsafe links and private feed URLs.',
  )
  if (!result.success) throw failure
  const { courses, tasks, changes } = result.data
  const courseIds = new Set(courses.map((c) => c.id))
  const taskIds = new Set(tasks.map((t) => t.id))
  const feeds = (account.private.feeds ?? []) as Connection[]
  const removed = account.data.courses.filter((c) => !courseIds.has(c.id))
  if (removed.some((c) => feeds.some((feed) => feed.courses.includes(c.id)))) {
    throw new PublicError('Disconnect in Sources before deleting a linked course.', 409)
  }
  if (
    courseIds.size !== courses.length ||
    taskIds.size !== tasks.length ||
    tasks.some((t) => !courseIds.has(t.courseId)) ||
    changes.some((c) => !taskIds.has(c.taskId))
  )
    throw failure
  const existing = new Map(account.data.tasks.map((t) => [t.id, t]))
  for (const next of tasks) {
    const old = existing.get(next.id)
    if (
      next.confirmed !== (old?.confirmed ?? false) ||
      !isDeepStrictEqual(verifiedSources(next), old ? verifiedSources(old) : [])
    )
      throw new PublicError(
        'Only an authorized sync can change a source connection or verified submission.',
        403,
      )
  }
  return result.data
}

async function readInput(req: IncomingMessage): Promise<Record<string, unknown>> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''))
    throw new PublicError('Send JSON only.', 415)
  const tooLarge = new PublicError('Request exceeds the 8 MiB limit.', 413)
  if (Number(req.headers['content-length']) > maxBytes) throw tooLarge
  const parts: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > maxBytes) throw tooLarge
    parts.push(chunk)
  }
  try {
    const parsed = JSON.parse(Buffer.concat(parts).toString('utf8'), (key, value) => {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error()
      return value
    })
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {
    /* never reflect input or parser details */
  }
  throw new PublicError('Invalid JSON request.')
}

const snapshot = ({ id, username, revision, data }: Account) => ({
  id,
  username,
  revision,
  data,
  stamp: digest(JSON.stringify(data)),
})

export function createApi(
  store: Store,
  action: Action,
  logout: (session: string, id: string) => void,
  special?: Special,
) {
  const url = new URL(process.env.CANARY_ORIGIN || 'http://localhost:3000')
  const secure = url.protocol === 'https:'
  if (
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (!secure &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new Error('CANARY_ORIGIN must be an HTTPS origin or a loopback development origin.')
  const cookie = secure ? '__Secure-canary' : 'canary'
  const expire = () => {
    for (const row of store.expired()) logout(String(row.hash), String(row.owner))
  }
  const timer = setInterval(expire, 60_000).unref()

  const server = createServer({ requestTimeout: 30_000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    function send(result: unknown) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(result ?? null))
    }
    function setToken(value: string) {
      const age = value ? sessionSeconds : 0
      res.setHeader(
        'Set-Cookie',
        cookie +
          '=' +
          value +
          '; Path=/api; HttpOnly; SameSite=Lax; Max-Age=' +
          age +
          (secure ? '; Secure' : ''),
      )
    }
    const token = req.headers.cookie
      ?.split(/;\s*/)
      .find((c) => c.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    const session = token ? digest(token) : ''
    try {
      expire()
      const path = req.url?.split('?')[0]
      if (special && (path === '/api/canvas/callback' || path === '/api/extension')) {
        // Extension requests must authenticate independently of ambient cookies.
        const owner = path === '/api/canvas/callback' && token ? store.owner(session) : undefined
        return await special(req, res, owner ? store.get(owner) : undefined)
      }
      if (req.url !== '/api/planner') throw new PublicError('Unknown endpoint.', 404)
      if (req.method !== 'POST') throw new PublicError('Use POST.', 405)
      if (req.headers.origin !== url.origin)
        throw new PublicError('Check the configured app origin.', 403)
      const input = await readInput(req)
      const { op, username, password } = input
      if (typeof op !== 'string') throw new PublicError('Select an operation.')
      const owner = token ? store.owner(session) : undefined
      function endSession() {
        if (owner) {
          store.revoke(session)
          logout(session, owner)
        }
        setToken('')
      }
      if (op === 'register' || op === 'login') {
        if (typeof username !== 'string' || typeof password !== 'string') throw signedOut()
        store.limit(username)
        const account = await (op === 'register'
          ? store.create(username, password)
          : store.login(username, password))
        endSession()
        setToken(store.startSession(account.id))
        return send(snapshot(account))
      }
      if (!owner && op === 'session') return send(null)
      if (!owner) throw signedOut()
      const account = store.get(owner)
      if (input.owner !== undefined && input.owner !== owner) throw signedOut()
      if (op === 'session' || op === 'snapshot') return send(snapshot(account))
      if (op === 'logout') {
        endSession()
        return send(null)
      }
      if (op === 'delete') {
        if (typeof password !== 'string') throw signedOut()
        store.limit(account.username)
        const check = await store.login(account.username, password)
        if (check.id !== owner || store.owner(session) !== owner) throw signedOut()
        for (const hash of store.remove(owner)) logout(hash, owner)
        setToken('')
        return send(null)
      }
      // Reject stale tabs after an account switch even if revisions happen to match.
      if (input.owner !== owner) throw signedOut()
      if (op === 'save') {
        if (
          input.revision !== account.revision &&
          input.stamp !== digest(JSON.stringify(account.data))
        )
          throw stale()
        account.data = validate(input.data, account)
        store.save(account)
        return send(snapshot(account))
      }
      send(await action(account, session, op, input))
    } catch (err) {
      if (res.headersSent) return res.end()
      const known = err instanceof PublicError
      res.statusCode = known ? err.status : 500
      send({ error: known ? err.message : 'Could not complete this request. Try again later.' })
    }
  })
  server.on('close', () => clearInterval(timer))
  return server
}
