import 'server-only'
import { serviceClient } from '@/features/subscription/lib/service-client'
import { NOTIF_REGISTRY, type NotifType } from './registry'

/**
 * ใช้จากโค้ด TS ฝั่ง server (webhook, server action) · ฝั่ง SQL เรียก _notify_safe ใน trigger/RPC
 *   await notifyUser('sub_past_due', { to: userId, group: `sub_due:${subId}` })
 * ไม่ throw: noti พังต้องไม่ทำให้งานหลักล้ม
 */
export async function notifyUser(type: NotifType, o: {
  to: string; group: string; actor?: string | null
  target?: { type: string; id: string }; payload?: Record<string, string>
}): Promise<void> {
  const def = NOTIF_REGISTRY[type]
  try {
    const res = await serviceClient().rpc('notify_svc', {
      p_recipient: o.to, p_type: type, p_group: o.group, p_actor: o.actor ?? null,
      p_target_type: o.target?.type ?? null, p_target_id: o.target?.id ?? null,
      p_payload: o.payload ?? {}, p_window: def.windowSec, p_priority: def.priority,
    })
    // supabase-js รายงานความล้มเหลวเป็น { error } ไม่ throw
    if (res?.error) console.error('[notify]', type, res.error)
  } catch (e) { console.error('[notify]', type, e) }
}
