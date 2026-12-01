// src/app/[locale]/(protected)/library/page.tsx
import type { CSSProperties } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AmbientFeed } from '@/features/articles/components/AmbientFeed'
import { FeaturedArticle, StoryTile } from '@/features/articles/components/ArticleCard'
import { LibraryItem, LibraryRemoveButton } from '@/features/articles/components/LibraryItem'
import { Reveal } from '@/features/articles/components/Reveal'
import { SearchBox } from '@/components/ui/search/SearchBox'
import { SearchResults } from '@/components/ui/search/SearchResults'
import { articleSearchKeys } from '@/features/articles/lib/search'
import { getLibrary, getLibraryCounts, type LibraryKind } from '@/features/articles/lib/queries'
import { getCategories, getMoods } from '@/lib/data'
import { buildHref, readQuery, searchItems, type FuzzyKey } from '@/lib/search'
import { isLocale } from '@/lib/i18n'
import { getT } from '@/lib/i18n/t'
import { requireUser } from '@/lib/auth/guards'
import { PALETTE, tokenVar } from '@/lib/palette'
import { Article } from '@/features/articles/types'

const TABS = ['saved', 'liked'] as const
const isTab = (v?: string): v is LibraryKind => !!v && (TABS as readonly string[]).includes(v)

/* กริดเรียงกลางจอ: แถวสุดท้ายที่ไม่เต็มจะอยู่กึ่งกลาง (class เขียนเต็มเพื่อให้ Tailwind เก็บไปใช้)
   1 คอลัมน์ / sm 2 คอลัมน์ / lg 3 คอลัมน์ ช่องว่างแนวนอน 2rem */
const WRAP = 'flex flex-wrap justify-center gap-x-8 gap-y-14'
const CELL = 'h-full min-w-0 w-full sm:w-[calc((100%_-_2rem)/2)] lg:w-[calc((100%_-_4rem)/3)]'
const CELL_OF_CHILD =
    '[&>div]:min-w-0 [&>div]:w-full sm:[&>div]:w-[calc((100%_-_2rem)/2)] lg:[&>div]:w-[calc((100%_-_4rem)/3)]'

const tintVar = (token?: string): CSSProperties =>
    ({ '--tint': `var(${tokenVar(token && token in PALETTE ? token : 'accent')})` }) as CSSProperties

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
    const { locale } = await params
    if (!isLocale(locale)) return {}
    return { title: `${getT(locale).libraryDict.title} · Logify`, robots: { index: false } }
}

