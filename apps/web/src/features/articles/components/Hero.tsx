'use client'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import type { VinylData } from '@/lib/daily'
import { Vinyl } from '../../music/components/Vinyl'
import { COLOR_TOKENS } from '@/lib/palette'

const N = 56
// ค่าคงที่แบบ deterministic (SSR กับ client ตรงกัน)
const BASE = Array.from({ length: N }, (_, i) =>
    Math.round((0.28 + 0.5 * Math.abs(Math.sin(i * 0.55)) * (0.6 + 0.4 * Math.cos(i * 0.21))) * 100) / 100)
const tokOf = (i: number) => COLOR_TOKENS[Math.min(COLOR_TOKENS.length - 1, Math.floor((i * COLOR_TOKENS.length) / N))]
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const canHover = () => window.matchMedia('(hover: hover)').matches

/* ============================================================ */
/* Typewriter: พิมพ์ทีละตัวจากซ้ายไปขวา แล้วลบเร็วกว่าพิมพ์หลายเท่า วนไปเรื่อยๆ   */
/* ตัดตาม "grapheme" ไม่ใช่ตัวอักษร สระ/วรรณยุกต์ไทยจึงไม่ลอยโดดเดี่ยวระหว่างพิมพ์ */
/* ============================================================ */
function useTypewriter(phrases: readonly string[], locale: string, hold = 2200) {
    const [text, setText] = useState('')
    const [typing, setTyping] = useState(true)

    useEffect(() => {
        if (!phrases.length) return
        if (reduced()) {
            let k = 0
            setText(phrases[0]); setTyping(false)
            const id = window.setInterval(() => { k = (k + 1) % phrases.length; setText(phrases[k]) }, 5000)
            return () => clearInterval(id)
        }
        let seg: (s: string) => string[]
        try {
            const sg = new Intl.Segmenter(locale, { granularity: 'grapheme' })
            seg = (s) => Array.from(sg.segment(s), (x) => x.segment)
        } catch {
            seg = (s) => Array.from(s)
        }
        const units = phrases.map(seg)
        let i = 0, n = 0, dir = 1, timer = 0

        const tick = () => {
            const u = units[i]
            if (dir === 1) {
                n++
                setText(u.slice(0, n).join('')); setTyping(true)
                if (n >= u.length) { dir = -1; setTyping(false); timer = window.setTimeout(tick, hold); return }
                timer = window.setTimeout(tick, 50 + Math.random() * 50)
            } else {
                n = Math.max(0, n - 2) // ลบทีละ 2 ตัว ทุก 16ms ≈ เร็วกว่าพิมพ์ ~8 เท่า
                setText(u.slice(0, n).join('')); setTyping(true)
                if (n === 0) { dir = 1; i = (i + 1) % units.length; timer = window.setTimeout(tick, 380); return }
                timer = window.setTimeout(tick, 16)
            }
        }
        timer = window.setTimeout(tick, 500)
        return () => clearTimeout(timer)
    }, [phrases, locale, hold])

    return { text, typing }
}

function Typed({ phrases, locale, hold }: { phrases: readonly string[]; locale: string; hold?: number }) {
    const { text, typing } = useTypewriter(phrases, locale, hold)
    return (
        <>
            <span className="sr-only">{phrases[0]}</span>
            <span aria-hidden="true">
                {text}
                <span className={`caret ${typing ? '' : 'caret-blink'}`} />
            </span>
        </>
    )
}

/* ============================================================ */
/* คลื่นเสียงสีพาเลตต์เว็บ: เมาส์ผ่านแล้วแท่งพุ่ง และสีพื้นหลังทั้งหน้าไหลตามแท่ง   */
/* ============================================================ */
export function Wave({ className = '' }: { className?: string }) {
    const wrap = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const el = wrap.current
        if (!el || !canHover() || reduced()) return
        const bars = Array.from(el.children) as HTMLElement[]
        const root = document.documentElement
        let raf = 0
        let last = -1

        const move = (e: PointerEvent) => {
            cancelAnimationFrame(raf)
            raf = requestAnimationFrame(() => {
                let nearest = 0, best = Infinity
                bars.forEach((b, i) => {
                    const r = b.getBoundingClientRect()
                    const d = Math.abs(e.clientX - (r.left + r.width / 2))
                    if (d < best) { best = d; nearest = i }
                    const boost = Math.exp(-((d / 110) ** 2))
                    b.style.setProperty('--b', String(Math.min(1, BASE[i] + boost * (1 - BASE[i]))))
                })
                if (nearest !== last) {
                    last = nearest
                    root.style.setProperty('--ambient-color', `rgb(var(--c-${tokOf(nearest)}))`)
                    root.style.setProperty('--ambient-color-2', `rgb(var(--c-${tokOf(Math.min(N - 1, nearest + 8))}))`)
                }
            })
        }
        const leave = () => {
            cancelAnimationFrame(raf)
            last = -1
            bars.forEach((b, i) => b.style.setProperty('--b', String(BASE[i])))
            root.style.removeProperty('--ambient-color')
            root.style.removeProperty('--ambient-color-2')
        }
        el.addEventListener('pointermove', move)
        el.addEventListener('pointerleave', leave)
        return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); leave() }
    }, [])

    return (
        <div ref={wrap} aria-hidden="true" className={`flex items-end gap-[3px] sm:gap-1.5 ${className}`}>
            {BASE.map((b, i) => {
                const tk = tokOf(i)
                return (
                    <span
                        key={i}
                        className="wave-bar w-full rounded-full"
                        style={{
                            ['--b' as string]: b,
                            ['--dl' as string]: `${-((i * 83) % 1400)}ms`,
                            ['--d' as string]: `${1100 + ((i * 47) % 7) * 110}ms`,
                            background: `linear-gradient(to top, rgb(var(--c-${tk}) / .35), rgb(var(--c-${tk})))`,
                        } as CSSProperties}
                    />
                )
            })}
        </div>
    )
}

