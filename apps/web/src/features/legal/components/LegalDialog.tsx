'use client'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { Ic, Segmented } from '@/features/reports/components/parts'
import type { Locale } from '@/lib/i18n'
import { TERMS_VERSION, type LegalDoc } from '../content'
import { LegalBody } from './LegalBody'
import { getLegalDict } from '@/lib/i18n/legal/legal'

/**
 * โมดัลอ่านข้อกำหนด/ความเป็นส่วนตัว
 * - ไม่ส่ง onAccept = โหมดอ่านอย่างเดียว (ลิงก์ท้ายเว็บ)
 * - ส่ง onAccept = โหมดยอมรับ: ปุ่มยอมรับใช้ได้เมื่อเลื่อนอ่านถึงท้ายของ "ทั้งสองหัวข้อ"
 *   (เนื้อหาสั้นจนไม่ต้องเลื่อนนับว่าอ่านแล้ว) การบังคับอ่านเป็น UX เท่านั้น
 *   หลักฐานการยอมรับคือ terms_version + terms_accepted_at ที่ DB บันทึกตอนสมัคร
 */
export function LegalDialog({ locale, open, onClose, initial = 'terms', onAccept }: {
  locale: Locale
  open: boolean
  onClose: () => void
  initial?: LegalDoc
  onAccept?: () => void
}) {
  const t = getLegalDict(locale)
  const uid = useId()
  const gate = !!onAccept
  const [doc, setDoc] = useState<LegalDoc>(initial)
  const [done, setDone] = useState<Record<LegalDoc, boolean>>({ terms: false, privacy: false })
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => { if (open) setDoc(initial) }, [open, initial])

  const check = useCallback(() => {
    const el = box.current
    if (!el) return
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 8) {
      setDone((d) => (d[doc] ? d : { ...d, [doc]: true }))
    }
  }, [doc])

  // เปิดครั้งแรก/สลับแท็บ: ถ้าไม่ต้องเลื่อนเลย ให้นับว่าอ่านแล้ว
  useEffect(() => {
    if (!open) return
    const id = requestAnimationFrame(check)
    return () => cancelAnimationFrame(id)
  }, [open, doc, check])

  const read = Number(done.terms) + Number(done.privacy)
  const both = read === 2
  const mark = (d: LegalDoc) => (gate && done[d] ? <Ic n="ok" size={13} className="ml-1.5" /> : null)

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={t.title}
      description={gate ? t.gateHint : undefined}
      size="lg"
      closeLabel={t.close}
      cancelText={t.cancel}
      hideCancel={!gate}
      confirmText={gate ? t.accept : t.close}
      onConfirm={gate ? onAccept : onClose}
      closeOnConfirm={false}
      isConfirmDisabled={gate && !both}
      footerStart={gate ? <span role="status">{both ? t.allRead : t.progress(read)}</span> : undefined}
    >
      <Segmented<LegalDoc>
        id={uid}
        label={t.tabs}
        value={doc}
        onChange={setDoc}
        items={[
          { v: 'terms', label: <>{t.terms}{mark('terms')}</> },
          { v: 'privacy', label: <>{t.privacy}{mark('privacy')}</> },
        ]}
      />
      <div
        key={doc}
        ref={box}
        role="tabpanel"
        id={`${uid}-panel`}
        aria-labelledby={`${uid}-tab-${doc}`}
        tabIndex={0}
        data-lenis-prevent
        onScroll={check}
        className="max-h-[46dvh] overflow-y-auto overscroll-contain rounded-xl bg-text/[0.04] px-4 py-3 focus-visible:outline-2 sm:px-5"
      >
        <LegalBody locale={locale} doc={doc} as="h4" />
      </div>
      <p className="text-xs text-text/60">{t.version(TERMS_VERSION)}</p>
    </Modal>
  )
}
