const prefix = 'notepad-shell-'
const cacheName = prefix + '__VERSION__'
const shell = new Set(__SHELL__)

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([...shell].map(path => new Request(path, { cache: 'reload' })))))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const path = url.pathname.replace(/\/index\.html$/, '/')
  if (!shell.has(path)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    const cached = await cache.match(path)
    if (request.mode !== 'navigate') return cached || fetch(request)
    try {
      const response = await fetch(request)
      return response.ok || !cached ? response : cached
    } catch (error) {
      if (!cached) throw error
      return cached
    }
  })())
})
