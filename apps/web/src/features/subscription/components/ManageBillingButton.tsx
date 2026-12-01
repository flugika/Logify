'use client'
import { useState } from 'react'
import type { Locale } from '@/lib/i18n'
import { openPortal } from '../lib/actions';

/** ปุ่มเปิดหน้าจัดการบัตร/ยกเลิก (Stripe Customer Portal) ชิดขวาเสมอ ข้อความผิดพลาดอยู่ใต้ปุ่มชิดขวาเหมือนกัน */
export function ManageBillingButton({ locale, label, error }: { locale: Locale; label: string; error: string }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function go() {
    if (busy) return
    setBusy(true)
    setMsg(null)
    try {
      const r = await openPortal(locale)
      if (r.ok) {
        window.location.assign(r.url)
        return
      }
      setMsg(error)
    } catch {
      setMsg(error)
    }
    setBusy(false)
  }

  return (
    <div className="flex flex-col items-end gap-1 text-right">
      <button type="button" onClick={go} disabled={busy} className="btn btn-sm btn-ghost px-4">
        {label}
      </button>
      <p aria-live="polite" className="max-w-[16rem] text-xs text-text/75">{msg}</p>
    </div>
  )
}
