'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/components/ui/Toast'
import type { Locale } from '@/lib/i18n'
import { resumeSubscription } from '../lib/actions'

/** เปลี่ยนใจก่อนสิ้นรอบ: ไม่มีโมดัล เพราะย้อนกลับได้และไม่เสียอะไร */
export function ResumePlanButton({ locale, label, done, error }: {
    locale: Locale
    label: string
    done: string
    error: string
}) {
    const router = useRouter()
    const { showToast } = useToast()
    const [busy, setBusy] = useState(false)

    async function go() {
        if (busy) return
        setBusy(true)
        try {
            const r = await resumeSubscription(locale)
            if (r.ok) {
                showToast(done)
                router.refresh()
            } else {
                showToast(error, 'error')
            }
        } catch {
            showToast(error, 'error')
        }
        setBusy(false)
    }

    return (
        <button type="button" onClick={go} disabled={busy} aria-busy={busy} className="btn btn-sm btn-primary px-4">
            {label}
        </button>
    )
}