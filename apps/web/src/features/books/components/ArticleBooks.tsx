import type { Locale } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'
import { BookCard } from './BookCard'
import { Book } from '../types';

export function ArticleBooks({ books, locale }: { books: Book[]; locale: Locale }) {
  if (books.length === 0) return null
  const t = getBooksDict(locale)
  return (
    <section aria-labelledby="article-books" className="space-y-5">
      <div className="flex items-center gap-4">
        <h2 id="article-books" className="shrink-0 font-serif text-lg font-bold">{t.articleBooksTitle}</h2>
        <span aria-hidden="true" className="bk-rule" />
      </div>
      <div className="space-y-6">
        {books.map((b) => <BookCard key={b.id} book={b} locale={locale} />)}
      </div>
    </section>
  )
}