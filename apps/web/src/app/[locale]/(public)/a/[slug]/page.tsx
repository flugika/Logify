import { ARTICLE_CARD_V } from '@/features/articles/lib/share/share-options'
import { resolveShareLink } from '@/features/articles/lib/share/share-links'
import { getShareEntitlements } from '@/features/articles/lib/share/share-entitlement'
import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { ArticleActions } from '@/features/articles/components/ArticleActions'
import { NameCard } from '@/features/articles/components/NameCard'
import { Avatar } from '@/features/profile/components/Avatar'
import { FollowButton } from '@/features/profile/components/FollowButton'
import { Icon } from '@/components/ui/Icon'
import { MusicPlayer } from '@/features/music/components/MusicPlayer'
import { StoryRenderer } from '@/features/articles/components/StoryRenderer'
import { type Locale } from '@/lib/i18n'
import { getArticle, getCategories, getClip, getMoods, getReportTopics } from '@/lib/data'
import { getT } from '@/lib/i18n/t'
import { getCurrentUserId } from '@/lib/auth/session'
import { COVER_HERO_CLASS } from '@/features/articles/lib/cover'
import { moodPalette } from '@/features/articles/lib/mood-palette'
import { NameCardThreads, NameCardRosette } from '@/features/articles/components/NameCardArt'
import { Logo } from '@/components/ui/Logo'
import { getViewerArticleState } from '@/features/engagement/lib/queries'
import { extractUnits, previewUnits } from '@/features/articles/lib/share/share-units'
import { ViewTracker } from '@/features/articles/components/ViewTracker'
import { ArticleBooks } from '@/features/books/components/ArticleBooks'
import { getBooksOfArticle } from '@/features/books/lib/queries'

