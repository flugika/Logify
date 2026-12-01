'use client'
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, FormEvent, PointerEvent as RPointerEvent, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { logout } from '@/features/auth/lib/auth'
import { type Locale } from '@/lib/i18n'
import { useToast } from '@/components/ui/Toast'
import { ThemeSegment, type Theme } from '@/components/preferences/ThemeSegment'
import { LangSegment, MENU_REOPEN_KEY } from '@/components/layout/LangSegment'
import { useGuardedNavigation } from '@/components/ui/UnsavedChangesGuard'
import { AutoplayToggle } from '@/components/preferences/AutoplayToggle'
import { VolumeControl } from '@/components/preferences/VolumeControl'
import { getT } from '@/lib/i18n/t'
import { uiCopy } from '@/lib/i18n/billing/entitlements'

type Profile = { username?: string | null; pen_name?: string | null; avatar_path?: string | null } | null
type Phase = 'closed' | 'open' | 'closing'

/* ---------- icons (เส้น 1.8 ชุดเดียวกันทั้งเมนู) ---------- */
function Svg({ children, size = 18 }: { children: ReactNode; size?: number }) {
    return (
        <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {children}
        </svg>
    )
}
const IconUser = () => <Svg><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20c.9-3.6 3.9-5.4 7.5-5.4s6.6 1.8 7.5 5.4" /></Svg>
const IconPen = () => <Svg><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></Svg>
const IconBookmark = () => <Svg><path d="M6 4h12v17l-6-4-6 4V4Z" /></Svg>
const IconChart = () => <Svg><path d="M4 20V10" /><path d="M10 20V4" /><path d="M16 20v-8" /><path d="M22 20H2" /></Svg>
const IconLogout = () => <Svg><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></Svg>
const IconChevron = ({ size = 16 }: { size?: number }) => <Svg size={size}><path d="m9 18 6-6-6-6" /></Svg>
const IconStar = () => <Svg><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z" /></Svg>
const IconBook = () => <Svg><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15Z" /><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3" /></Svg>

/* สีของไอคอนตอน hover/focus (เขียน class เต็มเพื่อให้ Tailwind เก็บไปใช้) */
const TONE = {
    indigo: 'group-hover/row:bg-[rgb(var(--c-indigo)/.2)] group-hover/row:text-[rgb(var(--c-indigo))] group-focus-visible/row:bg-[rgb(var(--c-indigo)/.2)] group-focus-visible/row:text-[rgb(var(--c-indigo))]',
    teal: 'group-hover/row:bg-[rgb(var(--c-teal)/.2)] group-hover/row:text-[rgb(var(--c-teal))] group-focus-visible/row:bg-[rgb(var(--c-teal)/.2)] group-focus-visible/row:text-[rgb(var(--c-teal))]',
    plum: 'group-hover/row:bg-[rgb(var(--c-plum)/.2)] group-hover/row:text-[rgb(var(--c-plum))] group-focus-visible/row:bg-[rgb(var(--c-plum)/.2)] group-focus-visible/row:text-[rgb(var(--c-plum))]',
} as const

function Face({ src, initial, size }: { src?: string | null; initial: string; size: string }) {
    return src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className={`${size} rounded-full object-cover`} />
    ) : (
        <span aria-hidden className={`${size} grid place-items-center rounded-full bg-primary/15 font-semibold text-primary`}>
            {initial}
        </span>
    )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] text-text/75">{label}</span>
            {children}
        </div>
    )
}

const step = (i: number) => ({ '--i': i }) as CSSProperties

