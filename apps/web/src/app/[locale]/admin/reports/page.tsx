import type { Metadata } from 'next'
import { requireModerator } from '@/lib/auth/guards'
import { getSession } from '@/lib/auth/session'
import type { Locale } from '@/lib/i18n'
import { getReportsAdminDict } from '@/lib/i18n/reports/admin'
import { getAdminReports } from '@/features/reports/lib/queries'
import { ReportsAdmin } from '@/features/reports/components/ReportsAdmin'

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params
  return { title: `${getReportsAdminDict(locale).title} · Logify`, robots: { index: false } }
}

export default async function AdminReportsPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params
  await requireModerator()

  // โหลดทั้ง 2 สถานะรอบเดียว: สลับแท็บฝั่ง client ไม่ยิง request เพิ่ม (เหมือน admin/music)
  const [pending, done, session] = await Promise.all([
    getAdminReports('pending'),
    getAdminReports('done'),
    getSession(),
  ])

  return (
    <ReportsAdmin
      locale={locale}
      initial={{ pending, done }}
      canDelete={session.role === 'admin'} // ซ่อนปุ่มเท่านั้น ตัวบังคับจริงคือ is_admin() ใน RPC
      me={session.profile?.pen_name ?? null}
    />
  )
}
