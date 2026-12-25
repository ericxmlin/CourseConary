import { createECDH, ECDH, randomUUID } from 'node:crypto'
import { DateTime, IANAZone } from 'luxon'
import { sendNotification, type PushSubscription } from 'web-push'
import { z } from 'zod'
import { reminderLead } from '../lib/time'
import { digest, PublicError, type Account, type Store } from './store'

function vapid() {
  const publicKey = process.env.CANARY_VAPID_PUBLIC_KEY
  const privateKey = process.env.CANARY_VAPID_PRIVATE_KEY
  const subject = process.env.CANARY_VAPID_SUBJECT
  if (
    !publicKey ||
    !privateKey ||
    !subject ||
    !URL.canParse(subject) ||
    !['mailto:', 'https:'].includes(new URL(subject).protocol)
  )
    return
  try {
    const pair = createECDH('prime256v1')
    pair.setPrivateKey(Buffer.from(privateKey, 'base64url'))
    if (pair.getPublicKey().toString('base64url') === publicKey)
      return { publicKey, privateKey, subject }
  } catch {
    /* Incomplete VAPID configuration cannot enable delivery. */
  }
}

function trustedEndpoint(value: string) {
  if (!URL.canParse(value) || /[\\\s]/.test(value)) return false
  const u = new URL(value)
  if (u.protocol !== 'https:' || u.port || u.password || u.username || u.hash || u.href !== value)
    return false
  switch (u.hostname) {
    case 'fcm.googleapis.com':
      return /^\/(?:fcm\/send|wp)\/[\w:-]+$/.test(u.pathname)
    case 'updates.push.services.mozilla.com':
      return /^\/wpush\/v[12]\/[\w-]+$/.test(u.pathname)
    case 'web.push.apple.com':
      return /^\/[\w/-]+$/.test(u.pathname)
    default:
      return false
  }
}
const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const subscriptionSchema = z.object({
  endpoint: z.string().max(4096).refine(trustedEndpoint),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z
      .string()
      .regex(/^[\w-]{87}$/)
      .refine((value) => {
        try {
          const key = Buffer.from(value, 'base64url')
          return (
            key.length === 65 &&
            key[0] === 4 &&
            Buffer.from(ECDH.convertKey(key, 'prime256v1')).equals(key)
          )
        } catch {
          return false
        }
      }),
  }),
})
const preferences = z.object({
  confirm: z.literal(true),
  subscription: subscriptionSchema,
  zone: z
    .string()
    .max(100)
    .refine((zone) => IANAZone.isValidZone(zone)),
  from: clock,
  to: clock,
  changes: z.boolean(),
})
interface Notifications {
  subscription?: PushSubscription
  zone: string
  from: string
  to: string
  changes: boolean
  enabledAt: number
  attemptedAt?: number
  acceptedAt?: number
  error?: string
  retryAt?: number
  failures?: number
  claim?: string
  // Keys contain neither task names nor calendar URLs.
  sent: Record<string, number>
}
function settings(account: Account) {
  return account.private.notifications as Notifications | undefined
}

export async function notificationAction(
  store: Store,
  account: Account,
  op: string,
  input: Record<string, unknown>,
) {
  const config = vapid()
  let n = settings(account)
  if (op === 'notifyEnable') {
    if (!config) throw new PublicError('The server has not configured Web Push.')
    const parsed = preferences.safeParse(input)
    if (!parsed.success)
      throw new PublicError('Check the time zone, quiet hours and supported push service.')
    const { from, to, zone, changes, subscription } = parsed.data
    if (subscription.expirationTime != null && subscription.expirationTime <= Date.now())
      throw new PublicError('This browser subscription expired. Reconnect the device.')
    n = { from, to, zone, changes, subscription, enabledAt: Date.now(), sent: n?.sent || {} }
    account.private.notifications = n
    store.save(account)
  } else if (op === 'notifyDisable') {
    if (n) {
      delete n.subscription
      delete n.error
      delete n.retryAt
      delete n.claim
      store.save(account)
    }
  } else if (op !== 'notifyStatus') throw new PublicError('Unknown notification action.')
  return {
    key: config?.publicKey,
    enabled: !!n?.subscription,
    zone: n?.zone,
    from: n?.from,
    to: n?.to,
    changes: n?.changes,
    attemptedAt: n?.attemptedAt,
    acceptedAt: n?.acceptedAt,
    error: n?.error,
    retryAt: n?.retryAt,
  }
}

