import 'server-only'
import webpush from 'web-push'
import { isAllowedPushEndpoint } from './push-endpoint'

let ready = false
function init() {
  if (ready) return true
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv = process.env.VAPID_PRIVATE_KEY
  if (!pub || !priv) return false
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@example.com', pub, priv)
  } catch (e) {
    // คีย์ผิดรูปแบบต้องไม่ทำให้ loop ของ cron ล้ม
    console.error('[push] invalid VAPID settings', e instanceof Error ? e.message : 'unknown error')
    return false
  }
  return (ready = true)
}

export type PushSub = { endpoint: string; p256dh: string; auth: string }
export type PushMsg = { title: string; body: string; url: string; tag?: string }

/** ok = ส่งแล้ว · gone = endpoint ตายถาวร (ให้ลบทิ้ง) · fail = ลองใหม่รอบหน้าได้ */
export async function sendPush(sub: PushSub, msg: PushMsg, urgent = false): Promise<'ok' | 'gone' | 'fail'> {
  // SSRF guard: never POST to a host that is not a known push service (also cleans legacy rows via 'gone')
  if (!isAllowedPushEndpoint(sub.endpoint)) return 'gone'
  if (!init()) return 'fail'
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(msg),
      { TTL: 60 * 60 * 24, urgency: urgent ? 'high' : 'normal' },
    )
    return 'ok'
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode
    return code === 404 || code === 410 || code === 401 || code === 403 ? 'gone' : 'fail'
  }
}