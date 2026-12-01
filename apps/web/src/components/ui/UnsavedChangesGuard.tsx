'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Modal } from '@/components/ui/Modal'
import type { T } from '@/lib/i18n/t'

type Active = { isDirty: () => boolean; request: (go: () => void) => void }
let active: Active | null = null

export function guardedNavigate(go: () => void) {
    if (active?.isDirty()) active.request(go)
    else go()
}

export function useGuardedNavigation() {
    return guardedNavigate
}

export function UnsavedChangesProvider({ children }: { children: React.ReactNode }) {
    return <>{children}</>
}

export function useUnsavedChangesGuard({
    dirty,
    canSave = true,
    onSave,
    t,
}: {
    dirty: boolean
    canSave?: boolean
    onSave: () => Promise<boolean>
    t: T
}) {
    const router = useRouter()
    const [open, setOpen] = useState(false)
    const [saving, setSaving] = useState(false)
    const pendingRef = useRef<(() => void) | null>(null)

    const dirtyRef = useRef(dirty)
    const saveRef = useRef(onSave)
    dirtyRef.current = dirty
    saveRef.current = onSave

    const request = useCallback((go: () => void) => {
        pendingRef.current = go
        setOpen(true)
    }, [])

    useEffect(() => {
        const me: Active = { isDirty: () => dirtyRef.current, request }
        active = me
        return () => { if (active === me) active = null }
    }, [request])

    // ดักปุ่ม Back/Forward ของเบราว์เซอร์ (History API)
    useEffect(() => {
        // ดันประวัติปลอมซ้อนไว้ 1 ชั้นตอนเข้ามาในหน้านี้ เพื่อให้เวลากด Back มันจะติดกับดักนี้ก่อน
        window.history.pushState({ guarded: true }, '', window.location.href)

        const onPopState = () => {
            if (!dirtyRef.current) {
                // ถ้าไม่มีข้อมูลค้าง ให้ยอมให้ถอยหลังได้ตามปกติ
                return
            }

            // ถ้ามีข้อมูลค้าง ให้ดันประวัติกลับมาล็อกหน้าเดิมไว้ทันที แล้วเปิด Modal ของเรา
            window.history.pushState({ guarded: true }, '', window.location.href)
            request(() => {
                // ถ้าผู้เลือก "ทิ้งการเปลี่ยนแปลง" ค่อยสั่งถอยหลังจริงๆ อีกรอบ
                window.history.go(-2)
            })
        }

        window.addEventListener('popstate', onPopState)
        return () => {
            window.removeEventListener('popstate', onPopState)
        }
    }, [request])

    // ปิดแท็บ / รีเฟรช / พิมพ์ URL เปลี่ยนดื้อๆ (บังคับใช้ Native Prompt ตามข้อจำกัดความปลอดภัยของเบราว์เซอร์)
    useEffect(() => {
        const onBeforeUnload = (e: BeforeUnloadEvent) => {
            if (!dirtyRef.current) return
            e.preventDefault()
            e.returnValue = ''
        }

        const onClick = (e: MouseEvent) => {
            if (!dirtyRef.current) return
            if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
            if (!(e.target instanceof Element)) return
            const a = e.target.closest('a[href]') as HTMLAnchorElement | null
            if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return

            const url = new URL(a.href, window.location.href)
            if (url.origin !== window.location.origin) return
            if (url.pathname === window.location.pathname && url.search === window.location.search) return

            e.preventDefault()
            request(() => router.push(url.pathname + url.search + url.hash))
        }

        window.addEventListener('beforeunload', onBeforeUnload)
        document.addEventListener('click', onClick, true)
        return () => {
            window.removeEventListener('beforeunload', onBeforeUnload)
            document.removeEventListener('click', onClick, true)
        }
    }, [router, request])

    const takePending = () => {
        const go = pendingRef.current
        pendingRef.current = null
        return go
    }

    const stay = () => {
        pendingRef.current = null
        setOpen(false)
    }

    const discard = () => {
        const go = takePending()
        setOpen(false)
        go?.()
    }

    const saveAndLeave = async () => {
        setSaving(true)
        let ok = false
        try { ok = await saveRef.current() } finally { setSaving(false) }
        const go = takePending()
        setOpen(false)
        if (ok) go?.()
    }

    return (
        <Modal
            isOpen={open}
            onClose={stay}
            title={t.unsavedTitle}
            description={t.unsavedLeaveDesc}
            icon={
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 9v4" />
                    <path d="M12 17h.01" />
                    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
                </svg>
            }
            cancelText={t.stayOnPage}
            secondaryText={t.discardChanges}
            secondaryTone="danger"
            onSecondary={discard}
            confirmText={saving ? t.saving : t.saveAndLeave}
            onConfirm={saveAndLeave}
            closeOnConfirm={false}
            isConfirmDisabled={!canSave}
            isLoading={saving}
            autoFocusConfirm
        />
    )
}