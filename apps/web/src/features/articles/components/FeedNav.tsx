'use client'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Dot } from '@/components/ui/Chip'
import { ColorToken, PALETTE, tokenVar } from '@/lib/palette'

const tint = (token?: string): CSSProperties =>
    ({ '--tint': `var(${tokenVar(token && token in PALETTE ? token : 'accent')})` }) as CSSProperties

export type NavTab = { key: string; label: string; href: string; active: boolean }
export type NavCat = { slug: string; label: string; token: ColorToken; href: string; active: boolean }

type Props = {
    ariaLabel: string
    tabs: NavTab[]
    allCat: { label: string; href: string; active: boolean }
    cats: NavCat[]
    search: { base: string; tab: string; cat?: string; initial: string; label: string; placeholder: string; idlePlaceholder: string; clearLabel: string }
    /** ค้นหาด้วยเพลง: ปุ่มกลมต่อท้ายช่องค้นหาหลัก กดแล้วยืดไปทางซ้าย ใช้ query ?song= แยกจาก ?q= (ไม่ล้างกัน) */
    song?: { initial: string; label: string; placeholder: string; clearLabel: string; closeLabel: string }
}

/* ---------- ฟิลด์ค้นหา: ใช้ร่วมกันทั้งค้นบทความและค้นเพลง (หน้าตา/focus/ล้างคำ เหมือนกันทุกจุด) ---------- */
const FIELD =
    'flex h-11 items-center gap-2.5 rounded-full bg-text/[.07] px-4 transition-[width,background-color] duration-300 focus-within:bg-text/[.12] focus-within:outline focus-within:outline-2 focus-within:outline-[rgb(var(--accent-text))] motion-reduce:transition-none'
const INPUT = 'min-w-0 flex-1 bg-transparent text-sm placeholder:text-text/65 focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden'

/** พิมพ์แล้วอัปเดต ?key= หลังหยุดพิมพ์ 320ms โดยคงพารามิเตอร์อื่นไว้ (tab/cat และอีกช่องค้นหา) อ่านจาก URL จริงตอนยิง จึงไม่ล้างกัน */
function useQueryField(key: 'q' | 'song', initial: string, base: string) {
    const router = useRouter()
    const [v, setV] = useState(initial)
    useEffect(() => {
        const id = setTimeout(() => {
            const p = new URLSearchParams(window.location.search)
            const t = v.trim()
            // URL ตรงกับที่พิมพ์อยู่แล้ว (เช่น ตอน mount / Strict Mode) = ไม่ต้อง replace
            if ((p.get(key) ?? '') === t) return
            if (t) p.set(key, t); else p.delete(key)
            p.delete('page')
            const qs = p.toString()
            router.replace(`${base}${qs ? `?${qs}` : ''}`, { scroll: false })
        }, 320)
        return () => clearTimeout(id)
    }, [v, key, base, router])
    return [v, setV] as const
}

const SearchIcon = (
    <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="shrink-0 text-text/70">
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
    </svg>
)
const NoteIcon = ({ size = 16, cls = 'shrink-0' }: { size?: number; cls?: string }) => (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={cls}>
        <path d="M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3M19 16a3 3 0 1 1-3-3" />
    </svg>
)
const ClearBtn = ({ label, onClick }: { label: string; onClick: () => void }) => (
    <button type="button" aria-label={label} onClick={onClick} className="-mr-1 flex h-7 w-7 items-center justify-center rounded-full text-text/70 hover:bg-text/10 hover:text-text">
        <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
    </button>
)

/* ---------- แท็บ: pill เลื่อนไปหาแท็บที่เลือก ---------- */
function Tabs({ tabs }: { tabs: NavTab[] }) {
    const wrap = useRef<HTMLDivElement>(null)
    const [pill, setPill] = useState<{ x: number; w: number } | null>(null)
    const activeKey = tabs.find((t) => t.active)?.key

    useEffect(() => {
        const place = () => {
            const el = wrap.current?.querySelector<HTMLElement>('[aria-current="page"]')
            if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth })
        }
        place()
        const ro = new ResizeObserver(place)
        if (wrap.current) ro.observe(wrap.current)
        return () => ro.disconnect()
    }, [activeKey])

    return (
        <div ref={wrap} className="relative inline-flex rounded-full bg-text/[.07] p-1">
            {pill && (
                <span
                    aria-hidden="true"
                    className="absolute bottom-1 left-0 top-1 rounded-full bg-primary shadow-[0_6px_18px_-6px_rgb(var(--primary-glow)/.7)] transition-[transform,width] duration-300 ease-[cubic-bezier(.3,.9,.3,1)] motion-reduce:transition-none"
                    style={{ transform: `translateX(${pill.x}px)`, width: pill.w }}
                />
            )}
            {tabs.map((t) => (
                <Link
                    key={t.key}
                    href={t.href}
                    aria-current={t.active ? 'page' : undefined}
                    className={`relative z-10 inline-flex min-h-10 items-center rounded-full px-5 text-sm font-semibold transition-[background-color,color,transform] duration-200 active:scale-95 focus-visible:rounded-full motion-reduce:transition-none motion-reduce:active:scale-100 ${t.active ? `text-primary-fg ${pill ? '' : 'bg-primary'}` : 'text-text/85 hover:bg-text/[.12] hover:text-text'
                        }`}
                >
                    {t.label}
                </Link>
            ))}
        </div>
    )
}

