'use client'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import type { NotifItem } from '../lib/registry'
import { NotificationItem } from './NotificationItem'

/** ใช้ซ้ำทั้ง dropdown และหน้าเต็ม */
export function NotificationList({ items, loaded, locale, unreadOnly, onRead, onNavigate }: {
  items: NotifItem[]; loaded: boolean; locale: Locale; unreadOnly?: boolean
  onRead: (id: string) => void; onNavigate?: () => void
}) {
  const c = getT(locale).noti
  if (!loaded) {
    return (
      <ul aria-hidden className="space-y-0.5">
        {[0, 1, 2].map((i) => (
          <li key={i} className="flex items-center gap-3 rounded-[1.25rem] p-2">
            <span className="nf-shimmer h-9 w-9 rounded-xl bg-text/10" />
            <span className="flex-1 space-y-2">
              <span className="nf-shimmer block h-3 w-4/5 rounded-full bg-text/10" />
              <span className="nf-shimmer block h-2.5 w-1/4 rounded-full bg-text/10" />
            </span>
          </li>
        ))}
      </ul>
    )
  }
  if (!items.length) {
    return (
      <div className="grid place-items-center gap-3 px-6 py-10 text-center">
        <span aria-hidden className="nf-float grid h-16 w-16 place-items-center rounded-3xl bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 text-primary ring-1 ring-text/10">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" /><path d="M10 20a2 2 0 0 0 4 0" /><path d="M19 3v2M20 4h-2" />
          </svg>
        </span>
        <p className="max-w-[16rem] text-sm leading-relaxed text-text/70">{unreadOnly ? c.emptyUnread : c.emptyAll}</p>
      </div>
    )
  }
  return <ul className="space-y-0.5">{items.map((n, i) => <NotificationItem key={n.id} n={n} locale={locale} index={i} onRead={onRead} onNavigate={onNavigate} />)}</ul>
}
