'use client'
import { useEffect, useRef } from 'react'

/**
 * Cloudflare Turnstile (โหลดสคริปต์เอง ไม่ต้องติดตั้ง package)
 * ปิดเองอัตโนมัติถ้าไม่ได้ตั้ง NEXT_PUBLIC_TURNSTILE_SITE_KEY -> ฟอร์มทำงานเหมือนเดิมทุกอย่าง
 * เปิดใช้: ตั้ง env ก่อน deploy แล้วค่อยเปิด CAPTCHA ใน Supabase (Authentication -> Attack Protection)
 */
type Turnstile = {
    render: (el: HTMLElement, opts: Record<string, unknown>) => string
    reset: (id?: string) => void
    remove: (id?: string) => void
}
declare global {
    interface Window { turnstile?: Turnstile; __turnstileLoad?: Promise<void> }
}

const SITE_KEY =
    process.env.NODE_ENV === 'development'
        ? '1x00000000000000000000AA'
        : process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ''
export const captchaEnabled = SITE_KEY.length > 0

function loadScript(): Promise<void> {
    if (window.turnstile) return Promise.resolve()
    if (window.__turnstileLoad) return window.__turnstileLoad
    window.__turnstileLoad = new Promise<void>((resolve, reject) => {
        const s = document.createElement('script')
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        s.async = true
        s.onload = () => resolve()
        s.onerror = () => reject(new Error('turnstile script failed to load'))
        document.head.appendChild(s)
    })
    return window.__turnstileLoad
}

export function Captcha({ onToken, resetSignal }: { onToken: (token: string | undefined) => void; resetSignal: number }) {
    const box = useRef<HTMLDivElement>(null)
    const widget = useRef<string | undefined>(undefined)
    const cb = useRef(onToken)
    cb.current = onToken

    useEffect(() => {
        if (!captchaEnabled) return
        let dead = false
        loadScript()
            .then(() => {
                if (dead || !box.current || !window.turnstile) return
                widget.current = window.turnstile.render(box.current, {
                    sitekey: SITE_KEY,
                    callback: (t: string) => cb.current(t),
                    'expired-callback': () => cb.current(undefined),
                    'error-callback': () => cb.current(undefined),
                })
            })
            .catch(console.error)
        return () => {
            dead = true
            if (widget.current) window.turnstile?.remove(widget.current)
        }
    }, [])

    // token ใช้ได้ครั้งเดียว: ล้มเหลวทุกครั้งต้องขอใหม่
    useEffect(() => {
        if (resetSignal > 0 && widget.current) {
            window.turnstile?.reset(widget.current)
            cb.current(undefined)
        }
    }, [resetSignal])

    if (!captchaEnabled) return null
    return <div ref={box} className="flex justify-center" />
}
