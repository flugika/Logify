import { ForgotPasswordForm } from '@/features/auth/components/ForgotPasswordForm'
import { AuthShell } from '@/features/auth/components/AuthShell'
import type { Locale } from '@/lib/i18n'

export default async function ForgotPasswordPage({ params }: { params: Promise<{ locale: Locale }> }) {
    const { locale } = await params
    return (
        <AuthShell>
            <ForgotPasswordForm locale={locale} />
        </AuthShell>
    )
}