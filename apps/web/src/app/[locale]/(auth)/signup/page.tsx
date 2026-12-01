import { SignupForm } from '@/features/auth/components/SignupForm'
import { AuthShell } from '@/features/auth/components/AuthShell'
import { SamplePanel, SampleLine } from '@/features/auth/components/SamplePanel'
import type { Locale } from '@/lib/i18n'

export default async function SignupPage({
    params, searchParams,
}: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string }> }) {
    const { locale } = await params
    const { next } = await searchParams
    return (
        <AuthShell aside={<SamplePanel locale={locale} />} intro={<SampleLine locale={locale} />}>
            <SignupForm locale={locale} next={next} />
        </AuthShell>
    )
}