'use client'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

type ToastType = 'success' | 'error' | 'info'
type ToastAction = { label: string; onClick: () => void }
type ToastOptions = {
    /** มิลลิวินาที (ค่าเริ่มต้น: success/info 3.5 วิ · error หรือมีปุ่ม action 6 วิ) */
    duration?: number
    /** ปุ่มบนข้อความ เช่น เลิกทำ — กดแล้วปิด toast ให้เอง */
    action?: ToastAction
}

interface ToastContextType {
    showToast: (message: string, type?: ToastType, options?: ToastOptions) => void
}

const ToastContext = createContext<ToastContextType | undefined>(undefined)

type Item = { id: number; message: string; type: ToastType; duration: number; action?: ToastAction; leaving?: boolean }

const MAX = 3 // ซ้อนได้สูงสุดกี่ใบ (เกินแล้วใบเก่าสุดหลุด)

// สีจาก token (ธีม dark คุมเอง): success = teal · error = danger · info = indigo
const TONE: Record<ToastType, string> = {
    success: 'var(--success)',
    error: 'var(--danger)',
    info: 'var(--c-indigo)',
}

// ไอคอนวาดเองเพื่อให้เส้นค่อยๆ ลากขึ้น (สไตล์อยู่ใน globals.css บล็อก "Toast")
const GLYPH: Record<ToastType, ReactNode> = {
    success: <path d="M5.5 12.8l4.1 4.1L18.6 7.6" pathLength={1} className="ty-draw" />,
    error: <><path d="M12 6.8v6.4" pathLength={1} className="ty-draw" /><circle cx="12" cy="17.2" r=".7" fill="currentColor" className="ty-dot" /></>,
    info: <><path d="M12 10.8v6.4" pathLength={1} className="ty-draw" /><circle cx="12" cy="7.1" r=".7" fill="currentColor" className="ty-dot" /></>,
}

function ToastCard({ item, paused, closeLabel, onClose }: {
    item: Item; paused: boolean; closeLabel: string; onClose: (id: number) => void
}) {
    // เวลาที่เหลือ: หยุดนับตอนเมาส์อยู่บน toast / โฟกัสอยู่ข้างใน / แท็บถูกซ่อน แล้วนับต่อจากที่ค้างไว้
    const left = useRef(item.duration)
    useEffect(() => {
        if (item.leaving || paused) return
        const t0 = Date.now()
        const id = setTimeout(() => onClose(item.id), left.current)
        return () => { clearTimeout(id); left.current = Math.max(0, left.current - (Date.now() - t0)) }
    }, [paused, item.leaving, item.id, onClose])

    return (
        <div
            className="ty pointer-events-auto relative isolate w-[min(26rem,calc(100vw-1.5rem))] overflow-hidden rounded-[22px] p-2.5 text-text"
            data-type={item.type}
            data-leaving={item.leaving || undefined}
            style={{ '--ty': TONE[item.type], '--ty-d': `${item.duration}ms` } as CSSProperties}
        >
            <div className="flex items-center gap-3">
                {/* นอก 22px = ไอคอน 12px + ระยะ 10px */}
                <span className="ty-tile grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[rgb(var(--ty)/.16)] text-[rgb(var(--ty))] ring-1 ring-[rgb(var(--ty)/.3)]">
                    <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                        strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        {GLYPH[item.type]}
                    </svg>
                </span>

                {/* ข้อความถูกประกาศโดย live region ด้านล่างแล้ว จึงซ่อนจาก screen reader ที่นี่ไม่ให้อ่านซ้ำ */}
                <p aria-hidden className="min-w-0 flex-1 line-clamp-3 text-[0.9375rem] font-medium leading-snug [overflow-wrap:anywhere]">
                    {item.message}
                </p>

                {item.action && (
                    <button
                        type="button"
                        onClick={() => { item.action?.onClick(); onClose(item.id) }}
                        className="shrink-0 rounded-full bg-[rgb(var(--ty)/.16)] px-3.5 py-1.5 text-[0.8125rem] font-semibold text-text transition-colors hover:bg-[rgb(var(--ty)/.28)] active:scale-95 motion-reduce:transition-none motion-reduce:active:transform-none"
                    >
                        {item.action.label}
                    </button>
                )}

                <button
                    type="button"
                    aria-label={closeLabel}
                    onClick={() => onClose(item.id)}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-text/55 transition-colors hover:bg-text/10 hover:text-text active:scale-90 motion-reduce:transition-none motion-reduce:active:transform-none"
                >
                    <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                        <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                </button>
            </div>

            {/* เส้นนับถอยหลัง: หดตามเวลาที่เหลือ หยุดพร้อมตัวจับเวลา */}
            <span aria-hidden className="ty-bar absolute inset-x-0 bottom-0 h-[3px]" />
        </div>
    )
}

