'use client'
/* eslint-disable @next/next/no-img-element */
// วางที่ src/features/music/components/MusicHome.tsx (แทนไฟล์เดิม)
//
// กฎโค้งซ้อน (outer = inner + gap) ใน tailwind.config นี้: rounded-sm=8px, rounded-md=12px, rounded-lg=20px
//   ซองเพลง     rounded-2xl 16 − inset-2 8    = ป้ายเวลา/แผงคลื่นเสียงบนซอง 8px (`rounded-sm`)
//   แท็บ "ที่ฉันเสนอ" rounded-xl 12 − p-2 8   = ปก 4px (`rounded`)
//   เวที (stage) rounded-3xl 24 − p-4 16      = ชิ้นในที่ชิดขอบ 8px (`rounded-sm`)
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useId, useMemo, useRef, useState, type PointerEvent } from 'react'
import { MusicPlayer } from '@/features/music/components/MusicPlayer'
import { SearchBox } from '@/components/ui/search/SearchBox'
import { SearchResults } from '@/components/ui/search/SearchResults'
import { Select } from '@/components/ui/Select'
import { buildHref, searchItems } from '@/lib/search'
import type { Locale } from '@/lib/i18n'
import type { VinylData } from '@/lib/daily'
import { Mood } from '@/lib/types'
import { getT } from '@/lib/i18n/t'
import { PubTrack, MySug } from '../types'
import { pubTrackSearchKeys } from '../lib/search'
import { Segmented } from './Segmented'

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */
const dur = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
const clock = (ms: number) => dur(Math.max(0, Math.floor(ms / 1000)))
const thumb = (url: string | null, v: string) => url || `https://i.ytimg.com/vi/${v}/mqdefault.jpg`
const ago = (iso: string, l: Locale) => {
  const m = Math.max(1, Math.round((Date.now() - +new Date(iso)) / 60000)), f = new Intl.RelativeTimeFormat(l, { numeric: 'auto' })
  return m < 60 ? f.format(-m, 'minute') : m < 1440 ? f.format(-Math.round(m / 60), 'hour') : f.format(-Math.round(m / 1440), 'day')
}
/** สีของอารมณ์ (triplet ใช้คู่กับ rgb(... / alpha)) ถ้า token ไม่รู้จักจะถอยไป accent */
const colorOf = (m?: Mood | null) => `var(--c-${(m as (Mood & { color_token?: string }) | undefined)?.color_token || 'accent'}, var(--c-accent))`

const Empty = ({ title, sub, cta }: { title: string; sub: string; cta?: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-text/30 px-6 py-14 text-center">
    <p className="text-sm font-medium">{title}</p>
    {sub && <p className="text-xs text-text/70">{sub}</p>}
    {cta}
  </div>
)

const PlayIcon = ({ size = 14 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>
)

function MoodTag({ m, name }: { m: Mood; name: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-text/10 px-2 py-0.5 text-[11px]">
      <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: `rgb(${colorOf(m)})` }} />{name}
    </span>
  )
}

/** เส้นบางบอกว่าท่อนฮุคอยู่ตรงไหนของเพลง (คำนวณจาก start/end/duration ที่มีอยู่แล้ว) */
function HookStrip({ x }: { x: PubTrack }) {
  const total = Math.max(1, x.duration_sec * 1000)
  const left = Math.min(98, (x.start_ms / total) * 100)
  const width = Math.max(2, Math.min(100 - left, ((x.end_ms - x.start_ms) / total) * 100))
  return (
    <span aria-hidden className="relative block h-1 rounded-full bg-text/15">
      <span className="absolute inset-y-0 rounded-full bg-primary" style={{ left: `${left}%`, width: `${width}%` }} />
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* ปกซองแผ่นเสียง                                                       */
/* ------------------------------------------------------------------ */
/** คลื่นเสียงจำลองคงที่จาก seed (ไม่ใช่เสียงจริง ให้เห็นเป็น "เสียง" เท่านั้น) */
const wave = (seed: string, n: number) => {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) }
  h = h || 1
  const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1000) / 1000 }
  let v = 0.5
  return Array.from({ length: n }, () => { v = v * 0.5 + rnd() * 0.5; return Math.max(0.2, Math.min(1, v * 1.4)) })
}
const WAVE_N = 30

