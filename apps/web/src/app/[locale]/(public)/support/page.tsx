// (public)/support/page.tsx — ติดต่อทีมงาน (ต้องล็อกอิน: middleware เด้งไป login แล้วกลับมาที่นี่ + guard ซ้ำในหน้า)
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/auth/guards'
import { isLocale } from '@/lib/i18n'
import { getSupportDict } from '@/lib/i18n/support/support'
import { SupportForm } from '@/features/support/components/SupportForm'
import { isSupportKind } from '@/features/support/types'

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params
  if (!isLocale(locale)) return {}
  const t = getSupportDict(locale)
  return { title: `${t.title} · Logify`, description: t.subtitle }
}

export default async function SupportPage({ params, searchParams }: {
  params: Promise<{ locale: string }>
  searchParams: Promise<{ kind?: string }>
}) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()
  const { kind } = await searchParams
  const user = await requireUser(locale, `/${locale}/support`)
  const t = getSupportDict(locale)

  return (
    <div className="bleed">
      <div className="sp-page mx-auto max-w-[44rem] px-5 pb-20 sm:px-8">
        <header className="sp-hero">
          <h1 className="font-serif text-4xl font-bold leading-[1.35] sm:text-5xl">{t.title}</h1>
          <p className="max-w-[32rem] text-base leading-[1.85] text-text/80 sm:text-lg">{t.subtitle}</p>
        </header>

        <div className="sp-card">
          <SupportForm
            locale={locale}
            initialKind={isSupportKind(kind) ? kind : 'bug'}
            userEmail={user.email ?? null}
          />
        </div>
        <p className="mt-5 text-center text-sm text-text/70">{t.note}</p>
      </div>
    </div>
  )
}
