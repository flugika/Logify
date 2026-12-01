import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { AmbientFeed } from '@/features/articles/components/AmbientFeed'
import { ArticleCard } from '@/features/articles/components/ArticleCard'
import { getArticlesByBook } from '@/features/articles/lib/queries'
import { Avatar } from '@/features/profile/components/Avatar'
import { BookCover } from '@/features/books/components/BookCover'
import { BookMood } from '@/features/books/components/BookMood'
import { BookTilt } from '@/features/books/components/BookTilt'
import { BuyLinks } from '@/features/books/components/BuyLinks'
import { StickyBuy } from '@/features/books/components/StickyBuy'
import { getBook } from '@/features/books/lib/queries'
import { formatTHB, priceOf } from '@/features/books/lib/shops'
import { getCategories, getMoods } from '@/lib/data'
import { isLocale, type Locale } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'
import { getT } from '@/lib/i18n/t'
import { getCurrentUserId } from '@/lib/auth/session'
import { Tooltip } from '@/components/ui/Tooltip'
import { BuyLink } from '@/features/books/types'

type P = { params: Promise<{ locale: string; id: string }> }


export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { locale, id } = await params
  const b = await getBook(id)
  if (!b) return {}
  const title = `${b.title} · ${b.author_name}`
  const description = b.blurb?.slice(0, 160) || undefined
  return {
    title,
    description,
    alternates: { canonical: `/${locale}/b/${b.id}` },
    openGraph: { title, description, type: 'book', images: b.cover_path ? [b.cover_path] : undefined },
  }
}

export default async function BookPage({ params }: P) {
  const { locale: raw, id } = await params
  if (!isLocale(raw)) notFound()
  const locale: Locale = raw
  const book = await getBook(id)
  if (!book) notFound()

  const t = getT(locale)
  const b = getBooksDict(locale)
  const [uid, articles, categories, moods] = await Promise.all([
    getCurrentUserId(), getArticlesByBook(book.id), getCategories(), getMoods(),
  ])
  const isOwner = !!uid && uid === book.owner_id
  const links = book.buy_links ?? []
  const common = { locale, t, categories, moods }

  // ร้านที่ถูกที่สุด: ใช้เป็นราคาหลักใน CTA (ถ้าไม่มีราคาร้านเลย ถอยไปใช้ราคาปก)
  const priced = links.filter((l: BuyLink) => l.price != null)
  const cheapest = priced.length
    ? priced.reduce((a: BuyLink, l: BuyLink) => (l.price! < a.price! ? l : a))
    : null
  const headline = cheapest?.price ?? priceOf(book)
  const list = priced.length > 1 ? b.best : null

  return (
    <div className="bleed">
      <BookMood src={book.cover_path}>
        <div className="mx-auto max-w-[1100px] space-y-20 px-5 pb-28 pt-4 sm:px-8 lg:pb-24">
          <section className="bk-hero bk-hero-v3">
            {book.cover_path && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={book.cover_path} alt="" aria-hidden="true" width={80} height={120} fetchPriority="high" decoding="async" className="bk-hero-glow" />
            )}

            {isOwner && (
              <Tooltip content={b.edit} describe={false} portal className="bk-edit-wrap">
                <Link href={`/${locale}/books/${book.id}/edit`} aria-label={b.editAria} className="bk-edit">
                  <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                </Link>
              </Tooltip>
            )}

            <BookTilt className="bk-hero-book">
              <span className="bk3d-pages" aria-hidden="true" />
              <BookCover title={book.title} src={book.cover_path} alt={book.title} />
            </BookTilt>

            <div className="bk-hero-text">
              <h1 className="bk-in break-words font-serif text-4xl font-bold leading-[1.25] sm:text-5xl lg:text-6xl" style={{ '--i': 1 } as React.CSSProperties}>
                <span className="bk-hero-title">{book.title}</span>
              </h1>

              <Link
                href={`/${locale}/u/${book.author_username}`}
                className="bk-author bk-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                style={{ '--i': 2 } as React.CSSProperties}
              >
                <Avatar name={book.author_name ?? ''} src={book.author_avatar} className="h-9 w-9 text-sm" />
                <span className="text-sm text-text/75">{b.by} <span className="font-semibold text-text">{book.author_name}</span></span>
              </Link>

              {book.blurb && (
                <p className="bk-blurb bk-in" style={{ '--i': 3 } as React.CSSProperties}>{book.blurb}</p>
              )}

              <section id="buy-box" aria-labelledby="buy" className="bk-in bk-buy-wrap" style={{ '--i': 4 } as React.CSSProperties}>
                <div className="bk-buy bk-buy-lg">
                  <div className="bk-buy-head">
                    <h2 id="buy" className="bk-buy-title !p-0">{b.buyTitle}</h2>
                    {headline != null && (
                      <p className="bk-buy-price">
                        <span>{cheapest ? b.from : ''}</span>
                        <b>{formatTHB(headline, locale)}</b>
                      </p>
                    )}
                  </div>
                  {links.length > 0
                    ? <BuyLinks links={links} locale={locale} variant="inset" />
                    : <p className="px-2 pb-2 text-sm text-text/75">{b.buyNone}</p>}
                  {list && cheapest && <p className="bk-best">{b.best}: <b>{cheapest.label}</b></p>}
                </div>

                <details className="bk-info">
                  <summary>
                    <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
                    <span>{b.info}</span>
                  </summary>
                  <p>{b.buyNote}</p>
                  <p>{b.directSoon}</p>
                </details>
              </section>
            </div>
          </section>

          {/* ผู้ชมไม่เห็นหัวข้อว่างเปล่า: ซ่อนทั้งส่วน เฉพาะเจ้าของเห็นข้อความชวน */}
          {(articles.length > 0 || isOwner) && (
            <section aria-labelledby="related" className="mx-auto max-w-[54.5rem]">
              <div className="flex items-center gap-4">
                <h2 id="related" className="shrink-0 font-serif text-2xl font-bold">{b.relatedStories}</h2>
                <span aria-hidden="true" className="bk-rule" />
              </div>
              {articles.length > 0 ? (
                <AmbientFeed>
                  <div className="spot mt-3 border-b border-text/10">
                    {articles.map((a) => <ArticleCard key={a.id} a={a} {...common} />)}
                  </div>
                </AmbientFeed>
              ) : (
                <p className="mt-3 text-sm text-text/75">{b.noRelated}</p>
              )}
            </section>
          )}
        </div>

        {cheapest && headline != null && (
          <StickyBuy href={cheapest.url} label={b.buyAt(cheapest.label)} price={formatTHB(headline, locale)} cta={b.buyAt(cheapest.label)} />
        )}
      </BookMood>
    </div>
  )
}