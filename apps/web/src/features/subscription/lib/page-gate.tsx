import 'server-only'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import type { Locale } from '@/lib/i18n'
import { accessFor } from '@/lib/auth/access'
import { requireUser } from '@/lib/auth/guards'
import { getSession } from '@/lib/auth/session'
import { requireFeature } from '@/lib/entitlements'
import { LockedFeature } from '../components/LockedFeature'
import { getUpgradeHref } from './upgrade'

/**
 * ด่านของหน้า อ่านกฎจากทะเบียนกลาง lib/access.ts (key = path ต่อจาก /[locale]/)
 *   - ต้อง login        -> redirect ไปหน้า login พร้อม next
 *   - ต้องมี role       -> notFound() (ไม่เปิดเผยว่ามีหน้านี้)
 *   - ต้องมี feature    -> คืนหน้าล็อก (URL คงเดิม ลิงก์ตรงยังใช้ได้เมื่ออัปเกรดแล้ว)
 * คืน null = ผ่าน
 *
 * ใช้ในหน้า:
 *   const blocked = await gatePage(locale, 'analytics')
 *   if (blocked) return blocked
 */
export async function gatePage(locale: Locale, key: string): Promise<ReactNode | null> {
    const rule = accessFor(key)

    if (rule.auth) await requireUser(locale, `/${locale}/${key}`)

    if (rule.roles) {
        const { role } = await getSession()
        if (!rule.roles.includes(role)) notFound()
    }

    if (rule.feature) {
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