export default async function LibraryPage({ params, searchParams }: {
    params: Promise<{ locale: string }>
    searchParams: Promise<{ tab?: string; q?: string }>
}) {
    const { locale } = await params
    if (!isLocale(locale)) notFound()
    await requireUser(locale, `/${locale}/library`)

    const sp = await searchParams
    const tab: LibraryKind = isTab(sp.tab) ? sp.tab : 'saved'
    const q = readQuery(sp.q)
    const t = getT(locale)
    const L = t.libraryDict

    const [list, counts, categories, moods] = await Promise.all([
        getLibrary(tab),
        getLibraryCounts(),
        getCategories(),
        getMoods(),
    ])

    // ค้นด้วยชื่อเรื่อง นามปากกาผู้แต่ง หมวด อารมณ์ + username ของผู้แต่ง
    const keys: FuzzyKey<Article>[] = [
        ...articleSearchKeys(categories, moods),
        { get: (a) => a.author.username, weight: 0.7 },
    ]
    const found = q ? searchItems(list, q, keys, { limit: 60 }) : []

    const href = (over: { tab?: string; q?: string }) =>
        buildHref(`/${locale}/library`, { tab: tab === 'saved' ? undefined : tab, q, ...over })

    const common = { locale, t, categories, moods }
    const tokenOf = (a: Article) =>
        moods.find((m) => m.slug === a.moods[0])?.color_token ?? categories.find((c) => c.slug === a.category)?.color_token

    const itemProps = (a: Article) => ({
        articleId: a.id,
        kind: tab,
        label: tab === 'saved' ? L.removeSaved(a.title) : L.removeLiked(a.title),
        doneText: tab === 'saved' ? L.removedSaved : L.removedLiked,
        failText: L.removeFailed,
    })

    const [first, ...rest] = list
    const stack = list.slice(0, 3)

    return (
        <div className="bleed">
            <div className="mx-auto max-w-[1200px] space-y-12 px-5 pb-24 pt-6 sm:space-y-14 sm:px-8 sm:pt-10">
                {/* ---------- หัวหน้า: อยู่กึ่งกลาง มีปกของเรื่องที่เก็บไว้เป็นกองเอียง ---------- */}
                <header
                    className="relative isolate flex flex-col items-center text-center"
                    style={first ? tintVar(tokenOf(first)) : undefined}
                >
                    {first && (
                        <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 -top-16 -z-10 h-[26rem] bg-[radial-gradient(60%_70%_at_50%_0%,rgb(var(--tint)/.22),transparent_70%)]"
                        />
                    )}

                    {stack.length > 0 && <CoverStack items={stack} tokenOf={tokenOf} />}

                    <h1 className="text-balance font-serif text-5xl font-bold leading-[1.25] sm:text-6xl">{L.title}</h1>
                    <p className="mt-3 max-w-md text-pretty text-base leading-[1.8] text-text/75 sm:text-lg">
                        {L.subtitle(counts.saved, counts.liked)}
                    </p>

                    {/* แท็บ + ค้นหา */}
                    <div className="mt-8 flex w-full flex-col items-center gap-4">
                        <nav
                            aria-label={L.tabsLabel}
                            className="relative grid w-full max-w-[22rem] grid-cols-2 rounded-full bg-text/[.07] p-1"
                        >
                            <span
                                aria-hidden="true"
                                className="absolute inset-y-1 left-1 w-[calc(50%_-_0.25rem)] rounded-full bg-primary shadow-[0_6px_18px_-6px_rgb(var(--primary-glow)/.7)] transition-transform duration-300 ease-[cubic-bezier(.3,.9,.3,1)] motion-reduce:transition-none"
                                style={{ transform: tab === 'liked' ? 'translateX(100%)' : 'translateX(0)' }}
                            />
                            {TABS.map((k) => {
                                const active = k === tab
                                return (
                                    <Link
                                        key={k}
                                        href={href({ tab: k === 'saved' ? undefined : k })}
                                        scroll={false}
                                        aria-current={active ? 'page' : undefined}
                                        className={`relative z-10 inline-flex min-h-11 touch-manipulation items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors duration-200 active:scale-95 focus-visible:rounded-full motion-reduce:transition-none motion-reduce:active:scale-100 ${active ? 'text-primary-fg' : 'text-text/80 hover:text-text'}`}
                                    >
                                        <TabIcon kind={k} />
                                        {k === 'saved' ? L.tabSaved : L.tabLiked}
                                        <span
                                            className={`rounded-full px-2 py-0.5 text-xs tabular-nums transition-colors duration-200 motion-reduce:transition-none ${active ? 'bg-primary-fg/15' : 'bg-text/10'}`}
                                        >
                                            {counts[k]}
                                        </span>
                                    </Link>
                                )
                            })}
                        </nav>

                        {(list.length > 0 || q) && (
                            <SearchBox
                                initial={q}
                                placeholder={L.searchPlaceholder}
                                clearLabel={t.articles.clearSearch}
                                className="w-full max-w-xl [&_input]:bg-surface/80 [&_input]:py-3.5 [&_input]:text-base"
                            />
                        )}
                    </div>
                </header>

                {/* ---------- เนื้อหา ---------- */}
                <AmbientFeed>
                    {q ? (
                        <SearchResults
                            items={found}
                            query={q}
                            getKey={(a) => a.id}
                            listClassName={`mt-6 ${WRAP} ${CELL_OF_CHILD}`}
                            renderItem={(a) => (
                                <LibraryItem {...itemProps(a)}>
                                    <StoryTile a={a} variant="portrait" {...common} cornerAction={<LibraryRemoveButton placement="tile" />} />
                                </LibraryItem>
                            )}
                            clearHref={href({ q: undefined })}
                            labels={{
                                summary: t.articles.searchSummary,
                                empty: t.articles.searchEmpty,
                                emptyHint: L.searchEmptyHint,
                                clear: t.articles.clearSearch,
                            }}
                        />
                    ) : !first ? (
                        <div className="relative isolate flex flex-col items-center overflow-hidden rounded-[32px] border-2 border-dashed border-text/15 bg-surface/60 px-6 py-20 text-center">
                            <div className="relative mb-8 h-36 w-36" aria-hidden>
                                <div className="vinyl-glow absolute inset-0 rounded-full" />
                                <div className="vinyl-disc vinyl-spin relative h-full w-full overflow-hidden rounded-full">
                                    <div className="vinyl-grooves absolute inset-0 rounded-full" />
                                    <div className="vinyl-sheen absolute inset-0 rounded-full" />
                                    <div className="vinyl-label absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full" />
                                </div>
                            </div>
                            <p className="max-w-sm text-balance font-serif text-2xl font-bold">
                                {tab === 'saved' ? L.emptySavedTitle : L.emptyLikedTitle}
                            </p>
                            <p className="mt-3 max-w-sm text-pretty text-[15px] leading-[1.8] text-text/75">
                                {tab === 'saved' ? L.emptySavedSub : L.emptyLikedSub}
                            </p>
                            <Link href={`/${locale}`} className="btn btn-primary mt-8">{L.browse}</Link>
                        </div>
                    ) : (
                        <div className="spot space-y-14">
                            <section aria-labelledby="library-latest" className="space-y-4">
                                <h2 id="library-latest" className="font-serif text-xl font-bold">
                                    {tab === 'saved' ? L.latestSaved : L.latestLiked}
                                </h2>
                                <Reveal>
                                    <LibraryItem {...itemProps(first)}>
                                        <FeaturedArticle a={first} {...common} cornerAction={<LibraryRemoveButton placement="featured" />} />
                                    </LibraryItem>
                                </Reveal>
                            </section>

                            {rest.length > 0 && (
                                <section aria-labelledby="library-earlier" className="space-y-6">
                                    <h2 id="library-earlier" className="font-serif text-xl font-bold">
                                        {tab === 'saved' ? L.earlierSaved : L.earlierLiked}
                                    </h2>
                                    <div className={WRAP}>
                                        {rest.map((a, i) => (
                                            <Reveal key={a.id} index={i} className={CELL}>
                                                <LibraryItem {...itemProps(a)}>
                                                    <StoryTile a={a} variant="portrait" {...common} cornerAction={<LibraryRemoveButton placement="tile" />} />
                                                </LibraryItem>
                                            </Reveal>
                                        ))}
                                    </div>
                                </section>
                            )}
                        </div>
                    )}
                </AmbientFeed>
            </div>
        </div>
    )
}

