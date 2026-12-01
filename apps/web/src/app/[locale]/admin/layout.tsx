import { requireModerator, isAdmin } from '@/lib/auth/guards'
import { getStaffCounts } from '@/features/notifications/lib/queries'
import { StaffQueueBar } from '@/features/notifications/components/StaffQueueBar'
import type { Locale } from '@/lib/i18n'

export default async function AdminLayout({
    children,
    params,
}: {
    children: React.ReactNode
    params: Promise<{ locale: string }>
}) {
    await requireModerator()
    const { locale } = await params
    const [counts, admin] = await Promise.all([getStaffCounts(), isAdmin()])
    return (
        <>
            <StaffQueueBar locale={locale as Locale} initial={counts} isAdmin={admin} />
            {children}
        </>
    )
}