'use client'
import Link from 'next/link'
import { useRef, useState, type MouseEvent } from 'react'
import type { Locale } from '@/lib/i18n'
import type { LegalDoc } from '../content'
import { LegalDialog } from './LegalDialog'

/**
 * ลิงก์ท้ายเว็บ: คลิกซ้ายปกติ = เปิดโมดัล (ไม่ต้องออกจากหน้า)
 * คลิกกลาง/Ctrl/⌘/แชร์ลิงก์/บอท = ไปหน้า /terms /privacy จริง (href ยังอยู่ จึงเป็นลิงก์ที่ใช้งานได้เสมอ)
 */
export function LegalLinks({ locale, navLabel, labels }: {
  locale: Locale
  navLabel: string
  labels: { terms: string; privacy: string; support: string }
}) {
  const [doc, setDoc] = useState<LegalDoc | null>(null)
  const last = useRef<LegalDoc>('terms')

  const open = (d: LegalDoc) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    e.preventDefault()
    last.current = d
    setDoc(d)
  }

  return (
    <>
      <nav aria-label={navLabel} className="ft-legal">
        <Link href={`/${locale}/support`} className="ft-mini">{labels.support}</Link>
        <Link href={`/${locale}/privacy`} onClick={open('privacy')} className="ft-mini">{labels.privacy}</Link>
        <Link href={`/${locale}/terms`} onClick={open('terms')} className="ft-mini">{labels.terms}</Link>
      </nav>
      <LegalDialog locale={locale} open={doc !== null} initial={doc ?? last.current} onClose={() => setDoc(null)} />
    </>
  )
}
