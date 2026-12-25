// GitHub Pages projects share an origin and Cache Storage. Use only our scope.
const root = new URL(self.registration.scope).pathname
const nextStatic = `${root}_next/static/`
const cacheName = `course-canary-shell-v1${root}`
const assets = new Set([
  `${root}manifest.webmanifest`,
  `${root}icon-192.png`,
  `${root}icon-512.png`,
  `${root}sample.ics`,
  `${root}sample-syllabus.txt`,
  `${root}campus.svg`,
  ...['campus', 'planner', 'help', 'focus', 'reminder', 'celebration'].map(
    (name) => `${root}mascots/${name}.png`,
  ),
])

// A first visit can finish loading Next's scripts before the worker has control.
// Collect them from the static HTML so the first offline reopening works too.
async function saveShell(response, refresh = false) {
  if (
    !response.ok ||
    response.redirected ||
    !response.headers.get('Content-Type')?.includes('text/html')
  ) {
    throw new Error('Planner page unavailable')
  }
  const cache = await caches.open(cacheName)
  const html = await response.clone().text()
  // Static filenames change when Next publishes a new build.
  const cached = await cache.match(root)
  if (!refresh && cached && (await cached.text()) === html) return
  const files = new Set(assets)
  for (const [, src] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (!src.startsWith(nextStatic)) continue
    const url = new URL(src, self.location.origin)
    if (url.pathname.startsWith(nextStatic) && !url.search) files.add(url.pathname)
  }
  if (files.size === assets.size) throw new Error('Missing Next.js resources')
  // Public images keep the same names across releases. Revalidate them on upgrade.
  await cache.addAll(
    [...files].map((path) => (assets.has(path) ? new Request(path, { cache: 'reload' }) : path)),
  )

  // Next emits local fonts as URLs in compiled CSS.
  for (const path of [...files].filter((path) => path.endsWith('.css'))) {
    const css = await (await cache.match(path)).text()
    for (const [, src] of css.matchAll(/url\(["']?([^"')]+\.woff2?)["']?\)/g)) {
      const url = new URL(src, new URL(path, self.location.origin))
      if (url.origin === self.location.origin && url.pathname.startsWith(nextStatic)) {
        files.add(url.pathname)
      }
    }
  }
  await cache.addAll([...files].filter((path) => /\.woff2?$/.test(path)))

  // Never replace the last working entry point with a partially cached build.
  await cache.put(root, response)
  for (const request of await cache.keys()) {
    const { pathname, search } = new URL(request.url)
    if (pathname.startsWith(nextStatic) && !files.has(pathname + search)) {
      await cache.delete(request)
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch(root, { cache: 'no-cache' })
      .then((page) => saveShell(page, true))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search) return

  if (request.mode === 'navigate' && url.pathname === root) {
    const live = fetch(request)
    event.waitUntil(
      live
        .then((page) => saveShell(page.clone()))
        .catch(() => {
          // Offline or incomplete deployment. Keep the previous shell for later.
        }),
    )
    event.respondWith(
      live.catch(async () => {
        const cache = await caches.open(cacheName)
        return (await cache.match(root)) || Response.error()
      }),
    )
  } else if (url.pathname.startsWith(nextStatic) || assets.has(url.pathname)) {
    event.respondWith(
      caches.open(cacheName).then(async (cache) => (await cache.match(request)) || fetch(request)),
    )
  }
})

// Push content is intentionally generic. Never display remote text, task
// titles, student names or links on the lock screen.
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Course Canary', {
      body: 'Open your planner to check upcoming deadlines and recent changes.',
      icon: root + 'icon-192.png',
      tag: 'course-canary-' + root,
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const url = self.registration.scope
      const tabs = await self.clients.matchAll({ type: 'window' })
      const planner = tabs.find((tab) => tab.url === url)
      return planner ? planner.focus() : self.clients.openWindow(url)
    })(),
  )
})
