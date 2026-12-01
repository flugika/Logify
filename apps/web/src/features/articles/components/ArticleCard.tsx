import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'
import { Chip, Dot } from '@/components/ui/Chip'
import { Icon } from '@/components/ui/Icon'
import type { Taxonomy } from '@/lib/data'
import type { Locale } from '@/lib/i18n'
import { isMixed } from '@/features/articles/lib/detect-lang'
import { T } from '@/lib/i18n/t'
import { TiltArticle } from './TiltArticle'
import { PALETTE, tokenVar } from '@/lib/palette'
import { Article } from '../types'

type Props = {
  a: Article
  locale: Locale
  t: T
  categories: Taxonomy[]
  moods: Taxonomy[]
  cornerAction?: ReactNode
}

/** รูปทรงปกของไทล์ (กำหนดโดยตำแหน่งในแถว ไม่ใช่หมวด):
 *  portrait = สูง 4:5 · wide = กว้าง 4:3 · fill = ยืดให้ก้นการ์ดเสมอกับใบข้างๆ */
export type TileVariant = 'portrait' | 'portrait-banner' | 'wide' | 'fill'

const nm = (locale: Locale, x: Pick<Taxonomy, 'name_th' | 'name_en'>) => (locale === 'th' ? x.name_th : x.name_en)

const shortDate = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-US', { day: 'numeric', month: 'short' }).format(new Date(iso))

const langLabel = (a: Article) =>
  isMixed(a.lang_mix) ? Object.keys(a.lang_mix).map((k) => k.toUpperCase()).join('+') : a.lang.toUpperCase()

/* ---------- สีประจำเรื่อง: mood ก่อน ไม่มีค่อยใช้สีหมวด ---------- */
const tintStyle = (token?: string): CSSProperties =>
  ({ '--tint': `var(${tokenVar(token && token in PALETTE ? token : 'accent')})` }) as CSSProperties

const LEADING_VOWELS = new Set(['เ', 'แ', 'โ', 'ใ', 'ไ'])
const initialOf = (title: string) =>
  (Array.from(title.trim()).find((c) => !LEADING_VOWELS.has(c) && /[\p{L}\p{N}]/u.test(c)) ?? '“').toUpperCase()

const GLASS = 'inline-flex min-h-7 items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-[13px] font-medium text-white backdrop-blur-md'
const PILL = 'inline-flex items-center gap-1.5 rounded-full bg-text/10 px-2.5 py-1 text-[13px]'

