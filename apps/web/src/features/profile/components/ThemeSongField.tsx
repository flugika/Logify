'use client'
// ส่วน "เพลงประจำตัว" ในหน้าตั้งค่า: แสดงเพลงที่เลือก + เปลี่ยน/ลบ (ยังไม่บันทึกจนกด Save)
// ตัวเลือก 2 ขั้นเหมือนหน้า music: ① เลือกเพลง (1 เพลง = 1 แถว) → ② เลือก hook + ฟังตัวอย่าง
import { useEffect, useMemo, useRef, useState } from 'react'
import { Modal } from '@/components/ui/Modal'
import { searchItems, type FuzzyKey } from '@/lib/search'
import { useYouTubeClip } from '@/features/music/lib/use-youtube-clip'
import { getT } from '@/lib/i18n/t'
import type { Locale } from '@/lib/i18n'
import { listThemeClips } from '../lib/actions'
import type { ThemeClip } from '../lib/theme-clip'
import { ThemeVinyl } from '../../music/components/ThemeVinyl'
import { Marquee } from './ThemeSongCard'

const PAGE = 30
const mmss = (ms: number) => {
  const s = Math.round(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
const range = (c: ThemeClip) => `${mmss(c.start_ms)}–${mmss(c.end_ms)}`

type Group = { key: string; title: string; artist: string | null; thumb: string | null; clips: ThemeClip[] }
const KEYS: FuzzyKey<Group>[] = [{ get: (g) => g.title }, { get: (g) => g.artist ?? '', weight: 0.8 }]

// รวม clip ของเพลงเดียวกัน (video เดียวกัน) เป็นแถวเดียว · ฮุคหลักขึ้นก่อน
function groupClips(items: ThemeClip[]): Group[] {
  const m = new Map<string, Group>()
  for (const c of items) {
    const g = m.get(c.video_id) ?? { key: c.video_id, title: c.title, artist: c.artist, thumb: c.thumb_url, clips: [] }
    g.clips.push(c)
    m.set(c.video_id, g)
  }
  for (const g of m.values()) g.clips.sort((a, b) => +b.is_default - +a.is_default || a.start_ms - b.start_ms)
  return [...m.values()]
}

const NoteIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
  </svg>
)
const Chevron = ({ back = false }: { back?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
    <path d={back ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
  </svg>
)
const SearchIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
    <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
  </svg>
)

/** ฟังตัวอย่างช่วง hook: กดแล้วโหลดวิดีโอ (มองเห็นตลอดที่เปิด) เล่นตามช่วงแล้วหยุดที่ปลายช่วง */
function HookPreview({ clip, locale }: { clip: ThemeClip; locale: Locale }) {
  const t = getT(locale)
  const [armed, setArmed] = useState(false)
  const started = useRef(false)
  const yt = useYouTubeClip({ videoId: clip.video_id, enabled: armed, fallbackMs: clip.duration_sec * 1000, errorText: t.profileDict.songUnavailable })
  const { ready, playing, progress, duration, seekMs, pause } = yt

  useEffect(() => {
    if (!armed) { started.current = false; return }
    if (ready && !started.current) { started.current = true; if (clip.start_ms > 0) seekMs(clip.start_ms) }
  }, [armed, ready, clip.start_ms, seekMs])

  useEffect(() => {
    if (!playing || clip.end_ms <= clip.start_ms) return
    const id = setInterval(() => {
      const d = duration()
      if (d && progress() * d >= clip.end_ms) { seekMs(clip.start_ms); pause() }
    }, 400)
    return () => clearInterval(id)
  }, [playing, clip.start_ms, clip.end_ms, duration, progress, seekMs, pause])

  return (
    <div className="space-y-3">
      <button type="button" aria-pressed={armed} onClick={() => setArmed((a) => !a)} className="btn btn-ghost btn-sm touch-manipulation gap-2 max-sm:min-h-10">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
          {armed ? <rect x="6" y="6" width="12" height="12" rx="2" /> : <path d="M8 5v14l11-7z" />}
        </svg>
        {armed ? t.articles.stopPreview : t.articles.previewHook}
      </button>
      {armed && (
        <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black ring-1 ring-black/20">
          <div ref={yt.hostRef} className="absolute inset-0 [&_iframe]:pointer-events-none [&_iframe]:h-full [&_iframe]:w-full" />
          {yt.error && <p role="alert" className="absolute inset-0 z-[2] grid place-items-center bg-black px-6 text-center text-sm text-white/85">{yt.error}</p>}
        </div>
      )}
    </div>
  )
}

type Props = { locale: Locale; clip: ThemeClip | null; onChange: (c: ThemeClip | null) => void; disabled?: boolean }

export function ThemeSongField({ locale, clip, onChange, disabled }: Props) {
  const t = getT(locale)
  const p = t.profileDict
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<ThemeClip[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [q, setQ] = useState('')
  const [drill, setDrill] = useState<string | null>(null) // key ของเพลงที่กดเข้าไปเลือก hook
  const [sel, setSel] = useState<string | null>(null)
  const [shown, setShown] = useState(PAGE)

  useEffect(() => {
    if (!open || items) return
    let dead = false
    setFailed(false)
    listThemeClips().then((r) => { if (!dead) setItems(r) }).catch(() => { if (!dead) setFailed(true) })
    return () => { dead = true }
  }, [open, items])

  const openPicker = () => { setSel(clip?.id ?? null); setDrill(null); setQ(''); setShown(PAGE); setFailed(false); setOpen(true) }
  const groups = useMemo(() => (items ? groupClips(items) : []), [items])
  const found = useMemo(() => searchItems(groups, q.trim(), KEYS, { limit: 200 }), [groups, q])
  const group = drill ? groups.find((g) => g.key === drill) ?? null : null
  const picked = group?.clips.find((c) => c.id === sel) ?? null

  const enter = (g: Group) => {
    setDrill(g.key)
    setSel(g.clips.find((c) => c.id === clip?.id)?.id ?? g.clips[0].id) // ค่าเดิมถ้าอยู่ในเพลงนี้ ไม่งั้นฮุคหลัก
  }
  const hookText = (c: ThemeClip) => [c.label, range(c)].filter(Boolean).join(' · ')
  const hooksN = (n: number) => `${n} ${n === 1 ? t.articles.hookOne : t.articles.hookMany}`
  const btn = 'btn btn-ghost btn-sm touch-manipulation max-sm:min-h-10'

  return (
    <div className="space-y-3">
      <p className="text-xs text-text/70">{p.themeSongHint}</p>

      {clip ? (
        <div className="flex items-center gap-3 rounded-2xl bg-text/[0.06] p-3 ring-1 ring-text/10">
          <ThemeVinyl thumb={clip.thumb_url} className="w-14" />
          <div className="min-w-0 flex-1">
            <Marquee text={clip.title} className="font-serif text-base font-bold leading-snug sm:text-lg" />
            {clip.artist && <Marquee text={clip.artist} className="text-sm text-text/75" />}
            <p className="mt-0.5 text-xs tabular-nums text-text/60">{hookText(clip)}</p>
            {!clip.playable && <p className="text-xs text-[rgb(var(--danger-text))]">{p.songUnavailable}</p>}
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
            <button id="theme-song-btn" type="button" disabled={disabled} onClick={openPicker} className={btn}>{p.changeSong}</button>
            <button type="button" disabled={disabled} onClick={() => onChange(null)} className={btn}>{p.removeSong}</button>
          </div>
        </div>
      ) : (
        <button
          id="theme-song-btn"
          type="button"
          disabled={disabled}
          onClick={openPicker}
          className="w-full touch-manipulation rounded-xl border border-dashed border-text/30 px-3 py-3 text-sm text-text/70 transition-colors hover:border-text/60 hover:text-text disabled:opacity-40 max-sm:min-h-11"
        >
          {p.chooseSong}
        </button>
      )}

      <Modal
        isOpen={open}
        onClose={() => setOpen(false)}
        size="lg"
        icon={<NoteIcon />}
        title={p.chooseSong.replace(/^\+\s*/, '')}
        description={group ? t.articles.chooseHook : p.themeSongHint}
        closeLabel={p.close}
        cancelText={p.cancel}
        confirmText={p.useThisSong}
        isConfirmDisabled={!picked}
        onConfirm={group ? () => { if (picked) onChange(picked) } : undefined}
      >
        {group ? (
          /* ② เลือก hook ของเพลงนี้ */
          <div className="space-y-4">
            <button type="button" onClick={() => setDrill(null)} className="btn btn-ghost btn-sm touch-manipulation border-transparent max-sm:min-h-10">
              <Chevron back />{p.backToSongs}
            </button>

            <div className="flex items-center gap-4 rounded-2xl bg-text/[0.05] p-3.5">
              <ThemeVinyl thumb={group.thumb} spinning className="w-20 sm:w-24" />
              <div className="min-w-0">
                <p className="truncate font-serif text-lg font-bold leading-snug">{group.title}</p>
                {group.artist && <p className="truncate text-sm text-text/70">{group.artist}</p>}
                <p className="mt-1 text-xs text-text/60">{hooksN(group.clips.length)}</p>
              </div>
            </div>

            <div>
              <p id="hook-label" className="mb-2 text-sm font-medium text-text/80">{t.articles.chooseHook}</p>
              <div role="radiogroup" aria-labelledby="hook-label" className="flex flex-wrap gap-2">
                {group.clips.map((c) => {
                  const on = c.id === sel
                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setSel(c.id)}
                      className={`btn btn-sm touch-manipulation gap-2 max-sm:min-h-10 ${on ? 'btn-primary' : 'btn-ghost'}`}
                    >
                      <span>{c.is_default ? '★ ' : ''}{c.label || 'Hook'}</span>
                      <span className="text-xs tabular-nums opacity-75">{range(c)}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {picked && <HookPreview key={picked.id} clip={picked} locale={locale} />}
          </div>
        ) : (
          /* ① เลือกเพลง: 1 เพลง = 1 แถว */
          <>
            <div className="relative">
              <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-text/50"><SearchIcon /></span>
              <input
                type="text"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                aria-label={p.searchSongs}
                placeholder={p.searchSongs}
                value={q}
                onChange={(e) => { setQ(e.target.value); setShown(PAGE) }}
                className="w-full rounded-full bg-bg py-2.5 pl-11 pr-4 text-sm ring-1 ring-text/15 placeholder:text-text/50 hover:ring-text/25 focus:ring-text/40"
              />
            </div>

            {failed ? (
              <p role="alert" className="text-sm text-[rgb(var(--danger-text))]">{p.songsLoadFailed}</p>
            ) : !items ? (
              <p role="status" className="py-6 text-center text-sm text-text/70">{p.loadingSongs}</p>
            ) : found.length === 0 ? (
              <p className="py-6 text-center text-sm text-text/70">{p.noSongsFound}</p>
            ) : (
              <>
                <ul className="space-y-2">
                  {found.slice(0, shown).map((g) => {
                    const current = g.clips.some((c) => c.id === clip?.id)
                    return (
                      <li key={g.key}>
                        <button
                          type="button"
                          onClick={() => enter(g)}
                          className={`group flex w-full touch-manipulation items-center gap-3.5 rounded-2xl p-2.5 text-left ring-1 transition active:scale-[0.99] max-sm:min-h-[4.5rem] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none motion-reduce:active:scale-100 ${current ? 'bg-primary/10 ring-primary/50' : 'ring-text/10 hover:bg-text/[0.06] hover:ring-text/25'}`}
                        >
                          <ThemeVinyl thumb={g.thumb} spinning="hover" className="w-12 sm:w-14" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-semibold">{g.title}</span>
                            <span className="block truncate text-xs text-text/70">{g.artist ?? '—'}</span>
                          </span>
                          {current && <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">{p.currentSong}</span>}
                          <span className="hidden shrink-0 text-xs tabular-nums text-text/70 sm:block">{hooksN(g.clips.length)}</span>
                          <span className="text-text/50 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"><Chevron /></span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {found.length > shown && (
                  <button type="button" onClick={() => setShown((n) => n + PAGE)} className="btn btn-ghost btn-sm mx-auto max-sm:min-h-10">{p.showMore}</button>
                )}
              </>
            )}
          </>
        )}
      </Modal>
    </div>
  )
}