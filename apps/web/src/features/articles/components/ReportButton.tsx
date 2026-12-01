'use client'
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Modal } from '@/components/ui/Modal'
import { reportArticle } from '@/features/articles/lib/actions'

type Topic = { id: number; label: string; description?: string | null }
type Props = {
    articleId: string
    topics: Topic[]
    loggedIn: boolean
    loginHref: string
    labels: {
        report: string; title: string; hint: string; reasonPlaceholder: string
        submit: string; sending: string; cancel: string; done: string; thanks: string; thanksSub: string
        errors: Record<'login' | 'not_found' | 'own' | 'bad_topic' | 'rate_limited' | 'duplicate' | 'error', string>
    }
    trigger: (onClick: () => void) => React.ReactNode
}

/* ไอคอนตามชนิดเหตุผล: ผูกกับ id ใน report_topics (ตามที่ seed ไว้ 1-9)
   id ที่ไม่รู้จักจะใช้ไอคอนธงแทน จึงไม่พังเมื่อแอดมินเพิ่มหัวข้อใหม่ */
const FLAG = ['M5 21V4', 'M5 4h11l-1.5 4L16 12H5']
const TOPIC_ICON: Record<number, string[]> = {
    1: ['M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z', 'M15.5 8.5a5 5 0 0 1 0 7'],                          // สแปม/โฆษณา: megaphone
    2: ['M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z', 'M12 8.5v4', 'M12 15.5h.01'],                    // คุกคาม: bubble + alert
    3: ['M3 3l18 18', 'M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4 9.5 6a14 14 0 0 1-2.6 3.4', 'M6.5 6.9C4.4 8.3 3 10.4 2.5 12c1 2 4.5 6 9.5 6 1.4 0 2.6-.3 3.7-.8', 'M9.9 9.9a3 3 0 0 0 4.2 4.2'], // ไม่เหมาะสม: eye-off
    4: ['M11 9h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z', 'M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1'], // ลอกงาน: copy
    5: ['M9 18V6l10-2v12', 'M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', 'M19 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'],              // เนื้อเพลง: note
    6: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M12 8v4', 'M12 15.5h.01'],                                  // หลอกลวง: shield alert
    7: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 20a8 8 0 0 1 16 0'],                                            // ข้อมูลส่วนตัว: user
    9: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],                                                                  // อื่นๆ: dots
}

const Glyph = ({ d, size = 18, w = 1.8 }: { d: string[]; size?: number; w?: number }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {d.map((p) => <path key={p} d={p} />)}
    </svg>
)

// เส้นติ๊กถูกวาดตัวเองครั้งเดียว (.draw-check อยู่ใน globals.css)
const CheckIcon = () => (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path className="draw-check" pathLength={1} d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
)

