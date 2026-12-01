import { Suspense } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArticleCard, FeaturedArticle, StoryTile, type TileVariant } from '@/features/articles/components/ArticleCard'
import { AmbientFeed } from '@/features/articles/components/AmbientFeed'
import { FeedNav } from '@/features/articles/components/FeedNav'
import { Hero, Welcome } from '@/features/articles/components/Hero'
import { Reveal } from '@/features/articles/components/Reveal'
import { SearchResults } from '@/components/ui/search/SearchResults'
import { articleMusicKeys, articleSearchKeys } from '@/features/articles/lib/search'
import { buildHref, readQuery, searchItems } from '@/lib/search'
import { getT, type T } from '@/lib/i18n/t'
import { isLocale, type Locale } from '@/lib/i18n'
import { getCurrentUserId } from '@/lib/auth/session'
import { getDailyVinyl } from '@/features/music/lib/daily-vinyl'
import { type FeedTab, getCategories, getFeed, getMoods, type Taxonomy } from '@/lib/data'
import { cookies } from 'next/headers'
import { ForYouNotice } from '@/features/reading/components/ForYouNotice'
import { getMyReadingProfile } from '@/features/reading/lib/queries'
import { Article } from '@/features/articles/types'

const TABS = ['foryou', 'trending', 'latest', 'following'] as const

// ฟีดโหลดทีละ PAGE_SIZE เรื่อง (1 featured + 10 ในกริด + 13 ในลิสต์) แล้วกด "ดูเพิ่ม" เพื่อเพิ่มอีก PAGE_SIZE
const PAGE_SIZE = 24
const MAX_PAGE = 8
// ตอนค้นหา: ค้นในกลุ่มที่โหลดมา (ฝั่ง server) จึงต้องโหลดกว้างกว่า
const SEARCH_POOL = 200

/**
 * จังหวะของกริด (ออกแบบไว้ ไม่สุ่ม ไม่ขึ้นกับหมวด):
 * แถว 3 ใบสูงเท่ากัน สลับกับแถว 2 ใบ (ใบกว้าง 7/12 คู่ใบสูง 5/12 ที่ยืดให้ก้นเสมอกัน) แถว 2 ใบสลับซ้าย-ขวาทุกรอบ
 * แถวสุดท้ายที่ไม่ครบ: เหลือ 2 → แถวคู่ / เหลือ 1 → ใบเดียวกลางจอ
 */
type Row = { kind: 'trio' | 'duo' | 'solo'; items: Article[]; flip: boolean }

function toRows(list: Article[]): Row[] {
  const rows: Row[] = []
  let i = 0
  let n = 0
  while (i < list.length) {
    const want = n % 2 === 0 ? 3 : 2
    const items = list.slice(i, i + want)
    const kind: Row['kind'] = items.length === 1 ? 'solo' : items.length === 3 ? 'trio' : 'duo'
    rows.push({ kind, items, flip: Math.floor(n / 2) % 2 === 1 })
    i += items.length
    n++
  }
  return rows
}

// class ต้องเขียนเต็มเพื่อให้ Tailwind เก็บไปใช้
const SPAN_TRIO = 'lg:col-span-4'
const SPAN_BIG = 'lg:col-span-7'
const SPAN_SMALL = 'lg:col-span-5'
const SPAN_SOLO = 'sm:col-span-2 lg:col-span-6 lg:col-start-4'

