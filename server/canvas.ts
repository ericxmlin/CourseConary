import { randomBytes, randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import { z } from 'zod'
import { isPrivateUrl } from '../lib/course'
import type { Candidate } from '../lib/imports'
import type { Course, Kind } from '../lib/types'
import { type Account, digest, PublicError, type Store } from './store'
import { PublicFetchError } from './public-fetch'

type Fetcher = (url: string, init: RequestInit) => Promise<Response>
type Grant = { owner: string; state: string; until: number; issuer: string; exchanging?: boolean }
type Credential = {
  issuer: string
  subject: string
  access: string
  refresh?: string
  expires: number
  version: string
}
type Item = Record<string, unknown>
const credential = (a: Account) => a.private.canvas as Credential | undefined
const grant = (a: Account) => a.private.canvasGrant as Grant | undefined
const scopes = [
  '/courses',
  '/courses/:course_id/assignments',
  '/planner/items',
  '/users/self/todo',
].map((path) => 'url:GET|/api/v1' + path)
const expired = () =>
  new PublicError('Canvas authorization expired or was revoked. Reconnect Canvas.')
const invalid = () => new PublicError('Incomplete Canvas response. Previous tasks were kept.')
const denied = () =>
  new PublicError('Canvas access denied. Check your school’s developer key and permissions.', 403)
const authError = () =>
  new PublicError('Canvas sign-in was cancelled or expired. Start a new connection.')
const object = (v: unknown): Item =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Item) : {}
const label = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 300) : '')
function id(v: unknown) {
  if (typeof v === 'number' && !Number.isSafeInteger(v)) throw invalid()
  return (typeof v === 'string' || typeof v === 'number') && /^\d{1,25}$/.test(String(v))
    ? String(v)
    : ''
}
const token = z.object({
  access_token: z.string().min(1).max(8192),
  refresh_token: z.string().min(1).max(8192).optional(),
  expires_in: z.number().int().nonnegative().optional(),
  user: z.object({ id: z.union([z.number(), z.string()]) }).optional(),
})

function origin(value: string, dev = false) {
  if (!URL.canParse(value)) return ''
  const url = new URL(value)
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) return ''
  if (
    url.protocol === 'https:' ||
    (dev && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  )
    return url.origin
  return ''
}

function link(url: unknown, base: string, gradescope = false) {
  if (typeof url !== 'string' || !url || url.length > 2048 || !URL.canParse(url, base)) return
  const parsed = new URL(url, base)
  if (
    parsed.protocol !== 'https:' ||
    parsed.username ||
    parsed.password ||
    isPrivateUrl(parsed.href)
  )
    return
  if (gradescope) {
    if (!/(^|\.)gradescope\.(?:com|ca|eu|com\.au)$/.test(parsed.hostname)) return
    parsed.search = ''
    parsed.hash = ''
  } else if (parsed.origin !== base) return
  return parsed.href
}

async function json(res: Response) {
  if (!res.body) throw invalid()
  const reader = res.body.getReader()
  const parts: Buffer[] = []
  let size = 0
  while (true) {
    const part = await reader.read()
    if (part.done) break
    size += part.value.length
    if (size > 6 * 1024 * 1024) {
      await reader.cancel()
      throw invalid()
    }
    parts.push(Buffer.from(part.value))
  }
  try {
    return JSON.parse(
      Buffer.concat(parts)
        .toString()
        .replace(/^while\(1\);/, ''),
    ) as unknown
  } catch {
    throw invalid()
  }
}

