import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BookCover } from '@/features/books/components/BookCover'
import { getMyBookRows } from '@/features/books/lib/queries'
import { formatTHB, MAX_BOOK_LINKS } from '@/features/books/lib/shops'
import { requireUser } from '@/lib/auth/guards'
import { isLocale } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  return { title: `${getBooksDict(locale).myBooks} · Logify`, robots: { index: false } }
}

export default async function MyBooksPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  await requireUser(locale, `/${locale}/books`)
  const t = getBooksDict(locale)
  const books = await getMyBookRows()
  const newHref = `/${locale}/books/new`

  return (
    <div className="bleed bk-shelf-root">
      <div className="mx-auto max-w-[1100px] space-y-12 px-5 pb-24 pt-4 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <h1 className="font-serif text-4xl font-bold sm:text-5xl">{t.myBooks}</h1>
            <p className="max-w-md text-pretty text-text/75">{t.myBooksSub(books.length)}</p>
          </div>
          {books.length > 0 && <Link href={newHref} className="btn btn-primary">{t.addBook}</Link>}
        </header>

        {books.length === 0 ? (
          <Link href={newHref} className="bk-shelf-empty group">
            <span aria-hidden="true" className="bk-shelf-plus">
              <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </span>
            <span className="font-serif text-xl font-bold">{t.emptyTitle}</span>
            <span className="max-w-sm text-sm leading-relaxed text-text/75">{t.emptySub}</span>
            <span className="btn btn-primary mt-3">{t.addBook}</span>
          </Link>
        ) : (
          <ul className="bk-shelf">
            {books.map((b) => (
              <li key={b.id} className="bk-shelf-item">
                {/* ambient จากปก: โผล่เฉพาะตอน hover/โฟกัสเล่มนี้ (ดู bk-shelf-ambient.css) */}
                <span className="bk-shelf-glow" aria-hidden="true">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {b.cover_path && <img src={b.cover_path} alt="" decoding="async" loading="lazy" />}
                </span>

                <Link
                  href={`/${locale}/b/${b.id}`}
                  aria-label={b.title}
                  className="bk-shelf-book focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-bg"
                >
                  <span className="bk3d-pages" aria-hidden="true" />
                  <BookCover title={b.title} src={b.cover_path} className={b.status === 'hidden' ? 'opacity-50' : ''} />
                </Link>

                <div className="min-w-0 space-y-1.5">
                  <p className="line-clamp-2 font-serif text-base font-bold leading-snug">{b.title}</p>
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text/70">
                    {b.price_thb != null && <span className="bk-price bk-price-sm">{formatTHB(b.price_thb, locale)}</span>}
                    <span className="tabular-nums">{t.linkCount(b.link_count, MAX_BOOK_LINKS)}</span>
                  </p>
                  {b.status === 'hidden' && <p className="text-xs text-[rgb(var(--danger-text))]">{t.hiddenByTeam}</p>}
                </div>

                <div>
                  <Link href={`/${locale}/books/${b.id}/edit`} className="btn btn-ghost btn-sm min-h-9 touch-manipulation">{t.edit}</Link>
                </div>
              </li>
            ))}

            <li className="bk-shelf-item">
              <Link href={newHref} className="bk-shelf-add group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-bg">
                <span aria-hidden="true" className="bk-shelf-plus">
                  <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                </span>
                <span className="text-sm font-semibold">{t.addBook}</span>
              </Link>
            </li>
          </ul>
        )}
      </div>
    </div>
  )
}