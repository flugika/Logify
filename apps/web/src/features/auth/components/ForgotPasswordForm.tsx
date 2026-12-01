'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { requestPasswordReset } from '@/features/auth/lib/reset'
import { Spinner } from '@/components/ui/Spinner'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import { Field } from './Field'
import { AuthHeading } from './AuthHeading'
import { authHref } from '../lib/auth-href'
import { focusFirstInvalid } from '../lib/focus-invalid'
import { Captcha, captchaEnabled } from './Captcha'

export function ForgotPasswordForm({ locale }: { locale: Locale }) {
    const t = getT(locale)
    const formRef = useRef<HTMLFormElement>(null)
    const doneRef = useRef<HTMLHeadingElement>(null)
    const [email, setEmail] = useState('')
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string>()
    const [sentTo, setSentTo] = useState<string | null>(null)
    const [captcha, setCaptcha] = useState<string | undefined>(undefined)
    const [captchaReset, setCaptchaReset] = useState(0)

    useEffect(() => { if (sentTo) doneRef.current?.focus() }, [sentTo])

    async function submit(e: FormEvent) {
        e.preventDefault()
        if (busy) return
        const clean = email.trim()
        if (!/^\S+@\S+\.\S+$/.test(clean)) {
            setError(clean ? t.auth.emailInvalid : t.auth.required)
            focusFirstInvalid(formRef.current)
            return
        }

        if (captchaEnabled && !captcha) {
            setError(t.auth.required)
            return
        }

        setBusy(true)
        setError(undefined)
        // ทำฝั่ง server: จำกัดอัตราก่อนเรียก Supabase (ดู features/auth/reset.ts)
        const res = await requestPasswordReset(clean, locale, captcha)
        setCaptcha(undefined)
        setCaptchaReset((n) => n + 1)
        setBusy(false)
        if (!res.ok) {
            setError(res.error === 'rate_limited' ? t.auth.tooManyResets : t.auth.genericError)
            return
        }
        // ข้อความเดียวกันไม่ว่ามีบัญชีหรือไม่ (ไม่เปิดเผยว่าอีเมลนี้มีในระบบ)
        setSentTo(clean)
    }

    if (sentTo) {
        const [before, after] = t.auth.resetSent.split('{email}')
        return (
            <section>
                <header className="mb-8">
                    <h1 ref={doneRef} tabIndex={-1} className="font-serif text-3xl font-bold outline-none sm:text-4xl">
                        {t.auth.resetSentTitle}
                    </h1>
                    <p className="mt-2 text-text/75">
                        {before}<strong className="break-all font-semibold text-text">{sentTo}</strong>{after}
                    </p>
                </header>
                <p className="text-center text-sm">
                    <Link href={authHref(locale, '/login')} className="font-semibold underline underline-offset-4">
                        {t.auth.backToLogin}
                    </Link>
                </p>
            </section>
        )
    }

    return (
        <form ref={formRef} onSubmit={submit} noValidate>
            <AuthHeading title={t.auth.forgotTitle} subtitle={t.auth.forgotSubtitle} />
            <div className="space-y-5">
                <Field
                    id="forgot-email" name="email" type="email" autoComplete="email" inputMode="email"
                    label={t.auth.email} value={email} onChange={(e) => setEmail(e.target.value)} error={error}
                />
                <Captcha onToken={setCaptcha} resetSignal={captchaReset} />

                <button type="submit" disabled={busy} aria-busy={busy} className="btn btn-primary h-11 w-full">
                    {busy && <Spinner />}
                    {busy ? t.auth.sendingResetLink : t.auth.sendResetLink}
                </button>
            </div>
            <p className="mt-8 text-center text-sm">
                <Link href={authHref(locale, '/login')} className="font-semibold underline underline-offset-4">
                    {t.auth.backToLogin}
                </Link>
            </p>
        </form>
    )
}