'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { CSSProperties } from 'react'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { createClient } from '@/lib/supabase/client'
import { STAFF_QUEUES, type StaffCounts, type Tone } from '../lib/registry'
import { RefreshButton } from './RefreshButton'
import { Tip } from './Tip'

const DOT: Record<Tone, string> = {
  accent: 'bg-violet-500', info: 'bg-sky-500', success: 'bg-emerald-500', warning: 'bg-amber-500', danger: 'bg-rose-500',
}
const PILL: Record<Tone, string> = {
  accent: 'from-violet-500 to-fuchsia-600', info: 'from-sky-400 to-blue-600', success: 'from-emerald-400 to-teal-600',
  warning: 'from-amber-400 to-orange-600', danger: 'from-rose-500 to-pink-600',
}

/** ตัวเลขบนคิวเดียว: ใช้เดี่ยว ๆ ได้ที่อื่น เช่น เมนู/แท็บ */
export function QueueBadge({ n, tone = 'accent', label }: { n: number; tone?: Tone; label: string }) {
  if (n <= 0) return null
  return (
    <span key={n} aria-label={`${label}: ${n}`} className={`nf-pop ml-2 inline-grid min-w-[1.4rem] place-items-center rounded-full bg-gradient-to-br px-1.5 text-[11px] font-bold leading-[1.4rem] text-white shadow-sm ${PILL[tone]}`}>
      {n > 99 ? '99+' : n}
    </span>
  )
}

/** แถบคิวงานของทีมงาน: เรียก Supabase RPC ตรง (DB ตัดคีย์ฝั่ง admin ออกให้ mod แล้ว) · poll 90 วิตอนแท็บมองเห็น */
export function StaffQueueBar({ locale, initial, isAdmin }: { locale: Locale; initial: StaffCounts; isAdmin: boolean }) {
  const c = getT(locale).noti
  const [counts, setCounts] = useState(initial)
  const lastAt = useRef(Date.now())

  const refresh = useCallback(async () => {
    const { data, error } = await createClient().rpc('staff_queue_counts')
    if (!error && data) { setCounts(data as StaffCounts); lastAt.current = Date.now() }
  }, [])

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh() }, 90_000)
    const v = () => { if (document.visibilityState === 'visible' && Date.now() - lastAt.current > 60_000) void refresh() }
    document.addEventListener('visibilitychange', v)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v) }
  }, [refresh])

  const rows = STAFF_QUEUES.filter((q) => isAdmin || !q.admin)
  const total = rows.reduce((s, q) => s + (counts[q.kind] ?? 0), 0)

  return (
    <div className="bleed">
      <nav
        aria-label={c.staff.title}
        className="mx-auto mb-3 flex w-full max-w-[1200px] flex-wrap items-center gap-2 px-5 pt-4 sm:px-8"
      >
        {rows.map((q, i) => {
          const n = counts[q.kind] ?? 0
          const label = c.staff.kinds[q.kind]
          const body = (<><span aria-hidden className={`mr-2 h-2 w-2 rounded-full ${DOT[q.tone]} ${n > 0 ? 'nf-ping' : 'opacity-40'}`} /><span>{label}</span><QueueBadge n={n} tone={q.tone} label={label} /></>)
          const cls = `nf-row inline-flex items-center rounded-full bg-[rgb(var(--surface))] px-3.5 py-2 text-[13px] font-semibold ring-1 transition-[transform,box-shadow,background-color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 motion-reduce:transition-none ${n > 0 ? 'ring-text/20 text-text' : 'ring-text/10 text-text/65'} `
          const style = { '--i': i } as CSSProperties
          return (
            <Tip key={q.kind} label={`${label}: ${n}`}>
              {q.href
                ? <Link href={q.href(locale)} style={style} className={cls + 'hover:-translate-y-0.5 hover:shadow-[0_10px_22px_-14px_rgb(0_0_0/.6)] active:scale-95 motion-reduce:hover:transform-none'}>{body}</Link>
                : <span style={style} className={cls}>{body}</span>}
            </Tip>
          )
        })}
        <span className="ml-auto flex items-center gap-2 text-xs text-text/60">
          {total === 0 && c.staff.none}
          <RefreshButton onRefresh={refresh} label={c.refresh} busyLabel={c.refreshing} doneLabel={c.refreshed} />
        </span>
      </nav>
    </div>
  )
}
