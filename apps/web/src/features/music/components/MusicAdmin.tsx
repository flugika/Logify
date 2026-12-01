'use client'
/* eslint-disable @next/next/no-img-element, @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps */
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { approveSuggestion, rejectSuggestion, saveClip, setTrackEnabled, deleteTracks, updateTrackMeta } from '@/features/music/lib/admin'
import { HookEditor, Preview, fmt } from '@/features/music/components/HookEditor'
import { SearchBox } from '@/components/ui/search/SearchBox'
import { Select } from '@/components/ui/Select'
import { searchItems } from '@/lib/search'
import type { Locale } from '@/lib/i18n'
import { Mood } from '@/lib/types'
import { getT, T } from '@/lib/i18n/t'
import { TrackNameFields } from './TrackNameFields'
import { parseTitle } from '../lib/parse-title'
import { trackSearchKeys } from '../lib/search'
import { DefaultMark } from './DefaultMark'
import { Sug, St, Track, Clip } from '../types'
import { HOOK_MIN_MS, HOOK_MAX_MS } from '../lib/hook-limits'

type H = { s: number; e: number; label: string }

/* ------------------------------------------------------------------ */
/* helpers + UI เล็กๆ                                                  */
/* ------------------------------------------------------------------ */
const thumb = (url: string | null, v: string) => url || `https://i.ytimg.com/vi/${v}/mqdefault.jpg`
const dur = (sec: number | null) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : null)
const ago = (iso: string, l: Locale) => {
  const m = Math.max(1, Math.round((Date.now() - +new Date(iso)) / 60000)), f = new Intl.RelativeTimeFormat(l, { numeric: 'auto' })
  return m < 60 ? f.format(-m, 'minute') : m < 1440 ? f.format(-Math.round(m / 60), 'hour') : f.format(-Math.round(m / 1440), 'day')
}
const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

/** เวลาสัมพัทธ์: เรนเดอร์หลัง mount เพื่อไม่ชน hydration */
function Ago({ iso, l }: { iso: string; l: Locale }) {
  const [t, setT] = useState('')
  useEffect(() => setT(ago(iso, l)), [iso, l])
  return <time dateTime={iso}>{t}</time>
}

/** รูปปก: lazy + สำรองเมื่อวิดีโอถูกลบ */
function Cover({ url, v, className = '' }: { url: string | null; v: string; className?: string }) {
  const [bad, setBad] = useState(false)
  if (bad) return <span aria-hidden className={`flex items-center justify-center bg-text/10 text-text/50 ${className}`}><Ic n="music" size={18} /></span>
  return <img src={thumb(url, v)} alt="" loading="lazy" decoding="async" onError={() => setBad(true)} className={`bg-text/10 object-cover ${className}`} />
}

/** แถบ URL state: อัปเดตพารามิเตอร์โดยไม่เลื่อนหน้าและไม่ยิง request ไป server */
function useUrlState() {
  const pathname = usePathname()
  const sp = useSearchParams()
  const set = useCallback((patch: Record<string, string | null>) => {
    const n = new URLSearchParams(window.location.search)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') n.delete(k)
      else n.set(k, v)
    }
    const qs = n.toString()
    window.history.replaceState(null, '', qs ? `${pathname}?${qs}` : pathname)
  }, [pathname])
  return { sp, set }
}

const ICON: Record<string, string> = {
  ok: 'M5 12.5l4.5 4.5L19 7.5',
  bad: 'M6 6l12 12M18 6L6 18',
  warn: 'M12 7v6m0 4h.01',
  back: 'M15 5l-7 7 7 7',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  link: 'M14 4h6v6m0-6L10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  music: 'M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3M19 16a3 3 0 1 1-3-3',
  inbox: 'M4 13l2-8h12l2 8M4 13v6h16v-6M4 13h5l1 2h4l1-2h5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3',
  play: 'M8 5v14l11-7z',
}
const Ic = ({ n, size = 14, className = '' }: { n: keyof typeof ICON; size?: number; className?: string }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden className={`shrink-0 ${className}`}><path d={ICON[n]} /></svg>
)

const TONE = {
  warn: 'bg-c-accent/15 text-c-accent',
  bad: 'bg-danger/15 text-danger-text',
  info: 'bg-primary/10 text-primary',
  ok: 'bg-success/15 text-success',
  mute: 'bg-text/10 text-text/70',
}
const Badge = ({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium leading-4 ${TONE[tone]}`}>{children}</span>
)
const Count = ({ n, active }: { n: number; active?: boolean }) => (
  <span className={`ml-1.5 inline-block min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] font-semibold leading-5 tabular-nums
    ${active ? 'bg-primary-fg/20' : 'bg-text/10'}`}>{n}</span>
)

const btnPrimary = 'btn btn-primary'
const btnGhost = 'btn btn-ghost'
const btnDanger = 'btn btn-danger'
const btnDangerSolid = 'btn btn-danger-solid'

function Segmented<V extends string>({ id, label, value, onChange, items }: {
  id: string; label: string; value: V; onChange: (v: V) => void; items: { v: V; label: React.ReactNode }[]
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = items.length
    const to = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n
      : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (to < 0) return
    e.preventDefault()
    refs.current[to]?.focus()
    onChange(items[to].v)
  }
  return (
    <div role="tablist" aria-label={label} className="grid gap-0.5 rounded-full bg-text/10 p-0.5 text-sm" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0,1fr))` }}>
      {items.map((it, i) => {
        const on = value === it.v
        return (
          <button key={it.v} ref={(el) => { refs.current[i] = el }} type="button" role="tab" id={`${id}-tab-${it.v}`}
            aria-selected={on} aria-controls={`${id}-panel`} tabIndex={on ? 0 : -1}
            onClick={() => onChange(it.v)} onKeyDown={(e) => onKey(e, i)}
            className={`whitespace-nowrap rounded-full px-3 py-2 transition active:scale-95 focus-visible:rounded-full ${on ? 'bg-primary font-medium text-primary-fg shadow-sm hover:bg-[rgb(var(--primary-hover))] hover:shadow-md' : 'text-text/70 hover:bg-text/10 hover:text-text'}`}>
            {it.label}
          </button>
        )
      })}
    </div>
  )
}

