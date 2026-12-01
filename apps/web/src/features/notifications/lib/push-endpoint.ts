// Allow-list of Web Push services. The server POSTs to whatever endpoint a user stores, so anything else is SSRF.
// Keep in sync with supabase/migrations/20261130000003_push_endpoint_allowlist.sql.
// No 'server-only' here on purpose: used by the server action, by sendPush and by unit tests.

const EXACT_HOSTS = new Set([
  'fcm.googleapis.com',               // Chrome / Edge / Android (FCM)
  'updates.push.services.mozilla.com', // Firefox
  'web.push.apple.com',               // Safari / iOS
])
const SUFFIX_HOSTS = ['.notify.windows.com'] // WNS (wns2-xxx.notify.windows.com)

export const MAX_ENDPOINT_LENGTH = 1000
export const MAX_P256DH_LENGTH = 128
export const MAX_AUTH_LENGTH = 64

export function isAllowedPushEndpoint(raw: unknown): boolean {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_ENDPOINT_LENGTH || /\s/.test(raw)) return false
  let u: URL
  try { u = new URL(raw) } catch { return false }
  if (u.protocol !== 'https:' || u.username || u.password) return false
  if (u.port && u.port !== '443') return false
  const host = u.hostname.toLowerCase()
  return EXACT_HOSTS.has(host) || SUFFIX_HOSTS.some((s) => host.endsWith(s) && host.length > s.length)
}

export function isValidPushKeys(p256dh: unknown, auth: unknown): boolean {
  return typeof p256dh === 'string' && typeof auth === 'string'
    && p256dh.length > 0 && p256dh.length <= MAX_P256DH_LENGTH
    && auth.length > 0 && auth.length <= MAX_AUTH_LENGTH
}