type P = { params: Promise<{ locale: Locale; slug: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }

export async function generateMetadata({ params, searchParams }: P) {
  const { slug } = await params
  const a = await getArticle(slug)
  if (!a) return {}
  // ลิงก์สั้น ?c= → og:image เป็นการ์ดท่อนที่เลือก; รหัสไม่ถูกต้อง/ไม่ใช่ของบทความนี้ = ใช้ปกเดิม
  const sp = (await searchParams) ?? {}
  const code = typeof sp.c === 'string' ? sp.c : null
  const cardImg = code && (await resolveShareLink(code, slug))
    ? [{ url: `/api/article-card/${encodeURIComponent(slug)}?c=${code}&v=${ARTICLE_CARD_V}`, width: 1200, height: 630, alt: a.title }]
    : null
  return {
    title: a.title,
    openGraph: { title: a.title, description: a.excerpt, type: 'article' as const, images: cardImg ?? (a.cover_path ? [a.cover_path] : undefined) },
    ...(cardImg ? { twitter: { card: 'summary_large_image' as const, images: [cardImg[0].url] } } : {}),
  }
}

const step = (i: number) => ({ ['--i' as string]: i })
const BARS = [0.45, 0.8, 0.55, 1, 0.65] as const

export default async function ArticlePage({ params }: P) {
  const { locale, slug } = await params
  const a = await getArticle(slug)
  if (!a) notFound()
  const autoplay = (await cookies()).get('autoplay')?.value === '1'
  const t = getT(locale)
  const [music, books, categories, moods, uid, reportTopics] = await Promise.all([
    getClip(a.clip_id), getBooksOfArticle(a.id), getCategories(), getMoods(),
    getCurrentUserId(),
    getReportTopics(locale),
  ])

  const loginHref = `/${locale}/login?next=${encodeURIComponent(`/${locale}/a/${slug}`)}`
  const viewer = await getViewerArticleState(a.id, !!uid)
  const nameLen = [...a.author.pen_name].length
  const nameTier = nameLen <= 9 ? 's' : nameLen <= 15 ? 'm' : 'l'

  const range =
    music && a.hook_start_ms != null && a.hook_end_ms != null
      ? { start: a.hook_start_ms, end: a.hook_end_ms }
      : music
        ? { start: music.clip.start_ms, end: music.clip.end_ms }
        : null

  const nm = (x: { name_th: string; name_en: string }) => (locale === 'th' ? x.name_th : x.name_en)
  const cat = categories.find((c) => c.slug === a.category)
  const articleMoods = a.moods.flatMap((m) => moods.find((y) => y.slug === m) ?? [])

  // พาเลตต์การ์ด: mood มีอย่างน้อย 1 ตัว → เติมสีข้างเคียงบนวงสีให้ครบ 3 สีเสมอ (ดู mood-palette.ts)
  const pal = moodPalette(articleMoods.map((x) => x.color_token), cat?.color_token)
  const [m1, m2, m3] = pal.tokens
  const moodVars = {
    ['--mood-rgb' as string]: `var(--c-${m1})`,
    ['--mood-rgb-2' as string]: `var(--c-${m2})`,
    ['--mood-rgb-3' as string]: `var(--c-${m3})`,
    // สีที่สังเคราะห์ (ไม่ได้มาจาก mood จริง) ลดความเข้มลง จึงเป็นแค่ "บรรยากาศ" ไม่แย่งสีหลัก
    ['--w2' as string]: pal.real >= 2 ? 1 : 0.6,
    ['--w3' as string]: pal.real >= 3 ? 1 : 0.5,
  }

  const raw = a as unknown as Record<string, unknown>
  const when = [raw.published_at, raw.created_at].find((v): v is string => typeof v === 'string')
  const whenLabel = when
    ? new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }).format(new Date(when))
    : null

  const authorHref = `/${locale}/u/${a.author.username}`
  const isOwn = !!uid && uid === a.author.id
  // ท่อนที่เลือกแชร์ได้ (ข้อความย่อ ลด payload; n/h ยังเป็นของข้อความเต็ม)
  const shareUnits = previewUnits(extractUnits(a.content))
  const musicThumb = music ? `https://i.ytimg.com/vi/${music.track.provider_track_id}/hqdefault.jpg` : null

  return (
    <article className="-mt-6 pb-20" style={moodVars}>
      <div className={`bleed relative overflow-hidden bg-primary ${COVER_HERO_CLASS}`}>
        {a.cover_path
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={a.cover_path} alt="" className="h-full w-full object-cover object-[center_30%]" />
          : <div aria-hidden className="h-full w-full bg-gradient-to-br from-primary to-accent" />}
        <div aria-hidden className="art-cover-tint absolute inset-0" />
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-bg to-transparent" />
      </div>

      <div className="art-card relative -mt-20 rounded-[1.75rem] bg-surface px-5 pb-10 sm:px-10">
        <Link
          href={`/${locale}`}
          aria-label={t.articles.back}
          className="absolute left-3 top-3 flex h-11 w-11 items-center justify-center rounded-full text-text/70 transition-colors hover:bg-text/10 hover:text-text sm:left-5 sm:top-5"
        >
          <Icon name="back" />
        </Link>

        <header className="flex flex-col items-center pt-14 sm:pt-16">
          {/* ปกอัลบั้ม + แผ่นเสียง คร่อมรอยต่อระหว่างปกกับการ์ด (ไม่มีเพลง = ไม่แสดง)
              ไม่ใส่ art-in ที่นี่: .art-rec มีอนิเมชันของตัวเอง (rec-shift / rec-in / rec-slide) */}
          {musicThumb && (
            <div aria-hidden className="art-rec" data-disc>
              {/* ซอง = ผู้เขียน (ศิลปินของอัลบั้ม) / ฉลากแผ่น = เพลงประกอบ */}
              <figure className="rec-sleeve">
                <Avatar name={a.author.pen_name} src={a.author.avatar_path} className="h-full w-full rounded-none text-5xl ring-0" />
              </figure>
              <div className="rec-disc">
                <div className="rec-spin">
                  <span className="rec-grooves" />
                  <span className="rec-label">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={musicThumb} alt="" />
                  </span>
                  <span className="rec-sheen" />
                </div>
              </div>
            </div>
          )}

          <h1 className="art-title art-in font-serif font-bold" style={step(0)}>{a.title}</h1>

          {/* ผู้เขียนอยู่บรรทัดของตัวเอง: ชื่อใหญ่ขึ้น กดไปโปรไฟล์ได้
              มีซองอัลบั้ม = หน้าผู้เขียนอยู่บนซองแล้ว จึงไม่ซ้ำรูปตรงนี้ */}
          <Link href={authorHref} className="byline byline-lg art-in mt-4" style={step(1)}>
            {!musicThumb && <Avatar name={a.author.pen_name} src={a.author.avatar_path} className="h-11 w-11 text-base" />}
            <span className="byline-name">{a.author.pen_name}</span>
          </Link>

          {/* หมวด · วันที่ · เวลาอ่าน */}
          <div className="art-meta art-in mt-2" style={step(2)}>
            {cat && <span className="art-cat" style={{ ['--t' as string]: `var(--c-${cat.color_token})` }}>{nm(cat)}</span>}
            {whenLabel && <time dateTime={when}>{whenLabel}</time>}
            <span>{a.reading_minutes} {t.minRead}</span>
          </div>

          {(articleMoods.length > 0 || music) && (
            <div className="art-aux art-in mt-6" style={step(2)}>
              {articleMoods.length > 0 && (
                <ul className="mood-chips" aria-label={t.articles.moodsLabel}>
                  {articleMoods.map((x) => (
                    <li key={x.slug} style={{ ['--t' as string]: `var(--c-${x.color_token})` }}>
                      <i aria-hidden />{nm(x)}
                    </li>
                  ))}
                </ul>
              )}

              {music && (
                // ภาพเพลงย้ายไปอยู่บนซองแล้ว เหลือเป็นชื่อเพลงแบบข้อความล้วน (.rec-track)
                <span className="rec-track group">
                  <span aria-hidden className="art-bars">
                    {BARS.map((h, i) => <i key={i} className="eq-hover" style={{ ['--h' as string]: `${h * 100}%`, animationDelay: `${i * -140}ms` }} />)}
                  </span>
                  <span className="sr-only">{t.articles.soundtrackOf}: </span>
                  <b>{music.track.title}</b>
                  <span className="truncate">— {music.track.artist}</span>
                </span>
              )}
            </div>
          )}
        </header>

        <div className="scene mt-8" data-scene="wave" role="separator" />

        <StoryRenderer doc={a.content} />

        <footer className="mx-auto mt-12 max-w-[38rem] space-y-10">
          <div className="scene" data-scene="stars" role="separator" />

          <ArticleBooks books={books} locale={locale} />

          <NameCard>
            <div className="namecard-face">
              {a.author.avatar_path && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={a.author.avatar_path} alt="" aria-hidden className="namecard-bg" />
              )}
              <span aria-hidden className="namecard-edge" />
              <NameCardThreads />
              <span aria-hidden className="namecard-flare" />
              <Logo variant="wordmark" className="namecard-brand h-4" />

              <Link href={authorHref} aria-label={a.author.pen_name} className="namecard-photo">
                <NameCardRosette />
                <span className="namecard-portrait">
                  <span className="namecard-frame">
                    <Avatar name={a.author.pen_name} src={a.author.avatar_path} className="h-full w-full rounded-none text-4xl ring-0" />
                  </span>
                </span>
              </Link>

              {/* 4 ชั้น: kicker / ชื่อ / tagline / ปุ่ม (ฉากเปิดตัวหน่วงตาม nth-child 1-4) */}
              <div className="namecard-body">
                <p className="namecard-kicker">{t.articles.thanksForReading}</p>
                <Link href={authorHref} className="namecard-name" data-len={nameTier}>{a.author.pen_name}</Link>
                <p className="mt-2 line-clamp-2 text-sm text-text/80">{a.author.tagline ?? `@${a.author.username}`}</p>
                <div className="mt-5 flex items-center justify-center gap-3 sm:justify-start">
                  {!isOwn && <FollowButton locale={locale} targetUserId={a.author.id} name={a.author.pen_name}
                    initial={viewer.following} loggedIn={!!uid} loginHref={loginHref} />}
                  <Link href={authorHref} className="btn btn-ghost btn-sm self-center">{t.articles.viewProfile}</Link>
                </div>
              </div>
            </div>
          </NameCard>
        </footer>
      </div>

      <div className="mt-6 pb-4">
        <ArticleActions
          articleId={a.id}
          slug={a.slug}
          author={a.author.pen_name}
          units={shareUnits}
          hasMusic={!!music}
          plus={await getShareEntitlements()}
          likes={a.like_count}
          locale={locale}
          title={a.title}
          editHref={isOwn ? `/${locale}/articles/${a.id}/edit` : undefined}
          deleteId={isOwn ? a.id : undefined}
          loggedIn={!!uid}
          loginHref={loginHref}
          initial={{ liked: viewer.liked, saved: viewer.saved }}
          report={!isOwn ? { articleId: a.id, topics: reportTopics, loggedIn: !!uid, loginHref, labels: t.articles.reportLabels } : undefined}
        />
      </div>
      {!isOwn && <ViewTracker articleId={a.id} readingMinutes={a.reading_minutes} />}
      {music && range && (
        <MusicPlayer
          track={{
            videoId: music.track.provider_track_id,
            title: music.track.title,
            artist: music.track.artist,
            startSec: Math.floor(range.start / 1000),
            endSec: Math.ceil(range.end / 1000),
            durationSec: music.track.duration_sec,
          }}
          locale={locale}
          autoplay={autoplay}
          mode="full"
        />
      )}
    </article>
  )
}