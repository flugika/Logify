'use client'
/* eslint-disable @next/next/no-img-element, @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps */
import { useEffect, useState, useTransition, type ReactNode } from 'react'
import { parseYouTubeId } from '@/features/music/lib/youtube'
import { HookEditor } from '@/features/music/components/HookEditor'
import { lookupVideo, submitSuggestion } from '@/features/music/lib/suggest'
import type { YtMeta } from '@/features/music/lib/youtube-meta'
import type { Locale } from '@/lib/i18n'
import { Mood } from '@/lib/types'
import { SuggestError } from '../types'
import { getT } from '@/lib/i18n/t'
import { HOOK_MIN_MS, HOOK_MAX_MS } from '../lib/hook-limits'

/*
  กติกาโค้งซ้อน: โค้งใน = โค้งนอก − ช่องว่าง
  - การ์ดเพลง   : นอก 12px (rounded-xl) − ช่องว่าง 8px (p-2)  = ปก 4px (rounded)
  - แถบส่ง      : นอก = ครึ่งความสูง (rounded-full) ปุ่มแคปซูลข้างในเว้น 6px จึงเข้ากันพอดี
  - ส่วนอื่น (ตัวแก้ฮุค, ชิปอารมณ์, ช่องกรอก) ไม่ซ้อนอยู่ในการ์ดที่มีช่องว่าง จึงมีโค้งของตัวเองได้
*/

const dur = (sec: number | null) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : null)
const tok = (m: Mood) => (m as any).color_token || 'accent'

const Spinner = () => (
  <svg viewBox="0 0 24 24" width={14} height={14} aria-hidden focusable="false" className="animate-spin motion-reduce:animate-none" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
    <circle cx="12" cy="12" r="9" strokeOpacity=".25" /><path d="M21 12a9 9 0 0 0-9-9" />
  </svg>
)

const Ico = {
  lib: (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 5v14M9 5v14" /><rect x="14" y="5" width="6" height="14" rx="1" transform="rotate(-12 17 12)" />
    </svg>
  ),
  clock: (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
    </svg>
  ),
  alert: (
    <svg viewBox="0 0 24 24" width={16} height={16} aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" />
    </svg>
  ),
}

