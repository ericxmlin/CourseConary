import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { digest, type Account, PublicError } from './store'
import { feeds, type Sync, type Input, type Feed } from './sync'
import { isPrivateUrl } from '../lib/course'

function visitUrl(account: Account, feed: Feed, courseId: string) {
  const course = account.data.courses.find((c) => c.id === courseId && feed.courses.includes(c.id))
  if (!course) return
  const href = feed.kind === 'calendar' ? course.links?.canvas : feed.url
  if (!href || !URL.canParse(href) || isPrivateUrl(href)) return
  if (feed.kind === 'website' && (!feed.key || course.links?.[feed.key] !== href)) return
  const url = new URL(href)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    /(^|\.)gradescope\./i.test(url.hostname) ||
    url.pathname === '/' ||
    url.pathname.includes('*') ||
    url.search
  )
    return
  return url.origin + url.pathname
}

export function pairing(sync: Sync, account: Account, op: string, input: Input) {
  const feed = feeds(account).find((f) => f.id === input.connectionId)
  if (!feed) throw new PublicError('Connect a source first.')
  if (op === 'unpair') {
    delete feed.pairing
    sync.store.save(account)
    return { removed: true }
  }
  const courseId = String(input.courseId)
  const url = visitUrl(account, feed, courseId)
  if (!url || input.confirm !== true)
    throw new PublicError(
      'Choose a linked, public course or Canvas path without query parameters. Gradescope is excluded.',
    )
  const expires = Date.now() + 30 * 86400000
  const token = account.id + '.' + randomBytes(32).toString('base64url')
  feed.pairing = { hash: digest(token), expires, courseId, url }
  sync.store.save(account)
  return {
    app: new URL(process.env.CANARY_ORIGIN || 'http://localhost:3000').origin,
    url,
    connectionId: feed.id,
    token,
    expires,
  }
}

export async function trigger(sync: Sync, req: IncomingMessage, res: ServerResponse) {
  const reject = () => res.writeHead(403).end()
  const origin = req.headers.origin
  if (origin) {
    if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) return reject()
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Methods', 'POST')
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    if (req.method === 'OPTIONS') return res.writeHead(204).end()
  }
  const header = req.headers.authorization
  if (
    req.method !== 'POST' ||
    req.url !== '/api/extension' ||
    !header ||
    !/^Bearer [\da-f-]{36}\.[A-Za-z0-9_-]{43}$/.test(header) ||
    req.headers['content-type']?.split(';')[0] !== 'application/json'
  )
    return reject()
  try {
    let body = ''
    for await (const part of req) {
      body += part
      if (body.length > 256) return reject()
    }
    const data = JSON.parse(body)
    if (Object.keys(data).length !== 1 || typeof data.connectionId !== 'string') return reject()
    const token = header.slice(7)
    const account = sync.store.get(token.split('.')[0])
    const f = feeds(account).find((f) => f.id === data.connectionId)
    const pair = f?.pairing
    if (
      !f ||
      !pair ||
      pair.expires <= Date.now() ||
      !timingSafeEqual(Buffer.from(pair.hash), Buffer.from(digest(token))) ||
      visitUrl(account, f, pair.courseId) !== pair.url
    )
      return reject()
    // The scoped capability can only trigger a check. Never return planner data.
    void sync.run(account.id, f.id).catch(() => {})
    return res.writeHead(202).end()
  } catch {
    return reject()
  }
}