export default async function Home({ params, searchParams }: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ tab?: string; cat?: string; q?: string; song?: string; page?: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  const sp = await searchParams
  const t = getT(locale)
  // ค้นหาเพลงแยกจากค้นหาปกติ: ใช้ ?song= คนละตัวกับ ?q= และใช้ร่วมกันได้ (ตัวกรองซ้อนกัน)
  const song = readQuery(sp.song)
  const q = readQuery(sp.q)

  // uid ต้องรู้ก่อนเลือกแท็บ: "สำหรับคุณ" มีเฉพาะคนล็อกอิน (getCurrentUserId ห่อ cache() ไว้ ไม่ยิงซ้ำ)
  const uid = await getCurrentUserId()
  const tabs = uid ? TABS : TABS.filter((k) => k !== 'foryou')
  const page = Math.min(MAX_PAGE, Math.max(1, Number.parseInt(sp.page ?? '', 10) || 1))

  const jar = await cookies()
  const autoplay = jar.get('autoplay')?.value === '1'

  // getDailyVinyl อ่าน manifest ที่แคชไว้ 1 ชั่วโมง (ไม่ล้มทั้งหน้าถ้า Storage มีปัญหา: คืน track = null)
  // โปรไฟล์การอ่านโหลดขนานกับตัวอื่น (cache ต่อ request: ForYouNotice เรียกซ้ำไม่ยิง DB อีก)
  const [categories, moods, vinyl, profile] = await Promise.all([
    getCategories(), getMoods(), getDailyVinyl(), uid ? getMyReadingProfile() : null,
  ])

  // แท็บเริ่มต้น: "สำหรับคุณ" เฉพาะคนที่ระบบรู้จักรสนิยมพอแล้วและเปิดใช้อยู่ ที่เหลือ (ผู้เยี่ยมชม/คนใหม่/ปิดปรับแต่ง) = ยอดนิยม
  const defaultTab: FeedTab = profile?.personalize && profile.confident ? 'foryou' : 'trending'
  const tab = (tabs as readonly string[]).includes(sp.tab ?? '') ? (sp.tab as FeedTab) : defaultTab

  // ตั้งใจให้เป็นแบบนี้: คนที่ยังไม่ล็อกอินเห็น Hero แนะนำเว็บ ส่วนคนที่ล็อกอินเห็นแถบทักทายสั้นๆ แล้วเข้าฟีดเร็ว
  const noFilter = !sp.tab && !sp.cat && !q && !song
  const showHero = !uid && noFilter
  const showWelcome = !!uid && !sp.cat && !q && !song

  const href = (over: Record<string, string | undefined>) =>
    buildHref(`/${locale}`, {
      tab: tab === defaultTab ? undefined : tab,
      cat: sp.cat,
      q,
      song,
      ...over
    })

  return (
    // .bleed ออกจาก container แคบของ layout แล้วจำกัดความกว้างใหม่ที่ 1200px (เท่ากับ TopBar)
    <div className="bleed">
      <div className="mx-auto max-w-[1200px] space-y-8 px-5 sm:px-8">
        {showHero ? (
          <Hero
            locale={locale}
            vinyl={vinyl}
            autoplay={autoplay}
            lines={t.articles.homeHeroTitle.split('\n')}
            phrases={t.articles.heroLines}
            sub={t.articles.homeHeroSub}
            eyebrow={t.articles.homeEyebrow}
            read={{ href: '#feed', label: t.articles.homeStartReading }}
            write={{ href: `/${locale}/write`, label: t.articles.startWriting }}
          />
        ) : showWelcome ? (
          <Welcome locale={locale} autoplay={autoplay} writeHref={`/${locale}/write`} draftsHref={`/${locale}/drafts`} vinyl={vinyl} />
        ) : (
          <h1 className="sr-only">Logify</h1>
        )}

        <FeedNav
          ariaLabel={t.articles.homeFilterLabel}
          tabs={tabs.map((k) => ({
            key: k,
            label: k === 'foryou' ? t.reading.tab : t[k],
            href: href({ tab: k }),
            active: tab === k,
          }))}
          allCat={{ label: t.all, href: href({ cat: undefined }), active: !sp.cat }}
          cats={categories.map((c) => ({
            slug: c.slug,
            label: locale === 'th' ? c.name_th : c.name_en,
            token: c.color_token,
            href: href({ cat: c.slug }),
            active: sp.cat === c.slug,
          }))}
          search={{
            base: `/${locale}`,
            tab,
            cat: sp.cat,
            initial: q,
            label: t.articles.homeSearchPlaceholder, // aria-label แบบเต็ม
            placeholder: t.articles.homeSearchFocus, // ตอน focus (สั้นพอไม่โดนตัด)
            idlePlaceholder: t.articles.homeSearchIdle, // ตอนพัก
            clearLabel: t.articles.clearSearch,
          }}
          song={{
            initial: song,
            label: t.articles.song.label,
            placeholder: t.articles.song.placeholder,
            clearLabel: t.articles.song.clear,
            closeLabel: t.articles.song.close,
          }}
        />

        {/* key ต้องเปลี่ยนตาม filter ไม่งั้น React จะไม่โชว์ fallback (ไม่ใส่ page: กด "ดูเพิ่ม" แล้วไม่ต้องกลับไปโชว์ skeleton) */}
        <Suspense key={`${tab}-${sp.cat ?? ''}-${q}-${song}`} fallback={<FeedSkeleton />}>
          <AmbientFeed>
            <Feed
              tab={tab}
              cat={sp.cat}
              q={q}
              song={song}
              page={page}
              moreHref={href({ page: String(page + 1) })}
              locale={locale}
              t={t}
              categories={categories}
              moods={moods}
            />
          </AmbientFeed>
        </Suspense>
      </div>
    </div>
  )
}