/** กราฟเสียงเล็กๆ: animate = ขยับตลอด | hover = ขยับเมื่อ hover/focus การ์ด (ต้องอยู่ใน .group) */
function Eq({ animate = false, hover = false }: { animate?: boolean; hover?: boolean }) {
  return (
    <span aria-hidden="true" className="inline-flex h-[0.8rem] items-end gap-[2px]">
      {[0.55, 1, 0.7, 0.9].map((h, i) => (
        <span
          key={i}
          className={`w-[2.5px] rounded-full bg-current ${animate ? 'eq-bar' : hover ? 'eq-hover' : ''}`}
          style={{ height: `${h * 100}%`, animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </span>
  )
}

function Avatar({ a, size = 'h-7 w-7' }: { a: Article; size?: string }) {
  const initial = Array.from(a.author.pen_name)[0] ?? '?'
  return a.author.avatar_path ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={a.author.avatar_path} alt="" width={32} height={32} loading="lazy" className={`${size} shrink-0 rounded-full object-cover`} />
  ) : (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-fg`}>
      {initial}
    </span>
  )
}

const isThai = (s: string) => /[\u0E00-\u0E7F]/.test(s)
const firstLine = (s?: string | null) => (s ?? '').split('\n').find((l) => l.trim())?.trim() ?? ''

/**
 * ปก
 * - มีรูป: ไม่มี gradient/สีทับ ลดความจัดด้วย opacity 80% แล้วเต็ม 100% ตอน hover/focus การ์ด (การ์ดต้องมีคลาส group)
 *   crossOrigin="anonymous" เพื่อให้ AmbientFeed อ่านพิกเซลดึงสีจากรูปได้ (ถ้าแหล่งเก็บรูปไม่ส่ง CORS รูปจะไม่ขึ้น ให้ลบ attribute นี้ออก
 *   แล้ว ambient จะ fallback เป็นสี mood)
 * - ไม่มีรูป: ไล่สี mood + grain + ตัวอักษรแรกแบบ outline (ไทยใช้ตัวทึบจาง) / กวีใช้บรรทัดแรกของบทกวี
 */
function Cover({ a, eager = false, corner = false }: { a: Article; eager?: boolean; corner?: boolean }) {
  if (a.cover_path) {
    return (
      <div className="h-full w-full bg-surface">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={a.cover_path}
          alt=""
          width={800}
          height={600}
          crossOrigin="anonymous"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className="h-full w-full object-cover opacity-80 transition-opacity duration-500 group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none"
        />
      </div>
    )
  }

  const poem = a.category === 'poetry' ? firstLine(a.excerpt) : ''
  const ch = initialOf(a.title)
  const outline = !isThai(ch)

  return (
    <div
      aria-hidden="true"
      style={{ containerType: 'size' }}
      className={`grain grid h-full w-full overflow-hidden bg-[linear-gradient(150deg,rgb(var(--tint)/.7),rgb(var(--tint)/.14)_78%)] ${corner ? 'place-items-start justify-items-start p-6 sm:p-9' : 'place-items-center'}`}
    >
      {poem ? (
        <span className="line-clamp-4 max-w-[80%] select-none px-4 text-center font-serif text-[9cqmin] font-bold leading-[1.5] text-[rgb(var(--text))] opacity-80">
          {poem}
        </span>
      ) : (
        <span
          style={{
            fontSize: corner ? '34cqmin' : '56cqmin',
            ...(outline ? { WebkitTextStroke: '2px rgb(var(--tint))', color: 'transparent' } : {}),
          }}
          className={`select-none font-serif font-bold leading-[1.3] ${outline ? 'opacity-90' : 'text-[rgb(var(--tint))] opacity-60'}`}
        >
          {ch}
        </span>
      )}
    </div>
  )
}

function partsOf({ a, categories, moods }: Props) {
  const cat = categories.find((c) => c.slug === a.category)
  const cardMoods = a.moods
    .slice(0, 2)
    .map((m) => moods.find((x) => x.slug === m))
    .filter((m): m is Taxonomy => Boolean(m))
  return { cat, cardMoods, style: tintStyle(cardMoods[0]?.color_token ?? cat?.color_token) }
}

const Meta = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">{children}</span>
)

/** ยอดเข้าชมโชว์สาธารณะเมื่อถึงเกณฑ์นี้ (ต่ำกว่านี้เห็นเฉพาะเจ้าของในแผงสถิติ) */
const VIEWS_PUBLIC_MIN = 50
const compactNf: Record<string, Intl.NumberFormat> = {}
const compact = (n: number, locale: Locale) =>
  (compactNf[locale] ??= new Intl.NumberFormat(locale === 'th' ? 'th-TH' : 'en-US', { notation: 'compact', maximumFractionDigits: 1 })).format(n)

function Views({ a, locale, t, size = 14 }: { a: Article; locale: Locale; t: T; size?: number }) {
  const n = a.view_count ?? 0
  if (n < VIEWS_PUBLIC_MIN) return null
  return (
    <Meta>
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
      </svg>
      <span aria-hidden>{compact(n, locale)}</span>
      <span className="sr-only">{n} {t.articles?.views ?? 'views'}</span>
    </Meta>
  )
}

const TITLE_HOVER = 'decoration-[rgb(var(--tint))] decoration-2 underline-offset-[6px] group-hover:underline group-focus-within:underline'

/** แผงกระจกสีเรื่องที่โผล่ตอน hover/focus (ยื่นออกนอกการ์ด 12px ไม่กระทบเลย์เอาต์) */
function HoverPanel() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -inset-3 -z-10 rounded-[28px] bg-[rgb(var(--tint)/.14)] opacity-0 shadow-[0_34px_70px_-34px_rgb(var(--tint)/.95)] ring-1 ring-[rgb(var(--tint)/.5)] backdrop-blur-md transition-opacity duration-300 group-hover:opacity-100 group-focus-within:opacity-100 motion-reduce:transition-none"
    />
  )
}

/* ---------- ลายกุหลาบ guilloche + ซีลฟอยล์ (ภาษาเดียวกับ Encore Pass) ---------- */
const ROS_A = Array.from({ length: 36 }, (_, i) => i * 5)
const ROS_B = Array.from({ length: 24 }, (_, i) => i * 7.5 + 2)

/** ลายกุหลาบเส้นบางจากวงรีหมุนซ้อน: สีตามสีเรื่อง (currentColor) ขอบจางหายด้วย mask
 *  ตั้งตำแหน่ง/ขนาดผ่าน className จากที่เรียก */
function Rosette({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="-100 -100 200 200" className={className}>
      <g fill="none" stroke="currentColor" strokeWidth=".32">
        {ROS_A.map((r) => <ellipse key={r} rx="92" ry="34" transform={`rotate(${r})`} />)}
      </g>
      <g fill="none" stroke="currentColor" strokeWidth=".28" opacity=".8">
        {ROS_B.map((r) => <ellipse key={r} rx="64" ry="20" transform={`rotate(${r})`} />)}
      </g>
      <g fill="none" stroke="currentColor" strokeWidth=".4">
        <circle r="96" /><circle r="98.5" />
      </g>
    </svg>
  )
}

/** ซีลฟอยล์: ข้อความรอบวง = หมวด • ภาษา • วันที่ | กลาง = เวลาอ่าน (ข้อมูลจริงของเรื่อง)
 *  ฟอยล์ไล่สีพาเลตต์แบรนด์ (accent→plum→indigo→teal) เหมือนแถบเวลา/ตัวอักษร aurora */
function Seal({ a, ring, minutes, unit, className = '' }: { a: Article; ring: string; minutes: number; unit: string; className?: string }) {
  const uid = a.slug.replace(/[^a-z0-9]/gi, '') || 'x'
  const thai = isThai(unit)
  return (
    <svg aria-hidden="true" viewBox="0 0 120 120" className={className}>
      <defs>
        <linearGradient id={`foil-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="rgb(var(--c-accent))" />
          <stop offset=".35" stopColor="rgb(var(--c-plum))" />
          <stop offset=".7" stopColor="rgb(var(--c-indigo))" />
          <stop offset="1" stopColor="rgb(var(--c-teal))" />
        </linearGradient>
        <path id={`ring-${uid}`} d="M60,60 m-45,0 a45,45 0 1,1 90,0 a45,45 0 1,1 -90,0" />
      </defs>
      <circle cx="60" cy="60" r="58" fill="rgb(var(--bg)/.88)" />
      <circle cx="60" cy="60" r="58" fill="none" stroke={`url(#foil-${uid})`} strokeWidth="2.2" />
      <circle cx="60" cy="60" r="53.5" fill="none" stroke={`url(#foil-${uid})`} strokeWidth=".6" />
      <circle cx="60" cy="60" r="33" fill="none" stroke={`url(#foil-${uid})`} strokeWidth="1.1" />
      <text fontSize="10.5" fontWeight="800" fill={`url(#foil-${uid})`}>
        <textPath href={`#ring-${uid}`} textLength="278" lengthAdjust="spacing">{ring}</textPath>
      </text>
      <text x="60" y="64" textAnchor="middle" fontSize={minutes > 99 ? 24 : 32} fontWeight="700" fill="rgb(var(--text))" style={{ fontFamily: 'var(--font-serif, Georgia, serif)' }}>
        {minutes}
      </text>
      <text x="60" y="80" textAnchor="middle" fontSize="9.5" fontWeight="600" letterSpacing={thai ? 0 : 1.5} fill="rgb(var(--text)/.85)">
        {thai ? unit : unit.toUpperCase()}
      </text>
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/* ใบเด่น (มุม 32)                                                      */
/* มีรูป  → แยกซ้าย-ขวา: รูปล้วนไม่มีอะไรทับ + แผงข้อความ 3 ชั้น             */
/*          แผงขวา: เหมือนบัตรที่ปั๊มตรา ลายกุหลาบ + ซีลฟอยล์ / บน = ผู้เขียน / ล่าง = เนื้อเรื่อง */
/* ไม่มีรูป → ปกไล่สีเต็มใบ ข้อความทับด้วยพื้นไล่เข้ม                      */
/* ------------------------------------------------------------------ */
export function FeaturedArticle(props: Props) {
  const { a, locale, t, cornerAction } = props
  const { cat, cardMoods, style } = partsOf(props)
  const link = `/${locale}/a/${a.slug}`

  if (a.cover_path) {
    return (
      <article
        data-ambient
        data-cover={a.cover_path}
        style={style}
        className="spot-item group relative isolate grid overflow-hidden rounded-[32px] bg-surface/50 ring-1 ring-text/10 transition-[box-shadow,opacity] duration-500 hover:shadow-[0_40px_90px_-40px_rgb(var(--tint)/.9)] focus-within:shadow-[0_40px_90px_-40px_rgb(var(--tint)/.9)] motion-reduce:transition-none lg:grid-cols-[1.15fr_1fr] hover:cursor-pointer"
      >
        <div className="relative aspect-[4/3] lg:aspect-square">
          <Cover a={a} eager />
          {a.clip_id && (
            <span className="sound-badge absolute left-4 top-4">
              <Eq animate />{t.articles.soundtrackFull}
            </span>
          )}
        </div>

        {/* แผงข้อความ = บัตรที่ปั๊มตรา: เส้นปะที่รอยต่อกับปก (เหมือนรอยฉีกตั๋ว), ลายกุหลาบเส้นบางสีเรื่อง,
            ซีลฟอยล์กลางลาย (เวลาอ่าน + หมวด/ภาษา/วันที่) ลายจางหายก่อนถึงชิปอารมณ์ ชื่อเรื่องจึงสะอาด */}
        <div className="relative isolate flex flex-col justify-between gap-8 overflow-hidden bg-[radial-gradient(60%_50%_at_64%_31%,rgb(var(--tint)/.22),transparent_70%),linear-gradient(160deg,rgb(var(--tint)/.12),rgb(var(--surface))_60%)] p-7 before:absolute before:inset-y-7 before:left-0 before:border-l-2 before:border-dashed before:border-text/20 before:content-[''] sm:p-10 lg:p-12">
          <Rosette className="pointer-events-none absolute -z-10 left-[80%] top-[26%] w-[110%] -translate-x-1/2 -translate-y-1/2 text-[rgb(var(--tint))] opacity-50 transition-transform duration-[1200ms] ease-out [mask-image:radial-gradient(circle,#000_30%,transparent_66%)] group-hover:rotate-[8deg] motion-reduce:transition-none sm:left-[72%] sm:w-[100%] lg:left-[64%] lg:top-[31%] lg:w-[96%]" />
          <Seal
            a={a}
            ring={[cat ? nm(locale, cat) : null, langLabel(a), shortDate(a.published_at, locale), 'LOGIFY', '']
              .filter((x) => x !== null)
              .join(' • ')
              .toUpperCase()}
            minutes={a.reading_minutes}
            unit={t.minRead}
            className="pointer-events-none absolute left-[80%] top-[26%] w-28 -translate-x-1/2 -translate-y-1/2 -rotate-[8deg] drop-shadow-[0_10px_18px_rgb(0_0_0/.35)] transition-transform duration-700 ease-out group-hover:rotate-[4deg] motion-reduce:transition-none sm:left-[72%] sm:w-32 lg:left-[64%] lg:top-[31%] lg:w-[9.5rem]"
          />

          {/* บน: ผู้เขียนเป็นหน้าเป็นตาของการ์ด (เว้นขวาให้ป้ายภาษา) */}
          <div className="flex items-center gap-3.5 pr-20">
            <Link href={`/${locale}/u/${a.author.username}`} className="relative z-10 flex min-w-0 items-center gap-3.5 hover:opacity-90">
              <span className="inline-flex shrink-0 rounded-full shadow-[0_0_18px_rgb(var(--tint)/.5)] ring-2 ring-[rgb(var(--tint))]">
                <Avatar a={a} size="h-12 w-12" />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-serif text-xl font-bold leading-[1.3]">{a.author.pen_name}</span>
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-text/80">
                  {cat && (
                    <span className="inline-flex items-center gap-1.5">
                      <Dot token={cat.color_token} />{nm(locale, cat)}
                    </span>
                  )}
                  <time dateTime={a.published_at} className="tabular-nums">{shortDate(a.published_at, locale)}</time>
                </span>
              </span>
            </Link>
          </div>

          {/* ล่าง */}
          <div className="flex flex-col gap-4">
            {(cardMoods.length > 0 || a.editors_pick) && (
              <div className="flex flex-wrap items-center gap-2">
                {a.editors_pick && <Chip>★ {t.articles.editorsPick}</Chip>}
                {cardMoods.map((m) => <span key={m.slug} className={PILL}><Dot token={m.color_token} />{nm(locale, m)}</span>)}
              </div>
            )}

            <Link href={link} lang={a.lang} className="block after:absolute after:inset-0 after:content-['']">
              <h2 className={`font-serif text-4xl font-bold leading-[1.2] sm:text-5xl lg:text-6xl ${TITLE_HOVER}`}>{a.title}</h2>
              {a.excerpt && <p className="mt-4 line-clamp-3 text-base leading-[1.8] text-text/80 sm:text-lg">{a.excerpt}</p>}
            </Link>

            {/* เวลาอ่านอยู่บนซีลแล้ว แถวนี้เหลือยอดวิว/ไลก์ */}
            <div className="mt-2 flex items-center gap-4 border-t border-text/10 pt-5 text-[13px] text-text/80 sm:text-sm">
              <Views a={a} locale={locale} t={t} size={15} />
              <Meta><Icon name="heart" size={15} />{a.like_count}</Meta>
            </div>
          </div>
        </div>

        {/* ป้ายภาษา: อยู่บนแผงข้อความ (พื้นเปลี่ยนตามธีม) จึงใช้ lang-badge-panel ที่อิง token */}
        <span
          className="lang-badge lang-badge-panel absolute z-10 right-5 top-5 sm:right-7 sm:top-7"
          title={a.lang.toUpperCase()}
        >
          {langLabel(a)}
        </span>
        {cornerAction}
      </article>
    )
  }

  return (
    <article
      data-ambient
      style={style}
      className="spot-item group relative isolate flex min-h-[26rem] flex-col justify-end overflow-hidden rounded-[32px] ring-1 ring-text/10 transition-opacity duration-300 sm:min-h-[34rem] lg:min-h-[38rem]"
    >
      <div className="absolute inset-0 -z-10"><Cover a={a} eager corner /></div>
      {/* ไม่มีรูป → ไล่เข้มได้ เพราะเป็นพื้นของปกเองและต้องให้ตัวอักษรอ่านออก */}
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-black/90 via-black/50 to-black/5" />

      <div className="space-y-4 p-6 text-white sm:p-10 lg:p-12">
        <div className="flex flex-wrap items-center gap-2">
          {a.clip_id && <span className="sound-badge"><Eq animate />{t.articles.soundtrackFull}</span>}
          {cardMoods.map((m) => <span key={m.slug} className={GLASS}><Dot token={m.color_token} />{nm(locale, m)}</span>)}
          {cat && <span className={GLASS}><Dot token={cat.color_token} />{nm(locale, cat)}</span>}
        </div>

        <Link href={link} lang={a.lang} className="block max-w-[44rem] after:absolute after:inset-0 after:content-['']">
          <h2 className="font-serif text-4xl font-bold leading-[1.25] decoration-white/60 decoration-2 underline-offset-[6px] group-hover:underline group-focus-within:underline sm:text-5xl lg:text-[3.5rem]">{a.title}</h2>
          {a.excerpt && <p className="mt-4 line-clamp-2 text-base leading-[1.8] text-white/90 sm:text-lg">{a.excerpt}</p>}
        </Link>

        <div className="flex items-center gap-4 text-[13px] text-white/90 sm:text-sm">
          <Link href={`/${locale}/u/${a.author.username}`} className="relative z-10 flex min-w-0 items-center gap-2.5 hover:text-white">
            <Avatar a={a} size="h-8 w-8" />
            <span className="truncate font-semibold text-white">{a.author.pen_name}</span>
          </Link>
          <span className="ml-auto inline-flex items-center gap-3">
            <Views a={a} locale={locale} t={t} size={15} />
            <Meta><Icon name="heart" size={15} />{a.like_count}</Meta>
          </span>
          <span className="shrink-0 tabular-nums">{a.reading_minutes} {t.minRead}</span>
        </div>
      </div>

      {cornerAction}
    </article>
  )
}

/* ------------------------------------------------------------------ */
/* ไทล์ (มุม 20): ไม่มีกล่องพื้นหลังตอนพัก ปกลอยบนพื้น ambient             */
/* hover/focus → แผงกระจกสีเรื่องล้อมทั้งใบ + ลอยขึ้น + ใบอื่นหรี่ (.spot)     */
/* ความสูงปกมาจาก variant (ตำแหน่งในแถว) ก้นการ์ดในแถวเดียวกันเสมอกัน       */
/* ------------------------------------------------------------------ */
export function StoryTile(props: Props & { variant?: TileVariant }) {
  const { a, locale, t, variant = 'wide', cornerAction } = props
  const { cat, cardMoods, style } = partsOf(props)

  const coverBox =
    variant === 'portrait' ? 'aspect-[4/5]'
      : variant === 'portrait-banner' ? 'aspect-[4/3] sm:aspect-[16/9] lg:aspect-[4/5]'
        : variant === 'wide' ? 'aspect-[4/3]'
          : 'aspect-[4/3] lg:aspect-auto lg:min-h-[20rem] lg:flex-1'

  return (
    <TiltArticle
      data-ambient
      data-cover={a.cover_path ?? undefined}
      style={style}
      className="spot-item group relative isolate flex h-full flex-col transition-[opacity,transform] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] hover:-translate-y-1.5 focus-within:-translate-y-1.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      <HoverPanel />

      {/* data-tilt: TiltArticle เอียงเฉพาะปก (ฟัง pointer ที่ article เพราะลิงก์ after:inset-0 ทับปกอยู่) */}
      <div data-tilt className={`tilt pointer-events-none relative z-[1] ${coverBox} overflow-hidden rounded-[20px] ring-1 ring-text/10`}>
        <div className="h-full w-full transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100">
          <Cover a={a} />
        </div>
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          {a.clip_id ? <span className="sound-badge"><Eq hover />{t.articles.soundtrackShort}</span> : <span />}
          {/* อยู่บนรูป (พื้นไม่เปลี่ยนตามธีม) จึงใช้กระจกเข้มแบบปกติ ไม่ใช่ lang-badge-panel */}
          <span className="lang-badge" title={a.lang.toUpperCase()}>{langLabel(a)}</span>
        </div>
        <span aria-hidden="true" className="tilt-sheen" />
        {cornerAction}
      </div>

      <div className="flex flex-1 flex-col px-1 pt-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
          {cat && <span className="inline-flex items-center gap-1.5 font-medium text-text/85"><Dot token={cat.color_token} />{nm(locale, cat)}</span>}
          {cardMoods.map((m) => <span key={m.slug} className={PILL}><Dot token={m.color_token} />{nm(locale, m)}</span>)}
        </div>
        <Link href={`/${locale}/a/${a.slug}`} lang={a.lang} className="mt-2.5 block after:absolute after:inset-0 after:content-['']">
          <h2 className={`line-clamp-2 break-words font-serif text-xl font-bold leading-[1.4] ${TITLE_HOVER}`}>{a.title}</h2>
          {a.excerpt && <p className="mt-2 line-clamp-3 text-[15px] leading-[1.8] text-text/80">{a.excerpt}</p>}
        </Link>

        {/* mt-auto: ชื่อผู้เขียน/ไลก์ชิดก้นการ์ดเสมอ ข้อความสั้นยาวต่างกันก็ไม่ทำให้ก้นเหลื่อม */}
        <div className="mt-auto flex items-center gap-3 pt-4 text-[13px] text-text/80">
          <Link href={`/${locale}/u/${a.author.username}`} className="relative z-10 flex min-w-0 items-center gap-2 hover:text-text">
            <Avatar a={a} size="h-6 w-6" />
            <span className="truncate font-medium text-text">{a.author.pen_name}</span>
          </Link>
          <span className="ml-auto inline-flex items-center gap-3">
            <Views a={a} locale={locale} t={t} size={14} />
            <Meta><Icon name="heart" size={14} />{a.like_count}</Meta>
          </span>
          <span className="shrink-0 tabular-nums">{a.reading_minutes} {t.minRead}</span>
        </div>
      </div>
    </TiltArticle>
  )
}

/* ------------------------------------------------------------------ */
/* แถว (More stories): hover แล้ว "ลอย" ขึ้น พื้นเรืองสีเรื่อง            */
/* ปกเอียง+ขยาย ข้อความเลื่อนเข้า                                          */
/* ------------------------------------------------------------------ */
export function ArticleCard(props: Props) {
  const { a, locale, t } = props
  const { cat, cardMoods, style } = partsOf(props)

  return (
    <article
      data-ambient
      data-cover={a.cover_path ?? undefined}
      style={style}
      className="spot-item group relative -mx-4 flex gap-4 rounded-2xl border-t border-text/10 px-4 py-6 transition-[transform,background-color,box-shadow,border-color,opacity] duration-300 ease-[cubic-bezier(.2,.8,.2,1)] hover:-translate-y-1.5 hover:border-transparent hover:bg-[rgb(var(--tint)/.14)] hover:shadow-[0_30px_60px_-32px_rgb(var(--tint)/.95)] focus-within:-translate-y-1.5 focus-within:border-transparent focus-within:bg-[rgb(var(--tint)/.14)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:gap-6"
    >
      <div className="min-w-0 flex-1 transition-transform duration-300 ease-out group-hover:translate-x-1.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px]">
          {cat && <span className="inline-flex items-center gap-1.5 font-medium text-text/85"><Dot token={cat.color_token} />{nm(locale, cat)}</span>}
          {a.editors_pick && <Chip>★ {t.articles.editorsPick}</Chip>}
          {a.clip_id && (
            <span className="inline-flex items-center gap-1.5 text-text/85">
              <Eq hover />{t.articles.soundtrackShort}
            </span>
          )}
          <span className="ml-auto font-semibold tracking-wide text-text/75" title={a.lang.toUpperCase()}>{langLabel(a)}</span>
        </div>

        <Link href={`/${locale}/a/${a.slug}`} lang={a.lang} className="mt-2.5 block after:absolute after:inset-0 after:content-['']">
          <h2 className={`break-words font-serif text-xl font-bold leading-[1.4] sm:text-2xl ${TITLE_HOVER}`}>{a.title}</h2>
          {a.excerpt && <p className="mt-2 line-clamp-2 text-[15px] leading-[1.8] text-text/80 sm:text-base">{a.excerpt}</p>}
        </Link>

        {cardMoods.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {cardMoods.map((m) => <span key={m.slug} className={PILL}><Dot token={m.color_token} />{nm(locale, m)}</span>)}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-text/80">
          <Link href={`/${locale}/u/${a.author.username}`} className="relative z-10 flex min-w-0 items-center gap-2 hover:text-text">
            <Avatar a={a} />
            <span className="truncate font-medium text-text">{a.author.pen_name}</span>
          </Link>
          <span className="hidden shrink-0 tabular-nums sm:inline">{shortDate(a.published_at, locale)}</span>
          <span className="ml-auto inline-flex items-center gap-3">
            <Views a={a} locale={locale} t={t} size={14} />
            <Meta><Icon name="heart" size={14} />{a.like_count}</Meta>
          </span>
          <span className="shrink-0 tabular-nums">{a.reading_minutes} {t.minRead}</span>
        </div>
      </div>

      <div className="aspect-[3/4] w-24 shrink-0 self-start overflow-hidden rounded-xl shadow-none ring-1 ring-text/10 transition-[transform,box-shadow] duration-500 ease-[cubic-bezier(.2,.8,.2,1)] group-hover:-rotate-2 group-hover:scale-[1.07] group-hover:shadow-[0_18px_36px_-14px_rgb(var(--tint)/.9)] motion-reduce:transition-none motion-reduce:group-hover:transform-none sm:w-32">
        <Cover a={a} />
      </div>
    </article>
  )
}