import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { BookForm } from '@/features/books/components/BookForm'
import { getBookShops } from '@/features/books/lib/queries'
import { requireUser } from '@/lib/auth/guards'
import { isLocale } from '@/lib/i18n'
import { getBooksDict } from '@/lib/i18n/books/books'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  return { title: `${getBooksDict(locale).newBook} · Logify`, robots: { index: false } }
}

export default async function NewBookPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  await requireUser(locale, `/${locale}/books/new`)
  return <BookForm locale={locale} shops={await getBookShops()} />
}