function Check({ tone, children, sub }: { tone: 'ok' | 'warn' | 'bad'; children: React.ReactNode; sub?: React.ReactNode }) {
  const c = tone === 'ok' ? 'bg-success/20 text-success'
    : tone === 'warn' ? 'bg-c-accent/20 text-c-accent' : 'bg-danger/20 text-danger-text'
  return (
    <li className="flex gap-2.5 text-sm">
      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${c}`}>
        <Ic n={tone === 'ok' ? 'ok' : tone === 'bad' ? 'bad' : 'warn'} size={12} />
      </span>
      <span className="min-w-0 flex-1">{children}{sub && <span className="mt-0.5 block text-xs text-text/70">{sub}</span>}</span>
    </li>
  )
}

const Empty = ({ icon = 'inbox', children, sub, action }: { icon?: keyof typeof ICON; children: React.ReactNode; sub?: string; action?: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-text/30 px-6 py-12 text-center">
    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-text/10 text-text/70"><Ic n={icon} size={20} /></span>
    <p className="text-sm font-medium">{children}</p>
    {sub && <p className="text-xs text-text/70">{sub}</p>}
    {action}
  </div>
)

function ConfirmDialog({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const tid = useId()
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const q = () => Array.from(box.current?.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input, [tabindex]:not([tabindex="-1"])') ?? [])
    q()[0]?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
      if (e.key !== 'Tab') return
      const f = q()
      if (!f.length) return
      const first = f[0], last = f[f.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); prev?.focus() }
  }, [])
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={tid} className="w-full max-w-sm space-y-3 rounded-2xl bg-surface p-5 shadow-xl ring-1 ring-text/15">
        <h3 id={tid} className="font-serif text-lg font-bold">{title}</h3>
        {children}
      </div>
    </div>
  )
}

const checkbox = 'h-5 w-5 shrink-0 cursor-pointer accent-[rgb(var(--primary))]'
const CheckHit = ({ children }: { children: React.ReactNode }) => (
  <span className="relative flex h-11 w-11 shrink-0 items-center justify-center self-center">{children}</span>
)

/** ตัวเลือกอารมณ์ (สูงสุด 3) ใช้ร่วมกันระหว่างหน้าอนุมัติคำขอกับหน้าแก้เพลงในคลัง */
function MoodPicker({ moods, value, onChange, locale }: {
  moods: Mood[]; value: number[]; onChange: (v: number[]) => void; locale: Locale
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {moods.map((m) => {
        const on = value.includes(m.id)
        const full = !on && value.length >= 3
        const c = `var(--c-${(m as any).color_token || 'accent'}, var(--c-accent))`
        return (
          <button type="button" key={m.id} aria-pressed={on} disabled={full}
            onClick={() => onChange(on ? value.filter((z) => z !== m.id) : [...value, m.id])}
            style={on ? { background: `rgb(${c} / .2)`, boxShadow: `inset 0 0 0 1.5px rgb(${c} / .75)` } : undefined}
            className={`inline-flex min-h-[2.25rem] items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium ring-1 transition focus-visible:rounded-full disabled:cursor-not-allowed disabled:opacity-40 ${on ? 'ring-transparent' : 'ring-text/25 hover:bg-text/10'}`}>
            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: `rgb(${c})` }} />
            {locale === 'th' ? m.name_th : m.name_en}
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* รายละเอียดคำขอ = "เวทีรีวิว"                                         */
/* ------------------------------------------------------------------ */
function Detail({ s, moods, locale, tx, onDone, onBack }: {
  s: Sug; moods: Mood[]; locale: Locale; tx: T; onDone: (id: string, kind: 'approve' | 'reject') => void; onBack: () => void
}) {
  const durMs = Math.max(1, s.duration_sec ?? 300) * 1000
  const [names, setNames] = useState(() => {
    const p = parseTitle(s.title ?? '', s.artist)
    return { artist: p.artist || s.artist || '', title: p.song || s.title || '' }
  })
  const [hooks, setHooks] = useState<H[]>([
    { s: Math.min(s.start_ms, durMs - 1000), e: Math.min(s.end_ms, durMs), label: 'Hook' },
  ])
  const [moodIds, setMoodIds] = useState<number[]>((s.mood_ids ?? []).map(Number))
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [pending, go] = useTransition()
  const [cur, setCur] = useState(0)
  const h = hooks[cur]
  const patch = (p: Partial<H>) => setHooks((hs) => hs.map((y, i) => (i === cur ? { ...y, ...p } : y)))

  // Scroll detail view to top whenever suggestion ID changes or mounts
  useEffect(() => {
    document.getElementById('music-detail-panel')?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }, [s.id])

  const addHook = () => {
    const last = hooks[hooks.length - 1]
    const st = Math.min(last.e, durMs - 1000)
    setHooks([...hooks, { s: st, e: Math.min(st + 30000, durMs), label: `Hook ${hooks.length + 1}` }])
    setCur(hooks.length)
  }
  const removeHook = (i: number) => {
    setHooks((hs) => hs.filter((_, j) => j !== i))
    setCur((c) => (i < c ? c - 1 : Math.min(c, hooks.length - 2)))
  }

  const same = s.dups.find((d) => d.kind === 'same_video')
  const similar = s.dups.filter((d) => d.kind === 'similar')
  const tok = (m: Mood) => (m as any).color_token || 'accent'
  const isPending = s.status === 'pending' || s.status === 'duplicate'
  const lenOk = hooks.every((y) => y.e - y.s >= HOOK_MIN_MS && y.e - y.s <= HOOK_MAX_MS)
  const blocked = s.embeddable === false ? tx.musicAdmin.blockedEmbed
    : moodIds.length < 1 ? tx.musicAdmin.blockedMood
      : !names.title.trim() ? tx.musicAdmin.nameRequired : ''

  const done = (kind: 'approve' | 'reject') => (r: { ok: boolean; error?: string }) =>
    (r.ok ? onDone(s.id, kind) : setErr(r.error ?? tx.musicAdmin.failed))
  const approve = () => go(async () => done('approve')(await approveSuggestion({
    id: s.id, videoId: s.video_id, moods: moodIds,
    title: names.title.trim(), artist: names.artist.trim(),
    hooks: hooks.map((y) => ({ start: y.s, end: y.e, label: y.label })),
  })))
  const reject = () => go(async () => done('reject')(await rejectSuggestion(s.id, reason.trim() || tx.musicAdmin.bulkReason)))

  const firstMood = moods.find((m) => m.id === moodIds[0])
  useEffect(() => {
    if (!isPending || !firstMood) return
    const root = document.documentElement
    const cs = getComputedStyle(root)
    const c = (t: string) => cs.getPropertyValue(`--c-${t}`).trim()
    const a = c(tok(firstMood)) || c('accent')
    if (!a) return
    root.style.setProperty('--ambient-color', `rgb(${a})`)
    root.style.setProperty('--ambient-color-2', `rgb(${c('plum') || a})`)
    return () => { root.style.removeProperty('--ambient-color'); root.style.removeProperty('--ambient-color-2') }
  }, [firstMood?.id, isPending])

  const approveRef = useRef(approve)
  approveRef.current = approve
  useEffect(() => {
    if (!isPending) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' && rejecting) { setRejecting(false); return }
      if (isTyping(e.target) || rejecting) return
      if (e.key === 'a' || e.key === 'A') { if (!blocked && !pending) { e.preventDefault(); approveRef.current() } }
      else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); setRejecting(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isPending, rejecting, blocked, pending])

  const sectionTitle = (t: string, hint?: string) => (
    <div className="flex items-baseline gap-2"><h3 className="text-sm font-semibold">{t}</h3>{hint && <span className="text-xs text-text/70">{hint}</span>}</div>
  )

  return (
    <div className="flex flex-col">
      <div className="space-y-6 p-4 sm:p-6">
        <div className="space-y-2">
          <button type="button" onClick={onBack} className="btn btn-ghost btn-sm border-transparent lg:hidden">
            <Ic n="back" size={16} />{tx.musicAdmin.back}
          </button>
          <div className="flex items-center gap-4">
            <div aria-hidden className="relative hidden h-24 w-24 shrink-0 sm:block">
              <span className="vinyl-glow absolute inset-0 rounded-full" />
              <span className="vinyl-disc vinyl-spin relative block h-full w-full rounded-full">
                <span className="vinyl-grooves absolute inset-0 rounded-full" />
                <img src={thumb(s.thumb_url, s.video_id)} alt="" className="absolute inset-[31%] h-[38%] w-[38%] rounded-full object-cover" />
                <span className="vinyl-sheen absolute inset-0 rounded-full" />
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="font-serif text-xl font-bold leading-snug">{s.title ?? s.video_id}</h2>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-text/70">
                <span>{s.artist ?? '—'}</span>
                <span aria-hidden>·</span>
                <span>{tx.musicAdmin.by} {s.by?.pen_name ?? '?'} <span className="text-text/70">@{s.by?.username}</span></span>
                <span aria-hidden>·</span>
                <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-text">
                  {tx.musicAdmin.open}<Ic n="link" size={12} />
                </a>
              </p>
            </div>
          </div>
          {s.waiting > 0 && (
            <p className="flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
              <Ic n="clock" size={16} />{tx.musicAdmin.waitingLong(s.waiting)}
            </p>
          )}
        </div>

        <section aria-label={tx.musicAdmin.checks} className="space-y-2.5 rounded-xl bg-text/[0.05] p-3.5">
          {sectionTitle(tx.musicAdmin.checks)}
          <ul className="space-y-2">
            {s.embeddable === false ? <Check tone="bad">{tx.musicAdmin.badEmbed}</Check>
              : s.embeddable === null ? <Check tone="warn">{tx.musicAdmin.unkEmbed}</Check>
                : <Check tone="ok">{tx.musicAdmin.okEmbed}</Check>}
            {same && <Check tone="warn" sub={tx.musicAdmin.mergeHint}>{tx.musicAdmin.sameVideo}</Check>}
            {similar.length > 0 && (
              <Check tone="warn" sub={tx.musicAdmin.simHint}>
                {tx.musicAdmin.similarT}
                <span className="mt-1.5 block space-y-1">
                  {similar.map((d) => (
                    <a key={d.track_id} href={`https://www.youtube.com/watch?v=${d.provider_track_id}`} target="_blank" rel="noreferrer"
                      className="flex justify-between gap-3 text-xs underline-offset-2 hover:underline">
                      <span className="truncate">{d.title}{d.artist ? ` – ${d.artist}` : ''}</span>
                      <span className="shrink-0 tabular-nums text-text/70">{Math.round(d.score * 100)}%</span>
                    </a>
                  ))}
                </span>
              </Check>
            )}
            {!same && similar.length === 0 && <Check tone="ok">{tx.musicAdmin.okDup}</Check>}
            {isPending && (lenOk ? <Check tone="ok">{tx.musicAdmin.okLen}</Check> : <Check tone="warn">{tx.musicAdmin.badLen}</Check>)}
          </ul>
          {s.ai_verdict && (
            <details className="text-sm">
              <summary className="cursor-pointer text-text/70">{tx.musicAdmin.ai}</summary>
              <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-text/10 p-2 text-xs">
                {typeof s.ai_verdict === 'string' ? s.ai_verdict : JSON.stringify(s.ai_verdict, null, 2)}
              </pre>
            </details>
          )}
        </section>

        {s.note && (
          <div className="rounded-xl border border-text/10 p-3.5 text-sm">
            <div className="text-xs text-text/70">{tx.musicAdmin.note}</div>
            <p className="mt-1 whitespace-pre-wrap">{s.note}</p>
          </div>
        )}

        {isPending && (
          <section className="space-y-3">
            {sectionTitle(tx.musicAdmin.nameSection)}
            <TrackNameFields rawTitle={s.title} channel={s.artist} locale={locale} onChange={setNames} />
          </section>
        )}

        <section className="space-y-3">
          {sectionTitle(tx.musicAdmin.step1)}
          {isPending ? (
            <>
              <div className="flex flex-wrap gap-2">
                {hooks.map((y, i) => (
                  <span key={i} className={`inline-flex items-center rounded-full border text-xs tabular-nums ${cur === i ? 'border-primary bg-primary/10' : 'border-text/30'}`}>
                    <button type="button" onClick={() => setCur(i)} aria-pressed={cur === i} className="rounded-l-full px-3 py-2 transition-colors hover:bg-text/10">
                      {i === 0 && !same && <DefaultMark label={tx.musicAdmin.defaultHook} className="mr-1.5 align-[-1px]" />}
                      {y.label} · {fmt(y.s)}–{fmt(y.e)}
                    </button>
                    {hooks.length > 1 && (
                      <button type="button" onClick={() => removeHook(i)} aria-label={`${tx.musicAdmin.delete} ${y.label}`} className="rounded-r-full py-2 pl-1 pr-3 text-text/60 transition-colors hover:bg-text/10 hover:text-text">×</button>
                    )}
                  </span>
                ))}
                <button type="button" onClick={addHook} className="btn btn-ghost btn-sm border-dashed">+ {tx.musicAdmin.addClip}</button>
              </div>
              <HookEditor videoId={s.video_id} durationMs={durMs} start={h.s} end={h.e}
                onChange={(a, b) => patch({ s: a, e: b })} labels={tx.musicHook} tailLabel={tx.musicAdmin.tailLabel} decoNote={tx.musicAdmin.decoNote} />
              <label className="flex items-center gap-2 text-sm">
                <span className="text-text/70">{tx.musicAdmin.label}</span>
                <input value={h.label} maxLength={40} onChange={(e) => patch({ label: e.target.value })}
                  className="w-full rounded-lg border border-text/30 bg-surface px-3 py-2 sm:max-w-xs" />
              </label>
            </>
          ) : (
            <>
              <Preview videoId={s.video_id} onPlayer={() => { }} />
              <p className="text-sm tabular-nums text-text/70">{fmt(s.start_ms)} – {fmt(s.end_ms)}</p>
            </>
          )}
        </section>

        {isPending && (
          <section className="space-y-3">
            {sectionTitle(tx.musicAdmin.step2, `${tx.musicAdmin.step2Hint} · ${moodIds.length}/3`)}
            <MoodPicker moods={moods} value={moodIds} onChange={setMoodIds} locale={locale} />
          </section>
        )}

        {!isPending && s.reason && (
          <p className="rounded-xl bg-danger/10 p-3.5 text-sm"><span className="text-text/70">{tx.musicAdmin.reasonLabel}: </span>{s.reason}</p>
        )}
        {!isPending && (
          <p className="text-xs text-text/70">{tx.musicAdmin.decidedBy}: <Ago iso={s.created_at} l={locale} /></p>
        )}
      </div>

      {isPending && (
        <div className="sticky bottom-0 space-y-3 rounded-b-2xl border-t border-text/10 bg-surface/95 p-4 backdrop-blur sm:px-6">
          {rejecting ? (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {tx.musicAdmin.reasons.map((r) => (
                  <button type="button" key={r} onClick={() => setReason(r)} aria-pressed={reason === r}
                    className={`btn btn-sm ${reason === r ? 'btn-primary' : 'btn-ghost'}`}>{r}</button>
                ))}
              </div>
              <input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tx.musicAdmin.reasonPh} maxLength={200}
                aria-label={tx.musicAdmin.reasonLabel}
                className="w-full rounded-lg border border-text/30 bg-surface px-3 py-2 text-sm" />
              <div className="flex justify-end gap-2">
                <button type="button" className={btnGhost} onClick={() => setRejecting(false)}>{tx.musicAdmin.cancel}</button>
                <button type="button" className={btnDangerSolid} disabled={pending} onClick={reject}>{pending ? '…' : tx.musicAdmin.rejectConfirm}</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={approve} disabled={pending || !!blocked} className={`${btnPrimary} px-6`} aria-keyshortcuts="A">{pending ? '…' : <><Ic n="ok" size={16} />{tx.musicAdmin.approve}</>}</button>
              <button type="button" onClick={() => setRejecting(true)} disabled={pending} className={btnDanger} aria-keyshortcuts="R"><Ic n="bad" size={16} />{tx.musicAdmin.reject}</button>
              {blocked
                ? <span className="text-xs text-text/70">{blocked}</span>
                : <span className="hidden text-xs text-text/60 lg:inline">{tx.musicAdmin.shortcutHint}</span>}
            </div>
          )}
          {err && <p role="alert" className="text-sm text-danger-text">{err}</p>}
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* แท็บคำขอ                                                            */
/* ------------------------------------------------------------------ */
const isSt = (v: string | null): v is St => v === 'pending' || v === 'approved' || v === 'rejected'

function Requests({ locale, tx, initial, moods, pendingCount, onStats, onOpenLibrary }: {
  locale: Locale; tx: T; initial: Record<St, Sug[]>; moods: Mood[]; pendingCount: number
  onStats: (s: { pending: number; waiting: number }) => void; onOpenLibrary: () => void
}) {
  const { sp, set } = useUrlState()
  const uid = useId()
  const urlSt = sp.get('st')
  const [status, setStatus] = useState<St>(isSt(urlSt) ? urlSt : 'pending')
  const cache = useRef<Record<St, Sug[]>>({ ...initial })
  const [data, setData] = useState<{ st: St; items: Sug[] }>({ st: status, items: initial[status] })
  const queue = data.items
  useEffect(() => { cache.current[data.st] = data.items }, [data])
  const [selId, setSelId] = useState<string | null>(sp.get('sel'))
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [notice, setNotice] = useState('')
  const [busy, go] = useTransition()

  const list = useMemo(() => [...queue].sort((a, b) =>
    status === 'pending' ? b.waiting - a.waiting || +new Date(a.created_at) - +new Date(b.created_at)
      : +new Date(b.created_at) - +new Date(a.created_at)), [queue, status])
  const sel = list.find((y) => y.id === selId) ?? null

  useEffect(() => {
    if (data.st === 'pending') onStats({ pending: queue.length, waiting: queue.reduce((n, y) => n + y.waiting, 0) })
  }, [data])

  const scrollToTop = () => {
    document.getElementById('music-detail-panel')?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }

  const select = (id: string | null) => {
    setSelId(id)
    set({ sel: id })
    scrollToTop()
  }

  const switchTo = (st: St) => {
    setStatus(st); setSelId(null); setChecked(new Set()); setNotice('')
    set({ st: st === 'pending' ? null : st, sel: null })
    setData({ st, items: cache.current[st] })
    scrollToTop()
  }

  const removeLocal = (ids: string[], advance = false) => {
    let next: string | null = null
    if (advance) {
      const i = list.findIndex((y) => y.id === ids[0])
      next = list[i + 1]?.id ?? list[i - 1]?.id ?? null
      if (next && ids.includes(next)) next = null
    }
    setData((d) => ({ ...d, items: d.items.filter((y) => !ids.includes(y.id)) }))
    select(next)
    setChecked(new Set())
  }

  const moveToCache = (items: Sug[], target: St) => {
    const moved = items.map((y) => ({ ...y, status: target }))
    cache.current[target] = [...moved, ...cache.current[target]]
  }

  const onDone = (id: string, kind: 'approve' | 'reject') => {
    const item = queue.find((y) => y.id === id)
    if (item) moveToCache([item], kind === 'approve' ? 'approved' : 'rejected')
    removeLocal([id], true)
    setNotice(kind === 'approve' ? tx.musicAdmin.approvedToast : tx.musicAdmin.rejectedToast)
    scrollToTop()
  }

  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(t)
  }, [notice])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target) || !list.length) return
      const k = e.key.toLowerCase()
      if (k !== 'j' && k !== 'k') return
      e.preventDefault()
      const i = list.findIndex((y) => y.id === selId)
      const n = k === 'j' ? Math.min(list.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1)
      select(list[n].id)
      document.getElementById(`${uid}-row-${list[n].id}`)?.scrollIntoView({ block: 'nearest' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [list, selId])

  const bulk = (kind: 'approve' | 'reject') => go(async () => {
    const ok: string[] = []
    let skip = 0
    for (const id of checked) {
      const s = queue.find((y) => y.id === id)
      if (!s) continue
      const moodsOk = (s.mood_ids ?? []).length > 0
      const p = parseTitle(s.title ?? '', s.artist)
      const title = (p.song || s.title || '').trim()
      if (kind === 'approve' && (s.embeddable === false || !moodsOk || !title)) { skip++; continue }
      const r = kind === 'approve'
        ? await approveSuggestion({
          id, videoId: s.video_id, moods: (s.mood_ids ?? []).map(Number),
          title, artist: (p.artist || s.artist || '').trim(),
          hooks: [{ start: s.start_ms, end: s.end_ms, label: 'Hook' }],
        })
        : await rejectSuggestion(id, tx.musicAdmin.bulkReason)
      if (r.ok) ok.push(id); else skip++
    }
    moveToCache(queue.filter((y) => ok.includes(y.id)), kind === 'approve' ? 'approved' : 'rejected')
    removeLocal(ok)
    setNotice(tx.musicAdmin.bulkDone(ok.length, skip))
    scrollToTop()
  })

  const allChecked = list.length > 0 && checked.size === list.length
  const toggleAll = () => setChecked(allChecked ? new Set() : new Set(list.map((y) => y.id)))

  if (status === 'pending' && queue.length === 0) {
    return (
      <div className="space-y-3">
        <Segmented id={uid} label={tx.musicAdmin.status} value={status} onChange={switchTo} items={[
          { v: 'pending', label: tx.musicAdmin.pending }, { v: 'approved', label: tx.musicAdmin.approved }, { v: 'rejected', label: tx.musicAdmin.rejected },
        ]} />
        <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${status}`}>
          {notice && <p role="status" className="mb-3 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">{notice}</p>}
          <Empty icon="ok" sub={tx.musicAdmin.allDoneSub}
            action={<button type="button" onClick={onOpenLibrary} className={`${btnPrimary} mt-2`}>{tx.musicAdmin.openLib}</button>}>
            {tx.musicAdmin.allDone}
          </Empty>
        </div>
      </div>
    )
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[24rem_minmax(0,1fr)]">
      <div className={`min-w-0 space-y-3 ${sel ? 'hidden lg:block' : ''}`}>
        <Segmented id={uid} label={tx.musicAdmin.status} value={status} onChange={switchTo} items={[
          { v: 'pending', label: <>{tx.musicAdmin.pending}{pendingCount > 0 && <Count n={pendingCount} active={status === 'pending'} />}</> },
          { v: 'approved', label: tx.musicAdmin.approved },
          { v: 'rejected', label: tx.musicAdmin.rejected },
        ]} />

        {status === 'pending' && list.length > 0 && (
          <div className="flex items-center justify-between gap-2 px-1 text-sm">
            <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-2 text-text/70">
              <input type="checkbox" className={checkbox} checked={allChecked} onChange={toggleAll} />{checked.size ? tx.musicAdmin.selected(checked.size) : tx.musicAdmin.selectAll}
            </label>
            {checked.size > 0 && <button type="button" className="btn btn-ghost btn-sm border-transparent" onClick={() => setChecked(new Set())}>{tx.musicAdmin.clear}</button>}
          </div>
        )}

        {notice && <p role="status" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">{notice}</p>}

        <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${status}`}>
          <ul className={`-m-1 max-h-[68vh] space-y-2 overflow-y-auto p-1 transition-opacity ${busy ? 'opacity-60' : ''}`}>
            {list.length === 0 && <li><Empty>{tx.musicAdmin.emptyOther}</Empty></li>}
            {list.map((s) => {
              const active = selId === s.id
              const d = dur(s.duration_sec)
              return (
                <li key={s.id} className="flex items-stretch gap-1">
                  {status === 'pending' && (
                    <CheckHit>
                      <input type="checkbox" aria-label={`${tx.musicAdmin.select}: ${s.title ?? s.video_id}`} className={checkbox} checked={checked.has(s.id)}
                        onChange={(e) => {
                          const on = e.target.checked   // read the event first, before the state updater runs
                          setChecked((p) => {
                            const n = new Set(p)
                            if (on) n.add(s.id)
                            else n.delete(s.id)
                            return n
                          })
                        }} />
                    </CheckHit>
                  )}
                  <button id={`${uid}-row-${s.id}`} type="button" onClick={() => select(s.id)} aria-current={active}
                    className={`relative flex min-w-0 flex-1 gap-3 overflow-hidden rounded-xl p-2 text-left ring-1 transition
                    ${active ? 'bg-text/[0.08] ring-primary/60' : 'ring-text/15 hover:bg-text/[0.05]'}`}>
                    {s.waiting > 0 && status === 'pending' && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary" />}
                    <span className="relative min-h-14 w-24 shrink-0 self-stretch">
                      <Cover url={s.thumb_url} v={s.video_id} className="absolute inset-0 h-full w-full rounded" />
                      {d && <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 text-[10px] font-medium tabular-nums text-white">{d}</span>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{s.title ?? s.video_id}</span>
                      <span className="block truncate text-xs text-text/70">
                        {s.artist ?? '—'} · @{s.by?.username} · <Ago iso={s.created_at} l={locale} />
                      </span>
                      <span className="mt-1.5 flex flex-wrap gap-1">
                        {s.waiting > 0 && <Badge tone="info"><Ic n="clock" size={11} />{tx.musicAdmin.waiting(s.waiting)}</Badge>}
                        {s.embeddable === false && <Badge tone="bad">{tx.musicAdmin.noEmbed}</Badge>}
                        {s.dups.some((y) => y.kind === 'same_video') && <Badge tone="warn">{tx.musicAdmin.sameVideo}</Badge>}
                        {s.dups.some((y) => y.kind === 'similar') && <Badge tone="warn">{tx.musicAdmin.similarT}</Badge>}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>

        {checked.size > 0 && (
          <div className="sticky bottom-3 flex gap-2 rounded-2xl bg-surface p-2 shadow-lg ring-1 ring-text/15">
            <button type="button" onClick={() => bulk('approve')} disabled={busy} className={`${btnPrimary} flex-1 py-1.5`}>{tx.musicAdmin.approveSel} ({checked.size})</button>
            <button type="button" onClick={() => bulk('reject')} disabled={busy} className={`${btnDanger} flex-1 py-1.5`}>{tx.musicAdmin.rejectSel}</button>
          </div>
        )}
      </div>

      <div id="music-detail-panel" className={`min-w-0 rounded-2xl bg-surface shadow-sm ring-1 ring-text/15 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto ${sel ? '' : 'hidden lg:block'}`}>
        {sel
          ? <Detail key={sel.id} s={sel} moods={moods} locale={locale} tx={tx} onDone={onDone} onBack={() => select(null)} />
          : <div className="px-6 py-20"><Empty icon="music" sub={`${tx.musicAdmin.pickSub} · ${tx.musicAdmin.shortcutHint}`}>{tx.musicAdmin.pick}</Empty></div>}
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* แท็บคลังเพลง                                                        */
/* ------------------------------------------------------------------ */
function ClipEditor({ track, clip, tx, onClose, autoplay = false }: {
  track: Track; clip: Clip | null; tx: T; onClose: () => void; autoplay?: boolean
}) {
  const durMs = Math.max(1, track.duration_sec) * 1000
  const hintId = useId()
  const onlyHook = !track.clips.some((c) => c.id !== clip?.id)
  const wasDefault = clip?.is_default ?? false
  const locked = onlyHook || wasDefault
  const [se, setSe] = useState({ s: clip?.start_ms ?? 0, e: clip?.end_ms ?? Math.min(30000, durMs) })
  const [label, setLabel] = useState(clip?.label ?? 'Hook')
  const [def, setDef] = useState(locked)
  const [err, setErr] = useState('')
  const [pending, go] = useTransition()
  const save = () => go(async () => {
    const r = await saveClip({ trackId: track.id, clipId: clip?.id ?? null, start: se.s, end: se.e, label, isDefault: locked || def })
    if (r.ok) onClose()
    else setErr(r.error)
  })
  return (
    <div className="space-y-3">
      <HookEditor videoId={track.video_id} durationMs={durMs} start={se.s} end={se.e} onChange={(a, b) => setSe({ s: a, e: b })}
        labels={tx.musicHook} tailLabel={tx.musicAdmin.tailLabel} decoNote={tx.musicAdmin.decoNote} autoplay={autoplay} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <input value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} aria-label={tx.musicAdmin.label}
          className="w-40 rounded-lg border border-text/30 bg-surface px-3 py-1.5" />
        <label className={`flex min-h-[2.75rem] items-center gap-2 ${locked ? 'cursor-not-allowed text-text/70' : 'cursor-pointer'}`}>
          <input type="checkbox" className={`${checkbox} disabled:cursor-not-allowed disabled:opacity-60`}
            checked={locked || def} disabled={locked} aria-describedby={locked ? hintId : undefined}
            onChange={(e) => setDef(e.target.checked)} />
          <DefaultMark label={tx.musicAdmin.defaultHook} size={13} className="text-c-accent" />
          {tx.musicAdmin.def}
        </label>
        <span className="ml-auto flex gap-2">
          <button type="button" onClick={onClose} className={`${btnGhost} py-1.5`}>{tx.musicAdmin.cancel}</button>
          <button type="button" onClick={save} disabled={pending} className={`${btnPrimary} py-1.5`}>{pending ? '…' : tx.musicAdmin.save}</button>
        </span>
      </div>
      {locked && (
        <p id={hintId} className="text-xs text-text/70">{onlyHook ? tx.musicAdmin.defOnlyHint : tx.musicAdmin.defCurrentHint}</p>
      )}
      {err && <p role="alert" className="text-sm text-danger-text">{err}</p>}
    </div>
  )
}

/** แก้ชื่อ / ศิลปิน / อารมณ์ ของเพลงที่อยู่ในคลังแล้ว
 *  ใช้ input ตรงๆ ไม่ใช้ TrackNameFields เพราะมัน parse จาก rawTitle ซึ่งอาจเปลี่ยนชื่อที่บันทึกไว้แล้วโดยไม่ตั้งใจ */
function MetaEditor({ track, moods, locale, tx, onClose }: {
  track: Track; moods: Mood[]; locale: Locale; tx: T; onClose: () => void
}) {
  const [title, setTitle] = useState(track.title)
  const [artist, setArtist] = useState(track.artist ?? '')
  const [moodIds, setMoodIds] = useState<number[]>((track.mood_ids ?? []).map(Number))
  const [err, setErr] = useState('')
  const [pending, go] = useTransition()
  const th = locale === 'th'
  const L = {
    title: th ? 'ชื่อเพลง' : 'Song title',
    artist: th ? 'ศิลปิน' : 'Artist',
    mood: th ? 'อารมณ์' : 'Moods',
    moodHint: th ? 'เลือก 1–3 อย่าง' : 'Pick 1–3',
    needMood: th ? 'เลือกอารมณ์อย่างน้อย 1 อย่างก่อนบันทึก' : 'Pick at least one mood to save',
  }
  const blocked = !title.trim() ? tx.musicAdmin.nameRequired : moodIds.length < 1 ? L.needMood : ''
  const save = () => go(async () => {
    const r = await updateTrackMeta({ trackId: track.id, title, artist, moods: moodIds })
    if (r.ok) onClose()
    else setErr(r.error)
  })
  const input = 'w-full rounded-lg border border-text/30 bg-surface px-3 py-2 text-sm'
  const lab = 'mb-1 block text-xs font-medium text-text/70'
  return (
    <div className="space-y-4 rounded-xl bg-text/[0.05] p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={lab}>{L.title}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className={input} />
        </label>
        <label className="block">
          <span className={lab}>{L.artist}</span>
          <input value={artist} onChange={(e) => setArtist(e.target.value)} maxLength={120} className={input} />
        </label>
      </div>
      <div>
        <div className="mb-1.5 flex items-baseline gap-2">
          <span className="text-xs font-medium text-text/70">{L.mood}</span>
          <span className="text-xs text-text/60">{L.moodHint} · {moodIds.length}/3</span>
        </div>
        <MoodPicker moods={moods} value={moodIds} onChange={setMoodIds} locale={locale} />
      </div>
      <div className="flex items-center justify-end gap-2">
        {blocked && <span className="mr-auto text-xs text-text/70">{blocked}</span>}
        <button type="button" onClick={onClose} className={`${btnGhost} py-1.5`}>{tx.musicAdmin.cancel}</button>
        <button type="button" onClick={save} disabled={pending || !!blocked} className={`${btnPrimary} py-1.5`}>{pending ? '…' : tx.musicAdmin.save}</button>
      </div>
      {err && <p role="alert" className="text-sm text-danger-text">{err}</p>}
    </div>
  )
}

function LibraryRow({ t, tx, moods, locale, enabled, checked, onCheck, onDelete }: {
  t: Track; tx: T; moods: Mood[]; locale: Locale; enabled: boolean
  checked: boolean; onCheck: (v: boolean) => void; onDelete: () => void
}) {
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState<string | 'new' | null>(null)
  const [meta, setMeta] = useState(false)
  const [pending, go] = useTransition()
  const uses = t.clips.reduce((n, c) => n + c.use_count, 0)
  const defClip = t.clips.find((c) => c.is_default) ?? null
  const sorted = [...t.clips].sort((a, b) => Number(b.is_default) - Number(a.is_default))
  const clip = edit && edit !== 'new' ? t.clips.find((c) => c.id === edit) ?? null : null
  const [auto, setAuto] = useState(false)
  const [nonce, setNonce] = useState(0)
  const playHook = () => {
    const c = t.clips.find((y) => y.is_default && y.status === 'active') ?? t.clips.find((y) => y.status === 'active') ?? t.clips[0]
    if (!c) return
    setOpen(true); setEdit(c.id); setAuto(true); setNonce((n) => n + 1)
  }
  const pick = (id: string | 'new') => { setEdit(id); setAuto(false) }

  return (
    <li className={`group rounded-xl ring-1 ring-text/15 ${enabled ? '' : 'bg-text/[0.03]'}`}>
      <div className="flex items-center gap-2 p-2 sm:gap-3">
        <CheckHit>
          <input type="checkbox" className={checkbox} aria-label={`${tx.musicAdmin.select}: ${t.title}`} checked={checked} onChange={(e) => onCheck(e.target.checked)} />
        </CheckHit>
        <Cover url={t.thumb_url} v={t.video_id} className={`h-12 w-20 shrink-0 rounded ${enabled ? '' : 'grayscale'}`} />
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-w-0 flex-1 py-1 text-left">
          <span className="block truncate text-sm font-medium">{t.title}</span>
          <span className="block truncate text-xs text-text/70">{t.artist ?? '—'} · {tx.musicAdmin.clipCount(t.clips.length)} · {tx.musicAdmin.uses} {uses}</span>
        </button>
        <span className="hidden gap-1 sm:flex">
          {defClip && (
            <Badge tone="mute">
              <DefaultMark label={tx.musicAdmin.defaultHook} size={11} className="text-c-accent" />
              {fmt(defClip.start_ms)}–{fmt(defClip.end_ms)}
            </Badge>
          )}
          {!enabled && <Badge tone="bad">{tx.musicAdmin.disabled}</Badge>}
          {!t.embeddable && <Badge tone="warn">{tx.musicAdmin.noEmbed}</Badge>}
        </span>
        <button type="button" onClick={playHook} aria-label={`${tx.musicAdmin.playHook}: ${t.title}`} title={tx.musicAdmin.playHook}
          className="btn btn-ghost btn-icon h-11 w-11 shrink-0 border-transparent"><Ic n="play" size={16} /></button>
        <button type="button" disabled={pending} onClick={() => go(async () => { await setTrackEnabled({ trackId: t.id, enabled: !enabled }) })}
          className={`${btnGhost} min-h-[2.75rem] px-3 py-1 text-xs`}>{enabled ? tx.musicAdmin.disable : tx.musicAdmin.enable}</button>
        <button type="button" onClick={onDelete} aria-label={`${tx.musicAdmin.delete}: ${t.title}`} title={tx.musicAdmin.delete}
          className={`${btnDanger} h-11 w-11 shrink-0 !p-0 transition-opacity [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100`}><Ic n="trash" size={16} /></button>
      </div>
      {open && (
        <div className="space-y-3 border-t border-text/10 p-3">
          {meta
            ? <MetaEditor track={t} moods={moods} locale={locale} tx={tx} onClose={() => setMeta(false)} />
            : <button type="button" onClick={() => setMeta(true)} className="btn btn-ghost btn-sm">{tx.musicAdmin.editInfo}</button>}
          <div className="flex flex-wrap gap-2">
            {sorted.map((c) => (
              <button type="button" key={c.id} onClick={() => pick(c.id)} aria-pressed={edit === c.id}
                className={`btn btn-sm tabular-nums ${edit === c.id ? 'btn-primary' : 'btn-ghost'} ${c.status !== 'active' ? 'opacity-50' : ''}`}>
                {c.is_default && <DefaultMark label={tx.musicAdmin.defaultHook} />}
                {c.label ? `${c.label} · ` : ''}{fmt(c.start_ms)}–{fmt(c.end_ms)} · {tx.musicAdmin.uses} {c.use_count}
              </button>
            ))}
            <button type="button" onClick={() => pick('new')} className="btn btn-ghost btn-sm border-dashed">+ {tx.musicAdmin.addClip}</button>
          </div>
          {edit && <ClipEditor key={`${edit}-${nonce}`} track={t} clip={clip} tx={tx} autoplay={auto} onClose={() => { setEdit(null); setAuto(false) }} />}
        </div>
      )}
    </li>
  )
}

const trackKeys = trackSearchKeys<Track>()
const PAGE = 20
type LibF = 'all' | 'on' | 'off' | 'unused'
type LibO = 'new' | 'used'

function Library({ tx, tracks, moods, locale }: { tx: T; tracks: Track[]; moods: Mood[]; locale: Locale }) {
  const { sp, set } = useUrlState()
  const uid = useId()
  const q = (sp.get('q') ?? '').trim()
  const f = (['all', 'on', 'off', 'unused'].includes(sp.get('f') ?? '') ? sp.get('f') : 'all') as LibF
  const o = (sp.get('o') === 'used' ? 'used' : 'new') as LibO
  const [limit, setLimit] = useState(PAGE)
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [confirm, setConfirm] = useState<string[] | null>(null)
  const [notice, setNotice] = useState('')
  const [err, setErr] = useState('')
  const [busy, go] = useTransition()
  const isOn = (t: Track) => t.clips.some((c) => c.status === 'active')
  const usesOf = (t: Track) => t.clips.reduce((n, c) => n + c.use_count, 0)

  const rows = useMemo(() => {
    const base = q ? searchItems(tracks, q, trackKeys, { limit: 200 }) : tracks
    const fl = f === 'all' ? base
      : f === 'unused' ? base.filter((t) => usesOf(t) === 0)
        : base.filter((t) => (f === 'on') === isOn(t))
    if (q) return fl
    return [...fl].sort((a, b) => o === 'used' ? usesOf(b) - usesOf(a) : +new Date(b.created_at) - +new Date(a.created_at))
  }, [q, f, o, tracks])
  useEffect(() => setLimit(PAGE), [q, f, o])
  const shown = rows.slice(0, limit)

  const selected = useMemo(() => rows.filter((t) => checked.has(t.id)).map((t) => t.id), [rows, checked])
  const allChecked = rows.length > 0 && rows.every((t) => checked.has(t.id))
  const toggleAll = () => setChecked(allChecked ? new Set() : new Set(rows.map((t) => t.id)))
  const inUse = (ids: string[]) => tracks.filter((t) => ids.includes(t.id)).reduce((n, t) => n + usesOf(t), 0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || isTyping(e.target)) return
      e.preventDefault()
      document.querySelector<HTMLInputElement>('[data-lib-search] input')?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const doDelete = () => go(async () => {
    if (!confirm) return
    const r = await deleteTracks(confirm)
    if (r.ok) { setNotice(tx.musicAdmin.deleteDone(confirm.length)); setChecked(new Set()) } else setErr(r.error)
    setConfirm(null)
  })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <div data-lib-search className="w-full sm:w-80">
          <SearchBox initial={q} placeholder={tx.musicAdmin.search} clearLabel={tx.musicAdmin.clearSearch} className="w-full" />
        </div>
        <div className="w-full sm:w-[26rem]">
          <Segmented id={uid} label={tx.musicAdmin.libFilter} value={f} onChange={(v) => set({ f: v === 'all' ? null : v })} items={[
            { v: 'all', label: tx.musicAdmin.fAll }, { v: 'on', label: tx.musicAdmin.fOn },
            { v: 'off', label: tx.musicAdmin.fOff }, { v: 'unused', label: tx.musicAdmin.fUnused },
          ]} />
        </div>
        <Select
          className="w-full sm:ml-auto sm:w-44"
          ariaLabel={tx.musicAdmin.sort}
          value={o}
          onChange={(v) => set({ o: v === 'new' ? null : v })}
          options={[{ value: 'new', label: tx.musicAdmin.sortNew }, { value: 'used', label: tx.musicAdmin.sortUsed }]}
        />
      </div>
      {rows.length > 0 && (
        <label className="flex min-h-[2.75rem] cursor-pointer items-center gap-2 px-1 text-sm text-text/70">
          <input type="checkbox" className={checkbox} checked={allChecked} onChange={toggleAll} />
          {selected.length ? tx.musicAdmin.selected(selected.length) : tx.musicAdmin.selectAll}
        </label>
      )}
      {notice && <p role="status" className="rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">{notice}</p>}
      {err && <p role="alert" className="text-sm text-danger-text">{err}</p>}

      <div role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${f}`}>
        <ul className="space-y-2 p-1 -m-1">
          {rows.length === 0 && <li><Empty icon="music">{tx.musicAdmin.emptyOther}</Empty></li>}
          {shown.map((t) => (
            <LibraryRow key={t.id} t={t} tx={tx} moods={moods} locale={locale} enabled={isOn(t)}
              checked={checked.has(t.id)}
              onCheck={(v) => setChecked((p) => {
                const n = new Set(p)
                if (v) n.add(t.id)
                else n.delete(t.id)
                return n
              })}
              onDelete={() => setConfirm([t.id])} />
          ))}
        </ul>
        {rows.length > limit && (
          <div className="mt-3 flex justify-center">
            <button type="button" className={btnGhost} onClick={() => setLimit((n) => n + PAGE)}>{tx.musicAdmin.more(rows.length - limit)}</button>
          </div>
        )}
      </div>

      {selected.length > 0 && (
        <div className="sticky bottom-3 flex gap-2 rounded-2xl bg-surface p-2 shadow-lg ring-1 ring-text/15">
          <button type="button" onClick={() => setChecked(new Set())} className={`${btnGhost} flex-1 py-1.5`}>{tx.musicAdmin.clear}</button>
          <button type="button" onClick={() => setConfirm(selected)} className={`${btnDanger} flex-1 py-1.5`}>{tx.musicAdmin.deleteSel(selected.length)}</button>
        </div>
      )}

      {confirm && (
        <ConfirmDialog title={tx.musicAdmin.deleteConfirmTitle(confirm.length)} onClose={() => setConfirm(null)}>
          {inUse(confirm) > 0 && <p className="rounded-lg bg-c-accent/15 px-3 py-2 text-sm">{tx.musicAdmin.deleteInUse(inUse(confirm))}</p>}
          <p className="text-sm text-text/70">{tx.musicAdmin.deleteHint}</p>
          <div className="flex justify-end gap-2">
            <button type="button" className={btnGhost} onClick={() => setConfirm(null)}>{tx.musicAdmin.cancel}</button>
            <button type="button" className={btnDangerSolid} disabled={busy} onClick={doDelete}>{busy ? '…' : tx.musicAdmin.delete}</button>
          </div>
        </ConfirmDialog>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* root                                                                */
/* ------------------------------------------------------------------ */
export function MusicAdmin({ locale, initialQueue, library, moods }: {
  locale: Locale; initialQueue: Record<St, Sug[]>; library: Track[]; moods: Mood[]
}) {
  const tx = getT(locale)
  const { sp, set } = useUrlState()
  const rootId = useId()
  const urlTab = sp.get('tab')
  const [tab, setTabState] = useState<'req' | 'lib'>(urlTab === 'req' || urlTab === 'lib' ? urlTab : initialQueue.pending.length > 0 ? 'req' : 'lib')
  const setTab = (t: 'req' | 'lib') => {
    setTabState(t)
    set({ tab: t, q: null, sel: null, st: null, f: null, o: null })
    document.getElementById('music-detail-panel')?.scrollTo({ top: 0 })
    window.scrollTo({ top: 0 })
  }
  const [stats, setStats] = useState({
    pending: initialQueue.pending.length,
    waiting: initialQueue.pending.reduce((n, y) => n + y.waiting, 0),
  })
  const disabledCount = library.filter((t) => !t.clips.some((c) => c.status === 'active')).length

  const stat = (label: string, n: number, go: () => void) => (
    <li key={label}>
      <button type="button" onClick={go} aria-label={`${label}: ${n}`}
        className={`group flex w-full flex-col-reverse items-start rounded-lg px-3 py-2 text-left transition hover:bg-text/[0.07] ${n === 0 ? 'text-text/50' : ''}`}>
        <span className="text-xs text-text/70">{label}</span>
        <span className={`font-serif text-xl font-bold tabular-nums leading-none ${n > 0 ? '' : 'font-normal'}`}>{n}</span>
      </button>
    </li>
  )

  return (
    <div className="bleed">
      <div className="mx-auto max-w-[1200px] space-y-5 px-5 pb-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-2xl font-bold">{tx.musicAdmin.title}</h1>
            <p className="mt-1 text-sm text-text/70">{tx.musicAdmin.subtitle}</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto sm:flex-nowrap">
            <Link href={`/${locale}/admin/reports`} className="btn btn-ghost btn-sm">{tx.reportsAdmin.nav}</Link>
            <Link href={`/${locale}/music/suggest`} className="btn btn-ghost btn-sm">+ {tx.music.suggest}</Link>
            <div className="w-full sm:w-80">
              <Segmented id={rootId} label={tx.musicAdmin.tabs} value={tab} onChange={setTab} items={[
                { v: 'req', label: <>{tx.musicAdmin.requests}{stats.pending > 0 && <Count n={stats.pending} active={tab === 'req'} />}</> },
                { v: 'lib', label: <>{tx.musicAdmin.library}<Count n={library.length} active={tab === 'lib'} /></> },
              ]} />
            </div>
          </div>
        </div>

        <ul className="grid grid-cols-2 gap-1 border-y border-text/10 py-1 sm:grid-cols-4" aria-label={tx.musicAdmin.title}>
          {stat(tx.musicAdmin.statPending, stats.pending, () => { setTabState('req'); set({ tab: 'req', st: null, sel: null }); window.scrollTo({ top: 0 }) })}
          {stat(tx.musicAdmin.statWaiting, stats.waiting, () => { setTabState('req'); set({ tab: 'req', st: null, sel: null }); window.scrollTo({ top: 0 }) })}
          {stat(tx.musicAdmin.statTracks, library.length, () => { setTabState('lib'); set({ tab: 'lib', f: null }); window.scrollTo({ top: 0 }) })}
          {stat(tx.musicAdmin.statDisabled, disabledCount, () => { setTabState('lib'); set({ tab: 'lib', f: 'off' }); window.scrollTo({ top: 0 }) })}
        </ul>

        <div role="tabpanel" id={`${rootId}-panel`} aria-labelledby={`${rootId}-tab-${tab}`}>
          {tab === 'req'
            ? <Requests locale={locale} tx={tx} initial={initialQueue} moods={moods}
              pendingCount={stats.pending} onStats={setStats} onOpenLibrary={() => { setTab('lib'); window.scrollTo({ top: 0 }) }} />
            : <Library tx={tx} tracks={library} moods={moods} locale={locale} />}
        </div>
      </div>
    </div>
  )
}