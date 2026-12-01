import { notFound } from 'next/navigation'
import { WriteForm } from '@/features/articles/components/WriteForm'
import { getCategories, getTrackOptions, getMoods, getMyBooks, getMyDraft } from '@/lib/data'
import { type Locale } from '@/lib/i18n'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function EditDraftPage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
    const { locale, id } = await params
    if (!UUID.test(id)) notFound()
    const [draft, categories, moods, books, tracks] = await Promise.all([
        getMyDraft(id), getCategories(), getMoods(), getMyBooks(), getTrackOptions(),
    ])
    if (!draft) notFound()
    return <WriteForm key={draft.id} locale={locale} categories={categories} moods={moods} books={books} tracks={tracks} draft={draft} />
}