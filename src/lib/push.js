// Phone notifications (Web Push). Works on Android, and on iPhone when the app is added to the Home Screen (iOS 16.4+).
import { api } from './api.js'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const pushState = () => (pushSupported() ? Notification.permission : 'unsupported')   // default | granted | denied | unsupported

const keyBytes = b => { const s = atob((b + '='.repeat((4 - b.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)) }

// ask permission (only from a button tap) and register this phone with the server
export async function enablePush(ask = true) {
  if (!pushSupported()) return 'unsupported'
  let p = Notification.permission
  if (p === 'default' && ask) p = await Notification.requestPermission()
  if (p !== 'granted') return p
  const reg = await navigator.serviceWorker.ready
  const { key } = await api('push_key')
  let sub = await reg.pushManager.getSubscription()
  // the server made new keys? then this phone's old registration no longer works: make a fresh one
  if (sub && sub.options?.applicationServerKey) {
    const a = new Uint8Array(sub.options.applicationServerKey), b = keyBytes(key)
    if (a.length !== b.length || a.some((x, i) => x !== b[i])) { await sub.unsubscribe(); sub = null }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) })
  await api('push_sub', sub.toJSON())
  return 'granted'
}

// on logout: this phone stops getting that player's alerts
export async function disablePush() {
  try {
    if (!pushSupported()) return
    const reg = await navigator.serviceWorker.getRegistration(); const sub = await reg?.pushManager.getSubscription()
    if (sub) { await Promise.race([api('push_unsub', { endpoint: sub.endpoint }).catch(() => {}), new Promise(r => setTimeout(r, 1500))]); await sub.unsubscribe() }
  } catch { /* ignore */ }
}
