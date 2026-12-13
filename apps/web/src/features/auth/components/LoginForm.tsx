'use client'
import { useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { Spinner } from '@/components/ui/Spinner'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import { login } from '@/features/auth/lib/auth'
import { Captcha, captchaEnabled } from './Captcha'
import { Field } from './Field'
import { PasswordField } from './PasswordField'
import { AuthHeading } from './AuthHeading'
import { authHref } from '../lib/auth-href'
import { focusFirstInvalid } from '../lib/focus-invalid'

type Errors = { identifier?: string; password?: string; general?: string; captcha?: string; captchaFailed?: string }

export function LoginForm({ locale, next }: { locale: Locale; next?: string }) {
    const t = getT(locale)
    const formRef = useRef<HTMLFormElement>(null)
    const [identifier, setIdentifier] = useState('')
    const [password, setPassword] = useState('')
    const [busy, setBusy] = useState(false)
    const [errors, setErrors] = useState<Errors>({})
    const [captcha, setCaptcha] = useState<string | undefined>(undefined)
    const [captchaReset, setCaptchaReset] = useState(0)
    const inFlight = useRef(false)

    async function submit(e: FormEvent) {
        e.preventDefault()
        if (busy || inFlight.current) return

        // ปุ่มกดได้เสมอ: ตรวจตอน submit แล้วบอกว่าช่องไหนยังขาด
        const missing: Errors = {}
        if (!identifier.trim()) missing.identifier = t.auth.required
        if (!password) missing.password = t.auth.required
        if (missing.identifier || missing.password) {
            setErrors(missing)
            focusFirstInvalid(formRef.current)
            return
        }

        if (captchaEnabled && !captcha) {
            setErrors({ captcha: t.auth.captchaRequired })
            return
        }

        inFlight.current = true
        setBusy(true)
        setErrors({})
        try {
            // ทั้งหมดทำฝั่ง server (ดู features/auth/auth.ts)
            // สำเร็จ: server action redirect() เอง ไม่คืนค่ากลับมาที่นี่
            const res = await login(identifier, password, next, locale, captcha)
            if (res && !res.ok) {
                inFlight.current = false
                setCaptcha(undefined)
                setCaptchaReset((n) => n + 1)
                setBusy(false)
                setErrors(
                    res.error === 'captcha_failed' ? { captchaFailed: t.auth.captchaFailed }
                        : { general: res.error === 'rate_limited' ? t.auth.tooManyAttempts : t.auth.invalidCredentials }
                )
            }
            // คง busy ไว้จนหน้าเปลี่ยน กันกดซ้ำระหว่างรอ redirect
        } catch (err) {
            // redirect() สำเร็จ = ล็อกอินผ่านแล้ว Next กำลังพาไปหน้าถัดไป ไม่ใช่ error
            const digest = (err as { digest?: unknown } | null)?.digest
            if (typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) return
            console.error('[login] action threw', err)
            inFlight.current = false
            setCaptcha(undefined)
            setCaptchaReset((n) => n + 1)
            setBusy(false)
            setErrors({ general: t.auth.genericError })
        }
    }

    return (
        <form ref={formRef} onSubmit={submit} noValidate>
            <AuthHeading title={t.login} subtitle={t.auth.loginSubtitle} />

            <div className="space-y-5">
                <Field
                    id="login-identifier" name="username" type="text" autoComplete="username"
                    label={t.auth.emailOrUsername}
                    value={identifier} onChange={(e) => setIdentifier(e.target.value)}
                    error={errors.identifier} invalid={!!errors.general}
                    describedBy={errors.general ? 'login-error' : undefined}
                />
                <div>
                    <PasswordField
                        id="login-password" name="password" autoComplete="current-password"
                        label={t.auth.password} showLabel={t.auth.showPassword} hideLabel={t.auth.hidePassword}
                        value={password} onChange={(e) => setPassword(e.target.value)}
                        error={errors.password} invalid={!!errors.general}
                        describedBy={errors.general ? 'login-error' : undefined}
                    />
                    <p className="mt-2 text-right text-sm">
                        <Link href={authHref(locale, '/forgot-password')} className="underline underline-offset-4">
                            {t.auth.forgotPassword}
                        </Link>
                    </p>
                </div>

                {errors.general && (
                    <p id="login-error" role="alert" className="text-sm text-danger-text">{errors.general}</p>
                )}

                <Captcha onToken={(token) => {
                    setCaptcha(token)
                    if (token) setErrors((e) => ({ ...e, captcha: undefined }))
                }} resetSignal={captchaReset} />
                {errors.captcha && (
                    <p role="alert" className="text-sm text-danger-text">{errors.captcha}</p>
                )}
                {errors.captchaFailed && (
                    <p role="alert" className="text-sm text-danger-text">{errors.captchaFailed}</p>
                )}

                <button type="submit" disabled={busy} aria-busy={busy} className="btn btn-primary h-11 w-full">
                    {busy && <Spinner />}
                    {busy ? t.auth.loggingIn : t.login}
                </button>
            </div>

            <p className="mt-8 text-center text-sm text-text/80">
                {t.auth.noAccountPrompt}{' '}
                <Link href={authHref(locale, '/signup', next)} className="font-semibold underline underline-offset-4">
                    {t.auth.signUp}
                </Link>
            </p>
        </form>
    )
}