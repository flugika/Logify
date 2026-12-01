import Link from 'next/link'
import { GuestMenu } from './GuestMenu'
import { UserMenu } from '@/features/auth/components/UserMenu'
import { PlusCta } from '@/features/subscription/components/PlusCta'
import { getPlusOffer } from '@/features/subscription/lib/offer'
import { NotificationBell } from '@/features/notifications/components/NotificationBell'
import { getUnreadCount } from '@/features/notifications/lib/queries'
import { getSession } from '@/lib/auth/session'
import { getStaffBadges } from '@/lib/auth/staff-badges'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { navFor, navStrings } from '@/lib/nav'
import { NavLinks } from './NavLinks'
import { TopBarShell } from './TopBarShell'
import { Logo } from '../ui/Logo'

export async function TopBar({ locale, theme, autoplay }: {
  locale: Locale; theme: 'system' | 'light' | 'dark'; autoplay: boolean
}) {
  const t = getT(locale)
  // cache ต่อ request: Footer/โปรไฟล์เรียกชุดเดียวกัน ไม่ยิง DB ซ้ำ · ผู้เยี่ยมชมไม่เรียก RPC
  const [{ user, profile, role }, offer] = await Promise.all([getSession(), getPlusOffer(locale)])
  const isStaff = role === 'moderator' || role === 'admin'
  // ตัวเลขค้างตรวจบนเมนู "จัดการ" (key ตรงกับ id ใน lib/nav.ts) · เรียกเฉพาะทีมงาน
  const [badges, unread] = await Promise.all([
    isStaff ? getStaffBadges() : Promise.resolve({} as Record<string, number>),
    user ? getUnreadCount() : Promise.resolve(0),
  ])
  const barItems = navFor(role, locale, t, 'bar')

  // ปุ่ม Plus เด่นๆ: เฉพาะคนล็อกอินที่ยังไม่เป็นสมาชิก และแพ็กเกจเปิดขายแล้ว (มือถือเหลือแค่ไอคอนดาว กันแถบแน่น)
  const plusHref = user ? offer : null

  return (
    <TopBarShell>
      <Link href={`/${locale}`} aria-label="Logify" className="logo-link flex items-center">
        <Logo variant="full" className="hidden h-7 sm:block" />
        <Logo variant="mark" className="h-7 sm:hidden" />
      </Link>

      <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-sm sm:gap-2">
        {/* ส่งเฉพาะฟิลด์ที่ใช้ เพื่อไม่พา object ที่ serialize ไม่ได้ข้ามไป client component */}
        <NavLinks
          strings={navStrings(locale)}
          items={barItems.map(({ id, href, label, primary, group, groupLabel, icon, tone, desc }) => ({
            id, href, label, primary, group, groupLabel, icon, tone, desc, badge: badges[id] ?? 0,
          }))}
        />
        {user ? (
          <>
            {plusHref && <PlusCta href={plusHref} label="Plus" ariaLabel={t.plusCTA} size="sm" iconOnlyOnMobile className="shrink-0" />}
            <NotificationBell locale={locale} userId={user.id} initialUnread={unread} />
            <UserMenu locale={locale} theme={theme} autoplay={autoplay} profile={profile} email={user.email} plusHref={plusHref} />
          </>
        ) : (
          <>
            {/* ภาษา/ธีม/เสียง รวมเป็นปุ่มตั้งค่าเดียว (เมนูเดียวกับของผู้ใช้ที่ล็อกอิน) */}
            <GuestMenu locale={locale} theme={theme} autoplay={autoplay} />
            <Link href={`/${locale}/login`} className="btn btn-ghost">
              {t.login}
            </Link>
          </>
        )}
      </nav>
    </TopBarShell>
  )
}