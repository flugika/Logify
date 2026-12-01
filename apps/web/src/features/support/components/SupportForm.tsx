'use client'
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { Spinner } from '@/components/ui/Spinner'
import { useToast } from '@/components/ui/Toast'
import { Tooltip } from '@/components/ui/Tooltip'
import { Field } from '@/features/auth/components/Field'
import { focusFirstInvalid } from '@/features/auth/lib/focus-invalid'
import type { Locale } from '@/lib/i18n'
import { getSupportDict } from '@/lib/i18n/support/support'
import { submitSupport } from '../lib/actions'
import { SUPPORT_KINDS, type SupportKind } from '../types'

const KIND_ICON: Record<SupportKind, string[]> = {
  bug: ['M9 9h6v7a3 3 0 0 1-6 0V9z', 'M12 5v4', 'M9 5 7.5 3', 'M15 5l1.5-2', 'M4 13h5', 'M15 13h5', 'M5 19l3-2', 'M19 19l-3-2'],
  feedback: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z'],
  question: ['M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z', 'M9.8 10a2.3 2.3 0 1 1 3.4 2c-.7.4-1.2.9-1.2 1.7', 'M12 16.5h.01'],
  billing: ['M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M3 10h18', 'M7 15h3'],
}

const Glyph = ({ d, size = 20 }: { d: string[]; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d.map((p) => <path key={p} d={p} />)}
  </svg>
)

type Errors = { subject?: string; body?: string; general?: string }