function quiet(n: Notifications, now: number) {
  const current = DateTime.fromMillis(now, { zone: n.zone, locale: 'en-US' }).toFormat('HH:mm')
  return n.from <= n.to ? current >= n.from && current < n.to : current >= n.from || current < n.to
}

// Derive outstanding reminders from current account records on every tick.
// There is no stale copy of the task or credentials in a delayed job.
function pending(account: Account, n: Notifications, now: number) {
  const jobs = new Map<string, number>()
  const { tasks, leads, changes } = account.data
  const changesByTask = new Map<string, number>()
  if (n.changes)
    for (const c of changes) {
      const at = Date.parse(c.at)
      if (at >= n.enabledAt && at <= now && now - at < 86400000) {
        const key = JSON.stringify([c.taskId, c.after])
        changesByTask.set(key, Math.max(changesByTask.get(key) || 0, at))
      }
    }
  for (const t of tasks) {
    if (!t.due || t.demo || t.cancelled || t.done || t.confirmed) continue
    const due =
      t.due.length === 10
        ? DateTime.fromISO(t.due, { zone: n.zone }).endOf('day').toMillis()
        : Date.parse(t.due)
    if (!Number.isFinite(due) || due <= now) continue
    const changed = changesByTask.get(JSON.stringify([t.id, t.due]))
    const lead = reminderLead(t, leads, now)
    if (lead !== undefined) jobs.set(digest(JSON.stringify(['due', t.id, due, lead])), due)
    if (changed)
      jobs.set(
        digest(JSON.stringify(['change', t.id, due, changed])),
        Math.min(due, changed + 86400000),
      )
  }
  for (const id of jobs.keys()) if (n.sent[id] > now) jobs.delete(id)
  return jobs
}

function backoff(value: unknown, attempt: number) {
  const raw = String(value || '')
  const hinted = /^\d+$/.test(raw) ? Number(raw) * 1000 : Date.parse(raw) - Date.now()
  return Math.max(
    Math.min(3600000, 60000 * 2 ** Math.min(6, attempt - 1)),
    Number.isFinite(hinted) ? hinted : 0,
  )
}

export async function dispatch(
  store: Store,
  owner: string,
  send: typeof sendNotification = sendNotification,
): Promise<void> {
  const account = store.get(owner)
  const n = settings(account)
  const config = vapid()
  const now = Date.now()
  if (!config || !n?.subscription) return
  const sub = n.subscription
  if (
    !subscriptionSchema.safeParse(sub).success ||
    (sub.expirationTime != null && sub.expirationTime <= now)
  ) {
    delete n.subscription
    n.error = 'This push subscription expired. Enable this device again.'
    store.save(account)
    return
  }
  if ((n.retryAt || 0) > now || quiet(n, now)) return
  const jobs = pending(account, n, now)
  if (!jobs.size) return
  // Reserve this whole batch before I/O. Competing workers must win the same
  // account revision. A crash after acceptance cannot replay all the alerts.
  const claim = randomUUID()
  n.attemptedAt = now
  n.claim = claim
  for (const [key, until] of Object.entries(n.sent)) if (until <= now) delete n.sent[key]
  for (const [key, until] of jobs) n.sent[key] = until
  store.save(account)
  let failure: { statusCode?: number; headers?: Record<string, string> } | undefined
  try {
    await send(sub, 'planner-update', {
      vapidDetails: config,
      TTL: 0,
      timeout: 10000,
      topic: 'course-canary',
      urgency: 'normal',
    })
  } catch (e) {
    failure = typeof e === 'object' && e !== null ? e : {}
  }
  // Subscriptions may be disabled or replaced while a request is in flight.
  const latest = store.get(owner)
  const status = settings(latest)
  if (!status?.subscription || status.claim !== claim) return
  delete status.claim
  if (!failure) {
    status.acceptedAt = Date.now()
    status.failures = 0
    delete status.retryAt
    delete status.error
  } else if (failure.statusCode === 410 || failure.statusCode === 404) {
    delete status.subscription
    status.error = 'The browser revoked this subscription. Enable this device again.'
  } else {
    // Never capture the push service's body, endpoint or raw error.
    for (const key of jobs.keys()) delete status.sent[key]
    status.failures = (status.failures || 0) + 1
    status.retryAt = Date.now() + backoff(failure.headers?.['retry-after'], status.failures)
    status.error =
      'Push was not accepted. The worker will recheck eligible reminders after backoff.'
  }
  store.save(latest)
}
