'use server'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireModerator } from '@/lib/auth/guards'
import type { R, RErr } from '../types'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const note200 = (s?: string) => (s ?? '').trim().slice(0, 200)

// raise exception 'xxx' ใน SQL มาเป็น error.message; แปลงเป็นรหัสให้ UI เลือกข้อความตามภาษา
function mapError(e: { code?: string; message?: string }): RErr {
  if (e.code === '42501') return 'forbidden'
  const m = e.message ?? ''
  if (m.includes('article_not_found')) return 'not_found'
  if (m.includes('nothing_to_resolve')) return 'nothing'
  if (m.includes('not_hidden')) return 'not_hidden'
  if (m.includes('ownership_required') || m.includes('empty_content')) return 'cannot_publish'
  if (m.includes('not_reported')) return 'not_reported'
  return 'failed'
}

// การตัดสินกระทบทั้งหน้าอ่านของบทความและหน้า feed (บทความที่ซ่อน/ลบต้องหายทันที)
const revalidate = () => {
  revalidatePath('/[locale]/admin/reports', 'page')
  revalidatePath('/[locale]/a/[slug]', 'page')
  revalidatePath('/[locale]', 'page')
}

const bad = { ok: false, error: 'not_found' } as const

// guard moderator อยู่ที่นี่ที่เดียว (ชั้นที่สองคือ is_moderator()/is_admin() ใน RPC)
async function call(fn: string, args: Record<string, unknown>, valid = true): Promise<R> {
  await requireModerator() // notFound() ถ้าไม่ใช่ mod (ก่อนตรวจ argument เสมอ)
  if (!valid) return bad
  const sb = await createClient()
  const { error } = await sb.rpc(fn, args)
  if (error) {
    console.error(`[reports:${fn}]`, error)
    return { ok: false, error: mapError(error) }
  }
  revalidate()
  return { ok: true }
}

/** ไม่ผิด (dismiss) = ปิดรีพอร์ตทั้งหมด ปล่อยบทความไว้ · ซ่อน (hide) = ปิดรีพอร์ต + status = hidden */
export async function resolveReports(a: { articleId: string; action: 'dismiss' | 'hide'; note?: string }): Promise<R> {
  return call('admin_resolve_article_reports', {
    p_article: a.articleId, p_action: a.action, p_note: note200(a.note) || null,
  }, UUID.test(a.articleId) && (a.action === 'dismiss' || a.action === 'hide'))
}

export async function restoreArticle(a: { articleId: string; note?: string }): Promise<R> {
  return call('admin_restore_article', { p_article: a.articleId, p_note: note200(a.note) || null }, UUID.test(a.articleId))
}

/** soft delete: เฉพาะ admin (บังคับที่ SQL ด้วย is_admin) */
export async function deleteArticle(a: { articleId: string; note?: string }): Promise<R> {
  return call('admin_delete_article', { p_article: a.articleId, p_note: note200(a.note) || null }, UUID.test(a.articleId))
}

/** เนื้อหาบทความ: โหลดตอนกด "ดูเนื้อหา" เท่านั้น ไม่ฝังในคิว */
export async function fetchArticleContent(
  articleId: string,
): Promise<{ ok: true; content: unknown } | { ok: false; error: RErr }> {
  await requireModerator()
  if (!UUID.test(articleId)) return bad
  const sb = await createClient()
  const { data, error } = await sb.rpc('admin_report_article_content', { p_article: articleId })
  if (error) {
    console.error('[reports:content]', error)
    return { ok: false, error: mapError(error) }
  }
  return { ok: true, content: (data as { content?: unknown } | null)?.content ?? null }
}
