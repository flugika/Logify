'use client'

import {
    cloneElement,
    isValidElement,
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useRef,
    useState,
} from 'react'
import { createPortal } from 'react-dom'
import type { PointerEvent, ReactElement, ReactNode } from 'react'

type Side = 'top' | 'bottom'

type TooltipProps = {
    /** ข้อความ/โหนดที่แสดงใน tooltip (ว่างหรือ null = ไม่แสดง) */
    content: ReactNode
    /** ตัวกระตุ้น: ต้องเป็น element เดียว (a, button, ...) */
    children: ReactElement<{ 'aria-describedby'?: string }>
    /** ด้านที่ต้องการ — ถ้าพื้นที่ไม่พอจะพลิกด้านให้อัตโนมัติ */
    side?: Side
    /** หน่วง ms ก่อนแสดงตอน hover (focus ด้วยคีย์บอร์ดแสดงทันที) */
    delay?: number
    disabled?: boolean
    /**
     * true (ค่าเริ่มต้น) = ผูก aria-describedby ให้ screen reader อ่านเป็นคำอธิบายเสริม
     * false = ใช้กับปุ่มไอคอนที่มี aria-label เท่ากับข้อความ tooltip อยู่แล้ว (กันอ่านซ้ำสองรอบ)
     */
    describe?: boolean
    /** class เพิ่มเติมของ wrapper */
    className?: string
    /**
     * true = วาด tooltip ผ่าน portal ที่ document.body ด้วย position: fixed
     * ใช้เมื่อตัวกระตุ้นอยู่ใน container ที่ overflow ตัดขอบ (panel เลื่อนได้, overflow-hidden, modal)
     */
    portal?: boolean
}

const EDGE = 8 // ระยะเว้นจากขอบ viewport (px)

/**
 * Tooltip ไม่พึ่ง library (ใช้ได้ทั่วเว็บ ไม่ได้ผูกกับ editor)
 * - hover (เฉพาะเมาส์) / keyboard focus (:focus-visible) แสดง, Esc / scroll / เลื่อนเมาส์ออก ซ่อน
 * - จอสัมผัสไม่แสดง: แตะแล้ว tooltip จะไม่ค้างบนหน้าจอ
 * - เมาส์เลื่อนเข้าไปอยู่บน tooltip ได้โดยไม่ปิด (WCAG 1.4.13)
 * - พลิกบน/ล่าง และเลื่อนซ้าย/ขวาไม่ให้ล้นจอ
 * - wrapper อยู่ตลอด แม้ disabled/ไม่มี content เพื่อไม่ให้ปุ่มข้างในถูก remount (โฟกัสหลุด)
 */
