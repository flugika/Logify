'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { FooterWave } from '@/components/layout/FooterWave'
import { getDict, type Locale } from '@/lib/i18n'

export default function NotFound() {
  const raw = useParams<{ locale?: string }>()?.locale
  const locale: Locale = raw === 'th' ? 'th' : 'en'
  const t = getDict(locale)
  const base = `/${locale}`

  return (
    <section className="nf" data-wave-scope>
      <FooterWave word="404" />

      <h1 className="nf-title">
        <span className="sr-only">404 · </span>
        {t.notFoundTitle}
      </h1>
      <p className="nf-desc">{t.notFoundDesc}</p>

      <div className="nf-actions">
        <Link href={base} className="btn btn-primary nf-btn">{t.backHome}</Link>
        <Link href={`${base}/library`} className="btn btn-ghost nf-btn">{t.library}</Link>
      </div>
    </section>
  )
}