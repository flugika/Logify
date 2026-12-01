'use client'
import { useEffect, useId, useMemo, useState, type CSSProperties } from 'react'
import { Modal } from '@/components/ui/Modal'
import { getArticleInsights, type ArticleStats, type Insights } from '@/features/articles/lib/view-stats'
import type { ShareStats as Shares } from '@/features/articles/lib/share/share-actions'
import type { ShareStatsT } from '@/lib/i18n/articles/share-stats'

const KEYS = ['link', 'card_share', 'download'] as const
type Tab = 'views' | 'shares'
type Fmt = { nf: Intl.NumberFormat; date: Intl.DateTimeFormat }

/* ---------- ตัวช่วย ---------- */
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

function useCountUp(target: number, run: boolean, ms = 900) {
    const [v, setV] = useState(0)
    useEffect(() => {
        if (!run) { setV(0); return }
        if (reduced()) { setV(target); return }
        let raf = 0
        const t0 = performance.now()
        const tick = (now: number) => {
            const p = Math.min(1, (now - t0) / ms)
            setV(Math.round(target * (1 - Math.pow(1 - p, 3))))
            if (p < 1) raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
        return () => cancelAnimationFrame(raf)
    }, [target, run, ms])
    return v
}

/** เส้นโค้งนุ่มแบบ monotone cubic: ไม่พุ่งเลยค่าจริง (0 กับ 0 ต่อกันเป็นเส้นตรง ไม่หักลง) */
function smooth(pts: [number, number][]) {
    const n = pts.length
    if (n < 2) return ''
    const dx: number[] = [], m: number[] = []
    for (let i = 0; i < n - 1; i++) {
        dx[i] = pts[i + 1][0] - pts[i][0]
        m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]
    }
    const t: number[] = new Array(n)
    t[0] = m[0]
    t[n - 1] = m[n - 2]
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2
    for (let i = 0; i < n - 1; i++) {
        if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue }
        const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b
        if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i] }
    }
    let d = `M${pts[0][0]},${pts[0][1]}`
    for (let i = 0; i < n - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = dx[i] / 3
        d += ` C${x0 + h},${y0 + t[i] * h} ${x1 - h},${y1 - t[i + 1] * h} ${x1},${y1}`
    }
    return d
}