/* ---------- ค้นหา: ไม่มีกรอบ ขยายตอน focus กด "/" เพื่อโฟกัส ---------- */
function FeedSearch({ base, initial, label, placeholder, idlePlaceholder, clearLabel }: Props['search']) {
    const [focused, setFocused] = useState(false)
    const [v, setV] = useQueryField('q', initial, base)
    const ref = useRef<HTMLInputElement>(null)

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const el = e.target as HTMLElement
            if (e.key !== '/' || el.closest('input,textarea,[contenteditable="true"]')) return
            e.preventDefault()
            ref.current?.focus()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [])

    return (
        <label className={`${FIELD} min-w-0 flex-1 sm:w-56 sm:flex-none sm:focus-within:w-[22rem]`}>
            {SearchIcon}
            <input
                ref={ref}
                type="search"
                value={v}
                onChange={(e) => setV(e.target.value)}
                // พัก: คำสั้นๆ (ไม่โดนตัด) / focus: ข้อความเต็มบอกว่าค้นอะไรได้บ้าง
                placeholder={focused ? placeholder : idlePlaceholder}
                aria-label={label}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onKeyDown={(e) => {
                    if (e.key !== 'Escape') return
                    if (v) setV('')
                    else e.currentTarget.blur()
                }}
                className={INPUT}
            />
            {v ? (
                <ClearBtn label={clearLabel} onClick={() => { setV(''); ref.current?.focus() }} />
            ) : (
                <kbd className="hidden rounded-md border border-text/25 px-1.5 text-[11px] text-text/65 sm:block">{focused ? 'Esc' : '/'}</kbd>
            )}
        </label>
    )
}

/* ---------- ค้นหาด้วยเพลง: ปุ่มกลม → กดแล้วยืดไปทางซ้ายเป็นช่องค้นหา (ดันช่องค้นหาหลักไปทางซ้าย) ---------- */
function SongSearch({ base, song }: { base: string; song: NonNullable<Props['song']> }) {
    const [v, setV] = useQueryField('song', song.initial, base)
    const [open, setOpen] = useState(!!song.initial)
    const [focused, setFocused] = useState(false)
    const ref = useRef<HTMLInputElement>(null)
    const mounted = useRef(false)

    useEffect(() => {
        if (!mounted.current) { mounted.current = true; return }
        if (!open) return
        const id = setTimeout(() => ref.current?.focus(), 120) // รอให้เริ่มยืดก่อนค่อยโฟกัส
        return () => clearTimeout(id)
    }, [open])

    const close = () => { setV(''); setOpen(false) } // ปิด = เลิกค้นเพลง (ไม่ทิ้งตัวกรองที่มองไม่เห็นไว้)

    return (
        <div
            className={`${FIELD} shrink-0 overflow-hidden ${open ? 'w-44 sm:w-64' : 'w-11 justify-center !px-0 hover:bg-text/[.12]'}`}
            style={open ? undefined : { gap: 0 }}
        >
            <button
                type="button"
                aria-expanded={open}
                aria-label={open ? song.closeLabel : song.label}
                title={open ? song.closeLabel : song.label}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => (open ? close() : setOpen(true))}
                className={`flex shrink-0 items-center justify-center rounded-full ${open ? 'text-text/70' : 'h-11 w-11 text-text/80'}`}
            >
                <NoteIcon />
            </button>
            {open && (
                <>
                    <input
                        ref={ref}
                        type="search"
                        value={v}
                        onChange={(e) => setV(e.target.value)}
                        placeholder={song.placeholder}
                        aria-label={song.label}
                        onFocus={() => setFocused(true)}
                        onBlur={(e) => {
                            setFocused(false)
                            // unfocus แล้วไม่มีคำค้น → หดกลับเป็นปุ่ม
                            if (!e.currentTarget.value.trim()) { setV(''); setOpen(false) }
                        }}
                        onKeyDown={(e) => {
                            if (e.key !== 'Escape') return
                            if (v) setV('')
                            else close()
                        }}
                        className={INPUT}
                    />
                    {v ? (
                        <ClearBtn label={song.clearLabel} onClick={() => { setV(''); ref.current?.focus() }} />
                    ) : (
                        <kbd className="hidden rounded-md border border-text/25 px-1.5 text-[11px] text-text/65 sm:block">{focused ? 'Esc' : ''}</kbd>
                    )}
                </>
            )}
        </div>
    )
}

