import type { Locale } from '@/lib/i18n'

/** สร้างลิงก์ในกลุ่ม auth ตาม locale และส่ง ?next ต่อไปด้วย */
export const authHref = (locale: Locale, path: string, next?: string) =>
    `/${locale}${path}${next ? `?next=${encodeURIComponent(next)}` : ''}`
