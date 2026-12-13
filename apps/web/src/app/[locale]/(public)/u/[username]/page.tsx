import { cache, type CSSProperties } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { IconType } from 'react-icons'
import { FaFacebook, FaGlobe, FaInstagram, FaXTwitter } from 'react-icons/fa6'
import { Tooltip } from '@/components/ui/Tooltip'
import { SearchBox } from '@/components/ui/search/SearchBox'
import { SearchResults } from '@/components/ui/search/SearchResults'
import { socialHandle, type SocialKind } from '@/features/profile/lib/social'
import { ArticleCard, FeaturedArticle } from '@/features/articles/components/ArticleCard'
import { StoryGrid } from '@/features/articles/components/StoryGrid'
import { Reveal } from '@/features/articles/components/Reveal'
import { articleSearchKeys } from '@/features/articles/lib/search'
import { countArticlesByUser } from '@/features/articles/lib/queries'
import { FollowButton } from '@/features/profile/components/FollowButton'
import { ProfileAmbient } from '@/features/profile/components/ProfileAmbient'
import { ShareButton } from '@/features/profile/components/ShareButton'
import { ActivityGrid } from '@/features/profile/components/ActivityGrid'
import { MoodPrint } from '@/features/profile/components/MoodPrint'
import { ACTIVITY_WEEKS, computeProfileStats, tokenVar } from '@/features/profile/lib/stats'
import { getArticlesByUser, getCategories, getMoods, getUser } from '@/lib/data'
import { buildHref, readQuery, searchItems } from '@/lib/search'
import { type Locale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { getCurrentUserId } from '@/lib/auth/session'
import { COVER_PROFILE_CLASS } from '@/features/articles/lib/cover'
import { ThemeSongCard } from '@/features/profile/components/ThemeSongCard'
import { ExtraStat, ProfileStats } from '@/features/profile/components/ProfileStats'
import { Icon } from '@/components/ui/Icon'
import { getViewerFollows } from '@/features/engagement/lib/queries'
import { BookShelf } from '@/features/books/components/BookShelf'
import { getBooksByUser } from '@/features/books/lib/queries'
import { getPlusOffer } from '@/features/subscription/lib/offer'
import { PlusCta } from '@/features/subscription/components/PlusCta'
import { Article } from '@/features/articles/types'

const SORTS = ['latest', 'liked', 'saved', 'oldest'] as const
type Sort = (typeof SORTS)[number]
const isSort = (v?: string): v is Sort => !!v && (SORTS as readonly string[]).includes(v)

const VIEWS = ['grid', 'list'] as const
type View = (typeof VIEWS)[number]
const isView = (v?: string): v is View => !!v && (VIEWS as readonly string[]).includes(v)

// page + generateMetadata ใช้ผู้ใช้คนเดียวกัน: cache ให้ยิง DB ครั้งเดียวต่อ request
const loadUser = cache(getUser)

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale; username: string }>
}): Promise<Metadata> {
  const { locale, username } = await params
  const u = await loadUser(username)
  if (!u) return {}
  const title = `${u.pen_name} (@${u.username}) · Logify`
  const description = u.tagline || u.bio?.slice(0, 160) || getT(locale).profileDict.shareDesc
  return {
    title,
    description,
    alternates: { canonical: `/${locale}/u/${u.username}` },
    openGraph: { title, description, type: 'profile' }, // รูปมาจาก opengraph-image.tsx เอง
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function Profile({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale; username: string }>
  searchParams: Promise<{ sort?: string; q?: string; view?: string }>
}) {
  const { locale, username } = await params
  const sp = await searchParams
  const sort: Sort = isSort(sp.sort) ? sp.sort : 'latest'
  const q = readQuery(sp.q)

  const t = getT(locale)
  const p = t.profileDict

  const [u, authId, list, categories, moods, books, total] = await Promise.all([
    loadUser(username),
    getCurrentUserId(),
    getArticlesByUser(username),
    getCategories(),
    getMoods(),
    getBooksByUser(username),
    countArticlesByUser(username),
  ])
  if (!u) notFound()
  const isOwner = !!authId && authId === u.id
  const plusHref = isOwner ? await getPlusOffer(locale) : null
  const following = isOwner ? false : await getViewerFollows(u.id, !!authId)
  const loginHref = `/${locale}/login?next=${encodeURIComponent(`/${locale}/u/${u.username}`)}`

  const nm = (x: { name_th: string; name_en: string }) => (locale === 'th' ? x.name_th : x.name_en)
  const s = computeProfileStats(list, categories, moods)
  const [p1, p2, p3] = s.palette
  const hasCover = !!u.cover_path
  const auroraVars = { '--a1': `var(${tokenVar(p1)})`, '--a2': `var(${tokenVar(p2)})`, '--a3': `var(${tokenVar(p3)})` } as CSSProperties

  const totalLikes = list.reduce((n: number, a: Article) => n + (a.like_count || 0), 0)

  const published = (a: { published_at: string }) => +new Date(a.published_at)
  const sorted = [...list].sort((a, b) => {
    switch (sort) {
      case 'oldest': return published(a) - published(b)
      case 'liked': return (b.like_count || 0) - (a.like_count || 0) || published(b) - published(a)
      case 'saved': return (b.save_count || 0) - (a.save_count || 0) || published(b) - published(a)
      default: return published(b) - published(a)
    }
  })

  // กริดสวยเมื่อมีเรื่องพอ: ตั้งต้นเป็น grid ถ้า ≥ 4 เรื่อง ไม่งั้น list
  const view: View = isView(sp.view) ? sp.view : list.length >= 4 ? 'grid' : 'list'

  // เรื่องเด่น = เรื่องล่าสุดที่มีรูปปก (ไม่มีรูปจะได้ใบยักษ์ไร้ภาพ จึงข้าม) แสดงเฉพาะมุมมองกริด
  const featured = !q && view === 'grid' && list.length >= 4
    ? [...list].sort((a, b) => published(b) - published(a)).find((a) => a.cover_path)
    : undefined
  const gridItems = featured ? sorted.filter((a) => a.id !== featured.id) : sorted

  const found = q ? searchItems(list, q, articleSearchKeys(categories, moods), { limit: 60 }) : []

  const profileHref = (over: { sort?: string; q?: string; view?: string }) =>
    buildHref(`/${locale}/u/${u.username}`, {
      sort: sort === 'latest' ? undefined : sort,
      q,
      view: isView(sp.view) ? sp.view : undefined,
      ...over,
    })

  const sortLabels: Record<Sort, string> = {
    latest: t.latest,
    liked: p.mostLiked,
    saved: p.mostSaved,
    oldest: t.oldest,
  }

  const extraStats = ([
    { key: 'likes', n: totalLikes, label: p.likes },
    { key: 'followers', n: u.follower_count || 0, label: p.followers },
    { key: 'saves', n: s.totalSaves, label: p.saves },
    { key: 'minutes', n: s.totalMinutes, label: p.minutes },
    { key: 'soundtrack', n: s.soundtrackCount, label: p.soundtrack },
  ] satisfies ExtraStat[]).filter((x) => x.n > 0)

  type Social = { kind: SocialKind; href: string; label: string; Icon: IconType }
  const socials = [
    { kind: 'website', href: u.website_url, label: 'Website', Icon: FaGlobe },
    { kind: 'facebook', href: u.facebook_url, label: 'Facebook', Icon: FaFacebook },
    { kind: 'instagram', href: u.instagram_url, label: 'Instagram', Icon: FaInstagram },
    { kind: 'x', href: u.x_url, label: 'X', Icon: FaXTwitter },
  ].filter((x): x is Social => !!x.href)
  const hasSocial = socials.length > 0
  const hasAbout = !!(u.tagline || u.bio || hasSocial || isOwner)
  const since = s.firstPublishedAt
    ? new Intl.DateTimeFormat(locale === 'th' ? 'th-TH' : 'en-US', { month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }).format(new Date(s.firstPublishedAt))
    : null
  // กราฟกิจกรรม: แสดงเมื่อมีผลงานในช่วงที่แสดง (ถ้ามีน้อย ActivityGrid สลับเป็นแถบรายสัปดาห์เองเพื่อไม่ให้ดูร้าง) / เจ้าของเห็นเสมอ (เป็นแรงจูงใจให้เขียนต่อ)
  // การ์ดตัวเลขใบสุดท้ายขยายให้เต็มแถว ไม่เหลือช่องว่างเมื่อจำนวนไม่ลงตัว (มือถือ 2 คอลัมน์ / sm ขึ้นไป 3 คอลัมน์)
  // เขียนคลาสเต็มเพื่อให้ Tailwind เก็บไปใช้

  const showActivity = s.activityTotal > 0 || (isOwner && list.length > 0)
  const nudge = 'btn btn-ghost btn-sm border-dashed'
  const common = { locale, t, categories, moods }
  const hasMood = !!(s.topCategory || s.moodShares.length > 0)
  const showSong = !!u.theme_clip || isOwner

  return (
    <div className="space-y-10 pb-10">
      <ProfileAmbient a={tokenVar(p1)} b={tokenVar(p2)} />

      <header className="bleed -mt-6" style={auroraVars}>
        {/* Cover: มีรูป → แสดงรูป (สัดส่วนเดียวกับฟีเจอร์ปก) / ไม่มี → aurora จากสี mood */}
        <div className="relative">
          <div
            aria-hidden
            className={`aurora-cover relative w-full overflow-hidden ${hasCover ? `cover-photo ${COVER_PROFILE_CLASS}` : 'grain h-44 sm:h-60'
              }`}
          >
            {hasCover && (
              <>
                {/* aurora อยู่ชั้นล่าง: ระหว่างรูปโหลด/โหลดพลาด ยังเห็นสีประจำตัวแทนพื้นว่าง */}
                {/* eslint-disable-next-line @next/next/no-img-element -- external user-uploaded URL, remotePatterns not configured */}
                <img
                  src={u.cover_path!}
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover object-[50%_30%]"
                  decoding="async"
                  fetchPriority="high"
                />
                <div className="cover-tint" />
              </>
            )}
            <div className="aurora-wave" />
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-bg via-bg/30 to-transparent" />
          </div>

          {/* เจ้าของที่ยังไม่มีปก: ปุ่มชวนเพิ่ม (อยู่นอก aria-hidden เพื่อให้โฟกัส/อ่านได้) */}
          {isOwner && !hasCover && (
            <Link
              href={`/${locale}/settings/profile#cover`}
              className="btn btn-ghost btn-sm absolute bottom-4 right-5 z-10 bg-bg/60 backdrop-blur-sm max-sm:min-h-10 sm:right-8"
            >
              {p.addCover}
            </Link>
          )}
        </div>

        <div className="relative z-10 mx-auto max-w-[1200px] px-5 sm:px-8">
          <div className="-mt-14 flex flex-wrap items-end gap-x-5 gap-y-4 sm:-mt-16 sm:flex-nowrap sm:items-start">
            {/* avatar-live: วงสีหมุนช้า; data-sound = มีเรื่องที่มีเพลง → hover แล้ว halo เต้น (ดู profile-phase2.css) */}
            <div
              className="avatar-ring avatar-live shrink-0 rounded-full p-[3px] shadow-lg ring-4 ring-bg"
              data-sound={s.soundtrackCount > 0 ? 'true' : undefined}
            >
              <div className="avatar-fallback flex h-24 w-24 items-center justify-center overflow-hidden rounded-full font-serif text-4xl font-bold text-bg sm:h-28 sm:w-28">
                {u.avatar_path ? (
                  // eslint-disable-next-line @next/next/no-img-element -- external user-uploaded URL
                  <img src={u.avatar_path} alt={u.pen_name} className="h-full w-full object-cover" decoding="async" />
                ) : (
                  <span aria-hidden>{u.pen_name[0]?.toUpperCase()}</span>
                )}
              </div>
            </div>

            {/* ชื่อ: มือถืออยู่บรรทัดใหม่ใต้ avatar · sm ขึ้นไปอยู่ข้าง avatar ใต้ขอบปก (ขอบล่างปกอยู่ที่ 4rem จากบนสุดของแถวนี้ จึงเว้น 4.5rem) */}
            <div className="order-last min-w-0 basis-full sm:order-none sm:flex-1 sm:basis-auto sm:pt-[4.5rem]">
              <h1 className="break-words font-serif text-3xl font-bold leading-tight text-text sm:text-4xl">{u.pen_name}</h1>
              <p className="mt-1 font-mono text-sm text-text/75">@{u.username}</p>
            </div>

            <div className="ml-auto flex shrink-0 items-center gap-2 pb-1 sm:ml-0 sm:pb-0 sm:pt-[4.5rem]">
              <ShareButton locale={locale} username={u.username} name={u.pen_name} />
              {isOwner ? (
                <>
                  <Link href={`/${locale}/library`} className="btn btn-ghost">{t.libraryDict.title}</Link>
                  <Link href={`/${locale}/settings/profile`} className="btn btn-ghost">{p.editProfile}</Link>
                  {plusHref && <PlusCta href={plusHref} label={t.plusCTA} />}
                </>
              ) : (
                <FollowButton
                  locale={locale}
                  targetUserId={u.id}
                  name={u.pen_name}
                  initial={following}
                  loggedIn={!!authId}
                  loginHref={loginHref}
                />
              )}
            </div>
          </div>

          {/* กลุ่มรายละเอียด: tagline → bio → โซเชียล (ชวนเติมอยู่ตำแหน่งเดียวกับของจริง) · ชื่อกับ handle อยู่แถวเดียวกับ avatar ด้านบน */}
          {hasAbout && (
            <div className="mt-3 min-w-0 space-y-3 sm:mt-4">
              {u.tagline && <p className="max-w-prose text-base font-medium leading-snug text-text/90">{u.tagline}</p>}

              {u.bio && (
                <p className="max-w-prose whitespace-pre-line text-sm leading-relaxed text-text/80 sm:text-base">{u.bio}</p>
              )}

              {(hasSocial || isOwner) && (
                <ul className="flex flex-wrap items-center gap-2">
                  {isOwner && !u.bio && (
                    <li>
                      <Link href={`/${locale}/settings/profile`} className={nudge}>{p.addBio}</Link>
                    </li>
                  )}
                  {socials.map(({ kind, href, label, Icon }) => (
                    <li key={kind}>
                      <Tooltip content={socialHandle(kind, href)}>
                        <a href={href} target="_blank" rel="noreferrer noopener" aria-label={label} className="btn btn-ghost btn-icon">
                          <Icon className="h-[18px] w-[18px]" aria-hidden />
                        </a>
                      </Tooltip>
                    </li>
                  ))}
                  {isOwner && !hasSocial && (
                    <li>
                      <Link href={`/${locale}/settings/profile#socials`} className={nudge}>{p.addSocial}</Link>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}

          <div className="mt-6 space-y-5">
            {(hasMood || showSong) && (
              <div className={hasMood && showSong ? 'grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-stretch' : showSong ? 'max-w-xl' : ''}>
                {hasMood && (
                  <div className="[&>*]:h-full">
                    <MoodPrint
                      mostly={p.writesMostly}
                      category={s.topCategory ? { name: nm(s.topCategory), token: s.topCategory.color_token ?? 'accent' } : undefined}
                      moods={s.moodShares.map((m) => ({ slug: m.slug, token: m.token ?? 'accent', name: nm(m), pct: m.pct, count: m.count }))}
                    />
                  </div>
                )}
                {showSong && <ThemeSongCard clip={u.theme_clip ?? null} isOwner={isOwner} locale={locale} />}
              </div>
            )}

            {/* มือถือ/แท็บเล็ต: เรียงลงเต็มความกว้าง · จอใหญ่ (lg): ตัวเลขกับกราฟกิจกรรมแบ่งครึ่ง การ์ดสูงตามเนื้อหา · ไม่มีกราฟ = ตัวเลขเต็มแถว */}
            <div className={`grid gap-3 ${showActivity ? 'lg:grid-cols-2' : ''}`}>
              <ProfileStats
                locale={locale}
                stories={{ n: total, label: p.stories }}
                extra={extraStats}
                langs={s.langs}
                sinceLabel={since ? p.since(since) : null}
              />
              {showActivity && (
                <ActivityGrid
                  cells={s.activity}
                  weeks={ACTIVITY_WEEKS}
                  locale={locale}
                  caption={p.activityCaption(s.activityTotal, s.activeWeeks, ACTIVITY_WEEKS)}
                />
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="bleed">
        <div className="mx-auto max-w-[1200px] space-y-10 px-5 sm:px-8">
          {/* {viewStats && <OwnerViews data={viewStats} locale={locale} />} */}
          {featured && (
            <section className="space-y-3">
              <h2 className="font-serif text-lg font-bold text-text">{p.featured}</h2>
              <Reveal><FeaturedArticle a={featured} {...common} /></Reveal>
            </section>
          )}

          <BookShelf books={books} locale={locale} isOwner={isOwner} />


          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <h2 className="font-serif text-lg font-bold text-text">{p.allStories}</h2>
              {(list.length > 1 || q) && (
                <nav aria-label={t.sortBy} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
                  {SORTS.map((k) => {
                    const active = k === sort
                    return (
                      <Link
                        key={k}
                        href={profileHref({ sort: k === 'latest' ? undefined : k })}
                        scroll={false}
                        aria-current={active ? 'true' : undefined}
                        className={`btn btn-sm shrink-0 max-sm:min-h-10 ${active ? 'btn-primary' : 'btn-ghost'}`}
                      >
                        {sortLabels[k]}
                      </Link>
                    )
                  })}
                </nav>
              )}
            </div>

            {(list.length > 1 || q) && (
              <div className="mb-6 flex items-center gap-2">
                <SearchBox
                  initial={q}
                  placeholder={t.articles.profileSearchPlaceholder}
                  clearLabel={t.articles.clearSearch}
                  className="min-w-0 flex-1"
                />
                {list.length >= 4 && !q && (
                  <nav aria-label={p.view} className="flex shrink-0 gap-0.5 rounded-full bg-text/10 p-1">
                    {VIEWS.map((v) => (
                      <Link
                        key={v}
                        href={profileHref({ view: v })}
                        scroll={false}
                        aria-current={v === view ? 'true' : undefined}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors max-sm:py-2 ${v === view ? 'bg-primary text-primary-fg' : 'text-text/80 hover:text-text'}`}
                      >
                        {p[v]}
                      </Link>
                    ))}
                  </nav>
                )}
              </div>
            )}

            {q ? (
              <div className="max-w-3xl">
                <SearchResults
                  items={found}
                  query={q}
                  getKey={(a) => a.id}
                  listClassName="mt-3 space-y-3"
                  renderItem={(a) => <ArticleCard a={a} {...common} />}
                  clearHref={profileHref({ q: undefined })}
                  labels={{
                    summary: t.articles.searchSummary,
                    empty: t.articles.searchEmpty,
                    emptyHint: t.articles.searchEmptyHint,
                    clear: t.articles.clearSearch,
                  }}
                />
              </div>
            ) : gridItems.length > 0 ? (
              view === 'grid' ? (
                <StoryGrid list={gridItems} {...common} />
              ) : (
                <div className="spot grid grid-cols-1 gap-x-10 lg:grid-cols-2">
                  {gridItems.map((a) => <ArticleCard key={a.id} a={a} {...common} />)}
                </div>
              )
            ) : isOwner ? (
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-text/30 bg-text/[0.03] px-6 py-14 text-center sm:py-20">
                <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full bg-text/10 text-text/70">
                  <Icon name="music" size={22} />
                </span>
                <p className="font-serif text-xl font-bold text-text">{p.noStoriesYet}</p>
                <p className="max-w-sm text-sm text-text/75">{p.noStoriesOwnerHint}</p>
                <Link href={`/${locale}/write`} className="btn btn-primary mt-2">{p.writeFirstStory}</Link>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-text/30 bg-text/[0.03] px-6 py-14 text-center text-text/75 sm:py-20">
                {p.noStoriesYet}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}