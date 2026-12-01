// lib/auth/safe-next.ts
export function safeNext(next: string | null | undefined, locale: string) {
    // ต้องขึ้นต้นด้วย / ตัวเดียว (ไม่ใช่ // หรือ /\) ไม่งั้นอาจเด้งไปเว็บอื่น
    if (typeof next === 'string' && next.length <= 2000
        && !/[\u0000-\u001F\u007F]/.test(next)
        && /^\/(?![\/\\])/.test(next)) return next
    return `/${locale}`
}