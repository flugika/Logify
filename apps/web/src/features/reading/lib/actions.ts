'use server'

import { createClient } from '@/lib/supabase/server'
import { ReadingActionResult } from '../types'

const CODES = ['login', 'rate_limited'] as const

function parse(data: unknown): ReadingActionResult {
  if (!data || typeof data !== 'object') return { ok: false, code: 'error' }
  const d = data as Record<string, unknown>
  if (d.ok === true) return { ok: true }
  const code = CODES.find((c) => c === d.code)
  return { ok: false, code: code ?? 'error' }
}

async function call(
  fn: 'set_reading_personalization' | 'reset_reading_profile',
  args?: Record<string, unknown>,
): Promise<ReadingActionResult> {
  try {
    const sb = await createClient()
    // ยืนยันตัวตนกับ Supabase Auth ก่อน — RPC ยังเช็ก auth.uid() ซ้ำอีกชั้น
    const { data: { user } } = await sb.auth.getUser()
    if (!user) return { ok: false, code: 'login' }
    const { data, error } = await sb.rpc(fn, args)
    if (error) {
      console.error(`[${fn}]`, error.message)
      return { ok: false, code: 'error' }
    }
    return parse(data)
  } catch (e) {
    console.error(`[${fn}]`, e)
    return { ok: false, code: 'error' }
  }
}

/** ส่ง "สถานะที่ต้องการ" (ไม่ใช่ toggle) ยิงซ้ำแล้วผลไม่เพี้ยน */
export async function setPersonalization(on: boolean): Promise<ReadingActionResult> {
  if (typeof on !== 'boolean') return { ok: false, code: 'error' }
  return call('set_reading_personalization', { p_on: on })
}

export async function resetReadingProfile(): Promise<ReadingActionResult> {
  return call('reset_reading_profile')
}