import type { Metadata } from 'next'
import { requireModerator } from '@/lib/auth/guards'
import { getSession } from '@/lib/auth/session'
import type { Locale } from '@/lib/i18n'
import { getSupportAdminDict } from '@/lib/i18n/support/admin'
import { getSupportQueue, getSupportStaff } from '@/features/support/lib/queries'
import { getErrorQueue } from '@/features/errors/lib/queries'
import type { ErrorItem } from '@/features/errors/types'
import { SupportAdmin } from '@/features/support/components/SupportAdmin'

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params
  return { title: `${getSupportAdminDict(locale).title} · Logify`, robots: { index: false } }
}

export default async function AdminSupportPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params
  await requireModerator()
  const session = await getSession()
  const isAdmin = session.role === 'admin' // ซ่อนปุ่มเท่านั้น ตัวบังคับจริงคือ _support_guard(true) / _error_guard() ใน RPC

  // error monitoring เห็นได้เฉพาะ admin (มี stack trace) · โหลดพลาด = ซ่อนแท็บ ไม่ทำให้กล่องข้อความทั้งหน้าพัง
  const loadErrors = (): Promise<ErrorItem[] | null> =>
    isAdmin ? getErrorQueue().catch((e) => { console.error('[errors:queue]', e); return null }) : Promise.resolve(null)

  // โหลดคิวรอบเดียว สลับแท็บฝั่ง client ไม่ยิง request เพิ่ม (เหมือน admin/reports)
  const [live, trash, staff, errors] = await Promise.all([
    getSupportQueue(false),
    isAdmin ? getSupportQueue(true) : Promise.resolve([]),
    getSupportStaff(),
    loadErrors(),
  ])

  return (
    <SupportAdmin
      locale={locale}
      initial={{ live, trash }}
      staff={staff}
      isAdmin={isAdmin}
      meId={session.user?.id ?? null}
      errors={errors}
    />
  )
}