export function ReportButton({ articleId, topics, loggedIn, loginHref, labels, trigger }: Props) {
    const [open, setOpen] = useState(false)
    const [topic, setTopic] = useState<number | null>(null)
    const [reason, setReason] = useState('')
    const [err, setErr] = useState<string | null>(null)
    const [sent, setSent] = useState(false)
    const [pending, start] = useTransition()
    const router = useRouter()

    const close = () => {
        setOpen(false)
        setTimeout(() => { setSent(false); setErr(null); setTopic(null); setReason('') }, 200)
    }

    const submit = () => {
        if (topic == null) return
        setErr(null)
        start(async () => {
            const r = await reportArticle(articleId, topic, reason)
            if (r.ok || r.code === 'duplicate') setSent(true) // ซ้ำ = ถือว่ารายงานไปแล้ว ไม่ต้องทำให้ผู้ใช้รู้สึกผิด
            else setErr(labels.errors[r.code])
        })
    }

    return (
        <>
            {trigger(() => (loggedIn ? setOpen(true) : router.push(loginHref)))}

            <Modal
                isOpen={open}
                onClose={close}
                title={sent ? labels.thanks : labels.title}
                description={sent ? labels.thanksSub : labels.hint}
                icon={sent ? <CheckIcon /> : <Glyph d={FLAG} />}
                tone={sent ? 'default' : 'warning'}
                size={sent ? 'sm' : 'lg'}
                align={sent ? 'center' : 'start'}
                hideCancel={sent}
                cancelText={labels.cancel}
                confirmText={sent ? labels.done : labels.submit}
                loadingText={labels.sending}
                isLoading={pending}
                isConfirmDisabled={!sent && topic == null}
                closeOnConfirm={false}
                onConfirm={sent ? close : submit}
            >
                {!sent && (
                    <>
                        <fieldset className="grid gap-2 sm:grid-cols-2">
                            <legend className="sr-only">{labels.title}</legend>
                            {topics.map((t) => {
                                const on = topic === t.id
                                return (
                                    <label
                                        key={t.id}
                                        className={`group/topic relative flex cursor-pointer items-start gap-3 rounded-2xl border px-3.5 py-3 transition-[background-color,border-color,box-shadow] duration-150 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/60 motion-reduce:transition-none sm:[&:last-of-type:nth-of-type(odd)]:col-span-2 ${on
                                                ? 'border-primary bg-primary/[0.08] shadow-[0_0_0_1px_rgb(var(--primary)/.35)]'
                                                : 'border-text/10 hover:border-text/20 hover:bg-text/[0.04]'
                                            }`}
                                    >
                                        {/* radio จริงซ่อนไว้ (คีย์บอร์ด/screen reader ใช้ได้ปกติ) วาดตัวบ่งชี้เองด้านขวา */}
                                        <input
                                            type="radio"
                                            name="report-topic"
                                            className="peer sr-only"
                                            checked={on}
                                            onChange={() => setTopic(t.id)}
                                        />
                                        <span
                                            aria-hidden
                                            className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl transition-colors duration-150 motion-reduce:transition-none ${on ? 'bg-primary text-primary-fg' : 'bg-text/[0.07] text-text/70 group-hover/topic:text-text'
                                                }`}
                                        >
                                            <Glyph d={TOPIC_ICON[t.id] ?? FLAG} size={17} w={t.id === 9 ? 3 : 1.8} />
                                        </span>
                                        <span className="min-w-0 flex-1 pr-5">
                                            <span className="block text-sm font-semibold leading-snug">{t.label}</span>
                                            {t.description && (
                                                <span className="mt-0.5 block line-clamp-2 text-xs leading-snug text-text/60">{t.description}</span>
                                            )}
                                        </span>
                                        <span
                                            aria-hidden
                                            className={`absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full border transition-[background-color,border-color,transform] duration-150 motion-reduce:transition-none ${on ? 'scale-100 border-primary bg-primary text-primary-fg' : 'scale-95 border-text/25 text-transparent'
                                                }`}
                                        >
                                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M5 12.5l4.5 4.5L19 7.5" />
                                            </svg>
                                        </span>
                                    </label>
                                )
                            })}
                        </fieldset>

                        <div className="relative">
                            <textarea
                                name="report-reason"
                                value={reason}
                                onChange={(e) => setReason(e.target.value.slice(0, 200))}
                                maxLength={200}
                                rows={2}
                                autoComplete="off"
                                aria-label={labels.reasonPlaceholder}
                                placeholder={labels.reasonPlaceholder}
                                className="block w-full resize-none rounded-2xl border border-text/10 bg-text/[0.03] px-4 pb-6 pt-3 text-sm outline-none transition-[border-color,box-shadow] placeholder:text-text/45 focus:border-primary focus:shadow-[0_0_0_3px_rgb(var(--primary)/.18)] motion-reduce:transition-none"
                            />
                            <span aria-hidden className="pointer-events-none absolute bottom-2 right-4 text-xs tabular-nums text-text/50">
                                {reason.length}/200
                            </span>
                        </div>

                        {err && <p role="alert" className="text-sm text-[rgb(var(--danger))]">{err}</p>}
                    </>
                )}
            </Modal>
        </>
    )
}