/* ---------- หมวด: ไม่มีกรอบ ใช้สีของหมวดเองเป็นพื้นตอน hover/เลือก ---------- */
// ชิปแบบ "soft": พื้นจาง + เส้นขอบบาง (ring-inset ไม่โดน overflow ตัด) hover/เลือกแล้วใช้สีของหมวด
const CAT =
    'inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium ring-1 ring-inset transition-[background-color,box-shadow,color,transform] duration-200 ease-out active:scale-95 focus-visible:rounded-full motion-reduce:transition-none motion-reduce:active:scale-100'
const CAT_IDLE_NEUTRAL = 'bg-text/[.05] text-text/85 ring-text/10 hover:bg-text/10 hover:text-text hover:ring-text/30'
const CAT_ON_NEUTRAL = 'bg-text/[.16] text-text ring-text/40'
const CAT_IDLE_TINT =
    'bg-text/[.05] text-text/85 ring-text/10 hover:-translate-y-0.5 hover:bg-[rgb(var(--tint)/.18)] hover:text-text hover:ring-[rgb(var(--tint)/.55)] motion-reduce:hover:translate-y-0'
const CAT_ON_TINT = 'bg-[rgb(var(--tint)/.26)] text-text ring-[rgb(var(--tint)/.7)]'

/**
 * แถวหมวดที่เลื่อนข้างได้ (หมวดเยอะ/จอเล็ก)
 * - เว้นขอบบน-ล่าง-ข้าง 8–12px ให้ชิปที่ลอยขึ้น/เส้นขอบ/วง focus ไม่ถูกตัดโดย overflow
 * - ขอบจางเฉพาะด้านที่ยังเลื่อนต่อได้ (เดิมจางขวาตลอดจนชิปสุดท้ายถูกบัง) ดู .cat-scroll
 * - เลื่อนชิปที่เลือกอยู่เข้ากลางแถวเองเมื่อเปลี่ยนหมวด
 */
function CatScroller({ activeKey, children }: { activeKey: string; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const el = ref.current
        if (!el) return
        const update = () => {
            const max = el.scrollWidth - el.clientWidth
            el.dataset.start = el.scrollLeft > 4 ? '1' : '0'
            el.dataset.end = el.scrollLeft < max - 4 ? '1' : '0'
        }
        update()
        el.addEventListener('scroll', update, { passive: true })
        const ro = new ResizeObserver(update)
        ro.observe(el)
        return () => { el.removeEventListener('scroll', update); ro.disconnect() }
    }, [])

    useEffect(() => {
        const el = ref.current
        const a = el?.querySelector<HTMLElement>('[aria-current="true"]')
        if (!el || !a) return
        el.scrollTo({ left: a.offsetLeft - (el.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' })
    }, [activeKey])

    return (
        <div
            ref={ref}
            className="cat-scroll relative -mx-3 -my-1 flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
            {children}
            <span aria-hidden="true" className="w-3 shrink-0" />
        </div>
    )
}

export function FeedNav({ ariaLabel, tabs, allCat, cats, search, song }: Props) {
    return (
        <nav
            id="feed"
            aria-label={ariaLabel}
            className="relative -mx-5 scroll-mt-[5rem] space-y-2 px-5 py-3 sm:-mx-8 sm:px-8 md:sticky md:top-[3.8rem] md:z-20"
        >
            {/* ชั้น blur แยกต่างหาก: ขยายเลยกรอบเนื้อหาและจางทั้ง 4 ด้าน จึงไม่เห็นขอบเป็นเหลี่ยม (ดู .nav-blur) */}
            <div aria-hidden="true" className="nav-blur pointer-events-none absolute -inset-x-16 -inset-y-2 -z-10 hidden md:block" />
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Tabs tabs={tabs} />
                {/* ค้นหาชิดขวา: ปุ่มเพลงอยู่ท้ายสุด ยืดไปทางซ้ายแล้วดันช่องค้นหาหลัก */}
                <div className="flex w-full items-center gap-2 sm:w-auto">
                    <FeedSearch {...search} />
                    {song && <SongSearch base={search.base} song={song} />}
                </div>
            </div>

            <CatScroller activeKey={cats.find((c) => c.active)?.slug ?? 'all'}>
                <Link
                    href={allCat.href}
                    aria-current={allCat.active ? 'true' : undefined}
                    className={`${CAT} ${allCat.active ? CAT_ON_NEUTRAL : CAT_IDLE_NEUTRAL}`}
                >
                    {allCat.label}
                </Link>
                {cats.map((c) => (
                    <Link
                        key={c.slug}
                        href={c.href}
                        style={tint(c.token)}
                        aria-current={c.active ? 'true' : undefined}
                        className={`${CAT} ${c.active ? CAT_ON_TINT : CAT_IDLE_TINT
                            }`}
                    >
                        <Dot token={c.token} />{c.label}
                    </Link>
                ))}
            </CatScroller>
        </nav>
    )
}