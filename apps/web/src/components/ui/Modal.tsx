'use client'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

type Tone = 'default' | 'warning' | 'danger'

interface ModalProps {
    isOpen: boolean
    onClose: () => void
    title: string
    description?: string
    icon?: React.ReactNode
    children?: React.ReactNode
    confirmText?: string
    cancelText?: string
    onConfirm?: () => void
    isConfirmDisabled?: boolean
    hideCancel?: boolean
    secondaryText?: string
    onSecondary?: () => void
    secondaryTone?: 'default' | 'danger'
    closeOnConfirm?: boolean
    isLoading?: boolean
    autoFocusConfirm?: boolean
    size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl'
    showClose?: boolean
    loadingText?: string
    footerStart?: React.ReactNode
    /** แทนที่ปุ่มท้ายกล่องทั้งหมด (ยกเลิก/ยืนยัน) ด้วยเนื้อหาของตัวเอง — จัดชิดขวา */
    footer?: React.ReactNode
    /** สีของไอคอนหัวกล่อง: default = สีหลัก, warning/danger = สีอิฐ (เตือน) */
    tone?: Tone
    /** aria-label ของปุ่ม X (ส่งเป็นภาษาของหน้าได้) */
    closeLabel?: string
    /** style ของกล่องหลัก (เช่น พื้นหลังไล่สีตามเนื้อหา / CSS variables) */
    style?: React.CSSProperties
    /** center = หัวกล่องกึ่งกลาง ไอคอนใหญ่ ปุ่มเต็มความกว้าง (ใช้กับหน้าสำเร็จ) */
    align?: 'start' | 'center'
}

const FOCUSABLE =
    'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

const SIZE = {
    sm: 'sm:max-w-sm',
    md: 'sm:max-w-md',
    lg: 'sm:max-w-2xl',
    xl: 'sm:max-w-4xl',
    '2xl': 'sm:max-w-6xl',
} as const

// ไอคอนหัวกล่อง: พื้นโปร่งบางๆ ไม่ใช้สีทึบ ให้หัวเรื่องเป็นพระเอก
const TONE: Record<Tone, string> = {
    default: 'bg-primary/10 text-primary',
    warning: 'bg-text/[0.06] text-[rgb(var(--c-brick))]',
    danger: 'bg-text/[0.06] text-[rgb(var(--c-brick))]',
}

let lockCount = 0
const lockScroll = () => {
    if (lockCount++ === 0) {
        // เก็บที่ของ scrollbar ไว้ ไม่ให้หน้าเว็บด้านหลังกระตุกตอนเปิด
        const gap = window.innerWidth - document.documentElement.clientWidth
        document.body.style.overflow = 'hidden'
        if (gap > 0) document.body.style.paddingRight = `${gap}px`
    }
}
const unlockScroll = () => {
    if (--lockCount <= 0) {
        lockCount = 0
        document.body.style.overflow = ''
        document.body.style.paddingRight = ''
    }
}

const Spinner = () => (
    <svg className="h-4 w-4 animate-spin motion-reduce:animate-none" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" opacity=".25" />
        <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
)

