import type { CSSProperties, ReactNode } from 'react'
import { COLOR_TOKENS, PALETTE, tokenVar, type ColorToken } from '@/lib/palette'
import type { DraftItem } from '@/lib/data'
import type { Locale } from '@/lib/i18n'

/* ---------- helpers ---------- */
const hashToken = (id: string): ColorToken => {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return COLOR_TOKENS[h % COLOR_TOKENS.length]
}

/** สีประจำเรื่อง: mood หลักก่อน → ไม่มีใช้สีหมวด → ไม่มีอีกใช้สีคงที่จาก hash ของ id (ไม่สุ่มใหม่ทุกครั้ง) */
export const draftTint = (d: DraftItem, moodTokens: Record<string, string | undefined>, catToken?: string): ColorToken => {
  const t = moodTokens[d.moods[0]] ?? catToken
  return t && t in PALETTE ? (t as ColorToken) : hashToken(d.id)
}
export const tintStyle = (t: ColorToken): CSSProperties => ({ '--tint': `var(${tokenVar(t)})` }) as CSSProperties

const LEADING = new Set(['เ', 'แ', 'โ', 'ใ', 'ไ'])
const initialOf = (s: string) =>
  (Array.from(s.trim()).find((c) => !LEADING.has(c) && /[\p{L}\p{N}]/u.test(c)) ?? '“').toUpperCase()
const isThai = (s: string) => /[\u0E00-\u0E7F]/.test(s)

export const STALE_DAYS = 14
export const isStale = (iso: string) => Date.now() - +new Date(iso) > STALE_DAYS * 864e5
export const stageOf = (words: number) => (words < 60 ? 'justStarted' : words < 400 ? 'inProgress' : 'almostThere') as
  'justStarted' | 'inProgress' | 'almostThere'

export function relativeTime(date: Date, locale: Locale) {
  const rtf = new Intl.RelativeTimeFormat(locale === 'th' ? 'th-TH' : 'en-US', { numeric: 'auto' })
  const diff = Math.round((date.getTime() - Date.now()) / 1000)
  for (const [u, s] of [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]] as const) {
    if (Math.abs(diff) >= s) return rtf.format(Math.round(diff / s), u)
  }
  return rtf.format(0, 'second')
}

/* ---------- ปก ---------- */
export function DraftCover({ d }: { d: DraftItem }) {
  if (d.cover_path) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={d.cover_path}
        alt=""
        crossOrigin="anonymous"
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover opacity-80 transition-opacity duration-500 group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none"
      />
    )
  }
  const ch = initialOf(d.title || '…')
  const outline = !isThai(ch)
  return (
    <div
      aria-hidden="true"
      style={{ containerType: 'size' }}
      className="grain grid h-full w-full place-items-center overflow-hidden bg-[linear-gradient(150deg,rgb(var(--tint)/.7),rgb(var(--tint)/.14)_78%)]"
    >
      <span
        style={{ fontSize: '56cqmin', ...(outline ? { WebkitTextStroke: '2px rgb(var(--tint))', color: 'transparent' } : {}) }}
        className={`select-none font-serif font-bold leading-[1.3] ${outline ? 'opacity-90' : 'text-[rgb(var(--tint))] opacity-60'}`}
      >
        {ch}
      </span>
    </div>
  )
}

/* ---------- แถบคลื่นความคืบหน้า: แท่งที่เติมสี = สัดส่วนคำ (เป้า 500 คำ) ---------- */
const BARS = 28
export function DraftWave({ id, words, goal = 500, label }: { id: string; words: number; goal?: number; label: string }) {
  const filled = Math.min(BARS, Math.max(1, Math.round((words / goal) * BARS)))
  let seed = 0
  for (const c of id) seed = (seed * 33 + c.charCodeAt(0)) >>> 0
  return (
    <div role="img" aria-label={label} className="flex h-8 items-end gap-[3px]">
      {Array.from({ length: BARS }, (_, i) => {
        seed = (seed * 1103515245 + 12345) >>> 0
        const h = 30 + (seed % 70)
        const on = i < filled
        return (
          <span
            key={i}
            style={{ height: `${h}%` }}
            className={`w-full max-w-[6px] flex-1 rounded-full ${on ? 'bg-[rgb(var(--tint))]' : 'bg-text/15'}`}
          />
        )
      })}
    </div>
  )
}

/* ---------- equalizer + ชื่อเพลง ---------- */
export function Eq() {
  return (
    <span aria-hidden="true" className="inline-flex h-[0.8rem] items-end gap-[2px]">
      {[0.55, 1, 0.7, 0.9].map((h, i) => (
        <span key={i} className="eq-bar w-[2.5px] rounded-full bg-current" style={{ height: `${h * 100}%`, animationDelay: `${i * 0.15}s` }} />
      ))}
    </span>
  )
}

export const GLASS = 'inline-flex min-h-7 items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-[13px] font-medium text-white backdrop-blur-md'
export const PILL = 'inline-flex items-center gap-1.5 rounded-full bg-text/10 px-2.5 py-1 text-[13px]'

export function Dot({ token }: { token?: string }) {
  return <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: `rgb(var(${tokenVar(token && token in PALETTE ? token : 'accent')}))` }} />
}

export function PenIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  )
}
export function ArrowIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M5 12h14" /><path d="m13 6 6 6-6 6" />
    </svg>
  )
}

export const Row = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap items-center gap-2">{children}</div>