export function UserMenu({ locale, theme, autoplay, profile, email, plusHref }: {
    locale: Locale; theme: Theme; autoplay: boolean; profile: Profile; email?: string; plusHref?: string | null
}) {
    const t = getT(locale)
    const { showToast } = useToast()
    const guard = useGuardedNavigation()

    const [phase, setPhase] = useState<Phase>('closed')
    const [isLoggingOut, setIsLoggingOut] = useState(false)
    const [skipAnim, setSkipAnim] = useState(false)
    const [hl, setHl] = useState({ y: 0, h: 0, on: false }) // ไฮไลต์ที่เลื่อนตามแถว
    const [drag, setDrag] = useState(0) // ลากลงปิด (bottom sheet บนมือถือ)
    const [dragging, setDragging] = useState(false)

    const buttonRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const dragFrom = useRef<number | null>(null)
    const panelId = useId()

    const isOpen = phase === 'open'
    const mounted = phase !== 'closed'

    const open = useCallback(() => {
        clearTimeout(timer.current)
        setSkipAnim(false)
        setPhase('open')
    }, [])

    // เล่นแอนิเมชันปิดก่อนถอด DOM (timer เผื่อกรณี reduced-motion ที่ไม่มี animationend)
    const close = useCallback(() => {
        setPhase((p) => (p === 'open' ? 'closing' : p))
        clearTimeout(timer.current)
        timer.current = setTimeout(() => {
            setPhase('closed')
            setDrag(0)
            setHl((h) => ({ ...h, on: false }))
        }, 180)
    }, [])

    useEffect(() => () => clearTimeout(timer.current), [])

    // เปลี่ยนภาษาแล้ว layout ถูก remount → เปิดเมนูกลับมาเหมือนเดิม (ไม่เล่น animation)
    useEffect(() => {
        try {
            const ts = Number(sessionStorage.getItem(MENU_REOPEN_KEY))
            sessionStorage.removeItem(MENU_REOPEN_KEY)
            if (ts && Date.now() - ts < 5000) {
                setSkipAnim(true)
                setPhase('open')
            }
        } catch { }
    }, [])

    // วางแผงใต้ปุ่ม (desktop) ผ่าน CSS variable ไม่ต้อง re-render ตอนเลื่อนหน้า
    const place = useCallback(() => {
        const b = buttonRef.current
        const p = panelRef.current
        if (!b || !p) return
        const r = b.getBoundingClientRect()
        p.style.setProperty('--um-top', `${Math.round(r.bottom + 12)}px`)
        p.style.setProperty('--um-right', `${Math.max(12, Math.round(document.documentElement.clientWidth - r.right))}px`)
    }, [])

    useLayoutEffect(() => {
        if (!mounted) return
        place()
        window.addEventListener('resize', place)
        window.addEventListener('scroll', place, { passive: true, capture: true })
        return () => {
            window.removeEventListener('resize', place)
            window.removeEventListener('scroll', place, { capture: true })
        }
    }, [mounted, place])

    // คลิกนอกแผง / Esc ปิด
    useEffect(() => {
        if (!isOpen) return
        const onDown = (e: PointerEvent) => {
            const n = e.target as Node
            if (panelRef.current?.contains(n) || buttonRef.current?.contains(n)) return
            close()
        }
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                close()
                buttonRef.current?.focus()
            }
        }
        document.addEventListener('pointerdown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
            document.removeEventListener('pointerdown', onDown)
            document.removeEventListener('keydown', onKey)
        }
    }, [isOpen, close])

    // เปิดแล้วย้าย focus เข้าแผง (ข้ามตอนเปิดกลับหลังเปลี่ยนภาษา)
    useEffect(() => {
        if (!isOpen || skipAnim) return
        const id = requestAnimationFrame(() =>
            panelRef.current?.querySelector<HTMLElement>('a[href], button')?.focus({ preventScroll: true }))
        return () => cancelAnimationFrame(id)
    }, [isOpen, skipAnim])

    function handleLogout(e: FormEvent) {
        e.preventDefault()
        close()
        // มีข้อมูลที่ยังไม่บันทึก → ถามก่อนออกจากระบบ
        guard(() => {
            setIsLoggingOut(true)
            showToast(t.auth.loggedOutSuccess, 'info')
            setTimeout(async () => {
                await logout(locale)
            }, 300)
        })
    }

    /* ---- ไฮไลต์เลื่อนตามแถว (magic hover) ---- */
    const hi = (e: { currentTarget: HTMLElement }) =>
        setHl({ y: e.currentTarget.offsetTop, h: e.currentTarget.offsetHeight, on: true })

    /* ---- ลากที่จับ (มือถือ) ---- */
    const onHandleDown = (e: RPointerEvent<HTMLDivElement>) => {
        dragFrom.current = e.clientY
        setDragging(true)
        e.currentTarget.setPointerCapture(e.pointerId)
    }
    const onHandleMove = (e: RPointerEvent<HTMLDivElement>) => {
        if (dragFrom.current == null) return
        setDrag(Math.max(0, e.clientY - dragFrom.current))
    }
    const onHandleUp = () => {
        if (dragFrom.current == null) return
        dragFrom.current = null
        setDragging(false)
        if (drag > 90) close()
        else setDrag(0)
    }

    /* ---- สปอตไลต์ตามเมาส์บนการ์ดโปรไฟล์ ---- */
    const spot = (e: RPointerEvent<HTMLElement>) => {
        const r = e.currentTarget.getBoundingClientRect()
        e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
        e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
    }

    const displayName = profile?.pen_name || profile?.username || email?.split('@')[0] || 'User'
    const initial = (Array.from(displayName)[0] ?? 'U').toUpperCase()
    const profileHref = profile?.username ? `/${locale}/u/${profile.username}` : `/${locale}/settings/profile`

    const rows = [
        { href: `/${locale}/settings/profile`, label: t.profileDict.editProfile, icon: <IconUser />, tone: TONE.indigo },
        { href: `/${locale}/drafts`, label: t.articles.myDrafts, icon: <IconPen />, tone: TONE.teal },
        { href: `/${locale}/books`, label: t.book.myBooks, icon: <IconBook />, tone: TONE.plum },
        { href: `/${locale}/library`, label: t.libraryDict.title, icon: <IconBookmark />, tone: TONE.plum },
        { href: `/${locale}/settings/reading`, label: t.reading.page.title, icon: <IconChart />, tone: TONE.indigo },
        { href: `/${locale}/settings/plan`, label: uiCopy(locale).planTitle, icon: <IconStar />, tone: TONE.teal },
    ]

    return (
        <div className="relative">
            {/* ---------- ปุ่มอวาตาร์: วงสีของแบรนด์ หมุนเมื่อ hover/เปิดเมนู ---------- */}
            <button
                ref={buttonRef}
                type="button"
                onClick={() => (isOpen ? close() : open())}
                aria-haspopup="dialog"
                aria-expanded={isOpen}
                aria-controls={mounted ? panelId : undefined}
                aria-label={t.userMenu || 'User menu'}
                className="um-trigger um-vars relative block h-10 w-10 touch-manipulation rounded-full transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[rgb(var(--bg))] active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100"
            >
                <span aria-hidden className="um-ring" />
                <span className="absolute inset-[2px] overflow-hidden rounded-full border-2 border-[rgb(var(--bg))] bg-[rgb(var(--bg))]">
                    <Face src={profile?.avatar_path} initial={initial} size="h-full w-full" />
                </span>
            </button>

            {mounted && createPortal(
                <>
                    {/* ฉากหลังมืด (เฉพาะมือถือ) */}
                    <div
                        aria-hidden
                        data-closing={phase === 'closing' || undefined}
                        data-skip={skipAnim || undefined}
                        className="um-scrim fixed inset-0 z-[69] bg-black/45 backdrop-blur-[2px] sm:hidden"
                    />

                    {/* radius: outer = inner + gap
                        แผง 28px (1.75rem) − padding 8px (p-2) = รายการชั้นแรก 20px (1.25rem)
                        รายการชั้นแรก 20px − padding 8px (p-2) = ชิปไอคอนข้างใน 12px (rounded-xl) */}
                    <div
                        ref={panelRef}
                        id={panelId}
                        role="dialog"
                        aria-label={t.userMenu || 'User menu'}
                        data-lenis-prevent
                        data-closing={phase === 'closing' || undefined}
                        data-skip={skipAnim || undefined}
                        style={drag || dragging ? { transform: `translateY(${drag}px)`, transition: dragging ? 'none' : 'transform .25s cubic-bezier(.2,.8,.2,1)' } : undefined}
                        className="um-panel um-vars fixed z-[70] w-80 rounded-[1.75rem] bg-[rgb(var(--surface)/.84)] p-2 text-text shadow-[0_0_0_1px_rgb(var(--text)/.12),inset_0_1px_0_rgb(255_255_255/.12),0_40px_80px_-30px_rgb(0_0_0/.6),0_30px_70px_-40px_rgb(var(--c-accent)/.45)] backdrop-blur-2xl backdrop-saturate-150 max-sm:inset-x-2 max-sm:bottom-[max(0.5rem,env(safe-area-inset-bottom))] max-sm:max-h-[calc(100dvh-1rem)] max-sm:w-auto max-sm:overflow-y-auto max-sm:overscroll-contain sm:right-[var(--um-right)] sm:top-[var(--um-top)]"
                    >
                        {/* ที่จับ bottom sheet */}
                        <div
                            onPointerDown={onHandleDown}
                            onPointerMove={onHandleMove}
                            onPointerUp={onHandleUp}
                            onPointerCancel={onHandleUp}
                            className="flex cursor-grab touch-none justify-center py-2 sm:hidden"
                        >
                            <span aria-hidden className="h-1.5 w-10 rounded-full bg-text/25" />
                        </div>

                        {/* ---------- การ์ดโปรไฟล์ ---------- */}
                        <Link
                            href={profileHref}
                            onClick={close}
                            onPointerMove={spot}
                            style={step(0)}
                            className="um-item um-card group/card relative isolate flex items-center gap-3.5 overflow-hidden rounded-[1.25rem] p-3.5 ring-1 ring-text/10 transition-shadow duration-200 hover:ring-text/25 focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent-text))] motion-reduce:transition-none"
                        >
                            <span aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(75%_130%_at_0%_0%,rgb(var(--a1)/.36),transparent_62%),radial-gradient(75%_130%_at_100%_100%,rgb(var(--a3)/.3),transparent_62%)]" />
                            <span aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(160px_circle_at_var(--mx,70%)_var(--my,0%),rgb(255_255_255/.16),transparent_70%)] opacity-0 transition-opacity duration-300 group-hover/card:opacity-100 motion-reduce:transition-none" />

                            <span className="avatar-ring avatar-live relative z-10 shrink-0 rounded-full p-[2.5px]">
                                <span className="block overflow-hidden rounded-full border-[2.5px] border-[rgb(var(--surface))]">
                                    <Face src={profile?.avatar_path} initial={initial} size="h-[52px] w-[52px]" />
                                </span>
                            </span>

                            <span className="relative z-10 min-w-0 flex-1">
                                <span className="block truncate font-serif text-lg font-bold leading-tight">{displayName}</span>
                                {profile?.username && (
                                    <span className="mt-0.5 block truncate text-[13px] text-text/70">@{profile.username}</span>
                                )}
                            </span>

                            <span className="relative z-10 text-text/50 transition-[transform,color] duration-200 group-hover/card:translate-x-0.5 group-hover/card:text-text motion-reduce:transition-none">
                                <IconChevron />
                            </span>
                        </Link>

                        {plusHref && (
                            <Link
                                href={plusHref}
                                onClick={close}
                                style={step(1)}
                                className="um-item plus-menu-card group/plus mt-2 focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent-text))]"
                            >
                                <span className="plus-menu-ico"><IconStar /></span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-bold">{t.billing.plus.title}</span>
                                    <span className="block truncate text-xs text-text/80">{t.billing.plus.tagline}</span>
                                </span>
                                <span className="text-text/60 transition-transform duration-200 group-hover/plus:translate-x-0.5 motion-reduce:transition-none"><IconChevron /></span>
                            </Link>
                        )}

                        {/* ---------- ลิงก์หลัก: ไฮไลต์ลื่นตามเมาส์/คีย์บอร์ด ---------- */}
                        <div
                            style={step(1)}
                            className="um-item relative mt-2"
                            onPointerLeave={() => setHl((h) => ({ ...h, on: false }))}
                            onBlur={(e) => {
                                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHl((h) => ({ ...h, on: false }))
                            }}
                        >
                            <span
                                aria-hidden
                                className="pointer-events-none absolute inset-x-0 top-0 rounded-[1.25rem] bg-text/[.08] ring-1 ring-text/[.06] transition-[transform,height,opacity] duration-200 ease-[cubic-bezier(.3,.9,.3,1)] motion-reduce:transition-none"
                                style={{ height: hl.h, transform: `translateY(${hl.y}px)`, opacity: hl.on ? 1 : 0 }}
                            />
                            <ul>
                                {rows.map((r) => (
                                    <li key={r.href} className="relative" onPointerEnter={hi} onFocus={hi}>
                                        <Link
                                            href={r.href}
                                            onClick={close}
                                            className="um-row group/row flex items-center gap-3 rounded-[1.25rem] p-2 text-sm font-medium text-text/85 transition-colors hover:text-text focus-visible:text-text motion-reduce:transition-none"
                                        >
                                            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-text/[.07] text-text/75 transition-colors duration-200 motion-reduce:transition-none ${r.tone}`}>
                                                {r.icon}
                                            </span>
                                            <span className="truncate">{r.label}</span>
                                            <span className="ml-auto -translate-x-1 text-text/60 opacity-0 transition-[opacity,transform] duration-200 group-hover/row:translate-x-0 group-hover/row:opacity-100 group-focus-visible/row:translate-x-0 group-focus-visible/row:opacity-100 motion-reduce:transition-none">
                                                <IconChevron size={15} />
                                            </span>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        {/* ---------- การตั้งค่า: ไม่ปิดเมนูตอนกด ให้เห็นผลทันที ---------- */}
                        <div style={step(2)} className="um-item mt-2 space-y-2.5 rounded-[1.25rem] bg-text/[.05] p-3 ring-1 ring-text/[.07]">
                            <Row label={t.language}>
                                <LangSegment locale={locale} label={t.language} />
                            </Row>
                            <Row label={t.theme}>
                                <ThemeSegment
                                    initial={theme}
                                    labels={{ system: t.system, light: t.light, dark: t.dark, theme: t.theme }}
                                />
                            </Row>
                            <Row label={t.articles.autoplayMusic}>
                                <AutoplayToggle initial={autoplay} label={t.articles.autoplayMusic} />
                            </Row>
                            <Row label={t.articles.volume}>
                                <VolumeControl label={t.articles.volume} />
                            </Row>
                        </div>

                        {/* ---------- ออกจากระบบ: เงียบตอนพัก แดงตอน hover ---------- */}
                        <form onSubmit={handleLogout} style={step(3)} className="um-item mt-2 border-t border-text/10 pt-2">
                            <button
                                type="submit"
                                disabled={isLoggingOut}
                                className="um-row group/out flex w-full items-center gap-3 rounded-[1.25rem] p-2 text-sm font-medium text-text/75 ring-1 ring-transparent transition-[background-color,color,box-shadow,transform] duration-200 hover:bg-[rgb(var(--danger)/.24)] hover:text-[rgb(var(--danger-text))] hover:ring-[rgb(var(--danger)/.6)] hover:shadow-[0_12px_28px_-12px_rgb(var(--danger)/.8)] focus-visible:bg-[rgb(var(--danger)/.24)] focus-visible:text-[rgb(var(--danger-text))] focus-visible:ring-[rgb(var(--danger)/.6)] active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none motion-reduce:active:scale-100"
                            >
                                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-text/[.07] transition-[background-color,color,transform] duration-200 group-hover/out:-translate-x-0.5 group-hover/out:bg-[rgb(var(--danger))] group-hover/out:text-[rgb(var(--danger-fg))] group-focus-visible/out:bg-[rgb(var(--danger))] group-focus-visible/out:text-[rgb(var(--danger-fg))] motion-reduce:transition-none">
                                    <IconLogout />
                                </span>
                                <span>{isLoggingOut ? t.auth.loggingOut : t.logout}</span>
                            </button>
                        </form>
                    </div>
                </>,
                document.body,
            )}
        </div>
    )
}