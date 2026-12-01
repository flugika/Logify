'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  useCallback, useEffect, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type KeyboardEvent as RKeyboardEvent, type PointerEvent as RPointerEvent, type ReactNode,
} from 'react'
import type { NavItem } from './NavLinks'

const PANEL_W = 336 // px: กว้างสุดของแผง (มือถือหดตามจอ)
const GAP = 20 // px: ระยะจากล่างปุ่มถึงแผง (ให้แผงลอยพ้นขอบแคปซูล)

const ICONS: Record<string, ReactNode> = {
  flag: <path d="M5 21V4m0 0h11l-2 4 2 4H5" />,
  chat: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" />,
  music: <><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></>,
  users: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c.6-3.4 3-5 6-5s5.4 1.6 6 5" /><path d="M16 5.2a3.2 3.2 0 0 1 0 6M18 15.3c1.7.6 2.7 2.2 3 4.7" /></>,
}
const FALLBACK_ICON = <><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></>

function Svg({ children, size = 18, className }: { children: ReactNode; size?: number; className?: string }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      {children}
    </svg>
  )
}

/**
 * ปุ่มกลุ่มบนแถบ + แผง dropdown (รูปแบบ disclosure navigation: ปุ่ม aria-expanded + รายการลิงก์ ไม่ใช้ role=menu)
 * - เปิดด้วยการคลิก/Enter/Space/↓ · ปิดด้วย Esc (คืนโฟกัสให้ปุ่ม), คลิกนอกแผง, เปลี่ยนหน้า
 * - แผงอยู่ใน <li> เดียวกัน (ไม่ใช้ portal) ลำดับ Tab จึงต่อเนื่อง และตำแหน่งอิง <ul.tb-links> (position: relative)
 *   ห้ามทำให้ <li> เป็น relative: พื้นเลื่อน .tb-pill วัดตำแหน่งปุ่มจาก offsetParent = ul
 * - มุมโค้งตามกฎ outer = inner + gap: ไอคอน 12px + ระยะ 8px = รายการ 20px · + ระยะ 6px = แผง 26px (แก้ค่าชั้นใดต้องไล่ให้ครบ)
 * - .tb-bar มี backdrop-filter อยู่แล้ว (blur ซ้อนไม่ทำงาน) แผงจึงใช้พื้นทึบ
 */