export function SupportForm({ locale, initialKind, userEmail }: {
  locale: Locale
  initialKind: SupportKind
  /** อีเมลของบัญชีที่ล็อกอิน (null = ผู้เยี่ยมชม) */
  userEmail: string | null
}) {
  const t = getSupportDict(locale)
  const { showToast } = useToast()

  const [kind, setKind] = useState<SupportKind>(initialKind)
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [attach, setAttach] = useState(initialKind === 'bug')
  const [attachTouched, setAttachTouched] = useState(false)
  const [website, setWebsite] = useState('')
  const [errors, setErrors] = useState<Errors>({})
  const [ref, setRef] = useState<string | null>(null)
  const [pending, start] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)
  const doneRef = useRef<HTMLHeadingElement>(null)

  const dirty = !ref && (subject.trim() !== '' || body.trim() !== '')

  // กันปิดแท็บโดยไม่ตั้งใจตอนพิมพ์ค้างไว้
  useEffect(() => {
    if (!dirty) return
    const on = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', on)
    return () => window.removeEventListener('beforeunload', on)
  }, [dirty])

  useEffect(() => { if (ref) doneRef.current?.focus() }, [ref])

  const pickKind = (k: SupportKind) => {
    setKind(k)
    if (!attachTouched) setAttach(k === 'bug') // บั๊กแนบให้เป็นค่าเริ่มต้น เรื่องอื่นไม่แนบ จนกว่าผู้ใช้จะเลือกเอง
  }

  const submit = (ev: FormEvent) => {
    ev.preventDefault()
    if (pending) return
    const s = subject.trim(), b = body.trim()

    const bad: Errors = {}
    if (s.length < 3) bad.subject = s ? t.subjectShort : t.required
    if (b.length < 10) bad.body = b ? t.bodyShort : t.required
    if (Object.keys(bad).length) {
      setErrors(bad)
      focusFirstInvalid(formRef.current)
      return
    }
    setErrors({})

    start(async () => {
      let from = ''
      try {
        const r = document.referrer ? new URL(document.referrer) : null
        if (r && r.origin === window.location.origin) from = r.pathname
      } catch { /* ไม่มี referrer ก็ไม่เป็นไร */ }

      const r = await submitSupport({
        kind, subject: s, body: b, locale, attach, website,
        context: attach ? {
          from,
          viewport: `${window.innerWidth}x${window.innerHeight}`,
          theme: document.documentElement.getAttribute('data-theme') ?? 'system',
        } : undefined,
      })
      if (r.ok) { setRef(r.ref); return }
      setErrors({ general: t.errors[r.code] })
    })
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(ref ?? ''); showToast(t.refCopied, 'success') }
    catch { showToast(t.copyFailed, 'error') }
  }

  const again = () => { setRef(null); setSubject(''); setBody(''); setErrors({}) }

  if (ref) {
    return (
      <div className="sp-done">
        <span className="sp-done-ico">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path className="draw-check" pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <h2 ref={doneRef} tabIndex={-1} className="font-serif text-2xl font-bold outline-none">{t.doneTitle}</h2>
        <p className="max-w-[26rem] text-sm leading-7 text-text/80">{t.doneBody}</p>
        <div className="sp-ref">
          <span className="text-xs text-text/70">{t.refLabel}</span>
          <output className="font-semibold tabular-nums tracking-wide">{ref}</output>
          <Tooltip content={t.copyRef} describe={false}>
            <button type="button" onClick={copy} aria-label={t.copyRef} className="sp-ref-btn">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" />
              </svg>
            </button>
          </Tooltip>
        </div>
        <button type="button" onClick={again} className="btn btn-ghost">{t.another}</button>
      </div>
    )
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-6">
      <fieldset className="min-w-0 border-0 p-0">
        <legend className="mb-2.5 text-sm font-medium">{t.kindLegend}</legend>
        <div className="sp-kinds">
          {SUPPORT_KINDS.map((k) => (
            <label key={k} className="sp-kind">
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => pickKind(k)} className="sr-only" />
              <span className="sp-kind-ico"><Glyph d={KIND_ICON[k]} /></span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-snug">{t.kinds[k].title}</span>
                <span className="block text-xs leading-snug text-text/70">{t.kinds[k].desc}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Field
        id="support-subject" name="subject" type="text" maxLength={120} autoComplete="off"
        label={t.subject} hint={t.subjectHint}
        value={subject} onChange={(e) => setSubject(e.target.value)} error={errors.subject}
      />

      <div>
        <label htmlFor="support-body" className="block text-sm font-medium">{t.bodyLabel}</label>
        <div className="relative mt-1">
          <textarea
            id="support-body" name="body" rows={7} maxLength={4000} autoComplete="off"
            value={body} onChange={(e) => setBody(e.target.value)}
            placeholder={t.bodyPh[kind]}
            aria-invalid={errors.body ? true : undefined}
            aria-describedby={errors.body ? 'support-body-err' : undefined}
            className={`block w-full resize-y rounded-md border bg-surface px-3 py-2.5 pb-7 leading-7 placeholder:text-text/45 ${errors.body ? 'border-danger' : 'border-text/50'}`}
          />
          <span aria-hidden className="pointer-events-none absolute bottom-2 right-3 text-xs tabular-nums text-text/60">{body.length}/4000</span>
        </div>
        {errors.body && <p id="support-body-err" className="mt-1 text-sm text-danger-text">{errors.body}</p>}
      </div>

      {userEmail && <p className="text-sm text-text/75">{t.replyTo(userEmail)}</p>}

      <label className="sp-check">
        <input
          type="checkbox" checked={attach}
          onChange={(e) => { setAttach(e.target.checked); setAttachTouched(true) }}
          className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--primary))]"
        />
        <span>
          <span className="block text-sm font-medium">{t.attach}</span>
          <span className="block text-xs leading-relaxed text-text/70">{t.attachDesc}</span>
        </span>
      </label>

      {/* honeypot: ซ่อนจากคนจริงและโปรแกรมอ่านจอ */}
      <div className="sp-hp" aria-hidden="true">
        <label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
      </div>

      {errors.general && <p role="alert" className="text-sm text-danger-text">{errors.general}</p>}

      <div className="space-y-3">
        <button type="submit" disabled={pending} aria-busy={pending} className="btn btn-primary h-11 w-full">
          {pending && <Spinner />}
          {pending ? t.sending : t.send}
        </button>
        <p className="text-center text-xs leading-relaxed text-text/70">{t.privacyNote}</p>
      </div>
    </form>
  )
}