function nextPage(response: Response, current: URL) {
  const next = response.headers.get('link')?.match(/<([^>]+)>\s*;\s*rel\s*=\s*"?next\b/i)?.[1]
  if (!next) return
  if (!URL.canParse(next, current)) throw invalid()
  const u = new URL(next, current)
  if (
    u.origin !== current.origin ||
    u.pathname !== current.pathname ||
    u.username ||
    u.password ||
    u.hash ||
    isPrivateUrl(u.href)
  )
    throw invalid()
  return u
}

function taskKind(title: string): Kind {
  if (/\bmid[- ]?term\b/i.test(title)) return 'Midterm'
  if (/\bfinal\b/i.test(title)) return 'Final'
  if (/\bquiz\b/i.test(title)) return 'Quiz'
  if (/\bproject\b/i.test(title)) return 'Project'
  return 'Assignment'
}

function date(raw: unknown) {
  if (raw == null || raw === '') return ''
  if (
    typeof raw !== 'string' ||
    !DateTime.fromISO(raw).isValid ||
    !/^\d{4}-\d\d-\d\d(?:T.+(?:Z|[+-]\d\d:\d\d))?$/.test(raw)
  )
    throw invalid()
  return raw
}

export class Canvas {
  private origin = origin(process.env.CANVAS_ORIGIN || '')
  private client = process.env.CANVAS_CLIENT_ID || ''
  private secret = process.env.CANVAS_CLIENT_SECRET || ''
  private app = origin(process.env.CANARY_ORIGIN || 'http://localhost:3000', true)
  private redirect = this.app + '/api/canvas/callback'
  private issuer = this.origin + ':' + this.client
  readonly enabled = !!(this.origin && this.client && this.secret && this.app)
  constructor(
    private store: Store,
    private fetcher: Fetcher = fetch,
  ) {}

  connected(a: Account) {
    const c = credential(a)
    return !!(
      this.enabled &&
      c?.issuer === this.issuer &&
      c.access &&
      (c.expires > Date.now() || c.refresh)
    )
  }
  start(a: Account) {
    if (!this.enabled) throw new PublicError('Canvas OAuth is not configured by the administrator.')
    const owner = a.id
    const state = randomBytes(32).toString('hex')
    const fresh = this.store.get(owner)
    fresh.private.canvasGrant = {
      owner,
      state: digest(state),
      issuer: this.issuer,
      until: Date.now() + 600000,
    } satisfies Grant
    this.store.save(fresh)
    const params = new URLSearchParams({
      client_id: this.client,
      response_type: 'code',
      redirect_uri: this.redirect,
      state,
      scope: scopes.join(' '),
    })
    return this.origin + '/login/oauth2/auth?' + params
  }

  // Authorization headers and authorization codes go only to the administrator's fixed host.
  private async request(url: string, init: RequestInit) {
    if (!this.enabled || new URL(url).origin !== this.origin) throw denied()
    try {
      const response = await this.fetcher(url, {
        ...init,
        signal: AbortSignal.timeout(15000),
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
      })
      if (
        response.status === 429 ||
        (response.status === 403 && response.headers.get('x-rate-limit-remaining') === '0')
      ) {
        const raw = response.headers.get('Retry-After')
        const seconds = raw ? Number(raw) || Math.ceil((Date.parse(raw) - Date.now()) / 1000) : 60
        throw new PublicFetchError(
          'Canvas rate limit reached. The next check will wait.',
          Number.isFinite(seconds) ? Math.max(1, seconds) : 60,
        )
      }
      if (response.status >= 300 && response.status < 400) throw invalid()
      return response
    } catch (error) {
      if (error instanceof PublicFetchError || error instanceof PublicError) throw error
      throw new PublicError('Canvas is unavailable. Check your network or try again later.')
    }
  }

  private async exchange(params: Record<string, string>, prior?: Credential): Promise<Credential> {
    const body = new URLSearchParams({
      client_id: this.client,
      client_secret: this.secret,
      ...params,
    })
    const response = await this.request(this.origin + '/login/oauth2/token', {
      method: 'POST',
      body,
    })
    if (!response.ok) {
      if (response.status === 400 || response.status === 401) throw expired()
      if (response.status === 403) throw denied()
      throw invalid()
    }
    const parsed = token.safeParse(await json(response))
    if (!parsed.success) throw invalid()
    const { access_token, refresh_token, expires_in, user } = parsed.data
    const subject = user ? id(user.id) : prior?.subject
    if (!subject || (prior && subject !== prior.subject)) throw authError()
    return {
      issuer: this.issuer,
      subject,
      access: access_token,
      refresh: refresh_token ?? prior?.refresh,
      expires: Date.now() + (expires_in ?? 3600) * 1000,
      version: randomUUID(),
    }
  }

  async callback(a: Account, params: URLSearchParams) {
    const fresh = this.store.get(a.id)
    const pending = grant(fresh)
    if (
      !this.enabled ||
      !pending ||
      pending.owner !== a.id ||
      pending.exchanging ||
      pending.until < Date.now() ||
      pending.issuer !== this.issuer ||
      params.getAll('state').length !== 1 ||
      pending.state !== digest(params.get('state')!)
    )
      throw authError()
    pending.exchanging = true
    this.store.save(fresh)
    const code = params.get('code')
    if (!code || params.has('error') || params.getAll('code').length !== 1 || code.length > 8192)
      throw authError()
    const next = await this.exchange({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.redirect,
    })
    const latest = this.store.get(a.id)
    const previous = credential(latest)
    if (grant(latest)?.state !== pending.state) throw authError()
    if (previous && (previous.subject !== next.subject || previous.issuer !== next.issuer)) {
      await this.revoke(next)
      throw new PublicError(
        'Disconnect the previous Canvas account before changing schools or students.',
      )
    }
    delete latest.private.canvasGrant
    latest.private.canvas = next
    this.store.save(latest)
  }

  private async revoke(c: Credential) {
    if (c.issuer === this.issuer && c.access)
      await this.request(this.origin + '/login/oauth2/token', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + c.access },
      }).catch(() => {})
  }
  async disconnect(owner: string) {
    const latest = this.store.get(owner)
    const c = credential(latest)
    delete latest.private.canvas
    delete latest.private.canvasGrant
    latest.private.feeds = ((latest.private.feeds ?? []) as { kind: string }[]).filter(
      (f) => f.kind !== 'canvas',
    )
    this.store.save(latest)
    if (c) await this.revoke(c)
  }

  private invalidate(owner: string, c: Credential) {
    const latest = this.store.get(owner)
    if (credential(latest)?.version === c.version) {
      latest.private.canvas = { ...c, access: '', refresh: undefined, expires: 0 }
      this.store.save(latest)
    }
  }

  private async access(owner: string, failed?: string) {
    const current = credential(this.store.get(owner))
    if (!this.enabled || !current?.access || current.issuer !== this.issuer) throw expired()
    if (current.expires > Date.now() + 30000 && failed !== current.version) return current
    if (!current.refresh) {
      if (current.expires > Date.now() && !failed) return current
      this.invalidate(owner, current)
      throw expired()
    }
    const release = this.store.claim(owner, 'canvas-token')
    if (!release)
      throw new PublicFetchError('Canvas authorization is refreshing. Retry shortly.', 15)
    try {
      const next = await this.exchange(
        { grant_type: 'refresh_token', refresh_token: current.refresh },
        current,
      )
      const latest = this.store.get(owner)
      if (credential(latest)?.version !== current.version) throw expired()
      latest.private.canvas = next
      this.store.save(latest)
      return next
    } catch (error) {
      if (error instanceof PublicError && error.message === expired().message)
        this.invalidate(owner, current)
      throw error
    } finally {
      release()
    }
  }

  private async list(owner: string, path: string) {
    const items: Item[] = []
    let page: URL | undefined = new URL(this.origin + '/api/v1/' + path)
    page.searchParams.set('per_page', '100')
    const seen = new Set<string>()
    while (page) {
      if (seen.size >= 40 || seen.has(page.href)) throw invalid()
      seen.add(page.href)
      const url = page.href
      const get = (key: string) =>
        this.request(url, {
          headers: { Authorization: 'Bearer ' + key, Accept: 'application/json+canvas-string-ids' },
        })
      let current = await this.access(owner)
      let response = await get(current.access)
      if (response.status === 401) {
        current = await this.access(owner, current.version)
        response = await get(current.access)
        if (response.status === 401) {
          this.invalidate(owner, current)
          throw expired()
        }
      }
      if (response.status === 403 || response.status === 404) throw denied()
      if (!response.ok) throw invalid()
      const data = await json(response)
      if (
        !Array.isArray(data) ||
        data.length > 1000 ||
        data.some((row) => !row || Array.isArray(row) || typeof row !== 'object')
      )
        throw invalid()
      items.push(...data)
      page = nextPage(response, page)
    }
    return items
  }

  async courses(owner: string) {
    const records = await this.list(
      owner,
      'courses?enrollment_type=student&enrollment_state=active',
    )
    return records.map((item) => {
      const remote = id(item.id)
      if (!remote || !label(item.name)) throw invalid()
      return {
        id: remote,
        name: label(item.name),
        code: label(item.course_code) || label(item.name),
        url: this.origin + '/courses/' + remote,
      }
    })
  }

  async read(owner: string, remoteId: string, course: Course) {
    if (!id(remoteId) || course.demo) throw denied()
    const assignments = await this.list(
      owner,
      'courses/' + remoteId + '/assignments?override_assignment_dates=true&include[]=submission',
    )
    const subject = credential(this.store.get(owner))?.subject
    if (!subject) throw expired()
    const base = this.origin + '/courses/' + remoteId
    const results = new Map<string, Candidate>()
    function add(
      externalId: string,
      title: string,
      due: string,
      name: string,
      url: string,
      submitted: boolean | undefined,
      personal: boolean,
      submissionUrl?: string,
    ) {
      const previous = results.get(externalId)?.task
      if (previous) {
        // The assignment endpoint has priority. Planner can still supply
        // submission information if include[]=submission was unavailable.
        const source = previous.sources[0]
        if (source.submitted === undefined && submitted !== undefined) {
          source.submitted = submitted
          previous.confirmed = submitted
        }
        if (submissionUrl) source.submissionUrl ??= submissionUrl
        return
      }
      if (!title) return
      results.set(externalId, {
        courseCode: course.code,
        warnings: [],
        task: {
          id: randomUUID(),
          courseId: course.id,
          title,
          kind: taskKind(title),
          done: false,
          confirmed: submitted === true,
          notes: '',
          due,
          sources: [
            {
              type: 'Canvas',
              externalId,
              name,
              personal,
              submitted,
              url,
              submissionUrl,
              originalTime: due,
              zone: course.zone,
            },
          ],
        },
      })
    }
    const assignment = (item: Item, from: string) => {
      const assignmentId = id(item.id)
      if (!assignmentId || !label(item.name)) throw invalid()
      if (item.course_id != null && id(item.course_id) !== remoteId) return
      const submission = object(item.submission)
      const own = submission.user_id == null || id(submission.user_id) === subject
      // Canvas returns override-adjusted assignment dates for the requesting
      // student. A personal cached due date takes precedence over the base date.
      const due = date((own && submission.cached_due_date) || item.due_at)
      let submitted: boolean | undefined
      if (own) {
        const state = submission.workflow_state
        if (submission.missing === true || state === 'unsubmitted') submitted = false
        else if (
          state === 'submitted' ||
          state === 'pending_review' ||
          (state === 'graded' && date(submission.submitted_at))
        )
          submitted = true
      }
      const url = link(item.html_url, this.origin) ?? base + '/assignments/' + assignmentId
      const destination = link(object(item.external_tool_tag_attributes).url, this.origin, true)
      add(
        'assignment:' + assignmentId,
        label(item.name),
        due,
        from,
        url,
        submitted,
        !!due,
        destination,
      )
    }
    for (const item of assignments) assignment(item, 'Canvas API')
    const optional = async (path: string) => {
      try {
        return await this.list(owner, path)
      } catch (err) {
        if (err instanceof PublicError && err.status === 403) return null
        throw err
      }
    }
    const since = new Date(Date.now() - 30 * 86400000).toISOString()
    const until = new Date(Date.now() + 90 * 86400000).toISOString()
    const planner = await optional(
      'planner/items?' +
        new URLSearchParams({
          'context_codes[]': 'course_' + remoteId,
          start_date: since,
          end_date: until,
        }),
    )
    for (const row of planner ?? []) {
      const item = object(row.plannable)
      if (id(row.course_id ?? item.course_id) !== remoteId) continue
      const type = label(row.plannable_type)
      if (
        ![
          'assignment',
          'quiz',
          'discussion_topic',
          'planner_note',
          'calendar_event',
          'wiki_page',
        ].includes(type)
      )
        continue
      const taskId = id(row.plannable_id ?? item.id)
      if (!taskId) continue
      const assignmentId = type === 'assignment' ? taskId : id(item.assignment_id)
      const key = assignmentId ? 'assignment:' + assignmentId : 'planner:' + type + ':' + taskId
      const due = date(
        item.due_at ??
          item.todo_date ??
          (['planner_note', 'calendar_event'].includes(type) ? row.plannable_date : undefined),
      )
      const url = link(row.html_url, this.origin) ?? base
      const submitted = object(row.submissions).submitted
      add(
        key,
        label(item.title) || label(item.name),
        due,
        'Canvas Planner',
        url,
        typeof submitted === 'boolean' ? submitted : undefined,
        false,
      )
    }
    const todo = await optional('users/self/todo')
    for (const row of todo ?? []) {
      const item = object(row.assignment)
      if (id(item.course_id ?? row.course_id) !== remoteId || !item.id || row.type === 'grading')
        continue
      assignment(item, 'Canvas To Do')
    }
    const coverage = [
      assignments.length + ' Canvas assignments with available submission states',
      planner ? 'Planner window (30 days back, 90 ahead)' : 'Planner inaccessible',
      todo ? 'To Do is limited by Canvas' : 'To Do inaccessible',
      'Gradescope may have other tasks, extensions and late cutoffs.',
    ].join(' · ')
    return { rows: [...results.values()], coverage }
  }
}
