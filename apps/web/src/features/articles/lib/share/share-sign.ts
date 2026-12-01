import { createHmac, timingSafeEqual } from 'node:crypto'
import { ogQuery, type ShareOptions } from './share-options'

/**
 * ลายเซ็นของลิงก์การ์ด: พิสูจน์ว่าลิงก์นี้สร้างโดยผู้มีสิทธิ์ Plus (พื้นหลังสีเอง)
 * เพราะ crawler (LINE/Facebook/X) ไม่ได้ล็อกอิน จึงเช็กสิทธิ์สดไม่ได้
 * ต้องตั้ง env SHARE_SIGN_SECRET (สุ่มยาว ๆ) — ไม่ตั้ง = ไม่เซ็น → พื้นหลังสีเองจะไม่แสดงในรูปพรีวิว
 */
const secret = () => process.env.SHARE_SIGN_SECRET || null
const mac = (slug: string, o: ShareOptions, key: string) =>
    createHmac('sha256', key).update(`${slug}?${ogQuery(o)}`).digest('hex').slice(0, 24)

export function signCard(slug: string, o: ShareOptions): string | null {
    const k = secret()
    return k ? mac(slug, o, k) : null
}
export function verifyCard(slug: string, o: ShareOptions, sig: string | null): boolean {
    const k = secret()
    if (!k || !sig || !/^[0-9a-f]{24}$/.test(sig)) return false
    return timingSafeEqual(Buffer.from(mac(slug, o, k)), Buffer.from(sig))
}
