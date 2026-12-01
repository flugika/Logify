'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { NavGroup } from './NavGroup'

/** badge = ตัวเลขค้างตรวจ (ทีมงาน) ไม่ใส่/0 = ไม่แสดง · group = รวมเป็น dropdown (ดู lib/nav.ts) */
export type NavItem = {
  id: string; href: string; label: string; primary?: boolean; badge?: number
  group?: string; groupLabel?: string; icon?: string; tone?: string; desc?: string
}
type Box = { x: number; y: number; w: number; h: number }
type Entry =
  | { kind: 'link'; item: NavItem }
  | { kind: 'group'; id: string; label: string; items: NavItem[] }

/**
 * ลิงก์บน TopBar แทน NavLink.tsx เดิม (ที่ไม่ได้ใช้ใน TopBar แล้ว)
 * - พื้นเลื่อน (.tb-pill) อันเดียว ไหลตามเมาส์/คีย์บอร์ด แล้วกลับมาหยุดที่หน้าปัจจุบัน
 * - ปุ่มเด่น (primary) ไม่ร่วมพื้นเลื่อน ใช้ btn btn-primary ตามเดิม
 * - รายการที่มี group รวมเป็นปุ่มเดียว (NavGroup) โผล่ตรงตำแหน่งของรายการแรกในกลุ่ม พื้นเลื่อนชี้ที่ปุ่มกลุ่มได้เหมือนลิงก์
 * - สไตล์อยู่ใน globals.css (บล็อก "Top bar" + .tb-badge)
 */
export function NavLinks({ items, strings }: { items: NavItem[]; strings: { waiting: string; clear: string } }) {
  const pathname = usePathname()
  const track = useRef<HTMLUListElement>(null)
  const els = useRef(new Map<string, HTMLElement>())
  const [hover, setHover] = useState<string | null>(null)
  const [box, setBox] = useState<Box | null>(null)
  const [shown, setShown] = useState(false)
  const [ready, setReady] = useState(false) // วัดครั้งแรกแล้ว: พื้นเลื่อนรับช่วงจากพื้นสำรองของ CSS
  const [animate, setAnimate] = useState(false) // ไม่เล่น transition ตอนวาดครั้งแรก

  const isOn = (href: string) => pathname === href || pathname.startsWith(href + '/')

  // รวมรายการที่มี group เป็นรายการเดียว (ตำแหน่ง = รายการแรกของกลุ่ม)
  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = []
    const groups = new Map<string, Extract<Entry, { kind: 'group' }>>()
    for (const item of items) {
      if (!item.group) { out.push({ kind: 'link', item }); continue }
      let g = groups.get(item.group)
      if (!g) {
        g = { kind: 'group', id: `g:${item.group}`, label: item.groupLabel ?? item.group, items: [] }
        groups.set(item.group, g)
        out.push(g)
      }
      g.items.push(item)
    }
    return out
  }, [items])

  const activeEntry = entries.find((e) =>
    e.kind === 'group' ? e.items.some((i) => isOn(i.href)) : !e.item.primary && isOn(e.item.href),
  )
  const activeId = activeEntry ? (activeEntry.kind === 'group' ? activeEntry.id : activeEntry.item.id) : null
  const target = hover ?? activeId
  const hot = hover !== null && hover === activeId

  const measure = useCallback(() => {
    const el = target ? els.current.get(target) : null
    setReady(true)
    if (!el) { setShown(false); return }
    const next = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }
    setBox((p) => (p && p.x === next.x && p.y === next.y && p.w === next.w && p.h === next.h ? p : next))
    setShown(true)
  }, [target])

  // items เปลี่ยน (รวมตัวเลข badge ที่ทำให้ลิงก์กว้างขึ้น) → วัดใหม่
  useLayoutEffect(() => { measure() }, [measure, items])

  // ฟอนต์โหลดเสร็จ/ขนาดเปลี่ยน → วัดใหม่
  useEffect(() => {
    const t = track.current
    if (!t || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => measure())
    ro.observe(t)
    return () => ro.disconnect()
  }, [measure])

  useEffect(() => {
    const id = requestAnimationFrame(() => setAnimate(true))
    return () => cancelAnimationFrame(id)
  }, [])

  // เมาส์ออกนอกลิงก์ไปที่ไหนก็ตาม (Write, โปรไฟล์, ช่องว่าง, ออกนอกหน้าต่าง) → พื้นเลื่อนกลับหน้าปัจจุบัน
  useEffect(() => {
    if (hover === null) return
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      if (!(e.target as Element | null)?.closest?.('.tb-link')) setHover(null)
    }
    const onLeave = () => setHover(null)
    document.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
    }
  }, [hover])

  // เมาส์เท่านั้น (บนจอสัมผัส pointerenter ยิงตอนแตะ ทำให้พื้นค้าง)
  const enter = (id: string) => (e: RPointerEvent) => { if (e.pointerType === 'mouse') setHover(id) }
  const reg = (id: string) => (el: HTMLElement | null) => { if (el) els.current.set(id, el); else els.current.delete(id) }

  return (
    <ul
      ref={track}
      className="tb-links"
      data-ready={ready || undefined}
      data-anim={animate || undefined}
      onPointerLeave={() => setHover(null)}
    >
      <li
        aria-hidden
        role="presentation"
        className="tb-pill"
        data-hot={hot || undefined}
        style={{
          width: box?.w ?? 0,
          height: box?.h ?? 0,
          transform: `translate(${box?.x ?? 0}px, ${box?.y ?? 0}px)`,
          opacity: shown ? 1 : 0,
        }}
      />
      {entries.map((e) => {
        if (e.kind === 'group') {
          return (
            <NavGroup
              key={e.id}
              label={e.label}
              items={e.items}
              strings={strings}
              current={e.items.some((i) => isOn(i.href))}
              target={target === e.id}
              register={reg(e.id)}
              onEnter={enter(e.id)}
              onFocusVisible={() => setHover(e.id)}
              onBlur={() => setHover(null)}
            />
          )
        }
        const i = e.item
        return i.primary ? (
          <li key={i.id} className="tb-cta" onPointerEnter={() => setHover(null)}>
            <Link href={i.href} aria-current={isOn(i.href) ? 'page' : undefined} className="btn btn-primary">
              {i.label}
            </Link>
          </li>
        ) : (
          <li key={i.id}>
            <Link
              ref={reg(i.id)}
              href={i.href}
              aria-current={isOn(i.href) ? 'page' : undefined}
              data-on={target === i.id || undefined}
              className="tb-link"
              onPointerEnter={enter(i.id)}
              // โฟกัสด้วยคีย์บอร์ดเท่านั้น (คลิกแล้วโฟกัสค้างไม่ควรดึงพื้นเลื่อน)
              onFocus={(ev) => { if (ev.currentTarget.matches(':focus-visible')) setHover(i.id) }}
              onBlur={() => setHover(null)}
            >
              {i.label}
              {!!i.badge && (
                <span className="tb-badge">
                  {/* ช่องว่างให้โปรแกรมอ่านจออ่านเป็น "Support 3" ไม่ติดกัน */}
                  <span className="sr-only"> </span>
                  {i.badge > 99 ? '99+' : i.badge}
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}