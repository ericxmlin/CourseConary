import { randomUUID } from 'node:crypto'
import { parseSubscription, type Candidate } from '../lib/imports'
import type { Account } from './store'
import { PublicError } from './store'
import type { Download } from './public-fetch'
import type { Feed } from './sync'

export function readCalendar(result: Download, secret: string) {
  let rows: Candidate[]
  try {
    const text = result.body.toString()
    const addresses = new Set<string>()
    for (const address of [secret, result.url]) {
      const normalized = new URL(address.replace(/^webcal:/i, 'https:'))
      normalized.hash = ''
      addresses.add(address)
      addresses.add(normalized.href)
      addresses.add(normalized.href.replace(/^https:/, 'webcal:'))
    }
    function exposesAddress(value: unknown): boolean {
      if (typeof value === 'string') {
        for (const url of addresses) if (value.includes(url)) return true
      }
      return !!value && typeof value === 'object' && Object.values(value).some(exposesAddress)
    }
    // Check unfolded input before truncation and all decoded fields after iCal unescaping.
    if (exposesAddress(text.replace(/\r?\n[ \t]/g, ''))) throw new Error()
    rows = parseSubscription(text, 'Canvas iCal')
    if (exposesAddress(rows)) throw new Error()
  } catch {
    throw new PublicError(
      'Invalid, incomplete or unsupported calendar. Use an authorized Canvas iCal link.',
    )
  }
  return rows
}
type Draft = {
  url: string
  owner: string
  until: number
  rows: Candidate[]
  etag?: string
  modified?: string
}
const drafts = new Map<string, Draft>()
export function preview(session: string, account: Account, url: string, result: Download) {
  const rows = readCalendar(result, url)
  if (!rows.some((r) => !r.task.cancelled))
    throw new PublicError('No active calendar items to map.')
  const id = randomUUID()
  for (const [key, d] of drafts)
    if (d.until < Date.now() || key.startsWith(session + ':')) drafts.delete(key)
  drafts.set(session + ':' + id, {
    owner: account.id,
    url,
    rows,
    etag: result.etag,
    modified: result.modified,
    until: Date.now() + 600000,
  })
  return {
    id,
    items: rows
      .filter((r) => !r.task.cancelled)
      .map(({ task, courseCode }) => ({
        code: courseCode || 'Unlabeled',
        title: task.title,
        due: task.due,
        zone: task.sources[0].zone,
      })),
  }
}
export function withMappings(rows: Candidate[], feed: Feed) {
  const items = []
  for (const row of rows) {
    const courseId = feed.mapping?.find(([key]) => key === (row.courseCode || 'Unlabeled'))?.[1]
    if (!courseId && !row.task.cancelled) continue
    row.task.courseId = courseId || feed.courses[0]
    items.push(row)
  }
  feed.coverage = rows.length
    ? items.length +
      ' of ' +
      rows.length +
      ' events and assignments in this feed window. No Canvas To Do or submission data.'
    : 'Empty calendar window. Existing tasks retained.'
  return items
}
export function subscribe(
  account: Account,
  session: string,
  id: unknown,
  mapping: unknown,
  feed: Feed,
  others: Feed[],
) {
  const key = session + ':' + id
  const draft = drafts.get(key)
  if (!draft || draft.owner !== account.id || draft.until < Date.now())
    throw new PublicError('Preview expired. Preview the feed again.')
  if (others.some((f) => f.kind === 'calendar' && f.secret === draft.url))
    throw new PublicError('Already subscribed to this feed.')
  const codes = new Set(draft.rows.map((r) => r.courseCode || 'Unlabeled'))
  if (
    !Array.isArray(mapping) ||
    !mapping.length ||
    mapping.some(
      (pair) =>
        !Array.isArray(pair) ||
        !codes.has(pair[0]) ||
        !account.data.courses.some((c) => !c.demo && c.id === pair[1]),
    )
  )
    throw new PublicError('Select at least one course mapping.')
  feed.mapping = mapping
  feed.courses = [...new Set<string>(mapping.map((p) => p[1]))]
  feed.secret = draft.url
  feed.lastAttempt = feed.lastSuccess = Date.now()
  feed.nextCheck = Date.now() + 60000
  feed.modified = draft.modified
  feed.etag = draft.etag
  drafts.delete(key)
  return withMappings(draft.rows, feed)
}

export function clearDrafts(session?: string) {
  for (const [key, d] of drafts)
    if (d.until <= Date.now() || (session && key.startsWith(session + ':'))) drafts.delete(key)
}
