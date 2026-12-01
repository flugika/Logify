'use client'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { useToast } from '@/components/ui/Toast'
import { Spinner } from '@/components/ui/Spinner'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import { safeNext } from '@/lib/auth/safe-next'
import { PasswordField } from './PasswordField'
import { AuthHeading } from './AuthHeading'
import { authHref } from '../lib/auth-href'
import { focusFirstInvalid } from '../lib/focus-invalid'
import { MIN_PASSWORD, passwordMsgs } from '../lib/password-policy'

type Errors = { password?: string; confirm?: string; general?: string }

/** หน้านี้ต้องมาจากลิงก์ในอีเมล: /auth/callback แลก code เป็น session แล้วมาที่นี่ ถ้าไม่มี session = ลิงก์หมดอายุ */
export function ResetPasswordForm({ locale }: { locale: Locale }) {
    const t = getT(locale)
    const pm = passwordMsgs(locale)
    const { showToast } = useToast()
    const formRef = useRef<HTMLFormElement>(null)
    const [state, setState] = useState<'checking' | 'ready' | 'expired'>('checking')
    const [password, setPassword] = useState('')
    const [confirm, setConfirm] = useState('')
    const [busy, setBusy] = useState(false)
    const [errors, setErrors] = useState<Errors>({})

    useEffect(() => {
        let alive = true
        createClient().auth.getUser().then(({ data }) => {
            if (alive) setState(data.user ? 'ready' : 'expired')
        })
        return () => { alive = false }
    }, [])

    async function submit(e: FormEvent) {
        e.preventDefault()
        if (busy) return
        const bad: Errors = {}
        if (password.length < MIN_PASSWORD) bad.password = password ? pm.tooShort : t.auth.required
        else if (password.length > 72) bad.password = pm.tooShort // bcrypt ตัดที่ 72 ไบต์
        if (confirm !== password) bad.confirm = confirm ? t.auth.passwordMismatch : t.auth.required
        if (bad.password || bad.confirm) {
            setErrors(bad)
            focusFirstInvalid(formRef.current)
            return
        }

        setBusy(true)
        setErrors({})
        const sb = createClient()
        const { error } = await sb.auth.updateUser({ password })
        if (error) {
            setBusy(false)
            if (error.code === 'weak_password') {
                setErrors({ password: pm.tooShort })
                focusFirstInvalid(formRef.current)
            } else {
                console.error('[reset-password]', error)
                setErrors({ general: t.auth.resetFailed })
            }
            return
        }
        // รหัสเปลี่ยนแล้ว: ออกจากระบบอุปกรณ์อื่นทั้งหมด (กันเซสชันเก่าของคนที่เคยเข้าได้)
        await sb.auth.signOut({ scope: 'others' })
        showToast(t.auth.resetSuccess, 'success')
        setTimeout(() => { window.location.href = safeNext(undefined, locale) }, 400)
    }

    if (state === 'checking') {
        return <p role="status" className="flex items-center gap-2 text-text/75"><Spinner /> …</p>
    }

    if (state === 'expired') {
        return (
            <section>
                <AuthHeading title={t.auth.resetExpiredTitle} subtitle={t.auth.resetExpiredBody} />
                <Link href={authHref(locale, '/forgot-password')} className="btn btn-primary h-11 w-full">
                    {t.auth.requestNewLink}
                </Link>
            </section>
        )
    }

    return (
        <form ref={formRef} onSubmit={submit} noValidate>
            <AuthHeading title={t.auth.resetTitle} />
            <div className="space-y-5">
                <PasswordField
                    id="reset-password" name="new-password" autoComplete="new-password"
                    label={t.auth.newPassword} hint={pm.hint}
                    showLabel={t.auth.showPassword} hideLabel={t.auth.hidePassword}
                    value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password}
                />
                <PasswordField
                    id="reset-confirm" name="confirm-password" autoComplete="new-password"
                    label={t.auth.confirmPassword}
                    showLabel={t.auth.showPassword} hideLabel={t.auth.hidePassword}
                    value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm}
                />
                {errors.general && <p role="alert" className="text-sm text-danger-text">{errors.general}</p>}
                <button type="submit" disabled={busy} aria-busy={busy} className="btn btn-primary h-11 w-full">
                    {busy && <Spinner />}
                    {busy ? t.auth.savingPassword : t.auth.savePassword}
                </button>
            </div>
        </form>
    )
}