/**
 * การ์ดเพลง = ซองแผ่นเสียง + แผ่นที่โผล่ออกมาทางขวา
 * โค้งซ้อน: ซอง 16px (rounded-2xl) − ช่องว่างภายใน 8px (inset-2) = ชิ้นในซอง 8px (rounded-sm)
 * ขนาด: กล่อง aspect 1.3:1 → ซอง/แผ่นเป็นวงกลม/จัตุรัสสูงเต็มกล่อง กว้าง ~77% ที่เหลือ ~23% ให้แผ่นโผล่
 */
function TrackCard({ x, on, onPlay, nm, moods, tx }: {
  x: PubTrack; on: boolean; onPlay: () => void
  nm: (m: Mood) => string; moods: Mood[]; tx: ReturnType<typeof getT>
}) {
  const list = x.mood_ids.map((id) => moods.find((m) => m.id === id)).filter((m): m is Mood => !!m)
  const c = colorOf(list[0])
  const bars = useMemo(() => wave(x.video_id, WAVE_N), [x.video_id])
  const total = Math.max(1, x.duration_sec * 1000)
  const tilt = useRef<HTMLSpanElement>(null)

  // เอียงตามเมาส์ + แสงวาบ (ใช้คลาส .tilt/.tilt-sheen ใน globals.css ซึ่งปิดเองบนทัช/reduced-motion)
  const move = (e: PointerEvent<HTMLElement>) => {
    const el = tilt.current
    if (!el || e.pointerType !== 'mouse') return
    const r = el.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height
    el.dataset.active = '1'
    el.style.setProperty('--ry', `${(px - 0.5) * 9}deg`)
    el.style.setProperty('--rx', `${(0.5 - py) * 9}deg`)
    el.style.setProperty('--mx', `${px * 100}%`)
    el.style.setProperty('--my', `${py * 100}%`)
  }
  const leave = () => {
    const el = tilt.current
    if (!el) return
    delete el.dataset.active
    el.style.setProperty('--rx', '0deg')
    el.style.setProperty('--ry', '0deg')
  }

  return (
    <button type="button" onClick={onPlay} onPointerMove={move} onPointerLeave={leave}
      aria-pressed={on} aria-label={`${tx.music.playSong}: ${x.title}`}
      className="group block w-full text-left focus-visible:rounded-2xl">
      <span ref={tilt} className="tilt relative block aspect-[1.3/1] w-full">
        {/* แผ่นเสียง: อยู่หลังซอง โผล่ทางขวา เลื่อนออกเมื่อ hover / เล่นอยู่ แล้วหมุน */}
        <span aria-hidden data-on={on}
          className="absolute left-0 top-0 aspect-square h-full translate-x-[13%] transition-transform duration-500 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:translate-x-[28%] data-[on=true]:translate-x-[28%] motion-reduce:transition-none">
          <span className="vinyl-disc vinyl-spin relative block h-full w-full rounded-full"
            style={{ animationPlayState: on ? 'running' : 'paused' }}>
            <span className="vinyl-grooves absolute inset-0 rounded-full" />
            <img src={thumb(x.thumb_url, x.video_id)} alt="" loading="lazy" decoding="async"
              className="absolute inset-[31%] h-[38%] w-[38%] rounded-full object-cover" />
            <span className="vinyl-sheen absolute inset-0 rounded-full" />
          </span>
        </span>

        {/* ซอง: ปก + ไล่เงา + คลื่นเสียงฮุค */}
        <span className={`absolute left-0 top-0 aspect-square h-full overflow-hidden rounded-2xl bg-text/10 transition-shadow duration-300 ${on ? 'ring-2 ring-primary' : 'ring-1 ring-black/10'}`}
          style={{ boxShadow: `0 ${on ? 30 : 22}px ${on ? 46 : 36}px -24px rgb(${c} / ${on ? 0.85 : 0.5})` }}>
          <img src={thumb(x.thumb_url, x.video_id)} alt="" loading="lazy" decoding="async"
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.05] motion-reduce:transition-none motion-reduce:group-hover:scale-100" />
          <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/0 to-black/20" />
          <span aria-hidden className="tilt-sheen" />

          <span className="absolute left-2 top-2 rounded-sm bg-black/60 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white">{dur(x.duration_sec)}</span>

          {on && (
            <span aria-hidden className="absolute right-2 top-2 inline-flex h-5 items-end gap-[2px] rounded-sm bg-black/60 px-1.5 py-1 text-white">
              {[0.55, 1, 0.7].map((h, i) => (
                <span key={i} className="eq-bar w-[3px] rounded-full bg-current" style={{ height: `${h * 100}%`, animationDelay: `${i * 0.18}s` }} />
              ))}
            </span>
          )}

          <span aria-hidden className="absolute inset-0 grid place-items-center">
            <span className={`grid h-12 w-12 place-items-center rounded-full bg-primary pl-0.5 text-primary-fg shadow-xl transition duration-300 ${on ? 'scale-75 opacity-0' : 'scale-90 opacity-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100'}`}>
              <PlayIcon size={18} />
            </span>
          </span>

          {/* คลื่นเสียง: แท่งในช่วงฮุคสว่าง ที่เหลือหรี่ (ช่องว่างจากขอบซอง 8px → โค้ง 8px) */}
          <span aria-hidden className="absolute inset-x-2 bottom-2 flex h-9 items-end gap-[2px] rounded-sm bg-black/45 px-2 py-1.5">
            {bars.map((h, i) => {
              const at = ((i + 0.5) / WAVE_N) * total
              const inHook = at >= x.start_ms && at <= x.end_ms
              return <i key={i} className="flex-1 rounded-full" style={{ height: `${h * 100}%`, background: inHook ? '#fff' : 'rgb(255 255 255 / .32)' }} />
            })}
          </span>
        </span>
      </span>

      {/* ข้อความอยู่ใต้ซองเท่านั้น (กว้างเท่าซอง) แผ่นเสียงโผล่ทางขวาไม่ชนข้อความ */}
      <span className="mt-3.5 block max-w-[77%] px-0.5">
        <span className="block truncate font-serif text-[15px] font-bold leading-snug">{x.title}</span>
        <span className="block truncate text-xs text-text/70">{x.artist ?? '—'}</span>
        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text/70">
          {list.slice(0, 2).map((m) => (
            <span key={m.id} className="inline-flex items-center gap-1.5">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: `rgb(${colorOf(m)})` }} />{nm(m)}
            </span>
          ))}
        </span>
        <span className="mt-1 block text-[11px] tabular-nums text-text/60">
          {tx.music.hook} {clock(x.start_ms)}–{clock(x.end_ms)}{x.use_count > 0 && ` · ${tx.music.used(x.use_count)}`}
        </span>
      </span>
    </button>
  )
}

