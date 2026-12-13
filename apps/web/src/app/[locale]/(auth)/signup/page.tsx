import { SignupForm } from '@/features/auth/components/SignupForm'
import { AuthShell } from '@/features/auth/components/AuthShell'
import { SamplePanel, SampleLine } from '@/features/auth/components/SamplePanel'
import { gatePage } from '@/features/subscription/lib/page-gate'
import type { Locale } from '@/lib/i18n'

export default async function SignupPage({
    params, searchParams,
}: { params: Promise<{ locale: Locale }>; searchParams: Promise<{ next?: string }> }) {
    const { locale } = await params
    const { next } = await searchParams
    // auth.signup ไม่ live -> แสดง "ปิดรับสมัครชั่วคราว" (DB trigger กันคนยิง API ตรงอีกชั้น)
    const blocked = await gatePage(locale, 'signup')
    if (blocked) return <AuthShell>{blocked}</AuthShell>
    return (
        <AuthShell aside={<SamplePanel locale={locale} />} intro={<SampleLine locale={locale} />}>
            <SignupForm locale={locale} next={next} />
        </AuthShell>
    )
}
