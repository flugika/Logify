import type { ReactNode } from 'react'
import type { Locale } from '@/lib/i18n'
import { hasFeature, type FeatureKey } from '@/lib/entitlements'
import { LockedFeature } from './LockedFeature'
import { getUpgradeHref } from '../lib/upgrade'

/**
 * บล็อกในหน้า (server component): มีสิทธิ์ = แสดง children, ไม่มี = แสดงกล่องล็อก (หรือ fallback)
 * นี่คือการควบคุมการแสดงผล ไม่ใช่ความปลอดภัย: ข้อมูลและการเขียนต้องถูกกันที่ DB เสมอ
 */
export async function FeatureGate({ feature, locale, children, fallback }: {
    feature: FeatureKey
    locale: Locale
    children: ReactNode
    fallback?: ReactNode
}) {
    if (await hasFeature(feature)) return <>{children}</>
    if (fallback !== undefined) return <>{fallback}</>
    return (
        <LockedFeature
            locale={locale}
            feature={feature}
            upgradeHref={await getUpgradeHref(locale)}
            variant="inline"
        />
    )
}