type Cta = { href: string; label: string }

/* ============================================================ */
/* Hero ผู้เยี่ยมชม                                                  */
/* ============================================================ */
export function Hero({ locale, lines, phrases, sub, eyebrow, read, write, vinyl, autoplay }: {
    locale: Locale
    lines: string[]
    phrases: readonly string[]
    sub: string
    eyebrow: string
    read: Cta
    write: Cta
    vinyl: VinylData
    autoplay?: boolean
}) {
    return (
        <section className="grid items-center gap-x-10 gap-y-8 pt-6 sm:pt-10 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0">
                <p className="inline-flex items-center gap-2.5 rounded-full bg-text/[.08] px-4 py-1.5 text-[13px] font-medium text-text/90">
                    <span aria-hidden="true" className="inline-flex h-3 items-end gap-[2px] text-[rgb(var(--accent-text))]">
                        {[0.55, 1, 0.7, 0.9].map((h, i) => (
                            <span key={i} className="eq-bar w-[2.5px] rounded-full bg-current" style={{ height: `${h * 100}%`, animationDelay: `${i * 0.15}s` }} />
                        ))}
                    </span>
                    {eyebrow}
                </p>

                <h1 className="mt-6 font-serif text-[clamp(2.4rem,5.4vw,4.75rem)] font-bold leading-[1.25]">
                    {lines.map((line, i) => (
                        <span key={i} className="block overflow-hidden py-[.06em]">
                            <span
                                className={`line-rise block ${i === lines.length - 1 ? 'text-aurora' : ''}`}
                                style={{ animationDelay: `${i * 140}ms` }}
                            >
                                {line}
                            </span>
                        </span>
                    ))}
                </h1>

                <p className="mt-6 min-h-[3.1em] max-w-[34rem] font-serif text-2xl leading-[1.5] text-text/90 sm:text-3xl">
                    <Typed phrases={phrases} locale={locale} />
                </p>

                <p className="mt-4 max-w-[34rem] text-base leading-[1.8] text-text/75">{sub}</p>

                <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
                    <a href={read.href} className="btn btn-primary group px-8 py-3.5 text-base">
                        {read.label}
                        <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="transition-transform duration-300 group-hover:translate-y-1">
                            <path d="M12 5v14M6 13l6 6 6-6" />
                        </svg>
                    </a>
                    <Link href={write.href} className="text-sm font-medium text-text/85 underline-offset-4 transition-colors hover:text-text hover:underline">
                        {write.label} →
                    </Link>
                </div>
            </div>

            {/* มือถือก็เห็นแผ่นเสียง (ใช้ touch-action: pan-y ไม่ขวางการเลื่อนหน้า) */}
            <Vinyl locale={locale} data={vinyl} autoplay={autoplay} className="mx-auto w-56 sm:w-64 lg:mx-0 lg:w-[24rem] xl:w-[28rem]" />

            <Wave className="h-24 sm:h-32 lg:col-span-2" />
        </section>
    )
}

/* ============================================================ */
/* ผู้ใช้ที่ล็อกอิน: ช่องเริ่มเขียนที่ "พิมพ์คำชวน" ให้เอง แทนปุ่ม 2 ปุ่ม            */
/* ============================================================ */
export function Welcome({ locale, writeHref, draftsHref, vinyl, autoplay }: {
    locale: Locale; writeHref: string; draftsHref: string; vinyl: VinylData; autoplay: boolean;
}) {
    const t = getT(locale).articles
    const [h, setH] = useState<number | null>(null)
    useEffect(() => setH(new Date().getHours()), [])

    const greet =
        h === null ? t.welcomeBack
            : h < 5 ? t.greetNight
                : h < 11 ? t.greetMorning
                    : h < 17 ? t.greetAfternoon
                        : h < 21 ? t.greetEvening
                            : t.greetTonight

    return (
        <section className="-mb-3 grid items-center gap-x-10 gap-y-6 pt-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:pt-4">
            <div className="min-w-0">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <p className="text-sm font-medium text-text/80">{greet}</p>
                    <Link href={draftsHref} className="text-sm text-text/80 underline-offset-4 transition-colors hover:text-text hover:underline">
                        {t.myDrafts} →
                    </Link>
                </div>

                <h1 className="mt-3 font-serif text-3xl font-bold leading-[1.3] sm:text-5xl">
                    <span className="text-aurora">{t.welcomeHeadline}</span>
                </h1>

                <Link
                    href={writeHref}
                    aria-label={t.startWriting}
                    className="group mt-6 flex max-w-xl items-center gap-4 rounded-full bg-text/[.07] py-3.5 pl-6 pr-3.5 ring-1 ring-text/10 transition-[background-color,box-shadow,transform] duration-300 hover:-translate-y-0.5 hover:bg-text/[.11] hover:ring-text/30 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                >
                    <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-text/70">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                    <span className="min-w-0 flex-1 truncate text-base text-text/80">
                        <Typed phrases={t.writePrompts} locale={locale} hold={2800} />
                    </span>
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary text-primary-fg transition-transform duration-300 group-hover:translate-x-1">
                        <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                            <path d="M5 12h14M13 6l6 6-6 6" />
                        </svg>
                    </span>
                </Link>
            </div>

            {/* เล็กกว่าคอลัมน์ซ้ายเล็กน้อย เผื่อบรรทัดคำบรรยายใต้แผ่น ไม่ให้ดันแถวสูงขึ้น */}
            <Vinyl locale={locale} data={vinyl} autoplay={autoplay} className="hidden w-32 sm:block lg:w-40" />
        </section>
    )
}