export function Tooltip({
    content,
    children,
    side = 'top',
    delay = 200,
    disabled,
    describe = true,
    className = '',
    portal = false,
}: TooltipProps) {
    const id = useId()
    const [open, setOpen] = useState(false)
    const [pos, setPos] = useState<{ side: Side; dx: number; x: number; y: number }>({ side, dx: 0, x: 0, y: 0 })
    const [mounted, setMounted] = useState(false)
    useEffect(() => setMounted(true), [])
    const wrapRef = useRef<HTMLSpanElement>(null)
    const bubbleRef = useRef<HTMLSpanElement>(null)
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

    const enabled = !disabled && content != null && content !== ''

    const show = useCallback((wait: number) => {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => setOpen(true), wait)
    }, [])

    const hide = useCallback(() => {
        clearTimeout(timer.current)
        setOpen(false)
    }, [])

    useEffect(() => () => clearTimeout(timer.current), [])

    // ถ้าถูกปิดการใช้งานระหว่างที่เปิดอยู่ ให้ซ่อนทันที
    useEffect(() => {
        if (!enabled) hide()
    }, [enabled, hide])

    // ปิดด้วย Esc หรือเมื่อเลื่อนหน้า
    useEffect(() => {
        if (!open) return
        const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide()
        document.addEventListener('keydown', onKey)
        window.addEventListener('scroll', hide, { capture: true, passive: true })
        return () => {
            document.removeEventListener('keydown', onKey)
            window.removeEventListener('scroll', hide, { capture: true })
        }
    }, [open, hide])

    // คำนวณตำแหน่งก่อนวาดจริง (ไม่กะพริบ)
    useLayoutEffect(() => {
        if (!open || !wrapRef.current || !bubbleRef.current) return
        const w = wrapRef.current.getBoundingClientRect()
        const bw = bubbleRef.current.offsetWidth
        const bh = bubbleRef.current.offsetHeight // รวมช่องว่างสะพาน 8px แล้ว

        let s: Side = side
        if (side === 'top' && w.top - bh < EDGE) s = 'bottom'
        else if (side === 'bottom' && w.bottom + bh > window.innerHeight - EDGE) s = 'top'

        const vw = document.documentElement.clientWidth
        const left = w.left + w.width / 2 - bw / 2
        let dx = 0
        if (left < EDGE) dx = EDGE - left
        else if (left + bw > vw - EDGE) dx = vw - EDGE - (left + bw)

        setPos({
            side: s,
            dx,
            x: w.left + w.width / 2,
            y: s === 'top' ? w.top - bh : w.bottom,
        })
    }, [open, side, content])

    if (!isValidElement(children)) return children

    const trigger =
        enabled && describe
            ? cloneElement(children, {
                'aria-describedby': [children.props['aria-describedby'], id].filter(Boolean).join(' '),
            })
            : children

    const top = pos.side === 'top'

    const bubble = enabled ? (
        // ตัวนอก = พื้นที่สะพานโปร่งใส (padding 8px) ให้เมาส์ข้ามไปยัง tooltip ได้
        <span
            ref={bubbleRef}
            id={id}
            role="tooltip"
            aria-hidden={describe ? undefined : true}
            onPointerEnter={portal ? () => { clearTimeout(timer.current); setOpen(true) } : undefined}
            onPointerLeave={portal ? hide : undefined}
            className={`${portal ? 'fixed z-[10000]' : 'absolute left-1/2 z-50'} w-max max-w-[16rem] transition-[opacity,transform,visibility] duration-150 ease-out motion-reduce:transition-none ${top ? (portal ? 'pb-2' : 'bottom-full pb-2') : (portal ? 'pt-2' : 'top-full pt-2')
                } ${open ? 'visible opacity-100' : 'invisible opacity-0'}`}
            style={{
                ...(portal ? { left: pos.x, top: pos.y } : null),
                transform: `translateX(calc(-50% + ${pos.dx}px)) translateY(${open ? '0px' : top ? '4px' : '-4px'})`,
            }}
        >
            <span className="relative block break-words rounded-lg bg-text px-2.5 py-1.5 text-center text-xs font-medium leading-snug text-bg shadow-lg ring-1 ring-bg/10">
                {content}
                {/* ลูกศรชี้ไปที่ตัวกระตุ้น ชดเชย dx ให้ชี้ตรงกลางเสมอ */}
                <span
                    aria-hidden
                    className={`absolute h-2 w-2 rotate-45 bg-text ${top ? '-bottom-1' : '-top-1'}`}
                    style={{ left: `calc(50% - ${pos.dx}px)`, marginLeft: '-4px' }}
                />
            </span>
        </span>
    ) : null

    return (
        <span
            ref={wrapRef}
            className={`relative inline-flex ${className}`}
            // เฉพาะเมาส์: touch/pen แตะแล้ว mouseenter จำลองจะทำให้ tooltip ค้าง
            onPointerEnter={(e: PointerEvent) => enabled && e.pointerType === 'mouse' && show(delay)}
            onPointerLeave={hide}
            onFocus={(e) => enabled && e.target.matches(':focus-visible') && show(0)}
            onBlur={hide}
        >
            {trigger}

            {enabled && (portal ? (mounted ? createPortal(bubble, document.body) : null) : bubble)}
        </span>
    )
}