/* กองปกเอียง: ใช้ปกจริงของเรื่องล่าสุด 1–3 เรื่อง (ไม่มีรูปใช้สีอารมณ์) เป็นของตกแต่งอย่างเดียว */
function CoverStack({ items, tokenOf }: { items: Article[]; tokenOf: (a: Article) => string | undefined }) {
    const n = items.length
    const rot = n === 1 ? [0] : n === 2 ? [-7, 7] : [-10, 0, 10]
    return (
        <div aria-hidden="true" className="mb-8 flex h-36 items-end justify-center sm:h-44">
            {items.map((a, i) => {
                const mid = n === 3 && i === 1
                return (
                    <span
                        key={a.id}
                        style={{
                            ...tintVar(tokenOf(a)),
                            transform: `translateY(${n === 3 && !mid ? 10 : 0}px) rotate(${rot[i]}deg) scale(${mid ? 1.08 : 1})`,
                            zIndex: mid || n === 1 ? 2 : 1,
                        }}
                        className="relative -mx-2 block aspect-[4/5] w-24 overflow-hidden rounded-xl bg-[linear-gradient(150deg,rgb(var(--tint)/.7),rgb(var(--tint)/.14)_78%)] shadow-[0_26px_44px_-18px_rgb(var(--tint)/.85)] ring-1 ring-text/15 sm:w-28"
                    >
                        {a.cover_path && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={a.cover_path} alt="" width={160} height={200} decoding="async" className="h-full w-full object-cover" />
                        )}
                    </span>
                )
            })}
        </div>
    )
}

function TabIcon({ kind }: { kind: LibraryKind }) {
    return (
        <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {kind === 'saved'
                ? <path d="M6 4h12v17l-6-4-6 4V4Z" />
                : <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />}
        </svg>
    )
}