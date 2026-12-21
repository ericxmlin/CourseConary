const cacheName = 'course-canary-shell-v1'
const assets = new Set([
  '/manifest.webmanifest',
  '/icon-192.png',
  '/icon-512.png',
  '/sample.ics',
  '/campus.svg',
  ...['campus', 'planner', 'help', 'focus', 'reminder', 'celebration'].map(
    (name) => `/mascots/${name}.png`,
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
  const cached = await cache.match('/')
  if (!refresh && cached && (await cached.text()) === html) return
  const files = new Set(assets)
  for (const [, url] of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)) {
    files.add(url)
  }
  if (files.size === assets.size) throw new Error('Missing Next.js resources')
  await cache.addAll([...files])

  // Next emits local fonts as URLs in compiled CSS.
  for (const path of [...files].filter((path) => path.endsWith('.css'))) {
    const css = await (await cache.match(path)).text()
    for (const [, src] of css.matchAll(/url\(["']?([^"')]+\.woff2?)["']?\)/g)) {
      const url = new URL(src, new URL(path, self.location.origin))
      if (url.origin === self.location.origin && url.pathname.startsWith('/_next/static/')) {
        files.add(url.pathname)
      }
    }
  }
  await cache.addAll([...files].filter((path) => /\.woff2?$/.test(path)))

  // Never replace the last working entry point with a partially cached build.
  await cache.put('/', response)
  for (const request of await cache.keys()) {
    const { pathname, search } = new URL(request.url)
    if (pathname.startsWith('/_next/static/') && !files.has(pathname + search)) {
      await cache.delete(request)
    }
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    fetch('/', { cache: 'no-cache' })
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

  if (request.mode === 'navigate' && url.pathname === '/') {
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
        return (await cache.match('/')) || Response.error()
      }),
    )
  } else if (url.pathname.startsWith('/_next/static/') || assets.has(url.pathname)) {
    event.respondWith(
      caches.open(cacheName).then(async (cache) => (await cache.match(request)) || fetch(request)),
    )
  }
})
