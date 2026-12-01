'use client'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { getT, type Locale } from '@/lib/i18n'
import type { TrackOption } from '@/lib/data'
import { useFuzzy } from '@/lib/use-fuzzy'
import { useDropdownPresence } from '@/lib/use-dropdown-presence'
import { loadYT } from '@/features/music/lib/yt-api'

const mmss = (ms: number) => {
    const s = Math.round(ms / 1000)
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ช่วง hook ที่ผู้เขียนเลือกเองสำหรับบทความนี้ (ไม่บันทึกเป็นฮุคใหม่ของเพลง)
export type HookRange = { start: number; end: number }
const MIN_LEN = 3000
const MAX_LEN = 120000
const STEP = 500

// "m:ss" / "ss" / "m:ss.s" → ms (ไม่ถูกต้อง = null)
const parseTime = (s: string) => {
    const m = s.trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/)
    return m ? Math.round(((m[1] ? Number(m[1]) : 0) * 60 + Number(m[2])) * 1000) : null
}

const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'

// สีเน้น: ตามอารมณ์ของเรื่อง (--mood-rgb ที่ WriteForm ตั้ง) ไม่มี = พาเลตต์แบรนด์
const MOOD = {
    '--pm': 'var(--mood-rgb, var(--c-accent))',
    '--pm2': 'var(--mood-rgb-2, var(--c-plum))',
} as CSSProperties

const thumb = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

/* ---------- ซองอัลบั้ม + แผ่นเสียง (สไตล์ .sp-* ใน soundtrack-picker.css) ----------
   large = การ์ดเพลงที่เลือก (ซองรัศมี 10) · out = แผ่นเลื่อนออกค้างไว้ · spinning = หมุน */
function Rec({ videoId, spinning = false, large = false, out = false }: { videoId?: string; spinning?: boolean; large?: boolean; out?: boolean }) {
    return (
        <span aria-hidden="true" className={`sp-rec ${large ? 'sp-lg' : ''} ${out ? 'sp-out' : ''} ${spinning ? 'sp-on' : ''}`}>
            <span className="sp-disc">
                <span className="vinyl-disc">
                    <span className="vinyl-grooves absolute inset-0 rounded-full" />
                    <span className="vinyl-label absolute inset-[30%] rounded-full" />
                </span>
            </span>
            <span className="sp-sleeve">
                {videoId && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={thumb(videoId)} alt="" width={120} height={90} loading="lazy" decoding="async" />
                )}
            </span>
        </span>
    )
}

// ตามเมาส์: ตั้ง --mx/--my ตรงๆ ที่ element (ไม่ re-render)
const spot = (e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--mx', `${e.clientX - r.left}px`)
    e.currentTarget.style.setProperty('--my', `${e.clientY - r.top}px`)
}

const SearchIcon = () => (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
    </svg>
)
const PencilIcon = () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
)
const PlayIcon = () => (<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>)
const StopIcon = () => (<svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2" /></svg>)

// ช่องพิมพ์เวลา: พิมพ์อิสระ แล้วยืนยันตอน Enter / ออกจากช่อง
// เป็น pill (rounded-full) ให้เข้ากับปุ่ม −/+ ที่เป็นวงกลมข้างๆ
function TimeField({ ms, onCommit, label }: { ms: number; onCommit: (ms: number) => void; label: string }) {
    const [draft, setDraft] = useState<string | null>(null)
    const commit = () => {
        if (draft !== null) {
            const v = parseTime(draft)
            if (v !== null) onCommit(v)
        }
        setDraft(null)
    }
    return (
        <input
            // text ไม่ใช่ numeric: แป้นตัวเลขบนมือถือไม่มี ":" ให้พิมพ์ 1:23
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="done"
            aria-label={label}
            value={draft ?? mmss(ms)}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
                if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
                else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() }
            }}
            className={`h-8 w-[4.5rem] rounded-full border border-text/20 bg-bg px-2 text-center text-sm tabular-nums outline-none transition-colors focus:border-primary focus-visible:!rounded-full ${FOCUS}`}
        />
    )
}

// ประกาศนอก component เพื่อให้ reference คงที่
const KEYS = [
    { get: (t: TrackOption) => t.title },
    { get: (t: TrackOption) => t.artist, weight: 0.9 },
]