/** ขั้นตอนเป็นลำดับจริง จึงใช้เลขได้: แนวตั้งบนจอใหญ่ (อยู่ในแถบซ้าย) / แนวนอนบนมือถือ */
function Steps({ n, labels, title }: { n: 1 | 2 | 3; labels: readonly [string, string, string]; title: string }) {
  return (
    <ol aria-label={title} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm lg:flex-col lg:items-stretch lg:gap-0">
      {labels.map((l, i) => {
        const k = i + 1, done = k < n, cur = k === n
        return (
          <li key={l} aria-current={cur ? 'step' : undefined} className="relative flex items-center gap-3 lg:pb-6 lg:last:pb-0">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold
              ${cur ? 'bg-primary text-primary-fg' : done ? 'bg-primary/20 text-primary' : 'bg-text/10 text-text/70'}`}>
              {done ? '✓' : k}
            </span>
            <span className={`whitespace-nowrap ${cur ? 'font-medium' : 'text-text/70'} ${cur ? '' : 'hidden sm:inline'}`}>{l}</span>
            {k < 3 && <span aria-hidden className="absolute left-3 top-7 hidden h-[calc(100%-1.75rem)] w-px -translate-x-1/2 bg-text/20 lg:block" />}
          </li>
        )
      })}
    </ol>
  )
}

const TONE = {
  info: { box: 'bg-primary/[0.14] ring-primary/60', dot: 'bg-primary text-primary-fg', title: 'text-primary', icon: Ico.lib },
  warn: { box: 'bg-c-accent/10 ring-c-accent/30', dot: 'bg-c-accent/25', title: '', icon: Ico.clock },
  bad: { box: 'bg-danger/10 ring-danger/30', dot: 'bg-danger/20 text-danger-text', title: '', icon: Ico.alert },
} as const

const Notice = ({ tone, title, children }: { tone: 'warn' | 'bad' | 'info'; title: string; children?: ReactNode }) => {
  const t = TONE[tone]
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-xl p-3.5 text-sm ring-1 ${t.box}`}>
      <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${t.dot}`}>{t.icon}</span>
      <div className="min-w-0 pt-0.5">
        <p className={`font-semibold ${t.title}`}>{title}</p>
        {children && <p className="mt-0.5 leading-relaxed text-text/80">{children}</p>}
      </div>
    </div>
  )
}

/** แผ่นเสียงในแถบซ้าย: จุดเด่นเดียวของหน้า ปกเพลงเป็นฉลากกลางแผ่น (เฉพาะจอใหญ่) */
function Vinyl({ src }: { src: string }) {
  return (
    <div aria-hidden className="player-in relative mx-auto hidden h-44 w-44 lg:block">
      <span className="vinyl-glow absolute inset-0 rounded-full" />
      <span className="vinyl-disc vinyl-spin relative block h-full w-full rounded-full">
        <span className="vinyl-grooves absolute inset-0 rounded-full" />
        <img src={src} alt="" className="absolute inset-[31%] h-[38%] w-[38%] rounded-full object-cover" />
        <span className="vinyl-sheen absolute inset-0 rounded-full" />
      </span>
    </div>
  )
}

/** ปกเพลง + ชื่อ: การ์ด 12px, ช่องว่าง 8px, ปกยืดเต็มความสูงโค้ง 4px */
function SongRow({ meta, action, tag, highlight }: { meta: YtMeta; action?: ReactNode; tag?: ReactNode; highlight?: boolean }) {
  return (
    <div className={`flex items-stretch gap-3 rounded-xl p-2 ring-1 ${highlight ? 'bg-primary/[0.06] ring-primary/60' : 'ring-text/15'}`}>
      <span className="relative min-h-14 w-24 shrink-0 self-stretch">
        <img src={meta.thumb_url} alt="" loading="lazy" className="absolute inset-0 h-full w-full rounded bg-text/10 object-cover" />
      </span>
      <div className="min-w-0 flex-1 self-center py-1">
        <p className="truncate font-medium">{meta.title}</p>
        <p className="flex items-center gap-2 text-sm text-text/70">
          <span className="truncate">{meta.artist ?? '—'}{dur(meta.duration_sec) ? ` · ${dur(meta.duration_sec)}` : ''}</span>
          {tag}
        </p>
      </div>
      {action && <div className="self-center pr-1">{action}</div>}
    </div>
  )
}

/** โครงหน้า: แถบซ้าย (ชื่อ + ขั้นตอน + แผ่นเสียง) | เนื้อหา · ขอบซ้ายตรงกับโลโก้ใน TopBar */
function Shell({ title, intro, rail, children }: { title: string; intro: string; rail: ReactNode; children: ReactNode }) {
  return (
    <div className="bleed">
      <div className="mx-auto grid max-w-[1200px] gap-8 px-5 pb-16 sm:px-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-14">
        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <div className="space-y-2">
            <h1 className="font-serif text-2xl font-bold leading-tight lg:text-3xl">{title}</h1>
            <p className="max-w-prose text-sm leading-relaxed text-text/70">{intro}</p>
          </div>
          {rail}
        </aside>
        <div className="min-w-0 max-w-[44rem]">{children}</div>
      </div>
    </div>
  )
}

export function SuggestForm({ locale, moods, loggedIn }: { locale: Locale; moods: Mood[]; loggedIn: boolean }) {
  const tx = getT(locale)
  const [url, setUrl] = useState('')
  const [meta, setMeta] = useState<YtMeta | null>(null)
  const [flags, setFlags] = useState({ inLibrary: false, alreadySent: false })
  const [looking, setLooking] = useState(false)
  const [se, setSe] = useState({ s: 0, e: 30000 })
  const [moodIds, setMoodIds] = useState<number[]>([])
  const [note, setNote] = useState('')
  const [err, setErr] = useState<SuggestError | null>(null)
  const [sent, setSent] = useState(false)
  const [pending, go] = useTransition()

  const id = parseYouTubeId(url)
  const nm = (m: Mood) => (locale === 'th' ? m.name_th : m.name_en)

  // วางลิงก์ถูกต้อง -> ตรวจอัตโนมัติ ไม่ต้องกดปุ่ม
  useEffect(() => {
    setMeta(null); setErr(null); setSent(false)
    if (!id || !loggedIn) return
    let stale = false
    setLooking(true)
    lookupVideo(url).then((r) => {
      if (stale) return
      setLooking(false)
      if (!r.ok) return setErr(r.error)
      const d = (r.meta.duration_sec ?? 600) * 1000
      setMeta(r.meta)
      setFlags({ inLibrary: r.inLibrary, alreadySent: r.alreadySent })
      setSe({ s: 0, e: Math.min(30000, d) })
    })
    return () => { stale = true }
  }, [id])

  // พื้นหลังเรืองตามอารมณ์แรกที่เลือก (ระบบ --ambient-color เดียวกับหน้าเขียน/หน้าแอดมิน)
  const firstMood = moods.find((m) => m.id === moodIds[0])
  useEffect(() => {
    if (!firstMood) return
    const root = document.documentElement
    const cs = getComputedStyle(root)
    const c = (t: string) => cs.getPropertyValue(`--c-${t}`).trim()
    const a = c(tok(firstMood)) || c('accent')
    if (!a) return
    root.style.setProperty('--ambient-color', `rgb(${a})`)
    root.style.setProperty('--ambient-color-2', `rgb(${c('plum') || a})`)
    return () => { root.style.removeProperty('--ambient-color'); root.style.removeProperty('--ambient-color-2') }
  }, [firstMood?.id])

  const hookOk = se.e - se.s >= HOOK_MIN_MS && se.e - se.s <= HOOK_MAX_MS
  const blocked = !hookOk ? tx.musicSuggest.blockHook : moodIds.length < 1 ? tx.musicSuggest.blockMood : ''
  const step: 1 | 2 | 3 = !meta ? 1 : moodIds.length === 0 ? 2 : 3

  const submit = () => go(async () => {
    setErr(null)
    const r = await submitSuggestion({ url, start: se.s, end: se.e, moods: moodIds, note })
    if (r.ok) setSent(true)
    else setErr(r.error)
  })
  const reset = () => { setUrl(''); setMoodIds([]); setNote(''); setSent(false); setMeta(null); setErr(null) }

  const title = tx.suggestMusic
  const stepLabels = [tx.musicSuggest.s1, tx.musicSuggest.s2, tx.musicSuggest.s3] as const
  const rail = (
    <>
      {meta && <Vinyl src={meta.thumb_url} />}
      <Steps n={sent ? 3 : step} labels={stepLabels} title={title} />
    </>
  )

  if (sent && meta) {
    return (
      <Shell title={title} intro={tx.musicSuggest.intro} rail={rail}>
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-success/20 text-lg text-success" aria-hidden>✓</span>
            <h2 className="font-serif text-xl font-bold">{tx.musicSuggest.sentTitle}</h2>
          </div>
          <p className="max-w-prose text-sm leading-relaxed text-text/70">{tx.musicSuggest.sentBody}</p>
          <SongRow meta={meta} />
          <button type="button" onClick={reset} className="btn btn-ghost">{tx.musicSuggest.sentAgain}</button>
        </div>
      </Shell>
    )
  }

  return (
    <Shell title={title} intro={tx.musicSuggest.intro} rail={rail}>
      <div className="space-y-8">
        {/* 1. ลิงก์ */}
        <section aria-label={tx.musicSuggest.s1} className="space-y-2">
          {meta ? (
            <SongRow
              meta={meta}
              highlight={flags.inLibrary}
              tag={flags.inLibrary && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-xs font-bold text-primary-fg">
                  <span aria-hidden>✓</span>{tx.musicSuggest.libTag}
                </span>
              )}
              action={<button type="button" onClick={reset} className="btn btn-ghost btn-sm">{tx.musicSuggest.change}</button>}
            />
          ) : (
            <label className="block text-sm">
              <span className="font-medium">{tx.musicSuggest.linkLabel}</span>
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={tx.musicSuggest.linkPh}
                type="url" inputMode="url" autoComplete="off" spellCheck={false} autoFocus
                className="mt-2 w-full rounded-xl border border-text/30 bg-text/[0.04] px-4 py-3.5 text-base" />
              <span className="mt-2 flex min-h-5 items-center gap-2 text-xs text-text/70" aria-live="polite">
                {looking && <Spinner />}
                {looking ? tx.musicSuggest.looking : url && !id ? tx.musicSuggest.errors.invalid_link : ''}
              </span>
            </label>
          )}
          {err && !sent && <Notice tone="bad" title={tx.musicSuggest.errors[err]} />}
          {meta && flags.inLibrary && <Notice tone="info" title={tx.musicSuggest.inLibrary}>{tx.musicSuggest.inLibraryBody}</Notice>}
          {meta && flags.alreadySent && <Notice tone="warn" title={tx.musicSuggest.alreadySent}>{tx.musicSuggest.alreadySentBody}</Notice>}
          {meta && meta.embeddable === null && <Notice tone="warn" title={tx.musicSuggest.unknownMeta} />}
        </section>

        {meta && (
          <>
            {/* 2. ฮุค: ไม่ครอบด้วยการ์ด วิดีโอและคลื่นมีโค้งของตัวเอง */}
            <section aria-labelledby="sg-hook" className="space-y-3 border-t border-text/10 pt-8">
              <div>
                <h2 id="sg-hook" className="text-base font-semibold">{tx.musicSuggest.hookTitle}</h2>
                <p className="text-sm text-text/70">{tx.musicSuggest.hookHint}</p>
              </div>
              <HookEditor videoId={meta.video_id} durationMs={(meta.duration_sec ?? 600) * 1000}
                start={se.s} end={se.e} onChange={(s, e) => setSe({ s, e })} labels={tx.musicHook}
                tailLabel={tx.musicSuggest.tailLabel} decoNote={tx.musicSuggest.decoNote} />
            </section>

            {/* 3. อารมณ์ + หมายเหตุ */}
            <section aria-labelledby="sg-mood" className="space-y-5 border-t border-text/10 pt-8">
              <div>
                <div className="flex items-baseline gap-2">
                  <h2 id="sg-mood" className="text-base font-semibold">{tx.musicSuggest.moodTitle}</h2>
                  <span className="text-sm text-text/70">{tx.musicSuggest.moodHint} · {moodIds.length}/3</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {moods.map((m) => {
                    const on = moodIds.includes(m.id)
                    const c = `var(--c-${tok(m)}, var(--c-accent))`
                    return (
                      <button type="button" key={m.id} aria-pressed={on} disabled={!on && moodIds.length >= 3}
                        onClick={() => setMoodIds((p) => (on ? p.filter((z) => z !== m.id) : [...p, m.id]))}
                        style={on ? { background: `rgb(${c} / .2)`, boxShadow: `inset 0 0 0 1.5px rgb(${c} / .75)` } : undefined}
                        className={`inline-flex min-h-[2.5rem] items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium ring-1 transition focus-visible:rounded-full disabled:cursor-not-allowed disabled:opacity-40 ${on ? 'ring-transparent' : 'ring-text/25 hover:bg-text/10'}`}>
                        <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: `rgb(${c})` }} />{nm(m)}
                      </button>
                    )
                  })}
                </div>
              </div>

              <label className="block text-sm">
                <span className="text-text/70">{tx.musicSuggest.noteLabel}</span>
                <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} rows={2} placeholder={tx.musicSuggest.notePh}
                  className="mt-1.5 w-full resize-none rounded-xl border border-text/30 bg-text/[0.04] px-3.5 py-2.5" />
                <span className="block text-right text-[11px] tabular-nums text-text/70">{note.length}/200</span>
              </label>
            </section>

            {/* แถบส่ง: ติดล่างเสมอ (แคปซูล: โค้งนอก = ครึ่งความสูง ปุ่มข้างในเว้น 6px) */}
            <div className="sticky bottom-3 z-10">
              <div className="flex items-center gap-3 rounded-full bg-surface/95 py-1.5 pl-5 pr-1.5 shadow-lg ring-1 ring-text/15 backdrop-blur">
                <p id="sg-sum" className="min-w-0 flex-1 truncate text-sm text-text/70" aria-live="polite">
                  {blocked || `${meta.title} · ${tx.musicHook.len} ${((se.e - se.s) / 1000).toFixed(1)}s · ${tx.musicSuggest.moods} ${moodIds.length}/3`}
                </p>
                <button type="button" onClick={submit} disabled={pending || !!blocked} aria-describedby="sg-sum" className="btn btn-primary shrink-0">
                  {pending ? tx.musicSuggest.submitting : tx.musicSuggest.submit}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </Shell>
  )
}