import { requireUser } from '@/lib/auth/guards'
import { getEntitlements } from '@/lib/entitlements'
import { getStatusMap } from '@/lib/feature-status'
import { planLabel, uiCopy } from '@/lib/i18n/billing/entitlements'
import { PlusBadge } from '@/features/subscription/components/PlusBadge'
import { AutoRefresh } from '@/features/subscription/components/AutoRefresh'
import { FeatureGroups } from '@/features/subscription/components/PlusFeatureList'
import { SubscriptionPanel } from '@/features/subscription/components/SubscriptionPanel'
import { getUpgradeHref } from '@/features/subscription/lib/upgrade'
import { getT, type Locale } from '@/lib/i18n'

/** แพ็กเกจของฉัน: สถานะสมาชิก + ฟีเจอร์ที่ใช้ได้ (อ่านจาก my_entitlements() ชุดเดียวกับที่ gate ใช้) */
export default async function PlanPage({ params, searchParams }: {
    params: Promise<{ locale: Locale }>
    searchParams: Promise<{ checkout?: string }>
}) {
    const { locale } = await params
    const { checkout } = await searchParams
    const t = getT(locale)
    await requireUser(locale, `/${locale}/settings/plan`)

    const [ent, upgradeHref, status] = await Promise.all([getEntitlements(), getUpgradeHref(locale), getStatusMap()])
    const ui = uiCopy(locale)
    const isMember = ent.plan !== 'free' && ent.plan !== 'guest'
    const justPaid = checkout === 'success'
    const waiting = justPaid && !isMember

    return (
        <div className="mx-auto max-w-2xl space-y-6 py-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-text/10 pb-4">
                <h1 className="font-serif text-2xl font-bold">{ui.planTitle}</h1>
                <p className="ml-auto flex items-center gap-2 text-sm text-text/75">
                    {ui.currentPlan}
                    {isMember ? <PlusBadge solid /> : <strong className="font-semibold text-text">{planLabel(ent.plan)}</strong>}
                </p>
            </div>

            {justPaid && (
                <p role="status" className="rounded-2xl bg-primary/10 px-4 py-3 text-sm ring-1 ring-primary/20">
                    {t.billing.panel.success}
                </p>
            )}
            {waiting && <AutoRefresh />}

            <SubscriptionPanel locale={locale} plan={ent.plan} upgradeHref={upgradeHref} />

            <FeatureGroups locale={locale} mode={{ kind: 'status', ent, status }} />
        </div>
    )
}
