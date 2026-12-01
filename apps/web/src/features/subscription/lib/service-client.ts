import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let db: SupabaseClient | null = null

/**
 * Supabase client สิทธิ์ service_role (ข้าม RLS) ใช้เฉพาะ webhook / action ฝั่ง server ที่ตรวจสิทธิ์ผู้เรียกแล้วเท่านั้น
 * ถ้า lib/supabase/admin.ts ของคุณมี client แบบนี้อยู่แล้ว สลับมาใช้ตัวนั้นแทนได้
 */
export function serviceClient(): SupabaseClient {
  if (db) return db
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY is not set')
  db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  return db
}