export function ToastProvider({ children, closeLabel = 'Dismiss' }: { children: ReactNode; closeLabel?: string }) {
    const [items, setItems] = useState<Item[]>([])
    const [hold, setHold] = useState(false) // เมาส์/โฟกัสอยู่บนกอง toast
    const [hidden, setHidden] = useState(false) // แท็บถูกซ่อน
    const nextId = useRef(0)

    useEffect(() => {
        const on = () => setHidden(document.visibilityState === 'hidden')
        document.addEventListener('visibilitychange', on)
        return () => document.removeEventListener('visibilitychange', on)
    }, [])

    const remove = useCallback((id: number) => setItems((p) => p.filter((x) => x.id !== id)), [])

    const close = useCallback((id: number) => {
        setItems((p) => p.map((x) => (x.id === id ? { ...x, leaving: true } : x)))
        const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
        setTimeout(() => remove(id), still ? 0 : 200)
    }, [remove])

    // ข้อความเดิมซ้ำ (เช่น กดรัว) = แทนที่ใบเดิมและเริ่มนับใหม่ ไม่ซ้อนกันเต็มจอ
    const showToast = useCallback((message: string, type: ToastType = 'success', options?: ToastOptions) => {
        const id = ++nextId.current
        const duration = options?.duration ?? (type === 'error' || options?.action ? 6000 : 3500)
        setItems((p) => [...p.filter((x) => !(x.message === message && x.type === type)), { id, message, type, duration, action: options?.action }].slice(-MAX))
    }, [])

    const value = useMemo(() => ({ showToast }), [showToast])

    const last = [...items].reverse().find((x) => !x.leaving)
    const isError = last?.type === 'error'

    return (
        <ToastContext.Provider value={value}>
            {children}
            {/* live region ต้องอยู่ใน DOM ก่อนข้อความเปลี่ยน screen reader ถึงจะอ่านเสมอ
                แยกสองชั้น: error ประกาศทันที (alert) ส่วนที่เหลือรอจังหวะ (status) */}
            <div role="status" aria-live="polite" className="sr-only">{last && !isError ? last.message : ''}</div>
            <div role="alert" className="sr-only">{last && isError ? last.message : ''}</div>

            {/* z สูงกว่า Modal (z-[9999]) ไม่งั้น toast จากปุ่มในโมดัลจะโผล่หลังโมดัล
                มือถือ: กึ่งกลางล่าง (เลี่ยง safe area) · จอใหญ่: มุมขวาล่าง */}
            <div
                className="ty-stack pointer-events-none fixed inset-x-0 bottom-0 z-[10000] flex flex-col items-center gap-2 p-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:items-end sm:p-5"
                data-paused={hold || hidden || undefined}
                onPointerEnter={() => setHold(true)}
                onPointerLeave={() => setHold(false)}
                onFocus={() => setHold(true)}
                onBlur={() => setHold(false)}
            >
                {items.map((it) => (
                    <ToastCard key={it.id} item={it} paused={hold || hidden} closeLabel={closeLabel} onClose={close} />
                ))}
            </div>
        </ToastContext.Provider>
    )
}

export function useToast() {
    const context = useContext(ToastContext)
    if (!context) throw new Error('useToast must be used within a ToastProvider')
    return context
}