/* ---------- กราฟเส้น ---------- */
function Trend({ days, values, label, f, todayLabel }: { days: string[]; values: number[]; label: string; f: Fmt; todayLabel: string }) {
    const gid = useId().replace(/:/g, '')
    const W = 400, H = 120, P = 12
    const n = values.length
    const max = Math.max(1, ...values)
    const [hover, setHover] = useState<number | null>(null)
    const pts = useMemo(
        () => values.map((v, i) => [(i / Math.max(1, n - 1)) * W, H - P - (v / max) * (H - P * 2)] as [number, number]),
        [values, n, max],
    )
    const line = smooth(pts)
    const active = hover ?? n - 1
    const [ax, ay] = pts[active] ?? [0, 0]
    const isToday = active === n - 1

    const at = (e: React.PointerEvent<HTMLDivElement>) => {
        const r = e.currentTarget.getBoundingClientRect()
        setHover(Math.min(n - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * (n - 1)))))
    }

    return (
        <div>
            <div
                role="img"
                aria-label={`${label}: ${values.map((v, i) => `${f.date.format(new Date(days[i]))} ${v}`).join(', ')}`}
                className="relative select-none touch-pan-y"
                onPointerMove={at}
                onPointerDown={at}
                onPointerLeave={() => setHover(null)}
            >
                <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" aria-hidden>
                    <defs>
                        <linearGradient id={`${gid}s`} x1="0" x2="1">
                            <stop offset="0" stopColor="rgb(var(--sm))" />
                            <stop offset="1" stopColor="rgb(var(--sm2))" />
                        </linearGradient>
                        <linearGradient id={`${gid}a`} x1="0" x2="0" y1="0" y2="1">
                            <stop offset="0" stopColor="rgb(var(--sm))" stopOpacity=".38" />
                            <stop offset="1" stopColor="rgb(var(--sm2))" stopOpacity="0" />
                        </linearGradient>
                    </defs>
                    {[0.25, 0.5, 0.75].map((g) => (
                        <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} stroke="rgb(var(--text) / .08)" strokeDasharray="3 5" />
                    ))}
                    <path className="st-area" d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#${gid}a)`} />
                    <path className="st-line" pathLength={1} d={line} fill="none" stroke={`url(#${gid}s)`} strokeWidth="2.5" strokeLinecap="round" />
                    {hover !== null && <line x1={ax} x2={ax} y1="0" y2={H} stroke="rgb(var(--text) / .22)" />}
                    {isToday && hover === null && <circle className="st-pulse" cx={ax} cy={ay} r="6" fill="rgb(var(--sm))" />}
                    <circle cx={ax} cy={ay} r="4.5" fill="rgb(var(--sm))" stroke="rgb(var(--surface))" strokeWidth="2.5" />
                </svg>
                <div
                    aria-hidden
                    className="pointer-events-none absolute top-0 -translate-x-1/2 -translate-y-[calc(100%+4px)] whitespace-nowrap rounded-full bg-primary px-2.5 py-1 text-xs font-semibold tabular-nums text-primary-fg shadow-lg"
                    style={{ left: `clamp(2.75rem, ${(ax / W) * 100}%, calc(100% - 2.75rem))`, top: `${(ay / H) * 100}%` }}
                >
                    {isToday && hover === null ? todayLabel : f.date.format(new Date(days[active]))} · {f.nf.format(values[active])}
                </div>
            </div>
            <div className="mt-2 flex justify-between text-[10px] tabular-nums text-text/60">
                <span>{days[0] ? f.date.format(new Date(days[0])) : ''}</span>
                <span>{days[n - 1] ? f.date.format(new Date(days[n - 1])) : ''}</span>
            </div>
        </div>
    )
}

/* ---------- วงแหวนอัตราอ่านจบ ---------- */
function Ring({ pct, run, label }: { pct: number; run: boolean; label: string }) {
    const gid = useId().replace(/:/g, '')
    const R = 34, C = 2 * Math.PI * R
    const [on, setOn] = useState(false)
    useEffect(() => {
        const raf = requestAnimationFrame(() => setOn(run))
        return () => cancelAnimationFrame(raf)
    }, [run])
    return (
        <div className="flex shrink-0 flex-col items-center gap-2" role="img" aria-label={`${label} ${pct}%`}>
            <div className="relative h-20 w-20">
                <svg viewBox="0 0 88 88" className="h-full w-full -rotate-90" aria-hidden>
                    <defs>
                        <linearGradient id={gid} x1="0" x2="1" y1="0" y2="1">
                            <stop offset="0" stopColor="rgb(var(--sm))" />
                            <stop offset="1" stopColor="rgb(var(--sm2))" />
                        </linearGradient>
                    </defs>
                    <circle cx="44" cy="44" r={R} fill="none" stroke="rgb(var(--text) / .1)" strokeWidth="8" />
                    <circle
                        cx="44" cy="44" r={R} fill="none" stroke={`url(#${gid})`} strokeWidth="8" strokeLinecap="round"
                        strokeDasharray={C} strokeDashoffset={on ? C * (1 - Math.max(pct, pct > 0 ? 3 : 0) / 100) : C}
                        className="transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none"
                    />
                </svg>
                <div aria-hidden className="absolute inset-0 grid place-items-center">
                    <span className="font-serif text-xl font-bold leading-none tabular-nums">
                        {pct}<span className="text-xs font-semibold text-text/70">%</span>
                    </span>
                </div>
            </div>
            <span aria-hidden className="max-w-[6rem] text-center text-[11px] leading-tight text-text/75">{label}</span>
        </div>
    )
}

const Arrow = ({ up }: { up: boolean }) => (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={up ? 'M12 19V5M5 12l7-7 7 7' : 'M12 5v14M5 12l7 7 7-7'} />
    </svg>
)

