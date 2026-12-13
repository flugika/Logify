import Link from 'next/link'
import type { Locale } from '@/lib/i18n'
import type { NotLive } from '@/lib/feature-status/catalog'
import { statusCopy } from '@/lib/feature-status/copy'

function ClockIcon() {
    return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
            strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
            <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
        </svg>
    )
}

/** ฟีเจอร์ยังไม่เปิด / ปิดชั่วคราว (ไม่มีปุ่มอัปเกรดเด็ดขาด คนจ่ายเงินแล้วก็เจอข้อความนี้) */
export function StatusNotice({ locale, name, status, variant = 'page' }: {
    locale: Locale; name: string; status: NotLive; variant?: 'page' | 'inline'
}) {
    const c = statusCopy(locale)
    const title = status === 'off' ? c.offTitle : c.soonTitle
    const body = status === 'off' ? c.offBody : c.soonBody
    if (variant === 'inline') {
        return (
            <div role="note" className="flex items-center gap-3 rounded-2xl bg-chip/40 p-4 ring-1 ring-text/10">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-text/10"><ClockIcon /></span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{name} · {title}</p>
                    <p className="text-xs leading-snug text-text/60">{body}</p>
                </div>
            </div>
        )
    }
    return (
        <section role="status" className="mx-auto max-w-md space-y-4 py-16 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-text/10"><ClockIcon /></span>
            <h1 className="font-serif text-2xl font-bold">{name}</h1>
            <p className="text-sm font-semibold">{title}</p>
            <p className="text-[15px] leading-[1.8] text-text/80">{body}</p>
            <Link href={`/${locale}`} className="btn btn-sm btn-ghost px-5">{c.home}</Link>
        </section>
    )
}
