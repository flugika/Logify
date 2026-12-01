
import { renderShareCard } from '@/features/profile/lib/share-card';
import type { Locale } from '@/lib/i18n'

export const alt = 'Logify'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

export default async function Image({ params }: { params: Promise<{ locale: Locale; username: string }> }) {
    const { locale, username } = await params
    return (await renderShareCard(username, locale, 'og')) ?? new Response('Not found', { status: 404 })
}