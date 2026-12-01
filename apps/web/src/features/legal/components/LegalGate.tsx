'use client'
import { useState } from 'react'
import type { Locale } from '@/lib/i18n'
import type { LegalDoc } from '../content'
import { LegalDialog } from './LegalDialog'
import { getLegalDict } from '@/lib/i18n/legal/legal'

/**
 * เช็กบ็อกซ์ยอมรับเงื่อนไข
 * - ครั้งแรก: กดช่อง = เปิดโมดัล (ช่องยังว่าง) ติ๊กให้เมื่อกด "ยอมรับ" ในโมดัล
 * - หลังยอมรับแล้วครั้งหนึ่ง: ติ๊ก/เลิกติ๊กได้ตามปกติ ไม่เปิดโมดัลอีก
 */
export function LegalGate({ id, locale, checked, onChange, error }: {
  id: string
  locale: Locale
  checked: boolean
  onChange: (next: boolean) => void
  error?: string
}) {
  const t = getLegalDict(locale)
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(false)
  const [doc, setDoc] = useState<LegalDoc>('terms')
  const errId = `${id}-err`

  const show = (d: LegalDoc) => { setDoc(d); setOpen(true) }
  const link = 'font-semibold underline underline-offset-4'

  return (
    <div>
      <label className="flex min-h-[2.75rem] cursor-pointer items-start gap-3 py-1.5 text-sm">
        <input
          id={id}
          type="checkbox"
          name="terms"
          checked={checked}
          onChange={(e) => (seen ? onChange(e.target.checked) : show('terms'))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[rgb(var(--primary))]"
        />
        <span>
          {t.pre}
          <button type="button" onClick={() => show('terms')} className={link}>{t.termsLink}</button>
          {t.mid}
          <button type="button" onClick={() => show('privacy')} className={link}>{t.privacyLink}</button>
          {t.post}
        </span>
      </label>
      {error && <p id={errId} className="mt-1 text-sm text-danger-text">{error}</p>}

      <LegalDialog
        locale={locale}
        open={open}
        initial={doc}
        onClose={() => setOpen(false)}
        onAccept={() => { setSeen(true); onChange(true); setOpen(false) }}
      />
    </div>
  )
}
