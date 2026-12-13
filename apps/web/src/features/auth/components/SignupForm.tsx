'use client'
import { useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/components/ui/Toast'
import { Spinner } from '@/components/ui/Spinner'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import { safeNext } from '@/lib/auth/safe-next'
import { statusCopy } from '@/lib/feature-status/copy'
import { Field } from './Field'
import { PasswordField } from './PasswordField'
import { AuthHeading } from './AuthHeading'
import { CheckEmailPanel } from './CheckEmailPanel'
import { authHref } from '../lib/auth-href'
import { focusFirstInvalid } from '../lib/focus-invalid'
import { Captcha, captchaEnabled } from './Captcha'
import { MIN_PASSWORD, passwordMsgs } from '../lib/password-policy'
import { LegalGate } from '@/features/legal/components/LegalGate'
import { TERMS_VERSION } from '@/features/legal/content'

type Errors = { penName?: string; email?: string; username?: string; password?: string; terms?: string; general?: string }

// escape ตัวพิเศษของ LIKE เพื่อให้ .ilike ใช้เป็นการเทียบแบบไม่สนตัวพิมพ์ตรงตัว
const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&')

export function SignupForm({ locale, next }: { locale: Locale; next?: string }) {
    const t = getT(locale)
    const { showToast } = useToast()
    const formRef = useRef<HTMLFormElement>(null)
    const [penName, setPenName] = useState('')
    const [email, setEmail] = useState('')
    const [username, setUsername] = useState('')
    const [password, setPassword] = useState('')
    const [terms, setTerms] = useState(false)
    const [busy, setBusy] = useState(false)
    const [errors, setErrors] = useState<Errors>({})
    const [sentTo, setSentTo] = useState<string | null>(null)
    const [captcha, setCaptcha] = useState<string | undefined>(undefined)
    const [captchaReset, setCaptchaReset] = useState(0)
    const pm = passwordMsgs(locale)

    const dest = safeNext(next, locale)

    function fail(e: Errors) {
        setBusy(false)
        setErrors(e)
        focusFirstInvalid(formRef.current)
    }

    async function submit(ev: FormEvent) {
        ev.preventDefault()
        if (busy) return

        const cleanEmail = email.trim()
        const cleanUsername = username.trim().toLowerCase()
        const cleanPenName = penName.trim() || cleanUsername

        // ตรวจฝั่ง client ทั้งหมดก่อน แล้วรายงานทุกช่องที่ผิดพร้อมกัน (เรียงตามลำดับช่องบนจอ)
        const bad: Errors = {}
        if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) bad.email = cleanEmail ? t.auth.emailInvalid : t.auth.required
        if (!/^[a-z0-9_]{3,20}$/.test(cleanUsername)) bad.username = t.auth.usernameFormatError
        if (password.length < MIN_PASSWORD) bad.password = password ? pm.tooShort : t.auth.required
        if (!terms) bad.terms = t.auth.termsRequired
        if (captchaEnabled && !captcha) bad.general = t.auth.required
        if (Object.keys(bad).length) return fail(bad)

        setBusy(true)
        setErrors({})
        const sb = createClient()

        const { data: isAvailable, error: checkErr } = await sb.rpc('is_username_available', { p_username: cleanUsername })
        if (checkErr || !isAvailable) return fail({ username: t.auth.usernameTakenError })

        // ไม่สนตัวพิมพ์ให้ตรงกับข้อกำหนด unique (DB constraint ยังเป็นด่านจริง)
        const { data: existingPen } = await sb
            .from('users').select('id').ilike('pen_name', escapeLike(cleanPenName)).maybeSingle()
        if (existingPen) return fail({ penName: t.auth.penNameTakenError })

        // token ของ CAPTCHA ใช้ได้ครั้งเดียว: ล้มเหลวทุกครั้งต้องขอใหม่
        const failC = (e: Errors) => { setCaptcha(undefined); setCaptchaReset((n) => n + 1); return fail(e) }

        const { data, error: signUpErr } = await sb.auth.signUp({
            email: cleanEmail,
            password,
            options: {
                // ลิงก์ยืนยันอีเมลต้องผ่าน /auth/callback เพื่อแลก code เป็น session (ต้องอยู่ใน Redirect URLs ของ Supabase)
                emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(dest)}`,
                captchaToken: captcha,
                data: { username: cleanUsername, pen_name: cleanPenName, terms_version: TERMS_VERSION },
            },
        })

        if (signUpErr) {
            // ไม่เดาจากข้อความ (เช่น "email rate limit" ไม่ใช่ "อีเมลซ้ำ") และไม่แสดงข้อความดิบจากระบบ
            switch (signUpErr.code) {
                case 'user_already_exists':
                case 'email_exists': return failC({ email: t.auth.emailTakenError })
                case 'weak_password': return failC({ password: pm.tooShort })
                case 'over_email_send_rate_limit':
                case 'over_request_rate_limit': return failC({ general: t.auth.tooManyAttempts })
                // trigger auth.signup (feature_status) ปิดอยู่: GoTrue คืน "Database error saving new user"
                case 'unexpected_failure': return failC({ general: statusCopy(locale).error })
                default:
                    console.error('[signup]', signUpErr)
                    return failC({ general: t.auth.genericError })
            }
        }

        if (!data.session) {
            // ต้องยืนยันอีเมลก่อน: แสดงแผงถาวรแทน toast
            setBusy(false)
            setSentTo(cleanEmail)
            return
        }

        showToast(t.auth.signUpSuccess, 'success')
        setTimeout(() => { window.location.href = dest }, 400)
    }

    if (sentTo) return <CheckEmailPanel locale={locale} email={sentTo} />

    return (
        <form ref={formRef} onSubmit={submit} noValidate>
            <AuthHeading title={t.auth.signUp} subtitle={t.auth.signUpSubtitle} />

            <div className="space-y-5">
                {/* นามปากกาขึ้นก่อน: การสมัครคือการเริ่มเป็นนักเขียน */}
                <Field
                    id="signup-penname" name="pen_name" type="text" autoComplete="nickname" maxLength={40}
                    label={t.auth.setPenName} hint={t.auth.penNameHint}
                    value={penName} onChange={(e) => setPenName(e.target.value)} error={errors.penName}
                />
                <Field
                    id="signup-email" name="email" type="email" autoComplete="email" inputMode="email"
                    label={t.auth.email}
                    value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email}
                />
                <Field
                    id="signup-username" name="username" type="text" autoComplete="username" maxLength={20}
                    label={t.auth.username} hint={t.auth.usernameHint}
                    value={username} onChange={(e) => setUsername(e.target.value)} error={errors.username}
                />
                <PasswordField
                    id="signup-password" name="new-password" autoComplete="new-password"
                    label={t.auth.password} hint={pm.hint}
                    showLabel={t.auth.showPassword} hideLabel={t.auth.hidePassword}
                    value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password}
                />

                <LegalGate id="signup-terms" locale={locale} checked={terms} onChange={setTerms} error={errors.terms} />

                <Captcha onToken={setCaptcha} resetSignal={captchaReset} />

                {errors.general && <p role="alert" className="text-sm text-danger-text">{errors.general}</p>}

                <button type="submit" disabled={busy} aria-busy={busy} className="btn btn-primary h-11 w-full">
                    {busy && <Spinner />}
                    {busy ? t.auth.signingUp : t.auth.signUp}
                </button>
            </div>

            <p className="mt-8 text-center text-sm text-text/80">
                {t.auth.hasAccountPrompt}{' '}
                <Link href={authHref(locale, '/login', next)} className="font-semibold underline underline-offset-4">
                    {t.login}
                </Link>
            </p>
        </form>
    )
}
