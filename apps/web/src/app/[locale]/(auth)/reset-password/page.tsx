import { ResetPasswordForm } from '@/features/auth/components/ResetPasswordForm'
import { AuthShell } from '@/features/auth/components/AuthShell'
import type { Locale } from '@/lib/i18n'

export default async function ResetPasswordPage({ params }: { params: Promise<{ locale: Locale }> }) {
    const { locale } = await params
    return (
        <AuthShell>
            <ResetPasswordForm locale={locale} />
        </AuthShell>
    )
}