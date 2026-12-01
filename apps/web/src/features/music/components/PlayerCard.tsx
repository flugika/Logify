'use client'
// วางที่ src/features/music/components/PlayerCard.tsx
// UI ล้วนของเพลเยอร์: ไม่รู้จัก YouTube / ไม่มี state ของ engine
// ต้องใช้คู่กับ CSS ใน globals.css (.wave-seek, .player-in, .player-glow)
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type Ref } from 'react'
import { VolumeControl } from '@/components/preferences/VolumeControl'
import { WAVE_MASK } from '@/features/music/lib/wave-mask'

/* ---------- shared ---------- */

const PATH = {
    play: 'M8 5v14l11-7z',
    pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
    bolt: 'M13 2 4 14h6l-1 8 9-12h-6z',
    close: 'M6 6l12 12M18 6 6 18',
    restart: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5',
} as const

const Icon = ({ d, size = 16, stroke }: { d: string; size?: number; stroke?: boolean }) => (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false"
        fill={stroke ? 'none' : 'currentColor'} stroke={stroke ? 'currentColor' : undefined}
        strokeWidth={stroke ? 2 : undefined} strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
    </svg>
)

const Spinner = ({ size = 18 }: { size?: number }) => (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false"
        className="animate-spin motion-reduce:animate-none" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <circle cx="12" cy="12" r="9" strokeOpacity=".25" />
        <path d="M21 12a9 9 0 0 0-9-9" />
    </svg>
)

const fmt = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000))
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// มือถือหลบ bottom nav (bottom-20) / เดสก์ท็อปชิดมุม
const FLOAT = 'fixed bottom-20 right-4 z-20 lg:bottom-5 lg:right-5'

/** รอก่อนพับวิดีโอ (ms) */
const COLLAPSE_DELAY = 2200

/** ปุ่มใน segmented control: hover = แผ่นสีเติม ไม่ขยับ ไม่มีเงา */
const SEG =
    'inline-flex h-8 items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold text-text/80 ' +
    'transition-[background-color,color,transform] duration-150 ' +
    'hover:bg-text/[.16] hover:text-text active:scale-95 active:bg-text/[.24] ' +
    'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[rgb(var(--accent-text))] ' +
    'disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none motion-reduce:active:scale-100'

/* ---------- PlayerCard ---------- */

export type PlayerLabels = {
    play: string; pause: string; hook: string; close: string; seek: string; volume: string
    fromStart?: string
}

export type PlayerCardProps = {
    hostRef: Ref<HTMLDivElement>
    title: string
    artist?: string
    playing: boolean
    disabled?: boolean
    error?: string
    /** 0–1 อ่านผ่าน rAF ไม่ทำให้ re-render */
    progress: () => number
    /** ความยาวทั้งหมด (ms) */
    duration?: () => number
    onSeek?: (fraction: number) => void
    /** ช่วง hook บนแถบ (0–1) */
    mark?: { from: number; to: number }
    onToggle: () => void
    onHook: () => void
    onFromStart?: () => void
    onClose: () => void
    collapseWhenPaused?: boolean
    floating?: boolean
    labels: PlayerLabels
    footer?: ReactNode
    className?: string
}

const SEEK_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']

