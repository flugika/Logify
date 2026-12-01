'use client'
// วางที่ src/features/articles/components/Vinyl.tsx
import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import type { Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { useVolume } from '@/components/preferences/use-volume'
import { useVinylPlayer } from '@/features/music/lib/use-vinyl-player'
import { PlayerCard } from '@/features/music/components/PlayerCard'
import { AutoplayToggle } from '@/components/preferences/AutoplayToggle'
import { thaiDay, type VinylData } from '@/lib/daily'
import { COLOR_TOKENS } from '@/lib/palette'

const GLYPHS = ['♪', '♫', '♩', '♬', '✧', '✦', '♪', '♡']
const NOMINAL = 200
const MAX_PARTS = 80 // เพดานตอนแผ่นใหญ่+เครื่องแรง (ขนาดเล็ก/เครื่องช้าจะลดลงเอง)
const REF_SIZE = 300 // ความกว้างแผ่น (px) ที่ถือว่า "ใหญ่พอดี"
// sprite: กล่อง 96px, ฟอนต์ 72px => กล่อง = ฟอนต์ x (96/72)
const SPRITE = 96
const SPRITE_FONT = 72
const SPRITE_RATIO = SPRITE / SPRITE_FONT
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const canHover = () => window.matchMedia('(hover: hover)').matches

type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; rot: number; vr: number; g: string; c: number; s: number }

/* ลายประดับข้างคำบรรยาย: สีจากพาเลตต์เว็บ เปลี่ยนตามธีมเอง ซ่อนจาก screen reader */
function Spark({ children, tone, pulse = false }: { children: string; tone: 'accent' | 'plum'; pulse?: boolean }) {
    return (
        <span
            aria-hidden="true"
            className={`shrink-0 text-[11px] leading-[1.45] ${tone === 'accent' ? 'text-[rgb(var(--c-accent))]' : 'text-[rgb(var(--c-plum))]'} ${pulse ? 'motion-safe:animate-pulse' : ''}`}
        >
            {children}
        </span>
    )
}

