'use client'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import type { Locale } from '@/lib/i18n'
import { describe } from '@/lib/i18n/notifications/notifications'
import { getT } from '@/lib/i18n/t'
import { NOTIF_REGISTRY, hrefFor, type NotifItem as Item } from '../lib/registry'
import { NotifIcon } from './NotifIcon'

function ago(iso: string, l: Locale, nowLabel: string) {
  const s = Math.round((new Date(iso).getTime() - Date.now()) / 1000)
  if (Math.abs(s) < 45) return nowLabel
  const rtf = new Intl.RelativeTimeFormat(l, { numeric: 'auto' })
  const m = Math.round(s / 60), h = Math.round(s / 3600), d = Math.round(s / 86400)
  return Math.abs(m) < 60 ? rtf.format(m, 'minute') : Math.abs(h) < 24 ? rtf.format(h, 'hour') : rtf.format(d, 'day')
}

export function NotificationItem({ n, locale, index = 0, onRead, onNavigate }: {
  n: Item; locale: Locale; index?: number; onRead: (id: string) => void; onNavigate?: () => void
}) {
  const def = NOTIF_REGISTRY[n.type]
  if (!def) return null
  const c = getT(locale).noti
  const text = describe(locale, { type: n.type, count: n.count, payload: n.payload, actorName: n.actors[0]?.pen_name })
  const full = new Date(n.at).toLocaleString(locale)
  return (
    <li className="nf-row" style={{ '--i': Math.min(index, 8) } as CSSProperties}>
      <Link
        href={hrefFor(n, locale)}
        onClick={() => { if (!n.read) onRead(n.id); onNavigate?.() }}
        className={`group/n relative flex items-start gap-3 overflow-hidden rounded-[1.25rem] p-2 transition-[transform,background-color,box-shadow] duration-200 hover:-translate-y-px hover:bg-text/[.07] hover:shadow-[0_10px_24px_-16px_rgb(0_0_0/.55)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:translate-y-0 active:scale-[.985] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 ${n.read ? '' : 'bg-primary/[.1]'}`}
      >
        {!n.read && <span aria-hidden className="absolute inset-y-2.5 left-0 w-[3px] rounded-r-full bg-primary" />}
        <span className="transition-transform duration-300 ease-[cubic-bezier(.3,1.5,.5,1)] group-hover/n:-rotate-6 group-hover/n:scale-110 motion-reduce:transition-none motion-reduce:group-hover/n:transform-none">
          <NotifIcon name={def.icon} tone={def.tone} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-[14px] leading-snug ${n.read ? 'text-text/70' : 'font-semibold text-text'}`}>{text}</span>
          <time dateTime={n.at} title={full} className="mt-1 block w-fit text-xs text-text/60">{ago(n.at, locale, c.now)}</time>
        </span>
        {!n.read && (
          <span className="relative mt-2 grid h-2.5 w-2.5 shrink-0 place-items-center" role="img" aria-label={c.tabUnread}>
            <span aria-hidden className="nf-ping absolute inline-flex h-full w-full rounded-full bg-primary/60" />
            <span aria-hidden className="relative h-2.5 w-2.5 rounded-full bg-primary" />
          </span>
        )}
      </Link>
    </li>
  )
}