export function Modal({
    isOpen,
    onClose,
    title,
    description,
    icon,
    children,
    confirmText = 'ยืนยัน',
    cancelText = 'ยกเลิก',
    onConfirm,
    isConfirmDisabled = false,
    hideCancel = false,
    secondaryText,
    onSecondary,
    secondaryTone = 'default',
    closeOnConfirm = true,
    isLoading = false,
    autoFocusConfirm = false,
    size = 'md',
    showClose = true,
    loadingText,
    footerStart,
    footer,
    tone = 'default',
    closeLabel = 'Close',
    style,
    align = 'start',
}: ModalProps) {
    const titleId = useId()
    const descId = useId()
    const panelRef = useRef<HTMLDivElement>(null)
    const confirmRef = useRef<HTMLButtonElement>(null)
    const [mounted, setMounted] = useState(false)

    const onCloseRef = useRef(onClose)
    const loadingRef = useRef(isLoading)
    onCloseRef.current = onClose
    loadingRef.current = isLoading

    useEffect(() => {
        setMounted(true)
    }, [])

    useEffect(() => {
        if (!isOpen) return
        const panel = panelRef.current
        const previouslyFocused = document.activeElement as HTMLElement | null
        lockScroll()

        const initial = autoFocusConfirm && confirmRef.current ? confirmRef.current : panel
        initial?.focus()

        function onKeyDown(e: KeyboardEvent) {
            if (e.key === 'Escape') {
                if (!loadingRef.current) onCloseRef.current()
                return
            }
            if (e.key !== 'Tab' || !panel) return
            const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE))
            if (items.length === 0) {
                e.preventDefault()
                panel.focus()
                return
            }
            const first = items[0]
            const last = items[items.length - 1]
            const active = document.activeElement
            if (e.shiftKey && (active === first || active === panel)) {
                e.preventDefault()
                last.focus()
            } else if (!e.shiftKey && active === last) {
                e.preventDefault()
                first.focus()
            }
        }
        document.addEventListener('keydown', onKeyDown)

        return () => {
            document.removeEventListener('keydown', onKeyDown)
            unlockScroll()
            previouslyFocused?.focus?.()
        }
    }, [isOpen, autoFocusConfirm])

    if (!isOpen || !mounted) return null

    const center = align === 'center'
    const ghost = 'btn btn-ghost'
    const danger = 'btn btn-danger'
    const hasBody = !!children

    return createPortal(
        // มือถือ: bottom sheet / จอใหญ่: อยู่กลางจอ
        <div className="fixed inset-0 z-[9999] flex items-end justify-center sm:items-center sm:p-6">
            {/* blur เบาๆ พอ: backdrop-blur หนักๆ ทำให้เครื่องช้ากระตุก */}
            <div
                aria-hidden
                className="absolute inset-0 bg-black/55 backdrop-blur-[2px] animate-in fade-in duration-200 motion-reduce:animate-none"
                onClick={() => { if (!isLoading) onClose() }}
            />

            <div
                ref={panelRef}
                role="dialog"
                data-lenis-prevent
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={description ? descId : undefined}
                aria-busy={isLoading}
                tabIndex={-1}
                style={style}
                className={`relative z-10 flex max-h-[92dvh] w-full ${SIZE[size]} flex-col overflow-hidden rounded-t-[28px] border border-text/10 bg-surface text-text shadow-[0_32px_80px_-24px_rgb(0_0_0/.55)] outline-none animate-in fade-in slide-in-from-bottom-4 duration-200 motion-reduce:animate-none sm:max-h-[90dvh] sm:rounded-3xl sm:zoom-in-95 sm:slide-in-from-bottom-0`}
            >
                {/* Header: start = ไอคอน · หัวเรื่อง · ปิด (แถวเดียว) / center = ไอคอนใหญ่อยู่บน ข้อความกึ่งกลาง ปุ่มปิดลอยมุมขวา */}
                <div
                    className={`relative flex shrink-0 gap-3.5 px-6 pb-4 ${center ? 'flex-col items-center pt-8 text-center' : 'items-start pt-6'} ${hasBody ? 'border-b border-text/10' : ''}`}
                >
                    {icon && (
                        <div
                            className={`flex shrink-0 items-center justify-center rounded-full ${TONE[tone]} ${center ? 'h-14 w-14 animate-in zoom-in-50 duration-300 motion-reduce:animate-none' : 'h-10 w-10'}`}
                        >
                            {icon}
                        </div>
                    )}
                    <div className="min-w-0 flex-1 pt-0.5">
                        <h3 id={titleId} className="text-balance font-serif text-xl font-bold leading-snug">{title}</h3>
                        {description && <p id={descId} className="mt-1 text-pretty text-sm leading-relaxed text-text/70">{description}</p>}
                    </div>
                    {showClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            disabled={isLoading}
                            aria-label={closeLabel}
                            className={`flex h-10 w-10 shrink-0 touch-manipulation items-center justify-center rounded-full text-text/60 transition-colors hover:bg-text/10 hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-40 ${center ? 'absolute right-3 top-3' : '-mr-2 -mt-1.5'}`}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                                <path d="M6 6l12 12M18 6 6 18" />
                            </svg>
                        </button>
                    )}
                </div>

                {/* Body: เลื่อนเฉพาะส่วนนี้ */}
                {hasBody && <div data-lenis-prevent className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-6 py-5">{children}</div>}

                {/* Footer */}
                <div
                    className={`flex shrink-0 flex-col-reverse gap-2 px-6 pt-4 sm:flex-row sm:items-center sm:gap-3 ${center ? 'pb-[max(1.25rem,env(safe-area-inset-bottom))]' : 'border-t border-text/10 pb-[max(1rem,env(safe-area-inset-bottom))]'}`}
                >
                    {footerStart && <div className="min-w-0 text-pretty text-xs text-text/70 sm:mr-auto">{footerStart}</div>}
                    <div
                        className={`flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:gap-3 ${center ? 'w-full' : footerStart ? '' : 'sm:ml-auto'}`}
                    >
                        {footer}
                        {!footer && !hideCancel && (
                            <button type="button" onClick={onClose} disabled={isLoading} className={`${ghost} w-full touch-manipulation sm:w-auto`}>
                                {cancelText}
                            </button>
                        )}
                        {!footer && secondaryText && onSecondary && (
                            <button
                                type="button"
                                onClick={onSecondary}
                                disabled={isLoading}
                                className={`${secondaryTone === 'danger' ? danger : ghost} w-full touch-manipulation sm:w-auto`}
                            >
                                {secondaryText}
                            </button>
                        )}
                        {!footer && onConfirm && (
                            <button
                                ref={confirmRef}
                                type="button"
                                disabled={isConfirmDisabled || isLoading}
                                onClick={() => {
                                    onConfirm()
                                    if (closeOnConfirm) onClose()
                                }}
                                className={`btn btn-primary inline-flex w-full touch-manipulation items-center justify-center gap-2 ${center ? '' : 'sm:w-auto sm:px-6'}`}
                            >
                                {isLoading && <Spinner />}
                                {isLoading && loadingText ? loadingText : confirmText}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>,
        document.body
    )
}