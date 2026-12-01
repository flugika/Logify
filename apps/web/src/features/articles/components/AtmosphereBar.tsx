'use client'
import type { CSSProperties } from 'react'
import { Tooltip } from '@/components/ui/Tooltip'

export type AtmoMood = { slug: string; label: string; token: string }

/**
 * แถบ "บรรยากาศของเรื่อง" เหนือหน้ากระดาษ: โชว์เพลง + ความรู้สึกที่เลือก
 * ให้นักเขียนเห็นตลอดว่ากำลังเขียนเรื่องที่ "มีเสียง" อะไร และกดข้ามไปแก้ได้ทันที
 */
export function AtmosphereBar({ moods, track, labels, onJump }: {
  moods: AtmoMood[]
  track: { title: string; artist?: string | null } | null
  labels: { musicEmpty: string; moodEmpty: string; change: string }
  onJump: (target: 'mood' | 'music') => void
}) {
  return (
    <div className="atmo mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-3.5 py-2.5 ring-1 ring-text/10">
      <Tooltip content={labels.change} side="bottom">
        <button type="button" onClick={() => onJump('music')} aria-label={labels.change}
          className="group flex min-w-0 touch-manipulation items-center gap-2.5 rounded-xl text-left transition-opacity hover:opacity-85">
          <span aria-hidden="true" className="relative inline-block h-8 w-8 shrink-0">
            <span className={`vinyl-disc absolute inset-0 rounded-full ${track ? 'motion-safe:[animation:vinyl_6s_linear_infinite]' : 'opacity-50'}`}>
              <span className="vinyl-grooves absolute inset-0 rounded-full" />
              <span className="vinyl-label absolute inset-[28%] rounded-full" />
            </span>
          </span>
          <span className="min-w-0 text-sm leading-tight">
            {track ? (
              <>
                <span className="block truncate font-serif font-bold">{track.title}</span>
                {track.artist && <span className="block truncate text-xs text-text/70">{track.artist}</span>}
              </>
            ) : <span className="text-text/70 underline-offset-2 group-hover:underline">{labels.musicEmpty}</span>}
          </span>
        </button>
      </Tooltip>

      <span aria-hidden="true" className="hidden h-5 w-px bg-text/15 sm:block" />

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {moods.length === 0 ? (
          <button type="button" onClick={() => onJump('mood')} className="touch-manipulation text-sm text-text/70 underline-offset-2 hover:underline">
            {labels.moodEmpty}
          </button>
        ) : moods.map((m, i) => (
          <span key={m.slug} style={{ '--tint': `var(--c-${m.token})` } as CSSProperties}
            className="inline-flex h-7 items-center gap-1.5 rounded-full bg-[rgb(var(--tint)/.18)] px-2.5 text-xs font-medium ring-1 ring-[rgb(var(--tint)/.55)]">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[rgb(var(--tint))]" />
            {i === 0 ? '★ ' : ''}{m.label}
          </span>
        ))}
      </div>
    </div>
  )
}