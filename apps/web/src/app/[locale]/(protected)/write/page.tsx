import { WriteForm } from '@/features/articles/components/WriteForm'
import { getCategories, getTrackOptions, getMoods, getMyBooks } from '@/lib/data'
import { type Locale } from '@/lib/i18n'

export default async function WritePage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params
  const [categories, moods, books, tracks] = await Promise.all([
    getCategories(),
    getMoods(),
    getMyBooks(),
    getTrackOptions(),
  ])
  return <WriteForm locale={locale} categories={categories} moods={moods} books={books} tracks={tracks} />
}