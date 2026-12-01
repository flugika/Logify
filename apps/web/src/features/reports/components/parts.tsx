'use client'
import { usePathname, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Locale } from '@/lib/i18n'
import type { RItem } from '../types'

/* UI เล็กๆ ของหน้ารีพอร์ต: หน้าตาตรงกับ MusicAdmin (ตั้งใจแยกไว้ ไม่แตะไฟล์เดิม) */

const ICON = {
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  bad: 'M6 6l12 12M18 6L6 18',
  warn: 'M12 7v6m0 4h.01',
  back: 'M15 5l-7 7 7 7',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  link: 'M14 4h6v6m0-6L10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  inbox: 'M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.7C3.7 8.5 2 12 2 12s4 7 10 7c1.5 0 2.8-.4 4-1',
  restore: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
} as const
export type IconKey = keyof typeof ICON

export const Ic = ({ n, size = 14, className = '' }: { n: IconKey; size?: number; className?: string }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className}`}><path d={ICON[n]} /></svg>
)

const TONE = {
  warn: 'bg-c-accent/15 text-c-accent',
  bad: 'bg-danger/15 text-danger-text',
  info: 'bg-primary/10 text-primary',
  ok: 'bg-success/15 text-success',
  mute: 'bg-text/10 text-text/70',
}
export const Badge = ({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium leading-4 ${TONE[tone]}`}>{children}</span>
)

export const Count = ({ n, active }: { n: number; active?: boolean }) => (
  <span className={`ml-1.5 inline-block min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums
    ${active ? 'bg-primary-fg/20' : 'bg-text/10'}`}>{n}</span>
)

export const Empty = ({ icon = 'inbox', children, sub, action }: {
  icon?: IconKey; children: React.ReactNode; sub?: string; action?: React.ReactNode
}) => (
  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-text/30 px-6 py-12 text-center">
    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-text/10 text-text/70"><Ic n={icon} size={20} /></span>
    <p className="text-sm font-medium">{children}</p>
    {sub && <p className="text-xs text-text/70">{sub}</p>}
    {action}
  </div>
)

export function Segmented<V extends string>({ id, label, value, onChange, items }: {
  id: string; label: string; value: V; onChange: (v: V) => void; items: { v: V; label: React.ReactNode }[]
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = items.length
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n
      : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (to < 0) return
    e.preventDefault()
    refs.current[to]?.focus()
    onChange(items[to].v)
  }
  return (
    <div role="tablist" aria-label={label} className="grid gap-0.5 rounded-full bg-text/10 p-0.5 text-sm"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))` }}>
      {items.map((it, i) => {
        const on = value === it.v
        return (
          <button key={it.v} ref={(el) => { refs.current[i] = el }} type="button" role="tab" id={`${id}-tab-${it.v}`}
            aria-selected={on} aria-controls={`${id}-panel`} tabIndex={on ? 0 : -1}
            onClick={() => onChange(it.v)} onKeyDown={(e) => onKey(e, i)}
            className={`whitespace-nowrap rounded-full px-3 py-2 transition active:scale-95 focus-visible:rounded-full
              ${on ? 'bg-primary font-medium text-primary-fg shadow-sm' : 'text-text/80 hover:bg-text/[0.16] hover:text-text'}`}>
            {it.label}
          </button>
        )
      })}
    </div>
  )
}

const ago = (iso: string, l: Locale) => {
  const m = Math.max(1, Math.round((Date.now() - +new Date(iso)) / 60000))
  const f = new Intl.RelativeTimeFormat(l, { numeric: 'auto' })
  return m < 60 ? f.format(-m, 'minute') : m < 1440 ? f.format(-Math.round(m / 60), 'hour') : f.format(-Math.round(m / 1440), 'day')
}
/** เวลาสัมพัทธ์: เรนเดอร์หลัง mount เพื่อไม่ชน hydration */
export function Ago({ iso, l }: { iso: string; l: Locale }) {
  const [t, setT] = useState('')
  useEffect(() => setT(ago(iso, l)), [iso, l])
  return <time dateTime={iso} title={new Date(iso).toLocaleString(l)}>{t}</time>
}

/** URL state: อัปเดตพารามิเตอร์โดยไม่เลื่อนหน้าและไม่ยิง request ไป server */
export function useUrlState() {
  const pathname = usePathname()
  const sp = useSearchParams()
  const set = useCallback((patch: Record<string, string | null>) => {
    const n = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') n.delete(k)
      else n.set(k, v)
    }
    const qs = n.toString()
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname)
  }, [pathname])
  return { sp, set }
}

export const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

/** บทความที่ถูกเอาออกจากหน้าสาธารณะแล้ว (ใช้ตัดสินว่าจะโชว์ปุ่มไหน) */
export const takenDown = (r: Pick<RItem, 'deleted_at' | 'status'>): 'deleted' | 'hidden' | null =>
  r.deleted_at ? 'deleted' : r.status === 'hidden' ? 'hidden' : null

/** ระดับความด่วน: ติดธง = ด่วนสุด */
export const FLAG_AT = 3
