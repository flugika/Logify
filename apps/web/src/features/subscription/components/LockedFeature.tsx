import Link from 'next/link'
import type { Locale } from '@/lib/i18n'
import type { FeatureKey } from '@/lib/entitlements/catalog'
import type { NotLive } from '@/lib/feature-status/catalog'
import { featureCopy, uiCopy } from '@/lib/i18n/billing/entitlements'
import { StatusNotice } from '@/features/feature-status/components/StatusNotice'
import { PlusBadge } from './PlusBadge'

function LockIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
    )
}

type Props = {
    locale: Locale
    feature: FeatureKey
    /** null = ยังไม่เปิดขายแพ็กเกจ (แสดง "เร็วๆ นี้") ได้จาก getUpgradeHref() ฝั่ง server */
    upgradeHref: string | null
    variant?: 'page' | 'inline'
    /** coming_soon / off จาก feature_status: แสดงข้อความแทน และไม่มีปุ่มอัปเกรด */
    status?: NotLive
}

/** ส่วนแสดงผลล้วน ใช้ได้ทั้ง server และ client component (ไม่เรียก DB เอง) */
export function LockedFeature({ locale, feature, upgradeHref, variant = 'page', status }: Props) {
    const ui = uiCopy(locale)
    const f = featureCopy(locale, feature)

    if (status) return <StatusNotice locale={locale} name={f.name} status={status} variant={variant} />

    const cta = upgradeHref ? (
        <Link href={upgradeHref} className="btn btn-sm btn-primary px-5">{ui.ctaUpgrade}</Link>
    ) : (
        <span className="btn btn-sm btn-ghost cursor-default opacity-60" aria-disabled="true">{ui.ctaSoon}</span>
    )

    if (variant === 'inline') {
        return (
            <div role="note" className="flex items-center gap-3 rounded-2xl bg-chip/40 p-4 ring-1 ring-text/10">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-text/10">
                    <LockIcon />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                        {f.name} <PlusBadge className="ml-1 align-middle" />
                    </p>
                    <p className="text-xs leading-snug text-text/60">{f.blurb}</p>
                </div>
                {cta}
            </div>
        )
    }

    return (
        <section className="mx-auto max-w-md space-y-4 py-16 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-text/10">
                <LockIcon />
            </span>
            <h1 className="font-serif text-2xl font-bold">{f.name}</h1>
            <p className="text-[15px] leading-[1.8] text-text/80">{f.blurb}</p>
            <p className="text-sm text-text/60">{ui.lockedTitle}</p>
            <div className="pt-2">{cta}</div>
        </section>
    )
}
