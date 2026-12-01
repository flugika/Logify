import Link from 'next/link'
import { Dot } from '@/components/ui/Chip'
import { getMyReadingProfile } from '../lib/queries'
import { nameOf, topBy } from '../lib/insights'
import { ForYouReset } from './ForYouReset'
import { getT, Locale } from '@/lib/i18n'
import { ColorToken } from '@/lib/palette'

const BOX = 'flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-text/[.06] px-4 py-3 text-sm text-text/80 ring-1 ring-text/10'
const LINK = 'font-medium text-text underline-offset-4 hover:underline'

/** แถบเล็กเหนือฟีด "สำหรับคุณ": บอกว่าคัดจากอะไร / กำลังเรียนรู้ / ปิดอยู่ + ล้างโปรไฟล์ได้ทันที */
export async function ForYouNotice({ locale }: { locale: Locale }) {
  const profile = await getMyReadingProfile()
  if (!profile) return null
  const c = getT(locale).reading
  const settings = `/${locale}/settings/reading`

  if (!profile.personalize) {
    return (
      <p className={BOX}>
        <span className="font-medium text-text">{c.notice.offTitle}</span>
        <span>{c.notice.offSub}</span>
        <Link href={settings} className={LINK}>{c.notice.offCta} →</Link>
      </p>
    )
  }

  if (!profile.confident) {
    return (
      <p className={BOX}>
        <span className="font-medium text-text">{c.notice.learningTitle}</span>
        <span>{c.notice.learningSub}</span>
      </p>
    )
  }

  const recent = topBy(profile.moods, 'recent', 3)
  const chips = recent.length ? recent : topBy(profile.moods, 'long', 3)
  return (
    <div className={BOX}>
      <span className="font-medium text-text">{c.notice.readyTitle}</span>
      <ul className="flex flex-wrap items-center gap-2">
        {chips.map((m) => (
          <li key={m.slug} className="inline-flex items-center gap-1.5 rounded-full bg-text/[.07] px-3 py-1 text-[13px]">
            <Dot token={m.token as ColorToken} />
            {nameOf(m, locale)}
          </li>
        ))}
      </ul>
      <span className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
        <ForYouReset locale={locale} />
        <Link href={settings} className={LINK}>{c.notice.manage} →</Link>
      </span>
    </div>
  )
}