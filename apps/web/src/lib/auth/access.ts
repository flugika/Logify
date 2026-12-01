// apps/web/src/lib/access.ts
// ทะเบียนกลาง "หน้าไหนต้องการอะไร" ไฟล์เดียว ใช้ร่วมกันทั้ง middleware และตัว guard ในหน้า
// ต้องบริสุทธิ์ (ห้าม import server-only) เพราะ middleware รันบน edge
import type { Role } from '@/lib/nav'
import type { FeatureKey } from '@/lib/entitlements/catalog'

export type Access = {
    /** ต้อง login. middleware บังคับ (เช็กแค่ session ไม่ยิง DB) */
    auth?: boolean
    /** ต้องมี role เหล่านี้. gatePage / layout บังคับโดยอ่าน role จากฐานข้อมูล */
    roles?: Role[]
    /** ต้องมีสิทธิ์ feature นี้. gatePage แสดงหน้าล็อก และ DB ตรวจซ้ำอีกชั้น */
    feature?: FeatureKey
}

/**
 * key = path ต่อจาก /[locale]/ (ไม่มี slash นำหน้า) ใช้ prefix ที่ยาวที่สุดที่ตรง
 * หน้าที่ไม่อยู่ในรายการ = เปิดสาธารณะ
 * เพิ่มหน้าใหม่ที่ต้องล็อก: เพิ่มบรรทัดเดียวที่นี่ (หน้า Plus ให้เรียก gatePage ในหน้านั้นด้วย)
 */
export const ACCESS: Record<string, Access> = {
    write: { auth: true },
    drafts: { auth: true },
    articles: { auth: true },
    books: { auth: true },
    library: { auth: true },
    me: { auth: true },
    settings: { auth: true },
    notifications: { auth: true },
    admin: { auth: true, roles: ['moderator', 'admin'] },
    analytics: { auth: true, feature: 'analytics.access' },
    'music/suggest': { auth: true }, // ยืนยันก่อนเปิด: หน้านี้อาจแสดงข้อความให้ login เองสำหรับ guest
}

const KEYS = Object.keys(ACCESS).sort((a, b) => b.length - a.length)

export function accessFor(rest: string): Access {
    const p = rest.replace(/^\/+|\/+$/g, '')
    const k = KEYS.find((k) => p === k || p.startsWith(`${k}/`))
    return k ? ACCESS[k] : {}
}

export const needsAuth = (rest: string) => accessFor(rest).auth === true
