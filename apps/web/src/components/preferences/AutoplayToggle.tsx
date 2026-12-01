'use client'
import { useState } from 'react'

// อ่านค่าล่าสุดจาก cookie ตอน mount (prop initial มาจาก layout ตอนโหลดหน้า จึงเก่าได้ถ้าเมนูถูกปิด/เปิดใหม่)
// ปุ่มนี้ render ในแผงเมนูที่เปิดหลัง hydrate เท่านั้น จึงอ่าน document ใน initializer ได้โดยไม่เกิด hydration mismatch
const readCookie = (fallback: boolean) => {
    if (typeof document === 'undefined') return fallback
    const m = document.cookie.match(/(?:^|; )autoplay=([^;]*)/)
    return m ? m[1] === '1' : fallback
}

export function AutoplayToggle({ initial, label }: { initial: boolean; label: string }) {
    const [on, setOn] = useState(() => readCookie(initial))

    const flip = () => {
        const n = !on
        setOn(n)
        document.cookie = `autoplay=${n ? 1 : 0}; path=/; max-age=31536000; samesite=lax`
    }

    return (
        <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-label={label}
            onClick={flip}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-[background-color,box-shadow,transform] duration-150 active:scale-95 hover:ring-4 hover:ring-primary/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${on ? 'bg-primary' : 'bg-text/20 hover:bg-text/30'}`}
        >
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-surface shadow transition-all ${on ? 'left-[1.125rem]' : 'left-0.5'}`} />
        </button>
    )
}