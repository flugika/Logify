'use client'
import { useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { useNotifications } from '../hooks/useNotifications'
import { NotificationList } from './NotificationList'
import { RefreshButton } from './RefreshButton'
import { Tip } from './Tip'

export function NotificationBell({ locale, userId, initialUnread = 0 }: { locale: Locale; userId: string; initialUnread?: number }) {
  const c = getT(locale).noti
  const [open, setOpen] = useState(false)
  const [ringing, setRinging] = useState(0)
  const btn = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const prev = useRef(initialUnread)
  const id = useId()
  const { items, unread, loading, loaded, refresh, markRead, markAll } = useNotifications({ userId, initialUnread, pageSize: 8 })

  // มีของใหม่เข้ามาตอนปิดแผง -> กระดิ่งสั่น (ไม่สั่นตอนโหลดครั้งแรก/ตอนยอดลด)
  useEffect(() => {
    if (unread > prev.current && !open) setRinging((n) => n + 1)
    prev.current = unread
  }, [unread, open])

  useEffect(() => {
    if (!open) return
    const down = (e: PointerEvent) => {
      const t = e.target as Node
      if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key) }
  }, [open])

  const label = unread > 0 ? `${c.bell}, ${c.unreadN(unread)}` : c.bell

  return (
    <div className="relative">
      <Tip label={unread > 0 ? c.unreadN(unread) : c.bell} disabled={open}>
        <button
          ref={btn} type="button" onClick={() => setOpen((o) => !o)}
          aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} aria-label={label}
          className={`group/b relative grid h-10 w-10 touch-manipulation place-items-center rounded-full transition-[transform,background-color,color,box-shadow] duration-200 hover:bg-text/[.09] hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-90 motion-reduce:transition-none motion-reduce:active:scale-100 ${open ? 'bg-text/[.1] text-text' : 'text-text/80'}`}
        >
          <svg key={ringing} viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden
            className={`transition-transform duration-300 group-hover/b:rotate-[10deg] motion-reduce:transition-none ${ringing ? 'nf-ring' : ''}`}>
            <path d="M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" /><path d="M10 20a2 2 0 0 0 4 0" />
          </svg>
          {unread > 0 && (
            <span key={unread} aria-hidden className="nf-pop absolute -right-0.5 -top-0.5 grid">
              <span className="nf-ping absolute inset-0 rounded-full bg-rose-500/70" />
              <span className="relative grid min-w-[1.25rem] place-items-center rounded-full bg-gradient-to-br from-rose-500 to-pink-600 px-1 text-[10.5px] font-bold leading-5 text-white shadow-[0_4px_12px_-2px_rgb(244_63_94/.8)] ring-2 ring-[rgb(var(--bg))]">
                {unread > 99 ? '99+' : unread}
              </span>
            </span>
          )}
        </button>
      </Tip>

      {/* radius: outer = inner + gap
          แผง 28px (1.75rem) − padding 8px (px-2) = รายการ/ปุ่มดูทั้งหมด 20px (1.25rem)
          รายการ 20px − padding 8px (p-2) = ชิปไอคอน 12px · ปุ่มในหัวแผง 28px − padding 16px (px-4) = 12px (rounded-xl) */}
      {open && (
        <div
          ref={panel} id={id} role="dialog" aria-label={c.title} data-lenis-prevent
          className="nf-panel fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[70] rounded-[1.75rem] bg-[rgb(var(--surface))] text-text shadow-[0_0_0_1px_rgb(var(--text)/.14),0_50px_90px_-30px_rgb(0_0_0/.75),0_30px_70px_-40px_rgb(var(--c-accent)/.6)] sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-3 sm:w-[25rem]"
        >
          {/* หัวแผง: glow สีแบรนด์ ให้แยกจากพื้นหลังชัด */}
          <div className="relative isolate px-4 pb-3 pt-4">
            <span aria-hidden className="absolute inset-0 -z-10 rounded-t-[1.75rem] bg-[radial-gradient(90%_140%_at_0%_0%,rgb(var(--a1)/.38),transparent_60%),radial-gradient(80%_140%_at_100%_0%,rgb(var(--a3)/.3),transparent_60%)]" />
            <div className="flex items-center gap-2">
              <div className="mr-auto min-w-0">
                <h2 className="font-serif text-lg font-bold leading-tight">{c.title}</h2>
                <p className="text-xs text-text/70" aria-live="polite">{unread > 0 ? c.unreadN(unread) : c.emptyUnread}</p>
              </div>
              <RefreshButton onRefresh={refresh} busy={loading} label={c.refresh} busyLabel={c.refreshing} doneLabel={c.refreshed} />
              {unread > 0 && (
                <Tip label={c.markAll}>
                  <button type="button" onClick={markAll} aria-label={c.markAll}
                    className="grid h-9 w-9 place-items-center rounded-xl text-text/70 transition-[transform,background-color,color] duration-200 hover:bg-text/[.09] hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-90 motion-reduce:transition-none">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m2 13 4.5 4.5L15 8" /><path d="m11 16 1.5 1.5L22 8" /></svg>
                  </button>
                </Tip>
              )}
            </div>
          </div>

          <div className="px-2 pb-2">
            <div data-lenis-prevent className="max-h-[min(24rem,calc(100dvh-15rem))] overflow-y-auto overscroll-contain">
              <NotificationList items={items} loaded={loaded} locale={locale} onRead={markRead} onNavigate={() => setOpen(false)} />
            </div>
            <Link href={`/${locale}/notifications`} onClick={() => setOpen(false)}
              className="group/v mt-1.5 flex items-center justify-center gap-1.5 rounded-[1.25rem] bg-text/[.06] p-3 text-sm font-semibold text-text/85 transition-[background-color,transform] duration-200 hover:bg-text/[.11] hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 active:scale-[.98] motion-reduce:transition-none">
              {c.viewAll}
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="transition-transform duration-200 group-hover/v:translate-x-1 motion-reduce:transition-none"><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg>
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