const Tile = ({ n, label, sub, bar }: { n: string | number; label: string; sub?: string; bar?: number }) => (
    <div className="relative overflow-hidden rounded-2xl bg-text/[0.06] px-4 py-3.5 ring-1 ring-text/[0.07]">
        <div className="font-serif text-2xl font-bold tabular-nums leading-none">{n}</div>
        <div className="mt-1.5 text-xs text-text/75">{label}</div>
        {sub && <div className="mt-0.5 text-[11px] tabular-nums text-text/60">{sub}</div>}
        {bar !== undefined && (
            <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-text/[0.06]">
                <span className="block h-full rounded-r-full" style={{ width: `${bar}%`, background: 'linear-gradient(90deg, rgb(var(--sm)), rgb(var(--sm2)))' }} />
            </span>
        )}
    </div>
)

const Empty = ({ text }: { text: string }) => <p className="py-8 text-center text-sm leading-relaxed text-text/75">{text}</p>

/* ---------- แท็บเข้าชม ---------- */
function ViewsPanel({ v, t, f, run }: { v: ArticleStats; t: ShareStatsT; f: Fmt; run: boolean }) {
    const days = v.days.map((d) => d.day)
    const values = v.days.map((d) => d.views)
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
    const wk = sum(values.slice(-7)), prev = sum(values.slice(0, 7))
    const delta = prev > 0 ? Math.round(((wk - prev) / prev) * 100) : null
    const rate = v.totals.views ? Math.round((v.totals.reads / v.totals.views) * 100) : 0
    const count = useCountUp(v.totals.views, run)
    const max = Math.max(...values)
    const peak = max > 0 ? values.indexOf(max) : -1
    const s = Math.round(v.totals.avg_dwell_ms / 1000)
    const time = s < 60 ? `${s} ${t.sec}` : `${(s / 60).toFixed(1)} ${t.min}`

    if (v.totals.views === 0) return <Empty text={t.emptyViews} />
    return (
        <div className="space-y-5">
            <div
                className="flex items-center justify-between gap-4 rounded-3xl p-5 ring-1 ring-text/10"
                style={{ background: 'linear-gradient(135deg, rgb(var(--sm) / .24), rgb(var(--sm2) / .08) 62%, transparent)' }}
            >
                <div className="min-w-0">
                    <div className="font-serif text-6xl font-bold leading-none tabular-nums" aria-label={String(v.totals.views)}>{f.nf.format(count)}</div>
                    <div className="mt-2 text-sm text-text/80">{t.viewsLabel}</div>
                    {delta !== null && delta !== 0 && (
                        <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-text/10 px-2.5 py-1 text-xs font-semibold tabular-nums"
                            style={{ color: `rgb(var(${delta > 0 ? '--c-teal' : '--c-wine'}))` }}>
                            <Arrow up={delta > 0} />{t.vsPrev(delta)}
                        </span>
                    )}
                </div>
                <Ring pct={rate} run={run} label={t.finishRate} />
            </div>

            <div className="grid grid-cols-3 gap-2">
                <Tile n={f.nf.format(v.totals.people)} label={t.visitors} />
                <Tile n={f.nf.format(v.totals.reads)} label={t.finished} />
                <Tile n={time} label={t.avgTime} />
            </div>

            <div className="rounded-3xl bg-text/[0.04] px-4 pb-3 pt-10 ring-1 ring-text/[0.07]">
                <Trend days={days} values={values} label={t.chartViews} f={f} todayLabel={t.today} />
                {peak >= 0 && (
                    <p className="mt-3 border-t border-text/10 pt-3 text-xs text-text/75">
                        {t.peak}: <b className="font-semibold text-text">{f.date.format(new Date(days[peak]))}</b> · {f.nf.format(max)}
                    </p>
                )}
            </div>
            <p className="text-xs leading-relaxed text-text/60">{t.noteViews}</p>
        </div>
    )
}