/* ------------------------------------------------------------------ */
/* เวที: แผ่นเสียงใหญ่ + เพลงเด่น (เพลงของวันนี้ / กำลังเล่น)             */
/* ------------------------------------------------------------------ */
function Stage({ x, label, isNow, onPlay, nm, moods, tx }: {
  x: PubTrack; label: string; isNow: boolean; onPlay: () => void
  nm: (m: Mood) => string; moods: Mood[]; tx: ReturnType<typeof getT>
}) {
  const list = x.mood_ids.map((id) => moods.find((m) => m.id === id)).filter((m): m is Mood => !!m)
  const c = colorOf(list[0])
  return (
    <section aria-label={label}
      className="relative overflow-hidden rounded-3xl bg-surface p-4 ring-1 ring-text/15 sm:p-5"
      style={{ backgroundImage: `radial-gradient(70% 130% at 0% 0%, rgb(${c} / .16), transparent 70%)` }}>
      <div className="grid items-center gap-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-7">
        {/* แผ่นเสียงเป็นปุ่มเล่น: หมุนเฉพาะตอนเพลงนี้กำลังเล่น (reduced-motion ปิดใน globals.css) */}
        <button type="button" onClick={onPlay} aria-pressed={isNow} aria-label={`${tx.music.playSong}: ${x.title}`}
          className="group relative mx-auto block h-40 w-40 shrink-0 rounded-full focus-visible:rounded-full sm:h-48 sm:w-48">
          <span aria-hidden className="vinyl-glow absolute inset-[8%] rounded-full" style={{ background: `rgb(${c})`, opacity: isNow ? 0.45 : 0.28 }} />
          <span aria-hidden className="vinyl-disc vinyl-spin relative block h-full w-full rounded-full"
            style={{ animationPlayState: isNow ? 'running' : 'paused' }}>
            <span className="vinyl-grooves absolute inset-0 rounded-full" />
            <img src={thumb(x.thumb_url, x.video_id)} alt="" decoding="async" className="absolute inset-[31%] h-[38%] w-[38%] rounded-full object-cover" />
            <span className="vinyl-sheen absolute inset-0 rounded-full" />
          </span>
          <span aria-hidden className="absolute inset-0 grid place-items-center">
            <span className={`grid h-12 w-12 place-items-center rounded-full bg-primary pl-0.5 text-primary-fg shadow-lg transition-opacity ${isNow ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'}`}>
              <PlayIcon size={18} />
            </span>
          </span>
        </button>

        <div className="min-w-0 space-y-3 text-center sm:text-left">
          <p className="flex items-center justify-center gap-2 text-xs font-medium text-text/70 sm:justify-start">
            {isNow && (
              <span aria-hidden className="inline-flex h-3 items-end gap-[2px] text-[rgb(var(--accent-text))]">
                {[0.55, 1, 0.7].map((h, i) => (
                  <span key={i} className="eq-bar w-[3px] rounded-full bg-current" style={{ height: `${h * 100}%`, animationDelay: `${i * 0.18}s` }} />
                ))}
              </span>
            )}
            {label}
          </p>
          <div>
            <h2 className="line-clamp-2 font-serif text-2xl font-bold leading-snug">{x.title}</h2>
            <p className="mt-0.5 truncate text-sm text-text/70">{x.artist ?? '—'}</p>
          </div>
          {list.length > 0 && (
            <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
              {list.slice(0, 3).map((m) => <MoodTag key={m.id} m={m} name={nm(m)} />)}
            </div>
          )}
          <div className="mx-auto max-w-sm space-y-1.5 sm:mx-0">
            <HookStrip x={x} />
            <p className="flex justify-between text-xs tabular-nums text-text/70">
              <span>{tx.music.hook} {clock(x.start_ms)}–{clock(x.end_ms)}</span>
              <span>{dur(x.duration_sec)}</span>
            </p>
          </div>
          <button type="button" onClick={onPlay} className="btn btn-primary min-h-[2.75rem] gap-2 px-6 sm:min-h-0">
            <PlayIcon size={12} />{tx.music.playSong}
          </button>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* หน้าหลัก                                                            */
/* ------------------------------------------------------------------ */
export function MusicHome({ locale, tracks, mine, moods, loggedIn, daily = null }: {
  locale: Locale; tracks: PubTrack[]; mine: MySug[]; moods: Mood[]; loggedIn: boolean
  /** เพลงของวัน (getDailyVinyl) ใช้เป็นเพลงเด่นบนเวทีก่อนผู้ใช้เลือกเอง */
  daily?: VinylData | null
}) {
  const tx = getT(locale)
  const uid = useId()
  // อ่านคำค้นจาก URL โดยตรง ไม่ต้องรอ page.tsx ส่งมา และกัน input เป็น undefined
  const q = (useSearchParams().get('q') ?? '').trim()
  const [tab, setTab] = useState<'lib' | 'mine'>('lib')
  const [mood, setMood] = useState<number | null>(null)
  const [sort, setSort] = useState<'popular' | 'newest'>('popular')
  const [playing, setPlaying] = useState<PubTrack | null>(null)

  const nm = (m: Mood) => (locale === 'th' ? m.name_th : m.name_en)
  const usedMoods = useMemo(() => {
    const ids = new Set(tracks.flatMap((x) => x.mood_ids))
    return moods.filter((m) => ids.has(m.id))
  }, [tracks, moods])

  const keys = useMemo(() => pubTrackSearchKeys(moods), [moods])

  const rows = useMemo(() => {
    // มี q → เรียงตามความเกี่ยวข้อง (fuzzy) ไม่มี q → ลำดับ popular เดิมจาก server
    const base = q ? searchItems(tracks, q, keys, { limit: 100 }) : tracks
    const r = mood === null ? base : base.filter((x) => x.mood_ids.includes(mood))
    return sort === 'newest' ? [...r].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)) : r
  }, [tracks, q, keys, mood, sort])

  // เพลงเด่นบนเวที: ที่ผู้ใช้เลือก > เพลงของวัน > ยอดนิยมอันดับแรก
  const dailyTrack = useMemo(() => {
    const v = daily?.track?.videoId
    return v ? tracks.find((t) => t.video_id === v) : undefined
  }, [daily, tracks])
  const featured = playing ?? dailyTrack ?? tracks[0] ?? null
  const stageLabel = playing ? tx.music.stageNow : dailyTrack ? tx.music.stageToday : tx.music.stageTop

  // ให้เล่นซ้ำจากต้นฮุคได้ แม้กดเพลงเดิมซ้ำ (key ของ MusicPlayer เปลี่ยน = สร้างเพลเยอร์ใหม่)
  const [nonce, setNonce] = useState(0)
  const play = (x: PubTrack) => { setPlaying(x); setNonce((n) => n + 1) }

  const statusBadge = (s: string) => {
    const [label, c] = s === 'approved' ? [tx.music.approved, 'bg-success/15 text-success']
      : s === 'rejected' ? [tx.music.rejected, 'bg-danger/15 text-danger-text']
        : [tx.music.pending, 'bg-c-accent/15 text-c-accent']
    return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${c}`}>{label}</span>
  }

  const card = (x: PubTrack) => (
    <TrackCard x={x} on={playing?.id === x.id} onPlay={() => play(x)} nm={nm} moods={moods} tx={tx} />
  )

  const chip = (on: boolean) =>
    `inline-flex min-h-[2.75rem] shrink-0 items-center gap-2 rounded-full px-3.5 text-sm font-medium ring-1 transition-colors focus-visible:rounded-full sm:min-h-[2.25rem] ${on ? 'ring-transparent' : 'ring-text/25 hover:bg-text/10'}`

  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-28">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold">{tx.music.title}</h1>
          <p className="mt-1 text-sm text-text/70">{tx.music.subtitle}</p>
        </div>
        <Link href={`/${locale}/music/suggest`} className="btn btn-primary">+ {tx.music.suggest}</Link>
      </div>

      <Segmented id={uid} label={tx.music.title} value={tab} onChange={setTab} className="max-w-md"
        items={[
          { v: 'lib', label: `${tx.music.library} (${tracks.length})` },
          { v: 'mine', label: `${tx.music.mine}${loggedIn ? ` (${mine.length})` : ''}` },
        ]} />

      <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${tab}`}>
        {tab === 'lib' && (
          <section className="space-y-5">
            {!q && featured && (
              <Stage x={featured} label={stageLabel} isNow={playing?.id === featured.id}
                onPlay={() => play(featured)} nm={nm} moods={moods} tx={tx} />
            )}

            <div className="flex flex-wrap items-center gap-3">
              <SearchBox
                initial={q}
                placeholder={tx.music.search}
                clearLabel={tx.music.clearSearch}
                className="min-w-0 flex-1 sm:max-w-sm"
              />
              <Select
                className="w-full sm:ml-auto sm:w-44"
                ariaLabel={tx.music.sort}
                value={sort}
                onChange={(v) => setSort(v === 'newest' ? 'newest' : 'popular')}
                options={[{ value: 'popular', label: tx.music.popular }, { value: 'newest', label: tx.music.newest }]}
              />
            </div>

            {usedMoods.length > 0 && (
              <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 py-2 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
                <button type="button" onClick={() => setMood(null)} aria-pressed={mood === null}
                  style={mood === null ? { background: 'rgb(var(--text) / .12)', boxShadow: 'inset 0 0 0 1.5px rgb(var(--text) / .55)' } : undefined}
                  className={chip(mood === null)}>{tx.music.allMoods}</button>
                {usedMoods.map((m) => {
                  const on = mood === m.id
                  const c = colorOf(m)
                  return (
                    <button type="button" key={m.id} onClick={() => setMood(on ? null : m.id)} aria-pressed={on}
                      style={on ? { background: `rgb(${c} / .2)`, boxShadow: `inset 0 0 0 1.5px rgb(${c} / .75)` } : undefined}
                      className={chip(on)}>
                      <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: `rgb(${c})` }} />{nm(m)}
                    </button>
                  )
                })}
              </div>
            )}

            {q ? (
              <SearchResults
                items={rows}
                query={q}
                getKey={(x) => x.id}
                listClassName="mt-4 grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 sm:gap-x-5"
                clearHref={buildHref(`/${locale}/music`, {})}
                renderItem={card}
                labels={{
                  summary: (n, query) => tx.music.searchSummary(n, query),
                  empty: (query) => tx.music.searchEmpty(query),
                  emptyHint: tx.music.searchEmptyHint,
                  clear: tx.music.clearSearch,
                }}
              />
            ) : rows.length === 0 ? (
              <Empty title={tx.music.emptyLib} sub={tx.music.emptyLibSub} />
            ) : (
              <div className="space-y-3">
                <h2 className="font-serif text-lg font-bold">{tx.music.listTitle(rows.length)}</h2>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-9 sm:grid-cols-3 sm:gap-x-5">
                  {rows.map((x) => <li key={x.id}>{card(x)}</li>)}
                </ul>
              </div>
            )}
          </section>
        )}

        {tab === 'mine' && (
          <section>
            {!loggedIn ? (
              <Empty title={tx.music.loginHint} sub="" cta={<Link href={`/${locale}/login`} className="btn btn-primary mt-2">{tx.login}</Link>} />
            ) : mine.length === 0 ? (
              <Empty title={tx.music.emptyMine} sub={tx.music.emptyMineSub}
                cta={<Link href={`/${locale}/music/suggest`} className="btn btn-primary mt-2">+ {tx.music.suggest}</Link>} />
            ) : (
              <ul className="space-y-2">
                {mine.map((s) => (
                  <li key={s.id} className="flex items-stretch gap-3 rounded-xl p-2 ring-1 ring-text/15">
                    {/* การ์ด 12 − ช่องว่าง 8 = ปก 4px */}
                    <img src={thumb(s.thumb_url, s.video_id)} alt="" loading="lazy" decoding="async" className="h-14 w-24 shrink-0 self-stretch rounded bg-text/10 object-cover" />
                    <div className="min-w-0 flex-1 self-center">
                      <p className="truncate text-sm font-medium">{s.title ?? s.video_id}</p>
                      <p className="truncate text-xs text-text/70">{s.artist ?? '—'} · <span suppressHydrationWarning>{ago(s.created_at, locale)}</span></p>
                      {s.status === 'rejected' && s.reason && (
                        <p className="mt-1 text-xs text-danger-text">{tx.music.reasonLabel}: {s.reason}</p>
                      )}
                    </div>
                    <span className="self-center">{statusBadge(s.status)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {playing && (
        <MusicPlayer
          key={`${playing.id}-${nonce}`}
          track={{
            videoId: playing.video_id,
            title: playing.title,
            artist: playing.artist,
            startSec: playing.start_ms / 1000,
            endSec: playing.end_ms / 1000,
            durationSec: playing.duration_sec,
          }}
          locale={locale}
          autoplay
        />
      )}
    </div>
  )
}