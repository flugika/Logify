import { redirect } from 'next/navigation'
import { getAuthUser } from '@/lib/auth/session'
import { getUnreadCount } from '@/features/notifications/lib/queries'
import { NotificationsPage } from '@/features/notifications/components/NotificationsPage'
import type { Locale } from '@/lib/i18n'

export const dynamic = 'force-dynamic'

export default async function Page({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params
  const user = await getAuthUser()
  if (!user) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/notifications`)}`)
  const unread = await getUnreadCount()
  return <NotificationsPage locale={locale} userId={user.id} initialUnread={unread} />
}