/*
 * ภาษารูปทรง: ตัวควบคุมบรรทัดเดียว = pill, แผงที่เปิดออก = rounded-2xl
 * nested radius: R_ใน = R_นอก − (border + padding)
 * ul: rounded-2xl (16) + border 1 + p-1.5 (6) = ช่องว่าง 7 → option = 9px
 * panel: rounded-[20px] + p-3 (12) → media/inner = 8px
 */

const rangeCls = `h-1.5 w-full cursor-pointer touch-manipulation appearance-none rounded-full bg-text/15 accent-primary ${FOCUS}
    [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none
    [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:shadow
    [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full
    [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-primary`

export function SoundtrackPicker({ locale, label, noneLabel, tracks, value, onChange, range, onRangeChange }: {
    locale: Locale; label: string; noneLabel: string
    tracks: TrackOption[]; value: string; onChange: (clipId: string) => void
    range: HookRange | null; onRangeChange: (r: HookRange | null) => void
    /** เลิกใช้แล้ว: ช่องค้นหาใช้ .input-pill (globals.css) เอง ลบ prop นี้ออกจาก WriteForm ได้ */
    fieldClass?: string
}) {
    const t = getT(locale)
    const listId = useId()
    const [trackId, setTrackId] = useState(() => tracks.find((t) => t.hooks.some((h) => h.id === value))?.id ?? '')
    const [playing, setPlaying] = useState(false)
    const [query, setQuery] = useState('')
    const [open, setOpen] = useState(false)
    // ตัวเลือกที่กำลังเล็ง: 0 = "ไม่ใช้เพลง" (อยู่แถวแรกเสมอ), 1..n = results[active - 1]
    const [active, setActive] = useState(0)
    const { render: showList, closing } = useDropdownPresence(open) // คงรายการไว้เล่น animation ปิด

    const track = tracks.find((t) => t.id === trackId)
    const hook = track?.hooks.find((h) => h.id === value)
    const results = useFuzzy(tracks, KEYS, query)

    // ช่วงที่ใช้จริง: ที่ผู้เขียนเลือกเอง ถ้าไม่มีก็ใช้ของแอดมิน
    const eff = range ?? (hook ? { start: hook.startMs, end: hook.endMs } : null)
    // ความยาวเพลง: ต้องเพิ่ม durationSec ใน TrackOption (จาก music_tracks.duration_sec) ถ้าไม่มีจะประมาณจากฮุคที่ไกลสุด
    const total = track
        ? ((track as TrackOption & { durationSec?: number }).durationSec ?? 0) * 1000 ||
        Math.max(...track.hooks.map((h) => h.endMs), 0) + 60000
        : 0

    const inputRef = useRef<HTMLInputElement>(null)
    const focusAfterClear = useRef(false)

    // ตัวพรีวิวใช้ YouTube IFrame API เพื่ออ่านเวลาปัจจุบันได้ (ปุ่ม "ใช้เวลาปัจจุบัน")
    const host = useRef<HTMLDivElement>(null)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const yt = useRef<any>(null)
    const effRef = useRef(eff)
    effRef.current = eff
    const [ready, setReady] = useState(false)

    useEffect(() => {
        if (!playing || !track) return
        const hostEl = host.current          // capture once; div is rendered when playing is true
        if (!hostEl) return
        let dead = false
        let last = 0
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        loadYT().then((YT: any) => {
            if (dead) return
            const el = document.createElement('div')
            hostEl.appendChild(el)           // use the captured node
            yt.current = new YT.Player(el, {
                width: '100%', height: '100%', videoId: track.videoId,
                playerVars: {
                    autoplay: 1, start: Math.floor((effRef.current?.start ?? 0) / 1000),
                    playsinline: 1, rel: 0, origin: window.location.origin,
                },
                events: { onReady: () => { if (!dead) setReady(true) } },
            })
        })
        // เล่นผ่านปลายช่วงตามปกติ → หยุด (ถ้าผู้ใช้เลื่อนข้ามไปเองจะไม่หยุด)
        const id = setInterval(() => {
            const p = yt.current, e = effRef.current
            if (!p?.getCurrentTime || !e) return
            const cur = p.getCurrentTime()
            if (last * 1000 < e.end && cur * 1000 >= e.end && cur - last < 1.5) p.pauseVideo()
            last = cur
        }, 300)
        return () => {
            dead = true
            clearInterval(id)
            try { yt.current?.destroy() } catch { }
            yt.current = null
            hostEl.innerHTML = ''            // use the captured node, not host.current
            setReady(false)
        }
    }, [playing, track?.videoId]) // eslint-disable-line react-hooks/exhaustive-deps

    const nowMs = () => Math.round(((yt.current?.getCurrentTime?.() ?? 0) * 1000) / 100) * 100

    // หลังกด "เปลี่ยนเพลง" ช่องค้นหาเพิ่งโผล่ขึ้นมา → โฟกัสแล้วเปิดรายการเลย
    useEffect(() => {
        if (!track && focusAfterClear.current) {
            focusAfterClear.current = false
            inputRef.current?.focus()
            setOpen(true)
        }
    }, [track])

    const pickTrack = (id: string) => {
        setTrackId(id)
        setPlaying(false)
        setQuery('')
        setActive(0)
        setOpen(false)
        onRangeChange(null)
        onChange(tracks.find((t) => t.id === id)?.hooks[0]?.id ?? '') // เลือกฮุคแรก (หลัก) ให้อัตโนมัติ
    }
    const clear = (focus = false) => {
        focusAfterClear.current = focus
        setTrackId(''); setPlaying(false); setQuery(''); setActive(0)
        onRangeChange(null)
        onChange('')
    }
    const pickNone = () => { setOpen(false); clear() }
    const pickHook = (id: string) => { setPlaying(false); onRangeChange(null); onChange(id) }

    const toggleCustom = () => {
        setPlaying(false)
        if (range) return onRangeChange(null)
        if (hook) onRangeChange({ start: hook.startMs, end: hook.endMs })
    }
    const setStart = (s: number) => {
        if (!range) return
        const start = Math.max(0, Math.min(s, total - MIN_LEN))
        const end = Math.min(total, Math.max(range.end, start + MIN_LEN), start + MAX_LEN)
        onRangeChange({ start, end })
    }
    const setEnd = (e: number) => {
        if (!range) return
        const end = Math.min(total, Math.max(e, MIN_LEN))
        const start = Math.max(0, Math.min(range.start, end - MIN_LEN), end - MAX_LEN)
        onRangeChange({ start, end })
    }

    const onKey = (e: React.KeyboardEvent) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, results.length)) }
        else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
        else if (e.key === 'Enter' && open) {
            e.preventDefault()
            if (active === 0) pickNone()
            else if (results[active - 1]) pickTrack(results[active - 1].id)
        }
        else if (e.key === 'Escape') setOpen(false)
    }

    const activeId = !open ? undefined
        : active === 0 ? `${listId}-none`
            : results[active - 1] ? `${listId}-${results[active - 1].id}` : undefined

    return (
        <div style={MOOD} className="space-y-3">
            <div>
                <span id={`${listId}-label`} className="text-sm font-medium text-text/80">{label}</span>

                {track ? (
                    /* ---------- เพลงที่เลือก: ซองอัลบั้ม + แผ่นเสียงที่หมุนตอนพรีวิว (การ์ด 16 · padding 6 · ซอง 10) ---------- */
                    <div className="bp-pop relative isolate mt-2 flex items-center gap-3.5 overflow-hidden rounded-2xl p-1.5 pr-3">
                        {track.videoId && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={thumb(track.videoId)} alt="" aria-hidden="true" width={120} height={90} decoding="async" className="bp-glow" />
                        )}
                        <Rec videoId={track.videoId} spinning={playing} large out />
                        <div className="min-w-0 flex-1">
                            <p className="truncate font-serif text-base font-bold leading-snug">{track.title}</p>
                            {track.artist && <p className="truncate text-sm text-text/70">{track.artist}</p>}
                        </div>
                        <button type="button" onClick={() => clear(true)}
                            className="btn btn-ghost btn-sm shrink-0 touch-manipulation rounded-full">
                            {t.articles.soundtrackChange}
                        </button>
                    </div>
                ) : (
                    /* ---------- ค้นหาเพลง: pill (.input-pill) ไอคอน left-4, ตัวอักษร pl-11 ให้พ้นปลายโค้ง ---------- */
                    <div className="relative mt-2">
                        <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text/60">
                            <SearchIcon />
                        </span>
                        <input
                            ref={inputRef}
                            type="search"
                            name="soundtrack-search"
                            role="combobox"
                            aria-expanded={open}
                            aria-controls={listId}
                            aria-autocomplete="list"
                            aria-labelledby={`${listId}-label`}
                            aria-activedescendant={activeId}
                            autoComplete="off"
                            spellCheck={false}
                            className="input-pill pl-11 pr-4"
                            placeholder={t.articles.soundtrackSearch}
                            value={query}
                            // พิมพ์ค้นหาแล้วให้เล็งผลลัพธ์แรก (ไม่ใช่ "ไม่ใช้เพลง"); ช่องว่าง = เล็ง "ไม่ใช้เพลง"
                            onChange={(e) => { setQuery(e.target.value); setActive(e.target.value.trim() ? 1 : 0); setOpen(true) }}
                            onFocus={() => setOpen(true)}
                            onBlur={() => setOpen(false)}
                            onKeyDown={onKey}
                        />
                        {showList && (
                            <div data-closing={closing ? '' : undefined}
                                className="dd-pop bp-pop absolute z-20 mt-1.5 w-full rounded-2xl p-1.5">
                                <ul id={listId} role="listbox" aria-labelledby={`${listId}-label`}
                                    data-lenis-prevent
                                    data-fx-scroll
                                    data-sb-inset="-2"
                                    data-sb-pad-y="4"
                                    className="wf-scroll sp-list max-h-72 space-y-1 overflow-y-auto overscroll-contain">
                                    {/* ---------- ไม่ใช้เพลง: แถวแรกเสมอ ---------- */}
                                    <li
                                        id={`${listId}-none`}
                                        role="option"
                                        aria-selected={active === 0}
                                        data-hot={active === 0 ? '' : undefined}
                                        style={{ '--i': 0 } as CSSProperties}
                                        onMouseDown={(e) => e.preventDefault()}
                                        onMouseEnter={() => setActive(0)}
                                        onMouseMove={spot}
                                        onClick={pickNone}
                                        className="bp-opt sp-opt dd-item flex cursor-pointer items-center gap-3.5 rounded-[10px] p-1.5"
                                    >
                                        <span aria-hidden="true" className="sp-rec">
                                            <span className="sp-none">
                                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="8" /><path d="m6.3 6.3 11.4 11.4" /></svg>
                                            </span>
                                        </span>
                                        <span className="min-w-0 flex-1 text-sm font-medium">{noneLabel}</span>
                                    </li>

                                    {results.length === 0 && (
                                        <li role="presentation" className="px-3 py-5 text-center text-sm text-text/70">
                                            {t.articles.soundtrackEmpty}
                                        </li>
                                    )}
                                    {results.map((r, i) => {
                                        const hot = i + 1 === active
                                        return (
                                            <li
                                                key={r.id}
                                                id={`${listId}-${r.id}`}
                                                role="option"
                                                aria-selected={hot}
                                                data-hot={hot ? '' : undefined}
                                                style={{ '--i': Math.min(i + 1, 9) } as CSSProperties}
                                                onMouseDown={(e) => e.preventDefault()}
                                                onMouseEnter={() => setActive(i + 1)}
                                                onMouseMove={spot}
                                                onClick={() => pickTrack(r.id)}
                                                className="bp-opt sp-opt dd-item flex cursor-pointer items-center gap-3.5 rounded-[10px] p-1.5"
                                            >
                                                {hot && r.videoId && (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img src={thumb(r.videoId)} alt="" aria-hidden="true" width={120} height={90} decoding="async" className="bp-glow" />
                                                )}
                                                <Rec videoId={r.videoId} />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate font-serif text-base font-semibold leading-snug">{r.title}</span>
                                                    <span className="block truncate text-xs text-text/70">{r.artist || '—'}</span>
                                                </span>
                                                <span className="sp-hooks">
                                                    {r.hooks.length} {r.hooks.length === 1 ? t.articles.hookOne : t.articles.hookMany}
                                                </span>
                                            </li>
                                        )
                                    })}
                                </ul>
                                {/* คีย์ลัด: สัญลักษณ์ล้วน ไม่ต้องแปล (ซ่อนบนทัช) */}
                                <div aria-hidden="true" className="bp-foot">
                                    <kbd className="bp-kbd">↑↓</kbd>
                                    <kbd className="bp-kbd">↵</kbd>
                                    <kbd className="bp-kbd">esc</kbd>
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {track && (
                <div className="space-y-3.5 rounded-[20px] bg-text/[0.05] p-3">
                    <div>
                        <div className="mb-2 text-sm font-medium text-text/80">{t.articles.chooseHook}</div>
                        <div className="flex flex-wrap gap-2">
                            {track.hooks.map((h, i) => {
                                const on = !range && value === h.id
                                return (
                                    <button type="button" key={h.id} aria-pressed={on} onClick={() => pickHook(h.id)}
                                        className={`btn btn-sm touch-manipulation gap-2 ${on ? 'btn-primary' : 'btn-ghost'}`}>
                                        <span>{i === 0 ? '★ ' : ''}{h.label}</span>
                                        <span className="text-xs tabular-nums opacity-75">{mmss(h.startMs)}–{mmss(h.endMs)}</span>
                                    </button>
                                )
                            })}
                            <button type="button" aria-pressed={!!range} onClick={toggleCustom} disabled={!hook}
                                className={`btn btn-sm touch-manipulation gap-2 ${range ? 'btn-primary' : 'btn-ghost border-dashed'}`}>
                                <PencilIcon />
                                <span className="tabular-nums">{range ? `${mmss(range.start)}–${mmss(range.end)}` : t.music.customRange}</span>
                            </button>
                        </div>
                    </div>

                    {range && (
                        <div className="space-y-4 rounded-lg bg-surface p-3.5">
                            {/* แถบแสดงตำแหน่งช่วงที่เลือกบนทั้งเพลง */}
                            <div aria-hidden>
                                <div className="relative h-2 w-full rounded-full bg-text/15">
                                    <div className="absolute inset-y-0 rounded-full bg-primary"
                                        style={{ left: `${(range.start / total) * 100}%`, width: `${((range.end - range.start) / total) * 100}%` }} />
                                </div>
                                <div className="mt-1.5 flex justify-between text-xs tabular-nums text-text/70">
                                    <span>0:00</span><span>{mmss(total)}</span>
                                </div>
                            </div>
                            {([
                                { k: 'start', name: t.music.hookStart, v: range.start, set: setStart, min: 0, max: Math.max(0, total - MIN_LEN) },
                                { k: 'end', name: t.music.hookEnd, v: range.end, set: setEnd, min: MIN_LEN, max: total },
                            ] as const).map((r) => (
                                <div key={r.k} className="space-y-2">
                                    <div className="flex flex-wrap items-center gap-1.5 text-sm">
                                        <span className="w-12 shrink-0 text-text/70">{r.name}</span>
                                        <button type="button" aria-label={`${r.name} −1s`} onClick={() => r.set(r.v - 1000)}
                                            className="btn btn-ghost btn-icon h-8 w-8 touch-manipulation">−</button>
                                        <TimeField ms={r.v} onCommit={r.set} label={r.name} />
                                        <button type="button" aria-label={`${r.name} +1s`} onClick={() => r.set(r.v + 1000)}
                                            className="btn btn-ghost btn-icon h-8 w-8 touch-manipulation">+</button>
                                        <button type="button" disabled={!ready} onClick={() => r.set(nowMs())}
                                            title={ready ? undefined : t.music.pressPreviewFirst}
                                            className="btn btn-ghost btn-sm ml-auto touch-manipulation">
                                            {t.music.useCurrentTime}
                                        </button>
                                    </div>
                                    <input type="range" className={rangeCls} min={r.min} max={r.max} step={STEP}
                                        value={r.v} aria-label={r.name} aria-valuetext={mmss(r.v)}
                                        onChange={(e) => r.set(Number(e.target.value))} />
                                </div>
                            ))}
                            <p className="text-pretty text-xs text-text/70">
                                {t.music.rangeNote(mmss(range.end - range.start))}
                            </p>
                        </div>
                    )}

                    {hook && eff && (
                        <div className="space-y-3">
                            <button type="button" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}
                                className="btn btn-ghost btn-sm touch-manipulation gap-2">
                                {playing ? <StopIcon /> : <PlayIcon />}
                                {playing ? t.articles.stopPreview : t.articles.previewHook}
                            </button>
                            {playing && (
                                <div ref={host} className="aspect-video w-full overflow-hidden rounded-lg bg-black [&_iframe]:h-full [&_iframe]:w-full" />
                            )}
                            {range && playing && (
                                <p className="text-pretty text-xs text-text/70">
                                    {t.music.scrubHint}
                                </p>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    )
}