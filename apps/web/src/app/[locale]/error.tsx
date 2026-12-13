'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect } from 'react'
import { reportClientError } from '@/lib/errors/client'
import { isLocale } from '@/lib/i18n'
import { getErrorPageDict } from '@/lib/i18n/errors/admin'

/** ขอบเขต error ของทุกหน้าใน /[locale] (ผู้ใช้เห็นหน้านี้แทนหน้าจอพัง) */
export default function LocaleError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const p = useParams<{ locale?: string }>()
  const locale = p?.locale && isLocale(p.locale) ? p.locale : 'th'
  const t = getErrorPageDict(locale)

  useEffect(() => {
    // มี digest = error เกิดฝั่งเซิร์ฟเวอร์และถูก instrumentation.ts บันทึกไปแล้ว (ฝั่ง client เห็นแค่ข้อความที่ถูกปิดบัง) จึงไม่ส่งซ้ำ
    if (!error.digest) reportClientError(error, { source: 'boundary' })
  }, [error])

  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
      <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-danger/15 text-danger-text">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 7v6m0 4h.01" /></svg>
      </span>
      <h1 className="font-serif text-2xl font-bold">{t.title}</h1>
      <p className="text-sm text-text/70">{t.body}</p>
      {error.digest && (
        <p className="text-xs text-text/60">{t.ref}: <code className="select-all rounded bg-text/10 px-1.5 py-0.5 font-mono">{error.digest}</code></p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        <button type="button" onClick={reset}
          className="min-h-[2.75rem] rounded-full bg-primary px-5 text-sm font-medium text-primary-fg transition active:scale-95">{t.retry}</button>
        <Link href={`/${locale}`} className="btn btn-ghost">{t.home}</Link>
      </div>
    </div>
  )
}
