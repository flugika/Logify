'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Spinner } from '@/components/ui/Spinner'
import { createClient } from '@/lib/supabase/client'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import { authHref } from '../lib/auth-href'

const COOLDOWN = 30

/** แผงถาวรหลังสมัคร (แทน toast ที่หายใน 3.5 วิ): บอกว่าส่งไปที่ไหน + ส่งซ้ำได้ */
export function CheckEmailPanel({ locale, email }: { locale: Locale; email: string }) {
    const t = getT(locale)
    const headRef = useRef<HTMLHeadingElement>(null)
    const [wait, setWait] = useState(COOLDOWN)
    const [sending, setSending] = useState(false)
    const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)

    // ย้าย focus มาที่แผงหลังสลับจากฟอร์ม
    useEffect(() => { headRef.current?.focus() }, [])

    useEffect(() => {
        if (wait <= 0) return
        const id = setTimeout(() => setWait((w) => w - 1), 1000)
        return () => clearTimeout(id)
    }, [wait])

    async function resend() {
        if (wait > 0 || sending) return
        setSending(true)
        setStatus(null)
        const { error } = await createClient().auth.resend({ type: 'signup', email })
        setSending(false)
        if (error) {
            setStatus({ ok: false, text: t.auth.resendError })
        } else {
            setStatus({ ok: true, text: t.auth.resendDone })
        }
        setWait(COOLDOWN)
    }

    const [before, after] = t.auth.checkEmailBody.split('{email}')

    return (
        <section>
            <header className="mb-8">
                <h1 ref={headRef} tabIndex={-1} className="font-serif text-3xl font-bold outline-none sm:text-4xl">
                    {t.auth.checkEmailTitle}
                </h1>
                <p className="mt-2 text-text/75">
                    {before}<strong className="break-all font-semibold text-text">{email}</strong>{after}
                </p>
            </header>

            <button type="button" onClick={resend} disabled={wait > 0 || sending} aria-busy={sending}
                className="btn btn-ghost h-11 w-full">
                {sending && <Spinner />}
                {wait > 0 ? t.auth.resendIn.replace('{s}', String(wait)) : t.auth.resendEmail}
            </button>

            <p role="status" className={`mt-3 min-h-5 text-sm ${status?.ok === false ? 'text-danger-text' : 'c-success'}`}>
                {status?.text}
            </p>

            <p className="mt-6 text-center text-sm">
                <Link href={authHref(locale, '/login')} className="font-semibold underline underline-offset-4">
                    {t.auth.backToLogin}
                </Link>
            </p>
        </section>
    )
}
