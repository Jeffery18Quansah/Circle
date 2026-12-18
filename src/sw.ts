// Custom service worker: offline caching (Workbox) + background Web Push notifications.
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'

interface SwWindowClient {
  url: string
  focus: () => Promise<SwWindowClient>
  navigate?: (url: string) => Promise<SwWindowClient | null>
}

interface SwPushEvent extends ExtendableEvent {
  data?: { json: () => PushPayload; text: () => string }
}

interface SwNotificationEvent extends ExtendableEvent {
  notification: Notification & { data?: { url?: string } }
}

interface ExtendableEvent extends Event {
  waitUntil: (promise: Promise<unknown>) => void
}

interface SwGlobal {
  __WB_MANIFEST: Array<{ url: string; revision: string | null } | string>
  location: Location
  registration: ServiceWorkerRegistration
  clients: {
    matchAll: (options?: { type?: string; includeUncontrolled?: boolean }) => Promise<SwWindowClient[]>
    openWindow: (url: string) => Promise<SwWindowClient | null>
  }
  skipWaiting: () => void
  addEventListener: {
    (type: 'message', listener: (e: MessageEvent) => void): void
    (type: 'push', listener: (e: SwPushEvent) => void): void
    (type: 'notificationclick', listener: (e: SwNotificationEvent) => void): void
  }
}

interface PushPayload {
  title?: string
  body?: string
  url?: string
  tag?: string
}

declare global {
  interface Window {
    __WB_MANIFEST: Array<{ url: string; revision: string | null } | string>
  }
}

const sw = self as unknown as SwGlobal

// Precache the app shell injected by vite-plugin-pwa and drop stale caches.
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// Send organizer routes to index.html offline, leaving /v/... member links and the legal pages alone.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), {
  denylist: [/^\/v\//, /^\/view\.html/, /^\/legal\//, /^\/(privacy|terms|payments|refunds)\/?$/],
}))

// UpdateBanner sends SKIP_WAITING when the user taps "Update".
sw.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') sw.skipWaiting()
})

// Display background push notifications sent by Supabase Edge Functions.
sw.addEventListener('push', (event) => {
  let payload: PushPayload = {}
  try {
    payload = event.data?.json() ?? {}
  } catch {
    payload = { body: event.data?.text() }
  }
  const title = payload.title || 'Circle'
  const body = payload.body || 'Open Circle to check your circles.'
  const url = payload.url || '/'

  event.waitUntil(
    sw.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: payload.tag,
      data: { url },
    }),
  )
})

// Focus an open Circle window (or open a new one) when the organizer taps a notification.
sw.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = new URL(event.notification.data?.url || '/', sw.location.origin).href

  event.waitUntil((async () => {
    // Reuse a window that's showing the app, never a member page someone has open.
    const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const app = windows.find((client) => {
      const url = new URL(client.url)
      return url.origin === sw.location.origin && !/^\/(v\/|view\.html)/.test(url.pathname)
    })
    if (app?.navigate) {
      const moved = await app.navigate(targetUrl).catch(() => null)
      if (moved) {
        await moved.focus()
        return
      }
    }
    await sw.clients.openWindow(targetUrl)
  })())
})
