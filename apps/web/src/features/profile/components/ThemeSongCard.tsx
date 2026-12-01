'use client'
// การ์ด "เพลงประจำตัว" บนโปรไฟล์: แผ่นเสียงสแครชได้ + ชื่อเพลง + คลื่นเสียงเต็มความกว้าง (ไม่มี UI ของ YouTube ในการ์ด)
// กดเล่น → เปิด PlayerCard ลอยมุมขวาล่าง · ตัวเล่นกำหนดช่วงแค่ hook (แถบเวลา = ช่วง hook เท่านั้น เล่นจบช่วงแล้วหยุด)
// - lazy: ไม่โหลด iframe จนกดเล่นครั้งแรก (ผ่านการกด → ไม่ติดกฎ autoplay)
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import Link from 'next/link'
import { PlayerCard } from '@/features/music/components/PlayerCard'
import { useYouTubeClip } from '@/features/music/lib/use-youtube-clip'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import type { ThemeClip } from '../lib/theme-clip'
import { ScratchVinyl } from '../../music/components/ScratchVinyl'

const EXCLUSIVE = 'logify:exclusive-play' // เล่นได้ทีละตัว: ตัวที่เริ่มเล่นประกาศ id ตัวอื่นหยุดเอง

// คลื่นเสียง 32 แท่ง: ปัดเป็นสตริงคงที่ → server/client เหมือนกันทุกตัวอักษร
const BARS = Array.from({ length: 32 }, (_, i) =>
  (0.3 + 0.7 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.55))).toFixed(3),
)

const Spinner = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden focusable="false" className="animate-spin motion-reduce:animate-none" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <circle cx="12" cy="12" r="9" strokeOpacity=".25" /><path d="M21 12a9 9 0 0 0-9-9" />
  </svg>
)
const Glyph = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden focusable="false" fill="currentColor"><path d={d} /></svg>
)

const MQ_GAP = 32 // ช่องว่างระหว่างรอบ (px)
const MQ_SPEED = 30 // px ต่อวินาที

export function Marquee({ text, className = '' }: { text: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null)
  const copy = useRef<HTMLSpanElement>(null)
  const [dist, setDist] = useState(0) // 0 = ข้อความพอดีกรอบ ไม่ต้องวิ่ง

  useEffect(() => {
    const b = box.current
    const c = copy.current
    if (!b || !c) return
    const calc = () => {
      const w = c.getBoundingClientRect().width - (dist ? MQ_GAP : 0) // ความกว้างข้อความล้วน
      setDist(w > b.clientWidth + 1 ? Math.ceil(w) + MQ_GAP : 0)
    }
    calc()
    const ro = new ResizeObserver(calc)
    ro.observe(b)
    return () => ro.disconnect()
  }, [text, dist])

  const style = dist ? ({ '--mq-d': `${dist}px`, '--mq-t': `${(dist / MQ_SPEED).toFixed(2)}s` } as React.CSSProperties) : undefined
  const pad = dist ? { paddingRight: MQ_GAP } : undefined

  return (
    <span ref={box} className={`mq block ${className}`} data-run={dist ? '' : undefined} title={text} style={style}>
      <span className="mq-track">
        <span ref={copy} style={pad}>{text}</span>
        {dist > 0 && <span aria-hidden style={pad}>{text}</span>}
      </span>
    </span>
  )
}

