'use server'

import { createClient } from '@/lib/supabase/server'

// 'disabled' = ฟีเจอร์ถูกปิดชั่วคราว/ยังไม่เปิด (feature_status) UI แสดง statusCopy(locale).error
export type EngageCode = 'login' | 'not_found' | 'rate_limited' | 'self' | 'disabled' | 'error'
export type EngageResult =
  | { ok: true; on: boolean; count: number }
  | { ok: false; code: EngageCode }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CODES: readonly EngageCode[] = ['login', 'not_found', 'rate_limited', 'self', 'disabled', 'error']

// แปลงผลจาก RPC (jsonb) เป็น EngageResult อย่างปลอดภัย: รูปแบบไม่ตรง = error
function parse(data: unknown): EngageResult {
  if (!data || typeof data !== 'object') return { ok: false, code: 'error' }
  const d = data as Record<string, unknown>
  if (d.ok === true && typeof d.on === 'boolean' && typeof d.count === 'number') {
    return { ok: true, on: d.on, count: d.count }
  }
  const code = CODES.find((c) => c === d.code)
  return { ok: false, code: code ?? 'error' }
}

async function call(
  fn: 'set_article_like' | 'set_article_save' | 'set_follow',
  args: Record<string, unknown>,
  id: string,
  on: boolean,
): Promise<EngageResult> {
  if (typeof id !== 'string' || !UUID.test(id) || typeof on !== 'boolean') return { ok: false, code: 'error' }
  try {
    const supabase = await createClient()
    // ยืนยันตัวตนกับ Supabase Auth ก่อน (ไม่เชื่อ cookie เฉย ๆ) — RPC ยังเช็ก auth.uid() ซ้ำอีกชั้น
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { ok: false, code: 'login' }
    const { data, error } = await supabase.rpc(fn, args)
    if (error) {
      if (/feature_disabled:/.test(error.message)) return { ok: false, code: 'disabled' } // ปิดชั่วคราวโดยตั้งใจ ไม่ใช่ข้อผิดพลาด
      console.error('[engage]', fn, error)
      return { ok: false, code: 'error' }
    }
    return parse(data)
  } catch (e) {
    console.error('[engage]', fn, e)
    return { ok: false, code: 'error' }
  }
}

// ส่ง "สถานะที่ต้องการ" ไม่ใช่ toggle: กดรัว/ยิงซ้ำแล้วผลไม่เพี้ยน (server นับใหม่จากตารางจริง)
export async function setLike(articleId: string, on: boolean): Promise<EngageResult> {
  return call('set_article_like', { p_article_id: articleId, p_on: on }, articleId, on)
}

export async function setSave(articleId: string, on: boolean): Promise<EngageResult> {
  return call('set_article_save', { p_article_id: articleId, p_on: on }, articleId, on)
}

export async function setFollow(userId: string, on: boolean): Promise<EngageResult> {
  return call('set_follow', { p_user_id: userId, p_on: on }, userId, on)
}
