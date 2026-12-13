import { requireAdmin } from '@/lib/auth/guards'
import { FEATURES } from '@/lib/entitlements/catalog'
import { SITE_SWITCHES } from '@/lib/feature-status/catalog'
import { SWITCH_NAMES } from '@/lib/feature-status/copy'
import { featureCopy } from '@/lib/i18n/billing/entitlements'
import { listFeatureStatus } from '@/features/feature-status/lib/admin-queries'
import { FeaturesAdmin, type AdminItem } from '@/features/feature-status/components/FeaturesAdmin'
import type { Locale } from '@/lib/i18n'

// local datetime string for <input type="datetime-local"> (ค่า ISO จาก DB -> เวลาของเครื่องผู้ดู ทำฝั่ง client ถ้าต้องการแม่นกว่านี้)
const toLocalInput = (iso: string | null) => (iso ? iso.slice(0, 16) : '')

export default async function FeaturesAdminPage({ params }: { params: Promise<{ locale: Locale }> }) {
    await requireAdmin() // admin เท่านั้น: ปิดสมัครสมาชิกกระทบทั้งเว็บ (layout ให้ moderator ผ่านแล้ว จึงเช็กซ้ำที่นี่)
    const { locale } = await params
    const rows = new Map((await listFeatureStatus()).map((r) => [r.key, r]))
    const mk = (key: string, name: string, group: AdminItem['group']): AdminItem => {
        const r = rows.get(key)
        return { key, name, group, status: r?.status ?? 'live', reason: r?.reason ?? '', until: toLocalInput(r?.until ?? null) }
    }
    const items = [
        ...SITE_SWITCHES.map((k) => mk(k, SWITCH_NAMES[k][locale], 'site')),
        ...(Object.keys(FEATURES) as (keyof typeof FEATURES)[]).map((k) => mk(k, featureCopy(locale, k).name, 'plus')),
    ]
    return <FeaturesAdmin locale={locale} items={items} />
}
