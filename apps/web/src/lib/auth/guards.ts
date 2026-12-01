import 'server-only'
import { cache } from 'react'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAuthUser } from '@/lib/auth/session'

/** ถามฐานข้อมูลเสมอ ไม่เชื่อ role จาก client/JWT อย่างเดียว (cache ต่อ request) */
export const isModerator = cache(async () => {
    const sb = await createClient()
    const { data } = await sb.rpc('is_moderator')
    return data === true
})

/** admin เท่านั้น (is_moderator คืน true ให้ admin ด้วย จึงต้องมีตัวนี้แยก) */
export const isAdmin = cache(async () => {
    const sb = await createClient()
    const { data } = await sb.rpc('is_admin')
    return data === true
})

export async function requireModerator() {
    if (!(await isModerator())) notFound() // ไม่เปิดเผยว่ามีหน้านี้
}

export async function requireAdmin() {
    if (!(await isAdmin())) notFound()
}

/** ใช้ getAuthUser ที่ cache ต่อ request แล้ว (เดิมยิง auth.getUser() ซ้ำทุกครั้ง) */
export async function requireUser(locale: string, next: string) {
    const user = await getAuthUser()
    if (!user) redirect(`/${locale}/login?next=${encodeURIComponent(next)}`)
    return user
}
