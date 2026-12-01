import { notFound } from 'next/navigation'
import { WriteForm } from '@/features/articles/components/WriteForm'
import { getCategories, getTrackOptions, getMoods, getMyBooks, getMyArticle } from '@/lib/data'
import { type Locale } from '@/lib/i18n'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// แก้ไขบทความของตัวเอง ทั้งฉบับร่างและที่เผยแพร่แล้ว
export default async function EditArticlePage({ params }: { params: Promise<{ locale: Locale; id: string }> }) {
    const { locale, id } = await params
    if (!UUID.test(id)) notFound()
    const [article, categories, moods, books, tracks] = await Promise.all([
        getMyArticle(id), getCategories(), getMoods(), getMyBooks(), getTrackOptions(),
    ])
    if (!article) notFound()
    return <WriteForm key={article.id} locale={locale} categories={categories} moods={moods} books={books} tracks={tracks} draft={article} />
}
