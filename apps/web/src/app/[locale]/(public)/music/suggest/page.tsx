import type { Metadata } from 'next'
import { SuggestForm } from '@/features/music/components/SuggestForm'
import { getActiveMoods } from '@/lib/data'
import { type Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { requireUser } from '@/lib/auth/guards'

export async function generateMetadata({ params }: { params: Promise<{ locale: Locale }> }): Promise<Metadata> {
  const { locale } = await params
  return { title: `${getT(locale).suggestMusic} · Logify` }
}

// หัวข้อ/โครงหน้าย้ายเข้า SuggestForm (แถบซ้าย + เนื้อหา) เพื่อให้ขอบซ้ายตรงกับโลโก้ใน TopBar
export default async function Suggest({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params
  await requireUser(locale, `/${locale}/music/suggest`)
  const moods = await getActiveMoods()
  return <SuggestForm locale={locale} moods={moods} loggedIn />
}