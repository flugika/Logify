'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { getT, Locale } from '@/lib/i18n'
import { resetReadingProfile } from '../lib/actions'

/** ปุ่มล้างโปรไฟล์ติดกับฟีดเลย (ไม่ต้องไปหน้า settings) — ล้างทั้ง mood และหมวด แล้วเริ่มเรียนรู้ใหม่ตั้งแต่วันนี้ */
export function ForYouReset({ locale }: { locale: Locale }) {
  const t = getT(locale).reading
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(false)

  async function run() {
    if (busy) return
    setBusy(true)
    setErr(false)
    try {
      const r = await resetReadingProfile()
      if (r.ok) { setConfirming(false); router.refresh() } else setErr(true)
    } catch {
      setErr(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {confirming ? (
        <>
          <button type="button" disabled={busy} onClick={run} className="rounded-full bg-primary px-3 py-1 text-[13px] font-medium text-primary-fg disabled:opacity-60">
            {t.confirm}
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="rounded-full px-3 py-1 text-[13px] text-text/80 hover:bg-text/10">
            {t.cancel}
          </button>
        </>
      ) : (
        <button type="button" onClick={() => { setErr(false); setConfirming(true) }} className="text-[13px] text-text/80 underline-offset-4 hover:text-text hover:underline">
          {t.ask} <span className="font-medium">{t.reset}</span>
        </button>
      )}
      {err && <span role="alert" className="text-[13px] text-text/80">{t.err}</span>}
    </span>
  )
}
