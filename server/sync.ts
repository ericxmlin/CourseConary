import { Canvas } from './canvas'
import { scan, websiteSuggestions, websitePrompt } from './website'
import { AI } from './ai'
import { approvedModel } from './analysis'
import { preview, subscribe, readCalendar, withMappings } from './calendar'
import { reconcile, resolve, type Review } from './reconcile'
import { DateTime } from 'luxon'
import type { Candidate } from '../lib/imports'
import { randomUUID } from 'node:crypto'
import type { Connection, LinkName } from '../lib/course'
import { isPrivateUrl, linkLabels } from '../lib/course'
import { Store, PublicError, type Account, digest } from './store'
import { download, PublicFetchError } from './public-fetch'

export type Feed = Connection & {
  pairing?: { hash: string; expires: number; courseId: string; url: string }
  remoteId?: string
  lastAI?: string
  review?: Review[]
  mapping?: [string, string][]
  secret?: string
  key?: LinkName
  hash?: string
  etag?: string
  modified?: string
  failures?: number
}
export function feeds(account: Account) {
  return (account.private.feeds ??= []) as Feed[]
}
export function describe(feed: Feed): Connection {
  const {
    id,
    name,
    kind,
    courses,
    lastSuccess,
    lastAttempt,
    error,
    coverage,
    added,
    changed,
    pending,
    interval,
    nextCheck,
    url,
  } = feed
  return {
    pairedUntil: feed.pairing?.expires,
    history: feed.history,
    excerpt: feed.excerpt,
    review: feed.review,
    id,
    name,
    kind,
    courses,
    lastSuccess,
    lastAttempt,
    error,
    coverage,
    added,
    changed,
    pending,
    interval,
    nextCheck,
    url,
  }
}
export function source(kind: Feed['kind'], name: string, courses: string[]): Feed {
  return {
    id: randomUUID(),
    kind,
    name,
    courses,
    interval: 0,
    coverage: 'Not checked yet',
    added: 0,
    changed: 0,
    pending: 0,
  }
}
export function state(account: Account) {
  const { id, username, revision, data } = account
  return {
    id,
    username,
    revision,
    data,
    stamp: digest(JSON.stringify(data)),
    connections: feeds(account).map(describe),
  }
}
export type Input = Record<string, unknown>
export function byCourse(account: Account, courseId: unknown) {
  const course = account.data.courses.find((c) => c.id === courseId && !c.demo)
  if (!course) throw new PublicError('Select an existing course.')
  return course
}
function authorizedPage(account: Account, feed: Feed) {
  const live = feeds(account).find((f) => f.id === feed.id)
  return (
    !!live?.key &&
    live.url === feed.url &&
    account.data.courses.some((c) => c.id === live.courses[0] && c.links?.[live.key!] === feed.url)
  )
}
const activeIds = (a: Account) => new Set(feeds(a).map((f) => f.id))
export class Sync {
  private running = new Map<string, Promise<void>>()
  constructor(
    readonly store: Store,
    readonly get = download,
    readonly ai = new AI(store),
    readonly canvas = new Canvas(store),
  ) {}
  async run(owner: string, id: string, manual = false) {
    const key = owner + ':' + id
    const existing = this.running.get(key)
    if (existing) return existing
    const release = this.store.claim(owner, id)
    if (!release) return
    const job = this.check(owner, id, manual).finally(() => {
      release()
      this.running.delete(key)
    })
    this.running.set(key, job)
    return job
  }
  private async check(owner: string, id: string, manual: boolean) {
    const account = this.store.get(owner)
    const feed = feeds(account).find((f) => f.id === id)
    if (!feed) return
    const now = Date.now()
    if ((feed.nextCheck || 0) > now && (feed.error || !manual)) return
    if (now - (feed.lastAttempt || 0) < 5000) return
    const start = feed.lastAttempt
    const first = feed.lastSuccess
    let rows: Candidate[] | undefined
    let assisted: Candidate[] | undefined
    try {
      if (feed.kind === 'canvas' && feed.remoteId) {
        const course = byCourse(account, feed.courses[0])
        const response = await this.canvas.read(owner, feed.remoteId, course)
        rows = response.rows
        feed.coverage = response.coverage
      } else if (feed.kind === 'calendar' && feed.secret) {
        const result = await this.get(feed.secret, 'calendar', feed)
        feed.changed = feed.added = 0
        if (!result.unchanged) {
          rows = withMappings(readCalendar(result, feed.secret), feed)
          feed.modified = result.modified
          feed.etag = result.etag
        }
      } else if (feed.kind === 'website') {
        const course = byCourse(account, feed.courses[0])
        if (!feed.url || !feed.key || course.links?.[feed.key] !== feed.url)
          throw new PublicError('The shortcut changed. Disconnect and authorize the new page.')
        const result = await scan(feed.url, course, this.get)
        feed.added = 0
        feed.changed = 0
        if (feed.hash !== result.hash) {
          const changed = !!feed.hash
          feed.hash = result.hash
          feed.coverage = result.coverage
          rows = result.rows
          const excerpt = result.ambiguous
          feed.excerpt = excerpt && digest(excerpt) !== feed.lastAI ? excerpt : undefined
          // No model runs on a known page or a previously analyzed excerpt.
          const latest = this.store.get(owner)
          if (
            feed.excerpt &&
            (latest.private.ai as { background?: boolean })?.background &&
            authorizedPage(latest, feed)
          ) {
            try {
              const raw = await this.ai.ask(owner, null, 'website', feed.excerpt, websitePrompt)
              assisted = websiteSuggestions(raw, course, feed.url, feed.excerpt)
            } catch {
              feed.coverage += ' AI unavailable or limited. Review pending items manually.'
            }
          }
          if (changed && !rows.length) feed.changed = 1
        }
      }
      feed.error = undefined
      feed.failures = 0
      feed.lastSuccess = Date.now()
      feed.nextCheck = Date.now() + 60000
    } catch (e) {
      feed.error =
        e instanceof PublicError || e instanceof PublicFetchError
          ? e.message
          : 'Check failed. Previous records are unchanged.'
      feed.failures = (feed.failures || 0) + 1
      const delay = e instanceof PublicFetchError ? e.retryAfter || 0 : 0
      feed.nextCheck =
        Date.now() + 1000 * Math.max(delay, Math.min(3600, 30 * 2 ** (feed.failures - 1)))
    }
    feed.lastAttempt = now
    const fresh = this.store.get(owner)
    const current = feeds(fresh).find((f) => f.id === id)
    if (feed.kind === 'website' && !feed.error && !authorizedPage(fresh, feed)) return
    if (!current || current.lastAttempt !== start || current.lastSuccess !== first) return
    feed.pairing = current.pairing
    feed.interval = current.interval
    feed.review = current.review
    if (rows && !feed.error && (rows.length || feed.kind === 'calendar'))
      fresh.data = reconcile(fresh.data, feed, rows, activeIds(fresh))
    if (assisted) suggest(feed, assisted)
    feed.history = [
      {
        at: now,
        error: feed.error,
        added: feed.error ? 0 : feed.added,
        changed: feed.error ? 0 : feed.changed,
        pending: feed.pending,
      },
      ...(feed.history || []).slice(0, 9),
    ]
    Object.assign(current, feed)
    this.store.save(fresh)
  }
  async action(account: Account, session: string, op: string, input: Input) {
    const list = feeds(account)
    if (op === 'state') return state(account)
    if (op === 'canvasStatus')
      return {
        enabled: this.canvas.enabled,
        connected: this.canvas.connected(account),
        origin: this.canvas.enabled ? process.env.CANVAS_ORIGIN : undefined,
      }
    if (op === 'canvasStart') return { url: this.canvas.start(account) }
    if (op === 'canvasCourses') return { courses: await this.canvas.courses(account.id) }
    if (op === 'canvasRevoke') {
      await this.canvas.disconnect(account.id)
      return state(this.store.get(account.id))
    }
    if (op === 'canvasLink') {
      const courses = await this.canvas.courses(account.id)
      const selected = courses.find((c) => c.id === input.remoteId)
      if (!selected) throw new PublicError('Choose an enrolled course from Canvas.')
      const latest = this.store.get(account.id)
      const local = byCourse(latest, input.courseId)
      if (
        feeds(latest).some(
          (f) =>
            f.kind === 'canvas' && (f.remoteId === selected.id || f.courses.includes(local.id)),
        )
      )
        throw new PublicError(
          'This Canvas course is already linked. Disconnect before changing its mapping.',
        )
      const f = source('canvas', 'Canvas API · ' + selected.code, [local.id])
      feeds(latest).push({ ...f, remoteId: selected.id, url: selected.url })
      local.links = { ...local.links, canvas: local.links?.canvas || selected.url }
      this.store.save(latest)
      await this.run(account.id, f.id)
      return state(this.store.get(account.id))
    }
    if (op === 'analyzeWebsite') {
      const feed = list.find((f) => f.kind === 'website' && f.id === input.connectionId)
      if (
        !feed?.excerpt ||
        !authorizedPage(account, feed) ||
        !feed.url ||
        feed.excerpt !== input.text ||
        feed.lastAI === digest(feed.excerpt)
      )
        throw new PublicError('Check for new excerpts before analyzing again.')
      const course = byCourse(account, feed.courses[0])
      const release = this.store.claim(account.id, feed.id)
      if (!release) throw new PublicError('A check is in progress. Try again shortly.')
      try {
        await approvedModel(this.ai, this.store, account.id, session, input)
        const raw = await this.ai.ask(account.id, session, 'website', feed.excerpt, websitePrompt)
        try {
          suggest(feed, websiteSuggestions(raw, course, feed.url, feed.excerpt))
        } catch {
          throw new PublicError('Could not verify model suggestions. Review the source manually.')
        }
        this.store.save(account)
        return state(account)
      } finally {
        release()
      }
    }
    if (op === 'previewFeed') {
      if (typeof input.url !== 'string') throw new PublicError('Enter the private iCal URL.')
      const url = input.url.trim().replace(/^webcal:/i, 'https:')
      return preview(
        session,
        account,
        url,
        await this.get(url, 'calendar').catch((e) => {
          throw new PublicError(e instanceof PublicFetchError ? e.message : 'Calendar unavailable.')
        }),
      )
    }
    if (op === 'schedule') {
      const f = list.find((f) => f.id === input.connectionId)
      if (!f || ![0, 30, 60, 180, 360, 720, 1440].includes(Number(input.minutes)))
        throw new PublicError('Choose a supported check interval.')
      f.interval = Number(input.minutes)
      this.store.save(account)
    } else if (op === 'subscribe') {
      const f = source('calendar', 'Canvas iCal', [])
      const rows = subscribe(account, session, input.draft, input.mapping, f, list)
      list.push(f)
      account.data = reconcile(account.data, f, rows, activeIds(account))
      this.store.save(account)
    } else if (op === 'resolve') {
      const f = list.find((x) => x.id === input.connectionId)
      if (!f) throw new PublicError('Choose an active source.')
      const due = String(input.due || '')
      if (due && !DateTime.fromISO(due).isValid) throw new PublicError('Enter a valid date.')
      account.data = resolve(
        account.data,
        f,
        String(input.key),
        String(input.choice),
        input.keepDate === true,
        due,
        activeIds(account),
      )
      this.store.save(account)
    } else if (op === 'website') {
      const c = byCourse(account, input.courseId)
      const key = input.key as LinkName
      const url = c.links?.[key]
      if (
        input.authorized !== true ||
        !['website', 'assignments', 'schedule'].includes(key) ||
        !url ||
        isPrivateUrl(url)
      )
        throw new PublicError('Authorize a public page first.')
      if (list.some((f) => f.url === url && f.courses.includes(c.id)))
        throw new PublicError('Already connected.')
      const f = source('website', linkLabels[key], [c.id])
      list.push({ ...f, key, url })
      this.store.save(account)
      await this.run(account.id, f.id)
    } else if (op === 'sync') {
      const ids = list.filter(
        (f) =>
          (!input.connectionId || f.id === input.connectionId) &&
          (!input.courseId || f.courses.includes(String(input.courseId))),
      )
      for (const feed of ids) await this.run(account.id, feed.id, input.manual === true)
    } else if (op === 'disconnect') {
      account.private.feeds = list.filter((f) => f.id !== input.connectionId)
      this.store.save(account)
    } else throw new PublicError('Unsupported action.')
    return state(this.store.get(account.id))
  }
}

export function suggest(feed: Feed, rows: Candidate[]) {
  for (const row of rows) {
    const match = feed.review?.find((r) => r.key === row.task.sources[0].externalId)
    if (!match) continue
    match.task.title = row.task.title
    match.task.due = row.task.due || match.task.due
    match.reason = row.warnings.join(' ')
  }
  feed.lastAI = digest(feed.excerpt || '')
  feed.excerpt = undefined
}