export function PlayerCard({
    hostRef, title, artist, playing, disabled, error, progress, duration, onSeek, mark,
    onToggle, onHook, onFromStart, onClose, collapseWhenPaused = false, floating = true, labels, footer, className = '',
}: PlayerCardProps) {
    const wrap = useRef<HTMLDivElement>(null)
    const bar = useRef<HTMLInputElement>(null)
    const cur = useRef<HTMLSpanElement>(null)
    const tot = useRef<HTMLSpanElement>(null)
    const dragging = useRef(false)
    const lastSec = useRef(-1)
    const progressRef = useRef(progress)
    const durationRef = useRef(duration)
    progressRef.current = progress
    durationRef.current = duration

    const busy = !!disabled && !error
    const locked = !!disabled || !!error

    const [expanded, setExpanded] = useState(playing)
    const quickCollapse = useRef(false)
    useEffect(() => {
        if (!collapseWhenPaused || playing || error) { setExpanded(true); return }
        if (quickCollapse.current) { quickCollapse.current = false; setExpanded(false); return }
        const t = setTimeout(() => setExpanded(false), COLLAPSE_DELAY)
        return () => clearTimeout(t)
    }, [playing, error, collapseWhenPaused])
    const showVideo = !collapseWhenPaused || expanded || !!error

    const toggle = () => { if (playing) quickCollapse.current = true; onToggle() }

    const paint = useCallback((p: number) => {
        wrap.current?.style.setProperty('--p', `${p * 100}%`)
        const el = bar.current
        if (el) el.value = String(Math.round(p * 1000))
        const d = durationRef.current?.() ?? 0
        if (cur.current) cur.current.textContent = fmt(p * d)
        if (tot.current) tot.current.textContent = fmt(d)
        const sec = Math.floor((p * d) / 1000)
        if (el && sec !== lastSec.current) {
            lastSec.current = sec
            el.setAttribute('aria-valuetext', d ? `${fmt(p * d)} / ${fmt(d)}` : `${Math.round(p * 100)}%`)
        }
    }, [])

    const sync = useCallback(() => {
        if (dragging.current) return
        paint(Math.min(1, Math.max(0, progressRef.current() || 0)))
    }, [paint])

    useEffect(() => {
        sync()
        if (!playing) return
        let raf = 0
        const loop = () => { sync(); raf = requestAnimationFrame(loop) }
        raf = requestAnimationFrame(loop)
        return () => cancelAnimationFrame(raf)
    }, [playing, disabled, sync])

    const begin = () => { dragging.current = true; if (wrap.current) wrap.current.dataset.drag = '1' }
    const preview = (e: FormEvent<HTMLInputElement>) => {
        const p = Number(e.currentTarget.value) / 1000
        wrap.current?.style.setProperty('--p', `${p * 100}%`)
        const d = durationRef.current?.() ?? 0
        if (cur.current) cur.current.textContent = fmt(p * d)
    }
    const commit = () => {
        if (!dragging.current) return
        dragging.current = false
        if (wrap.current) delete wrap.current.dataset.drag
        if (bar.current) onSeek?.(Number(bar.current.value) / 1000)
        requestAnimationFrame(sync)
    }

    const waveStyle = {
        ['--wave-mask' as string]: WAVE_MASK,
        ...(mark ? { ['--m1' as string]: `${mark.from * 100}%`, ['--m2' as string]: `${mark.to * 100}%` } : null),
    } as CSSProperties

    return (
        <aside
            aria-label={title}
            data-playing={playing}
            onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}
            className={`player-in player-glow ${floating ? FLOAT : 'relative'} w-[min(21rem,calc(100vw-2rem))] z-[100] overflow-hidden rounded-3xl bg-surface/95 shadow-[0_24px_60px_-20px_rgb(0_0_0/.45)] ring-1 ring-text/15 backdrop-blur-xl ${className}`}
        >
            <div
                className="relative grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none"
                style={{ gridTemplateRows: showVideo ? '1fr' : '0fr' }}
            >
                <div className="overflow-hidden">
                    <div className="p-2.5 pb-0">
                        <div className="relative aspect-video w-full overflow-hidden rounded-[14px] bg-black ring-1 ring-black/20">
                            {/* host ห้ามมี child ของ React: YouTube ยัด iframe เอง */}
                            <div ref={hostRef} className="absolute inset-0 [&_iframe]:pointer-events-none [&_iframe]:h-full [&_iframe]:w-full" />
                            <button type="button" tabIndex={-1} aria-hidden="true" disabled={locked} onClick={toggle}
                                className="absolute inset-0 z-[1] cursor-pointer" />
                            {busy && (
                                <div className="pointer-events-none absolute inset-0 z-[2] grid place-items-center text-white/80">
                                    <Spinner size={28} />
                                </div>
                            )}
                            {error && (
                                <p role="alert" className="absolute inset-0 z-[2] grid place-items-center bg-black px-6 text-center text-sm text-white/85">
                                    {error}
                                </p>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            <div className="relative px-4 pb-4 pt-3.5">
                <div className="flex items-start gap-2.5">
                    <span aria-hidden="true" className="mt-[3px] inline-flex h-3.5 shrink-0 items-end gap-[2px] text-[rgb(var(--accent-text))]">
                        {[0.55, 1, 0.7].map((h, i) => (
                            <span key={i} className="eq-bar w-[3px] rounded-full bg-current"
                                style={{ height: `${h * 100}%`, animationDelay: `${i * 0.18}s`, animationPlayState: playing ? 'running' : 'paused' }} />
                        ))}
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="truncate font-serif text-[15px] font-bold leading-snug" title={title}>{title}</p>
                        {artist && <p className="mt-0.5 truncate text-xs text-text/70">{artist}</p>}
                    </div>
                    <button type="button" onClick={onClose} aria-label={labels.close}
                        className="btn btn-ghost btn-icon -mr-2 -mt-1.5 h-9 w-9 shrink-0 border-transparent text-text/70">
                        <Icon d={PATH.close} size={14} stroke />
                    </button>
                </div>

                <div ref={wrap} style={waveStyle} className="wave-seek mt-3.5" data-locked={locked || !onSeek}>
                    <div className="wave-seek__bars" aria-hidden="true" />
                    <div className="wave-seek__fill" aria-hidden="true" />
                    {mark && <div className="wave-seek__hook" aria-hidden="true" />}
                    <div className="wave-seek__head" aria-hidden="true" />
                    <input
                        ref={bar} type="range" min={0} max={1000} step={1} defaultValue={0}
                        aria-label={labels.seek} disabled={locked || !onSeek}
                        onPointerDown={begin}
                        onKeyDown={(e) => { if (SEEK_KEYS.includes(e.key)) begin() }}
                        onInput={preview}
                        onPointerUp={commit} onPointerCancel={commit} onKeyUp={commit} onBlur={commit}
                        className="touch-none"
                    />
                </div>
                {duration && (
                    <div className="mt-1 flex justify-between text-[11px] font-medium tabular-nums text-text/65" aria-hidden="true">
                        <span ref={cur}>0:00</span>
                        <span ref={tot}>0:00</span>
                    </div>
                )}

                {/* ควบคุม: เล่น · [Hook | ต้นเพลง] · เสียง */}
                <div className="mt-3 flex items-center gap-2">
                    <button type="button" onClick={toggle} disabled={locked}
                        aria-label={playing ? labels.pause : labels.play} aria-busy={busy}
                        className="btn btn-primary btn-icon h-11 w-11 shrink-0">
                        {busy ? <Spinner /> : <Icon d={playing ? PATH.pause : PATH.play} size={18} />}
                    </button>

                    <div role="group" className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-text/30 p-0.5">
                        <button type="button" onClick={onHook} disabled={locked} className={`${SEG} px-3`}>
                            <Icon d={PATH.bolt} size={12} />
                            {labels.hook}
                        </button>
                        {onFromStart && (
                            <>
                                <span aria-hidden="true" className="h-4 w-px bg-text/25" />
                                <button type="button" onClick={onFromStart} disabled={locked}
                                    aria-label={labels.fromStart} title={labels.fromStart}
                                    className={`${SEG} w-8`}>
                                    <Icon d={PATH.restart} size={13} stroke />
                                </button>
                            </>
                        )}
                    </div>

                    <div className="ml-auto min-w-0 shrink">
                        <VolumeControl label={labels.volume} />
                    </div>
                </div>

                {footer && <div className="mt-3.5 border-t border-text/10 pt-3">{footer}</div>}
            </div>
        </aside>
    )
}

/* ---------- PlayerPill ---------- */

export function PlayerPill({ title, label, onOpen, floating = true, className = '' }: {
    title: string; label: string; onOpen: () => void; floating?: boolean; className?: string
}) {
    return (
        <button type="button" onClick={onOpen} aria-label={`${label}: ${title}`}
            className={`player-in group ${floating ? FLOAT : 'relative'} flex max-w-[min(17rem,calc(100vw-2rem))] items-center gap-3 rounded-full bg-surface/95 py-1.5 pl-1.5 pr-5 text-left shadow-lg ring-1 ring-text/15 backdrop-blur-xl transition duration-200 hover:-translate-y-0.5 hover:shadow-xl active:scale-[0.97] motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${className}`}>
            <span className="relative h-11 w-11 shrink-0" aria-hidden="true">
                <span className="vinyl-disc absolute inset-0 rounded-full motion-safe:group-hover:[animation:vinyl_3s_linear_infinite]">
                    <span className="vinyl-grooves absolute inset-0 rounded-full" />
                    <span className="vinyl-label absolute inset-[28%] rounded-full" />
                </span>
                <span className="absolute left-1/2 top-1/2 grid h-[18px] w-[18px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[rgb(var(--bg))] text-[rgb(var(--text))]">
                    <Icon d={PATH.play} size={9} />
                </span>
            </span>
            <span className="min-w-0 leading-tight">
                <span className="block text-[11px] font-medium text-text/65">{label}</span>
                <span className="block truncate text-sm font-semibold">{title}</span>
            </span>
        </button>
    )
}