import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isLocale } from '@/lib/i18n'
import { LEGAL, type LegalDoc } from '../content'
import { LegalBody } from './LegalBody'

/** หน้า /terms และ /privacy (ใช้เป็นลิงก์สำรองให้บอท/Stripe/ลิงก์ที่แชร์ตรงๆ) */
export async function legalMetadata(params: Promise<{ locale: string }>, doc: LegalDoc): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  return { title: `${LEGAL[locale][doc].title} · Logify` }
}

export async function LegalPage({ params, doc }: { params: Promise<{ locale: string }>; doc: LegalDoc }) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  return (
    <div className="bleed">
      <div className="mx-auto max-w-[44rem] px-5 pb-20 pt-10 sm:px-8 sm:pt-14">
        <h1 className="mb-6 font-serif text-3xl font-bold sm:text-4xl">{LEGAL[locale][doc].title}</h1>
        <LegalBody locale={locale} doc={doc} />
      </div>
    </div>
  )
}
