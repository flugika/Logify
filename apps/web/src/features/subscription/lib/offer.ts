import 'server-only'
import { getEntitlements } from '@/lib/entitlements'
import type { Locale } from '@/lib/i18n'
import { getUpgradeHref } from './upgrade'

/**
 * ลิงก์ชวนสมัคร Plus สำหรับ "ปุ่มเด่น" ทุกจุด (TopBar / โปรไฟล์ / ฟุตเตอร์)
 * null = ไม่ต้องแสดงปุ่ม: เป็นสมาชิกอยู่แล้ว หรือแพ็กเกจยังไม่เปิดขาย (plans.is_active = false)
 * ผลถูกแคชต่อ request จึงเรียกจากหลายจุดในหน้าเดียวได้โดยไม่ยิง DB ซ้ำ
 */
export async function getPlusOffer(locale: Locale): Promise<string | null> {
  const ent = await getEntitlements()
  if (ent.plan !== 'free' && ent.plan !== 'guest') return null
  return getUpgradeHref(locale)
}