export function NavGroup({ label, items, current, target, strings, register, onEnter, onFocusVisible, onBlur }: {
  label: string
  items: NavItem[]
  /** มีหน้าลูกที่เปิดอยู่ */
  current: boolean
  /** พื้นเลื่อนกำลังชี้ที่ปุ่มนี้ */
  target: boolean
  strings: { waiting: string; clear: string }
  register: (el: HTMLButtonElement | null) => void
  onEnter: (e: RPointerEvent) => void
  onFocusVisible: () => void
  onBlur: () => void
}) {
  const pathname = usePathname()
  const uid = useId()
  const panelId = `${uid}-panel`
  const wrap = useRef<HTMLLIElement>(null)
  const btn = useRef<HTMLButtonElement | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null)

  const total = items.reduce((s, i) => s + (i.badge ?? 0), 0)

  const place = useCallback(() => {
    const b = btn.current
    if (!b) return
    const vw = window.innerWidth
    const width = Math.min(PANEL_W, vw - 16)
    const r = b.getBoundingClientRect()
    // ชิดซ้ายปุ่ม แต่ไม่ล้นขอบจอ (ซ้าย/ขวา เว้น 8px)
    const vx = Math.max(8, Math.min(r.left, vw - 8 - width))
    setPos({ left: b.offsetLeft + (vx - r.left), top: b.offsetTop + b.offsetHeight + GAP, width })
  }, [])

  useLayoutEffect(() => { if (open) place() }, [open, place])

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('resize', place)
    return () => { document.removeEventListener('pointerdown', onDown); window.removeEventListener('resize', place) }
  }, [open, place])

  useEffect(() => { setOpen(false) }, [pathname])

  const links = () => Array.from(panel.current?.querySelectorAll<HTMLAnchorElement>('a') ?? [])
  const focusAt = (i: number) => { const l = links(); l[(i + l.length) % l.length]?.focus() }

  const onKeyDown = (e: RKeyboardEvent) => {
    if (e.key === 'Escape' && open) {
      e.preventDefault(); setOpen(false); btn.current?.focus(); return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    const onBtn = e.target === btn.current
    if (!open) {
      if (onBtn && e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); requestAnimationFrame(() => focusAt(0)) }
      return
    }
    e.preventDefault()
    const l = links()
    const i = l.indexOf(document.activeElement as HTMLAnchorElement)
    if (e.key === 'Home') focusAt(0)
    else if (e.key === 'End') focusAt(l.length - 1)
    else if (e.key === 'ArrowDown') focusAt(onBtn ? 0 : i + 1)
    else focusAt(onBtn ? l.length - 1 : i - 1)
  }

  return (
    <li ref={wrap} onKeyDown={onKeyDown}>
      <button
        ref={(el) => { btn.current = el; register(el) }}
        type="button"
        className="tb-link"
        data-on={target || open || undefined}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-current={current ? 'true' : undefined}
        onClick={() => setOpen((o) => !o)}
        onPointerEnter={onEnter}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) onFocusVisible() }}
        onBlur={onBlur}
      >
        {label}
        {total > 0 && (
          <span className="tb-badge">
            <span className="sr-only"> </span>
            {total > 99 ? '99+' : total}
          </span>
        )}
        <Svg size={14} className={`ml-1 -mr-0.5 opacity-60 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>
          <path d="m6 9 6 6 6-6" />
        </Svg>
      </button>

      {open && (
        <div
          ref={panel}
          id={panelId}
          role="group"
          aria-label={label}
          className="pop-in absolute z-50 origin-top overflow-hidden rounded-[26px] bg-[rgb(var(--surface))] p-1.5 ring-1 ring-text/15 shadow-[0_28px_56px_-24px_rgb(var(--text)/.6)]"
          style={{
            left: pos?.left ?? 0, top: pos?.top ?? 0, width: pos?.width ?? PANEL_W,
            visibility: pos ? 'visible' : 'hidden',
            backgroundImage: 'linear-gradient(180deg, color-mix(in srgb, var(--ambient-color) 16%, transparent), transparent 45%)',
          }}
        >
          <div className="flex items-center justify-between px-3 pb-1.5 pt-2">
            <span className="text-[11px] font-semibold uppercase tracking-[.14em] text-text/55">{label}</span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-text/60">
              <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${total > 0 ? 'bg-[rgb(var(--c-accent))]' : 'bg-[rgb(var(--c-teal))]'}`} />
              {total > 0 ? `${total} ${strings.waiting}` : strings.clear}
            </span>
          </div>

          <ul className="m-0 list-none space-y-0.5 p-0">
            {items.map((it, i) => {
              const on = pathname === it.href || pathname.startsWith(it.href + '/')
              return (
                <li key={it.id} className="pop-in" style={{ animationDelay: `${50 + i * 45}ms` }}>
                  <Link
                    href={it.href}
                    aria-current={on ? 'page' : undefined}
                    onClick={() => setOpen(false)}
                    style={{ '--tone': `var(--c-${it.tone ?? 'accent'})` } as CSSProperties}
                    className="group flex items-center gap-3 rounded-[20px] p-2 transition-colors duration-150 hover:bg-text/[0.07] focus-visible:!rounded-[20px] focus-visible:bg-text/[0.07] aria-[current=page]:bg-text/[0.08] motion-reduce:transition-none"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[rgb(var(--tone)/.14)] text-[rgb(var(--tone))] ring-1 ring-[rgb(var(--tone)/.24)] transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:transform-none">
                      <Svg>{ICONS[it.icon ?? ''] ?? FALLBACK_ICON}</Svg>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-text">{it.label}</span>
                      {it.desc && <span className="block truncate text-xs leading-snug text-text/65">{it.desc}</span>}
                    </span>
                    {it.badge
                      ? (
                        <span className="tb-badge !ml-0 shrink-0">
                          <span className="sr-only"> </span>
                          {it.badge > 99 ? '99+' : it.badge}
                        </span>
                      )
                      : on
                        ? <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-[rgb(var(--tone))]" />
                        : (
                          <Svg size={16} className="shrink-0 -translate-x-1 text-text/40 opacity-0 transition duration-200 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100 motion-reduce:transition-none">
                            <path d="m9 6 6 6-6 6" />
                          </Svg>
                        )}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </li>
  )
}