async function Feed({ tab, cat, q, song, page, moreHref, locale, t, categories, moods }: {
  tab: FeedTab
  cat?: string
  q: string
  song: string
  page: number
  moreHref: string
  locale: Locale
  t: T
  categories: Taxonomy[]
  moods: Taxonomy[]
}) {
  const shown = PAGE_SIZE * page
  // ขอเกินไป 1 เรื่องเพื่อรู้ว่ายังมีให้ "ดูเพิ่ม" ไหม; ตอนค้นหาโหลดกลุ่มกว้างเพื่อค้นข้างใน
  const raw = await getFeed({ tab, category: cat, limit: q || song ? SEARCH_POOL : shown + 1 })
  const hasMore = !q && !song && raw.length > shown
  const all = q || song ? raw : raw.slice(0, shown)
  const a18n = t.articles
  const common = { locale, t, categories, moods }

  if (song) {
    // ซ้อนกับคำค้นปกติได้: กรองด้วย q ก่อน แล้วค่อยกรองเฉพาะบทความที่มีเพลงตรงกับ song
    const base = q ? searchItems(all, q, articleSearchKeys(categories), { limit: 200 }) : all
    const found = searchItems(base.filter((a) => a.music), song, articleMusicKeys(), { limit: 60 })
    return <SongResults items={found} song={song} locale={locale} t={t} categories={categories} moods={moods} clearHref={buildHref(`/${locale}`, { tab, cat, q })} />
  }

  if (q) {
    const found = searchItems(all, q, articleSearchKeys(categories), { limit: 60 })
    return (
      <div className="spot">
        <SearchResults
          items={found}
          query={q}
          getKey={(a) => a.id}
          renderItem={(a) => <Reveal><ArticleCard a={a} {...common} /></Reveal>}
          clearHref={buildHref(`/${locale}`, { tab, cat })}
          labels={{
            summary: a18n.searchSummary,
            empty: a18n.searchEmpty,
            emptyHint: a18n.searchEmptyHint,
            clear: a18n.clearSearch,
          }}
        />
      </div>
    )
  }

  if (all.length === 0) {
    const following = tab === 'following'
    return (
      <div className="flex flex-col items-center rounded-[28px] border-2 border-dashed border-text/15 px-6 py-16 text-center">
        <p className="max-w-[22rem] font-serif text-xl font-bold">
          {following ? a18n.followingEmptyTitle : a18n.categoryEmptyTitle}
        </p>
        <p className="mt-2 max-w-[22rem] text-[15px] leading-[1.8] text-text/80">
          {following ? a18n.followingEmptySub : a18n.categoryEmptySub}
        </p>
        <Link
          href={following ? `/${locale}` : `/${locale}/write`}
          className="btn btn-primary mt-6"
        >
          {following ? t.trending : a18n.startWriting}
        </Link>
      </div>
    )
  }

  const [first, ...rest] = all
  const rows = toRows(rest.slice(0, 10)) // 3 + 2 + 3 + 2
  const more = rest.slice(10)

  return (
    // .spot: hover การ์ดใบไหน ใบอื่นหรี่ลง (ดู globals)
    <div className="spot space-y-14">
      {tab === 'foryou' && <ForYouNotice locale={locale} />}
      <Reveal><FeaturedArticle a={first} {...common} /></Reveal>

      {rows.length > 0 && (
        <div className="space-y-14">
          {rows.map((r, ri) => (
            <div key={ri} className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-12">
              {r.items.map((a, ci) => {
                let span: string
                let variant: TileVariant
                if (r.kind === 'trio') {
                  span = ci === 2 ? `sm:col-span-2 ${SPAN_TRIO}` : SPAN_TRIO
                  variant = 'portrait'
                } else if (r.kind === 'duo') {
                  const big = r.flip ? ci === 1 : ci === 0 // ใบกว้างสลับซ้าย-ขวาทุกรอบ
                  span = big ? SPAN_BIG : SPAN_SMALL
                  variant = big ? 'wide' : 'fill'
                } else {
                  span = SPAN_SOLO
                  variant = 'wide'
                }
                return (
                  <Reveal key={a.id} index={ci} className={`h-full ${span}`}>
                    <StoryTile a={a} variant={variant} {...common} />
                  </Reveal>
                )
              })}
            </div>
          ))}
        </div>
      )}

      {more.length > 0 && (
        <section className="mx-auto max-w-3xl pt-4">
          <Reveal>
            <h2 className="font-serif text-2xl font-bold">{a18n.moreStories}</h2>
          </Reveal>
          <div className="mt-3 border-b border-text/10">
            {more.map((a) => (
              <Reveal key={a.id}><ArticleCard a={a} {...common} /></Reveal>
            ))}
          </div>
        </section>
      )}

      {hasMore && (
        <div className="flex justify-center pb-2">
          <Link href={moreHref} scroll={false} className="btn btn-ghost">
            {t.loadMore}
          </Link>
        </div>
      )}
    </div>
  )
}