/* ---------- แท็บแชร์ ---------- */
function SharesPanel({ s, t, f }: { s: Shares; t: ShareStatsT; f: Fmt }) {
    const total = KEYS.reduce((n, k) => n + (s.totals[k]?.events ?? 0), 0)
    const values = s.days.map((d) => d.link + d.card_share + d.download)
    if (total === 0) return <Empty text={t.empty} />
    return (
        <div className="space-y-5">
            <div className="grid grid-cols-3 gap-2">
                {KEYS.map((k) => {
                    const ev = s.totals[k]?.events ?? 0
                    return <Tile key={k} n={f.nf.format(ev)} label={t[k]} sub={`${s.totals[k]?.people ?? 0} ${t.people}`} bar={(ev / total) * 100} />
                })}
            </div>
            <div className="rounded-3xl bg-text/[0.04] px-4 pb-3 pt-10 ring-1 ring-text/[0.07]">
                <Trend days={s.days.map((d) => d.day)} values={values} label={t.chartShares} f={f} todayLabel={t.today} />
                <p className="mt-3 border-t border-text/10 pt-3 text-xs text-text/75">{t.total} <b className="font-semibold text-text">{total}</b> {t.events}</p>
            </div>
            <p className="text-xs leading-relaxed text-text/60">{t.note}</p>
        </div>
    )
}

/* ---------- โมดัล ---------- */
/** สถิติบทความ (เห็นเฉพาะผู้เขียน — DB ตรวจสิทธิ์): เข้าชม + แชร์ ดึงมาในคำขอเดียว */
export function ShareStats({ open, onClose, articleId, t, locale }: { open: boolean; onClose: () => void; articleId: string; t: ShareStatsT; locale: string }) {
    const [tab, setTab] = useState<Tab>('views')
    const [data, setData] = useState<Insights | null | undefined>(undefined) // undefined = กำลังโหลด, null = ไม่สำเร็จ

    useEffect(() => {
        if (!open) return
        let live = true
        setData(undefined)
        getArticleInsights(articleId).then((d) => { if (live) setData(d) }).catch(() => { if (live) setData(null) })
        return () => { live = false }
    }, [open, articleId])

    // โมดัลถูก portal ออกนอก <article> จึงอ่านสีอารมณ์ของเรื่องมาส่งต่อเอง
    const tint = useMemo<CSSProperties>(() => {
        if (!open || typeof document === 'undefined') return {}
        const cs = document.querySelector('article') ? getComputedStyle(document.querySelector('article')!) : null
        return {
            ['--sm' as string]: cs?.getPropertyValue('--mood-rgb').trim() || 'var(--c-accent)',
            ['--sm2' as string]: cs?.getPropertyValue('--mood-rgb-2').trim() || 'var(--c-plum)',
        }
    }, [open])

    const tag = locale === 'th' ? 'th-TH' : 'en-US'
    const f: Fmt = useMemo(() => ({
        nf: new Intl.NumberFormat(tag),
        date: new Intl.DateTimeFormat(tag, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    }), [tag])

    return (
        <Modal isOpen={open} onClose={onClose} size="md" title={t.title} hideCancel closeLabel={t.close} style={tint}>
            <div role="tablist" className="relative grid grid-cols-2 rounded-full bg-text/[0.06] p-1">
                <span
                    aria-hidden
                    className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-surface shadow-sm ring-1 ring-text/10 transition-transform duration-300 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${tab === 'shares' ? 'translate-x-full' : ''}`}
                />
                {(['views', 'shares'] as const).map((k) => (
                    <button
                        key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                        className={`relative z-10 h-9 touch-manipulation rounded-full text-sm font-semibold transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${tab === k ? 'text-text' : 'text-text/65 hover:text-text'}`}
                    >
                        {k === 'views' ? t.tabViews : t.tabShares}
                    </button>
                ))}
            </div>

            {data === undefined && <p className="py-10 text-center text-sm text-text/70" role="status">{t.loading}</p>}
            {data === null && <p className="py-10 text-center text-sm text-[rgb(var(--danger-text))]" role="alert">{t.error}</p>}
            {data && tab === 'views' && (data.views ? <ViewsPanel key="v" v={data.views} t={t} f={f} run={open} /> : <Empty text={t.error} />)}
            {data && tab === 'shares' && (data.shares ? <SharesPanel key="s" s={data.shares} t={t} f={f} /> : <Empty text={t.error} />)}
        </Modal>
    )
}