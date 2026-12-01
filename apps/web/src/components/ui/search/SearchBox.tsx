'use client'
import { useUrlQuery } from './use-url-query'

type Props = {
    /** คำค้นปัจจุบัน (จาก readQuery ฝั่ง server) */
    initial: string
    placeholder: string
    clearLabel: string
    /** ชื่อ query param (ค่าเริ่มต้น 'q') */
    param?: string
    /** param ที่ล้างเมื่อคำค้นเปลี่ยน เช่น ['page'] */
    resetParams?: string[]
    debounceMs?: number
    /** ปรับความกว้าง/ตำแหน่งจากภายนอก */
    className?: string
}

/** ช่องค้นหาแบบ pill: ใช้ซ้ำได้ทุกหน้า แค่ส่งคำค้นเริ่มต้นกับข้อความของหน้านั้น */
export function SearchBox({
    initial, placeholder, clearLabel, param, resetParams, debounceMs,
    className = 'min-w-[14rem] flex-1',
}: Props) {
    const { value, onChange, submit, clear, pending, inputRef } = useUrlQuery({ initial, param, resetParams, debounceMs })

    return (
        <form role="search" className={`relative ${className}`} onSubmit={(e) => { e.preventDefault(); submit() }}>
            <svg
                viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                aria-hidden="true"
                className={`pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-text/50 ${pending ? 'animate-pulse' : ''}`}
            >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
            </svg>
            <input
                ref={inputRef}
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                aria-label={placeholder}
                placeholder={placeholder}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.preventDefault(); clear() } }}
                className="w-full rounded-full bg-surface py-2.5 pl-11 pr-11 text-sm ring-1 ring-text/10 transition-shadow placeholder:text-text/50 hover:ring-text/25 focus:ring-text/40"
            />
            {value && (
                <button
                    type="button"
                    onClick={clear}
                    aria-label={clearLabel}
                    className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-text/60 transition-colors hover:bg-text/10 hover:text-text"
                >
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-3.5 w-3.5" aria-hidden="true">
                        <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                </button>
            )}
        </form>
    )
}