const uuid = '[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}'
const credential = new RegExp('^' + uuid + '\\.[a-z0-9_-]{43}$', 'i')
const allowedLocal = ['http://localhost:3000', 'http://127.0.0.1:3000']
const site = (url) => url.protocol + '//' + url.hostname
const path = (url) => url.pathname.replace(/\/$/, '')
const blocked = (url) =>
  url.username ||
  url.password ||
  url.hostname.includes('*') ||
  /(^|\.)gradescope\./i.test(url.hostname) ||
  url.href.includes('#') ||
  url.href.includes('?')

export function parsePair(value) {
  try {
    const { app, url, connectionId, token, expires } = value
    if (
      typeof app !== 'string' ||
      typeof url !== 'string' ||
      url.length > 2048 ||
      app.length > 512 ||
      typeof connectionId !== 'string' ||
      !/^[\w-]{1,128}$/.test(connectionId) ||
      typeof token !== 'string' ||
      !credential.test(token) ||
      !Number.isSafeInteger(expires) ||
      expires <= Date.now()
    )
      return
    const service = new URL(app),
      course = new URL(url)
    if (
      app !== service.origin ||
      blocked(service) ||
      blocked(course) ||
      (service.protocol !== 'https:' && !allowedLocal.includes(app)) ||
      course.protocol !== 'https:' ||
      course.pathname === '/' ||
      course.href.includes(token) ||
      service.href.includes(token) ||
      /\*|%2f|%5c|\.ics$/i.test(course.pathname)
    )
      return
    return { app, url: course.href, connectionId, token, expires }
  } catch {
    // Never reflect URL parser errors, JSON input or credentials into the popup.
  }
}

export function permissions(pair) {
  // Chrome grants by scheme and host. Recheck exact origin and path in the worker.
  return [...new Set([pair.app, pair.url].map((href) => site(new URL(href)) + '/*'))]
}

function patterns(pair) {
  const url = new URL(pair.url)
  const base = site(url) + path(url)
  const pages = path(url) ? [base, base + '/'] : [base + '/']
  return pages.flatMap((page) => [page, page + '?*'])
}

function matches(pair, sender) {
  if (!sender.tab || sender.tab.incognito || sender.frameId !== 0 || !URL.canParse(sender.url))
    return false
  const actual = new URL(sender.url)
  const course = new URL(pair.url)
  return (
    !actual.username &&
    !actual.password &&
    actual.origin === course.origin &&
    path(actual) === path(course)
  )
}

const same = (a, b) => a.app === b.app && a.connectionId === b.connectionId
const scriptId = 'course-canary-paired'
export function createRegistry(api, send = fetch) {
  const storage = api.storage.local
  const permitted = (pair) => api.permissions.contains({ origins: permissions(pair) })
  async function apply(before, after) {
    const [existing] = await api.scripting.getRegisteredContentScripts({ ids: [scriptId] })
    const matches = [...new Set(after.flatMap(patterns))]
    if (matches.length) {
      const options = {
        id: scriptId,
        matches,
        js: ['visit.js'],
        allFrames: false,
        runAt: 'document_start',
      }
      if (existing) await api.scripting.updateContentScripts([options])
      else await api.scripting.registerContentScripts([options])
    } else if (existing) await api.scripting.unregisterContentScripts({ ids: [scriptId] })
    await storage.set({ pairs: after })
    const retained = new Set(after.flatMap(permissions))
    for (const origin of new Set(before.flatMap(permissions))) {
      if (!retained.has(origin)) await api.permissions.remove({ origins: [origin] })
    }
  }

  async function dispatch(message, sender) {
    if (sender.id !== api.runtime.id) return { ok: false }
    const popup = sender.url === api.runtime.getURL('popup.html')
    if (!popup && message.action !== 'visit') return { ok: false }
    const { pairs: before = [] } = await storage.get('pairs')
    const pairs = []
    for (const raw of before) {
      const pair = parsePair(raw)
      if (pair && (await permitted(pair))) pairs.push(pair)
    }
    if (message.action === 'add') {
      const pair = parsePair(message.pair)
      if (!pair || !(await permitted(pair))) return { ok: false }
      await apply(before, [...pairs.filter((entry) => !same(entry, pair)), pair])
    } else if (message.action === 'remove') {
      await apply(
        before,
        pairs.filter((entry) => !same(entry, message)),
      )
    } else {
      if (message.action === 'refresh' || before.length !== pairs.length) await apply(before, pairs)
      if (message.action === 'visit') {
        let accepted = false
        const revoked = new Set()
        for (const pair of pairs) {
          if (!matches(pair, sender) || !(await permitted(pair)) || pair.expires <= Date.now())
            continue
          try {
            const result = await send(pair.app + '/api/extension', {
              method: 'POST',
              credentials: 'omit',
              redirect: 'error',
              referrerPolicy: 'no-referrer',
              cache: 'no-store',
              headers: {
                Authorization: 'Bearer ' + pair.token,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ connectionId: pair.connectionId }),
              signal: AbortSignal.timeout(8000),
            })
            if (result.status === 202) accepted = true
            if ([401, 403, 410].includes(result.status)) revoked.add(pair)
          } catch {
            // No retries, visit history or diagnostics containing request data.
          }
        }
        if (revoked.size)
          await apply(
            pairs,
            pairs.filter((pair) => !revoked.has(pair)),
          )
        return { ok: accepted }
      }
      if (message.action === 'list')
        return {
          ok: true,
          pairs: pairs.map(({ app, url, connectionId, expires }) => ({
            app,
            url,
            connectionId,
            expires,
          })),
        }
    }
    return { ok: true }
  }

  // Register listeners synchronously but never store or read a token before
  // Chrome has restricted local storage to trusted extension contexts.
  const secured = storage.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
  let queue = Promise.resolve()
  const request = (message, sender) => {
    const next = queue
      .then(() => secured)
      .then(() => dispatch(message, sender))
      .catch(() => ({ ok: false }))
    queue = next.then(() => {})
    return next
  }
  const refresh = () =>
    request({ action: 'refresh' }, { id: api.runtime.id, url: api.runtime.getURL('popup.html') })
  return { request, refresh }
}
