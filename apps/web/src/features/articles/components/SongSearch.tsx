'use client'
import Link from 'next/link'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

type Labels = { label: string; placeholder: string; go: string; clear: string; close: string }

const NOTE = 'M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3M19 16a3 3 0 1 1-3-3'
const X = 'M6 6l12 12M18 6L6 18'
const Svg = ({ d, size = 18 }: { d: string; size?: number }) => (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d={d} /></svg>
)

/**
 * ค้นหาด้วยเพลง: ปุ่มกลมต่อท้ายช่องค้นหาหลัก กดแล้วยืดออกมาทางซ้าย (เป็นช่องค้นหาเพลง)
 * พร้อมดันช่องค้นหาหลักให้เลื่อนไปทางซ้าย (เพิ่ม padding ขวาของแถวทั้งชุด)
 *
 * วิธีทำ: ครอบ FeedNav ไว้ (children) แล้ววัดตำแหน่งแนวตั้ง/ความสูงของช่องค้นหาหลักจริง
 * จึงวางปุ่มให้ตรงแถวเดียวกันได้โดยไม่ต้องแก้ FeedNav
 * - จอเล็ก: ไม่มีที่ว่างข้างช่องค้นหา → ปุ่มอยู่ใต้แถบหมวด กดแล้วยืดเต็มความกว้าง
 * - ฟอร์ม GET ล้วน: ส่ง ?song= และคง tab/cat ไว้ · มี ?song= อยู่ = เปิดค้างไว้
 */
export function SongSearch({ action, tab, cat, song, clearHref, labels: c, children }: {
    action: string; tab?: string; cat?: string; song: string; clearHref: string; labels: Labels; children: React.ReactNode
}) {
    const [open, setOpen] = useState(!!song)
    const navRef = useRef<HTMLDivElement>(null)
    const wrapRef = useRef<HTMLDivElement>(null)
    const input = useRef<HTMLInputElement>(null)
    const [pos, setPos] = useState<{ top: number; h: number } | null>(null)

    // วัดแถวของช่องค้นหาหลัก (ancestor แรกของ input ที่สูง ≥ 36px = ตัว pill)
    useLayoutEffect(() => {
        const measure = () => {
            const nav = navRef.current, wrap = wrapRef.current
            if (!nav || !wrap) return
            let el: HTMLElement | null = nav.querySelector('input')
            while (el && el !== nav && el.getBoundingClientRect().height < 36) el = el.parentElement
            if (!el || el === nav) return
            const r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect()
            setPos((p) => (p && Math.abs(p.top - (r.top - w.top)) < 0.5 && Math.abs(p.h - r.height) < 0.5 ? p : { top: r.top - w.top, h: r.height }))
        }
        measure()
        const ro = new ResizeObserver(measure)
        if (navRef.current) ro.observe(navRef.current)
        window.addEventListener('resize', measure)
        return () => { ro.disconnect(); window.removeEventListener('resize', measure) }
    }, [])

    const toggle = () => setOpen((v) => !v)
    useEffect(() => {
        if (!open) return
        const id = window.setTimeout(() => { if (!song) input.current?.focus() }, 120) // รอให้เริ่มยืดก่อน
        return () => window.clearTimeout(id)
    }, [open, song])

    const vars = { '--st': `${pos?.top ?? 0}px`, '--sh': `${pos?.h ?? 48}px` } as React.CSSProperties

    return (
        <div ref={wrapRef} style={vars}
            className={`relative transition-[padding] duration-300 ease-out motion-reduce:transition-none ${open ? 'sm:pr-[21rem]' : 'sm:pr-14'}`}>
            <div ref={navRef}>{children}</div>

            <form action={action} method="get" role="search" aria-label={c.label}
                onKeyDown={(e) => { if (e.key === 'Escape' && open) { setOpen(false) } }}
                className={`group/song mt-3 ml-auto flex h-12 items-center overflow-hidden rounded-full bg-surface ring-2 ring-transparent transition-[width,box-shadow] duration-300 ease-out motion-reduce:transition-none
          sm:absolute sm:right-0 sm:top-[var(--st)] sm:mt-0 sm:h-[var(--sh)]
          ${open ? 'w-full sm:w-80' : 'w-12 hover:brightness-110'}
          focus-within:ring-primary`}>
                {tab && <input type="hidden" name="tab" value={tab} />}
                {cat && <input type="hidden" name="cat" value={cat} />}

                <button type="button" onClick={toggle} aria-expanded={open} aria-label={open ? c.close : c.label} title={open ? c.close : c.label}
                    className={`flex h-full w-12 shrink-0 items-center justify-center rounded-full transition-colors
            ${song ? 'text-primary' : 'text-text/60 hover:text-text'} focus-visible:outline-none`}>
                    <Svg d={NOTE} />
                </button>

                <input ref={input} name="song" type="search" defaultValue={song} placeholder={c.placeholder} maxLength={80}
                    aria-label={c.label} autoComplete="off" enterKeyHint="search"
                    tabIndex={open ? 0 : -1} aria-hidden={!open}
                    style={{ outline: 'none', boxShadow: 'none' }}
                    className={`h-full min-w-0 flex-1 appearance-none border-0 bg-transparent text-[15px] text-text transition-opacity duration-200 placeholder:text-text/50 focus:ring-0 [&::-webkit-search-cancel-button]:hidden
            ${open ? 'opacity-100 delay-100' : 'pointer-events-none opacity-0'}`} />

                <div className={`flex shrink-0 items-center gap-1 pr-1 transition-opacity duration-200 ${open ? 'opacity-100 delay-100' : 'pointer-events-none opacity-0'}`}>
                    {song && (
                        <Link href={clearHref} aria-label={c.clear} title={c.clear} tabIndex={open ? 0 : -1}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-text/60 transition hover:bg-text/10 hover:text-text">
                            <Svg d={X} size={14} />
                        </Link>
                    )}
                    <button type="submit" aria-label={c.go} title={c.go} tabIndex={open ? 0 : -1}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-text/10 text-text/80 transition hover:bg-primary hover:text-primary-fg focus-visible:bg-primary focus-visible:text-primary-fg">
                        <Svg d="M5 12h14M13 6l6 6-6 6" size={14} />
                    </button>
                </div>
            </form>
        </div>
    )
}