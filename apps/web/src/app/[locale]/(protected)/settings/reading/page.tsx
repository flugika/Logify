// (protected)/settings/reading/page.tsx
import { notFound, redirect } from 'next/navigation'
import { getT, isLocale } from '@/lib/i18n'
import { getMyReadingProfile } from '@/features/reading/lib/queries'
import { ReadingControls } from '@/features/reading/components/ReadingControls'
import { ReadingInsights } from '@/features/reading/components/ReadingInsights'

export default async function ReadingProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params
  if (!isLocale(locale)) notFound()

  const profile = await getMyReadingProfile()
  if (!profile) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/settings/reading`)}`)

  const t = getT(locale).reading
  const hasData = profile.moods.length > 0 || profile.categories.length > 0

  return (
    <div className="mx-auto max-w-3xl space-y-10 pb-16">
      <header className="space-y-2">
        <h1 className="font-serif text-3xl font-bold">{t.page.title}</h1>
        <p className="max-w-[40rem] text-[15px] leading-[1.8] text-text/80">{t.page.intro}</p>
      </header>

      {!profile.personalize ? (
        <div className="rounded-2xl bg-text/[.06] p-5 ring-1 ring-text/10">
          <p className="font-medium">{t.page.offTitle}</p>
          <p className="mt-1 text-sm text-text/75">{t.page.offSub}</p>
        </div>
      ) : hasData ? (
        <ReadingInsights profile={profile} locale={locale} />
      ) : (
        <div className="rounded-[28px] border-2 border-dashed border-text/15 px-6 py-12 text-center">
          <p className="font-serif text-xl font-bold">{t.page.emptyTitle}</p>
          <p className="mx-auto mt-2 max-w-[26rem] text-[15px] leading-[1.8] text-text/80">{t.page.emptySub}</p>
        </div>
      )}

      <section className="space-y-5">
        <h2 className="font-serif text-lg font-bold">{t.page.privacy}</h2>
        <ReadingControls initialOn={profile.personalize} c={t.controls} />
      </section>
    </div>
  )
}
