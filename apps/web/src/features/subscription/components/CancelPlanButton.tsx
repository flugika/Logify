'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Modal } from '@/components/ui/Modal'
import { useToast } from '@/components/ui/Toast'
import type { Locale } from '@/lib/i18n'
import { cancelSubscription } from '../lib/actions'

export type CancelLabels = {
    open: string
    title: string
    body: string // ใส่วันที่แล้วจากฝั่ง server (ฟังก์ชันส่งข้าม client ไม่ได้)
    keep: string
    confirm: string
    done: string
    error: string
}

/** ยกเลิกแบบสิ้นสุดเมื่อครบรอบ: ปุ่มเบาๆ → โมดัลยืนยัน ปิดโมดัลหลังสำเร็จเท่านั้น */
export function CancelPlanButton({ locale, labels }: { locale: Locale; labels: CancelLabels }) {
    const router = useRouter()
    const { showToast } = useToast()
    const [open, setOpen] = useState(false)
    const [busy, setBusy] = useState(false)
    const keepRef = useRef<HTMLButtonElement>(null)

    // โฟกัสที่ "เก็บไว้ก่อน" (ปลอดภัยกว่า) effect นี้รันหลังของ Modal จึงทับการโฟกัสที่ panel
    useEffect(() => {
        if (open) keepRef.current?.focus()
    }, [open])

    async function confirm() {
        if (busy) return
        setBusy(true)
        try {
            const r = await cancelSubscription(locale)
            if (r.ok) {
                setOpen(false)
                showToast(labels.done)
                router.refresh()
            } else {
                showToast(labels.error, 'error')
            }
        } catch {
            showToast(labels.error, 'error')
        }
        setBusy(false)
    }

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="btn btn-sm border-transparent px-4 text-text/75 hover:bg-text/10 hover:text-text"
            >
                {labels.open}
            </button>

            <Modal
                isOpen={open}
                onClose={() => setOpen(false)}
                title={labels.title}
                description={labels.body}
                size="sm"
                isLoading={busy}
                footer={
                    <>
                        <button
                            ref={keepRef}
                            type="button"
                            onClick={() => setOpen(false)}
                            disabled={busy}
                            className="btn btn-ghost w-full touch-manipulation sm:w-auto"
                        >
                            {labels.keep}
                        </button>
                        <button
                            type="button"
                            onClick={confirm}
                            disabled={busy}
                            aria-busy={busy}
                            className="btn btn-danger-solid w-full touch-manipulation sm:w-auto"
                        >
                            {labels.confirm}
                        </button>
                    </>
                }
            />
        </>
    )
}