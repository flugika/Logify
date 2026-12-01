// (protected)/me/page.tsx
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { type Locale } from '@/lib/i18n'

export default async function Me({ params }: { params: Promise<{ locale: Locale }> }) {
    const { locale } = await params
    const sb = await createClient()
    const { data: { user } } = await sb.auth.getUser()
    if (!user) redirect(`/${locale}`)
    const username = user.user_metadata?.username as string | undefined
    redirect(username ? `/${locale}/u/${username}` : `/${locale}/settings/profile`)
}