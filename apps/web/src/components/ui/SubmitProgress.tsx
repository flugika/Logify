'use client'
import { useEffect, useState } from 'react'

export function SubmitProgress({ active, label }: { active: boolean; label: (p: number) => string }) {
    const [p, setP] = useState(0)

    useEffect(() => {
        if (active) {
            setP(5)
            const id = setInterval(() => setP((v) => v + (90 - v) * 0.08), 200)
            return () => clearInterval(id)
        }
        // เสร็จแล้ว: ไป 100% แล้วค่อยซ่อน
        setP((v) => (v > 0 ? 100 : 0))
        const t = setTimeout(() => setP(0), 600)
        return () => clearTimeout(t)
    }, [active])

    if (p === 0) return null
    const pct = Math.round(p)
    const text = label(pct)

    return (
        <div
            className="w-full sm:w-64"
            role="progressbar"
            aria-label={text}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
        >
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs text-text/70">
                <span className="truncate">{text}</span>
                <span className="tabular-nums font-medium text-text">{pct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-text/10">
                {/* scaleX แทน width: ไม่ trigger layout ทุก 200ms (เครื่องช้าลื่นกว่า) */}
                <div
                    className="h-full origin-left rounded-full bg-primary transition-transform duration-200 ease-out will-change-transform motion-reduce:transition-none"
                    style={{ transform: `scaleX(${p / 100})` }}
                />
            </div>
        </div>
    )
}