// วางที่ src/features/engagement/queries.ts
import 'server-only'
import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

export type ViewerArticleState = { liked: boolean; saved: boolean; following: boolean }
const NONE: ViewerArticleState = { liked: false, saved: false, following: false }

// RPC ถูก revoke จาก anon: เรียกเฉพาะตอนล็อกอิน (ส่ง loggedIn มาจากหน้าที่รู้ uid อยู่แล้ว ไม่ต้องยิง auth ซ้ำ)
// cache: page + component ลูกเรียกซ้ำใน request เดียวได้ ยิง DB ครั้งเดียว
export const getViewerArticleState = cache(
    async (articleId: string, loggedIn: boolean): Promise<ViewerArticleState> => {
        if (!loggedIn) return NONE
        try {
            const supabase = await createClient()
            const { data, error } = await supabase.rpc('viewer_article_state', { p_article_id: articleId })
            if (error || !data || typeof data !== 'object') return NONE
            const d = data as Record<string, unknown>
            return { liked: d.liked === true, saved: d.saved === true, following: d.following === true }
        } catch {
            return NONE
        }
    },
)

// หน้าโปรไฟล์: ไม่มีบทความให้อิง
export const getViewerFollows = cache(async (userId: string, loggedIn: boolean): Promise<boolean> => {
    if (!loggedIn) return false
    try {
        const supabase = await createClient()
        const { data, error } = await supabase.rpc('viewer_follows', { p_user_id: userId })
        return !error && data === true
    } catch {
        return false
    }
})