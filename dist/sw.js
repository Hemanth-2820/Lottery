// Murugan service worker: lets phones install the app and shows phone notifications.
// It NEVER keeps old copies: every page and file comes fresh from the server, so updates show at once.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k)      // remove anything an old version saved
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  const r = e.request
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return
  // the page itself: always ask the server (no browser cache), so a new deploy is picked up on the next open
  if (r.mode === 'navigate') e.respondWith(fetch(r, { cache: 'no-store' }).catch(() => fetch(r)))
})

// a notification from the server (wins, results, wallet, referral)
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {} } catch { d = { title: e.data ? e.data.text() : '' } }
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || 'Murugan', {
      body: d.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: 'mg-' + (d.id || Date.now()),
      vibrate: [120, 60, 120], data: { tab: d.tab || 'home' },
    })
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage({ type: 'notif' })   // open app: refresh the bell
  })())
})

// tap on the notification: open the app on the right screen
self.addEventListener('notificationclick', e => {
  e.notification.close()
  const tab = e.notification.data?.tab || 'home'
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const c = all.find(x => new URL(x.url).origin === location.origin)
    if (c) { await c.focus(); c.postMessage({ type: 'open', tab }) }
    else await self.clients.openWindow('/?tab=' + encodeURIComponent(tab))
  })())
})
