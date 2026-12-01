import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BookForm } from '@/features/books/components/BookForm'
import { getBook, getBookShops } from '@/features/books/lib/queries'
import { requireUser } from '@/lib/auth/guards'
import { isLocale } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  return { title: `${getBooksDict(locale).editBook} · Logify`, robots: { index: false } }
}

export default async function EditBookPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params
  if (!isLocale(locale)) notFound()
  const user = await requireUser(locale, `/${locale}/books/${id}/edit`)
  const [book, shops] = await Promise.all([getBook(id), getBookShops()])
  if (!book || book.owner_id !== user.id) notFound()
  return <BookForm locale={locale} book={book} shops={shops} />
}
