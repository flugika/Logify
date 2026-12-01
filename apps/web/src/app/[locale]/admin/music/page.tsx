import type { Metadata } from 'next'
import { MusicAdmin } from '@/features/music/components/MusicAdmin'
import { requireModerator } from '@/lib/auth/guards'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { getAdminQueue, getAdminLibrary } from '@/lib/data'
import { getAllMoods } from '@/lib/taxonomy'

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params
  return { title: `${getT(locale).musicAdmin.title} · Logify`, robots: { index: false } }
}

export default async function AdminMusicPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params
  await requireModerator()

  // โหลดทั้ง 3 สถานะครั้งเดียว: การสลับแท็บฝั่ง client จะไม่ยิง request เพิ่ม
  const [pending, approved, rejected, library, moods] = await Promise.all([
    getAdminQueue('pending'),
    getAdminQueue('approved'),
    getAdminQueue('rejected'),
    getAdminLibrary(),
    getAllMoods(),
  ])

  return (
    <MusicAdmin
      locale={locale}
      initialQueue={{ pending, approved, rejected }}
      library={library}
      moods={moods}
    />
  )
}