export function Vinyl({ className = '', data, locale, autoplay = false }: { className?: string; data: VinylData; locale: Locale; autoplay?: boolean }) {
    const t = getT(locale).articles
    const m = getT(locale).music
    const { track, day } = data
    const { vol, muted } = useVolume()
    const audio = useVinylPlayer(track, vol, muted, autoplay)
    const audioRef = useRef(audio)
    audioRef.current = audio
    const playingRef = useRef(false)
    playingRef.current = audio.playing

    // ข้ามเที่ยงคืนไทยขณะเปิดหน้าค้างไว้: ขอเพลงของวันใหม่ผ่าน router.refresh()
    // ไม่ขัดจังหวะเพลงที่กำลังเล่น (รอจนหยุด) และรีเฟรชครั้งเดียวต่อวัน กัน refresh วน
    const router = useRouter()
    useEffect(() => {
        let refreshedFor = ''
        const check = () => {
            if (playingRef.current || refreshedFor === day || thaiDay() === day) return
            refreshedFor = day
            router.refresh()
        }
        const onVisible = () => { if (document.visibilityState === 'visible') check() }
        check() // รันซ้ำเมื่อ playing เปลี่ยนเป็น false (เพลงจบ/ผู้ใช้หยุด)
        const id = window.setInterval(check, 60_000)
        document.addEventListener('visibilitychange', onVisible)
        return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVisible) }
    }, [day, audio.playing, router])

    const wrap = useRef<HTMLDivElement>(null)
    const disc = useRef<HTMLDivElement>(null)
    const cv = useRef<HTMLCanvasElement>(null)
    const glow = useRef<HTMLDivElement>(null)
    const burst = useRef<(n: number) => void>(() => { })
    const wake = useRef<() => void>(() => { })
    const toggleRef = useRef<() => void>(() => { })

    toggleRef.current = () => {
        burst.current(10)
        if (!track) return
        audioRef.current.toggle()
    }

    useEffect(() => { wake.current() }, [audio.playing])

    useEffect(() => {
        if (!autoplay || !track) return
        const timer = setTimeout(() => {
            const a = audioRef.current          // always the latest player state
            if (!a.requested) a.toggle()        // start playback once, only if not already requested
        }, 400)
        return () => clearTimeout(timer)
    }, [autoplay, track])

    useEffect(() => {
        const el = wrap.current
        const d = disc.current
        const c = cv.current
        if (!el || !d || !c) return
        const noMotion = reduced()
        const ctx = c.getContext('2d')
        const root = document.documentElement
        const cs = getComputedStyle(root)
        // cache สีทั้ง 6 ครั้งเดียว (ไม่อ่าน getComputedStyle ทุก particle)
        const colors = COLOR_TOKENS.map((k) => `rgb(${cs.getPropertyValue(`--c-${k}`).trim()})`)
        const colorOf = (i: number) => colors[i]

        // sprite ของ glyph (วาดด้วย fillText ครั้งเดียวต่อคู่ glyph+สี แล้วใช้ drawImage ใน loop)
        const sprites = new Map<string, HTMLCanvasElement>()
        const sprite = (g: string, ci: number) => {
            const key = g + ci
            let s = sprites.get(key)
            if (!s) {
                s = document.createElement('canvas')
                s.width = s.height = SPRITE
                const x = s.getContext('2d')
                if (x) {
                    x.font = `700 ${SPRITE_FONT}px ui-serif, Georgia, serif`
                    x.textAlign = 'center'
                    x.textBaseline = 'middle'
                    x.fillStyle = colors[ci]
                    x.fillText(g, SPRITE / 2, SPRITE / 2)
                }
                sprites.set(key, s)
            }
            return s
        }

        let rot = 0
        let w = 22
        let dragging = false
        let lastAng = 0, lastT = 0
        let downX = 0, downY = 0, downAt = 0, moved = 0
        let raf = 0, last = 0
        let visible = false
        let dpr = 1
        let lastBeat = 0
        let dirty = false // canvas มีของค้างอยู่ ต้อง clear
        let density = 1 // ขึ้นกับขนาดแผ่น: เล็ก = particle น้อย
        let sizeScale = 1
        let quality = 1 // ปรับอัตโนมัติตามความลื่นของเครื่อง (0.35-1)
        let frameEma = 16.7
        let acc = 0
        let dragSpeed = 0, dragAng = 0, dragDir = 1
        const parts: P[] = []

        const mult = () => density * quality
        const cap = () => Math.max(12, Math.round(MAX_PARTS * mult()))

        const resize = () => {
            const r = c.getBoundingClientRect()
            dpr = Math.min(2, window.devicePixelRatio || 1)
            c.width = Math.round(r.width * dpr)
            c.height = Math.round(r.height * dpr)
            dirty = false
            const wpx = el.offsetWidth
            density = clamp(wpx / REF_SIZE, 0.35, 1)
            sizeScale = clamp(wpx / REF_SIZE, 0.65, 1)
        }

        // n = จำนวนที่ "อยากได้" ที่ขนาดเต็ม; ถูกคูณด้วย density*quality แบบสุ่มปัดเศษ (ไม่ให้เหลือ 0 ตลอด)
        const emit = (n: number, angle?: number, spin = 1) => {
            if (noMotion) return
            const v = n * mult()
            let cnt = Math.floor(v)
            if (Math.random() < v - cnt) cnt++
            // เต็มเพดานแล้ว = ไม่เพิ่ม (ไม่ตัดตัวเก่าทิ้ง เพราะจะเห็นอีโมจิหายวับ)
            cnt = Math.min(cnt, cap() - parts.length)
            if (cnt <= 0) return
            const R = el.offsetWidth / 2
            const dir = spin < 0 ? -1 : 1
            for (let i = 0; i < cnt; i++) {
                const a = angle !== undefined ? angle + (Math.random() - 0.5) * 0.5 : Math.random() * Math.PI * 2
                const sp = (40 + Math.random() * 90) * sizeScale
                const ox = Math.cos(a), oy = Math.sin(a)
                const tx = -oy * dir, ty = ox * dir
                parts.push({
                    x: ox * R * 0.98, y: oy * R * 0.98,
                    vx: (ox * 0.7 + tx * 0.5) * sp, vy: (oy * 0.7 + ty * 0.5) * sp - 30 * sizeScale,
                    life: 0, max: 1.4 + Math.random() * 1.0,
                    rot: (Math.random() - 0.5) * 0.8, vr: (Math.random() - 0.5) * 2,
                    g: GLYPHS[(Math.random() * GLYPHS.length) | 0],
                    c: (Math.random() * COLOR_TOKENS.length) | 0,
                    s: (14 + Math.random() * 14) * sizeScale,
                })
            }
        }
        // ปล่อยตามเวลา (ต่อวินาที) ไม่ผูกกับความถี่ของ pointer event / เฟรมเรต
        const emitRate = (perSec: number, dt: number, angle: number, spin: number) => {
            acc += perSec * dt
            const n = Math.floor(acc)
            if (n > 0) { acc -= n; emit(n, angle, spin) }
        }
        burst.current = (n) => emit(n)

        const frame = (now: number) => {
            raf = 0
            const rawMs = now - last
            const dt = Math.min(0.05, rawMs / 1000)
            last = now
            const playing = playingRef.current

            // ปรับคุณภาพอัตโนมัติ: เฟรมช้า -> particle น้อยลง, เฟรมลื่น -> ค่อยๆ เพิ่มกลับ
            if (rawMs < 100) {
                frameEma = frameEma * 0.95 + rawMs * 0.05
                if (frameEma > 36) quality = Math.max(0.35, quality - 0.01)
                else if (frameEma < 20) quality = Math.min(1, quality + 0.003)
            }

            if (!noMotion) {
                if (!dragging) {
                    w += ((playing ? NOMINAL : 22) - w) * Math.min(1, dt * 2.2)
                    rot = (rot + w * dt) % 360
                }
                d.style.transform = `rotate(${rot}deg)`

                if (dragging) {
                    if (now - lastT > 80) dragSpeed = 0
                    if (dragSpeed > 120) emitRate(clamp(dragSpeed / 700, 0, 1) * 50, dt, dragAng, dragDir)
                }

                if (playing && now - lastBeat > 420 && Math.random() < dt * 3) { emit(2, undefined, w); lastBeat = now }
                else if (playing && Math.random() < dt * 1.2) emit(1)
                if (glow.current) {
                    const pulse = playing ? 0.5 + 0.5 * Math.sin(now / 380) : 0
                    glow.current.style.transform = `scale(${1 + pulse * 0.06})`
                    glow.current.style.opacity = String(0.38 + pulse * 0.2)
                }
                if (!dragging && Math.abs(w) > 260 && Math.random() < Math.min(1, (Math.abs(w) - 250) / 400)) emit(1, undefined, w)

                // วาด canvas เฉพาะตอนมี particle (หรือต้อง clear ของเก่า)
                if (ctx && (parts.length > 0 || dirty)) {
                    const cw = c.width / dpr, ch = c.height / dpr
                    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
                    ctx.clearRect(0, 0, cw, ch)
                    for (let i = parts.length - 1; i >= 0; i--) {
                        const p = parts[i]
                        p.life += dt
                        if (p.life >= p.max) {
                            // swap-remove: เร็วกว่า splice และลำดับวาดไม่สำคัญ
                            parts[i] = parts[parts.length - 1]
                            parts.pop()
                            continue
                        }
                        p.x += p.vx * dt
                        p.y += p.vy * dt
                        p.vy -= 18 * dt
                        p.vx *= 1 - 0.6 * dt
                        p.rot += p.vr * dt
                        const k = p.life / p.max
                        // fade-in สั้นๆ แล้ว fade-out แบบ smoothstep (ปลายนุ่ม ไม่หายวับ)
                        let alpha: number
                        if (k < 0.12) alpha = k / 0.12
                        else { const u = (k - 0.12) / 0.88; alpha = 1 - u * u * (3 - 2 * u) }
                        const size = p.s * (0.8 + 0.4 * (1 - k)) * SPRITE_RATIO
                        ctx.save()
                        ctx.translate(cw / 2 + p.x, ch / 2 + p.y)
                        ctx.rotate(p.rot)
                        ctx.globalAlpha = alpha * 0.95
                        ctx.drawImage(sprite(p.g, p.c), -size / 2, -size / 2, size, size)
                        ctx.restore()
                    }
                    dirty = parts.length > 0
                }
            }

            if (visible || playingRef.current) raf = requestAnimationFrame(frame)
        }
        const wakeLoop = () => {
            if (raf) return
            last = performance.now()
            raf = requestAnimationFrame(frame)
        }
        wake.current = wakeLoop

        const io = new IntersectionObserver(([e]) => {
            visible = e.isIntersecting
            if (visible) wakeLoop()
            else if (!playingRef.current && raf) { cancelAnimationFrame(raf); raf = 0 }
        })
        io.observe(el)
        const ro = new ResizeObserver(resize)
        ro.observe(c)
        resize()

        const angOf = (e: PointerEvent) => {
            const r = el.getBoundingClientRect()
            return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2))
        }
        const onMoveDrag = (e: PointerEvent) => {
            if (!dragging) return
            const a = angOf(e)
            let da = a - lastAng
            if (da > Math.PI) da -= 2 * Math.PI
            if (da < -Math.PI) da += 2 * Math.PI
            const now = performance.now()
            const dts = Math.max(1, now - lastT) / 1000
            const deg = (da * 180) / Math.PI
            rot += deg
            const inst = deg / dts
            w = w * 0.6 + inst * 0.4
            moved = Math.max(moved, Math.hypot(e.clientX - downX, e.clientY - downY))
            lastAng = a
            lastT = now
            dragSpeed = dragSpeed * 0.5 + Math.abs(inst) * 0.5
            dragAng = a
            dragDir = deg < 0 ? -1 : 1
        }
        const onUp = () => {
            window.removeEventListener('pointermove', onMoveDrag)
            el.style.cursor = ''
            dragging = false
            dragSpeed = 0
            if (moved <= 6 && performance.now() - downAt < 500) toggleRef.current()
            else if (performance.now() - lastT > 80) w = 0
            else w = clamp(w, -1200, 1200)
        }
        const onDown = (e: PointerEvent) => {
            if (e.button !== 0) return
            dragging = true
            dragSpeed = 0
            moved = 0
            downX = e.clientX; downY = e.clientY
            downAt = lastT = performance.now()
            lastAng = angOf(e)
            w = 0
            el.style.cursor = 'grabbing'
            window.addEventListener('pointermove', onMoveDrag)
            window.addEventListener('pointerup', onUp, { once: true })
            window.addEventListener('pointercancel', onUp, { once: true })
        }
        el.addEventListener('pointerdown', onDown)

        let lastK = -1
        let intent = 0
        // รวม pointermove หลายครั้งต่อเฟรมให้เหลือเขียน style ครั้งเดียว
        let hoverRaf = 0
        let hx = 0, hy = 0
        const applyHover = () => {
            hoverRaf = 0
            const r = el.getBoundingClientRect()
            const dx = (hx - (r.left + r.width / 2)) / (r.width / 2)
            const dy = (hy - (r.top + r.height / 2)) / (r.height / 2)
            el.style.setProperty('--ry', `${clamp(dx, -1, 1) * 10}deg`)
            el.style.setProperty('--rx', `${clamp(-dy, -1, 1) * 10}deg`)
            const k = Math.floor((((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360) / 60) % 6
            if (k !== lastK) {
                lastK = k
                root.style.setProperty('--ambient-color', colorOf(k))
                root.style.setProperty('--ambient-color-2', colorOf((k + 2) % 6))
            }
        }
        const hoverMove = (e: PointerEvent) => {
            if (e.pointerType !== 'mouse') return
            hx = e.clientX; hy = e.clientY
            if (!hoverRaf) hoverRaf = requestAnimationFrame(applyHover)
        }
        const hoverEnter = (e: PointerEvent) => {
            if (e.pointerType === 'mouse') intent = window.setTimeout(() => audioRef.current.warm(), 250)
        }
        const hoverLeave = () => {
            clearTimeout(intent)
            if (hoverRaf) { cancelAnimationFrame(hoverRaf); hoverRaf = 0 }
            el.style.setProperty('--rx', '0deg')
            el.style.setProperty('--ry', '0deg')
            lastK = -1
            root.style.removeProperty('--ambient-color')
            root.style.removeProperty('--ambient-color-2')
        }
        const onFocus = () => audioRef.current.warm()
        el.addEventListener('pointerenter', hoverEnter)
        el.addEventListener('focusin', onFocus)
        if (canHover() && !noMotion) {
            el.addEventListener('pointermove', hoverMove)
            el.addEventListener('pointerleave', hoverLeave)
        } else {
            el.addEventListener('pointerleave', () => clearTimeout(intent))
        }

        return () => {
            cancelAnimationFrame(raf)
            clearTimeout(intent)
            io.disconnect()
            ro.disconnect()
            sprites.clear()
            el.removeEventListener('pointerdown', onDown)
            el.removeEventListener('pointerenter', hoverEnter)
            el.removeEventListener('focusin', onFocus)
            el.removeEventListener('pointermove', hoverMove)
            el.removeEventListener('pointerleave', hoverLeave)
            window.removeEventListener('pointermove', onMoveDrag)
            window.removeEventListener('pointerup', onUp)
            window.removeEventListener('pointercancel', onUp)
            hoverLeave()
        }
    }, [])

    const dateLabel = new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-US', {
        day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok',
    }).format(new Date(`${day}T12:00:00+07:00`)).replace(' ', '\u00A0') // กันวันที่แตกบรรทัดกลางคำ

    const { stage, playing, requested } = audio
    const busy = requested && stage === 'loading'
    const ready = requested && stage === 'ready'

    // บรรทัดบน = สิ่งที่เกิดขึ้นตอนนี้ / บรรทัดล่าง = รายละเอียดรอง / glyphs = ลายประดับสองข้าง
    const [line1, line2, glyphs] = !track
        ? [null, null, null]
        : busy ? [t.vinylDecoding, null, ['✦', '✦']]
            : stage === 'error' ? [t.vinylError, null, null]
                : ready ? [track.title, track.artist ?? null, ['♪', '♫']]
                    : [t.vinylToday, dateLabel, ['♡', '♡']]

    return (
        <div className={className}>
            <div ref={wrap} className="relative aspect-square cursor-grab touch-pan-y select-none [perspective:900px]">
                <canvas ref={cv} aria-hidden="true" className="pointer-events-none absolute -left-[35%] -top-[35%] h-[170%] w-[170%] max-w-none" />

                <div
                    aria-hidden="true"
                    className="absolute inset-0 transition-transform duration-300 ease-out"
                    style={{ transform: 'rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))' }}
                >
                    <div ref={glow} className="vinyl-glow absolute inset-[8%] rounded-full" />
                    <div ref={disc} className="vinyl-disc absolute inset-0 rounded-full will-change-transform">
                        <div className="vinyl-grooves absolute inset-0 rounded-full" />
                        <div className="vinyl-label absolute inset-[31%] rounded-full" />
                    </div>
                    <div className="vinyl-sheen pointer-events-none absolute inset-0 rounded-full" />
                </div>

                {busy && (
                    <svg
                        aria-hidden="true"
                        viewBox="0 0 100 100"
                        className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-[27%] w-[27%] -translate-x-1/2 -translate-y-1/2 -rotate-90 animate-spin text-[rgb(var(--accent-text))]"
                    >
                        <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="6" />
                        <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeDasharray="283" strokeDashoffset="212" />
                    </svg>
                )}

                <button
                    type="button"
                    onClick={(e) => { if (e.detail === 0) toggleRef.current() }}
                    aria-label={stage === 'error' ? t.vinylError : playing ? t.vinylPause : t.vinylPlay}
                    aria-pressed={playing}
                    aria-busy={busy}
                    title={track ? t.vinylTap : undefined}
                    className="absolute left-1/2 top-1/2 z-10 grid h-[18%] w-[18%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[rgb(var(--bg))] text-[rgb(var(--text))] shadow-[inset_0_2px_4px_rgb(0_0_0/.45),0_0_0_3px_rgb(0_0_0/.25)] transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgb(var(--accent-text))]"
                >
                    <svg viewBox="0 0 24 24" className="h-[55%] w-[55%]" fill="currentColor" aria-hidden>
                        {stage === 'error' ? <path d="M11 6h2v8h-2zM11 16h2v2h-2z" />
                            : busy ? <circle cx="12" cy="12" r="3" />
                                : playing ? <path d="M7 5h4v14H7zM13 5h4v14h-4z" /> : <path d="M8 5v14l11-7z" />}
                    </svg>
                </button>
            </div>

            {line1 && (
                <div className="mt-3 min-h-[2.4rem] text-center text-xs leading-snug" aria-live="polite">
                    <p className="flex items-start justify-center gap-1.5 font-medium text-text/90">
                        {glyphs && <Spark tone="accent" pulse={playing}>{glyphs[0]}</Spark>}
                        <span className="line-clamp-2 min-w-0 text-balance">{line1}</span>
                        {glyphs && <Spark tone="plum" pulse={playing}>{glyphs[1]}</Spark>}
                    </p>
                    {line2 && (
                        <p className="mt-1 flex items-center justify-center gap-2 text-text/70">
                            <i aria-hidden="true" className="h-px max-w-8 flex-1 bg-gradient-to-r from-transparent to-text/30" />
                            <span className="truncate">{line2}</span>
                            <i aria-hidden="true" className="h-px max-w-8 flex-1 bg-gradient-to-l from-transparent to-text/30" />
                        </p>
                    )}
                </div>
            )}

            {track && requested && (
                <PlayerCard
                    hostRef={audio.hostRef}
                    title={track.title}
                    artist={track.artist ?? undefined}
                    playing={playing}
                    disabled={busy}
                    progress={audio.fraction}
                    onSeek={audio.seekFraction}
                    onToggle={audio.toggle}
                    onHook={audio.hook}
                    onClose={audio.stop}
                    labels={{
                        play: t.vinylPlay,
                        pause: t.vinylPause,
                        close: t.vinylClose,
                        hook: m.hook,
                        seek: m.seek,
                        volume: t.volume,
                    }}
                    footer={
                        <div className="flex items-center justify-between gap-3 text-xs text-text/75">
                            <span>{t.autoplayMusic}</span>
                            <AutoplayToggle initial={autoplay} label={t.autoplayMusic} />
                        </div>
                    }
                />
            )}
        </div>
    )
}