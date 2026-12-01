'use client'
import { useParams } from 'next/navigation'
import { Logo } from '@/components/ui/Logo'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'

/**
 * Loading ของ Logify = แผ่นเสียงที่กำลังหมุน + เข็มวางลงบนร่อง (ฉากเดียวตอนโผล่)
 * ใช้คลาส vinyl-* ที่มีอยู่แล้วใน globals.css จึงเป็นแผ่นเดียวกับหน้าเพลง/โปรไฟล์
 * ไม่มีการ์ดครอบ: แผ่นลอยบนพื้นที่เบลอ สีพื้นอิงธีม (light/dark) ผ่าน --bg
 * ต้องใส่ .lo-* ใน globals.css ด้วย (ดู loading-overlay.css)
 */
export function LoadingOverlay() {
    const raw = useParams<{ locale?: string }>()?.locale
    const locale: Locale = raw === 'th' ? 'th' : 'en'
    const label = getT(locale).loading

    return (
        <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            className="loading-overlay fixed inset-0 z-50 grid place-items-center bg-[rgb(var(--bg)/0.72)] backdrop-blur-md"
        >
            <span className="sr-only">{label}</span>

            <div aria-hidden className="flex flex-col items-center gap-5">
                <div className="relative h-32 w-32">
                    {/* แผ่นเสียง */}
                    <div className="absolute left-0 top-0 h-32 w-32">
                        <span className="vinyl-glow absolute inset-[8%] rounded-full" />
                        <span className="vinyl-disc vinyl-spin lo-spin relative block h-full w-full rounded-full">
                            <span className="vinyl-grooves absolute inset-0 rounded-full" />
                            <span className="vinyl-label absolute inset-[34%] rounded-full" />
                            <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[rgb(var(--bg))]" />
                            <span className="vinyl-sheen absolute inset-0 rounded-full" />
                        </span>
                    </div>

                    {/* เข็ม: หมุนรอบจุดหมุนมุมขวาบน ลงมาแตะร่องด้านนอกของแผ่น */}
                    <div className="lo-arm absolute left-24 top-0 h-[7.5rem] w-20 text-text/70">
                        <svg viewBox="0 0 80 120" width="80" height="120" fill="none">
                            <circle cx="64" cy="10" r="7" fill="currentColor" fillOpacity=".25" stroke="currentColor" strokeWidth="2" />
                            <path d="M64 10 L22 82 L16 92" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                            <circle cx="16" cy="92" r="3.5" fill="rgb(var(--primary))" />
                        </svg>
                    </div>
                </div>

                <Logo variant="full" className="h-7" />
            </div>
        </div>
    )
}