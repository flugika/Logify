import Link from 'next/link'
import type { CSSProperties } from 'react'
import type { Locale } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'
import { formatTHB, priceOf } from '../lib/shops'
import { BookCover } from './BookCover'
import { Book } from '../types'

const plus = <svg viewBox="0 0 24 24" width={22} height={22} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>

/** ชั้นหนังสือบนโปรไฟล์ (เจ้าของที่ยังไม่มีหนังสือจะเห็นปุ่มชวนเพิ่ม) */
export function BookShelf({ books, locale, isOwner }: { books: Book[]; locale: Locale; isOwner: boolean }) {
  const t = getBooksDict(locale)
  if (books.length === 0 && !isOwner) return null
  const newHref = `/${locale}/books/new`

  return (
    <section aria-labelledby="book-shelf" className="pb">
      <div className="pb-head">
        <div className="pb-kicker">
          <h2 id="book-shelf" className="font-serif text-xl font-bold text-text">{t.shelfTitle}</h2>
          {books.length > 0 && <span className="pb-count">{books.length}</span>}
        </div>
        {isOwner && books.length > 0 && (
          <Link href={`/${locale}/books`} className="pb-manage btn btn-ghost btn-sm">
            <span>{t.manage}</span>
            <svg viewBox="0 0 24 24" width={14} height={14} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </Link>
        )}
      </div>

      {books.length === 0 ? (
        <Link href={newHref} className="pb-empty">
          <span className="pb-add-plus" aria-hidden="true">{plus}</span>
          <span className="font-serif text-lg font-bold">{t.shelfOwnerEmpty}</span>
        </Link>
      ) : (
        <ul className="pb-grid spot">
          {books.map((b, i) => {
            const p = priceOf(b)
            return (
              <li key={b.id} className="pb-item spot-item" style={{ '--i': i } as CSSProperties}>
                <span className="pb-glow" aria-hidden="true">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {b.cover_path && <img src={b.cover_path} alt="" decoding="async" loading="lazy" />}
                </span>

                <Link href={`/${locale}/b/${b.id}`} className="pb-card">
                  <div className="pb-book">
                    <span className="bk3d-pages" aria-hidden="true" />
                    <BookCover title={b.title} src={b.cover_path} />
                    <span className="pb-sheen" aria-hidden="true" />
                  </div>
                  <div className="pb-meta">
                    <span className="pb-title">{b.title}</span>
                    {p != null && <span className="bk-price bk-price-sm">{formatTHB(p, locale)}</span>}
                  </div>
                </Link>
              </li>
            )
          })}

          {isOwner && (
            <li className="pb-item" style={{ '--i': books.length } as CSSProperties}>
              <Link href={newHref} className="pb-add">
                <span className="pb-add-plus" aria-hidden="true">{plus}</span>
                <span className="text-sm font-semibold">{t.addBook}</span>
              </Link>
            </li>
          )}
        </ul>
      )}
    </section>
  )
}