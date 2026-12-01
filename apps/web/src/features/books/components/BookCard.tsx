import Link from 'next/link'
import type { Locale } from '@/lib/i18n'
import { formatTHB, priceOf } from '../lib/shops'
import { BookCover } from './BookCover'
import { BuyLinks } from './BuyLinks'
import { getBooksDict } from '@/lib/i18n/books/books'
import { Book } from '../types'

/**
 * การ์ดท้ายบทความ: เล่มหนังสือตั้งอยู่ในแสงสีของปกตัวเอง
 * - แสงด้านหลัง = ปกเดียวกันที่เบลอ (ไม่ต้องใช้ JS ดึงสี จึงใช้ได้ใน server component)
 * - เลย์เอาต์ใช้ container query (ดู .bk-card-in ใน globals): ในฟอร์มที่คอลัมน์แคบจะเรียงแบบกะทัดรัดเอง
 */
export function BookCard({ book, locale }: { book: Book; locale: Locale }) {
  const t = getBooksDict(locale)
  const price = priceOf(book)
  const href = `/${locale}/b/${book.id}`
  const links = (book.buy_links ?? []).slice(0, 3)
  return (
    <article className="bk-card">
      {book.cover_path && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={book.cover_path} alt="" aria-hidden="true" width={80} height={120} loading="lazy" decoding="async" className="bk-card-glow" />
      )}
      <div className="bk-card-in">
        <Link href={href} aria-hidden="true" tabIndex={-1} className="bk-card-cover">
          <span className="bk-card-book">
            <span className="bk3d-pages" aria-hidden="true" />
            <BookCover title={book.title} src={book.cover_path} />
          </span>
        </Link>

        <div className="bk-card-head">
          <h3 className="font-serif text-xl font-bold leading-snug sm:text-2xl">
            <Link href={href} className="bk-card-title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{book.title}</Link>
          </h3>
          {price != null && <p className="bk-price mt-2">{formatTHB(price, locale)}</p>}
        </div>

        <div className="bk-card-rest">
          {book.blurb && <p className="line-clamp-3 max-w-[34rem] text-[15px] leading-[1.8] text-text/80">{book.blurb}</p>}
          {links.length > 0 && (
            <div className="bk-buy">
              <p className="bk-buy-title">{t.linksLabel}</p>
              <BuyLinks links={links} locale={locale} variant="inset" />
            </div>
          )}
          <div>
            <Link href={href} className="btn btn-ghost btn-sm min-h-10 touch-manipulation">{t.viewBook}</Link>
          </div>
        </div>
      </div>
    </article>
  )
}