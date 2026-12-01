import { LoginForm } from '@/features/auth/components/LoginForm'
import { AuthShell } from '@/features/auth/components/AuthShell'
import type { Locale } from '@/lib/i18n'

export default async function LoginPage({
    params, searchParams,
}: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string }> }) {
    const { locale } = await params
    const { next } = await searchParams
    return (
        <AuthShell>
            <LoginForm locale={locale} next={next} />
        </AuthShell>
    )
}