export function ThemeSongCard({ clip, isOwner, locale }: { clip: ThemeClip | null; isOwner: boolean; locale: Locale }) {
  const t = getT(locale)
  const p = t.profileDict
  const id = useId()
  const [open, setOpen] = useState(false) // true หลังกดเล่นครั้งแรก = เริ่มโหลด iframe + แสดง PlayerCard
  const started = useRef(false)

  const unavailable = !clip || !clip.playable
  const fallbackMs = (clip?.duration_sec ?? 0) * 1000
  const yt = useYouTubeClip({
    videoId: clip?.video_id ?? '',
    enabled: open && !unavailable,
    fallbackMs,
    errorText: p.songUnavailable,
  })
  const { ready, playing, duration, progress, seekMs, pause, toggle, playFrom } = yt

  // ช่วง hook ที่ใช้จริง (ข้อมูลผิดปกติ → ใช้ทั้งเพลงแทน)
  const valid = !!clip && clip.end_ms > clip.start_ms
  const lo = valid ? clip!.start_ms : 0
  const hi = valid ? clip!.end_ms : fallbackMs
  const span = Math.max(1, hi - lo)

  // ตัวเล่นเห็นเฉพาะช่วง hook: ความคืบหน้า/เวลา/seek ถูกแมปเข้าช่วงนี้
  const hookProgress = useCallback(() => {
    const d = duration()
    return d ? clamp01((progress() * d - lo) / span) : 0
  }, [duration, progress, lo, span])
  const hookDuration = useCallback(() => span, [span])
  const hookSeek = useCallback((f: number) => seekMs(lo + f * span), [seekMs, lo, span])

  // เริ่มที่จุดเริ่ม hook (autoplay เริ่มที่ 0 แล้วเลื่อนทันทีที่พร้อม) · ปิดแล้วเปิดใหม่ก็เริ่มที่ hook อีกครั้ง
  useEffect(() => {
    if (!open) { started.current = false; return }
    if (!ready || started.current) return
    started.current = true
    if (lo > 0) seekMs(lo)
  }, [open, ready, lo, seekMs])

  // เล่นถึงปลาย hook → กลับต้น hook แล้วหยุด
  useEffect(() => {
    if (!playing) return
    const tm = setInterval(() => {
      const d = duration()
      if (d && progress() * d >= hi) { seekMs(lo); pause() }
    }, 300)
    return () => clearInterval(tm)
  }, [playing, hi, lo, duration, progress, seekMs, pause])

  // เล่นได้ทีละตัว
  useEffect(() => {
    if (playing) window.dispatchEvent(new CustomEvent(EXCLUSIVE, { detail: id }))
  }, [playing, id])
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail !== id) pause() }
    window.addEventListener(EXCLUSIVE, on)
    return () => window.removeEventListener(EXCLUSIVE, on)
  }, [id, pause])

  // ไม่มีเพลง: ผู้เยี่ยมชมไม่เห็นอะไร / เจ้าของเห็นช่องชวนเพิ่ม
  if (!clip) {
    if (!isOwner) return null
    return (
      <Link
        href={`/${locale}/settings/profile#theme-song`}
        className="flex h-full min-h-24 items-center justify-center rounded-2xl border border-dashed border-text/30 px-4 py-4 text-sm text-text/70 transition-colors hover:border-text/60 hover:text-text max-sm:min-h-14"
      >
        {p.addThemeSong}
      </Link>
    )
  }

  const error = yt.error ?? (unavailable ? p.songUnavailable : undefined)
  const loading = open && !ready && !error
  const press = () => { if (!open) setOpen(true); else toggle() }

  return (
    <>
      <section
        aria-label={p.themeSong}
        data-playing={playing}
        className="player-glow relative h-full overflow-hidden rounded-2xl bg-text/[0.06] ring-1 ring-text/10"
      >
        {/* แถวเดียว: แผ่นเสียง | ชื่อเพลง + ศิลปิน + คลื่นเล็ก | ปุ่มเล่น (จัดกึ่งกลางแนวตั้ง เมื่อการ์ดถูกยืดตามข้างๆ) */}
        <div className="flex h-full items-center gap-3 p-4 sm:gap-4 sm:p-5">
          <ScratchVinyl thumb={clip.thumb_url} playing={playing} onTap={unavailable ? undefined : press} className="w-24 shrink-0 sm:w-28" />

          <div className="min-w-0 flex-1 space-y-1">
            <span className="inline-block rounded-full bg-text/10 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-text/80">
              {playing ? p.nowSpinning : p.themeSong}
            </span>
            <Marquee text={clip.title} className="font-serif text-base font-bold leading-snug sm:text-lg" />
            {clip.artist && <Marquee text={clip.artist} className="text-sm text-text/75" />}

            {error ? (
              <p role="alert" className="pt-1 text-sm text-[rgb(var(--danger-text))]">{error}</p>
            ) : (
              <span aria-hidden className="ts-bars !h-6 pt-1.5" data-playing={playing}>
                {BARS.map((h, i) => <span key={i} className="ts-bar" style={{ ['--h' as string]: h, ['--i' as string]: String(i) }} />)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={press}
            disabled={unavailable || !!yt.error}
            aria-pressed={playing}
            aria-label={playing ? p.pause : p.play}
            aria-busy={loading}
            className="btn btn-primary btn-icon h-12 w-12 shrink-0 touch-manipulation"
          >
            {loading ? <Spinner /> : <Glyph d={playing ? 'M7 5h4v14H7zM13 5h4v14h-4z' : 'M8 5v14l11-7z'} />}
          </button>
        </div>
      </section>

      {/* อยู่นอก section: .player-glow > * บังคับ position:relative ซึ่งทำให้ sr-only หลุดมาเห็นบนหน้าจอ */}
      <span className="sr-only" role="status" aria-live="polite">{playing ? `${p.nowSpinning}: ${clip.title}` : ''}</span>

      {/* ตัวเล่น: ลอยมุมขวาล่าง วิดีโอมองเห็นตอนเล่น พับตอนหยุด (ตามนโยบาย YouTube) · แถบเวลา = ช่วง hook เท่านั้น */}
      {open && !unavailable && (
        <PlayerCard
          hostRef={yt.hostRef}
          title={clip.title}
          artist={clip.artist ?? undefined}
          playing={playing}
          disabled={!ready}
          error={yt.error}
          progress={hookProgress}
          duration={hookDuration}
          onSeek={hookSeek}
          collapseWhenPaused
          onToggle={toggle}
          onHook={() => playFrom(lo)}
          onClose={() => setOpen(false)}
          labels={{ play: p.play, pause: p.pause, close: p.close, hook: t.music.hook, seek: t.music.seek, volume: t.articles.volume }}
        />
      )}
    </>
  )
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))