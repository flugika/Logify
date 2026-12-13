import 'server-only'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import type { Locale } from '@/lib/i18n'
import { accessFor } from '@/lib/auth/access'
import { requireUser } from '@/lib/auth/guards'
import { getSession } from '@/lib/auth/session'
import { requireFeature } from '@/lib/entitlements'
import { statusOf, type SiteSwitch } from '@/lib/feature-status'
import { SWITCH_NAMES } from '@/lib/feature-status/copy'
import { StatusNotice } from '@/features/feature-status/components/StatusNotice'
import { LockedFeature } from '../components/LockedFeature'
import { getUpgradeHref } from './upgrade'

/**
 * ด่านของหน้า อ่านกฎจากทะเบียนกลาง lib/auth/access.ts (key = path ต่อจาก /[locale]/)
 *   - ต้อง login        -> redirect ไปหน้า login พร้อม next
 *   - ต้องมี role       -> notFound() (ไม่เปิดเผยว่ามีหน้านี้)
 *   - switch (ฟีเจอร์เว็บ) ไม่ live -> หน้า "เร็วๆ นี้ / ปิดปรับปรุง"
 *   - ต้องมี feature    -> สถานะไม่ live = หน้าสถานะ, ไม่มีสิทธิ์ = หน้าล็อก
 * คืน null = ผ่าน
 */
export async function gatePage(locale: Locale, key: string): Promise<ReactNode | null> {
    const rule = accessFor(key)

    if (rule.auth) await requireUser(locale, `/${locale}/${key}`)

    if (rule.roles) {
        const { role } = await getSession()
        if (!rule.roles.includes(role)) notFound()
    }

    if (rule.switch) {
        const st = await statusOf(rule.switch)
        if (st !== 'live') {
            return <StatusNotice locale={locale} name={SWITCH_NAMES[rule.switch as SiteSwitch][locale]} status={st} />
        }
    }

    if (rule.feature) {
        const st = await statusOf(rule.feature)
        if (st !== 'live') {
            return <LockedFeature locale={locale} feature={rule.feature} upgradeHref={null} variant="page" status={st} />
        }
        const gate = await requireFeature(rule.feature)
        if (!gate.ok) {
            return (
                <LockedFeature
                    locale={locale}
                    feature={rule.feature}
                    upgradeHref={await getUpgradeHref(locale)}
                    variant="page"
                />
            )
        }
    }
    return null
}
