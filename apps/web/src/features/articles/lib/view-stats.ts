'use server'
import { createClient } from '@/lib/supabase/server'
import { ShareStats } from './share/share-actions';

export type ArticleStats = {
    totals: { views: number; people: number; reads: number; avg_dwell_ms: number }
    days: { day: string; views: number; reads: number }[]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)

/** สถิติการเข้าชมสำหรับผู้เขียน (DB ตรวจว่าเป็นเจ้าของบทความ — คนอื่นได้ null) */
export async function getArticleStats(articleId: string): Promise<ArticleStats | null> {
    if (!isUuid(articleId)) return null
    const sb = await createClient()
    const { data, error } = await sb.rpc('article_stats', { p_article_id: articleId })
    if (error) { console.error('[getArticleStats]', error.message); return null }
    return (data as ArticleStats | null) ?? null
}

export type AuthorViewStats = {
    total: number
    days: { day: string; views: number; reads: number }[] // 28 วัน เก่า → ใหม่
    top: { id: string; slug: string; title: string; views: number }[]
}

/** ภาพรวมการเข้าชมของผู้เขียนที่ล็อกอินอยู่ (ใช้บนโปรไฟล์ตัวเอง) */
export async function getAuthorViewStats(): Promise<AuthorViewStats | null> {
    const sb = await createClient()
    const { data, error } = await sb.rpc('author_view_stats')
    if (error) { console.error('[getAuthorViewStats]', error.message); return null }
    return (data as AuthorViewStats | null) ?? null
}

export type Insights = { views: ArticleStats | null; shares: ShareStats | null }

/** สถิติทั้งหมดของบทความในคำขอเดียว (views + shares) — DB ตรวจว่าเป็นเจ้าของ */
export async function getArticleInsights(articleId: string): Promise<Insights | null> {
    if (!isUuid(articleId)) return null
    const sb = await createClient()
    const [v, s] = await Promise.all([
        sb.rpc('article_stats', { p_article_id: articleId }),
        sb.rpc('share_stats', { p_article_id: articleId }),
    ])
    if (v.error) console.error('[article_stats]', v.error.message)
    if (s.error) console.error('[share_stats]', s.error.message)
    if (v.error && s.error) return null
    const views = (v.data as ArticleStats | null) ?? null
    const shares = (s.data as ShareStats | null) ?? null
    if (!views && !shares) return null // non-owner: เหมือน helper ตัวเดี่ยว
    return { views, shares }
}