/* ---------- ค้นหาด้วยเพลง (แยกจากช่องค้นหาปกติ) ---------- */
const NOTE = 'M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3M19 16a3 3 0 1 1-3-3'
const Note = ({ size = 16 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0"><path d={NOTE} /></svg>
)

/** ผลค้นหาเพลง: จัดกลุ่มตามเพลง แล้วไล่บทความที่ใช้เพลงนั้น (เหมาะกับศิลปินที่อยากรู้ว่าเพลงตัวเองถูกใช้ที่ไหน) */
function SongResults({ items, song, locale, t, categories, moods, clearHref }: {
  items: Article[]; song: string; locale: Locale; t: T; categories: Taxonomy[]; moods: Taxonomy[]; clearHref: string
}) {
  const c = t.articles.song
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-[28px] border-2 border-dashed border-text/15 px-6 py-16 text-center">
        <p className="max-w-[24rem] font-serif text-xl font-bold">{c.empty(song)}</p>
        <p className="mt-2 max-w-[24rem] text-sm text-text/60">{c.hint}</p>
        <Link href={clearHref} className="btn btn-ghost mt-6">{c.back}</Link>
      </div>
    )
  }
  const groups = new Map<string, { title: string; artist: string | null; list: Article[] }>()
  for (const a of items) {
    const k = `${a.music!.title}\u0000${a.music!.artist ?? ''}`
    const g = groups.get(k) ?? { title: a.music!.title, artist: a.music!.artist, list: [] }
    g.list.push(a)
    groups.set(k, g)
  }
  const common = { locale, t, categories, moods }
  return (
    <section className="spot space-y-8">
      <h2 className="font-serif text-xl font-bold">{c.summary(items.length, song)}</h2>
      {[...groups.values()].map((g) => (
        <div key={`${g.title}${g.artist}`}>
          <div className="flex items-center gap-2 border-b border-text/10 pb-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-primary"><Note size={16} /></span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{g.title}</p>
              <p className="truncate text-xs text-text/70">{g.artist ?? c.unknown} · {c.stories(g.list.length)}</p>
            </div>
          </div>
          <div className="mt-1 border-b border-text/10">
            {g.list.map((a) => <Reveal key={a.id}><ArticleCard a={a} {...common} /></Reveal>)}
          </div>
        </div>
      ))}
    </section>
  )
}

function FeedSkeleton() {
  return (
    <div className="space-y-14" aria-hidden="true">
      <div className="min-h-[26rem] animate-pulse rounded-[32px] bg-surface/70 motion-reduce:animate-none sm:min-h-[34rem]" />
      <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="animate-pulse motion-reduce:animate-none">
            <div className="aspect-[4/5] rounded-[20px] bg-surface/70" />
            <div className="space-y-3 px-1 pt-4">
              <div className="h-3 w-20 rounded bg-text/10" />
              <div className="h-6 w-4/5 rounded bg-text/10" />
              <div className="h-4 w-full rounded bg-text/10" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}