import Link from 'next/link'
import type { CSSProperties } from 'react'
import { CountUp } from '@/features/profile/components/CountUp'
import { COLOR_TOKENS, tokenVar } from '@/lib/palette'
import type { Locale } from '@/lib/i18n'
import { relativeTime, stageOf } from './DraftParts'

export type StatDraft = { id: string; title: string; words: number; token: string; updatedAt: string }

type Labels = {
  words: string; drafts: string; lastWrote: string; spectrum: string; writingNow: string
  stages: { justStarted: string; inProgress: string; almostThere: string }
  untitled: string; wordsUnit: (n: number) => string
}

const LIVE_MIN = 60

/**
 * แถบสถิติหน้า drafts
 * ซ้าย: ตัวเลข "คำที่กำลังเขียน" ตัวยักษ์บน aurora ที่ไหลสีจากเรื่องของคุณเอง + คลื่นเสียงที่ขอบล่าง
 * ขวา: "สเปกตรัมคำ" แถบเดียวแบ่งตามสัดส่วนคำของแต่ละเรื่อง (สีประจำเรื่อง) hover แล้วใบอื่นหรี่ กดไปเขียนต่อได้
 * ใช้ข้อมูลจริงล้วน ไม่มี streak/ตัวเลขที่ DB ยังไม่มี
 */
export function DraftsStats({ drafts, locale, labels }: { drafts: StatDraft[]; locale: Locale; labels: Labels }) {
  const total = drafts.reduce((n, d) => n + d.words, 0)
  const latest = drafts[0]
  const live = !!latest && Date.now() - +new Date(latest.updatedAt) < LIVE_MIN * 60_000

  // aurora ใช้สีของเรื่องที่มี (ไม่ซ้ำ) เติมด้วยพาเลตต์ให้ครบ 3
  const pal = [...new Set([...drafts.map((d) => d.token), ...COLOR_TOKENS])].slice(0, 3)
  const vars = { '--a1': `var(${tokenVar(pal[0])})`, '--a2': `var(${tokenVar(pal[1])})`, '--a3': `var(${tokenVar(pal[2])})` } as CSSProperties

  const stageCount = { justStarted: 0, inProgress: 0, almostThere: 0 }
  for (const d of drafts) stageCount[stageOf(d.words)]++

  return (
    <section className="grid gap-3 lg:grid-cols-[1.15fr_1fr]" style={vars}>
      {/* ซ้าย: ตัวเลขยักษ์ */}
      <div className="aurora-cover grain relative flex min-h-[15rem] flex-col justify-between rounded-[28px] p-6 text-white ring-1 ring-text/10 sm:p-8">
        <div aria-hidden className="absolute inset-0 bg-gradient-to-br from-black/45 via-black/25 to-black/50" />
        <div className="aurora-wave" aria-hidden />

        <div className="relative flex items-center justify-between gap-3">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/85">{labels.words}</p>
          {live && (
            <span className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1 text-xs font-medium backdrop-blur-md">
              <span aria-hidden className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full rounded-full bg-[rgb(var(--c-olive))] opacity-70 motion-safe:animate-ping" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[rgb(var(--c-olive))]" />
              </span>
              {labels.writingNow}
            </span>
          )}
        </div>

        <div className="relative">
          <p className="font-serif text-[clamp(4rem,10vw,7rem)] font-bold leading-[0.95] tabular-nums drop-shadow-[0_4px_24px_rgb(0_0_0/.45)]">
            <CountUp value={total} locale={locale} duration={1400} />
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-white/90">
            <span><b className="font-serif text-lg tabular-nums"><CountUp value={drafts.length} locale={locale} /></b> {labels.drafts}</span>
            {latest && (
              <span>{labels.lastWrote} <b className="font-semibold">{relativeTime(new Date(latest.updatedAt), locale)}</b></span>
            )}
          </div>
        </div>
      </div>

      {/* ขวา: สเปกตรัมคำ */}
      <div className="flex min-w-0 flex-col justify-between gap-5 rounded-[28px] bg-text/[0.06] p-6 ring-1 ring-text/10 sm:p-8">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-text/70">{labels.spectrum}</h2>

          <div className="group/bar mt-4 flex h-12 gap-[3px] overflow-hidden rounded-2xl">
            {drafts.map((d) => (
              <Link
                key={d.id}
                href={`/${locale}/drafts/${d.id}`}
                title={`${d.title || labels.untitled} · ${labels.wordsUnit(d.words)}`}
                aria-label={`${d.title || labels.untitled}: ${labels.wordsUnit(d.words)}`}
                style={{ flexGrow: Math.max(d.words, 1), minWidth: 10, background: `rgb(var(${tokenVar(d.token)}))` }}
                className="relative min-w-0 transition-[opacity,filter] duration-200 first:rounded-l-2xl last:rounded-r-2xl group-hover/bar:opacity-35 hover:!opacity-100 hover:brightness-110 focus-visible:!opacity-100 focus-visible:outline-offset-2"
              />
            ))}
          </div>

          <ul className="mt-4 space-y-1">
            {drafts.slice(0, 4).map((d) => (
              <li key={d.id}>
                <Link
                  href={`/${locale}/drafts/${d.id}`}
                  className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-text/[0.07] max-sm:min-h-10"
                >
                  <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `rgb(var(${tokenVar(d.token)}))` }} />
                  <span className="min-w-0 flex-1 truncate">{d.title || labels.untitled}</span>
                  <span aria-hidden className="h-px w-8 border-b border-dotted border-text/25 max-sm:hidden" />
                  <span className="shrink-0 tabular-nums text-text/75">{total ? Math.round((d.words / total) * 100) : 0}%</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <dl className="grid grid-cols-3 gap-2 border-t border-text/10 pt-4">
          {(['justStarted', 'inProgress', 'almostThere'] as const).map((k) => (
            <div key={k} className={stageCount[k] === 0 ? 'opacity-50' : ''}>
              <dd className="font-serif text-2xl font-bold tabular-nums leading-none">{stageCount[k]}</dd>
              <dt className="mt-1 text-xs text-text/75">{labels.stages[k]}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
